import type { GameStatePayload } from '@arena/shared';
import { socket } from './socket';

type Listener = (payload: GameStatePayload) => void;

const listeners = new Set<Listener>();
let latest: GameStatePayload | null = null;

// 게임 상태는 30Hz 로 들어오므로 React state 를 거치지 않고 구독자에게 바로 전달한다.
socket.on('game:state', (payload) => {
  latest = payload;
  for (const listener of listeners) listener(payload);
});

/** 게임 상태 스트림 구독. 구독 직후 마지막 상태를 한 번 전달한다 (마운트 타이밍 보정). */
export function subscribeGameState(listener: Listener): () => void {
  listeners.add(listener);
  if (latest) listener(latest);
  return () => {
    listeners.delete(listener);
  };
}
