import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { io, type Socket } from 'socket.io-client';
import type { Ack, GameId, RoomState, JoinedPayload, ClientToServerEvents, ServerToClientEvents } from '@arena/shared';
import { startServer } from '../src/app';

type Bot = Socket<ServerToClientEvents, ClientToServerEvents>;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const server = await startServer({ port: 0, corsOrigin: '*', reconnectGraceMs: 400, emptyRoomTtlMs: 60 });
const all: { socket: Bot; clientId: string; state: RoomState | null; matched: JoinedPayload[] }[] = [];
async function bot(clientId = randomUUID()) {
  const socket: Bot = io('http://127.0.0.1:' + server.port, {
    transports: ['websocket'],
    forceNew: true,
    reconnection: false,
  });
  const item = { socket, clientId, state: null as RoomState | null, matched: [] as JoinedPayload[] };
  socket.on('room:update', (state) => {
    item.state = state;
  });
  socket.on('room:matched', (payload) => {
    item.matched.push(payload);
    item.state = payload.room;
  });
  all.push(item);
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', () => resolve());
    socket.once('connect_error', reject);
  });
  return item;
}
type Player = Awaited<ReturnType<typeof bot>>;
async function enter(p: Player, gameId: GameId = 'skillshot', mode: 'quick' | 'create' = 'quick') {
  const ack: Ack<JoinedPayload> = await p.socket.timeout(2500).emitWithAck(mode === 'quick' ? 'room:quick' : 'room:create', {
    gameId,
    nickname: '매칭' + all.indexOf(p),
    clientId: p.clientId,
  });
  assert(ack.ok, ack.ok ? '' : ack.error);
  return ack.data;
}
async function join(p: Player, code: string) {
  const ack: Ack<JoinedPayload> = await p.socket.timeout(2500).emitWithAck('room:join', { code, nickname: '복귀', clientId: p.clientId });
  assert(ack.ok, ack.ok ? '' : ack.error);
  return ack.data;
}
async function clean() {
  all.forEach((p) => p.socket.connected && p.socket.emit('room:leave'));
  await pause(30);
  all.forEach((p) => p.socket.disconnect());
  all.length = 0;
  await pause(80);
}
try {
  {
    const invite = await bot(),
      a = await bot(),
      b = await bot(),
      c = await bot();
    const privateRoom = await enter(invite, 'skillshot', 'create'),
      first = await enter(a),
      second = await enter(b),
      third = await enter(c);
    assert.equal(privateRoom.room.mode, 'invite');
    assert.notEqual(first.room.code, privateRoom.room.code);
    assert.equal(first.room.mode, 'quick');
    assert.equal(first.room.players.length, 1);
    assert.equal(second.room.code, first.room.code);
    assert.equal(second.room.players.length, 2);
    assert.notEqual(third.room.code, first.room.code);
    assert.equal(third.room.status, 'waiting');
    await pause(30);
    assert.equal(a.state?.players.length, 2);
    console.log('PASS 첫 입장 대기방 생성, 다음 입장 합류, 초대방·정원 분리');
  }
  await clean();
  {
    const a = await bot(),
      b = await bot();
    const [one, two] = await Promise.all([enter(a), enter(a)]);
    assert.equal(one.room.code, two.room.code);
    assert.equal(one.playerId, two.playerId);
    assert.equal(two.room.players.length, 1);
    const other = await enter(b, 'fencing');
    assert.notEqual(one.room.code, other.room.code);
    const invalid = await a.socket
      .timeout(2500)
      .emitWithAck('room:quick', { gameId: 'missing' as GameId, nickname: '테스트', clientId: a.clientId });
    assert(!invalid.ok);
    assert.equal((await enter(a)).room.code, one.room.code);
    a.socket.emit('room:leave');
    await pause(20);
    const c = await bot(),
      next = await enter(c);
    assert.notEqual(next.room.code, one.room.code);
    console.log('PASS 중복 입장 멱등성, 게임별 분리, 잘못된 요청·대기 취소');
  }
  await clean();
  {
    const a = await bot(),
      b = await bot(),
      c = await bot(),
      d = await bot();
    const original = await enter(a);
    await enter(b);
    const selected = await enter(c);
    const moved = await join(a, selected.room.code);
    assert.equal(moved.room.code, selected.room.code);
    assert.equal(moved.room.players.length, 2);
    assert(moved.room.players.some((p) => p.id === selected.playerId));
    const next = await enter(d);
    assert.equal(next.room.code, original.room.code);
    assert.equal(next.room.players.length, 2);
    console.log('PASS 방 코드 이동 시 선택한 자리를 먼저 확보, 대기방 재매칭과 정원 충돌 방지');
  }
  await clean();
  {
    const players = await Promise.all(Array.from({ length: 24 }, () => bot()));
    const joined = await Promise.all(players.map((p) => enter(p)));
    const rooms = new Map<string, JoinedPayload[]>();
    joined.forEach((payload) => {
      const group = rooms.get(payload.room.code) ?? [];
      group.push(payload);
      rooms.set(payload.room.code, group);
    });
    assert.equal(rooms.size, 12);
    for (const group of rooms.values()) {
      assert.equal(group.length, 2);
      assert.notEqual(group[0].playerId, group[1].playerId);
    }
    await pause(30);
    for (const p of players) assert.equal(p.state?.players.length, 2);
    console.log('PASS 24명 동시 입장 → 12개 방, 초과 입장·자기 매칭 없음');
  }
  await clean();
  {
    const a = await bot(),
      b = await bot();
    const first = await enter(a);
    a.socket.disconnect();
    await pause(30);
    const waiting = await enter(b);
    assert.notEqual(waiting.room.code, first.room.code);
    const restored = await bot(a.clientId),
      result = await join(restored, first.room.code);
    assert.equal(result.room.code, waiting.room.code);
    assert.equal(result.room.players.length, 2);
    await pause(30);
    assert.equal(restored.matched.at(-1)?.room.code, waiting.room.code);
    assert.equal(b.state?.players.length, 2);
    console.log('PASS 오프라인 대기자 제외, 재접속 시 흩어진 공개 대기방 합치기');
  }
  await clean();
  {
    const a = await bot(),
      b = await bot(),
      c = await bot();
    const first = await enter(a);
    await enter(b);
    a.socket.disconnect();
    const waiting = await enter(c);
    assert.notEqual(waiting.room.code, first.room.code);
    const restored = await bot(a.clientId),
      back = await join(restored, first.room.code);
    assert.equal(back.room.code, first.room.code);
    assert.equal(back.playerId, first.playerId);
    assert.equal(back.room.players.length, 2);
    console.log('PASS 상대가 있는 방은 재접속 좌석·플레이어 ID 유지');
  }
  await clean();
  {
    const a = await bot(),
      b = await bot(),
      c = await bot();
    await enter(a);
    await enter(b);
    a.socket.disconnect();
    const waiting = await enter(c);
    await pause(550);
    assert.equal(b.matched.at(-1)?.room.code, waiting.room.code);
    assert.equal(b.state?.players.length, 2);
    console.log('PASS 재접속 유예 만료 후 남은 이용자 재매칭');
  }
  await clean();
  {
    const a = await bot(),
      b = await bot(),
      c = await bot();
    await enter(a);
    await enter(b);
    a.socket.emit('room:ready', true);
    b.socket.emit('room:ready', true);
    await pause(30);
    assert.equal(b.state?.status, 'countdown');
    const waiting = await enter(c);
    a.socket.emit('room:leave');
    await pause(60);
    assert.equal(b.matched.at(-1)?.room.code, waiting.room.code);
    assert.equal(b.state?.status, 'waiting');
    assert(b.state?.players.every((p) => !p.ready));
    console.log('PASS 카운트다운 중 이탈 → 취소 후 재매칭, 준비 상태 초기화');
  }
  console.log('MATCHMAKING TEST PASSED');
} finally {
  all.forEach((p) => p.socket.disconnect());
  await server.close();
}
