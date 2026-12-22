import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { test } from 'node:test';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { createVisitors } from '../src/visitors.js';
import { visitorRoutes } from '../src/visitorRoutes.js';
import { createProfile, profileMarker, readChallenge, runLogin } from '../src/kiroLogin.js';

test('공식 인증 주소와 사용자 코드만 허용한다', () => {
  const url = 'https://view.awsapps.com/start/#/device?user_code=ABCD-EFGH';
  assert.deepEqual(readChallenge('Open ' + url + '\n'), { url, code: 'ABCD-EFGH' });
  assert.deepEqual(readChallenge('https://view.awsapps.com/start/#/device\nCode: \x1b[32mABCD-EFGH\x1b[0m'), { url, code: 'ABCD-EFGH' });
  assert.equal(readChallenge(url.replace('view.awsapps.com', 'view.awsapps.com.invalid')), null);
  assert.equal(readChallenge(url.replace('https:', 'http:')), null);
  assert.equal(readChallenge(url + '&token=should-not-leak'), null);
  assert.equal(readChallenge('https://app.kiro.dev/device?token=abc ABCD-EFGH'), null);
  assert.equal(readChallenge('https://app.kiro.dev/device'), null);
});

test('서버를 다시 시작하면 앱이 만든 만료 프로필만 삭제한다', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const expired = createProfile(root);
  const recent = createProfile(root);
  const unrelated = fs.mkdtempSync(path.join(root, 'visitor-'));
  fs.utimesSync(path.join(expired.home, profileMarker), 0, 0);
  fs.utimesSync(unrelated, 0, 0);
  const visitors = createVisitors({ acpWorkspace: root });
  visitors.close();
  assert.equal(fs.existsSync(expired.home), false);
  assert.equal(fs.existsSync(recent.home), true);
  assert.equal(fs.existsSync(unrelated), true);
});

test('기존 로그인이 감지되면 기기 인증을 시도하지 않는다', async () => {
  await assert.rejects(runLogin({
    bin: process.execPath, profile: { cwd: process.cwd(), env: {} }, provider: 'builder',
    signal: new AbortController().signal,
    spawnProcess(bin, args, options) {
      assert.equal(args[0], 'whoami');
      return spawn(bin, ['-e', 'process.exit(0)'], options);
    },
  }), { code: 'KIRO_PROFILE_ERROR' });
});

test('분리된 프로필에서 안내를 읽고 사용자 승인이 끝난 뒤에만 다음 단계로 넘어간다', async () => {
  const phases = [];
  await runLogin({
    bin: process.execPath, profile: { cwd: process.cwd(), env: {} }, provider: 'google',
    signal: new AbortController().signal,
    onChallenge(challenge) { phases.push(challenge.code); },
    spawnProcess(bin, args, options) {
      phases.push(args[0]);
      if (args[0] === 'whoami') return spawn(bin, ['-e', 'process.exit(1)'], options);
      assert.deepEqual(args, ['login', '--use-device-flow', '--social', 'google']);
      return spawn(bin, ['-e', "console.error('Open https://app.kiro.dev/device'); console.log('Code: ABCD-EFGH')"], options);
    },
  });
  assert.deepEqual(phases, ['whoami', 'login', 'ABCD-EFGH']);
});

async function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-test-'));
  const pending = [];
  const visitors = createVisitors({ acpWorkspace: root, maxVisitors: 2 }, {
    login: ({ onChallenge, profile, signal }) => new Promise((resolve) => {
      pending.push({ resolve, profile, signal });
      onChallenge({ code: 'test-' + pending.length });
    }),
    createClient: ({ env, cwd }) => ({
      env, cwd, ready: false,
      async connect() { this.ready = true; },
      shutdown() { this.ready = false; },
    }),
  });
  const app = express();
  app.use(express.json());
  app.use('/api', visitorRoutes(visitors));
  app.post('/api/interviews', (_req, res) => {
    const ids = res.locals.service.interviews;
    ids.set('sample', {});
    res.sendStatus(201);
  });
  app.get('/api/interviews', (_req, res) => res.json(res.locals.service.interviews.size));
  app.use((err, _req, res, _next) => res.status(err.status || 500).json({ code: err.code }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    visitors.close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  function request(endpoint, cookie = '', method = 'GET', headers = {}) {
    return fetch('http://127.0.0.1:' + server.address().port + '/api/' + endpoint, {
      method,
      headers: { cookie, 'Content-Type': 'application/json', ...headers },
      body: method === 'POST' ? '{"provider":"google"}' : undefined,
    });
  }
  const start = async () => {
    const res = await request('kiro/connect', '', 'POST');
    assert.equal(res.status, 202);
    const cookie = res.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);
    assert.match(res.headers.get('cache-control'), /no-store/);
    return cookie.split(';')[0];
  };
  return { start, request, visitors, pending };
}

test('두 방문자의 로그인, 환경, 면접 기록과 로그아웃은 독립적이다', async (t) => {
  const { start, request, visitors, pending } = await fixture(t);
  const a = await start();
  const b = await start();
  assert.notEqual(a, b);
  const first = pending[0].profile;
  assert.notEqual(first.home, pending[1].profile.home);
  const acp = visitors.get(a.split('=')[1]).acp;
  assert.equal(acp.env.HOME, first.home);
  assert.equal(acp.env.KIRO_HOME, first.env.KIRO_HOME);
  assert.equal(acp.env.KIRO_API_KEY, undefined);
  assert.equal(acp.env.AWS_SECRET_ACCESS_KEY, undefined);
  assert.equal((await (await request('kiro/status', b)).json()).challenge.code, 'test-2');
  assert.equal((await request('kiro/connect', '', 'POST')).status, 429);
  pending[0].resolve();
  assert.equal((await request('interviews', a, 'POST')).status, 201);
  assert.equal((await request('interviews', b, 'POST')).status, 401);
  assert.equal((await request('interviews', '', 'POST')).status, 401);
  assert.equal((await (await request('health', b)).json()).kiroConnected, false);
  pending[1].resolve();
  assert.equal(await (await request('interviews', b)).json(), 0);
  assert.equal(await (await request('interviews', a)).json(), 1);
  assert.equal((await request('kiro/session', a, 'DELETE')).status, 204);
  assert.equal(fs.existsSync(first.home), false);
  assert.equal(acp.ready, false);
  assert.equal((await request('interviews', a)).status, 401);
  assert.equal((await request('interviews', b)).status, 200);
});

test('외부 사이트 요청을 막고 인증 취소·만료 후 늦게 도착한 승인을 무시한다', async (t) => {
  const { start, request, visitors, pending } = await fixture(t);
  assert.equal((await request('kiro/connect', '', 'POST', { 'sec-fetch-site': 'cross-site' })).status, 403);
  const a = await start();
  await request('kiro/session', a, 'DELETE');
  pending[0].resolve();
  assert.equal(pending[0].signal.aborted, true);
  assert.equal((await (await request('kiro/status', a)).json()).state, 'offline');
  const b = await start();
  visitors.get(b.split('=')[1]).expires = 0;
  assert.equal((await (await request('kiro/status', b)).json()).state, 'offline');
  assert.equal(fs.existsSync(pending[1].profile.home), false);
});
