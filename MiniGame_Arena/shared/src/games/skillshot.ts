import type { PlayerSlot } from '../room';

export const SKILLS = ['Q', 'W', 'E', 'R'] as const;
export type ShotKey = (typeof SKILLS)[number];
export type ShotPoint = { x: number; y: number };
export const AUGMENT_IDS = ['riverstep', 'haste', 'triple', 'cooldown', 'large', 'stun', 'ink'] as const;
export type AugmentId = (typeof AUGMENT_IDS)[number];
export type SkillshotInput =
  | (ShotPoint & { action: ShotKey | 'move'; seq: number })
  | { action: 'augment'; seq: number; offer: number; choice: AugmentId };
export const AUGMENT_INFO: Record<AugmentId, { name: string; description: string; icon: string; color: string }> = {
  riverstep: {
    name: '강 도약',
    description: 'E 사거리가 늘어나 강을 건너 반대편 진영에 착지합니다.',
    icon: '↗',
    color: '#76e9ff',
  },
  haste: { name: '초고속 이동', description: '이동 속도가 3배가 됩니다.', icon: '»', color: '#79ffbe' },
  triple: { name: '삼중 에너지탄', description: 'Q가 부채꼴로 3발씩 나갑니다.', icon: '⋔', color: '#7dd9ff' },
  cooldown: {
    name: '가속 회로',
    description: '모든 스킬의 쿨타임과 현재 남은 시간이 절반으로 줄어듭니다.',
    icon: '◷',
    color: '#dab0ff',
  },
  large: { name: '확장 탄두', description: 'Q·W·R 투사체의 크기가 1.5배가 됩니다.', icon: '◈', color: '#ffbc70' },
  stun: {
    name: '충격 표식',
    description: 'W에 맞은 상대가 1초간 기절합니다. 궁극기 충전을 끊습니다.',
    icon: 'ϟ',
    color: '#ffe57c',
  },
  ink: {
    name: '먹물 안개',
    description: '10초마다 상대 화면에 3초간 검은 안개를 뿌립니다.',
    icon: '●',
    color: '#bc9eff',
  },
};

export const SKILLSHOT = {
  HZ: 60,
  HP: 10,
  RADIUS: 21,
  MOVE_SPEED: 305,
  BLINK: 175,
  // 초 단위 스킬 시간은 시뮬레이션에서 정수 틱으로 변환한다.
  CD: { Q: 1.5, W: 6, E: 8, R: 20 },
  CHARGE: 0.8,
  MARK: 4,
  REFUND: 1,
  SHOTS: {
    Q: { speed: 876, radius: 10, damage: 1 },
    W: { speed: 732, radius: 17, damage: 0 },
    R: { speed: 1272, radius: 62, damage: 3 },
  },
  HALF_W: 313,
  HALF_H: 282,
  RIVER: 180,
  BANK_DEPTH: 200,
  INNER_LENGTH: 260,
  OUTER_LENGTH: 135,
  AUGMENT_INTERVAL: 20,
  AUGMENT_PICK_TIME: 7,
  AUGMENT_LIMIT: 5,
  STUN: 1,
  INK_INTERVAL: 10,
  INK_DURATION: 3,
  LARGE_SCALE: 1.5,
  TRIPLE_ANGLE: Math.PI / 9,
} as const;

export interface AugmentOffer {
  round: number;
  options: AugmentId[];
  expiresAt: number;
}

export interface ShotFighter extends ShotPoint {
  id: string;
  slot: PlayerSlot;
  bank: PlayerSlot;
  augments: AugmentId[];
  augmentOffer: AugmentOffer | null;
  stunnedUntil: number;
  inkUntil: number;
  nextInkAt: number;
  goal: ShotPoint;
  angle: number;
  hp: number;
  /** 발사 가능·표식 해제·궁극기 발사 시점. 모두 서버의 절대 틱. */
  ready: Record<ShotKey, number>;
  markedUntil: number;
  chargeUntil: number;
  ack: number;
}

export interface Missile extends ShotPoint {
  owner: PlayerSlot;
  key: Exclude<ShotKey, 'E'>;
  angle: number;
  born: number;
  seq?: number;
  pellet?: number;
  scale?: number;
}

export type ShotEffect = ShotPoint & { tick: number; owner: PlayerSlot; angle: number; seq?: number } & (
    | { type: 'fire' | 'charge'; key: Exclude<ShotKey, 'E'> }
    | { type: 'blink'; key: 'E'; to: ShotPoint }
    | { type: 'hit'; key: Exclude<ShotKey, 'E'>; damage: number; combo: boolean }
  );

