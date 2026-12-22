import assert from 'node:assert/strict';
import { FENCING as C } from '@arena/shared';
import { Duel } from '../src/games/fencing/duel';

function run(d: Duel, ticks: number) {
  for (let i = 0; i < ticks; i++) {
    const end = d.step();
    if (end) return end;
  }
  return null;
}

function closeDuel() {
  const d = new Duel();
  d.state.players[0].x = -70;
  d.state.players[1].x = 70;
  return d;
}

export function checkFencing() {
  const attack = { move: 0, action: 'thrust' };
  const d = closeDuel();
  d.input(0, attack);
  d.input(1, { move: 0, action: 'parry' });
  run(d, C.moves.thrust.active);
  assert.equal(d.state.players[0].pose, 'stun');
  assert.equal(d.state.players[1].pose, 'block');
  run(d, 6);
  d.input(1, attack);
  run(d, C.moves.thrust.active);
  assert.equal(d.state.scorer, 1);
  run(d, C.pause);
  assert.equal(d.state.players[1].stamina, 100);
  assert.equal(d.state.players[1].x, C.spawn);

  const evade = closeDuel();
  evade.input(0, attack);
  evade.input(1, { move: 0, action: 'backstep' });
  run(evade, 25);
  assert.equal(evade.state.event, null);
  evade.input(0, { move: 0, action: 'lunge' });
  run(evade, C.moves.lunge.active);
  assert.equal(evade.state.scorer, 0);

  const both = closeDuel();
  for (const score of [0, 4]) {
    for (const i of [0, 1] as const) {
      both.state.players[i].x = i ? 70 : -70;
      both.state.players[i].score = score;
      both.input(i, attack);
    }
    run(both, C.moves.thrust.active);
    assert.equal(both.state.event, score ? 'void' : 'double');
    assert.deepEqual(both.state.players.map(p => p.score), score ? [4, 4] : [1, 1]);
    run(both, C.pause);
  }

  const passive = new Duel();
  passive.input(0, { move: -1 });
  run(passive, C.hz);
  assert.equal(passive.state.event, 'out');
  assert.equal(passive.state.scorer, 1);
  passive.disconnect(0);
  assert.equal(run(passive, C.hz * C.seconds + C.pause), 'timeout');

  const extra = new Duel();
  run(extra, C.hz * C.seconds);
  assert.equal(extra.state.overtime, true);
  extra.input(1, { move: 1 });
  assert.equal(run(extra, C.hz + C.pause), 'goldenpoint');
  assert.equal(extra.state.scorer, 0);

  const tired = new Duel();
  const p = tired.state.players[0];
  p.stamina = 10;
  tired.input(0, attack);
  tired.step();
  assert.ok(p.tired > 0 && p.pose === 'idle');
  tired.input(0, { move: Infinity, action: 'lunge' });
  tired.input(0, { move: 0, action: '__proto__' });
  run(tired, C.hz);
  assert.ok(p.stamina > 34 && p.x === -C.spawn);
}
