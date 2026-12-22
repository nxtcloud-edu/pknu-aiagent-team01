import {
  AIRHOCKEY as C,
  airHockeySide,
  type AirHockeyInput,
  type AirHockeySide,
  type AirHockeyState,
  type PlayerSlot,
} from '@arena/shared';

/** 에어하키 물리 — 순수 함수로 구성해 서버 세션과 테스트에서 재사용한다 */

interface Mallet {
  id: string;
  side: AirHockeySide;
  x: number;
  y: number;
  /** 실제로 움직인 속도. 퍽을 칠 때의 힘이 된다 */
  vx: number;
  vy: number;
  target: { x: number; y: number } | null;
  // smashQueued: boolean;
  /** 스매시 돌진이 남은 시간(초)과 방향 */
  smashTime: number;
  smashX: number;
  smashY: number;
  /** 스매시 쿨다운 남은 시간(초) */
  cooldown: number;
  score: number;
}

interface Puck {
  x: number;
  y: number;
  vx: number;
  vy: number;
  live: boolean;
}

export interface RoundOutcome {
  winnerId: string | null;
  reason: 'goal' | 'goldengoal' | 'timeout';
  /** slot 순 최종 점수 [P1, P2] */
  score: [number, number];
}

export interface World {
  t: number;
  /** 현재 경기 구간이 끝나는 시뮬레이션 시각(초) */
  deadline: number;
  mallets: Mallet[];
  puck: Puck;
  overtime: boolean;
  hit: AirHockeyState['hit'];
  bounce: AirHockeyState['bounce'];
  goal: AirHockeyState['goal'];
  /** 골이 들어간 뒤 다음 퍽이 나올 때까지 남은 시간(초) */
  resumeIn: number;
  /** 다음 퍽을 받을 쪽 (방금 실점한 쪽) */
  serveSide: AirHockeySide;
  /** 판정이 났지만 골 연출 중인 결과 */
  pending: RoundOutcome | null;
  endIn: number;
}

const HX = C.TABLE_LENGTH / 2;
const HY = C.TABLE_WIDTH / 2;
const GOAL_HALF = C.GOAL_WIDTH / 2;
/** 이보다 약한 접촉은 이펙트를 보내지 않는다 (벽을 스치거나 말렛으로 살살 미는 경우) */
const BOUNCE_EFFECT_MIN_SPEED = 160;
const HIT_EFFECT_MIN_IMPULSE = 90;

export function createWorld(players: readonly { id: string; slot: PlayerSlot }[]): World {
  return {
    t: 0,
    deadline: C.TIME_LIMIT_SEC,
    mallets: players.map((p) => {
      const side = airHockeySide(p.slot);
      return {
        id: p.id,
        side,
        x: side * C.MALLET_START_X,
        y: 0,
        vx: 0,
        vy: 0,
        target: null,
        // smashQueued: false,
        smashTime: 0,
        smashX: -side,
        smashY: 0,
        cooldown: 0,
        score: 0,
      };
    }),
    // 첫 퍽은 센터에 놓고 둘이 동시에 달려든다
    puck: { x: 0, y: 0, vx: 0, vy: 0, live: true },
    overtime: false,
    hit: { seq: 0, x: 0, y: 0, power: 0, smash: false },
    bounce: { seq: 0, x: 0, y: 0, power: 0 },
    goal: { seq: 0, scorerId: null, x: 0, y: 0 },
    resumeIn: 0,
    serveSide: -1,
    pending: null,
    endIn: 0,
  };
}

export function applyInput(world: World, playerId: string, input: AirHockeyInput): void {
  const mallet = world.mallets.find((m) => m.id === playerId);
  if (!mallet) return;
  mallet.target = 'stop' in input ? null : { x: input.targetX, y: input.targetY };
  if (mallet.target) confineMallet(mallet.target, mallet.side);
  // 스매시 비활성화: if (input.smash) mallet.smashQueued = true;
}

/** 한 스텝 진행. 결과가 확정되면(골 연출이 끝난 뒤) RoundOutcome 을 반환 */
export function stepWorld(world: World, dt: number): RoundOutcome | null {
  world.t += dt;
  // for (const mallet of world.mallets) startSmash(world, mallet);
  const h = dt / C.SUBSTEPS;
  for (let i = 0; i < C.SUBSTEPS; i++) {
    for (const mallet of world.mallets) moveMallet(mallet, h);
    if (world.puck.live) {
      movePuck(world, h);
      detectGoal(world);
    } else {
      slideIntoGoal(world.puck, h);
    }
  }

  if (world.pending) {
    world.endIn -= dt;
    return world.endIn <= 0 ? world.pending : null;
  }
  if (!world.puck.live) {
    world.resumeIn -= dt;
    if (world.resumeIn <= 0) servePuck(world);
  }
  checkTime(world);
  return world.pending && world.endIn <= 0 ? world.pending : null;
}