export interface SkillshotState {
  /** 같은 틱에 여러 입력이 처리되어도 전송 순서를 구분하는 스냅샷 번호. */
  revision?: number;
  tick: number;
  players: ShotFighter[];
  missiles: Missile[];
  effects: ShotEffect[];
}

const C = SKILLSHOT;
// 화면 y축은 아래로 증가한다. 강은 왼쪽 위에서 오른쪽 아래로 흐른다.
export const RIVER_NORMAL = { x: 0.8, y: -0.6 } as const;
const { x: nx, y: ny } = RIVER_NORMAL;
const tx = -ny,
  ty = nx;
// 이동은 캐릭터 중심으로, 투사체 피격은 RADIUS로 판정한다.
export const BANK = C.RIVER / 2;
export const sideOf = (slot: PlayerSlot) => (slot === 0 ? -1 : 1);
export const riverDistance = (p: ShotPoint) => nx * p.x + ny * p.y;
export const riverAlong = (p: ShotPoint) => tx * p.x + ty * p.y;
export const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(x, high));

const SHAPE = Object.freeze({
  depth: C.BANK_DEPTH,
  inner: C.INNER_LENGTH,
  outer: C.OUTER_LENGTH,
  far: BANK + C.BANK_DEPTH,
  slope: (C.INNER_LENGTH - C.OUTER_LENGTH) / C.BANK_DEPTH,
});
export const bankSize = () => SHAPE;

export function bankPoint(slot: PlayerSlot, r: number, t: number): ShotPoint {
  const sign = sideOf(slot);
  return { x: sign * (nx * r + tx * t), y: sign * (ny * r + ty * t) };
}

function makeBank(slot: PlayerSlot): ShotPoint[] {
  const { far, inner, outer } = SHAPE;
  return [
    [BANK, -inner],
    [BANK, inner],
    [far, outer],
    [far, -outer],
  ].map(([r, t]) => bankPoint(slot, r, t));
}
const BANK_POLYGONS = [Object.freeze(makeBank(0)), Object.freeze(makeBank(1))] as const;
export const bankPolygon = (slot: PlayerSlot): readonly ShotPoint[] => BANK_POLYGONS[slot];

const ARENA_POLYGON = Object.freeze(
  [
    [-SHAPE.far, -SHAPE.outer],
    [-BANK, -SHAPE.inner],
    [BANK, -SHAPE.inner],
    [SHAPE.far, -SHAPE.outer],
    [SHAPE.far, SHAPE.outer],
    [BANK, SHAPE.inner],
    [-BANK, SHAPE.inner],
    [-SHAPE.far, SHAPE.outer],
  ].map(([r, t]) => bankPoint(1, r, t)),
);
export const arenaPolygon = (): readonly ShotPoint[] => ARENA_POLYGON;
const FIELD_SIZE = Object.freeze({ w: C.HALF_W, h: C.HALF_H });
export const fieldSize = () => FIELD_SIZE;

export function insideBank(slot: PlayerSlot, p: ShotPoint, epsilon = 1e-7) {
  const { far, inner, slope } = SHAPE;
  const r = sideOf(slot) * riverDistance(p);
  return r >= BANK - epsilon && r <= far + epsilon && Math.abs(riverAlong(p)) + slope * (r - BANK) <= inner + epsilon;
}

export function insideArena(p: ShotPoint, margin = 0) {
  const { far, inner, slope } = SHAPE;
  const r = Math.abs(riverDistance(p)),
    t = Math.abs(riverAlong(p));
  return (
    r <= far + margin && t <= inner + margin && t + slope * (r - BANK) <= inner + margin * Math.sqrt(1 + slope * slope)
  );
}

/** 육지 내부는 보정하지 않고, 외부 클릭만 사다리꼴의 가장 가까운 변으로 투영한다. */
export function onBank(slot: PlayerSlot, p: ShotPoint): ShotPoint {
  if (insideBank(slot, p, 0)) return { x: p.x, y: p.y };
  const vertices = BANK_POLYGONS[slot];
  let nearest = vertices[0],
    best = Infinity;
  for (let i = 0; i < 4; i++) {
    const a = vertices[i],
      b = vertices[(i + 1) % 4],
      dx = b.x - a.x,
      dy = b.y - a.y;
    const k = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy), 0, 1);
    const candidate = { x: a.x + k * dx, y: a.y + k * dy };
    const d = (candidate.x - p.x) ** 2 + (candidate.y - p.y) ** 2;
    if (d < best) {
      best = d;
      nearest = candidate;
    }
  }
  return nearest;
}

