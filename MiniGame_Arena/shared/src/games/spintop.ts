/**
 * 팽이 대전 — 서버(물리/판정)와 클라이언트(렌더링)가 함께 쓰는 타입과 상수.
 * 좌표계: 경기장 중심이 (0, 0), x 오른쪽 / y 아래쪽이 +. 단위는 월드 픽셀.
 */
export const SPINTOP = {
  TICK_RATE: 60,
  BROADCAST_RATE: 30,

  ARENA_RADIUS: 300,
  ARENA_MIN_RADIUS: 140,
  /** 이 시간이 지나면 경기장이 줄어든다 (교착 방지) */
  SHRINK_START_SEC: 15,
  SHRINK_PER_SEC: 6,
  TIME_LIMIT_SEC: 60,

  TOP_RADIUS: 26,
  SPAWN_OFFSET: 150,
  MOVE_ACCEL: 900,
  /** 속도 감쇠 계수 (클수록 빨리 멈춤). 최고 이동 속도 = MOVE_ACCEL / DAMPING */
  DAMPING: 3,
  /** 그릇 모양 경기장처럼 중심으로 끌어당기는 힘 */
  BOWL_PULL: 90,

  DASH_SPEED: 650,
  DASH_DURATION_SEC: 0.35,
  DASH_COOLDOWN_SEC: 1.5,

  RESTITUTION: 0.8,
  /** 충돌 시 항상 더해지는 반발력 */
  CLASH_BOOST: 120,
  /** 돌진 중인 팽이에게 맞은 쪽의 넉백 배율 */
  DASH_HIT_MULT: 1.35,
  /** 돌진한 쪽이 받는 반동 배율 */
  DASH_RECOIL_MULT: 0.8,

  /** 링아웃 후 결과 발표까지 떨어지는 연출 시간 */
  FALL_DURATION_SEC: 0.8,
} as const;

/** 클라이언트 → 서버 입력. 키 상태가 바뀔 때만 전송한다. */
export interface SpinTopInput {
  /** 이동 방향 -1 ~ 1 */
  x: number;
  y: number;
  /** true 면 돌진 1회 요청 (쿨다운은 서버가 판정) */
  dash?: boolean;
}

export interface SpinTopPlayerState {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  dashing: boolean;
  /** 돌진 쿨다운 남은 비율 (0 = 사용 가능) */
  cooldown: number;
  out: boolean;
  /** 링아웃 후 낙하 진행도 0 ~ 1 */
  fall: number;
}

/** 서버 → 클라이언트 스냅샷 (30Hz) */
export interface SpinTopState {
  /** 라운드 시작 후 시뮬레이션 시간(ms) */
  t: number;
  arenaRadius: number;
  /** 남은 시간(초) */
  timeLeft: number;
  players: SpinTopPlayerState[];
  /** 마지막 충돌 정보. seq 가 바뀌면 이펙트를 그린다. */
  clash: { seq: number; x: number; y: number; power: number };
}
