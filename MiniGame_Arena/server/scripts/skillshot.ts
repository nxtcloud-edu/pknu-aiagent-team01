import assert from 'node:assert/strict';
import {
  BANK,
  SKILLS,
  SKILLSHOT as C,
  bankPoint,
  bankPolygon,
  insideBank,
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
function until(game: SkillshotState, condition: () => boolean, max = 180) {
  for (let i = 0; !condition() && i < max; i++) stepDuel(game);
  assert.ok(condition(), '스킬 판정 대기 시간 초과');
}
function use(
  game: SkillshotState,
  action: Exclude<SkillshotInput['action'], 'augment'>,
  slot = 0,
  point: ShotPoint = game.players[1 - slot],
) {
  const p = game.players[slot];
  handleCommand(game, p.id, { action, seq: p.ack + 1, x: point.x, y: point.y });
}
export function checkSkillshot() {
  const regen = fresh();
  regen.players[0].hp = 4;
  regen.players[1].hp = 7;
  for (const tick of [899, 900, 1800, 2700, 3600, 7200, 10800]) {
    until(regen, () => regen.tick === tick, tick - regen.tick + C.AUGMENT_LIMIT * C.AUGMENT_PICK_TIME * C.HZ);
    const heals = Math.min(4, Math.floor(tick / (15 * C.HZ)));
    assert.deepEqual(
      regen.players.map((p) => p.hp),
      [4 + heals, Math.min(C.HP, 7 + heals)],
      '첫 60초 동안 15초마다 최대 체력까지 1씩 회복',
    );
  }
  for (const [key, speed] of [
    ['Q', 876],
    ['W', 732],
    ['R', 1272],
  ] as const) {
    const shot = fresh();
    use(shot, key);
    if (key === 'R') run(shot, 48);
    const missile = shot.missiles[0],
      from = { x: missile.x, y: missile.y };
    stepDuel(shot);
    assert.ok(Math.abs(Math.hypot(missile.x - from.x, missile.y - from.y) - speed / C.HZ) < 1e-7, key + ' 투사체 속도');
  }
  const g = fresh(),
    [a, b] = g.players;
  assert.ok(g.players.every((p) => insideBank(p.bank, p)));
  assert.ok(a.x < 0 && a.y > 0 && b.x > 0 && b.y < 0);
  for (const raw of [null, {}, { action: 'hit', x: 0, y: 0, seq: 1 }, { action: 'Q', x: NaN, y: 1, seq: 1 }])
    handleCommand(g, 'a', raw);
  assert.equal(a.ack, 0);
  use(g, 'W');
  use(g, 'W');
  assert.equal(g.missiles.length, 1);
  until(g, () => b.markedUntil > 0);
  assert.equal(b.hp, 10);
  assert.equal(b.markedUntil, g.tick + 240);
  use(g, 'E', 0, bankPoint(0, 200, 175));
  assert.ok(insideBank(a.bank, a));
  use(g, 'R');
  run(g, 47);
  assert.ok(a.chargeUntil);
  assert.equal(g.missiles.length, 0);
  stepDuel(g);
  assert.equal(g.missiles[0].key, 'R');
  use(g, 'Q');
  const ready = { ...a.ready };
  until(g, () => b.hp === 4);
  assert.equal(b.markedUntil, 0);
  for (const key of SKILLS) assert.equal(a.ready[key], Math.max(g.tick, ready[key] - 60), key + ' 쿨타임 감소');
  const hits = g.effects.filter((e) => e.type === 'hit');
  assert.ok(hits.some((e) => e.type === 'hit' && e.key === 'R' && e.damage === 5 && e.combo));
  assert.ok(hits.some((e) => e.type === 'hit' && e.key === 'Q' && e.damage === 1 && !e.combo));

  const expiry = fresh();
  use(expiry, 'W');
  until(expiry, () => expiry.players[1].markedUntil > 0);
  run(expiry, 240);
  assert.equal(expiry.players[1].markedUntil, 0);
  use(expiry, 'Q');
  until(expiry, () => expiry.players[1].hp === 9);

  const dodge = fresh();
  use(dodge, 'Q');
  run(dodge, 20);
  use(dodge, 'E', 1, bankPoint(1, 200, -175));
  run(dodge, 60);
  assert.equal(dodge.players[1].hp, 10);
  const close = fresh();
  for (const i of [0, 1]) use(close, 'move', i, { x: 0, y: 0 });
  run(close, 90);
  use(close, 'Q');
  run(close, 5);
  use(close, 'move', 1, bankPoint(1, BANK, 150));
  run(close, 45);
  assert.equal(close.players[1].hp, 10);
  assert.equal(close.players[0].ready.Q, 180);

  for (const slot of [0, 1]) {
    const fight = fresh(),
      caster = fight.players[slot],
      target = fight.players[1 - slot];
    for (const i of [0, 1]) use(fight, 'move', i, { x: 0, y: 0 });
    run(fight, 90);
    use(fight, 'R', slot);
    until(fight, () => target.hp === 7);
    const r = caster.ready.R;
    for (let hit = 1; hit <= 2; hit++) {
      run(fight, Math.max(0, caster.ready.Q - fight.tick));
      use(fight, 'Q', slot);
      const readyQ = caster.ready.Q;
      const q = fight.missiles.find((m) => m.key === 'Q')!;
      assert.equal(q.x, caster.x);
      assert.equal(q.y, caster.y);
      const oldHp = target.hp;
      until(fight, () => target.hp === oldHp - 1);
      assert.equal(caster.ready.R, r - hit * 60);
      assert.equal(caster.ready.Q, Math.max(fight.tick, readyQ - 60));
      assert.deepEqual(target.ready, { Q: 0, W: 0, E: 0, R: 0 });
    }
    until(fight, () => fight.tick === caster.ready.R - 1, 25 * C.HZ);
    use(fight, 'R', slot);
    assert.equal(caster.chargeUntil, 0);
    stepDuel(fight);
    use(fight, 'R', slot);
    assert.equal(caster.chargeUntil, fight.tick + 48);
  }
  const windup = fresh(),
    initial = { x: windup.players[0].x, y: windup.players[0].y };
  use(windup, 'R');
  use(windup, 'E');
  use(windup, 'move', 0, bankPoint(0, 220, 100));
  run(windup, 47);
  assert.equal(windup.players[0].x, initial.x);
  assert.equal(windup.players[0].y, initial.y);
  assert.equal(windup.players[0].ready.E, 0);
  assert.equal(windup.missiles.length, 0);
  stepDuel(windup);
  assert.equal(windup.missiles[0].key, 'R');
  until(windup, () => windup.players[1].hp === 7);

  const fixed = fresh();
  for (const i of [0, 1]) use(fixed, 'move', i, bankPolygon(i as 0 | 1)[2]);
  run(fixed, 3600);
  assert.deepEqual(fieldSize(), { w: C.HALF_W, h: C.HALF_H });
  for (let i = 0; i < 3700; i++) {
    stepDuel(fixed);
    assert.ok(fixed.players.every((p) => insideBank(p.bank, p)));
    assert.ok(Math.abs(fixed.players[0].x + fixed.players[1].x) < 1e-7);
    assert.ok(Math.abs(fixed.players[0].y + fixed.players[1].y) < 1e-7);
  }
  assert.equal(fieldSize().w, C.HALF_W);
  for (const slot of [0, 1]) {
    const p = fixed.players[slot];
    use(fixed, 'E', slot, fixed.players[1 - slot]);
    assert.ok(sideOf(p.bank) * riverDistance(p) >= BANK - 1e-7);
  }
  const ko = fresh();
  ko.players[0].hp = 1;
  use(ko, 'Q', 1);
  assert.deepEqual(run(ko, 90), { winnerId: 'b', reason: 'knockout' });
  const draw = fresh();
  draw.players.forEach((p) => {
    p.hp = 1;
    use(draw, 'Q', p.slot);
  });
  assert.deepEqual(run(draw, 90), { winnerId: null, reason: 'knockout' });
}
