import path from 'node:path';
import { homedir } from 'node:os';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// PM2가 시작된 시점의 PATH에 사용자 설치 경로가 빠진 경우도 지원한다.
const localKiro = path.join(homedir(), '.local', 'bin', 'kiro-cli');

export const config = {
  port: Number(process.env.PORT) || 3002,
  maxVisitors: Math.max(1, Number.parseInt(process.env.MAX_VISITORS, 10) || 3),
  kiroBin: process.env.KIRO_CLI_PATH || (process.platform === 'linux' && existsSync(localKiro) ? localKiro : 'kiro-cli'),
  // Kiro 세션 전용 작업 디렉터리. 면접과 무관한 파일 접근을 막기 위해 빈 폴더로 격리한다.
  acpWorkspace: path.resolve(process.env.ACP_WORKSPACE || path.join(here, '..', '.acp-workspace')),
  promptTimeoutMs: Number(process.env.ACP_PROMPT_TIMEOUT_MS) || 120_000,
  totalQuestions: 5,
  interviewTtlMs: 2 * 60 * 60 * 1000,
};
