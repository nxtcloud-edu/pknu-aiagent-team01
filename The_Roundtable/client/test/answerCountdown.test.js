import assert from 'node:assert/strict';
import test from 'node:test';
import { startCountdown } from '../src/lib/answerCountdown.js';

test('답변 대기는 10초에 만료되고 타이머가 늦게 실행돼도 연장되지 않는다', (t) => {
  let now = 500, next;
  t.mock.method(performance, 'now', () => now);
  t.mock.method(globalThis, 'setTimeout', (fn, delay) => { next = { fn, delay }; });
  const ticks = [];
  startCountdown(seconds => ticks.push(seconds));
  assert.equal(next.delay, 1000);
  now += 7200;
  next.fn();
  assert.equal(next.delay, 800);
  now += 2799;
  next.fn();
  assert.equal(next.delay, 1);
  now++;
  const finalTick = next.fn;
  next = null;
  finalTick();
  assert.deepEqual(ticks, [10, 3, 1, 0]);
  assert.equal(next, null);
});

test('답변 시작 시 카운트다운을 취소하고 다음 대기 시간은 10초부터 시작한다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const ticks = [];
  const cancel = startCountdown(seconds => ticks.push(seconds));
  cancel();
  t.mock.timers.tick(11000);
  const stop = startCountdown(seconds => ticks.push(seconds));
  stop();
  assert.deepEqual(ticks, [10, 10]);
});
