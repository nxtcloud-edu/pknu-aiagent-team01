import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';

const providers = { google: 'Google', github: 'GitHub', builder: 'AWS Builder ID' };
const waiting = ['starting', 'pending', 'connecting'];

export default function KiroLogin({ children }) {
  const [login, setLogin] = useState({ state: 'checking' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const channel = useRef(null);
  const pending = waiting.includes(login.state);

  useEffect(() => {
    const onExpired = () => {
      setLogin({ state: 'offline' });
      setError('세션이 만료되었습니다. 다시 로그인하세요.');
    };
    // 같은 브라우저의 다른 탭에 이전 사용자의 지원 정보나 카메라가 남지 않도록 한다.
    if (typeof BroadcastChannel === 'function') {
      channel.current = new BroadcastChannel('roundtable-session');
      channel.current.onmessage = onExpired;
    }
    window.addEventListener('kiro-disconnected', onExpired);
    return () => {
      window.removeEventListener('kiro-disconnected', onExpired);
      channel.current?.close();
    };
  }, []);

  useEffect(() => {
    if (busy || (!pending && !['connected', 'checking'].includes(login.state))) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const result = await api.loginStatus();
        if (!active) return;
        if (result?.state === 'offline' && pending) setError('인증 시간이 지났거나 쿠키를 사용할 수 없습니다. 다시 시도하세요.');
        else setError('');
        setLogin(result ?? { state: 'offline' });
      } catch (err) {
        if (!active) return;
        setError(err.message);
        setLogin(login.state === 'checking' ? { state: 'offline' } : { ...login });
      }
    }, login.state === 'checking' ? 0 : pending ? 2000 : 30000);
    return () => { active = false; clearTimeout(timer); };
  }, [login, pending, busy]);

  async function changeLogin(provider) {
    setError('');
    setBusy(true);
    try {
      if (provider) {
        setLogin(await api.connectKiro(provider));
      } else {
        await api.logout();
        setLogin({ state: 'offline' });
        channel.current?.postMessage('logout');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (login.state === 'connected') {
    return (
      <>
        <div className="kiro-bar">
          <span>Kiro 연결됨 · {providers[login.provider]}</span>
          {error && <span className="error-text" role="alert">{error}</span>}
          <button className="btn ghost sm" disabled={busy} onClick={() => changeLogin(null)}>로그아웃</button>
        </div>
        {children}
      </>
    );
  }

  return (
    <main className="login-page">
      <div className="brand"><span className="brand-mark">◎</span> The Roundtable</div>
      <section className="card login-card" aria-live="polite">
        <h1>내 Kiro 계정으로 면접 시작</h1>
        {login.state === 'checking' ? <p>로그인 상태 확인 중…</p> : pending ? (
          <>
            {login.state === 'pending' && login.challenge ? (
              <>
                <p>{providers[login.provider]} 계정으로 새 탭에서 아래 코드를 확인하고 승인하세요.</p>
                <strong className="login-code">{login.challenge.code}</strong>
                <a className="btn primary" href={login.challenge.url} target="_blank" rel="noopener noreferrer">
                  공식 인증 페이지 열기 ↗
                </a>
                <p className="muted">5분 안에 승인하고 이 탭으로 돌아오면 자동으로 연결됩니다. 코드와 링크를 공유하지 마세요.</p>
              </>
            ) : <p>{login.state === 'starting' ? '인증 페이지를 준비하고 있습니다…' : 'Kiro 면접 세션 확인 중…'}</p>}
            <button className="btn link" disabled={busy} onClick={() => changeLogin(null)}>로그인 취소</button>
          </>
        ) : (
          <>
            <p>평소 Kiro에 로그인하는 방법을 선택하세요. 비밀번호는 공식 인증 페이지에만 입력하세요.</p>
            <div className="hint">
              승인하면 이 사이트의 서버에서 내 계정으로 Kiro CLI를 실행하며 내 Kiro 사용량이 차감됩니다.
              서버에 임시 로그인 정보가 저장되며 로그아웃 또는 30분간 면접 활동이 없으면 삭제됩니다.
              신뢰하는 서버에서만 승인하세요.
            </div>
            {Object.entries(providers).map(([key, label]) => (
              <button key={key} className="btn ghost" disabled={busy} onClick={() => changeLogin(key)}>
                {label} 계정으로 계속
              </button>
            ))}
          </>
        )}
        {(error || login.error) && <p className="error-text" role="alert">{error || login.error}</p>}
      </section>
    </main>
  );
}
