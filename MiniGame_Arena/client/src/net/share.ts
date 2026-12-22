import { useEffect, useState } from 'react';

/** 초대 링크를 열 수 있는 범위 */
export type ShareScope = 'this-device' | 'same-network' | 'internet';

export interface ShareTarget {
  /** 초대 링크에 쓸 Origin (예: http://192.168.0.10:5173) */
  origin: string;
  scope: ShareScope;
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const PRIVATE_HOST = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)|\.local$/;

/**
 * 친구에게 보낼 링크의 주소를 정한다.
 * localhost 로 열었다면 그 주소는 친구 기기에서 열리지 않으므로, 서버가 알려준 이 PC의 내부 IP 로 바꾼다.
 */
export async function resolveShareTarget(): Promise<ShareTarget> {
  const { protocol, hostname, port, origin } = window.location;
  if (!LOOPBACK_HOSTS.has(hostname)) {
    return { origin, scope: PRIVATE_HOST.test(hostname) ? 'same-network' : 'internet' };
  }
  try {
    const res = await fetch('/api/info', { cache: 'no-store' });
    const info = (await res.json()) as { lanAddresses?: string[] };
    const ip = info.lanAddresses?.[0];
    if (ip) return { origin: `${protocol}//${ip}${port ? `:${port}` : ''}`, scope: 'same-network' };
  } catch {
    // 정보를 못 받으면 현재 주소를 그대로 쓴다
  }
  return { origin, scope: 'this-device' };
}

export function useShareTarget(): ShareTarget | null {
  const [target, setTarget] = useState<ShareTarget | null>(null);
  useEffect(() => {
    let alive = true;
    void resolveShareTarget().then((t) => {
      if (alive) setTarget(t);
    });
    return () => {
      alive = false;
    };
  }, []);
  return target;
}

export function buildInviteLink(origin: string, code: string): string {
  const url = new URL(window.location.pathname, origin);
  url.searchParams.set('room', code);
  return url.toString();
}

/** 클립보드 복사. http 내부 IP 접속처럼 보안 컨텍스트가 아니면 execCommand 방식으로 대신한다 */
export async function copyText(text: string): Promise<boolean> {
  if (window.isSecureContext && navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // 아래 방식으로 다시 시도
    }
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  area.remove();
  return copied;
}
