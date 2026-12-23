import {
  SKILLS,
  SKILLSHOT as C,
  advance,
  fighterBlink,
  moveSpeed,
  skillCooldown,
  projectileScale,
  qAngles,
  hasAugment,
  bankPoint,
  onBank,
  type Missile,
  type ShotFighter,
  type SkillshotInput,
  type SkillshotState,
} from '@arena/shared';
import { fly, type Impact } from './flight';
import { pickAugment, stepAugments, stepSelection } from './augments';

export function createDuel(players: readonly Pick<ShotFighter, 'id' | 'slot'>[]): SkillshotState {
  return {
    tick: 0,
    pickTicks: 0,
    missiles: [],
    effects: [],
    players: players.map(({ id, slot }) => {
      const { x, y } = bankPoint(slot, C.RIVER / 2 + C.BANK_DEPTH * 0.55, 0);
      return {
        id,
        slot,
        bank: slot,
        augments: [],
        augmentOffer: null,
        stunnedUntil: 0,
        inkUntil: 0,
        nextInkAt: 0,
        x,
        y,
        goal: { x, y },
        angle: Math.atan2(-y, -x),
        hp: C.HP,
        ready: { Q: 0, W: 0, E: 0, R: 0 },
        chargeUntil: 0,
        markedUntil: 0,
        ack: 0,
      };
    }),
  };
}

function fire(game: SkillshotState, p: ShotFighter, key: Missile['key'], echo?: { angle: number; seq: number }) {
  const { x, y, slot: owner } = p;
  const { angle, seq } = echo ?? { angle: p.angle, seq: p.ack };
  const angles = key === 'Q' && !echo ? qAngles(p, angle) : [angle];
  for (const [pellet, direction] of angles.entries()) {
    game.missiles.push({
      owner, key, angle: direction, x, y, seq, pellet, scale: projectileScale(p, key), born: game.tick,
      ricochet: hasAugment(p, 'ricochet'),
      recall: key === 'Q' && hasAugment(p, 'return'),
      unstable: key === 'Q' && hasAugment(p, 'unstable'),
      echo: !!echo,
    });
  }
  if (key === 'Q' && !echo && hasAugment(p, 'echo')) {
    (game.echoes ??= []).push({ owner, angle, seq, tick: game.tick + C.ECHO_DELAY * C.HZ });
  }
  game.effects.push({ type: 'fire', owner, key, angle, x, y, seq, tick: game.tick });
}

export function handleCommand(game: SkillshotState, id: string, raw: unknown) {
  const p = game.players.find((player) => player.id === id);
  if (!p || p.hp <= 0 || !raw || typeof raw !== 'object') return;
  const { action, seq } = raw as SkillshotInput;
  if (!Number.isSafeInteger(seq) || seq <= p.ack) return;
  if (action === 'augment') {
    const { choice, offer } = raw as Extract<SkillshotInput, { action: 'augment' }>;
    p.ack = seq;
    pickAugment(p, choice, offer, game.tick);
    return;
  }
  const { x, y } = raw as Extract<SkillshotInput, { x: number }>;
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    Math.abs(x) > 5000 ||
    Math.abs(y) > 5000 ||
    !Number.isSafeInteger(seq) ||
    seq <= p.ack ||
    (action !== 'move' && !SKILLS.includes(action))
  )
    return;
  p.ack = seq;
  if (game.pickTicks > 0) return;
  if (action === 'move') {
    p.goal = onBank(p.bank, { x, y });
    return;
  }
  if (p.chargeUntil || p.stunnedUntil > game.tick) return;
  // 역행은 첫 E의 재사용 대기시간을 재설정하지 않는다.
  if (action === 'E' && p.rewind && game.tick <= p.rewind.until) {
    const { x, y, bank } = p.rewind;
    const angle = Math.atan2(y - p.y, x - p.x);
    game.effects.push({ type: 'blink', key: 'E', tick: game.tick, owner: p.slot, x: p.x, y: p.y, angle, to: { x, y } });
    Object.assign(p, { x, y, bank, angle, goal: { x, y }, rewind: undefined });
    return;
  }
  if (p.ready[action] > game.tick) return;

  const distance = Math.hypot(y - p.y, x - p.x);
  if (action === 'E' && distance < 0.01) return;
  const angle = distance < 0.01 ? p.angle : Math.atan2(y - p.y, x - p.x);
  const event = { tick: game.tick, owner: p.slot, x: p.x, y: p.y, angle };
  if (action === 'E') {
    const to = fighterBlink(p, angle);
    if (Math.hypot(to.x - p.x, to.y - p.y) < 0.01) return;
    if (hasAugment(p, 'rewind')) {
      p.rewind = { x: p.x, y: p.y, bank: p.bank, until: game.tick + C.REWIND_TIME * C.HZ };
    }
    game.effects.push({ ...event, type: 'blink', key: action, to });
    p.x = to.x;
    p.y = to.y;
    p.bank = to.bank;
    p.goal = to;
  } else if (action === 'R') {
    p.chargeUntil = game.tick + C.CHARGE * C.HZ;
    game.effects.push({ ...event, type: 'charge', key: action });
  }
  p.angle = angle;
  p.ready[action] = game.tick + skillCooldown(p, action) * C.HZ;
  if (action === 'Q' || action === 'W') fire(game, p, action);
}

