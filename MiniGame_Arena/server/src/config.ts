import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// src/(개발) 과 dist/(빌드) 모두 server/ 바로 아래에 있으므로 한 단계 위가 server 루트
const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const envFile = path.join(serverRoot, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

function parseOrigin(raw: string | undefined): string | string[] {
  if (!raw || raw.trim() === '*') return '*';
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

function positiveInt(raw: string | undefined, fallback: number): number {
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

export const config = {
  port: Number(process.env.PORT) || 3001,
  corsOrigin: parseOrigin(process.env.CORS_ORIGIN),
  /** 연결이 끊긴 플레이어의 자리를 유지하는 시간 (새로고침·순간 끊김 대비) */
  reconnectGraceMs: positiveInt(process.env.RECONNECT_GRACE_MS, 20_000),
  /** 아무도 없는 방을 지우기 전까지 기다리는 시간 (초대 링크 유지) */
  emptyRoomTtlMs: positiveInt(process.env.EMPTY_ROOM_TTL_MS, 5 * 60_000),
  /** `npm run build` 결과물이 있으면 같은 포트에서 클라이언트도 서빙한다 */
  clientDist: path.resolve(serverRoot, '../client/dist'),
};
