import test from 'node:test';
import assert from 'node:assert/strict';
import { AcpClient } from '../src/acpClient.js';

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
    await assert.rejects(client.connect(), { code: 'SPAWN_FAILED' });
    assert.equal(client.ready, false);
    assert.equal(client.proc, null);
    assert.equal(client.starting, null);
  }
});
