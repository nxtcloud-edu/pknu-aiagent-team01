import { isValidClientId } from '@arena/shared';

/**
 * 탭마다 고유한 재접속용 ID. sessionStorage 에 두어 새로고침해도 유지되고, 새 탭은 새 ID 를 받는다.
 * 서버는 이 값으로 "같은 플레이어가 돌아왔는지"를 판단한다 (다른 플레이어에게는 공개되지 않음).
 */
const KEY = 'arena:client-id';
let memoryId: string | null = null;

function randomId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes); // http 내부 IP 접속(비보안 컨텍스트)에서도 동작
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function getClientId(): string {
  try {
    const saved = sessionStorage.getItem(KEY);
    if (isValidClientId(saved)) return saved;
    const id = randomId();
    sessionStorage.setItem(KEY, id);
    return id;
  } catch {
    return (memoryId ??= randomId());
  }
}

/** 다른 탭에 자리를 넘겨준 뒤 이 탭은 새 플레이어로 시작한다 */
export function resetClientId(): void {
  const id = randomId();
  memoryId = id;
  try {
    sessionStorage.setItem(KEY, id);
  } catch {
    // 저장소를 쓸 수 없으면 메모리 값 사용
  }
}
