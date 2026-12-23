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
  insideArena,
  onBank,
  type Missile,
  type ShotFighter,
  type SkillshotInput,
  type SkillshotState,
} from '@arena/shared';
import { pickAugment, stepAugments } from './augments';

export function createDuel(players: readonly Pick<ShotFighter, 'id' | 'slot'>[]): SkillshotState {
  return {
    tick: 0,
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

function fire(game: SkillshotState, p: ShotFighter, key: Missile['key']) {
  const { x, y, angle, slot: owner, ack: seq } = p;
  const angles = key === 'Q' ? qAngles(p, angle) : [angle];
  for (const [pellet, direction] of angles.entries()) {
    game.missiles.push({ owner, key, angle: direction, x, y, seq, pellet, scale: projectileScale(p, key), born: game.tick });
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
  if (action === 'move') {
    p.goal = onBank(p.bank, { x, y });
    return;
  }
  if (p.chargeUntil || p.stunnedUntil > game.tick || p.ready[action] > game.tick) return;

  const distance = Math.hypot(y - p.y, x - p.x);
  if (action === 'E' && distance < 0.01) return;
  const angle = distance < 0.01 ? p.angle : Math.atan2(y - p.y, x - p.x);
  const event = { tick: game.tick, owner: p.slot, x: p.x, y: p.y, angle };
  if (action === 'E') {
    const to = fighterBlink(p, angle);
    if (Math.hypot(to.x - p.x, to.y - p.y) < 0.01) return;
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

/** 한 틱 동안 상대 이동까지 고려한 첫 접촉 시점. 순간이동은 틱을 시작하기 전에 끝난다. */
function contact(x: number, y: number, dx: number, dy: number, radius: number) {
  const c = x * x + y * y - radius * radius;
  if (c <= 0) return 0;
  const a = dx * dx + dy * dy,
    b = x * dx + y * dy;
  const d = b * b - a * c;
  return b < 0 && d >= 0 ? (-b - Math.sqrt(d)) / a : Infinity;
}

function hit(game: SkillshotState, missile: Missile, target: ShotFighter) {
  const { owner, key, angle } = missile;
  const caster = game.players[owner];
  const combo = key !== 'W' && target.markedUntil > game.tick;
  const damage = C.SHOTS[key].damage + (combo ? 2 : 0);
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
    if (p.markedUntil <= game.tick) p.markedUntil = 0;
  }

  const hits: { missile: Missile; target: ShotFighter; at: number }[] = [];
  game.missiles = game.missiles.filter((m) => {
    const target = game.players[1 - m.owner],
      prev = before[target.slot];
    const { speed } = C.SHOTS[m.key];
    const radius = C.SHOTS[m.key].radius * (m.scale ?? 1);
    const dx = (Math.cos(m.angle) * speed) / C.HZ,
      dy = (Math.sin(m.angle) * speed) / C.HZ;
    const at = contact(
      m.x - prev.x,
      m.y - prev.y,
      dx - (target.x - prev.x),
      dy - (target.y - prev.y),
      C.RADIUS + radius,
    );
    if (at <= 1) {
      hits.push({ missile: m, target, at });
      return false;
    }
    m.x += dx;
    m.y += dy;
    return insideArena(m, radius);
  });

  // 한 틱에 여러 발이 닿으면 실제 도착 순서로 판정하고, 정확히 동시에 쓰러진 경우만 무승부.
  let koAt = Infinity;
  for (const { missile, target, at } of hits.sort((a, b) => a.at - b.at)) {
    if (at > koAt + 1e-8) break;
    hit(game, missile, target);
    if (!target.hp) koAt = at;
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
  stepAugments(game, random);
  return null;
}