// /** 스매시 요청 처리: 쿨다운이 끝났으면 돌진을 시작한다 */
// function startSmash(world: World, m: Mallet): void {
//   if (!m.smashQueued) return;
//   m.smashQueued = false;
//   if (m.cooldown > 0) return;
//   [m.smashX, m.smashY] = smashDirection(world, m);
//   m.smashTime = C.SMASH_DURATION_SEC;
//   m.cooldown = C.SMASH_COOLDOWN_SEC;
// }
//
// /** 누르고 있는 방향 → 없으면 퍽 쪽 → 퍽이 없으면 상대 골문 쪽 */
// function smashDirection(world: World, m: Mallet): [number, number] {
//   if (Math.hypot(m.ix, m.iy) > 0.1) return normalize(m.ix, m.iy, m.side);
//   const p = world.puck;
//   if (p.live) return normalize(p.x - m.x, p.y - m.y, m.side);
//   return [-m.side, 0];
// }
//
// function normalize(x: number, y: number, side: AirHockeySide): [number, number] {
//   const len = Math.hypot(x, y);
//   return len > 1e-6 ? [x / len, y / len] : [-side, 0];
// }

function moveMallet(m: Mallet, h: number): void {
  const ox = m.x;
  const oy = m.y;
  if (m.target) {
    const dx = m.target.x - ox;
    const dy = m.target.y - oy;
    const distance = Math.hypot(dx, dy);
    // 매 서브스텝마다 남은 거리로 속도를 갱신하고, 마지막 이동은 목표에서 멈춘다.
    const speed = Math.min(C.MALLET_MAX_SPEED, C.MALLET_BASE_SPEED + distance * C.MALLET_DISTANCE_GAIN);
    const step = speed * h;
    const k = distance > step ? step / distance : 1;
    m.x += dx * k;
    m.y += dy * k;
  }
  m.vx = (m.x - ox) / h;
  m.vy = (m.y - oy) / h;
}

/** 말렛은 테이블 안, 자기 진영(센터라인 안쪽)에만 있을 수 있다 */
function confineMallet(m: { x: number; y: number }, side: AirHockeySide): void {
  const r = C.MALLET_RADIUS;
  m.x = side < 0 ? clamp(m.x, -HX + r, -r) : clamp(m.x, r, HX - r);
  m.y = clamp(m.y, -HY + r, HY - r);
  const corner = cornerPush(m.x, m.y, r);
  if (corner) {
    m.x = corner.x;
    m.y = corner.y;
  }
}

function movePuck(world: World, h: number): void {
  const p = world.puck;
  const drag = Math.exp(-C.PUCK_DAMPING * h);
  p.vx *= drag;
  p.vy *= drag;
  p.x += p.vx * h;
  p.y += p.vy * h;
  // 말렛과 벽 사이에 끼는 경우처럼 서로 밀어내는 충돌은 몇 번 반복해서 푼다
  for (let i = 0; i < 2; i++) {
    collideTable(world);
    for (const mallet of world.mallets) collideMallet(world, mallet);
  }
  collideTable(world);
  limitSpeed(p);
}

/** 반지름 r 인 원이 둥근 모서리 밖으로 나갔으면 되돌릴 위치와 바깥 방향 법선을 돌려준다 */
function cornerPush(x: number, y: number, r: number): { x: number; y: number; nx: number; ny: number } | null {
  const ix = HX - C.CORNER_RADIUS;
  const iy = HY - C.CORNER_RADIUS;
  if (Math.abs(x) <= ix || Math.abs(y) <= iy) return null;
  const ox = Math.sign(x) * ix;
  const oy = Math.sign(y) * iy;
  const dist = Math.hypot(x - ox, y - oy);
  const limit = C.CORNER_RADIUS - r;
  if (dist <= limit) return null;
  const nx = (x - ox) / dist;
  const ny = (y - oy) / dist;
  return { x: ox + nx * limit, y: oy + ny * limit, nx, ny };
}

