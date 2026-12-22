import { spawn } from 'node:child_process';
import readline from 'node:readline';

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
  constructor({ bin, cwd, logger = console }) {
    this.bin = bin;
    this.cwd = cwd;
    this.log = logger;
    this.proc = null;
    this.ready = false;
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
    const proc = spawn(
      this.bin,
      // V3 엔진 + untrusted 워크스페이스: 훅·워크스페이스 에이전트·설정 파일 MCP 서버를 로드하지 않는다.
      ['acp', '--agent-engine=v3', '--workspace-trust=untrusted'],
      { cwd: this.cwd, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true },
    );
    this.proc = proc;
    this.ready = false;

    proc.on('error', (err) => this.#onExit(proc, new AcpError(`kiro-cli 실행 실패: ${err.message}`, 'SPAWN_FAILED')));
    proc.on('exit', (code) => this.#onExit(proc, new AcpError(`kiro-cli 프로세스 종료 (code ${code})`, 'PROCESS_EXITED')));
    proc.stderr.on('data', (d) => this.log.warn('[kiro-cli]', String(d).trim()));
    readline.createInterface({ input: proc.stdout }).on('line', (line) => this.#onLine(line));

    const init = await this.#request(
      'initialize',
      {
        protocolVersion: 1,
        // 파일·터미널 기능을 제공하지 않는다고 선언해 에이전트가 클라이언트 측 도구를 쓰지 못하게 한다.
        clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
        clientInfo: { name: 'the-roundtable', version: '0.1.0' },
      },
      30_000,
    );
    this.agentInfo = init?.agentInfo;
    this.ready = true;
    this.log.info(`[acp] connected: ${this.agentInfo?.name ?? 'kiro'} ${this.agentInfo?.version ?? ''}`);
  }

  #onExit(proc, err) {
    if (this.proc !== proc) return;
    this.proc = null;
    this.ready = false;
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(err);
    }
    this.pending.clear();
    this.log.warn(`[acp] ${err.message}`);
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

    if (msg.method && msg.id !== undefined) {
      this.#handleAgentRequest(msg);
    } else if (msg.method) {
      this.#handleNotification(msg);
    } else if (msg.id !== undefined) {
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.error) p.reject(new AcpError(msg.error.message || 'ACP error', msg.error.code ?? 'RPC_ERROR'));
      else p.resolve(msg.result);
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
      this.pending.set(id, { resolve, reject, timer });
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
    if (!this.proc || !this.ready) return;
    try {
      await this.#request('session/close', { sessionId }, 5_000);
    } catch {
      /* 지원하지 않거나 이미 닫힌 세션은 무시 */
    }
  }

  shutdown() {
    this.proc?.kill();
  }
}
