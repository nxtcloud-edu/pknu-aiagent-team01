// 실행 중인 서버와 Chromium을 이용하는 선택적 브라우저 회귀 테스트.
// ARENA_PLAYWRIGHT_MODULE로 별도 설치한 playwright-core 경로를 지정할 수 있다.
const { chromium } = require(process.env.ARENA_PLAYWRIGHT_MODULE || 'playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const base = process.env.ARENA_TEST_URL || 'http://127.0.0.1:3001/';
const wireDelay = Number(process.env.ARENA_TEST_DELAY_MS || 0);

(async () => {
  const browser = await chromium.launch({ headless: true });
  const pages = await Promise.all(
    [0, 1].map(() => browser.newPage({ viewport: { width: 1365, height: 801 }, deviceScaleFactor: 1.25 })),
  );
  const errors = [],
    commands = [],
    events = [],
    states = [null, null],
    started = Date.now();
  const button = (page, name) => page.getByRole('button', { name, exact: true });
  const snapshot = () => states[0];
  const capture = async (name) => {
    const folder = path.resolve('docs/screenshots');
    fs.mkdirSync(folder, { recursive: true });
    await pages[0].screenshot({ path: path.join(folder, name + '.png') });
  };
  const until = async (fn, timeout = 4000) => {
    const end = Date.now() + timeout;
    while (!fn()) {
      assert(Date.now() < end, '상태 대기 시간 초과');
      await sleep(20);
    }
  };
  const worldPoint = async (slot, point) => {
    const rect = await pages[slot].locator('canvas').boundingBox();
    const tick = snapshot().tick,
      closing = Math.max(0, Math.min(1, (tick / 60 - 60) / 60));
    const vertical = rect.height > rect.width,
      axis = slot ? 1 : -1;
    const worldWidth = Math.max(
      0.8 * (290 - 105 * closing) + 0.6 * (135 - 40 * closing),
      72 + 0.6 * (260 - 100 * closing),
    );
    const scale =
      (1 + (1 - worldWidth / 313) * (vertical ? 1.35 : 1)) *
      (vertical ? Math.min(rect.width / 648, rect.height / 710) : Math.min(rect.width / 710, rect.height / 648));
    return [
      rect.x + rect.width / 2 + scale * (vertical ? axis * point.y : point.x),
      rect.y + rect.height / 2 + scale * (vertical ? axis * point.x : point.y),
    ];
  };
  const aimAtRenderedEnemy = async (slot) => {
    const page = pages[slot],
      rect = await page.locator('canvas').boundingBox();
    const target = await page.evaluate((i) => window.framePositions[i], 1 - slot);
    assert(target, '상대 캐릭터가 그려지지 않음');
    await page.mouse.move(rect.x + target.x, rect.y + target.y);
  };
  const fire = async (slot, key, damage) => {
    const oldHp = snapshot().players[1 - slot].hp,
      sent = Date.now();
    await pages[slot].locator('button[aria-label^="' + key + ' "]:enabled').waitFor();
    await aimAtRenderedEnemy(slot);
    await pages[slot].keyboard.press(key.toLowerCase());
    await until(() =>
      key === 'W'
        ? snapshot().players[1 - slot].markedUntil > snapshot().tick
        : snapshot().players[1 - slot].hp === oldHp - damage,
    );
    assert(
      events.some(
        (e) =>
          e.page === 1 - slot &&
          e.time >= sent &&
          e.event.owner === slot &&
          e.event.key === key &&
          (e.event.type === 'fire' || e.event.type === 'charge'),
      ),
      '상대 화면 스킬 누락',
    );
    await sleep(200);
  };
  try {
    for (let slot = 0; slot < 2; slot++) {
      const page = pages[slot];
      page.setDefaultTimeout(6000);
      page.on('pageerror', (error) => errors.push(error.stack));
      if (wireDelay)
        await page.routeWebSocket(/socket.io/, (route) => {
          const backend = route.connectToServer();
          let inputQueue = Promise.resolve(),
            outputQueue = Promise.resolve();
          const forward = (target, message, incoming) => {
            const due = Date.now() + wireDelay + Math.random() * 20;
            const queue = (incoming ? inputQueue : outputQueue).then(async () => {
              await sleep(Math.max(0, due - Date.now()));
              try {
                target.send(message);
              } catch {}
            });
            if (incoming) inputQueue = queue;
            else outputQueue = queue;
          };
          route.onMessage((message) => {
            if (typeof message === 'string' && message.startsWith('42["game:input"')) commands.push([slot, message]);
            forward(backend, message, false);
          });
          backend.onMessage((message) => forward(route, message, true));
        });
      page.on('websocket', (socket) =>
        socket.on('framereceived', ({ payload }) => {
          if (typeof payload !== 'string' || !payload.startsWith('42["game:state"')) return;
          const packet = JSON.parse(payload.slice(2))[1];
          if (packet.gameId !== 'skillshot') return;
          states[slot] = packet.state;
          for (const event of packet.state.effects) events.push({ page: slot, time: Date.now(), event });
        }),
      );
      page.on('websocket', (socket) =>
        socket.on('framesent', ({ payload }) => {
          if (typeof payload === 'string' && payload.startsWith('42["game:input"')) commands.push([slot, payload]);
        }),
      );
      await page.addInitScript(() => {
        window.framePositions = [];
        window.pointerEvents = [];
        window.addEventListener(
          'pointerdown',
          (e) =>
            window.pointerEvents.push({
              x: e.clientX,
              y: e.clientY,
              button: e.button,
              primary: e.isPrimary,
              target: e.target.tagName,
            }),
          true,
        );
        const clear = CanvasRenderingContext2D.prototype.clearRect;
        const arc = CanvasRenderingContext2D.prototype.arc;
        CanvasRenderingContext2D.prototype.clearRect = function (...args) {
          if (this.canvas.isConnected) window.framePositions = [];
          return clear.apply(this, args);
        };
        CanvasRenderingContext2D.prototype.arc = function (x, y, r, ...args) {
          if (r === 27 && this.canvas.isConnected) {
            const m = this.getTransform(),
              dpr = Math.min(devicePixelRatio, 2);
            window.framePositions.push({ x: m.e / dpr, y: m.f / dpr });
          }
          return arc.call(this, x, y, r, ...args);
        };
      });
      await page.route('**/*', (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
      await page.goto(base);
      await page.locator('#nickname').fill(slot ? '회귀분홍' : '회귀파랑');
      await button(page, '시작하기').click();
    }
    const card = pages[0].getByRole('heading', { name: 'Skillshot', exact: true }).locator('../../..');
    await button(card, '방 만들기').click();
    await pages[0].waitForURL(/room=/);
    const code = new URL(pages[0].url()).searchParams.get('room');
    await pages[1].getByLabel('방 코드').fill(code);
    await button(pages[1], '참가').click();
    await Promise.all(pages.map((page) => button(page, '준비 완료!').click()));
    await until(() => snapshot()?.tick > 0, 6000);
    await Promise.all(pages.map((p) => p.locator('button[aria-label^="Q "]:enabled').waitFor()));
    await sleep(900);
    await capture('12-skillshot-trapezoid');
    const bankPos = (slot, r, t) => {
      const s = slot ? 1 : -1;
      return { x: s * (0.8 * r + 0.6 * t), y: s * (-0.6 * r + 0.8 * t) };
    };
    for (const target of [
      { r: 90, t: -260 },
      { r: 290, t: -135 },
      { r: 290, t: 135 },
      { r: 90, t: 260 },
      { r: 190, t: 0 },
      { r: 110, t: 0 },
    ]) {
      for (let slot = 0; slot < 2; slot++) {
        const point = bankPos(slot, target.r, target.t);
        await pages[slot].mouse.click(...(await worldPoint(slot, point)));
        await until(
          () => Math.hypot(snapshot().players[slot].x - point.x, snapshot().players[slot].y - point.y) < 1,
          5000,
        );
      }
    }
    console.log('PASS 양쪽 육지 끝·모서리·강변 이동');
    for (let slot = 0; slot < 2; slot++) {
      await aimAtRenderedEnemy(slot);
      await pages[slot].keyboard.press('e');
      await until(() => snapshot().players[slot].ready.E > snapshot().tick);
      const p = snapshot().players[slot];
      assert(Math.abs(Math.abs(0.8 * p.x - 0.6 * p.y) - 90) < 1e-5, 'E가 강둑을 넘음');
    }
    console.log('PASS 좁아진 강을 향한 E 양쪽 진영 경계 정지');
    for (let slot = 0; slot < 2; slot++) {
      await pages[slot].mouse.click(...(await worldPoint(slot, bankPos(slot, 290, 135))));
    }
    await pages[0].getByText('최종 진영', { exact: true }).waitFor({ timeout: 125000 });
    await sleep(250);
    assert(snapshot().tick >= 7200);
    for (const size of [
      { width: 1365, height: 801 },
      { width: 390, height: 844 },
      { width: 768, height: 500 },
    ]) {
      await Promise.all(pages.map((page) => page.setViewportSize(size)));
      await sleep(250);
      await fire(0, 'Q', 1);
      await fire(1, 'Q', 1);
      console.log('PASS 최종 진영 Q 양쪽 적중', size.width, size.height);
    }
    await Promise.all(pages.map((page) => page.setViewportSize({ width: 1260, height: 801 })));
    await sleep(250);
    for (let slot = 0; slot < 2; slot++) {
      const x = (slot ? 1 : -1) * 112.5; // 강둑 x절편 = 반너비 90 / 법선 x성분 0.8
      await pages[slot].mouse.click(...(await worldPoint(slot, { x, y: 0 })));
      await until(() => Math.hypot(snapshot().players[slot].x - x, snapshot().players[slot].y) < 1);
    }
    await fire(0, 'W', 0);
    await fire(0, 'R', 5);
    await fire(1, 'W', 0);
    await fire(1, 'R', 5);
    for (let slot = 0; slot < 2; slot++) {
      const before = { ...snapshot().players[slot] };
      await aimAtRenderedEnemy(slot);
      await pages[slot].keyboard.press('e');
      await until(() => snapshot().players[slot].ack > before.ack);
      const after = snapshot().players[slot];
      assert(Math.hypot(after.x - before.x, after.y - before.y) < 0.1, '최종 진영 E가 강둑을 넘음');
    }
    await capture('11-skillshot-final-zone');
    assert.deepEqual(errors, []);
    console.log('PASS 실제 120초 축소, 두 진영·가로/세로·DPR 1.25, 보이는 상대에 Q/W/R 적중');
    console.log('BROWSER TEST PASSED', Math.round((Date.now() - started) / 1000) + 's');
  } catch (error) {
    console.error('마지막 서버 상태', JSON.stringify(snapshot()));
    console.error('화면 오류', errors);
    console.error(
      '최근 입력',
      commands.slice(-6),
      await Promise.all(pages.map((p) => p.evaluate(() => window.pointerEvents.slice(-2)))),
    );
    await capture('skillshot-browser-failure').catch(() => {});
    throw error;
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
