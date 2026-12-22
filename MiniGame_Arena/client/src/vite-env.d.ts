/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 비어 있으면 페이지와 같은 Origin 으로 Socket.IO 접속 */
  readonly VITE_SERVER_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
