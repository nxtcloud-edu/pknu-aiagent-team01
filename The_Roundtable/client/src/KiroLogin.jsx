import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';

const providers = { organization: 'AWS 기관', google: 'Google', github: 'GitHub', builder: 'AWS Builder ID' };
const waiting = ['starting', 'pending', 'connecting'];

export default function KiroLogin({ children }) {
  const [login, setLogin] = useState({ state: 'checking' });
  const [busy, setBusy] = useState(false);
  const [organizationEnabled, setOrganizationEnabled] = useState(false);
  const [error, setError] = useState('');
  const [sessionKey, setSessionKey] = useState(0);
  const dialog = useRef(null);
  const channel = useRef(null);
  const pending = waiting.includes(login.state);
  const connected = login.state === 'connected';

  const resetSession = useCallback((message = '') => {
    setLogin({ state: 'offline' });
    setError(message);
    setSessionKey((key) => key + 1);
    dialog.current?.close();
  }, []);

  useEffect(() => {
    if (connected) dialog.current.close();
  }, [connected]);

  useEffect(() => {
    const onExpired = () => resetSession('세션이 만료되었습니다. 다시 로그인하세요.');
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
  }, [resetSession]);

  useEffect(() => {
    if (busy || (!pending && !['connected', 'checking'].includes(login.state))) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const result = await api.loginStatus();
        if (!active) return;
        setOrganizationEnabled(Boolean(result?.organizationEnabled));
        if (connected && result?.state !== 'connected') {
          return resetSession('세션이 만료되었습니다. 다시 로그인하세요.');
        }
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
  }, [login, pending, busy, connected, resetSession]);

  async function changeLogin(provider) {
    setError('');
    setBusy(true);
    try {
      if (provider) {
        setLogin(await api.connectKiro(provider));
      } else {
        await api.logout();
        if (connected) {
          resetSession();
          channel.current?.postMessage('logout');
        } else {
          // 인증 취소는 작성 중인 지원 정보를 지우지 않는다.
          setLogin({ state: 'offline' });
          dialog.current.close();
        }
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const openLogin = () => dialog.current.showModal();
  const closeLogin = () => {
    if (busy) return;
    if (pending) return changeLogin(null);
    dialog.current.close();
  };
  const kiroBar = (
    <div className="kiro-bar">
      <span role="status">
        {connected ? `Kiro AI 연결됨 · ${providers[login.provider]}`
          : pending ? 'Kiro 로그인 진행 중'
          : login.state === 'checking' ? 'Kiro AI 상태 확인 중…'
          : '면접을 시작하려면 Kiro AI를 연결하세요.'}
      </span>
      {error && <span className="error-text" role="alert">{error}</span>}
      {connected ? (
        <button type="button" className="btn ghost sm" disabled={busy} onClick={() => changeLogin(null)}>로그아웃</button>
      ) : (
        <button type="button" className="btn primary sm" aria-haspopup="dialog" onClick={openLogin}>
          {pending ? '로그인 계속하기' : 'Kiro 로그인하기'}
        </button>
      )}
    </div>
  );

  return (
    <>
      {children({ sessionKey, kiroBar, connected, openLogin })}
      <dialog
        ref={dialog}
        className="login-dialog"
        aria-labelledby="login-title"
        onCancel={(event) => { event.preventDefault(); closeLogin(); }}
        onClick={(event) => { if (event.target === event.currentTarget) closeLogin(); }}
      >
        <section className="login-card" aria-live="polite">
          <div className="login-heading">
            <h2 id="login-title">내 Kiro 계정으로 면접 시작</h2>
            <button type="button" className="login-close" aria-label="로그인 창 닫기" onClick={closeLogin} disabled={busy}>×</button>
          </div>
          {login.state === 'checking' ? <p>로그인 상태 확인 중…</p> : pending ? (
            <>
              {login.state === 'pending' && login.challenge ? (
                <>
                  <p>{providers[login.provider]} 계정으로 새 탭에서 아래 코드를 확인하고 승인하세요.</p>
                  <strong className="login-code">{login.challenge.code}</strong>
                  <a className="btn primary" href={login.challenge.url} target="_blank" rel="noopener noreferrer">
                    {login.provider === 'organization' ? 'AWS 기관 인증 페이지 열기' : '공식 인증 페이지 열기'} ↗
                  </a>
                  <p className="muted">5분 안에 승인하고 이 탭으로 돌아오면 자동으로 연결됩니다. 코드와 링크를 공유하지 마세요.</p>
                </>
              ) : <p>{login.state === 'starting' ? '인증 페이지를 준비하고 있습니다…' : 'Kiro 면접 세션 확인 중…'}</p>}
              <button className="btn link" disabled={busy} onClick={closeLogin}>로그인 취소</button>
            </>
          ) : (
            <>
              <p>평소 Kiro에 로그인하는 방법을 선택하세요. 비밀번호는 공식 인증 페이지에만 입력하세요.</p>
              <div className="hint">
                승인하면 이 사이트의 서버에서 내 계정으로 Kiro CLI를 실행하며 내 Kiro 사용량이 차감됩니다.
                서버에 임시 로그인 정보가 저장되며 로그아웃 또는 30분간 면접 활동이 없으면 삭제됩니다.
                신뢰하는 서버에서만 승인하세요.
              </div>
              {Object.entries(providers).map(([key, label]) => (key !== 'organization' || organizationEnabled) && (
                <button key={key}
                  className={key === 'organization' ? 'btn primary' : 'btn ghost'} disabled={busy} onClick={() => changeLogin(key)}>
                  {label} 계정으로 계속
                </button>
              ))}
            </>
          )}
          {(error || login.error) && <p className="error-text" role="alert">{error || login.error}</p>}
        </section>
      </dialog>
    </>
  );
}
