import { spawn } from 'node:child_process';
import { stripVTControlCharacters } from 'node:util';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { AcpError } from './acpClient.js';
import { classifyKiroError } from './kiroErrors.js';

const providers = new Map([
  ['builder', ['--license', 'free']],
  ['google', ['--social', 'google']],
  ['github', ['--social', 'github']],
]);
export const validProvider = (name, organization) =>
  providers.has(name) || (name === 'organization' && Boolean(organization));
export const profileMarker = '.roundtable-visitor';

// 상위 프로세스의 AWS/Kiro 키, 홈, 키링 소켓을 방문자 프로세스에 전달하지 않는다.
export function createProfile(root) {
  const home = mkdtempSync(path.join(root, 'visitor-'));
  writeFileSync(path.join(home, profileMarker), '', { flag: 'wx', mode: 0o600 });
  const env = {
    PATH: process.env.PATH,
    HOME: home,
    USERPROFILE: home,
    LANG: 'C.UTF-8', NO_COLOR: '1', TERM: 'dumb',
    AWS_EC2_METADATA_DISABLED: 'true',
  };
  if (process.platform === 'win32') {
    env.SystemRoot = process.env.SystemRoot;
    // Windows Kiro CLI resolves known folders relative to USERPROFILE.
    env.APPDATA = path.join(home, 'AppData', 'Roaming');
    env.LOCALAPPDATA = path.join(home, 'AppData', 'Local');
    mkdirSync(env.APPDATA, { recursive: true });
    mkdirSync(env.LOCALAPPDATA, { recursive: true });
  }
  for (const [key, name] of Object.entries({
    KIRO_HOME: '.kiro', XDG_CONFIG_HOME: '.config', XDG_DATA_HOME: '.local/share',
    XDG_STATE_HOME: '.local/state', XDG_CACHE_HOME: '.cache', XDG_RUNTIME_DIR: 'run', TMPDIR: 'tmp',
  })) {
    env[key] = path.join(home, name);
    mkdirSync(env[key], { recursive: true, mode: 0o700 });
  }
  env.TMP = env.TEMP = env.TMPDIR;
  const cwd = path.join(home, 'workspace');
  mkdirSync(cwd, { mode: 0o700 });
  return { home, cwd, env };
}

// URL과 사용자용 확인 코드만 해석한다. 터미널 출력, 토큰, 임의 링크는 전달하지 않는다.
export function readChallenge(output, organization) {
  const text = stripVTControlCharacters(output);
  for (const match of text.matchAll(/https:\/\/[^\s<>"']+/gi)) {
    let url;
    try { url = new URL(match[0].replace(/[),.]+$/, '')); } catch { continue; }
    if (url.username || url.password || url.port) continue;
    const regional = organization && url.hostname === `device.sso.${organization.region}.amazonaws.com`;
    const portal = organization && url.origin === new URL(organization.startUrl).origin;
    if (!regional && !portal && !['view.awsapps.com', 'device.sso.us-east-1.amazonaws.com', 'app.kiro.dev', 'kiro.dev',
      'auth.kiro.dev', 'signin.aws.amazon.com'].includes(url.hostname)) continue;
    const embedded = url.searchParams.get('user_code') || new URLSearchParams(url.hash.split('?')[1]).get('user_code');
    const code = embedded || text.match(/\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/)?.[0];
    if (!code || !/^[A-Z0-9]{4}-?[A-Z0-9]{4}$/.test(code)) continue;
    if (/[?&](?!user_code=)/i.test(url.search + url.hash)) continue;
    if (url.hostname === 'view.awsapps.com' || portal) {
      // URL에 다른 파라미터나 CLI 출력의 일부를 포함하지 않는다.
      return { url: url.origin + '/start/#/device?user_code=' + code, code };
    }
    if (regional && url.pathname === '/' && !url.hash) return { url: url.href, code };
    if (!/device|activate|verify|signin|login/i.test(url.pathname + url.hash)) continue;
    return { url: url.href, code };
  }
  return null;
}

export function runLogin({ bin, profile, provider, organization, signal, onChallenge, spawnProcess = spawn }) {
  if (!validProvider(provider, organization)) throw new AcpError('지원하지 않는 로그인', 'KIRO_LOGIN_FAILED');
  const org = provider === 'organization' ? organization : null;
  const args = org
    ? ['--license', 'pro', '--identity-provider', org.startUrl, '--region', org.region]
    : providers.get(provider);
  const { cwd, env } = profile;
  function run(args, check) {
    return new Promise((resolve, reject) => {
      signal.throwIfAborted();
      const child = spawnProcess(bin, args, { cwd, env, signal, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      let output = '';
      let shown = false;
      // 안내 URL을 얻지 못한 채 승인 대기 시간 전체를 소비하지 않는다.
      let timer = setTimeout(() => child.kill('SIGKILL'), check ? 15_000 : 30_000);
      const read = (chunk) => {
        output = (output + chunk).slice(-8192);
        if (check || shown || signal.aborted) return;
        const challenge = readChallenge(output, org);
        if (challenge) {
          shown = true;
          clearTimeout(timer);
          timer = setTimeout(() => child.kill('SIGKILL'), 300_000);
          onChallenge(challenge);
        }
      };
      child.stdout.on('data', read);
      child.stderr.on('data', read);
      child.on('error', (err) => {
        clearTimeout(timer);
        reject(new AcpError('Kiro 실행 실패', err.code));
      });
      child.once('close', (code) => {
        clearTimeout(timer);
        if (check) {
          // CLI 버전에 따라 로그아웃 상태의 whoami 결과가 달라진다.
          if (code !== 1 || /home directory not found|permission denied/i.test(output)) {
            return reject(new AcpError('기존 로그인 또는 프로필 오류', 'KIRO_PROFILE_ERROR'));
          }
          return resolve();
        }
        if (!shown && !signal.aborted) {
          console.warn('[kiro] 기기 인증 안내 확인 실패', {
            provider, exit: code, url: output.includes('https://'), interactive: /tty|terminal/i.test(output),
          });
        }
        if (code !== 0 || !shown) {
          return reject(new AcpError('기기 인증 실패', classifyKiroError(output) || 'KIRO_LOGIN_FAILED'));
        }
        resolve();
      });
    });
  }
  return run(['whoami', '--format', 'json'], true)
    .then(() => run(['login', '--use-device-flow', ...args], false));
}
