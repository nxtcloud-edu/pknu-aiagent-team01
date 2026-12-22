import { spawn } from 'node:child_process';
import readline from 'node:readline';
import { classifyKiroError } from './kiroErrors.js';

export class AcpError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

/**
 * kiro-cli acp 를 자식 프로세스로 띄우고 stdio JSON-RPC 2.0 으로 통신하는 ACP 클라이언트.
 * 프로세스 하나에 여러 세션(면접 1건 = 세션 1개)을 연다.
 */
export class AcpClient {
  constructor({ bin, cwd, logger = console, spawnProcess = spawn }) {
    this.bin = bin;
    this.cwd = cwd;
    this.log = logger;
    this.spawnProcess = spawnProcess;
    this.proc = null;
    this.ready = false;
    this.generation = 0;
    this.starting = null;
    this.nextId = 1;
    this.pending = new Map(); // id -> { resolve, reject, timer }
    this.collectors = new Map(); // sessionId -> 누적 텍스트
  }

  async connect() {
    if (this.proc && this.ready) return;
    if (!this.starting) {
      this.starting = this.#start().catch((err) => {
        this.shutdown();
        throw err;
      }).finally(() => {
        this.starting = null;
      });
    }
    await this.starting;
  }

  async #start() {
    const proc = this.spawnProcess(
      this.bin,
      // V3 엔진 + untrusted 워크스페이스: 훅·워크스페이스 에이전트·설정 파일 MCP 서버를 로드하지 않는다.
      ['acp', '--agent-engine=v3', '--workspace-trust=untrusted'],
      { cwd: this.cwd, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true },
    );
    this.proc = proc;
    this.ready = false;

    let startupError;
    proc.once('error', (err) => this.#onExit(proc, new AcpError('Kiro CLI 실행 실패', err.code || 'SPAWN_FAILED')));
    // close 시점에는 stderr도 모두 전달되어, 옵션 오류와 인증 실패를 구분할 수 있다.
    proc.once('close', (code, signal) => {
      this.#onExit(proc, new AcpError(`Kiro CLI 종료 (${signal ?? code})`, startupError || 'PROCESS_EXITED'));
    });
    proc.stdin.on('error', (err) => {
      if (this.proc !== proc || err.code === 'EPIPE') return;
      this.#onExit(proc, new AcpError('Kiro CLI 입력 스트림 오류', 'PROCESS_EXITED'));
      proc.kill();
    });
    readline.createInterface({ input: proc.stderr }).on('line', (line) => {
      if (this.proc === proc && !this.ready) startupError ||= classifyKiroError(line);
    });
    readline.createInterface({ input: proc.stdout }).on('line', (line) => {
      if (this.proc === proc) this.#onLine(line);
    });

    const init = await this.#request(
      'initialize',
      {
        protocolVersion: 1,
        // 파일·터미널 기능을 제공하지 않는다고 선언해 에이전트가 클라이언트 측 도구를 쓰지 못하게 한다.
        clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
        clientInfo: { name: 'the-roundtable', version: '0.1.0' },
      },
      45_000,
    );
    // initialize는 로그아웃 상태에서도 성공할 수 있다. 질문 전송 없이 인증까지 확인한다.
    const probeId = await this.#openSession();
    await this.closeSession(probeId);
    if (this.proc !== proc) throw new AcpError('Kiro CLI 연결 종료', 'PROCESS_EXITED');
    this.agentInfo = init?.agentInfo;
    this.generation++;
    this.ready = true;
    this.log.info(`[acp] connected: ${this.agentInfo?.name ?? 'kiro'} ${this.agentInfo?.version ?? ''}`);
  }

  #onExit(proc, err) {
    if (this.proc !== proc) return;
    this.proc = null;
    this.ready = false;
    this.agentInfo = null;
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(err);
    }
    this.pending.clear();
    if (err.code !== 'SHUTDOWN') this.log.warn(`[acp] ${err.code} ${err.message}`);
  }

  #onLine(line) {
    if (!line.trim()) return;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      this.log.warn('[acp] non-JSON line ignored');
      return;
    }

    if (!msg || typeof msg !== 'object') return;
    if (msg.method && msg.id !== undefined) {
      this.#handleAgentRequest(msg);
    } else if (msg.method) {
      this.#handleNotification(msg);
    } else if (msg.id !== undefined) {
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.error) {
        const code = msg.error.code === -32000 ? 'KIRO_LOGIN_REQUIRED' : classifyKiroError(msg.error.message);
        p.reject(new AcpError(`${p.method} 실패 (RPC ${Number(msg.error.code)})`, code ?? 'RPC_ERROR'));
        if (code === 'KIRO_LOGIN_REQUIRED' && this.ready) this.shutdown();
      } else p.resolve(msg.result);
    }
  }

  #handleNotification(msg) {
    if (msg.method !== 'session/update') return;
    const { sessionId, update } = msg.params ?? {};
    if (update?.sessionUpdate === 'agent_message_chunk' && update.content?.type === 'text') {
      if (this.collectors.has(sessionId)) {
        this.collectors.set(sessionId, this.collectors.get(sessionId) + update.content.text);
      }
    } else if (update?.sessionUpdate === 'tool_call') {
      this.log.warn(`[acp] agent attempted tool call: ${update.title ?? update.kind ?? 'unknown'}`);
    }
  }

  // 에이전트 → 클라이언트 요청. 면접에 불필요한 권한·파일·터미널 요청은 모두 거부한다.
  #handleAgentRequest(msg) {
    if (msg.method === 'session/request_permission') {
      const options = msg.params?.options ?? [];
      const reject = options.find((o) => o.kind === 'reject_once') ?? options.find((o) => o.kind === 'reject_always');
      this.log.warn(`[acp] permission request rejected: ${msg.params?.toolCall?.title ?? 'unknown tool'}`);
      this.#send({
        jsonrpc: '2.0',
        id: msg.id,
        result: { outcome: reject ? { outcome: 'selected', optionId: reject.optionId } : { outcome: 'cancelled' } },
      });
      return;
    }
    this.#send({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: `Not supported: ${msg.method}` } });
  }

  #send(obj) {
    if (!this.proc) throw new AcpError('kiro-cli 프로세스가 실행 중이 아닙니다.', 'NOT_RUNNING');
    this.proc.stdin.write(JSON.stringify(obj) + '\n');
  }

  #request(method, params, timeoutMs) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new AcpError(`${method} 응답 시간 초과 (${timeoutMs}ms)`, 'TIMEOUT'));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer, method });
      try {
        this.#send({ jsonrpc: '2.0', id, method, params });
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  async newSession() {
    if (!this.ready) throw new AcpError('Kiro AI를 먼저 연결하세요.', 'NOT_RUNNING');
    return this.#openSession();
  }

  async #openSession() {
    const result = await this.#request('session/new', { cwd: this.cwd, mcpServers: [] }, 30_000);
    if (!result?.sessionId) throw new AcpError('session/new 응답에 sessionId가 없습니다.', 'BAD_RESPONSE');
    return result.sessionId;
  }

  /** 프롬프트를 보내고 에이전트가 스트리밍한 텍스트 전체를 반환한다. */
  async prompt(sessionId, text, timeoutMs) {
    if (!this.ready) throw new AcpError('Kiro AI를 먼저 연결하세요.', 'NOT_RUNNING');
    this.collectors.set(sessionId, '');
    try {
      const result = await this.#request(
        'session/prompt',
        { sessionId, prompt: [{ type: 'text', text }] },
        timeoutMs,
      );
      if (result?.stopReason === 'refusal') throw new AcpError('에이전트가 응답을 거부했습니다.', 'REFUSAL');
      return this.collectors.get(sessionId) ?? '';
    } catch (err) {
      if (err.code === 'TIMEOUT') {
        try {
          this.#send({ jsonrpc: '2.0', method: 'session/cancel', params: { sessionId } });
        } catch {
          /* 프로세스가 이미 종료됨 */
        }
      }
      throw err;
    } finally {
      this.collectors.delete(sessionId);
    }
  }

  async closeSession(sessionId) {
    if (!this.proc) return;
    try {
      await this.#request('session/close', { sessionId }, 5_000);
    } catch {
      /* 지원하지 않거나 이미 닫힌 세션은 무시 */
    }
  }

  shutdown() {
    const proc = this.proc;
    if (!proc) return;
    this.#onExit(proc, new AcpError('Kiro CLI 연결 해제', 'SHUTDOWN'));
    proc.kill();
  }
}
