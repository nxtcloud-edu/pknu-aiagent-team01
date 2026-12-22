import { useEffect, useRef } from 'react';
import type { FencingInput, FencingMove, PlayerSlot } from '@arena/shared';

const directions: Record<string, -1 | 1> = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 };
const moves: Record<string, FencingMove> = { Space: 'lunge', KeyJ: 'thrust', KeyK: 'parry' };

export function useFencingInput(active: boolean, slot: PlayerSlot, send: (input: FencingInput) => void) {
  const held = useRef(new Map<string, number>());
  const lastBack = useRef(-Infinity);
  const push = (action?: FencingMove) => {
    if (!active) return;
    const move = Math.sign([...held.current.values()].reduce((a, b) => a + b, 0)) as FencingInput['move'];
    send(action ? { move, action } : { move });
  };
  const press = (key: string, direction: number) => {
    held.current.set(key, direction);
    const now = performance.now();
    const back = direction === (slot === 0 ? -1 : 1);
    const dodge = back && now - lastBack.current <= 260;
    lastBack.current = back && !dodge ? now : -Infinity;
    push(dodge ? 'backstep' : undefined);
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
      lastBack.current = -Infinity;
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
      lastBack.current = -Infinity;
    };
  }, [active, slot, send]);
  return { press, release, push };
}
