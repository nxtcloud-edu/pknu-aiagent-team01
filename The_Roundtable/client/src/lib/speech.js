// 브라우저 내장 Web Speech API 래퍼 (TTS: speechSynthesis, STT: SpeechRecognition).
// Chrome의 SpeechRecognition은 음성을 Google 서버로 보내 인식한다. 영상은 전송하지 않는다.

const SR = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

export const sttSupported = () => Boolean(SR);
export const ttsSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

let voicePromise = null;
function koreanVoice() {
  if (!voicePromise) {
    voicePromise = new Promise((resolve) => {
      const pick = () => {
        const voices = speechSynthesis.getVoices();
        if (!voices.length) return null;
        return voices.find((v) => v.lang === 'ko-KR' && /google/i.test(v.name)) ?? voices.find((v) => v.lang?.startsWith('ko')) ?? null;
      };
      const now = pick();
      if (now || speechSynthesis.getVoices().length) return resolve(now);
      const done = () => resolve(pick());
      speechSynthesis.addEventListener('voiceschanged', done, { once: true });
      setTimeout(done, 1500);
    });
  }
  return voicePromise;
}

export const hasKoreanVoice = async () => ttsSupported() && Boolean(await koreanVoice());

/**
 * 텍스트를 읽고 끝나면 resolve. Chrome은 긴 발화를 중간에 끊는 문제가 있어 문장 단위로 나눠 읽는다.
 * onend가 오지 않는 경우를 대비해 문장 길이에 비례한 안전 타임아웃을 둔다.
 */
let generation = 0;
let stopChunk;

export async function speak(text, onSpeech) {
  if (!ttsSupported() || !text) return;
  cancelSpeech();
  const current = generation;
  const voice = await koreanVoice();
  const chunks = text.match(/[^.?!。]+[.?!。]*/g)?.map((s) => s.trim()).filter(Boolean) ?? [text];
  for (const chunk of chunks) {
    if (generation !== current) return;
    const ok = await new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(chunk);
      u.lang = 'ko-KR';
      if (voice) u.voice = voice;
      u.rate = 1.02;
      const finish = (ok) => {
        clearTimeout(timer);
        u.onstart = u.onboundary = u.onend = u.onerror = u.onpause = u.onresume = null;
        stopChunk = null;
        onSpeech?.(null);
        resolve(ok);
      };
      stopChunk = () => finish(false);
      const timer = setTimeout(cancelSpeech, 4000 + chunk.length * 220);
      u.onstart = u.onresume = u.onboundary = (event) => {
        onSpeech?.({ text: chunk, index: event.charIndex || 0, start: performance.now() });
      };
      u.onpause = () => onSpeech?.(null);
      u.onend = () => finish(true);
      u.onerror = (e) => finish(e.error !== 'interrupted' && e.error !== 'canceled');
      speechSynthesis.speak(u);
    });
    if (!ok) return; // 취소됨
  }
}

export function cancelSpeech() {
  generation++;
  stopChunk?.();
  if (ttsSupported()) speechSynthesis.cancel();
}

/**
 * 연속 음성 인식. Chrome은 침묵이 이어지면 세션을 스스로 끝내므로 녹음 중에는 자동으로 다시 시작한다.
 * pause/resume 사이에도 지금까지 인식한 텍스트는 유지된다.
 */
export class Recognizer {
  constructor({ onError } = {}) {
    this.onError = onError;
    this.committed = [];
    this.sessionText = '';
    this.active = false;
    this.rec = null;
    this.endWaiters = [];
    this.fatal = null;
    this.quickEnds = 0;
    this.resultCount = 0;
  }

  get text() {
    return [...this.committed, this.sessionText].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  }

  reset() {
    this.committed = [];
    this.sessionText = '';
    this.fatal = null;
    this.quickEnds = 0;
    this.resultCount = 0;
  }

