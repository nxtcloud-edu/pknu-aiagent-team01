async function request(method, path, body) {
  let res;
  try {
    res = await fetch(`./api${path}`, {
      method,
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw Object.assign(new Error('서버에 연결할 수 없습니다. 백엔드 서버가 실행 중인지 확인하세요.'), { code: 'NETWORK' });
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (['KIRO_DISCONNECTED', 'KIRO_LOGIN_REQUIRED'].includes(data?.code)) {
      window.dispatchEvent(new Event('kiro-disconnected'));
    }
    throw Object.assign(new Error(data?.error || `요청 실패 (${res.status})`), { code: data?.code, status: res.status });
  }
  return data;
}

export const api = {
  loginStatus: () => request('GET', '/kiro/status'),
  connectKiro: (provider) => request('POST', '/kiro/connect', { provider }),
  logout: () => request('DELETE', '/kiro/session'),
  createInterview: (profile) => request('POST', '/interviews', profile),
  submitAnswer: (id, payload) => request('POST', `/interviews/${id}/answers`, payload),
  report: (id, payload) => request('POST', `/interviews/${id}/report`, payload),
  remove: (id) =>
    fetch(`./api/interviews/${id}`, { method: 'DELETE', keepalive: true }).catch(() => {}),
};
