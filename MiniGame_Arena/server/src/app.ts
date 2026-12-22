import { existsSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import sirv from 'sirv';
import { isLoopback, lanAddresses } from './network';
import { createRealtimeServer, type RealtimeOptions } from './realtime/socketServer';

export interface ServerOptions extends RealtimeOptions {
  port: number;
  clientDist?: string;
}

export interface RunningServer {
  port: number;
  close(): Promise<void>;
}

function sendJson(res: ServerResponse, body: unknown): void {
  res.setHeader('content-type', 'application/json');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(body));
}

function notFound(res: ServerResponse): void {
  res.statusCode = 404;
  res.end('Not Found');
}

export function startServer(options: ServerOptions): Promise<RunningServer> {
  const serveClient =
    options.clientDist && existsSync(options.clientDist)
      ? sirv(options.clientDist, { single: true, etag: true })
      : null;

  const httpServer = createServer((req, res) => {
    if (req.url === '/api/health') {
      sendJson(res, { ok: true, rooms: realtime.rooms.size });
      return;
    }
    if (req.url === '/api/info') {
      // 초대 링크용 내부 IP — 이 PC에서 연 페이지(localhost)에만 알려 준다
      sendJson(res, { lanAddresses: isLoopback(req.socket.remoteAddress) ? lanAddresses() : [] });
      return;
    }
    if (serveClient) serveClient(req, res, () => notFound(res));
    else notFound(res);
  });

  const realtime = createRealtimeServer(httpServer, options);

  return new Promise((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(options.port, () => {
      const address = httpServer.address();
      resolve({
        port: typeof address === 'object' && address ? address.port : options.port,
        close: () =>
          new Promise<void>((done) => {
            realtime.dispose();
            void realtime.io.close(() => done());
          }),
      });
    });
  });
}
