import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { SpinTopInput } from '@arena/shared';

const KEY_DIRECTIONS: Record<string, readonly [number, number]> = {
  ArrowUp: [0, -1],
  KeyW: [0, -1],
  ArrowDown: [0, 1],
  KeyS: [0, 1],
  ArrowLeft: [-1, 0],
  KeyA: [-1, 0],
  ArrowRight: [1, 0],
  KeyD: [1, 0],
};

/** 서버가 입력을 초기화했을 수 있으므로(재접속 등) 현재 입력을 주기적으로 다시 보낸다 */
const RESEND_MS = 500;

export interface Vector {
  x: number;
  y: number;
}

export interface SpinTopControls {
  /** 터치 조이스틱 방향 (-1 ~ 1). null 이면 손을 뗀 상태 */
  setTouch: (vector: Vector | null) => void;
  dash: () => void;
}

/**
 * 키보드(방향키/WASD + 스페이스)와 터치 조작을 하나의 입력으로 합쳐 서버로 보낸다.
 * 바뀔 때 즉시 보내고, 0.5초마다 현재 상태를 다시 보낸다. active 가 false 면 보내지 않는다.
 */
export function useSpinTopInput(sendInput: (input: SpinTopInput) => void, active: boolean): SpinTopControls {
  const keys = useRef(new Set<string>());
  const touch = useRef<Vector | null>(null);
  const activeRef = useRef(active);
  const sendRef = useRef(sendInput);
  const lastSent = useRef('');

  useEffect(() => {
    sendRef.current = sendInput;
  }, [sendInput]);

  const push = useCallback((mode: 'changed' | 'force' | 'dash' = 'changed') => {
    if (!activeRef.current) return;
    let dir: Vector;
    if (touch.current) {
      dir = touch.current;
    } else {
      let x = 0;
      let y = 0;
      for (const code of keys.current) {
        const d = KEY_DIRECTIONS[code];
        if (d) {
          x += d[0];
          y += d[1];
        }
      }
      dir = { x: Math.sign(x), y: Math.sign(y) };
    }
    const signature = `${dir.x.toFixed(2)},${dir.y.toFixed(2)}`;
    if (mode === 'changed' && signature === lastSent.current) return;
    lastSent.current = signature;
    sendRef.current(mode === 'dash' ? { x: dir.x, y: dir.y, dash: true } : { x: dir.x, y: dir.y });
  }, []);

  useEffect(() => {
    const held = keys.current;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) push('dash');
        return;
      }
      if (!(e.code in KEY_DIRECTIONS)) return;
      e.preventDefault();
      held.add(e.code);
      push();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (held.delete(e.code)) push();
    };
    const onBlur = () => {
      held.clear();
      touch.current = null;
      push();
    };
    const resend = window.setInterval(() => push('force'), RESEND_MS);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.clearInterval(resend);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [push]);

  // 카운트다운 중 미리 누르고 있던 키를 게임 시작 순간 반영
  useEffect(() => {
    activeRef.current = active;
    if (active) push('force');
  }, [active, push]);

  return useMemo(
    () => ({
      setTouch: (vector: Vector | null) => {
        touch.current = vector;
        push();
      },
      dash: () => push('dash'),
    }),
    [push],
  );
}
