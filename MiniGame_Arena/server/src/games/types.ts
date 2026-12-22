import type { GameId, GameStateMap, PlayerInfo, ResultReason } from '@arena/shared';

/** Room 이 게임 세션에 넘겨주는 실행 환경 */
export interface GameContext<G extends GameId> {
  /** slot 순서로 정렬된 참가자 (0번 = P1) */
  readonly players: readonly PlayerInfo[];
  /** 상태 스냅샷을 방 전체에 전송 */
  emitState(state: GameStateMap[G]): void;
  /** 승패 확정 요청. winnerId 가 null 이면 무승부. score 는 점수가 있는 게임만 (slot 순) */
  finish(result: { winnerId: string | null; reason: ResultReason; score?: [number, number] }): void;
}

/**
 * 게임 모듈이 구현해야 하는 서버 측 계약.
 * 상태와 승패 판정은 항상 서버의 세션이 결정하고, 클라이언트는 입력만 보낸다.
 */
export interface GameSession {
  /** 현재 상태를 즉시 전송 (카운트다운 중 초기 배치 표시용) */
  emitSnapshot(): void;
  /** 카운트다운이 끝나면 호출 — 게임 루프 시작 */
  start(): void;
  /** 클라이언트 입력. 검증되지 않은 값이므로 세션이 직접 검사한다 */
  handleInput(playerId: string, input: unknown): void;
  /** (선택) 플레이어 연결이 끊겼을 때 — 입력 초기화 등. 재접속 유예 중에도 게임은 계속된다 */
  onPlayerDisconnect?(playerId: string): void;
  /** 타이머 정리. 여러 번 호출되어도 안전해야 한다 */
  dispose(): void;
}

export type GameFactory<G extends GameId> = (ctx: GameContext<G>) => GameSession;
