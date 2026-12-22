import { SPINTOP as C, type SpinTopInput } from '@arena/shared';
import type { GameContext, GameSession } from '../types';
import { applyInput, createWorld, snapshot, stepWorld } from './physics';

const STEP_SEC = 1 / C.TICK_RATE;
const BROADCAST_MS = 1000 / C.BROADCAST_RATE;

/** 팽이 대전 서버 세션: 60Hz 고정 스텝 물리 + 30Hz 상태 브로드캐스트 */
export function createSpinTopSession(ctx: GameContext<'spintop'>): GameSession {
  const world = createWorld(ctx.players.map((p) => p.id));
  let timer: ReturnType<typeof setInterval> | null = null;
  let lastTick = 0;
  let lastBroadcast = 0;
  let accumulator = 0;
  let done = false;

  const emit = () => ctx.emitState(snapshot(world));

  const stop = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };

  const tick = () => {
    const now = performance.now();
    accumulator += Math.min(0.25, (now - lastTick) / 1000);
    lastTick = now;

    while (accumulator >= STEP_SEC) {
      accumulator -= STEP_SEC;
      const outcome = stepWorld(world, STEP_SEC);
      if (outcome) {
        done = true;
        stop();
        emit();
        ctx.finish(outcome);
        return;
      }
    }

    if (now - lastBroadcast >= BROADCAST_MS - 1) {
      lastBroadcast = now;
      emit();
    }
  };

  return {
    emitSnapshot: emit,
    start() {
      if (timer || done) return;
      lastTick = performance.now();
      timer = setInterval(tick, 1000 / C.TICK_RATE);
    },
    handleInput(playerId, raw) {
      const input = parseInput(raw);
      if (input && !done) applyInput(world, playerId, input);
    },
    onPlayerDisconnect(playerId) {
      // 끊긴 플레이어의 팽이는 마지막 입력대로 굴러가지 않고 멈춘다
      if (!done) applyInput(world, playerId, { x: 0, y: 0 });
    },
    dispose() {
      done = true;
      stop();
    },
  };
}

function parseInput(raw: unknown): SpinTopInput | null {
  if (!raw || typeof raw !== 'object') return null;
  const { x, y, dash } = raw as Record<string, unknown>;
  return { x: axis(x), y: axis(y), dash: dash === true };
}

function axis(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
}
