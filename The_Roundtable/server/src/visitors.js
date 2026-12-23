import { randomBytes } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { AcpClient } from './acpClient.js';
import { HttpError, InterviewService } from './interviewService.js';
import { createProfile, profileMarker, runLogin, validProvider } from './kiroLogin.js';
import { connectionFailure } from './kiroErrors.js';

const LOGIN_MS = 5 * 60_000;
const IDLE_MS = 30 * 60_000;
const MAX_MS = 2 * 60 * 60_000;

// 브라우저에는 세션 식별자만 발급하고, 각 CLI에는 별도 홈을 지정한다.
export function createVisitors(config, { login = runLogin, createClient = (opts) => new AcpClient(opts) } = {}) {
  const sessions = new Map();
  mkdirSync(config.acpWorkspace, { recursive: true, mode: 0o700 });

  // 강제 종료로 남은 프로필 중 최대 세션 수명을 넘긴 것만 정리한다.
  function cleanExpiredProfiles() {
    const active = new Set([...sessions.values()].map((entry) => entry.profile?.home));
    let dirs;
    try {
      dirs = readdirSync(config.acpWorkspace, { withFileTypes: true });
    } catch {
      console.warn('[kiro] 프로필 폴더 확인 실패');
      return;
    }
    for (const dir of dirs) {
      if (!dir.isDirectory() || !/^visitor-[a-zA-Z0-9]{6}$/.test(dir.name)) continue;
      const home = path.join(config.acpWorkspace, dir.name);
      if (active.has(home)) continue;
      try {
        const marker = lstatSync(path.join(home, profileMarker), { throwIfNoEntry: false });
        if (marker?.isFile() && Date.now() - marker.mtimeMs > MAX_MS + LOGIN_MS) {
          rmSync(home, { recursive: true, force: true });
        }
      } catch { console.warn('[kiro] 만료된 프로필 정리 실패'); }
    }
  }
  cleanExpiredProfiles();
  const cleanupTimer = setInterval(cleanExpiredProfiles, 15 * 60_000).unref();

  function release(entry) {
    entry.controller.abort();
    entry.service.dispose();
    entry.challenge = null;
    if (entry.profile) {
      try {
        rmSync(entry.profile.home, { recursive: true, force: true, maxRetries: 3 });
        entry.profile = null;
      } catch {
        console.warn('[kiro] 임시 프로필 정리 실패');
      }
    }
  }

  function remove(id) {
    const entry = sessions.get(id);
    if (!entry) return;
    sessions.delete(id);
    release(entry);
  }

  function get(id) {
    const entry = sessions.get(id);
    if (!entry) return null;
    if (Date.now() >= entry.expires || (entry.state === 'connected' && !entry.acp.ready)) {
      remove(id);
      return null;
    }
    return entry;
  }

  function sweep() {
    for (const id of sessions.keys()) get(id);
  }
  const timer = setInterval(sweep, 10_000).unref();

  function start(provider) {
    if (!validProvider(provider, config.organization)) throw new HttpError(400, '로그인 방법을 선택하세요.', 'INVALID_PROVIDER');
    sweep();
    const active = [...sessions.values()].filter((s) => s.state !== 'failed');
    if (active.length >= config.maxVisitors || sessions.size >= config.maxVisitors * 3) {
      throw new HttpError(429, '현재 접속 인원이 많습니다. 잠시 후 다시 시도하세요.', 'BUSY');
    }
    const id = randomBytes(32).toString('hex');
    const profile = createProfile(config.acpWorkspace);
    const acp = createClient({ bin: config.kiroBin, cwd: profile.cwd, env: profile.env });
    const service = new InterviewService({ acp, config });
    const controller = new AbortController();
    const entry = { id, provider, profile, acp, service, controller, state: 'starting', expires: Date.now() + LOGIN_MS };
    sessions.set(id, entry);
    async function authorize() {
      try {
        await login({
          bin: config.kiroBin, profile, provider, organization: config.organization, signal: controller.signal,
          onChallenge(challenge) {
            if (controller.signal.aborted) return;
            entry.state = 'pending';
            entry.challenge = challenge;
          },
        });
        if (controller.signal.aborted) return;
        entry.challenge = null;
        entry.state = 'connecting';
        await acp.connect();
        if (controller.signal.aborted) return;
        entry.state = 'connected';
        entry.deadline = Date.now() + MAX_MS;
        touch(entry);
      } catch (err) {
        if (controller.signal.aborted) return;
        entry.state = 'failed';
        entry.failure = connectionFailure(err);
        entry.expires = Date.now() + 30_000;
        console.warn('[kiro] 로그인 실패', entry.failure.code);
        release(entry);
      }
    }
    void authorize();
    return entry;
  }

  function touch(entry) {
    entry.expires = Math.min(Date.now() + IDLE_MS, entry.deadline);
  }

  return {
    organizationEnabled: Boolean(config.organization),
    get, start, touch, remove,
    close() {
      clearInterval(timer);
      clearInterval(cleanupTimer);
      for (const id of sessions.keys()) remove(id);
    },
  };
}
