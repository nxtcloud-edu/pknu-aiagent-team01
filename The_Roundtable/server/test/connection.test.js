import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { AcpClient } from '../src/acpClient.js';
import { connectionFailure } from '../src/kiroErrors.js';

test('연결 전 면접 요청은 Kiro를 실행하지 않는다', async () => {
  const client = new AcpClient({ bin: 'missing-kiro-test', cwd: process.cwd() });
  await assert.rejects(client.newSession(), { code: 'NOT_RUNNING' });
  await assert.rejects(client.prompt('test', 'test', 100), { code: 'NOT_RUNNING' });
  assert.equal(client.proc, null);
  assert.equal(client.starting, null);
});

test('수동 연결에 실패해도 다시 시도할 수 있다', async () => {
  const client = new AcpClient({ bin: 'missing-kiro-test', cwd: process.cwd(), logger: { warn() {} } });
  for (let i = 0; i < 2; i++) {
    await assert.rejects(client.connect(), { code: 'ENOENT' });
    assert.equal(client.ready, false);
    assert.equal(client.proc, null);
    assert.equal(client.starting, null);
  }
});

function fakeCli(onRequest) {
  const proc = new EventEmitter();
  proc.stdin = new PassThrough();
  proc.stdout = new PassThrough();
  proc.stderr = new PassThrough();
  proc.kill = () => proc.emit('close', null, 'SIGTERM');
  proc.stdin.on('data', (chunk) => {
    const { id, method } = JSON.parse(chunk);
    const reply = onRequest(method, proc);
    if (reply) proc.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, ...reply }) + '\n');
  });
  return proc;
}

test('구버전 CLI가 종료 코드 2와 뒤늦은 stderr를 남겨도 옵션 오류를 식별한다', async () => {
  const logs = [];
  const client = new AcpClient({
    bin: 'kiro-cli', cwd: process.cwd(), logger: { warn: (msg) => logs.push(msg) },
    spawnProcess: (_bin, args) => {
      assert.ok(args.includes('--workspace-trust=untrusted'));
      return fakeCli((_method, proc) => {
        proc.emit('exit', 2);
        proc.stdin.emit('error', Object.assign(new Error('broken pipe'), { code: 'EPIPE' }));
        proc.stderr.write('error: unexpected arg');
        proc.stderr.write("ument '--workspace-trust' found\nprivate-data\n");
        proc.emit('close', 2);
      });
    },
  });
  await assert.rejects(client.connect(), { code: 'KIRO_INCOMPATIBLE' });
  assert.equal(client.ready, false);
  assert.doesNotMatch(logs.join(' '), /private-data/);
});

test('initialize 이후 인증 실패 시 연결하지 않고 수동 재시도와 중복 클릭을 처리한다', async () => {
  const calls = [];
  let loggedIn = false;
  const client = new AcpClient({
    bin: 'kiro-cli', cwd: process.cwd(), logger: { warn() {}, info() {} },
    spawnProcess: () => fakeCli((method) => {
      calls.push(method);
      if (method === 'session/new') {
        return loggedIn ? { result: { sessionId: 'probe' } }
          : { error: { code: -32000, message: 'Authentication required. private-data' } };
      }
      return { result: {} };
    }),
  });
  await assert.rejects(client.connect(), (err) => {
    assert.equal(connectionFailure(err).code, 'KIRO_LOGIN_REQUIRED');
    assert.doesNotMatch(err.message, /private-data/);
    return true;
  });
  assert.equal(client.ready, false);
  assert.equal(client.proc, null);
  loggedIn = true;
  await Promise.all([client.connect(), client.connect()]);
  assert.equal(client.ready, true);
  assert.deepEqual(calls, ['initialize', 'session/new', 'initialize', 'session/new', 'session/close']);
  client.shutdown();
  assert.equal(client.ready, false);
});