/** 퍽과 테이블(벽·둥근 모서리·골대) 충돌. 골문 입구에는 벽이 없다 */
function collideTable(world: World): void {
  const p = world.puck;
  const r = C.PUCK_RADIUS;
  const corner = cornerPush(p.x, p.y, r);
  if (corner) {
    p.x = corner.x;
    p.y = corner.y;
    bounce(world, corner.nx, corner.ny, p.x + corner.nx * r, p.y + corner.ny * r);
    return;
  }

  if (p.y < -HY + r) {
    p.y = -HY + r;
    bounce(world, 0, -1, p.x, -HY);
  } else if (p.y > HY - r) {
    p.y = HY - r;
    bounce(world, 0, 1, p.x, HY);
  }

  if (Math.abs(p.y) >= GOAL_HALF) {
    if (p.x < -HX + r) {
      p.x = -HX + r;
      bounce(world, -1, 0, -HX, p.y);
    } else if (p.x > HX - r) {
      p.x = HX - r;
      bounce(world, 1, 0, HX, p.y);
    }
    return;
  }

  // 골문 입구: 양쪽 골대 모서리에만 부딪힌다
  const gx = p.x < 0 ? -HX : HX;
  for (const gy of [-GOAL_HALF, GOAL_HALF]) {
    const dx = p.x - gx;
    const dy = p.y - gy;
    const dist = Math.hypot(dx, dy);
    if (dist >= r || dist < 1e-6) continue;
    p.x = gx + (dx / dist) * r;
    p.y = gy + (dy / dist) * r;
    bounce(world, -dx / dist, -dy / dist, gx, gy);
  }
}

/** (nx, ny) = 퍽에서 벽 쪽으로 향하는 법선. 벽으로 들어가던 속도 성분만 반사한다 */
function bounce(world: World, nx: number, ny: number, x: number, y: number): void {
  const p = world.puck;
  const into = p.vx * nx + p.vy * ny;
  if (into <= 0) return;
  p.vx -= (1 + C.WALL_RESTITUTION) * into * nx;
  p.vy -= (1 + C.WALL_RESTITUTION) * into * ny;
  if (into >= BOUNCE_EFFECT_MIN_SPEED) {
    world.bounce = { seq: world.bounce.seq + 1, x, y, power: Math.min(1, into / C.PUCK_MAX_SPEED) };
  }
}

/**
 * 말렛은 질량이 무한대인 것처럼 취급한다: 퍽만 밀려나고, 말렛의 속도가 퍽에 실린다.
 * 스매시 돌진 중에 앞쪽으로 맞힌 퍽은 맞은 방향과 입력 방향을 섞은 쪽으로 강하게 날아간다.
 */
function collideMallet(world: World, m: Mallet): void {
  const p = world.puck;
  const minDist = C.PUCK_RADIUS + C.MALLET_RADIUS;
  let dx = p.x - m.x;
  let dy = p.y - m.y;
  if (dx * dx + dy * dy >= minDist * minDist) return;
  // 정확히 일직선으로 끼면(벽이나 상대 말렛 사이) 빠져나갈 방향이 없으므로 아주 살짝 비튼다
  if (Math.abs(dx) < 1e-3) dx = (Math.random() - 0.5) * 0.5;
  if (Math.abs(dy) < 1e-3) dy = (Math.random() - 0.5) * 0.5;
  const dist = Math.hypot(dx, dy);
  const nx = dx / dist;
  const ny = dy / dist;
  p.x = m.x + nx * minDist;
  p.y = m.y + ny * minDist;
  const hitX = m.x + nx * C.MALLET_RADIUS;
  const hitY = m.y + ny * C.MALLET_RADIUS;

  /* 스매시 타격 비활성화
  if (m.smashTime > 0 && nx * m.smashX + ny * m.smashY > 0) {
    const ax = nx * (1 - C.SMASH_AIM) + m.smashX * C.SMASH_AIM;
    const ay = ny * (1 - C.SMASH_AIM) + m.smashY * C.SMASH_AIM;
    const len = Math.hypot(ax, ay);
    p.vx = (ax / len) * C.SMASH_PUCK_SPEED;
    p.vy = (ay / len) * C.SMASH_PUCK_SPEED;
    m.smashTime = 0; // 한 번 치면 돌진이 끝난다
    world.hit = { seq: world.hit.seq + 1, x: hitX, y: hitY, power: 1, smash: true };
    return;
  }
  */

  const approach = (p.vx - m.vx) * nx + (p.vy - m.vy) * ny;
  if (approach >= 0) return; // 이미 멀어지는 중
  // 퍽을 밀어내는 말렛의 속도만 증폭해 정지한 말렛의 반발력은 유지한다.
  const strike = Math.max(0, m.vx * nx + m.vy * ny);
  const impulse = (1 + C.MALLET_RESTITUTION) * (-approach + strike * (C.PUCK_HIT_MULTIPLIER - 1));
  p.vx += nx * impulse;
  p.vy += ny * impulse;
  limitSpeed(p);
  if (impulse >= HIT_EFFECT_MIN_IMPULSE) {
    world.hit = {
      seq: world.hit.seq + 1,
      x: hitX,
      y: hitY,
      power: Math.min(1, impulse / C.PUCK_MAX_SPEED),
      smash: false,
    };
  }
}

