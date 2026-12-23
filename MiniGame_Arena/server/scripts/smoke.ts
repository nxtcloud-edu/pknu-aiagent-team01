/**
 * 서버 스모크 테스트 — 임의 포트로 서버를 띄우고 봇들이 실제 프로토콜로 플레이한다.
 * [팽이 대전] 방 생성 → 잘못된 코드/정원 초과 거부 → 초대 링크로 참가 → 대전 → 서버 판정 → 재경기
 * → 게임 중 재접속(같은 자리 복귀) → 유예 시간 초과 시 부전승 → 다른 탭 접속(자리 이전) → 빈 방 유지/삭제
 * [에어하키] 물리 규칙(진영 제한·벽·골·서브·5골 승리·연장·시간 판정) → 봇 대전 → 점수가 담긴 서버 판정
 * 실행: npm run smoke
 */
import { randomBytes } from 'node:crypto';
import { io, type Socket } from 'socket.io-client';
import {
  AIRHOCKEY,
  type AirHockeyInput,
  type AirHockeySide,
  type AirHockeyState,
  type ClientToServerEvents,
  type Notice,
  type RoomState,
  type ServerToClientEvents,
  type SpinTopState,
} from '@arena/shared';
import { startServer } from '../src/app';
import { checkFencing } from './fencing';
import { checkSkillshot } from './skillshot';
import { checkSkillshotRegression } from './skillshot-regression';
import { checkSkillshotAugments } from './skillshot-augments';
import { applyInput, createWorld, snapshot, stepWorld, type World } from '../src/games/airhockey/physics';

type Bot = Socket<ServerToClientEvents, ClientToServerEvents>;

const GRACE_MS = 1500;
const EMPTY_TTL_MS = 2000;
const server = await startServer({ port: 0, corsOrigin: '*', reconnectGraceMs: GRACE_MS, emptyRoomTtlMs: EMPTY_TTL_MS });
const url = `http://localhost:${server.port}`;
const newClientId = () => randomBytes(9).toString('hex');
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

