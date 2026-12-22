import { SPINTOP as C, type SpinTopInput, type SpinTopState } from '@arena/shared';

/** 팽이 대전 물리 — 순수 함수로 구성해 서버 세션과 테스트에서 재사용한다 */

interface Top {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 입력 방향 */
  ix: number;
  iy: number;
  dashQueued: boolean;
  /** 돌진 효과가 남은 시간(초) */
  dashTime: number;
  /** 돌진 쿨다운 남은 시간(초) */
  cooldown: number;
  out: boolean;
  fall: number;
}

export interface RoundOutcome {
  winnerId: string | null;
  reason: 'ringout' | 'timeout';
}

export interface World {
  t: number;
  arenaRadius: number;
  tops: Top[];
  clash: SpinTopState['clash'];
  /** 판정이 났지만 낙하 연출 중인 결과 */
  pending: RoundOutcome | null;
  endIn: number;
}

const TAU = Math.PI * 2;

export function createWorld(playerIds: readonly string[]): World {
  return {
    t: 0,
    arenaRadius: C.ARENA_RADIUS,
    tops: playerIds.map((id, i) => ({
      id,
      x: i === 0 ? -C.SPAWN_OFFSET : C.SPAWN_OFFSET,
      y: 0,
      vx: 0,
      vy: 0,
      ix: 0,
      iy: 0,
      dashQueued: false,
      dashTime: 0,
      cooldown: 0,
      out: false,
      fall: 0,
    })),
    clash: { seq: 0, x: 0, y: 0, power: 0 },
    pending: null,
    endIn: 0,
  };
}

export function applyInput(world: World, playerId: string, input: SpinTopInput): void {
  const top = world.tops.find((t) => t.id === playerId);
  if (!top || top.out) return;
  const len = Math.hypot(input.x, input.y);
  top.ix = len > 1 ? input.x / len : input.x;
  top.iy = len > 1 ? input.y / len : input.y;
  if (input.dash) top.dashQueued = true;
}

export function arenaRadiusAt(t: number): number {
  const shrinkFor = t - C.SHRINK_START_SEC;
  if (shrinkFor <= 0) return C.ARENA_RADIUS;
  return Math.max(C.ARENA_MIN_RADIUS, C.ARENA_RADIUS - shrinkFor * C.SHRINK_PER_SEC);
}

/** 한 스텝 진행. 결과가 확정되면(낙하 연출 종료 후) RoundOutcome 을 반환 */
export function stepWorld(world: World, dt: number): RoundOutcome | null {
  world.t += dt;
  world.arenaRadius = arenaRadiusAt(world.t);
  for (const top of world.tops) moveTop(world, top, dt);
  resolveClash(world);

  if (world.pending) {
    world.endIn -= dt;
    markFallen(world); // 연출용: 결과는 바뀌지 않는다
  } else {
    detectOutcome(world);
  }
  return world.pending && world.endIn <= 0 ? world.pending : null;
}

function moveTop(world: World, top: Top, dt: number): void {
  top.cooldown = Math.max(0, top.cooldown - dt);
  top.dashTime = Math.max(0, top.dashTime - dt);

  if (top.out) {
    top.fall = Math.min(1, top.fall + dt / C.FALL_DURATION_SEC);
    const drag = Math.exp(-1.2 * dt);
    top.vx *= drag;
    top.vy *= drag;
    top.x += top.vx * dt;
    top.y += top.vy * dt;
    return;
  }

  if (top.dashQueued) {
    top.dashQueued = false;
    if (top.cooldown <= 0) {
      const [dx, dy] = dashDirection(world, top);
      top.vx = top.vx * 0.25 + dx * C.DASH_SPEED;
      top.vy = top.vy * 0.25 + dy * C.DASH_SPEED;
      top.dashTime = C.DASH_DURATION_SEC;
      top.cooldown = C.DASH_COOLDOWN_SEC;
    }
  }

  // 입력 가속 + 중심으로 끌어당기는 경사
  top.vx += (top.ix * C.MOVE_ACCEL - (top.x / C.ARENA_RADIUS) * C.BOWL_PULL) * dt;
  top.vy += (top.iy * C.MOVE_ACCEL - (top.y / C.ARENA_RADIUS) * C.BOWL_PULL) * dt;
  const damping = Math.exp(-C.DAMPING * dt);
  top.vx *= damping;
  top.vy *= damping;
  top.x += top.vx * dt;
  top.y += top.vy * dt;
}

