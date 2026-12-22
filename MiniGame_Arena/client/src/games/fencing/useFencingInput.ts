import { useEffect, useRef } from 'react';
import type { FencingInput, FencingMove, PlayerSlot } from '@arena/shared';

const directions: Record<string, -1 | 1> = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 };
const moves: Record<string, FencingMove> = { KeyJ: 'thrust', KeyK: 'parry' };
const DOUBLE_TAP_MS = 260;

export function useFencingInput(active: boolean, slot: PlayerSlot, send: (input: FencingInput) => void) {
  const held = useRef(new Map<string, number>());
  const lastTap = useRef<{ direction: number; time: number } | null>(null);
  const push = (action?: FencingMove) => {
    if (!active) return;
    const move = Math.sign([...held.current.values()].reduce((a, b) => a + b, 0)) as FencingInput['move'];
    send(action ? { move, action } : { move });
  };
  const press = (key: string, direction: number) => {
    // 같은 방향의 키를 겹쳐 누르거나 두 손가락으로 동시에 눌러도 한 번만 센다.
    const alreadyHeld = [...held.current.values()].includes(direction);
    held.current.set(key, direction);
    if (alreadyHeld) return;
    const now = performance.now();
    const previous = lastTap.current;
    if (previous?.direction === direction && now - previous.time <= DOUBLE_TAP_MS) {
      lastTap.current = null;
      const forward = slot === 0 ? 1 : -1;
      push(direction === forward ? 'lunge' : 'backstep');
    } else {
      lastTap.current = { direction, time: now };
      push();
    }
  };
  const release = (key: string) => {
    if (held.current.delete(key)) push();
  };

  useEffect(() => {
    const keys = held.current;
    const down = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || !(directions[e.code] || moves[e.code])) return;
      e.preventDefault();
      if (e.repeat) return;
      if (directions[e.code]) press(e.code, directions[e.code]);
      else push(moves[e.code]);
    };
    const up = (e: KeyboardEvent) => release(e.code);
    const clear = () => {
      keys.clear();
      lastTap.current = null;
      push();
    };
    const timer = window.setInterval(() => push(), 250);
    push();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', clear);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', clear);
      // 카운트다운에 미리 누른 이동키는 경기 시작 시 그대로 반영한다.
      if (active) keys.clear();
      lastTap.current = null;
    };
  }, [active, slot, send]);
  return { press, release, push };
}
