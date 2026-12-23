import assert from 'node:assert/strict';
import {
  BANK,
  SKILLSHOT as C,
  fieldSize,
  riverDistance,
  sideOf,
  type ShotPoint,
  type SkillshotInput,
  type SkillshotState,
} from '@arena/shared';
import { createDuel, handleCommand, stepDuel } from '../src/games/skillshot/duel';

const fresh = () =>
  createDuel([
    { id: 'a', slot: 0 },
    { id: 'b', slot: 1 },
  ]);
function run(game: SkillshotState, ticks: number) {
  for (let i = 0; i < ticks; i++) {
    const result = stepDuel(game);
    if (result) return result;
  }
  return null;
}
function use(g: SkillshotState, action: SkillshotInput['action'], slot = 0, point: ShotPoint = g.players[1 - slot]) {
  const p = g.players[slot];
  handleCommand(g, p.id, { action, seq: p.ack + 1, x: point.x, y: point.y });
}

export function checkSkillshot() {
  const g = fresh(),
    [a, b] = g.players;
  assert.equal(riverDistance({ x: -225, y: -300 }), 0);
  assert.equal(riverDistance({ x: 225, y: 300 }), 0);
  assert.ok(a.x < 0 && a.y > 0 && b.x > 0 && b.y < 0);
  for (const raw of [null, {}, { action: 'hit', x: 0, y: 0, seq: 1 }, { action: 'Q', x: NaN, y: 1, seq: 1 }])
    handleCommand(g, 'a', raw);
  assert.equal(a.ack, 0);
  use(g, 'W');
  use(g, 'W');
  assert.equal(g.missiles.length, 1);
  run(g, 64);
  assert.equal(b.hp, 10);
  assert.ok(b.markedUntil > g.tick);
  use(g, 'Q');
  use(g, 'E', 0, { x: -322, y: -160 });
  assert.equal(a.y, -111);
  use(g, 'R');
  assert.deepEqual(a.ready, { Q: 154, W: 360, E: 544, R: 1264 });
  run(g, 46);
  assert.equal(b.hp, 10);
  assert.equal(g.missiles.length, 1);
  run(g, 2);
  assert.equal(g.missiles[1].key, 'R');
  run(g, 5);
  assert.equal(b.hp, 7);
  assert.equal(b.markedUntil, 0);
  assert.deepEqual(a.ready, { Q: 116, W: 300, E: 484, R: 1204 });
  run(g, 50);
  assert.equal(b.hp, 4);
  use(g, 'Q');
  run(g, 60);
  assert.equal(b.hp, 3);

  const mark = fresh();
  use(mark, 'W');
  use(mark, 'R');
  run(mark, 100);
  assert.equal(mark.players[1].hp, 5);
  const expiry = fresh();
  use(expiry, 'W');
  while (!expiry.players[1].markedUntil && expiry.tick < 100) stepDuel(expiry);
  assert.equal(expiry.players[1].markedUntil, expiry.tick + 240);
  run(expiry, 240);
  assert.equal(expiry.players[1].markedUntil, 0);
  use(expiry, 'Q');
  run(expiry, 60);
  assert.equal(expiry.players[1].hp, 9);

  const dodge = fresh();
  use(dodge, 'Q');
  run(dodge, 45);
  use(dodge, 'E', 1, { x: 322, y: 100 });
  run(dodge, 20);
  assert.equal(dodge.players[1].hp, 10);

  const near = fresh();
  for (const i of [0, 1]) use(near, 'move', i, { x: 0, y: 0 });
  run(near, 90);
  use(near, 'Q');
  run(near, 11); // 강둑에서 183ms 뒤 이동을 시작해도 피할 수 있다.
  use(near, 'move', 1, { x: 2, y: -237 });
  run(near, 45);
  assert.equal(near.players[1].hp, 10);
  assert.equal(near.players[0].ready.Q, 180); // 빗나갔을 때는 감소 없음

  // 양쪽 강둑에서 실제로 R을 쓴 뒤 Q를 맞힌다. 판정 직전과 직후의 재사용 시각을 비교한다.
  for (const slot of [0, 1]) {
    const close = fresh();
    const caster = close.players[slot], target = close.players[1 - slot];
    for (const i of [0, 1]) use(close, 'move', i, { x: 0, y: 0 });
    run(close, 90);
    use(close, 'R', slot);
    run(close, 75);
    assert.equal(target.hp, 7);
    const readyR = caster.ready.R;
    for (let hit = 1; hit <= 2; hit++) {
      use(close, 'Q', slot);
      const q = close.missiles[0];
      assert.equal(q.key, 'Q');
      assert.equal(q.x, caster.x);
      assert.equal(q.y, caster.y);
      assert.ok(Math.abs(sideOf(caster.slot) * riverDistance(q) - BANK) < 1e-6);
      const readyQ = caster.ready.Q;
      const flight = Math.ceil(((C.RIVER - C.RADIUS - C.SHOTS.Q.radius) * C.HZ) / C.SHOTS.Q.speed);
      run(close, flight - 1);
      assert.equal(caster.ready.R, readyR - (hit - 1) * 60);
      stepDuel(close);
      assert.equal(target.hp, 7 - hit);
      assert.equal(caster.ready.R, readyR - hit * 60);
      assert.equal(caster.ready.Q, readyQ - 60);
      assert.deepEqual(target.ready, { Q: 0, W: 0, E: 0, R: 0 });
      run(close, caster.ready.Q - close.tick);
    }
    run(close, caster.ready.R - close.tick - 1);
    use(close, 'R', slot);
    assert.equal(caster.chargeUntil, 0);
    stepDuel(close);
    use(close, 'R', slot);
    assert.equal(caster.chargeUntil, close.tick + 48);
  }

  const windup = fresh();
  use(windup, 'R');
  use(windup, 'E');
  use(windup, 'move', 0, { x: -500, y: -170 });
  run(windup, 47);
  assert.equal(windup.players[0].x, -322);
  assert.equal(windup.players[0].ready.E, 0);
  assert.equal(windup.missiles.length, 0);
  stepDuel(windup);
  assert.equal(windup.missiles[0].key, 'R');
  run(windup, 51);
  assert.equal(windup.players[1].hp, 7);
  assert.equal(windup.players[0].ready.R, 1200);

  const banks = fresh();
  for (const i of [0, 1]) use(banks, 'move', i, { x: 0, y: 0 });
  run(banks, 90);
  for (const i of [0, 1]) {
    use(banks, 'E', i);
    const p = banks.players[i];
    assert.ok(Math.abs(sideOf(p.slot) * riverDistance(p) - BANK) < 1e-6);
    use(banks, 'move', i, { x: 1000 * sideOf(p.slot), y: -1000 * sideOf(p.slot) });
  }
  run(banks, 3510);
  assert.deepEqual(fieldSize(banks.tick), { w: C.HALF_W, h: C.HALF_H });
  for (let i = 0; i < 3700; i++) {
    stepDuel(banks);
    const { w, h } = fieldSize(banks.tick);
    const [left, right] = banks.players;
    assert.ok(w < C.HALF_W && h < C.HALF_H);
    assert.equal(left.x, -right.x);
    assert.equal(left.y, -right.y);
    assert.ok(Math.abs(right.x) <= w && Math.abs(right.y) <= h && riverDistance(right) >= BANK);
  }

  const ko = fresh();
  ko.players[0].hp = 1;
  use(ko, 'Q', 1);
  assert.deepEqual(run(ko, 60), { winnerId: 'b', reason: 'knockout' });
  const draw = fresh();
  draw.players.forEach((p) => {
    p.hp = 1;
    use(draw, 'Q', p.slot);
  });
  assert.deepEqual(run(draw, 60), { winnerId: null, reason: 'knockout' });
}
