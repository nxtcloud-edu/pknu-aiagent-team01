import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { SpeechActivity, SPEECH_THRESHOLD_DB } from '../lib/media.js';
import { cancelSpeech, describeSttError, Recognizer, speak } from '../lib/speech.js';
import { FaceTracker } from '../lib/face.js';
import { START_SECONDS, startCountdown } from '../lib/answerCountdown.js';
import MediaControls, { useMediaControls } from '../MediaControls.jsx';

// 화면 상태: speaking(질문 재생) → ready(답변 대기) → recording(녹음 중) ⇄ replaying(다시 듣기, 타이머 정지)
//            → review(STT 실패 시 재녹음/텍스트 입력) → analyzing(분석 중) → 다음 질문 / 종료
const PHASE_LABEL = {
  speaking: '질문 중',
  ready: '답변 대기',
  recording: '답변 중',
  replaying: '질문 다시 듣는 중',
  finishing: '답변 정리 중',
  review: '답변 확인',
  analyzing: '분석 중',
  closing: '면접 종료',
  error: '오류',
};

const fmt = (ms) => {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

const Interviewer = lazy(() => import('../Interviewer.jsx'));

class SceneBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

export default function InterviewPage({ interview, session, difficulty, onFinish }) {
  const speech = useRef(null);
  const [voice, setVoice] = useState(session.mode === 'voice');
  const [answerVoice, setAnswerVoice] = useState(false);
  const { camera, mic } = useMediaControls(session.stream);
  const voiceReady = voice && mic.on;
  const [question, setQuestion] = useState(interview.question);
  const [phase, setPhase] = useState('speaking');
  const [elapsed, setElapsed] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(START_SECONDS);
  const [draft, setDraft] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(null);
  const [facePresent, setFacePresent] = useState(null);
  const [faceMissing, setFaceMissing] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [showCaption, setShowCaption] = useState(true);

  const videoRef = useRef(null);
  const textRef = useRef(null);
  const r = useRef({ elapsed: 0, timer: null, last: 0, speakToken: null, pending: null, metrics: null, answered: 0 });
  const mounted = useRef(true);

  // 측정 도구 (면접 동안 유지)
  const tools = useRef(null);
  if (!tools.current) {
    tools.current = {
      recognizer: session.mode === 'voice' ? new Recognizer({ onError: (e) => setNotice(`${describeSttError(e)} 답변 완료 후 다시 녹음하거나 직접 입력할 수 있습니다.`) }) : null,
      activity: session.mode === 'voice' && session.meter ? new SpeechActivity(session.meter) : null,
      face: null,
    };
  }

  useEffect(() => {
    mounted.current = true;
    const t = tools.current;
    if (videoRef.current && session.stream) videoRef.current.srcObject = session.stream;
    if (session.detector && session.cameraOk && !t.face) {
      t.face = new FaceTracker(session.detector, videoRef.current, (present, missing) => {
        setFacePresent(present);
        setFaceMissing(missing);
      });
      t.face.watch();
    }
    return () => {
      mounted.current = false;
      clearInterval(r.current.timer);
      cancelSpeech();
      t.recognizer?.abort();
      t.activity?.pause();
      t.face?.pause();
      t.face = null;
    };
  }, [session]);

  useEffect(() => {
    if (phase === 'ready') return startCountdown(setSecondsLeft);
    setSecondsLeft(START_SECONDS);
  }, [phase]);

  // 녹음 중 마이크 사용 표시
  useEffect(() => {
    if (phase !== 'recording' || !answerVoice || !mic.on || !session.meter) return setMicActive(false);
    const id = setInterval(() => setMicActive(session.meter.levelDb() > SPEECH_THRESHOLD_DB), 150);
    return () => clearInterval(id);
  }, [phase, answerVoice, mic.on, session.meter]);

  const startTimer = useCallback(() => {
    clearInterval(r.current.timer);
    r.current.last = performance.now();
    r.current.timer = setInterval(() => {
      const now = performance.now();
      r.current.elapsed += now - r.current.last;
      r.current.last = now;
      setElapsed(r.current.elapsed);
    }, 200);
  }, []);
  const stopTimer = useCallback(() => {
    if (!r.current.timer) return;
    clearInterval(r.current.timer);
    r.current.timer = null;
    r.current.elapsed += performance.now() - r.current.last;
    setElapsed(r.current.elapsed);
  }, []);

  // 문항별 입력 방식은 시작할 때 고정한다. 음소거 중에는 재생이 끝나도 인식을 재개하지 않는다.
  const paused = phase === 'recording' && answerVoice && !mic.on;
  useEffect(() => {
    if (phase !== 'recording') return;
    const t = tools.current;
    if (paused) {
      t.recognizer?.pause();
      t.activity?.pause();
      t.face?.watch();
      stopTimer();
      return;
    }
    if (answerVoice) {
      t.recognizer?.start();
      t.activity?.start();
    }
    t.face?.start();
    startTimer();
  }, [phase, answerVoice, paused, startTimer, stopTimer]);

  /** 질문을 읽고, 끝나면 then 실행. 새로 호출하면 이전 재생의 후속 동작은 무시된다. */
  const play = useCallback((text, then) => {
    const token = {};
    r.current.speakToken = token;
    cancelSpeech();
    speak(text, (event) => { speech.current = event; }).finally(() => {
      if (mounted.current && r.current.speakToken === token) then();
    });
  }, []);

  // 새 질문이 오면 재생 → 답변 대기
  useEffect(() => {
    r.current.elapsed = 0;
    setElapsed(0);
    setDraft('');
    setNotice('');
    setPhase('speaking');
    play(question.question, () => setPhase('ready'));
  }, [question, play]);

  const startAnswer = () => {
    const t = tools.current;
    r.current.elapsed = 0;
    setElapsed(0);
    setNotice('');
    setDraft('');
    setAnswerVoice(voiceReady);
    t.recognizer?.reset();
    t.activity?.reset();
    t.face?.reset();
    setPhase('recording');
    if (!voiceReady) setTimeout(() => textRef.current?.focus(), 0);
  };

  const pauseCapture = async () => {
    const t = tools.current;
    stopTimer();
    t.activity?.pause();
    t.face?.watch();
    if (t.recognizer) await t.recognizer.stop();
  };

  const replay = async () => {
    if (phase === 'recording') {
      // 질문 재생 중에는 녹음·타이머를 멈춰 TTS가 답변에 섞이지 않게 한다.
      setPhase('replaying');
      await pauseCapture();
      if (mounted.current) play(question.question, () => setPhase('recording'));
    } else if (phase === 'ready' || phase === 'speaking') {
      setPhase('speaking');
      play(question.question, () => setPhase('ready'));
    }
  };

  const collectMetrics = () => {
    const t = tools.current;
    return {
      durationSec: r.current.elapsed / 1000,
      ...(t.activity ? t.activity.result() : {}),
      facePresenceRatio: t.face?.ratio() ?? null,
    };
  };

  const submit = async (payload) => {
    r.current.pending = payload;
    setError(null);
    setPhase('analyzing');
    try {
      const res = await api.submitAnswer(interview.id, { index: question.index, ...payload });
      if (!mounted.current) return;
      r.current.answered = question.index;
      if (res.done) closeInterview(question.index);
      else setQuestion(res.question);
    } catch (err) {
      if (!mounted.current) return;
      setError(err.message);
      setPhase('error');
    }
  };

  const finishAnswer = async () => {
    if (phase !== 'recording') return;
    if (!answerVoice) {
      if (!draft.trim()) return setNotice('답변을 입력해 주세요.');
      await pauseCapture();
      if (!mounted.current) return;
      return submit({ transcript: draft.trim(), inputMode: 'text', metrics: collectMetrics() });
    }
    setPhase('finishing');
    await pauseCapture();
    if (!mounted.current) return;
    const transcript = tools.current.recognizer.text;
    const metrics = collectMetrics();
    if (!transcript) {
      // STT 실패: 재녹음 또는 텍스트 입력
      r.current.metrics = metrics;
      const fatal = tools.current.recognizer.fatal;
      setNotice(
        fatal
          ? `${describeSttError(fatal)} Chrome 브라우저를 권장합니다. 답변을 직접 입력하거나 남은 문항을 텍스트로 진행할 수 있습니다.`
          : '음성이 인식되지 않았습니다. 다시 녹음하거나 답변을 직접 입력해 주세요.',
      );
      setPhase('review');
      return;
    }
    submit({ transcript, inputMode: 'voice', metrics });
  };

  const closeInterview = (count) => {
    setPhase('closing');
    setTimeout(() => {
      if (mounted.current) onFinish(count);
    }, 700);
  };

  const endInterview = async () => {
    if (!window.confirm('면접을 종료할까요? 지금까지 답변한 문항으로 평가합니다.')) return;
    cancelSpeech();
    r.current.speakToken = null;
    await pauseCapture();
    closeInterview(r.current.answered);
  };

  const recommendedMs = question.recommendedSec * 1000;
  const over = elapsed > recommendedMs;
  const progress = Math.min(100, (elapsed / recommendedMs) * 100);
  const interviewerTalking = phase === 'speaking' || phase === 'replaying';
  const impatient = phase === 'ready' && secondsLeft === 0;
  const busy = phase === 'analyzing' || phase === 'finishing' || phase === 'closing';

  return (
    <main className="room">
      <header className="room-header">
        <span className="room-title">AI 면접실</span>
        <span className="room-status">
          문항 {question.index} / {question.total} · {paused ? '일시 정지' : PHASE_LABEL[phase]}
          {question.type === 'followup' && <em className="tag">꼬리질문</em>}
        </span>
      </header>

      <section className="tiles">
        <div className={`tile interviewer ${interviewerTalking ? 'talking' : ''} ${busy ? 'thinking' : ''}`}>
          <SceneBoundary fallback={<div className="avatar">AI</div>}>
            <Suspense fallback={<div className="avatar">AI</div>}>
              <Interviewer speech={speech} phase={phase} pressure={difficulty === 'pressure'} impatient={impatient}
                puzzled={camera.on && faceMissing && phase !== 'closing'} />
            </Suspense>
          </SceneBoundary>
          {phase === 'ready' && (
            <div className={`start-clock ${impatient ? 'late' : secondsLeft <= 3 ? 'urgent' : ''}`}>
              <div className="clock-dial" role="timer" aria-label="답변 시작까지 남은 시간">
                <svg viewBox="0 0 44 44" aria-hidden="true">
                  <circle cx="22" cy="22" r="19" opacity=".22" />
                  <circle cx="22" cy="22" r="19" pathLength="100" strokeDasharray="100"
                    strokeDashoffset={100 * (1 - secondsLeft / START_SECONDS)} />
                </svg>
                {secondsLeft}<small>초</small>
              </div>
              <strong role="status">{impatient ? '답변을 시작해 주세요' : '답변 시작까지'}</strong>
            </div>
          )}
          <div className="speaker-label">
            <strong>AI 면접관</strong>
            <span>{phase === 'closing' ? '수고하셨습니다' : interviewerTalking ? '질문하는 중…' : busy ? '답변을 검토하는 중…' : phase === 'recording' && !paused && answerVoice ? '듣고 있습니다' : '답변을 기다리는 중'}</span>
          </div>
        </div>
        <div className="tile me">
          <div className="self-video">
            <video ref={videoRef} autoPlay playsInline muted />
            {!camera.on && <div className="video-overlay">카메라 꺼짐</div>}
            {camera.on && facePresent === false && <span className="face-badge off">얼굴이 보이지 않음</span>}
          </div>
          <div className="self-controls">
            <span>나</span>
            <MediaControls camera={camera} mic={mic} />
          </div>
        </div>
      </section>

      {showCaption && <div className="caption">{question.question}</div>}

      {phase === 'finishing' && (
        <div className="analyzing">
          <span className="spinner" /> 음성 인식 결과를 정리하고 있습니다…
        </div>
      )}

      {phase === 'analyzing' && (
        <div className="analyzing">
          <span className="spinner" /> 답변을 분석하고 다음 질문을 준비하고 있습니다…
        </div>
      )}

      {phase === 'error' && (
        <div className="room-alert">
          <span>{error}</span>
          <button className="btn primary sm" type="button" onClick={() => submit(r.current.pending)}>다시 시도</button>
        </div>
      )}

      {phase === 'review' && (
        <div className="review">
          <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} placeholder="답변을 직접 입력하세요" />
          <div className="review-actions">
            {voice && <button
              className="btn ghost light"
              type="button"
              onClick={() => {
                setVoice(false);
                setNotice('남은 문항은 텍스트로 답변합니다. 음성 전달 지표는 음성으로 답한 문항만 반영됩니다.');
              }}
            >
              ⌨ 남은 문항 텍스트로 진행
            </button>}
            {voice && <button className="btn ghost light" type="button" disabled={!mic.on} onClick={startAnswer}>🎙 다시 녹음</button>}
            <button
              className="btn primary"
              type="button"
              disabled={!draft.trim()}
              onClick={() => submit({ transcript: draft.trim(), inputMode: 'text', metrics: r.current.metrics })}
            >
              입력한 답변 제출
            </button>
          </div>
        </div>
      )}

      {phase === 'recording' && !answerVoice && (
        <div className="review">
          <textarea ref={textRef} value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} placeholder="답변을 입력하세요" />
        </div>
      )}

      {notice && <p className="room-notice">{notice}</p>}
      {paused && <p className="room-notice" role="status">답변을 잠시 멈췄습니다. 마이크를 켜면 이어서 말할 수 있습니다.</p>}

      <section className="control-bar">
        <span className={`mic ${phase === 'recording' && answerVoice && mic.on ? 'live' : ''} ${micActive ? 'active' : ''}`}>
          ● {!mic.on ? '마이크 꺼짐' : phase === 'recording' ? (answerVoice ? '마이크 사용 중' : '텍스트 모드') : voice ? '마이크 대기' : '텍스트 모드'}
        </span>

        <div className="timer">
          <span className={over ? 'over' : ''}>
            {phase === 'recording' || phase === 'replaying'
              ? `${fmt(elapsed)} / ${fmt(recommendedMs)}`
              : `권장 답변 시간 ${fmt(recommendedMs)}`}
          </span>
          <div className="progress">
            <div className={`progress-fill ${over ? 'over' : ''}`} style={{ width: `${progress}%` }} />
          </div>
          {phase === 'recording' && (over
            ? <small className="over">권장 시간을 넘었습니다. 답변을 마무리해 주세요.</small>
            : <small>남은 권장 시간 {fmt(Math.ceil((recommendedMs - elapsed) / 1000) * 1000)}</small>)}
        </div>

        <div className="main-action">
          {phase === 'ready' && (
            <button className="btn primary" type="button" onClick={startAnswer}>{voiceReady ? '🎙 답변 시작' : '답변 작성 시작'}</button>
          )}
          {phase === 'recording' && (
            <button className="btn primary" type="button" onClick={finishAnswer}>답변 완료</button>
          )}
          {(phase === 'speaking' || phase === 'replaying') && <button className="btn primary" type="button" disabled>질문 재생 중</button>}
          {busy && <button className="btn primary" type="button" disabled>{PHASE_LABEL[phase]}</button>}
        </div>
      </section>

      <nav className="room-links">
        <button type="button" onClick={() => setShowCaption((v) => !v)}>자막 {showCaption ? '끄기' : '켜기'}</button>
        <span>/</span>
        <button type="button" onClick={replay} disabled={!['ready', 'speaking', 'recording'].includes(phase)}>질문 다시 듣기</button>
        <span>/</span>
        <button type="button" onClick={endInterview} disabled={busy}>면접 종료</button>
      </nav>
    </main>
  );
}
