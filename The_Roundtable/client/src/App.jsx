import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { stopStream } from './lib/media.js';
import { cancelSpeech } from './lib/speech.js';
import SetupPage from './pages/SetupPage.jsx';
import DeviceCheckPage from './pages/DeviceCheckPage.jsx';
import InterviewPage from './pages/InterviewPage.jsx';
import ReportPage from './pages/ReportPage.jsx';

const STEPS = [
  ['setup', '지원 정보'],
  ['device', '장치 점검'],
  ['interview', '화상 면접'],
  ['report', '평가 보고서'],
];

export default function App() {
  const [step, setStep] = useState('setup');
  const [kiro, setKiro] = useState('checking');
  const [kiroError, setKiroError] = useState('');
  useEffect(() => {
    let active = true;
    const disconnected = () => setKiro('offline');
    window.addEventListener('kiro-disconnected', disconnected);
    api.health().then(
      (data) => active && setKiro(data?.kiroConnected ? 'connected' : 'offline'),
      () => active && disconnected(),
    );
    return () => {
      active = false;
      window.removeEventListener('kiro-disconnected', disconnected);
    };
  }, []);

  const connectKiro = async () => {
    setKiroError('');
    setKiro('connecting');
    try {
      const result = await api.connectKiro();
      if (!result?.kiroConnected) throw new Error('Kiro 연결 상태를 확인할 수 없습니다.');
      setKiro('connected');
    } catch (err) {
      setKiro('offline');
      setKiroError(err.message);
    }
  };
  const [profile, setProfile] = useState(null);
  // 첫 질문은 장치 점검과 동시에 준비 단계에서 생성한다.
  const [creation, setCreation] = useState({ status: 'idle' });
  const [session, setSession] = useState(null); // { media, meter, mode, detector, faceStatus }
  const creationSeq = useRef(0);
  const mediaRef = useRef(null);
  const interviewIdRef = useRef(null);

  const releaseMedia = useCallback(() => {
    cancelSpeech();
    mediaRef.current?.meter?.close();
    stopStream(mediaRef.current?.stream);
    mediaRef.current = null;
  }, []);

  // 탭을 닫거나 새로고침하면 카메라·마이크를 끄고 서버 세션을 정리한다.
  useEffect(() => {
    const onUnload = () => {
      releaseMedia();
      if (interviewIdRef.current) api.remove(interviewIdRef.current);
    };
    window.addEventListener('pagehide', onUnload);
    return () => {
      window.removeEventListener('pagehide', onUnload);
      releaseMedia();
    };
  }, [releaseMedia]);

  const createInterview = useCallback((p) => {
    const seq = ++creationSeq.current;
    setCreation({ status: 'loading' });
    api
      .createInterview(p)
      .then((data) => {
        if (seq !== creationSeq.current) return api.remove(data.id);
        interviewIdRef.current = data.id;
        setCreation({ status: 'ready', data });
      })
      .catch((err) => seq === creationSeq.current && setCreation({ status: 'error', error: err.message }));
  }, []);

  const discardInterview = () => {
    creationSeq.current++;
    if (interviewIdRef.current) api.remove(interviewIdRef.current);
    interviewIdRef.current = null;
    setCreation({ status: 'idle' });
  };

  const handleSetup = (p) => {
    setProfile(p);
    createInterview(p);
    setStep('device');
  };

  const handleBackToSetup = () => {
    releaseMedia();
    discardInterview();
    setStep('setup');
  };

  const handleStart = (s) => {
    mediaRef.current = s;
    setSession(s);
    setStep('interview');
  };

  const handleFinish = (answeredCount) => {
    releaseMedia();
    if (answeredCount === 0) {
      discardInterview();
      setSession(null);
      setStep('setup');
      return;
    }
    setStep('report');
  };

  const handleRestart = () => {
    discardInterview();
    setSession(null);
    setStep('setup');
  };

  return (
    <div className={`app step-${step}`}>
      {step !== 'interview' && (
        <header className="topbar">
          <div className="brand">
            <span className="brand-mark">◎</span> The Roundtable
            <small>AI 압박면접</small>
          </div>
          <ol className="stepper">
            {STEPS.map(([key, label], i) => (
              <li key={key} className={key === step ? 'active' : STEPS.findIndex(([k]) => k === step) > i ? 'done' : ''}>
                <span>{i + 1}</span> {label}
              </li>
            ))}
          </ol>
        </header>
      )}

      {(step === 'setup' || kiro !== 'connected') && (
        <div className="kiro-bar" role="status">
          <span>{kiroError || ({
            checking: 'Kiro AI 상태 확인 중…',
            offline: '면접을 시작하려면 Kiro AI를 연결하세요.',
            connecting: 'Kiro 로그인과 면접 세션을 확인하고 있습니다…',
            connected: 'Kiro AI 연결됨',
          })[kiro]}</span>
          {kiro === 'offline' && (
            <button className="btn primary sm" onClick={connectKiro}>
              {kiroError ? '다시 연결' : 'Kiro AI 연결'}
            </button>
          )}
        </div>
      )}
      {step === 'setup' && <SetupPage initial={profile} connected={kiro === 'connected'} onSubmit={handleSetup} />}
      {step === 'device' && (
        <DeviceCheckPage
          creation={creation}
          onRetryCreation={() => createInterview(profile)}
          onBack={handleBackToSetup}
          onStart={handleStart}
        />
      )}
      {step === 'interview' && creation.data && (
        <InterviewPage interview={creation.data} session={session} difficulty={profile.difficulty} onFinish={handleFinish} />
      )}
      {step === 'report' && creation.data && (
        <ReportPage interviewId={creation.data.id} faceStatus={session?.faceStatus} onRestart={handleRestart} />
      )}
    </div>
  );
}
