import { networkInterfaces } from 'node:os';

/** 가상 어댑터(WSL, VPN, Tailscale 등)는 친구가 접속할 주소일 가능성이 낮다 */
const VIRTUAL_ADAPTER = /vethernet|virtualbox|vmware|wsl|hyper-v|docker|veth|^br-|tailscale|zerotier|loopback|vpn/i;

/** 같은 네트워크의 다른 기기가 이 PC에 접속할 때 쓸 IPv4 주소 (가능성 높은 순) */
export function lanAddresses(): string[] {
  const found: { address: string; score: number }[] = [];
  for (const [name, list] of Object.entries(networkInterfaces())) {
    for (const info of list ?? []) {
      if (info.family !== 'IPv4' || info.internal || info.address.startsWith('169.254.')) continue;
      found.push({ address: info.address, score: rank(name, info.address) });
    }
  }
  return found.sort((a, b) => b.score - a.score).map((f) => f.address);
}

function rank(adapter: string, ip: string): number {
  let score = VIRTUAL_ADAPTER.test(adapter) ? 0 : 10;
  if (ip.startsWith('192.168.')) score += 3;
  else if (ip.startsWith('10.')) score += 2;
  else if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) score += 1;
  return score;
}

export function isLoopback(address: string | undefined): boolean {
  return !!address && (address === '::1' || address.startsWith('127.') || address.startsWith('::ffff:127.'));
}
