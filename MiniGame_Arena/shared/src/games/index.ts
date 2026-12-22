import type { AirHockeyInput, AirHockeyState } from './airhockey';
import type { SpinTopInput, SpinTopState } from './spintop';

/**
 * 게임 등록부 (타입 레벨).
 * 새 게임을 추가할 때는 아래 두 맵에 한 줄씩 추가하면
 * 소켓 이벤트 페이로드 타입이 자동으로 확장된다.
 */
export interface GameStateMap {
  spintop: SpinTopState;
  airhockey: AirHockeyState;
  // fortress: FortressState;
}

export interface GameInputMap {
  spintop: SpinTopInput;
  airhockey: AirHockeyInput;
  // fortress: FortressInput;
}

export type GameId = keyof GameStateMap;
