import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import {
  SKILLSHOT as C,
  BANK,
  SKILLS,
  onBank,
  blinkEnd,
  fieldSize,
  riverDistance,
  riverAlong,
  bankSize,
  bankPolygon,
  insideBank,
  bankPoint,
  type PlayerSlot,
  type ShotPoint,
} from '@arena/shared';
import { createDuel, handleCommand, stepDuel } from '../src/games/skillshot/duel';
import { shotViewport, screenToWorld, worldToScreen } from '../../client/src/games/skillshot/viewport';

const fresh = () =>
  createDuel([
    { id: 'a', slot: 0 },
    { id: 'b', slot: 1 },
  ]);
const near = (a: ShotPoint, b: ShotPoint, label: string) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1e-7, label);
const valid = (p: ShotPoint, slot: PlayerSlot, tick: number) => {
  return insideBank(slot, p, tick);
};

export function checkSkillshotRegression() {
  const started = performance.now();
  let land = 0,
    shots = 0,
    blinks = 0,
    cameras = 0;
  const phases = [0, 3599, 3600, 4500, 5400, 6300, 7199, 7200, 36000];
  for (const tick of phases) {
    const { w, h } = fieldSize(tick);
    // 중심점이 육지에 있는 모든 격자는 추가 보정 없이 그대로 도달할 수 있어야 한다.
    for (let x = -w; x <= w; x += 10)
      for (let y = -h; y <= h; y += 10) {
        const point = { x, y };
        const slot = riverDistance(point) < 0 ? 0 : 1;
        const size = bankSize(tick),
          r = Math.abs(riverDistance(point)),
          t = Math.abs(riverAlong(point));
        if (r < BANK || r > size.far || t > size.inner - size.slope * (r - BANK)) continue;
        near(onBank(slot, point, tick), point, `이동 불가 ${tick} / ${slot} / ${x},${y}`);
        for (let direction = 0; direction < 16; direction++) {
          const angle = -Math.PI + (direction * Math.PI) / 8;
          const to = blinkEnd(slot, point, angle, tick);
          assert.ok(valid(to, slot, tick), '순간이동 진영 이탈');
          const length = Math.hypot(to.x - x, to.y - y);
          assert.ok(length <= C.BLINK + 1e-7, '순간이동 거리 초과');
          assert.ok(Math.abs((to.x - x) * Math.sin(angle) - (to.y - y) * Math.cos(angle)) < 1e-7, '순간이동 방향 변경');
          if (length < C.BLINK - 1e-6) {
            const past = { x: to.x + Math.cos(angle) * 0.001, y: to.y + Math.sin(angle) * 0.001 };
            assert.ok(!insideBank(slot, past, tick), '육지 내부에서 순간이동이 막힘');
          }
          blinks++;
        }
        land++;
      }
    const polygon = bankPolygon(0, tick);
    for (const slot of [0, 1] as const)
      for (const t of [-bankSize(tick).inner, 0, bankSize(tick).inner]) {
        const start = bankPoint(slot, BANK, t),
          target = bankPoint(slot ? 0 : 1, BANK, t);
        const end = blinkEnd(slot, start, Math.atan2(target.y - start.y, target.x - start.x), tick);
        near(start, end, '강을 향한 E가 자기 강둑에서 멈추지 않음');
        for (const offset of [-1e-9, 1e-9, Math.PI - 1e-9, Math.PI + 1e-9]) {
          const angle = Math.atan2(0.8, 0.6) + offset;
          assert(insideBank(slot, blinkEnd(slot, start, angle, tick), tick), '강과 거의 평행한 E가 경계를 넘음');
        }
      }
    const edge = [
      ...polygon,
      ...polygon.map((p, i) => ({ x: (p.x + polygon[(i + 1) % 4].x) / 2, y: (p.y + polygon[(i + 1) % 4].y) / 2 })),
      { x: 0, y: 0 },
    ];
    for (const slot of [0, 1] as const)
      for (const from of edge)
        for (const to of edge) {
          for (const key of ['Q', 'W', 'R'] as const) {
            const game = fresh();
            game.tick = tick;
            const origin = slot ? { x: -from.x, y: -from.y } : from;
            const destination = slot ? to : { x: -to.x, y: -to.y };
            for (const p of game.players) {
              Object.assign(p, onBank(p.slot, p.slot === slot ? origin : destination, tick));
              p.goal = { x: p.x, y: p.y };
            }
            const caster = game.players[slot],
              target = game.players[1 - slot];
            handleCommand(game, caster.id, { action: key, x: target.x, y: target.y, seq: 1 });
            for (let frame = 0; frame < 180 && target.hp === 10 && !target.markedUntil; frame++) stepDuel(game);
            assert.ok(
              key === 'W' ? target.markedUntil > game.tick : target.hp === 10 - C.SHOTS[key].damage,
              `직접 조준 불발 ${JSON.stringify({ tick, slot, key, from, to, caster, target })}`,
            );
            shots++;
          }
        }
    for (const [w, h] of [
      [1260, 583.9375],
      [1365, 554.328125],
      [390, 640.90625],
      [768, 350.5],
      [360, 601.109375],
    ]) {
      for (const slot of [0, 1] as const)
        for (const point of edge)
          for (const offset of [
            { x: 0, y: 0 },
            { x: 8, y: -6 },
          ]) {
            const view = shotViewport(w, h, slot, tick, offset);
            near(screenToWorld(view, worldToScreen(view, point)), point, '조준 좌표 변환 불일치');
            cameras++;
          }
    }
  }
  const game = fresh(),
    p = game.players[0];
  handleCommand(game, p.id, { action: 'move', x: -500, y: 250, seq: 9 });
  const goal = { ...p.goal };
  for (const seq of [9, 8, 1, 0, -1, 1.5, NaN, Infinity]) {
    handleCommand(game, p.id, { action: 'move', x: 100, y: 250, seq });
    near(p.goal, goal, '이전 입력이 최신 목적지를 덮어씀');
    assert.equal(p.ack, 9);
  }
  const startedShot = fresh();
  handleCommand(startedShot, 'a', { action: 'Q', x: 322, y: -64, seq: 1 });
  handleCommand(startedShot, 'a', { action: 'Q', x: 322, y: -64, seq: 1 });
  assert.equal(startedShot.missiles.length, 1);
  assert.ok(SKILLS.every((k) => Number.isFinite(startedShot.players[0].ready[k])));
  console.log(
    `  ✔ 육지 ${land}지점, E ${blinks}회, 기술 ${shots}회, 화면 변환 ${cameras}회, 중복·역순 입력 (${Math.round(performance.now() - started)}ms)`,
  );
}
