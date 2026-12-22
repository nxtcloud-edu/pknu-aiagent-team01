import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const target = env.DEV_PROXY_TARGET || 'http://localhost:3001';

  return {
    plugins: [react(), tailwindcss()],
    server: {
      host: true, // 같은 네트워크의 다른 기기에서도 접속 가능
      port: 5173,
      proxy: {
        '/socket.io': { target, ws: true },
        '/api': { target },
      },
    },
  };
});
