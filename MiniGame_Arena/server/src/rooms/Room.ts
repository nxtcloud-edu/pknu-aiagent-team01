import {
  COUNTDOWN_SEC,
  MAX_PLAYERS,
  type GameId,
  type GameResult,
  type GameStatePayload,
  type Notice,
  type PlayerInfo,
  type PlayerSlot,
  type ResultReason,
  type RoomState,
  type RoomStatus,
  type RoomMode,
  type JoinedPayload,
} from '@arena/shared';
import { createGameSession } from '../games/registry';
import type { GameSession } from '../games/types';

/** Room 이 실시간 통신 계층으로 메시지를 내보내는 통로 */
export interface RoomChannel {
  matched(socketId: string, payload: JoinedPayload): void;
  roomUpdate(code: string, room: RoomState): void;
  notice(code: string, notice: Notice): void;
  gameState(code: string, payload: GameStatePayload): void;
  subscribe(socketId: string, code: string): void;
  unsubscribe(socketId: string, code: string): void;
  /** 특정 연결을 방 채널에서 빼고 room:left 를 보낸다 */
  kick(socketId: string, code: string, notice: Notice): void;
}

/** 다른 플레이어에게 공개하지 않는 좌석 정보 */
interface Seat {
  clientId: string;
  /** 연결이 끊긴 동안은 null */
  socketId: string | null;
}

/**
 * 방 하나의 진행 상태(대기 → 카운트다운 → 진행 → 결과)를 관리한다.
 * 게임 규칙은 GameSession 이 담당하고, 승패 확정·전적·재경기·이탈·재접속은 여기서 처리한다.
 */
export class Room {
  readonly code: string;
  readonly gameId: GameId;
  readonly mode: RoomMode;
  private readonly channel: RoomChannel;

  private status: RoomStatus = 'waiting';
  private players: PlayerInfo[] = [];
  private readonly seats = new Map<string, Seat>();
  private round = 0;
  private countdown = 0;
  private lastResult: GameResult | null = null;
  private session: GameSession | null = null;
  private countdownTimer: ReturnType<typeof setInterval> | null = null;

  constructor(code: string, gameId: GameId, channel: RoomChannel, mode: RoomMode = 'invite') {
    this.code = code;
    this.gameId = gameId;
    this.mode = mode;
    this.channel = channel;
  }

  get playerCount(): number {
    return this.players.length;
  }

  get isFull(): boolean {
    return this.players.length >= MAX_PLAYERS;
  }

  get canQuickJoin(): boolean {
    return this.mode === 'quick' && this.status === 'waiting' && this.players.length === 1 && this.players[0].connected;
  }

  waitingPlayer(): { id: string; nickname: string; clientId: string; socketId: string } | null {
    if (!this.canQuickJoin) return null;
    const p = this.players[0],
      seat = this.seats.get(p.id);
    return seat?.socketId ? { id: p.id, nickname: p.nickname, clientId: seat.clientId, socketId: seat.socketId } : null;
  }

  findByClient(clientId: string): PlayerInfo | undefined {
    return this.players.find((p) => this.seats.get(p.id)?.clientId === clientId);
  }

  socketOf(playerId: string): string | null {
    return this.seats.get(playerId)?.socketId ?? null;
  }

  isConnected(playerId: string): boolean {
    return this.players.find((p) => p.id === playerId)?.connected ?? false;
  }

  addPlayer(id: string, nickname: string, clientId: string, socketId: string): void {
    const taken = new Set(this.players.map((p) => p.slot));
    const slot: PlayerSlot = taken.has(0) ? 1 : 0;
    this.players.push({ id, nickname, slot, ready: false, wins: 0, connected: true });
    this.players.sort((a, b) => a.slot - b.slot);
    this.seats.set(id, { clientId, socketId });
    this.backToWaiting();
    this.broadcast();
  }

  /** 같은 clientId 로 다시 들어온 플레이어를 원래 자리(슬롯·전적·진행 중인 게임)로 복귀시킨다 */
  reconnectPlayer(id: string, socketId: string, nickname: string): void {
    const player = this.players.find((p) => p.id === id);
    const seat = this.seats.get(id);
    if (!player || !seat) return;
    seat.socketId = socketId;
    player.nickname = nickname;
    if (!player.connected) {
      player.connected = true;
      this.notify('info', `${player.nickname}님이 다시 연결되었습니다.`);
    }
    this.broadcast();
  }

