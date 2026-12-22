import crypto from 'node:crypto';
import { AcpError } from './acpClient.js';
import { connectionFailure } from './kiroErrors.js';
import { SchemaError, extractJson, parseQuestion, parseCriticAndNext, parseCritique, parseEvaluation } from './schema.js';
import { interviewerFirstPrompt, criticAndNextPrompt, criticOnlyPrompt, evaluatorPrompt, repairPrompt } from './prompts.js';
import { buildAnswerMetrics, summarizeMeasurements } from './metrics.js';

export class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/**
 * 면접 세션 상태(메모리 저장)와 Kiro ACP 호출 조율.
 * 면접 1건 = ACP 세션 1개. 각 프롬프트는 전체 기록을 포함하므로 ACP 세션이 유실돼도 새 세션으로 이어갈 수 있다.
 */
export class InterviewService {
  constructor({ acp, config, logger = console }) {
    this.acp = acp;
    this.config = config;
    this.log = logger;
    this.interviews = new Map();
    this.sweepTimer = setInterval(() => this.#sweep(), 10 * 60 * 1000).unref();
  }

  dispose() {
    clearInterval(this.sweepTimer);
    this.interviews.clear();
    this.acp.shutdown();
  }

  #sweep() {
    const now = Date.now();
    for (const [id, iv] of this.interviews) {
      if (now - iv.updatedAt > this.config.interviewTtlMs) this.remove(id);
    }
  }

  get(id) {
    const iv = this.interviews.get(id);
    if (!iv) throw new HttpError(404, '면접 세션을 찾을 수 없습니다.', 'NOT_FOUND');
    return iv;
  }

