import { FENCING as C, type Fencer, type FencingInput, type FencingMove, type FencingState, type PlayerSlot } from '@arena/shared';

const slots = [0, 1] as const;
const facing = (slot: PlayerSlot) => slot === 0 ? 1 : -1;

function spawn(slot: PlayerSlot, score = 0): Fencer {
  return { x: -facing(slot) * C.spawn, score, stamina: 100, pose: 'idle', age: 0, walking: 0, tired: 0 };
}

interface Control {
  move: FencingInput['move'];
  action?: FencingMove;
  rest: number;
}

export class Duel {
  readonly state: FencingState = {
    tick: 0, players: [spawn(0), spawn(1)], timeLeft: C.seconds, overtime: false,
    pause: 0, event: null, scorer: null,
  };
  private remaining = C.hz * C.seconds;
  private controls: Control[] = [{ move: 0, rest: 0 }, { move: 0, rest: 0 }];

  input(slot: PlayerSlot, raw: unknown) {
    if (!raw || typeof raw !== 'object') return;
    const { move, action } = raw as Record<string, unknown>;
    if (move !== -1 && move !== 0 && move !== 1) return;
    const control = this.controls[slot];
    control.move = move;
    if (!this.state.pause && !control.action && typeof action === 'string' && Object.hasOwn(C.moves, action)) {
      control.action = action as FencingMove;
    }
  }

  disconnect(slot: PlayerSlot) {
    this.controls[slot].move = 0;
    this.controls[slot].action = undefined;
  }

  private advance(slot: PlayerSlot) {
    const p = this.state.players[slot];
    const c = this.controls[slot];
    const action = c.action;
    c.action = undefined;
    p.tired = Math.max(0, p.tired - 1);
    p.walking = 0;
    if (p.pose === 'idle' && action) {
      const cost = C.moves[action].cost;
      if (p.stamina >= cost) {
        p.stamina -= cost;
        c.rest = C.regenDelay;
        p.pose = action;
        p.age = 0;
      } else p.tired = 18;
    }
    if (c.rest > 0) c.rest--;
    else p.stamina = Math.min(100, p.stamina + C.regen / C.hz);

    const dir = facing(slot);
    p.age++;
    if (p.pose === 'stun' || p.pose === 'block') {
      if (p.age >= (p.pose === 'stun' ? C.stun : 6)) p.pose = 'idle';
    } else if (p.pose === 'idle') {
      p.walking = c.move;
      p.x += c.move * C.walk / C.hz;
    } else {
      const { active, recovery } = C.moves[p.pose];
      if (p.pose === 'lunge' && p.age <= active) {
        // 발을 딛고 나서 검 끝이 닿는 순간까지 가속한다.
        p.x += dir * C.lungeTravel * (2 * p.age - 1) / (active * active);
      }
      if (p.pose === 'backstep' && p.age <= active) p.x -= dir * C.retreat / active;
      if (p.age >= active + recovery) p.pose = 'idle';
    }
    if (p.pose === 'idle') p.age = 0;
  }

  private reset() {
    const s = this.state;
    for (const i of slots) {
      s.players[i] = spawn(i, s.players[i].score);
      this.controls[i].rest = 0;
    }
    s.event = null;
    s.scorer = null;
  }

  private point(left: boolean, right: boolean, out: boolean) {
    const s = this.state;
    const [a, b] = s.players;
    s.pause = C.pause;
    if (left && right) {
      if (out || s.overtime || Math.max(a.score, b.score) >= C.win - 1) {
        s.event = 'void';
        return;
      }
      s.event = 'double';
      a.score++;
      b.score++;
    } else {
      s.scorer = left ? 0 : 1;
      s.players[s.scorer].score++;
      s.event = out ? 'out' : 'touch';
    }
  }

  /** 두 선수의 이동을 모두 적용한 뒤 같은 시점에서 판정한다. */
  private exchange() {
    const [a, b] = this.state.players;
    for (const i of slots) this.advance(i);
    if (b.x - a.x < C.gap) {
      const mid = (a.x + b.x) / 2;
      a.x = mid - C.gap / 2;
      b.x = mid + C.gap / 2;
    }
    if (a.x < -C.edge || b.x > C.edge) return this.point(b.x > C.edge, a.x < -C.edge, true);
    if (b.x - a.x > C.reach) return;
    const strikes = (p: Fencer) =>
      (p.pose === 'thrust' || p.pose === 'lunge') && p.age === C.moves[p.pose].active;
    const blocks = (p: Fencer) => p.pose === 'parry' && p.age <= C.moves.parry.active;
    const left = strikes(a);
    const right = strikes(b);
    if (!left && !right) return;
    if ((left && blocks(b)) || (right && blocks(a))) {
      a.pose = left ? 'stun' : 'block';
      b.pose = left ? 'block' : 'stun';
      a.age = b.age = 0;
      return;
    }
    this.point(left, right, false);
  }

  step(): 'goldenpoint' | 'touch' | 'timeout' | null {
    const s = this.state;
    s.tick++;
    if (s.pause) {
      if (--s.pause) return null;
      if (s.overtime && s.scorer !== null) return 'goldenpoint';
      if (s.players.some(p => p.score >= C.win)) return 'touch';
      this.reset();
    } else {
      if (!s.overtime) s.timeLeft = Math.ceil(--this.remaining / C.hz);
      this.exchange();
    }
    if (!s.pause && !s.overtime && !this.remaining) {
      if (s.players[0].score !== s.players[1].score) return 'timeout';
      s.overtime = true;
      this.reset();
    }
    return null;
  }
}