  /** 연결이 끊긴 플레이어는 자리를 유지한다. 유예 시간이 지나면 RoomManager 가 removePlayer 를 호출한다. */
  markDisconnected(id: string): void {
    const player = this.players.find((p) => p.id === id);
    const seat = this.seats.get(id);
    if (!player || !seat) return;
    seat.socketId = null;
    player.connected = false;
    player.ready = false;

    if (this.status === 'countdown') {
      this.round -= 1; // 시작하지 못한 라운드는 세지 않는다
      this.backToWaiting();
      this.notify('warn', `${player.nickname}님의 연결이 끊어져 시작을 취소했습니다.`);
    } else {
      this.session?.onPlayerDisconnect?.(id);
      this.notify('warn', `${player.nickname}님의 연결이 끊어졌습니다. 다시 연결되기를 기다리는 중…`);
    }
    this.broadcast();
  }

  removePlayer(id: string): void {
    const leaver = this.players.find((p) => p.id === id);
    if (!leaver) return;
    this.players = this.players.filter((p) => p.id !== id);
    this.seats.delete(id);

    const remaining = this.players[0];
    const inGame = this.status === 'countdown' || this.status === 'playing';
    if (remaining && inGame) {
      remaining.wins += 1;
      this.lastResult = { round: this.round, winnerId: remaining.id, reason: 'forfeit' };
      this.notify('warn', `${leaver.nickname}님이 나가서 부전승 처리되었습니다.`);
    } else if (remaining) {
      this.notify('info', `${leaver.nickname}님이 방을 나갔습니다.`);
    }
    this.backToWaiting();
    this.broadcast();
  }

  /** 대기실의 준비, 결과 화면의 재경기 요청 모두 이 메서드로 처리 */
  setReady(id: string, ready: boolean): void {
    if (this.status !== 'waiting' && this.status !== 'finished') return;
    const player = this.players.find((p) => p.id === id);
    if (!player || !player.connected || !this.isFull) return;
    player.ready = ready;
    if (this.players.every((p) => p.ready && p.connected)) this.startCountdown();
    else this.broadcast();
  }

  handleInput(id: string, payload: unknown): void {
    if (this.status !== 'playing' || !this.session) return;
    if (!payload || typeof payload !== 'object') return;
    const { gameId, input } = payload as { gameId?: unknown; input?: unknown };
    if (gameId !== this.gameId || !this.isConnected(id)) return;
    this.session.handleInput(id, input);
  }

  dispose(): void {
    this.stopSession();
  }

  toState(): RoomState {
    return {
      code: this.code,
      gameId: this.gameId,
      mode: this.mode,
      status: this.status,
      players: this.players.map((p) => ({ ...p })),
      round: this.round,
      countdown: this.countdown,
      lastResult: this.lastResult,
    };
  }

  private startCountdown(): void {
    this.stopSession();
    this.round += 1;
    const round = this.round;
    this.players.forEach((p) => {
      p.ready = false;
    });
    this.lastResult = null;
    this.status = 'countdown';
    this.countdown = COUNTDOWN_SEC;

    const session = createGameSession(this.gameId, {
      players: this.players.map((p) => ({ ...p })),
      emitState: (state) =>
        this.channel.gameState(this.code, { code: this.code, gameId: this.gameId, round, state } as GameStatePayload),
      finish: ({ winnerId, reason, score }) => this.finishRound(round, winnerId, reason, score),
    });
    this.session = session;
    this.broadcast();
    session.emitSnapshot();

    this.countdownTimer = setInterval(() => {
      this.countdown -= 1;
      if (this.countdown > 0) {
        this.broadcast();
        session.emitSnapshot();
        return;
      }
      this.clearCountdown();
      this.status = 'playing';
      this.broadcast();
      session.start();
    }, 1000);
  }

  /** GameSession 이 판정한 결과를 확정한다 (서버 기준 판정) */
  private finishRound(round: number, winnerId: string | null, reason: ResultReason, score?: [number, number]): void {
    if (round !== this.round || this.status !== 'playing') return;
    this.stopSession();
    const winner = this.players.find((p) => p.id === winnerId);
    if (winner) winner.wins += 1;
    this.lastResult = { round, winnerId: winner?.id ?? null, reason, ...(score && { score }) };
    this.status = 'finished';
    this.broadcast();
  }

  private backToWaiting(): void {
    this.stopSession();
    this.status = 'waiting';
    this.countdown = 0;
    this.players.forEach((p) => {
      p.ready = false;
    });
  }

  private stopSession(): void {
    this.clearCountdown();
    this.session?.dispose();
    this.session = null;
  }

  private clearCountdown(): void {
    if (this.countdownTimer) clearInterval(this.countdownTimer);
    this.countdownTimer = null;
  }

  private notify(kind: Notice['kind'], message: string): void {
    this.channel.notice(this.code, { kind, message });
  }

  private broadcast(): void {
    this.channel.roomUpdate(this.code, this.toState());
  }
}
