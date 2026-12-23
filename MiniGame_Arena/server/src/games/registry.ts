import type { GameId } from '@arena/shared';
import { createAirHockeySession } from './airhockey/AirHockeySession';
import { createFencingSession } from './fencing/FencingSession';
import { createSkillshotSession } from './skillshot/SkillshotSession';
import { createSpinTopSession } from './spintop/SpinTopSession';
import type { GameContext, GameFactory, GameSession } from './types';

/** 서버 게임 등록부 — 새 게임은 여기에 팩토리 한 줄을 추가한다 */
const factories: { [K in GameId]: GameFactory<K> } = {
  spintop: createSpinTopSession,
  airhockey: createAirHockeySession,
  fencing: createFencingSession,
  skillshot: createSkillshotSession,
  // fortress: createFortressSession,
};

export function isGameId(value: unknown): value is GameId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(factories, value);
}

export function createGameSession<G extends GameId>(gameId: G, ctx: GameContext<G>): GameSession {
  const factory = factories[gameId] as unknown as GameFactory<G>;
  return factory(ctx);
}
