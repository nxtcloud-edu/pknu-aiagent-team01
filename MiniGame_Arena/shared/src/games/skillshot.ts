import type { PlayerSlot } from '../room';

export const SKILLS = ['Q', 'W', 'E', 'R'] as const;
export type ShotKey = (typeof SKILLS)[number];
export type ShotPoint = { x: number; y: number };
export type SkillshotInput = ShotPoint & { action: ShotKey | 'move'; seq: number };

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
  SHRINK_START: 60,
  SHRINK_DURATION: 60,
} as const;

export interface ShotFighter extends ShotPoint {
  id: string;
  slot: PlayerSlot;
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

export function bankSize(tick: number) {
  const k = clamp((tick / C.HZ - C.SHRINK_START) / C.SHRINK_DURATION, 0, 1);
  const depth = C.BANK_DEPTH - 105 * k;
  const inner = C.INNER_LENGTH - 100 * k,
    outer = C.OUTER_LENGTH - 40 * k;
  return { depth, inner, outer, far: BANK + depth, slope: (inner - outer) / depth };
}

export function bankPoint(slot: PlayerSlot, r: number, t: number): ShotPoint {
  const sign = sideOf(slot);
  return { x: sign * (nx * r + tx * t), y: sign * (ny * r + ty * t) };
}

export function bankPolygon(slot: PlayerSlot, tick: number): ShotPoint[] {
  const { far, inner, outer } = bankSize(tick);
  return [
    [BANK, -inner],
    [BANK, inner],
    [far, outer],
    [far, -outer],
  ].map(([r, t]) => bankPoint(slot, r, t));
}

export function arenaPolygon(tick: number): ShotPoint[] {
  const { far, inner, outer } = bankSize(tick);
  return [
    [-far, -outer],
    [-BANK, -inner],
    [BANK, -inner],
    [far, -outer],
    [far, outer],
    [BANK, inner],
    [-BANK, inner],
    [-far, outer],
  ].map(([r, t]) => bankPoint(1, r, t));
}

export function fieldSize(tick: number) {
  const { far, inner, outer } = bankSize(tick);
  return {
    w: Math.max(nx * far + tx * outer, nx * BANK + tx * inner),
    h: Math.max(-ny * far + ty * outer, -ny * BANK + ty * inner),
  };
}

export function insideBank(slot: PlayerSlot, p: ShotPoint, tick: number, epsilon = 1e-7) {
  const { far, inner, slope } = bankSize(tick);
  const r = sideOf(slot) * riverDistance(p);
  return r >= BANK - epsilon && r <= far + epsilon && Math.abs(riverAlong(p)) + slope * (r - BANK) <= inner + epsilon;
}

export function insideArena(p: ShotPoint, tick: number, margin = 0) {
  const { far, inner, slope } = bankSize(tick);
  const r = Math.abs(riverDistance(p)),
    t = Math.abs(riverAlong(p));
  return (
    r <= far + margin && t <= inner + margin && t + slope * (r - BANK) <= inner + margin * Math.sqrt(1 + slope * slope)
  );
}

/** 육지 내부는 보정하지 않고, 외부 클릭만 사다리꼴의 가장 가까운 변으로 투영한다. */
export function onBank(slot: PlayerSlot, p: ShotPoint, tick: number): ShotPoint {
  if (insideBank(slot, p, tick, 0)) return { x: p.x, y: p.y };
  const vertices = bankPolygon(slot, tick);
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
export function blinkEnd(slot: PlayerSlot, from: ShotPoint, angle: number, tick: number) {
  const { far, inner, slope } = bankSize(tick);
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

export function advance(from: ShotPoint, goal: ShotPoint, seconds: number) {
  const dx = goal.x - from.x,
    dy = goal.y - from.y;
  const k = Math.min(1, (seconds * C.MOVE_SPEED) / (Math.hypot(dx, dy) || 1));
  return { x: from.x + dx * k, y: from.y + dy * k };
}
