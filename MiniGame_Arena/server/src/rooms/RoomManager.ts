import { randomBytes } from 'node:crypto';
import {
  isValidClientId,
  normalizeRoomCode,
  sanitizeNickname,
  type Ack,
  type CreateRoomRequest,
  type JoinRoomRequest,
  type JoinedPayload,
  type GameId,
} from '@arena/shared';
import { isGameId } from '../games/registry';
import { Room, type RoomChannel } from './Room';

export interface RoomManagerOptions {
  /** 연결이 끊긴 플레이어의 자리를 유지하는 시간 */
  reconnectGraceMs?: number;
  /** 빈 방을 지우기 전까지 기다리는 시간 (초대 링크가 바로 무효가 되지 않도록) */
  emptyRoomTtlMs?: number;
}

interface Membership {
  code: string;
  playerId: string;
}

const fail = (error: string): Ack<never> => ({ ok: false, error });
const createPlayerId = () => randomBytes(6).toString('base64url');

export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  /** socketId → 소속 방/플레이어 (한 연결은 한 방에만 있을 수 있다) */
  private readonly sockets = new Map<string, Membership>();
  /** playerId → 재접속 유예 타이머 */
  private readonly graceTimers = new Map<string, ReturnType<typeof setTimeout>>();
  /** 방 코드 → 빈 방 삭제 타이머 */
  private readonly cleanupTimers = new Map<string, ReturnType<typeof setTimeout>>();
  /** 게임별로 입장 가능한 공개 방을 삽입 순서대로 보관한다. */
  private readonly quickQueues = new Map<GameId, Set<Room>>();
  private readonly matching = new Set<GameId>();
  private readonly channel: RoomChannel;
  private readonly graceMs: number;
  private readonly emptyTtlMs: number;

  constructor(channel: RoomChannel, options: RoomManagerOptions = {}) {
    this.channel = channel;
    this.graceMs = options.reconnectGraceMs ?? 20_000;
    this.emptyTtlMs = options.emptyRoomTtlMs ?? 5 * 60_000;
  }

  get size(): number {
    return this.rooms.size;
  }

  create(socketId: string, req: CreateRoomRequest): Ack<JoinedPayload> {
    const nickname = sanitizeNickname(req?.nickname);
    if (!nickname) return fail('닉네임을 입력해 주세요.');
    const gameId = req?.gameId;
    if (!isGameId(gameId)) return fail('지원하지 않는 게임입니다.');
    if (!isValidClientId(req?.clientId)) return fail('잘못된 요청입니다. 페이지를 새로고침해 주세요.');

    this.leave(socketId);
    const room = new Room(this.generateCode(), gameId, this.channel);
    this.rooms.set(room.code, room);
    return this.admit(room, socketId, nickname, req.clientId);
  }

  quickJoin(socketId: string, req: CreateRoomRequest): Ack<JoinedPayload> {
    const nickname = sanitizeNickname(req?.nickname);
    if (!nickname) return fail('닉네임을 입력해 주세요.');
    const gameId = req?.gameId;
    if (!isGameId(gameId)) return fail('지원하지 않는 게임입니다.');
    if (!isValidClientId(req?.clientId)) return fail('잘못된 요청입니다. 페이지를 새로고침해 주세요.');

    const current = this.sockets.get(socketId);
    const currentRoom = current && this.rooms.get(current.code);
    if (
      current &&
      currentRoom?.mode === 'quick' &&
      currentRoom.gameId === gameId &&
      currentRoom.findByClient(req.clientId)?.id === current.playerId
    )
      return this.joined(socketId);

    // 입장 응답을 받기 전 연결이 끊겼어도 같은 공개 좌석으로 복귀한다.
    const returning = [...this.rooms.values()].find(
      (room) => room.mode === 'quick' && room.gameId === gameId && room.findByClient(req.clientId),
    );
    if (returning) {
      this.quickQueues.get(returning.gameId)?.delete(returning);
      this.leave(socketId);
      return this.admit(returning, socketId, nickname, req.clientId);
    }
    const queue = this.quickQueues.get(gameId);
    let room: Room | undefined;
    for (const candidate of queue ?? []) {
      if (candidate.canQuickJoin) {
        room = candidate;
        break;
      }
      queue?.delete(candidate);
    }
    if (!room) {
      room = new Room(this.generateCode(), gameId, this.channel, 'quick');
      this.rooms.set(room.code, room);
    }
    this.quickQueues.get(room.gameId)?.delete(room);
    this.leave(socketId);
    return this.admit(room, socketId, nickname, req.clientId);
  }

  /** 코드로 참가. 같은 clientId 가 이미 그 방에 있으면(새로고침·재연결) 원래 자리로 복귀시킨다 */
  join(socketId: string, req: JoinRoomRequest): Ack<JoinedPayload> {
    const nickname = sanitizeNickname(req?.nickname);
    if (!nickname) return fail('닉네임을 입력해 주세요.');
    if (!isValidClientId(req?.clientId)) return fail('잘못된 요청입니다. 페이지를 새로고침해 주세요.');
    const room = this.rooms.get(normalizeRoomCode(req?.code));
    if (!room) return fail('방을 찾을 수 없어요. 방 코드나 초대 링크를 다시 확인해 주세요.');

    const current = this.sockets.get(socketId);
    if (current?.code === room.code) return { ok: true, data: { room: room.toState(), playerId: current.playerId } };
    if (!room.findByClient(req.clientId) && room.isFull) return fail('방이 가득 찼어요.');

    // 직접 선택한 방은 기존 방을 떠나는 동안 자동 매칭이 가져가지 않도록 먼저 확보한다.
    this.quickQueues.get(room.gameId)?.delete(room);
    this.leave(socketId);
    return this.admit(room, socketId, nickname, req.clientId);
  }

  /** 사용자가 직접 나감 → 즉시 퇴장 */
  leave(socketId: string): void {
    const membership = this.sockets.get(socketId);
    if (!membership) return;
    this.sockets.delete(socketId);
    this.channel.unsubscribe(socketId, membership.code);
    this.clearGrace(membership.playerId);

    const room = this.rooms.get(membership.code);
    if (!room) return;
    room.removePlayer(membership.playerId);
    this.refreshQuick(room);
    this.scheduleCleanupIfEmpty(room);
  }

  /** 연결이 끊김 → 유예 시간 동안 자리를 유지하고, 그 안에 돌아오지 않으면 퇴장 */
  disconnect(socketId: string): void {
    const membership = this.sockets.get(socketId);
    if (!membership) return;
    this.sockets.delete(socketId);
    const { code, playerId } = membership;
    const room = this.rooms.get(code);
    if (!room) return;

    room.markDisconnected(playerId);
    this.refreshQuick(room);
    this.clearGrace(playerId);
    this.graceTimers.set(
      playerId,
      setTimeout(() => {
        this.graceTimers.delete(playerId);
        const target = this.rooms.get(code);
        if (!target || target.isConnected(playerId)) return;
        target.removePlayer(playerId);
        this.refreshQuick(target);
        this.scheduleCleanupIfEmpty(target);
      }, this.graceMs),
    );
  }

  setReady(socketId: string, ready: boolean): void {
    const membership = this.sockets.get(socketId);
    if (membership) this.rooms.get(membership.code)?.setReady(membership.playerId, ready);
  }

  input(socketId: string, payload: unknown): void {
    const membership = this.sockets.get(socketId);
    if (membership) this.rooms.get(membership.code)?.handleInput(membership.playerId, payload);
  }

  dispose(): void {
    for (const timer of this.graceTimers.values()) clearTimeout(timer);
    for (const timer of this.cleanupTimers.values()) clearTimeout(timer);
    for (const room of this.rooms.values()) room.dispose();
    this.graceTimers.clear();
    this.cleanupTimers.clear();
    this.rooms.clear();
    this.sockets.clear();
    this.quickQueues.clear();
    this.matching.clear();
  }

  private admit(room: Room, socketId: string, nickname: string, clientId: string): Ack<JoinedPayload> {
    this.cancelCleanup(room.code);
    const returning = room.findByClient(clientId);
    if (!returning && room.isFull) return fail('방이 가득 찼어요.');

    if (returning) {
      this.clearGrace(returning.id);
      const previous = room.socketOf(returning.id);
      if (previous && previous !== socketId) {
        // 같은 플레이어가 다른 탭에서 다시 들어옴 → 이전 탭은 방에서 내보낸다
        this.sockets.delete(previous);
        this.channel.kick(previous, room.code, {
          kind: 'warn',
          message: '다른 탭에서 같은 플레이어로 접속해서 이 탭은 방에서 나왔어요.',
        });
      }
      this.sockets.set(socketId, { code: room.code, playerId: returning.id });
      this.channel.subscribe(socketId, room.code);
      room.reconnectPlayer(returning.id, socketId, nickname);
      this.refreshQuick(room);
      return this.joined(socketId);
    }

    const playerId = createPlayerId();
    this.sockets.set(socketId, { code: room.code, playerId });
    this.channel.subscribe(socketId, room.code);
    room.addPlayer(playerId, nickname, clientId, socketId);
    this.refreshQuick(room);
    return this.joined(socketId);
  }

  private joined(socketId: string): Ack<JoinedPayload> {
    const membership = this.sockets.get(socketId);
    const room = membership && this.rooms.get(membership.code);
    return membership && room
      ? { ok: true, data: { room: room.toState(), playerId: membership.playerId } }
      : fail('방에 입장하지 못했습니다. 다시 시도해 주세요.');
  }

  private refreshQuick(room: Room): void {
    if (room.mode !== 'quick') return;
    let queue = this.quickQueues.get(room.gameId);
    if (!queue) this.quickQueues.set(room.gameId, (queue = new Set()));
    if (room.canQuickJoin) queue.add(room);
    else queue.delete(room);
    if (this.matching.has(room.gameId)) return;

    // 재접속·상대 이탈 후 공개 대기방이 두 개 생겨도 한 방에서 만나게 한다.
    this.matching.add(room.gameId);
    try {
      while (queue.size >= 2) {
        const [first, second] = queue;
        if (!first.canQuickJoin) {
          queue.delete(first);
          continue;
        }
        if (!second.canQuickJoin) {
          queue.delete(second);
          continue;
        }
        const player = second.waitingPlayer();
        if (!player) {
          queue.delete(second);
          continue;
        }
        queue.delete(first);
        queue.delete(second);
        this.leave(player.socketId);
        const result = this.admit(first, player.socketId, player.nickname, player.clientId);
        if (result.ok) this.channel.matched(player.socketId, result.data);
      }
    } finally {
      this.matching.delete(room.gameId);
    }
  }

  private scheduleCleanupIfEmpty(room: Room): void {
    if (room.playerCount > 0) return;
    room.dispose();
    this.cancelCleanup(room.code);
    this.cleanupTimers.set(
      room.code,
      setTimeout(() => {
        this.cleanupTimers.delete(room.code);
        if (room.playerCount === 0) this.rooms.delete(room.code);
      }, this.emptyTtlMs),
    );
  }

  private cancelCleanup(code: string): void {
    const timer = this.cleanupTimers.get(code);
    if (timer) clearTimeout(timer);
    this.cleanupTimers.delete(code);
  }

  private clearGrace(playerId: string): void {
    const timer = this.graceTimers.get(playerId);
    if (timer) clearTimeout(timer);
    this.graceTimers.delete(playerId);
  }

  /** 숫자 4자리 (0으로 시작하지 않음) */
  private generateCode(): string {
    for (let attempt = 0; attempt < 2000; attempt++) {
      const code = String(1000 + Math.floor(Math.random() * 9000));
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('사용 가능한 방 코드가 없습니다.');
  }
}