  async #withLock(iv, fn) {
    if (iv.busy) throw new HttpError(409, '이전 요청을 처리 중입니다.', 'BUSY');
    iv.busy = true;
    try {
      return await fn();
    } finally {
      iv.busy = false;
      iv.updatedAt = Date.now();
    }
  }

  /** 응답 형식과 시간 초과는 재시도하고, 프로세스 종료 시 사용자에게 수동 연결을 요청한다. */
  async #ask(iv, prompt, parse) {
    let lastErr;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        if (!iv.acpSessionId || iv.generation !== this.acp.generation) {
          iv.acpSessionId = await this.acp.newSession();
          iv.generation = this.acp.generation;
        }
        let text = await this.acp.prompt(iv.acpSessionId, prompt, this.config.promptTimeoutMs);
        try {
          return parse(extractJson(text));
        } catch (err) {
          if (!(err instanceof SchemaError)) throw err;
          this.log.warn(`[interview ${iv.id}] schema error, requesting repair: ${err.message}`);
          text = await this.acp.prompt(iv.acpSessionId, repairPrompt(err.message), this.config.promptTimeoutMs);
          return parse(extractJson(text));
        }
      } catch (err) {
        lastErr = err;
        this.log.warn(`[interview ${iv.id}] attempt ${attempt + 1} failed: ${err.code ?? err.name}`);
        if (err.code === 'KIRO_LOGIN_REQUIRED') {
          const failure = connectionFailure(err);
          throw new HttpError(503, failure.error, failure.code);
        }
        if (err instanceof AcpError && ['PROCESS_EXITED', 'NOT_RUNNING', 'SHUTDOWN'].includes(err.code)) {
          iv.acpSessionId = null;
          throw new HttpError(503, 'Kiro AI를 다시 연결한 후 재시도하세요.', 'KIRO_DISCONNECTED');
        }
        if (err instanceof AcpError && err.code === 'TIMEOUT') {
          iv.acpSessionId = null; // 새 세션으로 재시도
          continue;
        }
        if (err instanceof SchemaError) continue;
        break;
      }
    }
    if (lastErr instanceof AcpError && lastErr.code === 'TIMEOUT') {
      throw new HttpError(504, 'AI 응답 시간이 초과되었습니다. 다시 시도해 주세요.', 'KIRO_TIMEOUT');
    }
    throw new HttpError(502, 'AI 응답 처리에 실패했습니다. 다시 시도해 주세요.', 'KIRO_FAILED');
  }

  #publicQuestion(turn, total) {
    return {
      index: turn.index,
      total,
      type: turn.type,
      category: turn.category,
      question: turn.question,
      recommendedSec: turn.recommendedSec,
    };
  }

  async create(profile) {
    const id = crypto.randomUUID();
    const total = this.config.totalQuestions;
    const iv = {
      id,
      profile,
      total,
      turns: [],
      acpSessionId: null,
      faceDetection: profile.faceDetection,
      report: null,
      busy: false,
      updatedAt: Date.now(),
    };
    this.interviews.set(id, iv);
    try {
      return await this.#withLock(iv, async () => {
        const q = await this.#ask(iv, interviewerFirstPrompt(profile, total), (o) => parseQuestion(o));
        const turn = { index: 1, type: 'new', ...q, answer: null, critique: null };
        iv.turns.push(turn);
        return { id, question: this.#publicQuestion(turn, total) };
      });
    } catch (err) {
      this.remove(id);
      throw err;
    }
  }

  async submitAnswer(id, { index, transcript, inputMode, metrics }) {
    const iv = this.get(id);
    return this.#withLock(iv, async () => {
      if (iv.report) throw new HttpError(409, '이미 종료된 면접입니다.', 'FINISHED');
      const current = iv.turns.at(-1);
      if (!current || current.index !== index) throw new HttpError(409, '현재 문항 번호와 일치하지 않습니다.', 'INDEX_MISMATCH');
      if (current.answer) throw new HttpError(409, '이미 답변한 문항입니다.', 'ALREADY_ANSWERED');

      current.answer = { transcript, inputMode, metrics: buildAnswerMetrics(metrics, transcript, inputMode) };
      const previous = iv.turns.slice(0, -1);

      try {
        if (current.index >= iv.total) {
          const { critique } = await this.#ask(iv, criticOnlyPrompt(iv.profile, previous, current), (o) => ({ critique: parseCritique(o?.critique) }));
          current.critique = critique;
          return { done: true };
        }
        const { critique, next } = await this.#ask(iv, criticAndNextPrompt(iv.profile, previous, current, iv.total), parseCriticAndNext);
        current.critique = critique;
        const turn = { index: current.index + 1, ...next, answer: null, critique: null };
        iv.turns.push(turn);
        // 분석 결과는 면접 중 클라이언트에 보내지 않는다.
        return { done: false, question: this.#publicQuestion(turn, iv.total) };
      } catch (err) {
        current.answer = null; // 같은 답변으로 재시도할 수 있게 되돌린다.
        throw err;
      }
    });
  }

  async report(id, { faceDetection } = {}) {
    const iv = this.get(id);
    if (iv.report) return iv.report;
    if (faceDetection) iv.faceDetection = faceDetection;
    return this.#withLock(iv, async () => {
      // 마지막 문항에 답하지 않고 종료한 경우 그 문항은 제외한다.
      const answered = iv.turns.filter((t) => t.answer);
      if (!answered.length) throw new HttpError(400, '답변한 문항이 없어 평가할 수 없습니다.', 'NO_ANSWERS');

      const { measured, unmeasured } = summarizeMeasurements(answered, iv);
      const evaluation = await this.#ask(iv, evaluatorPrompt(iv.profile, answered, measured), (o) =>
        parseEvaluation(o, { questionCount: answered.length, unmeasured }),
      );

      iv.report = {
        profile: { company: iv.profile.company, role: iv.profile.role, difficulty: iv.profile.difficulty },
        ...evaluation,
        measured,
        transcript: answered.map((t) => ({
          index: t.index,
          type: t.type,
          category: t.category,
          question: t.question,
          recommendedSec: t.recommendedSec,
          answer: t.answer.transcript,
          inputMode: t.answer.inputMode,
          metrics: t.answer.metrics,
          critique: t.critique,
        })),
        disclaimer: '점수는 연습용 참고 지표이며 실제 채용 결과와 무관합니다.',
      };
      this.acp.closeSession(iv.acpSessionId).catch(() => {});
      return iv.report;
    });
  }

  remove(id) {
    const iv = this.interviews.get(id);
    if (!iv) return;
    this.interviews.delete(id);
    if (iv.acpSessionId) this.acp.closeSession(iv.acpSessionId).catch(() => {});
  }
}