/** E는 방향을 바꾸지 않고 처음 만난 경계에서 멈춘다. */
export function blinkEnd(slot: PlayerSlot, from: ShotPoint, angle: number) {
  const { far, inner, slope } = SHAPE;
  const x = Math.cos(angle),
    y = Math.sin(angle);
  const limit = (distance: number, speed: number) => (speed > 1e-12 ? Math.max(0, distance / speed) : Infinity);
  const sign = sideOf(slot);
  const r = sign * riverDistance(from),
    t = sign * riverAlong(from);
  const dr = sign * riverDistance({ x, y }),
    dt = sign * riverAlong({ x, y });
  const d = Math.min(
    C.BLINK,
    limit(r - BANK, -dr),
    limit(far - r, dr),
    limit(inner - t - slope * (r - BANK), dt + slope * dr),
    limit(inner + t - slope * (r - BANK), -dt + slope * dr),
  );
  return { x: from.x + x * d, y: from.y + y * d };
}

export function advance(from: ShotPoint, goal: ShotPoint, seconds: number, speed: number = C.MOVE_SPEED) {
  const dx = goal.x - from.x,
    dy = goal.y - from.y;
  const k = Math.min(1, (seconds * speed) / (Math.hypot(dx, dy) || 1));
  return { x: from.x + dx * k, y: from.y + dy * k };
}

export const hasAugment = (p: Pick<ShotFighter, 'augments'>, id: AugmentId) => p.augments.includes(id);
export const moveSpeed = (p: Pick<ShotFighter, 'augments'>) => C.MOVE_SPEED * (hasAugment(p, 'haste') ? 3 : 1);
export const skillCooldown = (p: Pick<ShotFighter, 'augments'>, key: ShotKey) =>
  C.CD[key] * (hasAugment(p, 'cooldown') ? 0.5 : 1);
export const projectileScale = (p: Pick<ShotFighter, 'augments'>) => (hasAugment(p, 'large') ? C.LARGE_SCALE : 1);
export const qAngles = (p: Pick<ShotFighter, 'augments'>, angle: number) =>
  hasAugment(p, 'triple') ? [angle - C.TRIPLE_ANGLE, angle, angle + C.TRIPLE_ANGLE] : [angle];

/** 강 도약은 광선과 양쪽 육지의 교차 구간을 구해, 사거리 내 가장 먼 육지에만 착지한다. */
export function fighterBlink(p: Pick<ShotFighter, 'bank' | 'augments' | 'x' | 'y'>, angle: number) {
  if (!hasAugment(p, 'riverstep')) return { ...blinkEnd(p.bank, p, angle), bank: p.bank };
  const range = C.BLINK + C.RIVER,
    dx = Math.cos(angle),
    dy = Math.sin(angle);
  let best = { x: p.x, y: p.y, bank: p.bank },
    distance = 0;
  for (const bank of [p.bank, (1 - p.bank) as PlayerSlot]) {
    const sign = sideOf(bank),
      r = sign * riverDistance(p),
      t = sign * riverAlong(p);
    const dr = sign * riverDistance({ x: dx, y: dy }),
      dt = sign * riverAlong({ x: dx, y: dy });
    let lo = 0,
      hi = range;
    for (const [gap, speed] of [
      [r - BANK, -dr],
      [SHAPE.far - r, dr],
      [SHAPE.inner - t - SHAPE.slope * (r - BANK), dt + SHAPE.slope * dr],
      [SHAPE.inner + t - SHAPE.slope * (r - BANK), -dt + SHAPE.slope * dr],
    ]) {
      if (Math.abs(speed) < 1e-12) {
        if (gap < -1e-7) {
          hi = -1;
          break;
        }
      } else if (speed > 0) hi = Math.min(hi, gap / speed);
      else lo = Math.max(lo, gap / speed);
    }
    if (hi >= lo - 1e-7 && hi > distance && hi >= 0) {
      const candidate = { x: p.x + dx * hi, y: p.y + dy * hi, bank };
      if (insideBank(bank, candidate)) {
        best = candidate;
        distance = hi;
      }
    }
  }
  return best;
}
