import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { config } from './config.js';
import { AcpClient, AcpError } from './acpClient.js';
import { connectionFailure } from './kiroErrors.js';
import { InterviewService, HttpError } from './interviewService.js';

fs.mkdirSync(config.acpWorkspace, { recursive: true });

const acp = new AcpClient({ bin: config.kiroBin, cwd: config.acpWorkspace });
const service = new InterviewService({ acp, config });

const app = express();
const clientDist = fileURLToPath(new URL('../../client/dist/', import.meta.url));
app.use(express.static(clientDist));
app.use(express.json({ limit: '64kb' }));

const route = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

function text(v, name, max, { required = true } = {}) {
  if (typeof v !== 'string' || (required && !v.trim())) throw new HttpError(400, `${name}을(를) 입력하세요.`, 'INVALID_INPUT');
  if (v.length > max) throw new HttpError(400, `${name}은(는) ${max}자 이하로 입력하세요.`, 'INVALID_INPUT');
  return v.trim();
}

app.get('/api/health', (_req, res) => {
  res.set('Cache-Control', 'no-store').json({
    ok: true, kiroConnected: acp.ready, kiro: acp.ready ? acp.agentInfo ?? null : null,
  });
});

app.post('/api/kiro/connect', route(async (req, res) => {
  if (!req.is('application/json')) return res.status(415).json({ error: 'JSON 요청이 필요합니다.' });
  try {
    await acp.connect();
    res.json({ ok: true, kiroConnected: true });
  } catch (err) {
    const failure = connectionFailure(err);
    console.warn('[acp] 연결 실패', failure.code, err instanceof AcpError ? err.message : err.code);
    res.status(failure.code === 'KIRO_TIMEOUT' ? 504 : 503).json(failure);
  }
}));

app.post('/api/interviews', route(async (req, res) => {
  if (!acp.ready) throw new HttpError(503, 'Kiro AI를 먼저 연결하세요.', 'KIRO_DISCONNECTED');
  const b = req.body ?? {};
  const profile = {
    company: text(b.company, '지원 기업명', 100),
    role: text(b.role, '지원 직무', 100),
    resume: text(b.resume, '자기소개서 또는 주요 경험', 5000),
    difficulty: b.difficulty === 'pressure' ? 'pressure' : 'normal',
    faceDetection: ['supported', 'unsupported', 'denied'].includes(b.faceDetection) ? b.faceDetection : 'unknown',
  };
  res.status(201).json(await service.create(profile));
}));

app.post('/api/interviews/:id/answers', route(async (req, res) => {
  const b = req.body ?? {};
  const index = Number(b.index);
  if (!Number.isInteger(index) || index < 1) throw new HttpError(400, '문항 번호가 올바르지 않습니다.', 'INVALID_INPUT');
  const transcript = text(b.transcript ?? '', '답변', 5000, { required: false });
  const inputMode = b.inputMode === 'voice' ? 'voice' : 'text';
  const metrics = b.metrics && typeof b.metrics === 'object' ? b.metrics : {};
  res.json(await service.submitAnswer(req.params.id, { index, transcript, inputMode, metrics }));
}));

app.post('/api/interviews/:id/report', route(async (req, res) => {
  const fd = req.body?.faceDetection;
  const faceDetection = ['supported', 'unsupported', 'denied'].includes(fd) ? fd : undefined;
  res.json(await service.report(req.params.id, { faceDetection }));
}));

app.delete('/api/interviews/:id', (req, res) => {
  service.remove(req.params.id);
  res.status(204).end();
});

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, code: err.code });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: '잘못된 요청 형식입니다.', code: 'BAD_JSON' });
  console.error(err);
  res.status(500).json({ error: '서버 오류가 발생했습니다.', code: 'INTERNAL' });
});

const server = app.listen(config.port, '127.0.0.1', () => {
  console.log(`The Roundtable server: http://127.0.0.1:${config.port}`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    acp.shutdown();
    server.close(() => process.exit(0));
  });
}
