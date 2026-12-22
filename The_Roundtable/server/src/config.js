import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const config = {
  port: Number(process.env.PORT) || 3001,
  // kiro-cli 실행 파일. PATH에 없으면 절대 경로를 지정한다.
  kiroBin: process.env.KIRO_CLI_PATH || 'kiro-cli',
  // Kiro 세션 전용 작업 디렉터리. 면접과 무관한 파일 접근을 막기 위해 빈 폴더로 격리한다.
  acpWorkspace: process.env.ACP_WORKSPACE || path.resolve(here, '..', '.acp-workspace'),
  promptTimeoutMs: Number(process.env.ACP_PROMPT_TIMEOUT_MS) || 120_000,
  totalQuestions: 5,
  interviewTtlMs: 2 * 60 * 60 * 1000,
};
