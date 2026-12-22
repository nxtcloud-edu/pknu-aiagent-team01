import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@arena/shared';

export type ArenaSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** 비어 있으면 현재 페이지와 같은 Origin 으로 접속 (개발 중에는 Vite 프록시 → 게임 서버) */
const serverUrl = import.meta.env.VITE_SERVER_URL || undefined;

/** 앱 전체가 하나의 소켓 연결을 공유한다. 끊기면 자동으로 다시 연결한다. */
export const socket: ArenaSocket = io(serverUrl, { reconnectionDelayMax: 3000 });

// 개발 모드 디버깅용 (콘솔에서 __arenaSocket 으로 연결 상태 확인·강제 끊기 테스트)
if (import.meta.env.DEV) {
  (window as unknown as { __arenaSocket: ArenaSocket }).__arenaSocket = socket;
}