function limitSpeed(p: Puck): void {
  const speed = Math.hypot(p.vx, p.vy);
  if (speed <= C.PUCK_MAX_SPEED) return;
  p.vx *= C.PUCK_MAX_SPEED / speed;
  p.vy *= C.PUCK_MAX_SPEED / speed;
}

/** 퍽 중심이 골라인을 넘으면 골. 자책골도 상대 득점이다 */
function detectGoal(world: World): void {
  const p = world.puck;
  if (Math.abs(p.x) <= HX) return;
  const conceded: AirHockeySide = p.x < 0 ? -1 : 1;
  const scorer = world.mallets.find((m) => m.side !== conceded);
  p.live = false;
  world.serveSide = conceded;
  world.resumeIn = C.GOAL_PAUSE_SEC;
  world.goal = { seq: world.goal.seq + 1, scorerId: scorer?.id ?? null, x: conceded * HX, y: p.y };
  if (!scorer) return;

  scorer.score += 1;
  if (world.overtime || scorer.score >= C.WIN_SCORE) {
    world.pending = { winnerId: scorer.id, reason: world.overtime ? 'goldengoal' : 'goal', score: scoreOf(world) };
    world.endIn = C.GOAL_PAUSE_SEC;
  }
}

/** 골이 들어간 퍽은 골문 안으로 미끄러져 멈춘다 (연출용, 판정에는 영향 없음) */
function slideIntoGoal(p: Puck, h: number): void {
  const drag = Math.exp(-8 * h);
  p.vx *= drag;
  p.vy *= drag;
  p.x = clamp(p.x + p.vx * h, -HX - C.PUCK_RADIUS, HX + C.PUCK_RADIUS);
  p.y = clamp(p.y + p.vy * h, -GOAL_HALF + C.PUCK_RADIUS, GOAL_HALF - C.PUCK_RADIUS);
}

/** 실점한 쪽 진영에 퍽을 다시 놓는다 */
function servePuck(world: World): void {
  world.puck = { x: world.serveSide * C.SERVE_OFFSET, y: 0, vx: 0, vy: 0, live: true };
  world.resumeIn = 0;
}

function checkTime(world: World): void {
  if (!world.puck.live || world.t < world.deadline) return;
  if (!world.overtime) {
    const score = scoreOf(world);
    if (score[0] === score[1]) {
      // 종료 직전 동점 골의 연출이 끝나고 퍽이 다시 나온 순간부터 연장 시간을 센다.
      world.overtime = true;
      world.deadline = world.t + C.OVERTIME_SEC;
      return;
    }
    const leader = world.mallets.find((m) => m.side === (score[0] > score[1] ? -1 : 1));
    world.pending = { winnerId: leader?.id ?? null, reason: 'timeout', score };
    world.endIn = 0;
  } else {
    world.pending = { winnerId: null, reason: 'timeout', score: scoreOf(world) };
    world.endIn = 0;
  }
}

function scoreOf(world: World): [number, number] {
  const left = world.mallets.find((m) => m.side < 0)?.score ?? 0;
  const right = world.mallets.find((m) => m.side > 0)?.score ?? 0;
  return [left, right];
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

export function snapshot(world: World): AirHockeyState {
  const { puck, hit, bounce: wall, goal } = world;
  return {
    t: Math.round(world.t * 1000),
    timeLeft: Math.max(0, Math.ceil(world.deadline - world.t)),
    overtime: world.overtime,
    players: world.mallets.map((m) => ({
      id: m.id,
      x: r1(m.x),
      y: r1(m.y),
      vx: r1(m.vx),
      vy: r1(m.vy),
      score: m.score,
      smashing: m.smashTime > 0,
      cooldown: r2(m.cooldown / C.SMASH_COOLDOWN_SEC),
    })),
    puck: { x: r1(puck.x), y: r1(puck.y), vx: r1(puck.vx), vy: r1(puck.vy), live: puck.live },
    hit: { seq: hit.seq, x: r1(hit.x), y: r1(hit.y), power: r2(hit.power), smash: hit.smash },
    bounce: { seq: wall.seq, x: r1(wall.x), y: r1(wall.y), power: r2(wall.power) },
    goal: { seq: goal.seq, scorerId: goal.scorerId, x: goal.x, y: r1(goal.y) },
  };
}
