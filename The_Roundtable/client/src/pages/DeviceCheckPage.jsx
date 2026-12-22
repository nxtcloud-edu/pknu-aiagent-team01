import { useCallback, useEffect, useRef, useState } from 'react';
import { acquireMedia, AudioMeter, stopStream, SPEECH_THRESHOLD_DB } from '../lib/media.js';
import { cancelSpeech, describeSttError, hasKoreanVoice, speak, sttSupported, testRecognition, ttsSupported } from '../lib/speech.js';
import { FaceTracker, loadFaceDetector } from '../lib/face.js';
import MediaControls, { useMediaControls } from '../MediaControls.jsx';

function Status({ ok, pending, label, detail }) {
  const cls = pending ? 'pending' : ok ? 'ok' : 'fail';
  return (
    <li className={`status ${cls}`}>
      <span className="dot" />
      <strong>{label}</strong>
      <span>{detail}</span>
    </li>
  );
}

function deviceStatus(device, error, offLabel) {
  if (!device.available) return error || '연결 끊김';
  return device.on ? '정상' : offLabel;
}

export default function DeviceCheckPage({ creation, onRetryCreation, onBack, onStart }) {
  const videoRef = useRef(null);
  const handedOver = useRef(false);
  const current = useRef({ stream: null, meter: null });
  const disabledTracks = useRef([]);
  const [attempt, setAttempt] = useState(0);
  const [media, setMedia] = useState(null); // acquireMedia 결과
  const [level, setLevel] = useState(-100);
  const [face, setFace] = useState({ status: 'loading', detector: null, present: null });
  const [koVoice, setKoVoice] = useState(null);
  const [textMode, setTextMode] = useState(false);
  const [sttTest, setSttTest] = useState({ status: 'idle' }); // idle | running | ok | fail
  const sttController = useRef(null);
  const { camera, mic } = useMediaControls(media?.stream);

  const runSttTest = async () => {
    if (!mic.on) return;
    const controller = new AbortController();
    sttController.current = controller;
    setSttTest({ status: 'running' });
    const r = await testRecognition(5000, controller.signal);
    if (controller.signal.aborted) return;
    sttController.current = null;
    if (r.ok) return setSttTest({ status: 'ok', text: r.text });
    setSttTest({ status: 'fail', error: r.error });
    if (r.error !== 'empty') setTextMode(true);
  };
  const stt = sttSupported();
  const tts = ttsSupported();

  useEffect(() => {
    if (!mic.on) setSttTest({ status: 'idle' });
    return () => sttController.current?.abort();
  }, [mic.on, media]);

  const release = useCallback(() => {
    current.current.meter?.close();
    stopStream(current.current.stream);
    current.current = { stream: null, meter: null };
  }, []);

  // 장치 권한 요청
  useEffect(() => {
    let cancelled = false;
    setMedia(null);
    acquireMedia().then((m) => {
      if (cancelled) return stopStream(m.stream);
      for (const track of m.stream?.getTracks() ?? []) {
        if (disabledTracks.current.includes(track.kind)) track.enabled = false;
      }
      let meter = null;
      if (m.micOk) {
        try {
          meter = new AudioMeter(m.stream);
        } catch {
          meter = null;
        }
      }
      current.current = { stream: m.stream, meter };
      setMedia({ ...m, meter });
    });
    return () => {
      cancelled = true;
      if (!handedOver.current) release();
    };
  }, [attempt, release]);

  useEffect(() => {
    hasKoreanVoice().then(setKoVoice);
  }, []);

  // 미리보기 연결
  useEffect(() => {
    if (videoRef.current && media?.stream) videoRef.current.srcObject = media.stream;
  }, [media]);

  // 마이크 입력 수준
  useEffect(() => {
    if (!media?.meter || !mic.on) return;
    media.meter.resume();
    let raf;
    const tick = () => {
      setLevel(media.meter.levelDb());
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [media, mic.on]);

  // 얼굴 검출 준비 (카메라 사용 시)
  useEffect(() => {
    if (!media) return;
    if (!media.cameraOk) {
      setFace({ status: 'denied', detector: null, present: null });
      return;
    }
    let tracker;
    let cancelled = false;
    setFace((f) => ({ ...f, status: 'loading' }));
    loadFaceDetector()
      .then((detector) => {
        if (cancelled) return;
        setFace({ status: 'supported', detector, present: null });
        tracker = new FaceTracker(detector, videoRef.current, (present) => setFace((f) => ({ ...f, present })));
        tracker.watch();
      })
      .catch(() => !cancelled && setFace({ status: 'unsupported', detector: null, present: null }));
    return () => {
      cancelled = true;
      tracker?.pause();
    };
  }, [media]);

  useEffect(() => () => cancelSpeech(), []);

  const voiceAvailable = Boolean(mic.available && media?.meter && stt);
  const preferVoice = voiceAvailable && !textMode;
  const mode = preferVoice && mic.on ? 'voice' : 'text';
  const levelPct = Math.min(100, Math.max(0, ((level + 70) / 60) * 100));
  const speaking = level > SPEECH_THRESHOLD_DB;

  const start = async () => {
    await media.meter?.resume();
    handedOver.current = true;
    onStart({
      stream: media.stream,
      meter: media.meter,
      cameraOk: camera.available,
      mode: preferVoice ? 'voice' : 'text',
      detector: face.detector,
      faceStatus: face.status,
    });
  };

  const retryDevices = () => {
    disabledTracks.current = media.stream?.getTracks().filter((track) => !track.enabled).map((track) => track.kind) ?? [];
    release();
    setAttempt((a) => a + 1);
  };

  return (
    <main className="page">
      <h1>카메라·마이크 점검</h1>
      <p className="lead">면접 전에 화면과 소리가 잘 잡히는지 확인하세요. 실제 화상 면접처럼 얼굴이 화면 가운데에 오도록 앉아 주세요.</p>

      <div className="device-grid">
        <section className="card preview">
          <div className="video-frame">
            <video ref={videoRef} autoPlay playsInline muted />
            {!media && <div className="video-overlay">장치 권한을 요청하는 중…</div>}
            {media && !camera.on && (
              <div className="video-overlay">{camera.available ? '카메라 꺼짐' : media.cameraError || '카메라 연결 끊김'}</div>
            )}
            {camera.on && face.status === 'supported' && face.present !== null && (
              <span className={`face-badge ${face.present ? 'on' : 'off'}`}>{face.present ? '얼굴 감지됨' : '얼굴이 보이지 않음'}</span>
            )}
            {media && <MediaControls camera={camera} mic={mic} />}
          </div>
          <div className="meter">
            <span>마이크 입력</span>
            <div className="meter-bar">
              <div className={`meter-fill ${speaking ? 'speaking' : ''}`} style={{ width: `${mic.on && media?.meter ? levelPct : 0}%` }} />
            </div>
            <small>{!mic.on && mic.available ? '음소거' : media?.meter && mic.on ? (speaking ? '음성 감지' : '말해 보세요') : '미사용'}</small>
          </div>
        </section>

        <section className="card checks">
          <h2>점검 결과</h2>
          <ul className="status-list">
            <Status pending={!media} ok={camera.on} label="카메라" detail={media ? deviceStatus(camera, media.cameraError, '꺼짐') : '확인 중'} />
            <Status pending={!media} ok={mic.on} label="마이크" detail={media ? deviceStatus(mic, media.micError, '음소거') : '확인 중'} />
            <Status
              pending={stt && (sttTest.status === 'idle' || sttTest.status === 'running')}
              ok={stt && sttTest.status === 'ok'}
              label="음성 인식(STT)"
              detail={
                media && !mic.available ? '마이크 사용 불가' : !mic.on && media ? '마이크를 켜면 테스트할 수 있습니다' : !stt
                  ? '이 브라우저는 지원하지 않음 · Chrome 권장'
                  : {
                      idle: '아래 “음성 인식 테스트”로 확인하세요',
                      running: '“안녕하세요”라고 말해 보세요 (5초)',
                      ok: `인식됨: “${sttTest.text}”`,
                      fail: sttTest.error === 'empty' ? '인식된 말이 없음 · 다시 테스트해 보세요' : describeSttError(sttTest.error),
                    }[sttTest.status]
              }
            />
            <Status
              pending={koVoice === null}
              ok={tts && koVoice}
              label="질문 음성(TTS)"
              detail={!tts ? '지원하지 않음 · 질문을 자막으로만 표시' : koVoice === null ? '확인 중' : koVoice ? '한국어 음성 사용 가능' : '한국어 음성 없음 · 기본 음성 사용'}
            />
            <Status
              pending={face.status === 'loading'}
              ok={camera.on && face.status === 'supported'}
              label="얼굴 검출"
              detail={media && !camera.on ? '카메라 꺼짐 · 측정 중지' : {
                loading: '준비 중', supported: '사용 가능', unsupported: '불러오지 못함 · 미측정으로 기록',
              }[face.status]}
            />
          </ul>

          <div className="inline-actions">
            {stt && mic.available && (
              <button className="btn ghost" type="button" disabled={!mic.on || sttTest.status === 'running'} onClick={runSttTest}>
                🎙 음성 인식 테스트
              </button>
            )}
            {tts && (
              <button className="btn ghost" type="button" onClick={() => speak('안녕하세요. 면접관 음성이 잘 들리시나요?')}>
                ▶ 스피커 테스트
              </button>
            )}
            {media && (!camera.available || !mic.available) && (
              <button className="btn ghost" type="button" onClick={retryDevices}>
                ↻ 권한 다시 요청
              </button>
            )}
          </div>

          {media && (!camera.available || !mic.available) && (
            <p className="hint">
              브라우저 주소창 왼쪽의 사이트 설정에서 카메라·마이크를 허용한 뒤 “권한 다시 요청”을 누르세요.
              {!camera.available && ' 카메라 없이도 진행할 수 있으며, 화면 내 행동은 미측정으로 기록됩니다.'}
            </p>
          )}

          {sttTest.status === 'fail' && sttTest.error !== 'empty' && (
            <p className="hint">
              이 브라우저에서는 음성 인식이 동작하지 않습니다. 웨일·Electron 등 일부 Chromium 기반 브라우저는 Chrome의 음성 인식 서비스를 쓸 수 없습니다.
              Chrome에서 다시 열거나 텍스트 모드로 진행하세요.
            </p>
          )}

          <div className={`mode-box ${mode}`}>
            <strong>{mode === 'voice' ? '🎙 음성 답변 모드' : '⌨ 텍스트 대체 모드'}</strong>
            <span>
              {mode === 'voice'
                ? '질문을 듣고 “답변 시작”을 누른 뒤 말로 답합니다.'
                : preferVoice ? '마이크가 꺼져 있어 키보드로 답변합니다. 답변 시작 전에 마이크를 켜면 음성으로 답변할 수 있습니다.'
                : voiceAvailable
                  ? '키보드로 답변을 입력합니다. 음성 전달 지표는 미측정으로 기록됩니다.'
                  : '마이크 또는 음성 인식을 사용할 수 없어 키보드로 답변을 입력합니다. 음성 전달 지표는 미측정으로 기록됩니다.'}
            </span>
            {voiceAvailable && (
              <label className="toggle">
                <input type="checkbox" checked={textMode} onChange={(e) => setTextMode(e.target.checked)} /> 텍스트로 답변하기
              </label>
            )}
          </div>

          <p className="privacy">
            영상은 이 브라우저 안에서 얼굴 유무 확인에만 쓰이고 저장하거나 전송하지 않습니다. 음성 답변은 Chrome 음성 인식 서비스(Google)로 전송되어 텍스트로 바뀌며,
            그 텍스트와 측정 수치만 AI 면접관(Kiro)에 전달됩니다.
          </p>
        </section>
      </div>

      <div className="footer-actions">
        <button className="btn ghost" type="button" onClick={onBack}>
          ← 지원 정보 수정
        </button>
        <div className="start-area">
          {creation.status === 'loading' && <span className="muted"><span className="spinner" /> 맞춤 질문을 준비하는 중…</span>}
          {creation.status === 'error' && (
            <span className="error-text">
              질문 생성 실패: {creation.error}{' '}
              <button className="btn link" type="button" onClick={onRetryCreation}>
                다시 시도
              </button>
            </span>
          )}
          {creation.status === 'ready' && <span className="ok-text">✓ 질문 준비 완료</span>}
          <button className="btn primary" type="button" disabled={!media || creation.status !== 'ready'} onClick={start}>
            면접 시작
          </button>
        </div>
      </div>
    </main>
  );
}