  #fail(code) {
    this.fatal = code;
    this.active = false;
    this.onError?.(code);
  }

  start() {
    if (!SR || this.active) return;
    this.active = true;
    this.#spawn();
  }

  #spawn() {
    const rec = new SR();
    rec.lang = 'ko-KR';
    rec.continuous = true;
    rec.interimResults = true;
    const startedAt = performance.now();
    let gotResult = false;
    rec.onresult = (e) => {
      gotResult = true;
      this.resultCount += 1;
      this.quickEnds = 0;
      let s = '';
      for (let i = 0; i < e.results.length; i++) s += e.results[i][0].transcript;
      this.sessionText = s.trim();
    };
    rec.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      this.#fail(e.error);
    };
    rec.onend = () => {
      if (this.sessionText) this.committed.push(this.sessionText);
      this.sessionText = '';
      if (this.rec === rec) this.rec = null;
      // 오류 없이 결과도 없이 곧바로 끝나는 세션이 반복되면 이 브라우저의 음성 인식 서비스가 동작하지 않는 것으로 본다.
      if (this.active && !gotResult && performance.now() - startedAt < 1500) {
        this.quickEnds += 1;
        if (this.quickEnds >= 3) this.#fail('no-service');
      }
      if (this.active) {
        setTimeout(() => this.active && !this.rec && this.#spawn(), 150);
      } else {
        this.endWaiters.splice(0).forEach((fn) => fn());
      }
    };
    this.rec = rec;
    try {
      rec.start();
    } catch (err) {
      this.rec = null;
      this.#fail('start-failed');
    }
  }

  /** 인식을 멈추고 마지막 결과가 확정될 때까지 기다린다. */
  stop() {
    this.active = false;
    if (!this.rec) return Promise.resolve(this.text);
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.rec?.abort();
        resolve(this.text);
      }, 2000);
      this.endWaiters.push(() => {
        clearTimeout(timer);
        resolve(this.text);
      });
      try {
        this.rec.stop();
      } catch {
        clearTimeout(timer);
        resolve(this.text);
      }
    });
  }

  abort() {
    this.active = false;
    const rec = this.rec;
    this.rec = null;
    if (rec) rec.onend = rec.onresult = rec.onerror = null;
    try {
      rec?.abort();
    } catch {
      /* 무시 */
    }
    this.endWaiters.splice(0).forEach((fn) => fn());
  }

  // 음소거 전까지 인식된 답변만 남긴다. Web Speech는 미디어 트랙과 별도로 마이크를 연다.
  pause() {
    this.abort();
    if (this.sessionText) this.committed.push(this.sessionText);
    this.sessionText = '';
  }
}

const STT_ERRORS = {
  network: '음성 인식 서버에 연결하지 못했습니다. 이 브라우저가 음성 인식 서비스를 지원하지 않거나 네트워크에서 차단된 경우입니다.',
  'no-service': '이 브라우저의 음성 인식 서비스가 응답하지 않습니다.',
  'not-allowed': '음성 인식 권한이 거부되었습니다.',
  'service-not-allowed': '이 브라우저에서 음성 인식 서비스 사용이 허용되지 않았습니다.',
  'audio-capture': '음성 인식이 마이크를 사용하지 못했습니다.',
  'language-not-supported': '한국어 음성 인식을 지원하지 않습니다.',
  'start-failed': '음성 인식을 시작하지 못했습니다.',
};

export function describeSttError(code) {
  return STT_ERRORS[code] ?? `음성 인식 오류(${code})`;
}

/** 장치 점검용: durationMs 동안 인식해 보고 결과 텍스트 또는 오류 코드를 돌려준다. */
export async function testRecognition(durationMs = 5000, signal) {
  if (!SR) return { ok: false, error: 'unsupported' };
  let error = null;
  const rec = new Recognizer({ onError: (e) => (error = e) });
  const cancel = () => rec.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  rec.start();
  const started = performance.now();
  while (performance.now() - started < durationMs && !error && !signal?.aborted) {
    await new Promise((r) => setTimeout(r, 200));
  }
  const text = await rec.stop();
  signal?.removeEventListener('abort', cancel);
  if (error) return { ok: false, error, text };
  return { ok: Boolean(text), error: text ? null : 'empty', text };
}
