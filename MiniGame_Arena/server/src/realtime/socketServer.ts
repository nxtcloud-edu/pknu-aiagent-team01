import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import type { Ack, ClientToServerEvents, ServerToClientEvents } from '@arena/shared';
import type { RoomChannel } from '../rooms/Room';
import { RoomManager } from '../rooms/RoomManager';

export type ArenaIO = Server<ClientToServerEvents, ServerToClientEvents>;

export interface RealtimeOptions {
  corsOrigin: string | string[];
  reconnectGraceMs?: number;
  emptyRoomTtlMs?: number;
}

/**
 * 실시간 통신 계층: Socket.IO 이벤트 ↔ RoomManager 를 연결한다.
 * 방/게임 로직은 Socket.IO 를 직접 알지 못하고 RoomChannel 로만 메시지를 내보낸다.
 */
export function createRealtimeServer(httpServer: HttpServer, options: RealtimeOptions) {
  const io: ArenaIO = new Server(httpServer, {
    cors: { origin: options.corsOrigin },
    // 끊긴 연결을 빨리 알아채도록 기본값(25초/20초)보다 짧게
    pingInterval: 10_000,
    pingTimeout: 8_000,
  });

  const channel: RoomChannel = {
    matched: (socketId, payload) => {
      io.to(socketId).emit('room:matched', payload);
    },
    roomUpdate: (code, room) => {
      io.to(code).emit('room:update', room);
    },
    notice: (code, notice) => {
      io.to(code).emit('room:notice', notice);
    },
    gameState: (code, payload) => {
      io.to(code).emit('game:state', payload);
    },
    subscribe: (socketId, code) => {
      void io.sockets.sockets.get(socketId)?.join(code);
    },
    unsubscribe: (socketId, code) => {
      void io.sockets.sockets.get(socketId)?.leave(code);
    },
    kick: (socketId, code, notice) => {
      const socket = io.sockets.sockets.get(socketId);
      if (!socket) return;
      void socket.leave(code);
      socket.emit('room:left', notice);
    },
  };

  const rooms = new RoomManager(channel, {
    reconnectGraceMs: options.reconnectGraceMs,
    emptyRoomTtlMs: options.emptyRoomTtlMs,
  });

  io.on('connection', (socket) => {
    const socketId = socket.id;
    socket.on('room:create', (req, ack) => reply(ack, () => rooms.create(socketId, req)));
    socket.on('room:quick', (req, ack) => reply(ack, () => rooms.quickJoin(socketId, req)));
    socket.on('room:join', (req, ack) => reply(ack, () => rooms.join(socketId, req)));
    socket.on('room:leave', () => rooms.leave(socketId));
    socket.on('room:ready', (ready) => rooms.setReady(socketId, ready === true));
    socket.on('game:input', (payload) => rooms.input(socketId, payload));
    // 연결 끊김은 바로 퇴장시키지 않고 유예 시간 동안 자리를 유지한다
    socket.on('disconnect', () => rooms.disconnect(socketId));
  });

  return { io, rooms, dispose: () => rooms.dispose() };
}

/** 잘못된 ack 인자나 예외로 서버가 죽지 않도록 감싼다 */
function reply<T>(ack: unknown, run: () => Ack<T>): void {
  if (typeof ack !== 'function') return;
  try {
    ack(run());
  } catch (err) {
    console.error('[arena] handler error', err);
    ack({ ok: false, error: '서버 오류가 발생했습니다.' });
  }
}
