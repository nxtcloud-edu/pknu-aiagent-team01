import type { GameId } from '@arena/shared';
import { airHockeyModule } from './airhockey';
import { fencingModule } from './fencing';
import { skillshotModule } from './skillshot';
import { spinTopModule } from './spintop';
import type { ClientGameModule } from './types';

/** 클라이언트 게임 등록부 — 새 게임은 여기에 모듈 한 줄을 추가한다 */
const MODULES: { [K in GameId]: ClientGameModule<K> } = {
  spintop: spinTopModule,
  airhockey: airHockeyModule,
  fencing: fencingModule,
  skillshot: skillshotModule,
  // fortress: fortressModule,
};

export function getGameModule(id: GameId): ClientGameModule<GameId> {
  return MODULES[id] as unknown as ClientGameModule<GameId>;
}

export const GAME_MODULES = Object.values(MODULES) as unknown as ClientGameModule<GameId>[];

/** 아직 개발 전인 게임 — 로비에 '준비 중' 카드로만 표시 */
export const UPCOMING_GAMES = [
  { key: 'fortress', title: '포트리스', tagline: '각도와 힘을 조절해 포탄을 날리는 턴제 포격전' },
];
