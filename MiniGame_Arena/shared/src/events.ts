import type { GameId, GameInputMap, GameStateMap } from './games/index';
import type { RoomState } from './room';

/** ack 응답 공통 형태 */
export type Ack<T> = { ok: true; data: T } | { ok: false; error: string };

export interface JoinedPayload {
  room: RoomState;
  /** 이 접속의 플레이어 ID (= socket.id) */
  playerId: string;
}

export interface CreateRoomRequest {
  nickname: string;
  gameId: GameId;
  /** 탭별 재접속 식별자 — 새로고침·재연결 시 같은 자리로 복귀하는 데 쓴다 */
  clientId: string;
}

export interface JoinRoomRequest {
  nickname: string;
  /** 숫자 코드 또는 초대 링크 전체 */
  code: string;
  clientId: string;
}

/** 게임별 상태 페이로드 (gameId 로 구분되는 유니온) */
export type GameStatePayload = {
  [K in GameId]: { code: string; gameId: K; round: number; state: GameStateMap[K] };
}[GameId];

/** 게임별 입력 페이로드 */
export type GameInputPayload = {
  [K in GameId]: { gameId: K; input: GameInputMap[K] };
}[GameId];

export interface Notice {
  kind: 'info' | 'warn';
  message: string;
}

/** 클라이언트 → 서버 */
export interface ClientToServerEvents {
  'room:create': (req: CreateRoomRequest, ack: (res: Ack<JoinedPayload>) => void) => void;
  'room:quick': (req: CreateRoomRequest, ack: (res: Ack<JoinedPayload>) => void) => void;
  'room:join': (req: JoinRoomRequest, ack: (res: Ack<JoinedPayload>) => void) => void;
  'room:leave': () => void;
  /** 대기실 준비 / 결과 화면 재경기 토글 */
  'room:ready': (ready: boolean) => void;
  'game:input': (payload: GameInputPayload) => void;
}

/** 서버 → 클라이언트 */
export interface ServerToClientEvents {
  /** 공개 대기방을 합칠 때 이동한 플레이어에게 새 방과 좌석을 알린다. */
  'room:matched': (payload: JoinedPayload) => void;
  'room:update': (room: RoomState) => void;
  'room:notice': (notice: Notice) => void;
  /** 이 연결이 방에서 빠짐 (다른 탭이 같은 플레이어로 들어온 경우 등) */
  'room:left': (notice: Notice) => void;
  'game:state': (payload: GameStatePayload) => void;
}
