const { chromium } = require(process.env.ARENA_PLAYWRIGHT_MODULE || 'playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const base = process.env.ARENA_TEST_URL || 'http://127.0.0.1:3001/';
const delay = Number(process.env.ARENA_TEST_DELAY_MS || 0);
(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.ARENA_BROWSER_CHANNEL });
  const pages = await Promise.all([0, 1].map(() => browser.newPage({ viewport: { width: 1280, height: 850 } })));
  const states = [null, null],
    errors = [],
    received = [[], []],
    timers = new Set();
  const button = (p, name) => p.getByRole('button', { name, exact: true });
  const until = async (fn, timeout = 5000) => {
    const end = Date.now() + timeout;
    while (!fn()) {
      assert(Date.now() < end, '증강 상태 대기 시간 초과');
      await pause(25);
    }
  };
  const capture = async (p, name) => {
    const folder = path.resolve('docs/screenshots');
    fs.mkdirSync(folder, { recursive: true });
    await p.screenshot({ path: path.join(folder, name + '.png'), fullPage: true });
  };
  try {
    for (const [slot, p] of pages.entries()) {
      p.setDefaultTimeout(6000);
      p.on('pageerror', (e) => errors.push(e.stack));
      await p.route('**/*', (r) => (r.request().url().startsWith(base) ? r.continue() : r.abort()));
      await p.routeWebSocket(/socket.io/, (route) => {
        const backend = route.connectToServer();
        let input = Promise.resolve(),
          output = Promise.resolve();
        const forward = (to, message, incoming) => {
          const due = Date.now() + delay;
          const task = (incoming ? output : input).then(async () => {
            await pause(Math.max(0, due - Date.now()));
            try {
              to.send(message);
            } catch {}
          });
          if (incoming) output = task;
          else input = task;
        };
        route.onMessage((message) => forward(backend, message, false));
        backend.onMessage((message) => {
          if (typeof message === 'string' && message.startsWith('42["game:state"')) {
            const packet = JSON.parse(message.slice(2))[1];
            if (packet.gameId === 'skillshot') {
              states[slot] = packet.state;
              const me = packet.state.players[slot];
              if (me.augmentOffer && !received[slot].some((o) => o.round === me.augmentOffer.round))
                received[slot].push(structuredClone(me.augmentOffer));
            }
          }
          forward(route, message, true);
        });
      });
      await p.goto(base);
      await p.locator('#nickname').fill(slot ? '자동선택' : '직접선택');
      await button(p, '시작하기').click();
    }
    const [a, b] = pages;
    await a
      .getByRole('heading', { name: 'Skillshot', exact: true })
      .locator('../../..')
      .getByRole('button', { name: '방 만들기', exact: true })
      .click();
    await a.waitForURL(/room=/);
    await b.getByLabel('방 코드').fill(new URL(a.url()).searchParams.get('room'));
    await button(b, '참가').click();
    await Promise.all(pages.map((p) => button(p, '준비 완료!').click()));
    await a.getByText('GO!', { exact: true }).waitFor();
    await a.getByRole('complementary', { name: '증강 선택' }).waitFor({ state: 'hidden' });
    const initialMap = await a.locator('.ss-canvas').boundingBox();
    const checkLayout = async (p) => {
      const map = await p.locator('.ss-canvas').boundingBox();
      const picker = await p.locator('.ss-augment-picker').boundingBox();
      const skills = await p.locator('.ss-skills').boundingBox();
      assert(map.height > 0 && map.y + map.height <= picker.y + 1, '증강 선택창이 맵을 가림');
      assert(picker.y + picker.height <= p.viewportSize().height, '증강 선택창이 화면 밖에 있음');
      assert(picker.y + picker.height <= skills.y || picker.x + picker.width <= skills.x, '스킬 버튼을 가림');
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    };
    for (let round = 1; round <= 5; round++) {
      await until(() => states[0]?.players[0].augmentOffer?.round === round, 26000);
      await a.getByRole('complementary', { name: '증강 선택' }).waitFor();
      const me = states[0].players[0],
        offer = structuredClone(me.augmentOffer),
        owned = [...me.augments];
      assert.equal(states[0].tick, round * 900);
      assert(states[0].pickTicks > 0 && states[0].pickTicks <= 180);
      assert.equal(offer.options.length, 3);
      assert(offer.options.every((id) => !owned.includes(id)));
      if (round === 1) {
        assert.deepEqual(await a.locator('.ss-canvas').boundingBox(), initialMap, '선택 중 맵 위치 변경');
        await checkLayout(a);
        await capture(a, '18-augment-choice-desktop');
        await b.setViewportSize({ width: 390, height: 844 });
        await pause(150);
        await capture(b, '19-augment-choice-mobile');
        await checkLayout(b);
        await b.setViewportSize({ width: 844, height: 390 });
        await checkLayout(b);
        await b.setViewportSize({ width: 390, height: 844 });
        await a.reload();
        await a.getByRole('complementary', { name: '증강 선택' }).waitFor();
        await until(() => states[0]?.players[0].augmentOffer?.round === round);
        assert.deepEqual(states[0].players[0].augmentOffer.options, offer.options);
      }
      if (round === 4) {
        await until(() => states[0].players[0].augments.length === round, 9000);
      } else {
        const index = (round - 1) % 3;
        if (round === 2) {
          await a
            .locator('.ss-augment-option')
            .nth(index)
            .evaluate((el) => {
              el.click();
              el.click();
            });
        } else {
          if (round === 5) await pause(1300);
          await a.keyboard.press(String(index + 1));
        }
        await until(() => states[0].players[0].augments.length === round);
        assert.equal(states[0].players[0].augments.at(-1), offer.options[index]);
      }
      if (round === 2) {
        await b.keyboard.press('1');
        await until(() => states[1].players[1].augments.length === round);
        await pause(500);
        assert(states.every(s => s.tick === 1800 && s.pickTicks > 0));
        assert.match(await a.locator('.ss-clock').innerText(), /재개/);
      }
      await until(() => !states[0].pickTicks);
      await until(() => states[1]?.players[1].augments.length === round, 9000);
      await a.getByRole('complementary', { name: '증강 선택' }).waitFor({ state: 'hidden' });
      assert.equal(new Set(states[0].players[0].augments).size, round);
      assert.equal(new Set(states[1].players[1].augments).size, round);
      console.log('PASS round', round, 'manual/timeout selection, no owned options, synced after reload');
    }
    await until(() => states[0].tick >= 4560, 18000);
    assert.equal(received[0].length, 5);
    assert.equal(received[1].length, 5);
    for (const [slot, p] of pages.entries()) {
      assert.equal(states[slot].players[slot].augments.length, 5);
      assert.equal(await p.locator('.ss-owned-filled').count(), 5);
      assert.equal(await p.getByRole('complementary', { name: '증강 선택' }).count(), 0);
      assert.equal(await p.getByText('증강 5 / 5', { exact: true }).count(), 1);
    }
    assert(states[0].players.every((p) => p.hp === 10));
    assert.deepEqual(errors, []);
    console.log('AUGMENT BROWSER TEST PASSED, 90s including pauses, 5 choices per player, deadline + reconnect');
  } finally {
    for (const timer of timers) clearTimeout(timer);
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
