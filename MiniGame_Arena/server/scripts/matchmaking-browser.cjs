const { chromium } = require(process.env.ARENA_PLAYWRIGHT_MODULE || 'playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const base = process.env.ARENA_TEST_URL || 'http://127.0.0.1:3001/';
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
(async () => {
  const browser = await chromium.launch({ headless: true }),
    pages = [],
    routes = [],
    errors = [];
  const button = (page, name) => page.getByRole('button', { name, exact: true });
  const card = (page) => page.getByRole('heading', { name: 'Skillshot', exact: true }).locator('../../..');
  const code = (page) => new URL(page.url()).searchParams.get('room');
  const screenshot = async (page, name) => {
    const folder = path.resolve('docs/screenshots');
    fs.mkdirSync(folder, { recursive: true });
    await page.screenshot({ path: path.join(folder, name + '.png'), fullPage: true });
  };
  async function open(name, track = false) {
    const page = await browser.newPage({ viewport: { width: 1024, height: 1000 } });
    pages.push(page);
    page.setDefaultTimeout(6500);
    page.on('pageerror', (e) => errors.push(e.stack));
    page.on('dialog', (d) => d.accept());
    await page.route('**/*', (r) => (r.request().url().startsWith(base) ? r.continue() : r.abort()));
    if (track)
      await page.routeWebSocket(/socket.io/, (route) => {
        route.connectToServer();
        routes.push(route);
      });
    await page.goto(base);
    await page.locator('#nickname').fill(name);
    await button(page, '시작하기').click();
    return page;
  }
  try {
    const a = await open('바로입장A', true),
      b = await open('바로입장B');
    for (const width of [320, 390, 768, 1024, 1440]) {
      await a.setViewportSize({ width, height: 1000 });
      await a.mouse.move(0, 0);
      await pause(150);
      assert.equal(await a.locator('kbd').count(), 0);
      assert.equal(await a.getByText('실시간', { exact: true }).count(), 0);
      assert.equal(await a.getByText('1 vs 1', { exact: true }).count(), 0);
      assert.equal(await button(a, '방 만들기').count(), 4);
      assert.equal(await button(a, '바로 입장').count(), 4);
      const layout = await button(a, '바로 입장').evaluateAll((buttons) =>
        buttons.map((button) => {
          const footer = button.parentElement,
            card = footer.parentElement,
            head = card.querySelector('h3').parentElement.parentElement;
          const f = footer.getBoundingClientRect(),
            h = head.getBoundingClientRect(),
            pair = footer.querySelectorAll('button');
          return {
            gap: f.top + 24 - h.bottom,
            y: Math.abs(pair[0].getBoundingClientRect().top - pair[1].getBoundingClientRect().top),
          };
        }),
      );
      assert(layout.every((row) => row.gap >= 23 && row.y < 1));
      assert(await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '가로 넘침');
      assert(
        await button(a, '바로 입장').evaluateAll((buttons) =>
          buttons.every((b) => b.scrollWidth <= b.clientWidth && b.scrollHeight <= b.clientHeight),
        ),
        '버튼 글자 넘침',
      );
      if (width === 320 || width === 390 || width === 1024) await screenshot(a, '15-quick-lobby-' + width);
    }
    await a.setViewportSize({ width: 1024, height: 1000 });
    await card(a).getByRole('button', { name: '방 만들기', exact: true }).click();
    await a.waitForURL(/room=/);
    const invite = code(a);
    assert.equal(await a.getByRole('heading', { name: '조작법', exact: true }).count(), 1);
    assert((await a.locator('kbd').count()) > 0);
    await card(b)
      .getByRole('button', { name: '바로 입장', exact: true })
      .evaluate((el) => {
        el.click();
        el.click();
      });
    await b.waitForURL(/room=/);
    const publicCode = code(b);
    assert.notEqual(publicCode, invite);
    await b.getByText('같은 게임의 상대를 찾고 있어요…', { exact: true }).waitFor();
    assert(await button(b, '상대를 기다리는 중…').isDisabled());
    await button(a, '← 로비로').click();
    await card(a).getByRole('button', { name: '바로 입장', exact: true }).click();
    await a.waitForURL((url) => url.searchParams.get('room') === publicCode);
    await Promise.all([a, b].map((p) => button(p, '준비 완료!').waitFor()));
    assert(await button(a, '준비 완료!').isEnabled());
    assert(await button(b, '준비 완료!').isEnabled());
    await a.getByText('바로입장B', { exact: true }).waitFor();
    await b.getByText('바로입장A', { exact: true }).waitFor();
    assert.equal(await a.locator('canvas').count(), 0);
    await screenshot(a, '16-quick-matched');
    console.log('PASS 5개 화면 폭, 로비 태그·조작 숨김, 두 버튼 배치, 초대방 제외, 중복 클릭·즉시 합류');
    await Promise.all([a, b].map((p) => button(p, '준비 완료!').click()));
    await Promise.all([a, b].map((p) => p.locator('canvas').waitFor()));
    await a.getByText('GO!', { exact: true }).waitFor();
    await pause(1200);
    await a.reload();
    await a.locator('canvas').waitFor();
    assert.equal(code(a), publicCode);
    console.log('PASS 두 명 준비 후 시작, 진행 중 새로고침 복귀');
    await button(b, '방 나가기').click();
    await a.getByText('Skillshot 대기실', { exact: true }).waitFor();
    await a.context().setOffline(true);
    for (const route of routes) await route.close({ code: 1001 }).catch(() => {});
    await a.getByRole('heading', { name: '다시 연결하는 중…', exact: true }).waitFor();
    await card(b).getByRole('button', { name: '바로 입장', exact: true }).click();
    await b.waitForURL(/room=/);
    const nextCode = code(b);
    assert.notEqual(nextCode, publicCode);
    await a.context().setOffline(false);
    await a.waitForURL((url) => url.searchParams.get('room') === nextCode, { timeout: 15000 });
    await a.getByText('바로입장B', { exact: true }).waitFor();
    await b.getByText('바로입장A', { exact: true }).waitFor();
    await button(a, '준비 완료!').waitFor();
    await button(b, '준비 완료!').waitFor();
    console.log('PASS 오프라인 복귀 시 대기방 합치기, 양쪽 화면·URL·좌석 동기화');
    await Promise.all([a, b].map((p) => button(p, '준비 완료!').click()));
    await Promise.all([a, b].map((p) => p.locator('canvas').waitFor()));
    await Promise.all([a, b].map((p) => p.getByText('축소 60초', { exact: true }).waitFor()));
    console.log('PASS 이동한 새 방은 이전 방의 게임 상태를 재사용하지 않음');
    const c = await open('바로입장C');
    await card(c).getByRole('button', { name: '바로 입장', exact: true }).click();
    await c.waitForURL(/room=/);
    assert.notEqual(code(c), nextCode);
    await c.getByText('같은 게임의 상대를 찾고 있어요…', { exact: true }).waitFor();
    const d = await open('동시입장D'),
      e = await open('동시입장E');
    await Promise.all(
      [d, e].map((p) =>
        p
          .getByRole('heading', { name: '펜싱 대전', exact: true })
          .locator('../../..')
          .getByRole('button', { name: '바로 입장', exact: true })
          .click(),
      ),
    );
    await Promise.all([d, e].map((p) => p.waitForURL(/room=/)));
    assert.equal(code(d), code(e));
    await d.getByText('동시입장E', { exact: true }).waitFor();
    await e.getByText('동시입장D', { exact: true }).waitFor();
    assert(await button(d, '준비 완료!').isEnabled());
    assert(await button(e, '준비 완료!').isEnabled());
    console.log('PASS 두 브라우저 동시 바로 입장, 첫 입장 응답과 상대 입장 이벤트 동기화');
    assert.deepEqual(errors, []);
    console.log('MATCHMAKING BROWSER TEST PASSED');
  } catch (error) {
    console.error(
      await Promise.all(
        pages.map(async (p) => ({ url: p.url(), text: (await p.locator('body').innerText()).slice(-700) })),
      ),
    );
    throw error;
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
