import { sanitizeNickname } from '@arena/shared';

/** localStorage: 다음 방문 때 입력창 기본값 / sessionStorage: 탭별 현재 닉네임 (새로고침 유지) */
const LAST_KEY = 'arena:last-nickname';
const SESSION_KEY = 'arena:nickname';

function read(storage: () => Storage, key: string): string {
  try {
    return sanitizeNickname(storage().getItem(key));
  } catch {
    return '';
  }
}

function write(storage: () => Storage, key: string, value: string | null): void {
  try {
    if (value === null) storage().removeItem(key);
    else storage().setItem(key, value);
  } catch {
    // 저장소를 쓸 수 없는 환경(사생활 보호 모드 등)에서는 무시
  }
}

export const loadSessionNickname = (): string => read(() => sessionStorage, SESSION_KEY);
export const loadLastNickname = (): string => read(() => localStorage, LAST_KEY);

export function saveNickname(name: string): void {
  write(() => sessionStorage, SESSION_KEY, name);
  write(() => localStorage, LAST_KEY, name);
}

export function clearSessionNickname(): void {
  write(() => sessionStorage, SESSION_KEY, null);
}