/** 입력 방향 → 없으면 상대 방향 → 없으면 진행 방향으로 돌진 */
function dashDirection(world: World, top: Top): [number, number] {
  if (top.ix !== 0 || top.iy !== 0) return normalize(top.ix, top.iy);
  const rival = world.tops.find((t) => t !== top && !t.out);
  if (rival) return normalize(rival.x - top.x, rival.y - top.y);
  return normalize(top.vx, top.vy);
}

function normalize(x: number, y: number): [number, number] {
  const len = Math.hypot(x, y);
  if (len > 1e-6) return [x / len, y / len];
  const a = Math.random() * TAU;
  return [Math.cos(a), Math.sin(a)];
}

/** 팽이끼리 충돌: 겹침 해소 + 탄성 충돌 + 기본 반발력 + 돌진 보너스 넉백 */
function resolveClash(world: World): void {
  const [a, b] = world.tops;
  if (!a || !b || a.out || b.out) return;

  let nx = b.x - a.x;
  let ny = b.y - a.y;
  const dist = Math.hypot(nx, ny);
  const minDist = C.TOP_RADIUS * 2;
  if (dist >= minDist) return;
  if (dist < 1e-6) {
    nx = 1;
    ny = 0;
  } else {
    nx /= dist;
    ny /= dist;
  }

  const push = (minDist - dist) / 2;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;

  const approach = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (approach <= 0) return; // 이미 멀어지는 중

  const aDash = a.dashTime > 0;
  const bDash = b.dashTime > 0;
  const base = ((1 + C.RESTITUTION) * approach) / 2 + C.CLASH_BOOST;
  const onA = base * (bDash ? C.DASH_HIT_MULT : 1) * (aDash ? C.DASH_RECOIL_MULT : 1);
  const onB = base * (aDash ? C.DASH_HIT_MULT : 1) * (bDash ? C.DASH_RECOIL_MULT : 1);
  a.vx -= nx * onA;
  a.vy -= ny * onA;
  b.vx += nx * onB;
  b.vy += ny * onB;
  a.dashTime = 0;
  b.dashTime = 0;

  world.clash = {
    seq: world.clash.seq + 1,
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    power: Math.min(1, (onA + onB) / 2200),
  };
}

function isOutside(world: World, top: Top): boolean {
  return Math.hypot(top.x, top.y) > world.arenaRadius;
}

function markFallen(world: World): Top[] {
  const fallen = world.tops.filter((t) => !t.out && isOutside(world, t));
  for (const t of fallen) t.out = true;
  return fallen;
}

function detectOutcome(world: World): void {
  const fallen = markFallen(world);
  if (fallen.length > 0) {
    const alive = world.tops.filter((t) => !t.out);
    world.pending = { winnerId: alive.length === 1 ? alive[0].id : null, reason: 'ringout' };
    world.endIn = C.FALL_DURATION_SEC;
    return;
  }
  if (world.t >= C.TIME_LIMIT_SEC) {
    // 시간 초과: 중심에 더 가까운 쪽 판정승
    const [a, b] = world.tops;
    const da = a ? Math.hypot(a.x, a.y) : Infinity;
    const db = b ? Math.hypot(b.x, b.y) : Infinity;
    const winner = Math.abs(da - db) < 1 ? null : da < db ? a : b;
    world.pending = { winnerId: winner?.id ?? null, reason: 'timeout' };
    world.endIn = 0;
  }
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

export function snapshot(world: World): SpinTopState {
  return {
    t: Math.round(world.t * 1000),
    arenaRadius: r1(world.arenaRadius),
    timeLeft: Math.max(0, Math.ceil(C.TIME_LIMIT_SEC - world.t)),
    players: world.tops.map((t) => ({
      id: t.id,
      x: r1(t.x),
      y: r1(t.y),
      vx: r1(t.vx),
      vy: r1(t.vy),
      dashing: t.dashTime > 0,
      cooldown: r2(t.cooldown / C.DASH_COOLDOWN_SEC),
      out: t.out,
      fall: r2(t.fall),
    })),
    clash: { seq: world.clash.seq, x: r1(world.clash.x), y: r1(world.clash.y), power: r2(world.clash.power) },
  };
}
