import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { io, type Socket } from 'socket.io-client';
import { bankPoint, type ClientToServerEvents, type ServerToClientEvents, type SkillshotState } from '@arena/shared';
import { startServer } from '../src/app';
import { checkSkillshot } from './skillshot';
import { checkSkillshotRegression } from './skillshot-regression';
import { checkSkillshotAugments } from './skillshot-augments';

checkSkillshot();
checkSkillshotRegression();
checkSkillshotAugments();
type Bot = Socket<ServerToClientEvents, ClientToServerEvents>;
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const server = await startServer({ port: 0, corsOrigin: '*' });
const bots: Bot[] = [];
try {
  const latencies: number[] = [];
  const duels = await Promise.all(
    Array.from({ length: 12 }, async (_, index) => {
      const pair = await Promise.all(
        [0, 1].map(
          () =>
            new Promise<Bot>((resolve, reject) => {
              const bot: Bot = io(`http://localhost:${server.port}`, { transports: ['websocket'], forceNew: true });
              bots.push(bot);
              bot.once('connect', () => resolve(bot));
              bot.once('connect_error', reject);
            }),
        ),
      );
      const room = await pair[0].timeout(3000).emitWithAck('room:create', {
        nickname: `테스트${index}`,
        gameId: 'skillshot',
        clientId: randomUUID(),
      });
      assert(room.ok);
      const join = await pair[1].timeout(3000).emitWithAck('room:join', {
        nickname: `상대${index}`,
        code: room.data.room.code,
        clientId: randomUUID(),
      });
      assert(join.ok);
      let state: SkillshotState | undefined,
        tick = 0;
      const events = new Set<string>();
      const sent = new Map<string, number>();
      const errors: string[] = [];
      pair[1].on('game:state', (packet) => {
        if (packet.gameId !== 'skillshot') return;
        state = packet.state;
        if (state.tick < tick) errors.push('틱 역행');
        tick = state.tick;
        for (const e of state.effects) {
          const id = `${e.owner}/${e.type}/${e.key}/${e.tick}/${e.seq}`;
          if (events.has(id)) errors.push('중복 스킬 이벤트');
          events.add(id);
          if (e.type === 'fire') {
            const start = sent.get(`${e.owner}/${e.seq}`);
            if (start !== undefined) latencies.push(performance.now() - start);
          }
        }
      });
      pair.forEach((bot) => bot.emit('room:ready', true));
      return {
        pair,
        sent,
        errors,
        get state() {
          return state;
        },
        events,
      };
    }),
  );
  await delay(3300);
  for (let seq = 1; seq <= 40; seq++) {
    for (const duel of duels)
      duel.pair.forEach((bot, slot) => {
        const state = duel.state;
        assert(state?.tick);
        const target = state.players[1 - slot];
        const action = seq === 1 ? 'W' : seq % 8 === 0 ? 'Q' : 'move';
        const point = action === 'move' ? bankPoint(slot as 0 | 1, 210, Math.sin(seq) * 75) : target;
        const input = { action, seq, x: point.x, y: point.y } as const;
        if (action !== 'move') duel.sent.set(`${slot}/${seq}`, performance.now());
        bot.emit('game:input', { gameId: 'skillshot', input });
        // 실제로 도착한 중복 패킷과 이전 입력이 최신 이동·쿨타임을 되돌리지 못해야 한다.
        bot.emit('game:input', { gameId: 'skillshot', input });
        bot.emit('game:input', { gameId: 'skillshot', input: { action: 'move', seq: seq - 1, x: 0, y: 0 } });
      });
    await delay(25);
  }
  await delay(500);
  for (const duel of duels) {
    assert.deepEqual(duel.errors, []);
    const state = duel.state;
    assert(state);
    assert(state.players.every((p) => p.ack === 40));
    for (const p of state.players) {
      const expected = bankPoint(p.slot, 210, Math.sin(39) * 75);
      assert(Math.hypot(p.goal.x - expected.x, p.goal.y - expected.y) < 1e-7);
    }
    assert([...duel.events].some((e) => e.includes('/fire/W/')));
    assert([...duel.events].some((e) => e.includes('/fire/Q/')));
  }
  latencies.sort((a, b) => a - b);
  assert(latencies.length >= 48);
  assert(latencies.at(-1)! < 1000, '발사 전송이 정기 스냅샷까지 대기함');
  console.log(
    `  ✔ 12개 방·24클라이언트, 입력 2,880개, 중복 이벤트 없음, 상대 발사 수신 p95 ${Math.round(latencies[Math.floor(latencies.length * 0.95)])}ms`,
  );
  console.log('SKILLSHOT TEST PASSED');
} finally {
  bots.forEach((bot) => bot.disconnect());
  await server.close();
}
