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
    Q: { speed: 730, radius: 10, damage: 1 },
    W: { speed: 610, radius: 17, damage: 0 },
    R: { speed: 1060, radius: 62, damage: 3 },
  },
  HALF_W: 550,
  HALF_H: 300,
  RIVER: 246,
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
}

export type ShotEffect = ShotPoint & { tick: number; owner: PlayerSlot; angle: number } & (
    | { type: 'fire' | 'charge'; key: Exclude<ShotKey, 'E'> }
    | { type: 'blink'; key: 'E'; to: ShotPoint }
    | { type: 'hit'; key: Exclude<ShotKey, 'E'>; damage: number; combo: boolean }
  );

export interface SkillshotState {
  tick: number;
  players: ShotFighter[];
  missiles: Missile[];
  effects: ShotEffect[];
}

const C = SKILLSHOT;
// 화면 y축은 아래로 증가한다. 강은 왼쪽 위에서 오른쪽 아래로 흐른다.
export const RIVER_NORMAL = { x: 0.8, y: -0.6 } as const;
const { x: nx, y: ny } = RIVER_NORMAL;
const tx = -ny, ty = nx;
// 이동은 캐릭터 중심으로, 투사체 피격은 RADIUS로 판정한다.
export const BANK = C.RIVER / 2;
export const sideOf = (slot: PlayerSlot) => (slot === 0 ? -1 : 1);
export const riverDistance = (p: ShotPoint) => nx * p.x + ny * p.y;
export const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(x, high));

export function fieldSize(tick: number) {
  const k = clamp((tick / C.HZ - C.SHRINK_START) / C.SHRINK_DURATION, 0, 1);
  return { w: C.HALF_W - 360 * k, h: C.HALF_H - 170 * k };
}

/** 사각형과 강둑 반평면의 교집합에서 클릭 지점과 가장 가까운 점을 찾는다. */
export function onBank(slot: PlayerSlot, p: ShotPoint, tick: number): ShotPoint {
  const { w: a, h: b } = fieldSize(tick);
  const sign = sideOf(slot);
  const x = clamp(p.x, -a, a),
    y = clamp(p.y, -b, b);
  if (sign * riverDistance({ x, y }) >= BANK) return { x, y };
  // 강둑 직선 위의 점 = 법선 * BANK + 접선 * u. 양쪽 벽으로 u 를 제한한다.
  const lo = Math.max((-a - nx * BANK) / tx, (-b - ny * BANK) / ty);
  const hi = Math.min((a - nx * BANK) / tx, (b - ny * BANK) / ty);
  const u = clamp(sign * (tx * p.x + ty * p.y), lo, hi);
  return { x: sign * (nx * BANK + tx * u), y: sign * (ny * BANK + ty * u) };
}

/** E는 방향을 바꾸지 않고 처음 만난 경계에서 멈춘다. */
export function blinkEnd(slot: PlayerSlot, from: ShotPoint, angle: number, tick: number) {
  const { w, h } = fieldSize(tick);
  const x = Math.cos(angle),
    y = Math.sin(angle);
  const limit = (distance: number, speed: number) => (speed > 1e-8 ? Math.max(0, distance / speed) : Infinity);
  const sign = sideOf(slot);
  const d = Math.min(
    C.BLINK,
    limit(w - Math.sign(x) * from.x, Math.abs(x)),
    limit(h - Math.sign(y) * from.y, Math.abs(y)),
    limit(sign * riverDistance(from) - BANK, -sign * riverDistance({ x, y })),
  );
  return { x: from.x + x * d, y: from.y + y * d };
}

export function advance(from: ShotPoint, goal: ShotPoint, seconds: number) {
  const dx = goal.x - from.x,
    dy = goal.y - from.y;
  const k = Math.min(1, (seconds * C.MOVE_SPEED) / (Math.hypot(dx, dy) || 1));
  return { x: from.x + dx * k, y: from.y + dy * k };
}
