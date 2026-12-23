import path from 'node:path';
import { homedir } from 'node:os';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// PM2가 시작된 시점의 PATH에 사용자 설치 경로가 빠진 경우도 지원한다.
const localKiro = path.join(homedir(), '.local', 'bin', 'kiro-cli');

export function identityCenter(startUrl, region = 'ap-northeast-2') {
  if (!startUrl) return null;
  if (!/^https:\/\/[a-z0-9][a-z0-9-]*\.awsapps\.com\/start\/?$/i.test(startUrl) ||
      !/^[a-z]{2}(?:-[a-z]+)+-\d+$/.test(region)) {
    throw new Error('KIRO_START_URL에는 AWS 액세스 포털 시작 주소를, KIRO_REGION에는 해당 리전을 입력하세요.');
  }
  return { startUrl: startUrl.replace(/\/$/, ''), region };
}

export const config = {
  organization: identityCenter(process.env.KIRO_START_URL, process.env.KIRO_REGION),
  port: Number(process.env.PORT) || 3002,
  maxVisitors: Math.max(1, Number.parseInt(process.env.MAX_VISITORS, 10) || 3),
  kiroBin: process.env.KIRO_CLI_PATH || (process.platform === 'linux' && existsSync(localKiro) ? localKiro : 'kiro-cli'),
  // Kiro 세션 전용 작업 디렉터리. 면접과 무관한 파일 접근을 막기 위해 빈 폴더로 격리한다.
  acpWorkspace: path.resolve(process.env.ACP_WORKSPACE || path.join(here, '..', '.acp-workspace')),
  promptTimeoutMs: Number(process.env.ACP_PROMPT_TIMEOUT_MS) || 120_000,
  totalQuestions: 5,
  interviewTtlMs: 2 * 60 * 60 * 1000,
};
