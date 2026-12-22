import { startServer } from './app';
import { config } from './config';

const server = await startServer(config);
console.log(`[arena] 게임 서버 실행 중 → http://localhost:${server.port}`);
