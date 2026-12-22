import { normalizeRoomCode } from '@arena/shared';

/** 주소창의 ?room=CODE — 초대 링크 입장과 새로고침 후 재입장에 사용 */
export function readRoomParam(): string | null {
  return normalizeRoomCode(new URLSearchParams(window.location.search).get('room')) || null;
}

export function setRoomParam(code: string | null): void {
  const url = new URL(window.location.href);
  if (code) url.searchParams.set('room', code);
  else url.searchParams.delete('room');
  window.history.replaceState(null, '', url);
}
