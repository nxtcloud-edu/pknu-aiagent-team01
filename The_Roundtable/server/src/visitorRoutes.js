import { Router } from 'express';
import { HttpError } from './interviewService.js';

function status(entry) {
  if (!entry) return { state: 'offline' };
  return {
    state: entry.state, provider: entry.provider, expires: entry.expires,
    challenge: entry.state === 'pending' ? entry.challenge : undefined,
    ...entry.failure,
  };
}

export function visitorRoutes(visitors) {
  const router = Router();
  router.use((req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    if (req.get('sec-fetch-site') && !['same-origin', 'none'].includes(req.get('sec-fetch-site'))) {
      throw new HttpError(403, '같은 사이트에서 요청하세요.', 'CROSS_ORIGIN');
    }
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(req.hostname);
    const name = local ? 'rt_local' : '__Host-rt';
    const cookie = req.get('cookie')?.split(/;\s*/).find((part) => part.startsWith(name + '='));
    res.locals.session = visitors.get(cookie?.slice(name.length + 1));
    res.locals.cookieName = name;
    res.locals.options = { path: '/', secure: !local, httpOnly: true, sameSite: 'strict' };
    next();
  });

  router.get('/health', (_req, res) => {
    const acp = res.locals.session?.acp;
    res.json({ ok: true, kiroConnected: Boolean(acp?.ready), kiro: acp?.ready ? acp.agentInfo ?? null : null });
  });
  router.get('/kiro/status', (_req, res) => res.json({
    ...status(res.locals.session), organizationEnabled: visitors.organizationEnabled,
  }));
  router.post('/kiro/connect', (req, res) => {
    if (!req.is('application/json')) throw new HttpError(415, 'JSON 요청이 필요합니다.', 'BAD_JSON');
    const { session, cookieName, options } = res.locals;
    if (session && session.state !== 'failed') return res.json(status(session));
    if (session) visitors.remove(session.id);
    const entry = visitors.start(req.body?.provider);
    res.cookie(cookieName, entry.id, options);
    res.status(202).json(status(entry));
  });
  router.delete('/kiro/session', (_req, res) => {
    const { session, cookieName, options } = res.locals;
    if (session) visitors.remove(session.id);
    res.clearCookie(cookieName, options);
    res.sendStatus(204);
  });
  router.use('/interviews', (_req, res, next) => {
    const { session } = res.locals;
    if (session?.state !== 'connected' || !session.acp.ready) {
      throw new HttpError(401, '본인 Kiro 계정으로 로그인하세요.', 'KIRO_LOGIN_REQUIRED');
    }
    visitors.touch(session);
    res.locals.service = session.service;
    next();
  });
  return router;
}