function connect(): Promise<Bot> {
  const socket: Bot = io(url, { transports: ['websocket'], forceNew: true });
  return new Promise((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

function waitFor<T>(bot: Bot, event: 'room:update' | 'room:notice' | 'room:left', match: (v: T) => boolean = () => true, timeoutMs = 8000): Promise<T> {
  return new Promise((resolve, reject) => {
    const handler = (value: T) => {
      if (!match(value)) return;
      clearTimeout(timer);
      bot.off(event, handler as never);
      resolve(value);
    };
    const timer = setTimeout(() => {
      bot.off(event, handler as never);
      reject(new Error(`${event} 대기 시간 초과`));
    }, timeoutMs);
    bot.on(event, handler as never);
  });
}

const waitForRoom = (bot: Bot, match: (r: RoomState) => boolean, timeoutMs?: number) =>
  waitFor<RoomState>(bot, 'room:update', match, timeoutMs);

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const ok = (message: string) => console.log(`  ✔ ${message}`);

const HX = AIRHOCKEY.TABLE_LENGTH / 2;
const HY = AIRHOCKEY.TABLE_WIDTH / 2;

/** 에어하키 물리를 실시간 없이 직접 돌려 규칙을 확인한다 */
function checkAirHockeyRules(): void {
  const C = AIRHOCKEY;
  const STEP = 1 / C.TICK_RATE;
  const fresh = () => createWorld([{ id: 'L', slot: 0 }, { id: 'R', slot: 1 }]);
  const run = (world: World, sec: number) => {
    for (let i = 0; i < Math.round(sec / STEP); i++) {
      const outcome = stepWorld(world, STEP);
      if (outcome) return outcome;
    }
    return null;
  };
  /** 오른쪽 말렛을 골문 앞에서 비켜 세운다 (입력이 없으면 그 자리에 머문다) */
  const clearRightGoal = (world: World) => {
    world.mallets[1].y = 200;
  };

  const bounds = fresh();
  bounds.puck = { x: 400, y: 200, vx: 0, vy: 0, live: true };
  applyInput(bounds, 'L', { targetX: 900, targetY: 0 });
  run(bounds, 1.5);
  assert(bounds.mallets[0].x <= -C.MALLET_RADIUS + 1e-6, `말렛이 센터라인을 넘음: x=${bounds.mallets[0].x}`);
  applyInput(bounds, 'L', { targetX: -900, targetY: -500 });
  run(bounds, 2);
  const corner = Math.hypot(bounds.mallets[0].x + HX - C.CORNER_RADIUS, bounds.mallets[0].y + HY - C.CORNER_RADIUS);
  assert(corner <= C.CORNER_RADIUS - C.MALLET_RADIUS + 1e-6, '말렛이 테이블 모서리 밖으로 나감');
  ok('말렛은 자기 진영과 테이블 안에서만 움직임');

  const sweep = fresh();
  sweep.puck.x = -200;
  applyInput(sweep, 'L', { targetX: -40, targetY: 0 });
  run(sweep, STEP);
  assert(sweep.mallets[0].x === -40 && sweep.hit.seq > 0 && sweep.puck.vx > 0, '장거리 이동 중 퍽 통과');
  ok('한 틱 안에 300px 이동하며 경로 중간의 퍽 타격');

  const pointer = fresh();
  const left = pointer.mallets[0];
  const legacy = { targetX: -130, targetY: 70, smash: true };
  applyInput(pointer, 'L', legacy);
  run(pointer, STEP);
  assert(left.x === legacy.targetX && left.y === legacy.targetY && left.smashTime === 0, '즉시 이동 또는 스매시 차단 실패');
  run(pointer, 1);
  assert(left.x === -130 && left.y === 70 && !left.vx && !left.vy, '포인터 위치에 정지하지 않음');
  applyInput(pointer, 'L', { targetX: -300, targetY: 0 });
  run(pointer, STEP);
  applyInput(pointer, 'L', { stop: true });
  const stopped = left.x;
  run(pointer, 1);
  assert(left.x === stopped && !left.vx && !left.vy, '연결 해제 후에도 이동함');
  ok('포인터 즉시 이동, 스매시 차단, 연결 해제 시 정지');

  const hitSpeed = (distance: number, incoming = 0) => {
    const world = fresh();
    const m = world.mallets[0];
    world.puck.x = m.x + C.MALLET_RADIUS + C.PUCK_RADIUS;
    world.puck.vx = -incoming;
    applyInput(world, 'L', { targetX: m.x + distance, targetY: 0 });
    run(world, STEP);
    return world.puck.vx;
  };
  const drag = Math.exp(-C.PUCK_DAMPING * STEP * (1 - 1 / C.SUBSTEPS));
  const normal = (10 / STEP) * (1 + C.MALLET_RESTITUTION);
  assert(Math.abs(hitSpeed(10) - normal * C.PUCK_HIT_MULTIPLIER * drag) < 1, '일반 타격 배율 오류');
  assert(Math.abs(hitSpeed(30) - C.PUCK_MAX_SPEED * drag) < 1, '강한 타격의 속도 상한 오류');
  assert(Math.abs(hitSpeed(0, 800) - 800 * C.MALLET_RESTITUTION * Math.exp(-C.PUCK_DAMPING * STEP)) < 1, '정지 수비 반발력 오류');
  ok(`일반 타격 ${C.PUCK_HIT_MULTIPLIER}배, 퍽 최고 속도 ${C.PUCK_MAX_SPEED}px/s, 정지 수비 반발력 유지`);

  const wall = fresh();
  wall.puck = { x: 0, y: 100, vx: 0, vy: 800, live: true };
  run(wall, 0.4);
  assert(wall.puck.vy < 0 && wall.puck.y <= HY - C.PUCK_RADIUS && wall.bounce.seq > 0, '퍽이 벽에서 튕기지 않음');
  ok('퍽은 벽에서 튕겨 나옴');

  const goal = fresh();
  clearRightGoal(goal);
  goal.puck = { x: 200, y: 10, vx: 900, vy: 0, live: true };
  run(goal, 0.5);
  assert(goal.mallets[0].score === 1 && !goal.puck.live && goal.goal.scorerId === 'L', '골 판정 실패');
  run(goal, C.GOAL_PAUSE_SEC);
  assert(goal.puck.live && goal.puck.x === C.SERVE_OFFSET && goal.puck.y === 0, '실점한 쪽에서 퍽이 다시 나오지 않음');
  ok(`골 → ${C.GOAL_PAUSE_SEC}초 뒤 실점한 쪽 진영에서 퍽이 다시 나옴`);

  let win = null;
  for (let i = 0; i < C.WIN_SCORE && !win; i++) {
    goal.puck = { x: 200, y: 10, vx: 900, vy: 0, live: true };
    win = run(goal, 0.5 + C.GOAL_PAUSE_SEC);
  }
  assert(win?.winnerId === 'L' && win.reason === 'goal' && win.score[0] === C.WIN_SCORE, `목표 점수 승리 판정 실패: ${JSON.stringify(win)}`);
  ok(`먼저 ${C.WIN_SCORE}골 → 승리 (${win.score.join(' : ')})`);

  const overtime = fresh();
  overtime.t = C.TIME_LIMIT_SEC - 0.05;
  run(overtime, 0.1);
  assert(overtime.overtime, '동점으로 시간이 끝났는데 연장전이 시작되지 않음');
  overtime.mallets[0].y = 200;
  overtime.puck = { x: -200, y: 0, vx: -900, vy: 0, live: true };
  const golden = run(overtime, 3);
  assert(golden?.winnerId === 'R' && golden.reason === 'goldengoal', `골든골 판정 실패: ${JSON.stringify(golden)}`);
  ok('동점으로 시간 종료 → 골든골 연장전 → 먼저 넣은 쪽 승리');

  const lead = fresh();
  lead.mallets[0].score = 2;
  lead.mallets[1].score = 1;
  lead.t = C.TIME_LIMIT_SEC - 0.02;
  const timeout = run(lead, 0.1);
  assert(timeout?.winnerId === 'L' && timeout.reason === 'timeout', '시간 종료 판정승 실패');
  const draw = fresh();
  clearRightGoal(draw);
  draw.mallets[1].score = 1;
  draw.t = C.TIME_LIMIT_SEC - 0.05;
  draw.puck = { x: HX - 1, y: 0, vx: 900, vy: 0, live: true };
  run(draw, C.GOAL_PAUSE_SEC + 0.1);
  assert(draw.overtime && draw.puck.live && snapshot(draw).timeLeft === C.OVERTIME_SEC, '동점 골 연출 중 연장 시간이 차감됨');
  assert(!run(draw, C.OVERTIME_SEC - 0.2), '연장전이 일찍 끝남');
  const drawn = run(draw, 0.3);
  assert(drawn && drawn.winnerId === null && drawn.reason === 'timeout', '연장전 종료 무승부 실패');
  ok('시간 종료 시 앞선 쪽 판정승, 연장전에도 골이 없으면 무승부');
}

/** 첫 슛은 P1이, 이후 서브는 P2가 오른쪽 골문으로 친다 (자책골 검증). */
function pushRightInput(state: AirHockeyState, side: AirHockeySide): AirHockeyInput {
  if (side < 0) return { targetX: 0, targetY: 0 };
  if (state.goal.seq === 0) return { targetX: 120, targetY: 170 };
  return { targetX: state.puck.live ? 400 : 120, targetY: 0 };
}

try {
  console.log('[팽이 대전]');
  const a = await connect();
  const b = await connect();
  const idA = newClientId();
  const idB = newClientId();

  const created = await a.emitWithAck('room:create', { nickname: '봇A', gameId: 'spintop', clientId: idA });
  assert(created.ok, '방 생성 실패');
  const code = created.data.room.code;
  const playerA = created.data.playerId;
  assert(/^\d{4}$/.test(code), `방 코드가 숫자 4자리가 아님: ${code}`);
  ok(`방 생성 (코드 ${code})`);

  const wrong = await b.emitWithAck('room:join', { nickname: '봇B', code: '0000', clientId: idB });
  assert(!wrong.ok, '존재하지 않는 코드가 허용됨');
  ok(`잘못된 코드 거부: "${wrong.error}"`);

  const joined = await b.emitWithAck('room:join', {
    nickname: '봇B',
    code: `http://192.168.0.2:5173/?room=${code}`,
    clientId: idB,
  });
  assert(joined.ok && joined.data.room.players.length === 2, '초대 링크로 참가 실패');
  const playerB = joined.data.playerId;
  ok('초대 링크 전체를 코드로 붙여넣어도 참가');

  const third = await connect();
  const full = await third.emitWithAck('room:join', { nickname: '봇C', code, clientId: newClientId() });
  assert(!full.ok, '3번째 플레이어가 입장함');
  third.disconnect();
  ok(`정원 초과 거부: "${full.error}"`);

  let latest: SpinTopState | null = null;
  a.on('game:state', (payload) => {
    if (payload.gameId === 'spintop') latest = payload.state;
  });

  const playing = waitForRoom(a, (r) => r.status === 'playing');
  a.emit('room:ready', true);
  b.emit('room:ready', true);
  await playing;
  ok('둘 다 준비 → 카운트다운 → 게임 시작');

  // 봇A: 상대를 쫓아가며 가까우면 돌진. 봇B: 가만히 있음
  const brain = setInterval(() => {
    const state = latest as SpinTopState | null;
    const me = state?.players.find((p) => p.id === playerA);
    const rival = state?.players.find((p) => p.id !== playerA);
    if (!me || !rival) return;
    const dx = rival.x - me.x;
    const dy = rival.y - me.y;
    const len = Math.hypot(dx, dy) || 1;
    a.emit('game:input', { gameId: 'spintop', input: { x: dx / len, y: dy / len, dash: me.cooldown === 0 && len < 220 } });
  }, 100);
  const finished = await waitForRoom(a, (r) => r.status === 'finished', 75_000);
  clearInterval(brain);
  const result = finished.lastResult;
  assert(result, '결과가 없음');
  const winner = finished.players.find((p) => p.id === result.winnerId);
  ok(`서버 판정: ${winner ? `${winner.nickname} 승리` : '무승부'} (${result.reason})`);

  const rematch = waitForRoom(a, (r) => r.status === 'playing' && r.round === 2);
  a.emit('room:ready', true);
  b.emit('room:ready', true);
  await rematch;
  ok('재경기 시작 (라운드 2)');

  // 게임 중 B 연결 끊김 → 자리 유지 → 같은 clientId 로 재접속하면 같은 자리로 복귀
  const offline = waitForRoom(a, (r) => r.players.some((p) => p.id === playerB && !p.connected));
  b.disconnect();
  const whileOffline = await offline;
  assert(whileOffline.status === 'playing', '연결이 끊기자마자 게임이 끝남');
  const b2 = await connect();
  const resumed = await b2.emitWithAck('room:join', { nickname: '봇B', code, clientId: idB });
  assert(resumed.ok && resumed.data.playerId === playerB, '재접속했는데 다른 플레이어로 들어감');
  assert(resumed.data.room.status === 'playing', '재접속 후 게임이 이어지지 않음');
  ok('게임 중 연결 끊김 → 같은 자리로 재접속, 게임 계속');

  // 유예 시간 안에 돌아오지 않으면 부전승
  const forfeit = waitForRoom(a, (r) => r.status === 'waiting' && r.players.length === 1, GRACE_MS + 4000);
  b2.disconnect();
  const afterForfeit = await forfeit;
  assert(afterForfeit.lastResult?.reason === 'forfeit' && afterForfeit.lastResult.winnerId === playerA, '부전승 처리 안 됨');
  ok(`재접속 유예(${GRACE_MS / 1000}초) 초과 → 부전승 + 대기실 복귀`);

  // A 와 같은 clientId 를 가진 다른 탭 → 자리 이전, 기존 탭은 room:left
  const tab2 = await connect();
  const kicked = waitFor<Notice>(a, 'room:left');
  const takeover = await tab2.emitWithAck('room:join', { nickname: '봇A', code, clientId: idA });
  assert(takeover.ok && takeover.data.playerId === playerA, '다른 탭이 같은 자리를 이어받지 못함');
  await kicked;
  const winsKept = takeover.data.room.players.find((p) => p.id === playerA)?.wins ?? 0;
  assert(winsKept >= 1, '전적이 유지되지 않음');
  ok(`같은 플레이어가 다른 탭에서 접속 → 자리·전적(${winsKept}승) 이전, 이전 탭은 방에서 나감`);

  // 모두 나가도 빈 방은 잠시 유지 → 초대 링크로 늦게 와도 입장 가능
  tab2.emit('room:leave');
  await delay(300);
  const late = await connect();
  const lateJoin = await late.emitWithAck('room:join', { nickname: '늦은봇', code, clientId: newClientId() });
  assert(lateJoin.ok, '빈 방이 바로 삭제됨');
  ok('모두 나간 직후에도 같은 코드로 입장 가능');
  late.emit('room:leave');
  await delay(EMPTY_TTL_MS + 500);
  const tooLate = await late.emitWithAck('room:join', { nickname: '늦은봇', code, clientId: newClientId() });
  assert(!tooLate.ok, '빈 방이 삭제되지 않음');
  ok(`빈 방은 ${EMPTY_TTL_MS / 1000}초 뒤 삭제`);

  for (const bot of [a, tab2, late]) bot.disconnect();

  console.log('\n[에어하키]');
  checkAirHockeyRules();

  const h1 = await connect();
  const h2 = await connect();
  const hockey = await h1.emitWithAck('room:create', { nickname: '하키봇1', gameId: 'airhockey', clientId: newClientId() });
  assert(hockey.ok && hockey.data.room.gameId === 'airhockey', '에어하키 방 생성 실패');
  const hockeyCode = hockey.data.room.code;
  const hockeyJoin = await h2.emitWithAck('room:join', { nickname: '하키봇2', code: hockeyCode, clientId: newClientId() });
  assert(hockeyJoin.ok, '에어하키 방 참가 실패');
  const bots = [
    { socket: h1, id: hockey.data.playerId, side: -1 as AirHockeySide },
    { socket: h2, id: hockeyJoin.data.playerId, side: 1 as AirHockeySide },
  ];
  ok(`에어하키 방 생성·참가 (코드 ${hockeyCode})`);

  let table: AirHockeyState | null = null;
  let snapshots = 0;
  let firstAt = 0;
  let lastAt = 0;
  let smashHits = 0;
  h1.on('game:state', (payload) => {
    if (payload.gameId !== 'airhockey') return;
    const { hit } = payload.state;
    if (table && hit.seq > table.hit.seq && hit.smash) smashHits += 1;
    table = payload.state;
    if (payload.state.t > 0) {
      lastAt = performance.now();
      if (snapshots++ === 0) firstAt = lastAt;
    }
  });

  const hockeyPlaying = waitForRoom(h1, (r) => r.status === 'playing');
  h1.emit('room:ready', true);
  h2.emit('room:ready', true);
  await hockeyPlaying;
  const start = table as AirHockeyState | null;
  assert(start && start.players.length === 2 && start.puck.x === 0 && start.puck.y === 0, '에어하키 시작 상태가 이상함');
  ok('둘 다 준비 → 카운트다운 → 센터에 퍽을 놓고 시작');

  // 잘못된 입력은 멈춤으로 처리하거나 무시하고 서버가 계속 돌아가야 한다
  h2.emit('game:input', { gameId: 'airhockey', input: { targetX: 'a', targetY: Infinity, smash: true } } as never);
  h2.emit('game:input', { gameId: 'airhockey', input: null } as never);
  h2.emit('game:input', { gameId: 'spintop', input: { x: 1, y: 0, dash: true } });

  const brains = bots.map((bot) =>
    setInterval(() => {
      const state = table as AirHockeyState | null;
      if (state) bot.socket.emit('game:input', { gameId: 'airhockey', input: pushRightInput(state, bot.side) });
    }, 50),
  );
  const startedAt = performance.now();
  const hockeyDone = await waitForRoom(h1, (r) => r.status === 'finished', 60_000);
  brains.forEach(clearInterval);
  const hockeyResult = hockeyDone.lastResult;
  const hockeyWinner = hockeyDone.players.find((p) => p.id === hockeyResult?.winnerId);
  assert(hockeyResult?.score, '에어하키 결과에 최종 점수가 없음');
  assert(
    hockeyResult.reason === 'goal' && hockeyWinner?.id === bots[0].id && hockeyResult.score[0] === AIRHOCKEY.WIN_SCORE,
    `에어하키 판정이 예상과 다름: ${JSON.stringify(hockeyResult)}`,
  );
  const final = table as AirHockeyState | null;
  assert(final && final.players.map((p) => p.score).join() === hockeyResult.score.join(), '마지막 상태와 결과 점수가 다름');
  assert(hockeyWinner.wins === 1, '승자의 전적이 오르지 않음');
  assert(smashHits === 0, '비활성화된 스매시가 발동함');
  const seconds = ((performance.now() - startedAt) / 1000).toFixed(1);
  ok(
    `봇 대전 ${seconds}초: ${hockeyWinner.nickname} 승리 ${hockeyResult.score.join(' : ')} (스매시 ${smashHits}회, 자책골 포함, 서버 판정 ${hockeyResult.reason})`,
  );
  const interval = snapshots > 1 ? (lastAt - firstAt) / (snapshots - 1) : NaN;
  ok(`상태 스냅샷 ${snapshots}개 수신, 평균 간격 ${interval.toFixed(1)}ms`);

  const rematchPlaying = waitForRoom(h1, (r) => r.status === 'playing' && r.round === hockeyDone.round + 1);
  h1.emit('room:ready', true);
  h2.emit('room:ready', true);
  const hockeyRematch = await rematchPlaying;
  const reset = table as AirHockeyState | null;
  assert(hockeyRematch.lastResult === null && hockeyRematch.players[0].wins === 1, '재경기에서 이전 결과나 누적 승수가 잘못됨');
  assert(reset && reset.goal.seq === 0 && reset.players.every((p) => p.score === 0), '재경기에서 득점이 초기화되지 않음');
  ok('에어하키 재경기 → 라운드 점수는 0 대 0, 누적 승수는 유지');

  h1.emit('room:leave');
  h2.emit('room:leave');
  await delay(100);
  for (const bot of [h1, h2]) bot.disconnect();
  console.log('[펜싱 대전]');
  checkFencing();
  ok('패링 반격, 백스텝, 돌진, 동시 타격, 이탈, 연장전, 스태미나');
  const f1 = await connect();
  const f2 = await connect();
  const duel = await f1.emitWithAck('room:create', { nickname: '냥', gameId: 'fencing', clientId: newClientId() });
  assert(duel.ok, '펜싱 방 생성 실패');
  const rival = await f2.emitWithAck('room:join', { nickname: '토', code: duel.data.room.code, clientId: newClientId() });
  assert(rival.ok, '펜싱 참가 실패');
  let attacking = false;
  f1.on('game:state', packet => {
    if (packet.gameId !== 'fencing' || !packet.state.tick) return;
    const [me, opponent] = packet.state.players;
    if (packet.state.pause) attacking = false;
    else if (!attacking && opponent.x - me.x < 270) {
      attacking = true;
      f1.emit('game:input', { gameId: 'fencing', input: { move: 1, action: 'lunge' } });
    }
  });
  const startDuel = (round: number) => {
    const started = waitForRoom(f1, r => r.status === 'playing' && r.round === round);
    f1.emit('room:ready', true);
    f2.emit('room:ready', true);
    return started;
  };
  await startDuel(1);
  f1.emit('game:input', { gameId: 'fencing', input: { move: 1 } });
  const ended = await waitForRoom(f1, r => r.status === 'finished', 20000);
  assert(ended.lastResult?.winnerId === duel.data.playerId && ended.lastResult.score?.join() === '5,0', '펜싱 5점 승리 실패');
  const replay = await startDuel(2);
  assert(!replay.lastResult && replay.players[0].wins === 1, '펜싱 재경기 실패');
  f1.disconnect();
  f2.disconnect();
  ok('펜싱 방 생성·참가, 돌진 5점 승리, 재경기');
  console.log('[Skillshot]');
  checkSkillshot();
  checkSkillshotRegression();
  checkSkillshotAugments();
  ok('진영 제한, 회피, 표식, 쿨타임, 증강, 고정 경기장, 승패');
  const s1 = await connect();
  const s2 = await connect();
  const arena = await s1.emitWithAck('room:create', { nickname: '하늘', gameId: 'skillshot', clientId: newClientId() });
  assert(arena.ok, 'Skillshot 방 생성 실패');
  const guest = await s2.emitWithAck('room:join', { nickname: '분홍', code: arena.data.room.code, clientId: newClientId() });
  assert(guest.ok, 'Skillshot 방 참가 실패');
  let seq = 0;
  let hp = 10;
  let startHp = 0;
  let qStarts = 0;
  let rReady = 0;
  s1.on('game:state', packet => {
    if (packet.gameId !== 'skillshot') return;
    const { tick, players } = packet.state;
    const [me, target] = players;
    if (packet.round === 2) {
      startHp = target.hp;
      return;
    }
    hp = target.hp;
    for (const e of packet.state.effects) {
      if (e.owner !== me.slot || e.key !== 'Q') continue;
      if (e.type === 'fire') {
        const q = packet.state.missiles.find(m => m.key === 'Q' && m.owner === me.slot && m.born === e.tick);
        assert(q && q.x === me.x && q.y === me.y, 'Q 발사 위치 누락');
        qStarts++;
      } else if (e.type === 'hit') {
        assert(me.ready.R === rReady - 60, 'Q 적중 후 R 쿨타임 1초 감소 누락');
      }
    }
    rReady = me.ready.R;
    if (!tick || !hp || me.ack < seq || me.chargeUntil) return;
    const action = !seq ? 'W' : seq === 1 ? 'R' : 'Q';
    if (tick < me.ready[action]) return;
    s1.emit('game:input', { gameId: 'skillshot', input: { action, x: target.x, y: target.y, seq: ++seq } });
  });
  const victory = waitForRoom(s1, r => r.status === 'finished', 20000);
  s1.emit('room:ready', true);
  s2.emit('room:ready', true);
  const ko = await victory;
  assert(qStarts === 5, 'Skillshot Q 발사 횟수 불일치');
  assert(ko.lastResult?.winnerId === arena.data.playerId && ko.lastResult.reason === 'knockout' && hp === 0, 'Skillshot KO 판정 실패');
  const restart = waitForRoom(s1, r => r.status === 'playing' && r.round === 2);
  s1.emit('room:ready', true);
  s2.emit('room:ready', true);
  const next = await restart;
  assert(startHp === 10 && next.players[0].wins === 1 && !next.lastResult, 'Skillshot 재경기 초기화 실패');
  s1.disconnect();
  s2.disconnect();
  ok('방 생성·참가, W → R → Q 연계 승리, 재경기');
  console.log('\nSMOKE TEST PASSED');
  process.exit(0);
} catch (err) {
  console.error('\nSMOKE TEST FAILED:', err);
  process.exit(1);
}
