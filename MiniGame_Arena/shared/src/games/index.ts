import type { AirHockeyInput, AirHockeyState } from './airhockey';
import type { SpinTopInput, SpinTopState } from './spintop';
import type { FencingInput, FencingState } from './fencing';
import type { SkillshotInput, SkillshotState } from './skillshot';

/**
 * 게임 등록부 (타입 레벨).
 * 새 게임을 추가할 때는 아래 두 맵에 한 줄씩 추가하면
 * 소켓 이벤트 페이로드 타입이 자동으로 확장된다.
 */
export interface GameStateMap {
  spintop: SpinTopState;
  airhockey: AirHockeyState;
  fencing: FencingState;
  skillshot: SkillshotState;
  // fortress: FortressState;
}

export interface GameInputMap {
  spintop: SpinTopInput;
  airhockey: AirHockeyInput;
  fencing: FencingInput;
  skillshot: SkillshotInput;
  // fortress: FortressInput;
}

export type GameId = keyof GameStateMap;
