import { FENCING as C } from '@arena/shared';
import type { GameContext, GameSession } from '../types';
import { Duel } from './duel';

export function createFencingSession(ctx: GameContext<'fencing'>): GameSession {
  const duel = new Duel();
  let timer: ReturnType<typeof setInterval> | undefined;
  let previous = 0;
  let accumulated = 0;
  const emitSnapshot = () => ctx.emitState(duel.state);
  const dispose = () => {
    clearInterval(timer);
    timer = undefined;
  };
  function tick() {
    const now = performance.now();
    accumulated += Math.min(250, now - previous) * C.hz / 1000;
    previous = now;
    if (accumulated < 1) return;
    while (accumulated >= 1) {
      accumulated--;
      const reason = duel.step();
      if (reason) {
        dispose();
        emitSnapshot();
        const [a, b] = duel.state.players;
        const winner = ctx.players[a.score > b.score ? 0 : 1];
        ctx.finish({ winnerId: winner.id, score: [a.score, b.score], reason });
        return;
      }
    }
    emitSnapshot();
  }
  return {
    emitSnapshot, dispose,
    start() {
      if (timer) return;
      previous = performance.now();
      timer = setInterval(tick, 500 / C.hz);
    },
    handleInput(id, raw) {
      const player = ctx.players.find(p => p.id === id);
      if (player) duel.input(player.slot, raw);
    },
    onPlayerDisconnect(id) {
      const player = ctx.players.find(p => p.id === id);
      if (player) duel.disconnect(player.slot);
    },
  };
}
