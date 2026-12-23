import { SKILLSHOT } from '@arena/shared';
import type { GameContext, GameSession } from '../types';
import { createDuel, handleCommand, stepDuel } from './duel';

const STEP = 1000 / SKILLSHOT.HZ;

export function createSkillshotSession(ctx: GameContext<'skillshot'>): GameSession {
  const game = createDuel(ctx.players);
  let timer: ReturnType<typeof setInterval> | undefined;
  let last = 0;
  let elapsed = 0;
  let done = false;
  let revision = 0;
  const emit = () => {
    ctx.emitState({
      revision: ++revision,
      tick: game.tick,
      pickTicks: game.pickTicks,
      players: game.players.map((p) => ({
        ...p,
        goal: { ...p.goal },
        ready: { ...p.ready },
        augments: [...p.augments],
        augmentOffer: p.augmentOffer ? { ...p.augmentOffer, options: [...p.augmentOffer.options] } : null,
      })),
      missiles: game.missiles.map((m) => ({ ...m })),
      effects: game.effects.splice(0),
    });
  };
  const dispose = () => {
    done = true;
    clearInterval(timer);
  };
  const loop = () => {
    const now = performance.now();
    elapsed += Math.min(now - last, 250);
    last = now;
    const previous = game.tick;
    const previousPick = game.pickTicks;
    while (elapsed >= STEP) {
      elapsed -= STEP;
      const result = stepDuel(game);
      if (result) {
        dispose();
        emit();
        ctx.finish(result);
        return;
      }
    }
    // 60Hz 판정, 30Hz 전송. 발사·적중·순간이동은 다음 정기 전송을 기다리지 않는다.
    if (Math.floor(previous / 2) !== Math.floor(game.tick / 2) ||
        Math.floor(previousPick / 2) !== Math.floor(game.pickTicks / 2) ||
        (previousPick > 0 && !game.pickTicks) || game.effects.length) emit();
  };
  return {
    emitSnapshot: emit,
    start() {
      if (done || timer) return;
      last = performance.now();
      timer = setInterval(loop, STEP / 2);
    },
    handleInput(id, input) {
      if (!timer || done) return;
      const previousAck = game.players.find((p) => p.id === id)?.ack;
      handleCommand(game, id, input);
      // 다음 시뮬레이션 틱에서 투사체가 이동하기 전에 발사 원점을 양쪽에 전달한다.
      if (game.effects.length || game.players.find((p) => p.id === id)?.ack !== previousAck) emit();
    },
    onPlayerDisconnect(id) {
      const p = game.players.find((player) => player.id === id);
      if (p) p.goal = { x: p.x, y: p.y };
    },
    dispose,
  };
}
