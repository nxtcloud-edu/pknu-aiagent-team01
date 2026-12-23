import assert from 'node:assert/strict';
import {
  AUGMENT_IDS,
  SKILLSHOT as C,
  bankPoint,
  bankPolygon,
  bankSize,
  fieldSize,
  insideBank,
  riverAlong,
  riverDistance,
  fighterBlink,
  type AugmentId,
  type SkillshotState,
  type ShotKey,
  type ShotPoint,
} from '@arena/shared';
import { createDuel, handleCommand, stepDuel } from '../src/games/skillshot/duel';
import { grantAugment } from '../src/games/skillshot/augments';

const fresh = () =>
  createDuel([
    { id: 'a', slot: 0 },
    { id: 'b', slot: 1 },
  ]);
const run = (g: SkillshotState, ticks: number) => {
  for (let i = 0; i < ticks; i++) {
    const r = stepDuel(g, () => 0.37);
    if (r) return r;
  }
  return null;
};
const cast = (g: SkillshotState, action: ShotKey | 'move', slot = 0, point: ShotPoint = g.players[1 - slot]) => {
  const p = g.players[slot];
  handleCommand(g, p.id, { action, seq: p.ack + 1, x: point.x, y: point.y });
};
function checkNewAugments() {
  const withSkills = (...ids: AugmentId[]) => {
    const g = fresh();
    for (const id of ids) grantAugment(g.players[0], id, 0);
    return g;
  };
  const echo = withSkills('echo', 'triple');
  cast(echo, 'Q');
  const angle = echo.players[0].angle;
  cast(echo, 'W', 0, bankPoint(0, 250, 90));
  cast(echo, 'move', 0, bankPoint(0, 200, 100));
  run(echo, 23);
  assert(!echo.missiles.some(m => m.echo));
  run(echo, 1);
  const extra = echo.missiles.filter(m => m.echo);
  assert.equal(extra.length, 1);
  assert.equal(extra[0].angle, angle);
  assert.equal(extra[0].x, echo.players[0].x);
  run(echo, 60);
  assert.equal(echo.effects.filter(e => e.type === 'fire' && e.key === 'Q').length, 2);

  for (const key of ['Q','W','R'] as const) {
    const bank = withSkills('ricochet');
    cast(bank, key, 0, bankPoint(0, 300, 50));
    if (key === 'R') run(bank, 48);
    const first = bank.missiles[0].angle;
    while (!bank.effects.some(e => e.type === 'bounce') && bank.tick < 80) stepDuel(bank);
    const next = bank.missiles[0].angle;
    const vec = (a: number) => ({ x: Math.cos(a), y: Math.sin(a) });
    assert(Math.abs(riverDistance(vec(next)) + riverDistance(vec(first))) < 1e-8);
    assert(Math.abs(riverAlong(vec(next)) - riverAlong(vec(first))) < 1e-8);
    run(bank, 100);
    assert.equal(bank.effects.filter(e => e.type === 'bounce').length, 1);
    assert.equal(bank.missiles.length, 0);
  }

  const recall = withSkills('return');
  cast(recall, 'Q', 0, bankPoint(1, 290, 80));
  run(recall, 35);
  assert(recall.missiles[0].returning);
  assert.equal(recall.players[1].hp, 10);
  const intercept = bankPoint(1, 180, 62);
  Object.assign(recall.players[1], intercept, { goal: intercept });
  run(recall, 15);
  assert.equal(recall.players[1].hp, 9);
  assert.equal(recall.missiles.length, 0);
  const combined = withSkills('return', 'ricochet', 'unstable');
  const offPath = bankPoint(1, 240, 130);
  Object.assign(combined.players[1], offPath, { goal: offPath });
  cast(combined, 'Q', 0, bankPoint(0, 200, 260));
  run(combined, 150);
  assert.deepEqual(combined.effects.map(e => e.type), ['fire', 'bounce', 'blast', 'recall']);
  assert.equal(combined.missiles.length, 0);

  const direct = withSkills('unstable', 'return');
  cast(direct, 'Q');
  run(direct, 60);
  assert.equal(direct.players[1].hp, 8);
  assert.equal(direct.effects.filter(e => e.type === 'blast').length, 1);
  assert(!direct.effects.some(e => e.type === 'recall'));
  for (const offset of [50, 90]) {
    const splash = withSkills('unstable');
    const near = bankPoint(1, 290, offset);
    Object.assign(splash.players[1], near, { goal: near });
    cast(splash, 'Q', 0, bankPoint(1, 290, 0));
    run(splash, 40);
    assert.equal(splash.players[1].hp, offset === 50 ? 9 : 10);
    assert.equal(splash.players[0].ready.Q, 90);
  }

  for (const ticks of [1, 120, 121]) {
    const rewind = withSkills('rewind', 'riverstep');
    const p = rewind.players[0];
    const origin = { x: p.x, y: p.y };
    cast(rewind, 'E');
    assert.equal(p.bank, 1);
    const deadline = p.ready.E;
    run(rewind, ticks);
    cast(rewind, 'E');
    assert.equal(p.bank, ticks <= 120 ? 0 : 1);
    if (ticks <= 120) assert.deepEqual({ x: p.x, y: p.y }, origin);
    assert(!p.rewind);
    cast(rewind, 'E');
    assert.equal(p.ready.E, deadline);
    assert.equal(rewind.effects.filter(e => e.type === 'blink').length, ticks <= 120 ? 2 : 1);
  }
}
const choose = (g: SkillshotState, slot: number, id: AugmentId, round = g.players[slot].augmentOffer?.round) => {
  const p = g.players[slot];
  handleCommand(g, p.id, { action: 'augment', seq: p.ack + 1, choice: id, offer: round });
};