function hit(game: SkillshotState, { missile, splash }: Impact) {
  const target = game.players[1 - missile.owner];
  const { owner, key, angle } = missile;
  const caster = game.players[owner];
  // 벽 폭발만 맞으면 표식과 쿨타임에는 영향을 주지 않는다.
  if (splash) {
    target.hp = Math.max(0, target.hp - C.BLAST_DAMAGE);
    game.effects.push({ type: 'hit', tick: game.tick, key, owner, x: target.x, y: target.y, angle,
      damage: C.BLAST_DAMAGE, combo: false, splash: true });
    return;
  }
  const combo = key !== 'W' && target.markedUntil > game.tick;
  const damage = C.SHOTS[key].damage + (combo ? 2 : 0) + (missile.unstable ? C.BLAST_DAMAGE : 0);
  target.markedUntil = key === 'W' ? game.tick + C.MARK * C.HZ : 0;
  target.hp = Math.max(0, target.hp - damage);
  if (key === 'W' && hasAugment(caster, 'stun')) {
    target.stunnedUntil = game.tick + C.STUN * C.HZ;
    target.chargeUntil = 0;
  }
  if (key === 'Q') {
    // ready는 다시 사용할 수 있는 절대 시각이다. 남은 시간만 줄이고 이미 준비된 스킬은 건드리지 않는다.
    for (const k of SKILLS) {
      if (caster.ready[k] > game.tick) caster.ready[k] = Math.max(game.tick, caster.ready[k] - C.REFUND * C.HZ);
    }
  }
  game.effects.push({ type: 'hit', tick: game.tick, key, owner, x: target.x, y: target.y, angle, damage, combo });
}

const REGEN_INTERVAL = 15 * C.HZ; // 15초마다 HP +1
const REGEN_CUTOFF = 60 * C.HZ;   // 60초 이후에는 회복 없음

export function stepDuel(game: SkillshotState, random: () => number = Math.random) {
  if (game.pickTicks > 0) {
    stepSelection(game, random);
    return null;
  }
  game.tick++;
  const before = game.players.map(({ x, y }) => ({ x, y }));
  // 15초(900틱)마다 살아있는 플레이어 HP +1 회복. 60초(3600틱) 이후에는 회복 없음.
  if (game.tick <= REGEN_CUTOFF && game.tick % REGEN_INTERVAL === 0) {
    for (const p of game.players) {
      if (p.hp > 0) p.hp = Math.min(C.HP, p.hp + 1);
    }
  }
  for (const p of game.players) {
    p.goal = onBank(p.bank, p.goal);
    const next = p.chargeUntil || p.stunnedUntil > game.tick ? p : advance(p, p.goal, 1 / C.HZ, moveSpeed(p));
    const bounded = onBank(p.bank, next);
    p.x = bounded.x;
    p.y = bounded.y;
    if (p.rewind && game.tick > p.rewind.until) p.rewind = undefined;
    if (p.markedUntil <= game.tick) p.markedUntil = 0;
  }

  const hits: Impact[] = [];
  game.missiles = game.missiles.filter(m => fly(game, m, before, hits));

  // 한 틱에 여러 발이 닿으면 실제 도착 순서로 판정하고, 정확히 동시에 쓰러진 경우만 무승부.
  let koAt = Infinity;
  for (const impact of hits.sort((a, b) => a.at - b.at)) {
    if (impact.at > koAt + 1e-8) break;
    hit(game, impact);
    if (!game.players[1 - impact.missile.owner].hp) koAt = impact.at;
  }
  if (Number.isFinite(koAt)) {
    return { winnerId: game.players.find((p) => p.hp > 0)?.id ?? null, reason: 'knockout' as const };
  }
  for (const p of game.players) {
    if (p.chargeUntil === game.tick) {
      p.chargeUntil = 0;
      fire(game, p, 'R');
    }
  }
  if (game.echoes?.length) {
    game.echoes = game.echoes.filter(shot => {
      if (game.tick < shot.tick) return true;
      fire(game, game.players[shot.owner], 'Q', shot);
      return false;
    });
  }
  stepAugments(game, random);
  return null;
}
