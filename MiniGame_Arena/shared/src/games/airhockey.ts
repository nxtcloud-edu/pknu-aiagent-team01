import type { PlayerSlot } from '../room';

/**
 * 에어하키 — 서버(물리/판정)와 클라이언트(렌더링)가 함께 쓰는 타입과 상수.
 * 좌표계: 테이블 중심이 (0, 0), x 오른쪽 / y 아래쪽이 +. 단위는 월드 픽셀.
 * P1(slot 0)은 왼쪽(x < 0) 골문을, P2(slot 1)는 오른쪽 골문을 지킨다.
 */
export const AIRHOCKEY = {
  TICK_RATE: 60,
  /** 퍽이 빨라서 팽이 대전(30Hz)보다 자주 보낸다 */
  BROADCAST_RATE: 60,
  /** 한 틱을 잘게 나눠 계산하는 횟수 — 빠른 퍽이 말렛이나 벽을 뚫고 지나가지 않도록 */
  SUBSTEPS: 4,

  TABLE_LENGTH: 900,
  TABLE_WIDTH: 500,
  CORNER_RADIUS: 60,
  GOAL_WIDTH: 180,

  PUCK_RADIUS: 20,
  PUCK_MAX_SPEED: 1450,
  /** 공기 저항 (클수록 빨리 느려짐) */
  PUCK_DAMPING: 0.25,
  WALL_RESTITUTION: 0.88,

  MALLET_RADIUS: 32,
  /** 시작 위치: 중심에서 자기 골문 쪽으로 떨어진 거리 */
  MALLET_START_X: 340,
  /** 방향키로 움직일 때 최고 속도와 반응성 (클수록 빨리 최고 속도에 닿고 빨리 멈춤) */
  MALLET_SPEED: 650,
  MALLET_RESPONSE: 22,
  /** 그냥 부딪힐 때의 반발 계수. 낮을수록 날아오는 퍽을 받아 세우기 쉽다 */
  MALLET_RESTITUTION: 0.4,

  /** 스매시: 누르고 있는 방향으로 짧게 돌진하고, 그동안 맞힌 퍽을 그 방향으로 강하게 날린다 */
  SMASH_SPEED: 1250,
  SMASH_DURATION_SEC: 0.14,
  SMASH_COOLDOWN_SEC: 1,
  SMASH_PUCK_SPEED: 1400,
  /** 스매시로 친 퍽이 입력 방향 쪽으로 보정되는 정도 (0 = 맞은 자리대로, 1 = 입력 방향 그대로) */
  SMASH_AIM: 0.65,

  WIN_SCORE: 5,
  TIME_LIMIT_SEC: 90,
  /** 시간이 끝났을 때 동점이면 골든골 연장전 (먼저 넣으면 승리) */
  OVERTIME_SEC: 30,
  /** 골이 들어간 뒤 다음 퍽이 나올 때까지의 연출 시간 */
  GOAL_PAUSE_SEC: 1.5,
  /** 실점한 쪽 진영에 퍽을 다시 놓는 위치 (중심에서의 거리) */
  SERVE_OFFSET: 225,
} as const;

/** -1 = 왼쪽 골문을 지키는 P1, 1 = 오른쪽 골문을 지키는 P2 */
export type AirHockeySide = -1 | 1;

export const airHockeySide = (slot: PlayerSlot): AirHockeySide => (slot === 0 ? -1 : 1);

/**
 * 클라이언트 → 서버 입력. 바뀔 때만 보내고, 주기적으로 한 번씩 다시 보낸다.
 * 말렛이 자기 진영을 벗어나지 않도록 제한하는 것은 서버가 한다.
 */
export interface AirHockeyInput {
  /** 이동 방향 -1 ~ 1 (월드 좌표 기준. 세로 화면에서는 클라이언트가 화면 방향을 바꿔 보낸다) */
  x: number;
  y: number;
  /** true 면 스매시 1회 요청 (쿨다운은 서버가 판정) */
  smash?: boolean;
}

export interface AirHockeyPlayerState {
  id: string;
  /** 말렛 중심 */
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 이번 라운드 득점 */
  score: number;
  /** 스매시 돌진 중 */
  smashing: boolean;
  /** 스매시 쿨다운 남은 비율 (0 = 사용 가능) */
  cooldown: number;
}

export interface AirHockeyPuckState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** false 면 골이 들어가 다음 퍽을 기다리는 중 */
  live: boolean;
}

/** 서버 → 클라이언트 스냅샷 (60Hz) */
export interface AirHockeyState {
  /** 라운드 시작 후 시뮬레이션 시간(ms) */
  t: number;
  /** 남은 시간(초). 연장전 중이면 연장전 남은 시간 */
  timeLeft: number;
  /** 골든골 연장전 중 */
  overtime: boolean;
  players: AirHockeyPlayerState[];
  puck: AirHockeyPuckState;
  /** 마지막으로 말렛이 퍽을 친 정보. seq 가 바뀌면 이펙트를 그린다. smash 면 스매시로 친 것 */
  hit: { seq: number; x: number; y: number; power: number; smash: boolean };
  /** 마지막으로 퍽이 벽·골대에 부딪힌 정보 */
  bounce: { seq: number; x: number; y: number; power: number };
  /** 마지막 골. scorerId 는 점수를 얻은 플레이어 (자책골이면 상대), x 는 골이 들어간 골문 */
  goal: { seq: number; scorerId: string | null; x: number; y: number };
}