export function checkSkillshotAugments() {
  checkNewAugments();
  const g = fresh();
  run(g, 899);
  assert(g.players.every((p) => !p.augmentOffer && !p.augments.length));
  const expected = new Set(AUGMENT_IDS);
  let lastOptions: AugmentId[] = [];
  for (let round = 1; round <= 5; round++) {
    run(g, round * 900 - g.tick);
    const [a, b] = g.players,
      offer = a.augmentOffer!;
    assert.equal(offer.round, round);
    assert.equal(g.tick, round * 900);
    assert.equal(g.pickTicks, 180);
    assert.equal(offer.options.length, 3);
    assert.equal(new Set(offer.options).size, 3);
    assert(offer.options.every((id) => !a.augments.includes(id)));
    if (round === 5) {
      assert(offer.options.every(id => expected.has(id)));
      lastOptions = [...offer.options];
    }
    const invalid = AUGMENT_IDS.find((id) => !offer.options.includes(id))!;
    choose(g, 0, invalid);
    assert.equal(a.augments.length, round - 1);
    choose(g, 0, offer.options[0], round + 1);
    assert.equal(a.augments.length, round - 1);
    const id = offer.options[0];
    choose(g, 0, id);
    assert.equal(a.augments.length, round);
    assert(!a.augmentOffer);
    expected.delete(id);
    choose(g, 0, id, round);
    assert.equal(a.augments.length, round);
    const auto = [...b.augmentOffer!.options];
    run(g, 179);
    assert.equal(b.augments.length, round - 1);
    stepDuel(g, () => 0.37);
    assert.equal(b.augments.length, round);
    assert(auto.includes(b.augments.at(-1)!));
    assert(!b.augmentOffer);
  }
  assert.equal(expected.size, AUGMENT_IDS.length - C.AUGMENT_LIMIT);
  assert(lastOptions.filter((id) => !g.players[0].augments.includes(id)).length === 2);
  run(g, 6000);
  assert(g.players.every((p) => p.augments.length === 5 && !p.augmentOffer && new Set(p.augments).size === 5));
  const original = bankPolygon(0).map((p) => ({ ...p }));
  run(g, 18000);
  assert.deepEqual(bankPolygon(0), original);
  assert.deepEqual(fieldSize(), { w: 313, h: 282 });
  assert.equal(bankSize().depth, 200);

  const frozen = fresh();
  frozen.tick = 899;
  cast(frozen, 'Q');
  cast(frozen, 'move', 1, bankPoint(1, 200, 120));
  run(frozen, 1);
  for (const p of frozen.players) choose(frozen, p.slot, p.augmentOffer!.options[0]);
  const combat = () => ({
    tick: frozen.tick,
    missiles: frozen.missiles,
    players: frozen.players.map(({ ack, ...p }) => p),
  });
  const before = structuredClone(combat());
  cast(frozen, 'W');
  cast(frozen, 'move', 1, bankPoint(1, 100, 50));
  run(frozen, 179);
  assert.equal(frozen.pickTicks, 1);
  run(frozen, 1);
  assert.equal(frozen.pickTicks, 0);
  assert.deepEqual(combat(), before);
  run(frozen, 1);
  assert.equal(frozen.tick, 901);
  assert.notEqual(frozen.missiles[0].x, before.missiles[0].x);
  assert.notEqual(frozen.players[1].x, before.players[1].x);

  const deadline = fresh();
  run(deadline, 900);
  const late = deadline.players[0].augmentOffer!;
  run(deadline, 179);
  choose(deadline, 0, late.options[2]);
  assert.equal(deadline.players[0].augments[0], late.options[2]);
  stepDuel(deadline, () => 0);
  assert.equal(deadline.players[0].augments.length, 1);
  const stale = fresh();
  run(stale, 1080);
  const granted = stale.players[0].augments[0];
  choose(stale, 0, AUGMENT_IDS.find((id) => id !== granted)!, 1);
  assert.equal(stale.players[0].augments.length, 1);

  let combos = 0,
    blinkChecks = 0;
  for (let mask = 0; mask < 2 ** AUGMENT_IDS.length; mask++) {
    const ids = AUGMENT_IDS.filter((_, i) => mask & (1 << i));
    if (ids.length > 5) continue;
    combos++;
    for (const slot of [0, 1] as const) {
      for (const key of ['Q', 'W', 'R'] as const) {
        const duel = fresh(),
          p = duel.players[slot],
          target = duel.players[1 - slot];
        ids.forEach((id) => grantAugment(p, id, 0));
        cast(duel, key, slot);
        assert.equal(p.ready[key], (C.CD[key] * 60) / (ids.includes('cooldown') ? 2 : 1));
        if (key === 'R') run(duel, 48);
        const shots = duel.missiles;
        assert.equal(shots.length, key === 'Q' && ids.includes('triple') ? 3 : 1);
        const expectedScale = key === 'R' ? 1.5 : 1.8;
        assert(shots.every((m) => m.scale === (ids.includes('large') ? expectedScale : 1)));
        run(duel, 120);
        const qDamage = (ids.includes('echo') ? 2 : 1) * (ids.includes('unstable') ? 2 : 1);
        if (key === 'Q' && ids.includes('triple') && (ids.includes('return') || ids.includes('ricochet'))) {
          // 빗나간 양옆 탄환도 경로가 바뀌면 추가로 맞을 수 있다.
          assert(target.hp <= 10 - qDamage);
        } else assert.equal(target.hp, key === 'W' ? 10 : key === 'Q' ? 10 - qDamage : 7);
        if (key === 'W') {
          assert(target.markedUntil > 0);
          assert.equal(target.stunnedUntil > 0, ids.includes('stun'));
        }
      }
      const duel = fresh(),
        p = duel.players[slot];
      ids.forEach((id) => grantAugment(p, id, 0));
      const origin = { x: p.x, y: p.y },
        goal = bankPoint(slot, 200, 120);
      cast(duel, 'move', slot, goal as typeof p);
      stepDuel(duel, () => 0);
      assert(
        Math.abs(Math.hypot(p.x - origin.x, p.y - origin.y) - (C.MOVE_SPEED * (ids.includes('haste') ? 2 : 1)) / 60) <
          1e-7,
      );
      for (const point of [...bankPolygon(slot), bankPoint(slot, 200, 0), bankPoint(slot, 91, 0)]) {
        Object.assign(p, point);
        for (let direction = 0; direction < 64; direction++) {
          const end = fighterBlink(p, (direction * Math.PI) / 32);
          assert(insideBank(end.bank, end), 'E 육지 이탈');
          if (!ids.includes('riverstep')) assert.equal(end.bank, slot);
          blinkChecks++;
        }
      }
      Object.assign(p, bankPoint(slot, 91, 0));
      p.goal = { x: p.x, y: p.y };
      const owner = p.slot;
      cast(duel, 'E', slot, duel.players[1 - slot]);
      assert.equal(p.bank, ids.includes('riverstep') ? 1 - slot : slot);
      assert.equal(p.slot, owner, '강을 건널 때 소유자 변경');
      assert(insideBank(p.bank, p));
      cast(duel, 'move', slot, bankPoint(slot, 200, 0) as typeof p);
      run(duel, 60);
      assert(insideBank(p.bank, p), '도하 후 이동이 이전 진영으로 돌아감');
    }
  }

  const half = fresh(),
    p = half.players[0];
  half.tick = 100;
  p.ready = { Q: 190, W: 460, E: 580, R: 1300 };
  grantAugment(p, 'cooldown', 100);
  assert.deepEqual(p.ready, { Q: 145, W: 280, E: 340, R: 700 });
  assert(!grantAugment(p, 'cooldown', 100));

  const stun = fresh(),
    enemy = stun.players[1];
  grantAugment(stun.players[0], 'stun', 0);
  cast(stun, 'R', 1);
  cast(stun, 'W');
  while (!enemy.stunnedUntil && stun.tick < 90) stepDuel(stun, () => 0);
  assert.equal(enemy.stunnedUntil - stun.tick, 2 * C.HZ);
  assert.equal(enemy.chargeUntil, 0);
  const pos = { x: enemy.x, y: enemy.y };
  cast(stun, 'move', 1, bankPoint(1, 200, 120) as typeof enemy);
  cast(stun, 'Q', 1);
  cast(stun, 'E', 1);
  assert.equal(enemy.ready.Q, 0);
  assert.equal(enemy.ready.E, 0);
  run(stun, 2 * C.HZ - 1);
  assert.equal(enemy.x, pos.x);
  assert.equal(enemy.y, pos.y);
  stepDuel(stun, () => 0);
  assert(Math.hypot(enemy.x - pos.x, enemy.y - pos.y) > 0);
  assert(!stun.missiles.some((m) => m.key === 'R'), '기절로 중단한 궁극기가 발사됨');

  const ink = fresh();
  grantAugment(ink.players[0], 'ink', 0);
  run(ink, 599);
  assert.equal(ink.players[1].inkUntil, 0);
  stepDuel(ink, () => 0);
  assert.equal(ink.players[1].inkUntil, 780);
  assert.equal(ink.players[0].inkUntil, 0);
  run(ink, 179);
  assert(ink.players[1].inkUntil > ink.tick);
  stepDuel(ink, () => 0);
  assert.equal(ink.players[1].inkUntil, ink.tick);
  run(ink, 420 + 180);
  assert.equal(ink.players[1].inkUntil, 1380);
  assert(ink.players.every((p) => p.hp === 10));

  const overlap = fresh();
  const a = overlap.players[0],
    b = overlap.players[1];
  a.bank = 1;
  Object.assign(a, { x: b.x, y: b.y, goal: { x: b.x, y: b.y } });
  grantAugment(a, 'triple', 0);
  cast(overlap, 'Q');
  run(overlap, 1);
  assert.equal(b.hp, 7, '같은 위치에서 삼중 Q 발사 실패');

  const reset = fresh();
  assert(reset.players.every((p) => !p.augments.length && !p.augmentOffer && !p.stunnedUntil && !p.inkUntil));
  console.log(
    `  ✔ 5회 선택·3초 전투 정지·자동 선택·중복/만료 거부, ${combos}개 증강 조합·양쪽 E ${blinkChecks}회, 기절·먹물·고정 맵`,
  );
}
