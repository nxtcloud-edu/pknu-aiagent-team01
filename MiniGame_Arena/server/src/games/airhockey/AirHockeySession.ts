import { AIRHOCKEY as C, type AirHockeyInput } from '@arena/shared';
import type { GameContext, GameSession } from '../types';
import { applyInput, createWorld, snapshot, stepWorld } from './physics';

const STEP_SEC = 1 / C.TICK_RATE;
/** 물리 몇 스텝마다 상태를 보낼지 (60Hz 물리 / 60Hz 전송이면 1) */
const STEPS_PER_BROADCAST = Math.max(1, Math.round(C.TICK_RATE / C.BROADCAST_RATE));
/**
 * 타이머는 스텝 간격의 절반으로 돌린다. Windows 는 타이머 해상도(약 15.6ms) 때문에
 * setInterval(16.7ms) 가 실제로는 약 31ms 마다 실행되어 60Hz 가 나오지 않는다.
 * 물리 속도는 accumulator 가 실제 경과 시간에 맞추므로 OS 와 관계없이 같다.
 */
const TIMER_MS = 1000 / C.TICK_RATE / 2;

/** 에어하키 서버 세션: 60Hz 고정 스텝 물리(스텝마다 서브스텝) + 60Hz 상태 브로드캐스트 */
export function createAirHockeySession(ctx: GameContext<'airhockey'>): GameSession {
  const world = createWorld(ctx.players);
  let timer: ReturnType<typeof setInterval> | null = null;
  let lastTick = 0;
  let accumulator = 0;
  let unsentSteps = 0;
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
      unsentSteps += 1;
    }

    if (unsentSteps >= STEPS_PER_BROADCAST) {
      unsentSteps = 0;
      emit();
    }
  };

  return {
    emitSnapshot: emit,
    start() {
      if (timer || done) return;
      lastTick = performance.now();
      timer = setInterval(tick, TIMER_MS);
    },
    handleInput(playerId, raw) {
      const input = parseInput(raw);
      if (input && !done) applyInput(world, playerId, input);
    },
    onPlayerDisconnect(playerId) {
      // 끊긴 플레이어의 말렛은 마지막 입력대로 움직이지 않고 그 자리에 멈춘다
      if (!done) applyInput(world, playerId, { stop: true });
    },
    dispose() {
      done = true;
      stop();
    },
  };
}

function parseInput(raw: unknown): AirHockeyInput | null {
  if (!raw || typeof raw !== 'object') return null;
  const { targetX, targetY, stop } = raw as Record<string, unknown>;
  if (stop === true) return { stop: true };
  if (typeof targetX !== 'number' || !Number.isFinite(targetX) ||
      typeof targetY !== 'number' || !Number.isFinite(targetY)) return null;
  return { targetX, targetY };
}
