import { useCallback, useEffect, useMemo, useRef, type RefObject } from 'react';
import type { AirHockeyInput, AirHockeySide } from '@arena/shared';
import { computeLayout, screenDirToWorld } from './layout';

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

export interface AirHockeyControls {
  /** 터치 조이스틱 방향 (화면 기준 -1 ~ 1). null 이면 손을 뗀 상태 */
  setTouch: (vector: Vector | null) => void;
  smash: () => void;
}

interface Options {
  sendInput: (input: AirHockeyInput) => void;
  /** false 면 보내지 않는다 (카운트다운·결과 화면) */
  active: boolean;
  side: AirHockeySide;
  /** 터치 조작부가 있는 화면인지 — 테이블 회전 여부가 달라지므로 방향 변환에 필요하다 */
  touch: boolean;
  canvasRef: RefObject<HTMLCanvasElement | null>;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * 키보드(방향키/WASD + 스페이스 스매시)와 터치(조이스틱 + 스매시 버튼)를 하나의 입력으로 합쳐 서버로 보낸다.
 * 바뀔 때 즉시 보내고, 0.5초마다 현재 상태를 다시 보낸다.
 * 세로 화면에서는 테이블이 돌아가 있으므로 화면 기준 방향을 월드 방향으로 바꿔 보낸다.
 */
export function useAirHockeyInput({ sendInput, active, side, touch, canvasRef }: Options): AirHockeyControls {
  const keys = useRef(new Set<string>());
  const stick = useRef<Vector | null>(null);
  const activeRef = useRef(active);
  const sendRef = useRef(sendInput);
  const viewRef = useRef({ side, touch });
  const lastSent = useRef('');

  useEffect(() => {
    sendRef.current = sendInput;
  }, [sendInput]);

  useEffect(() => {
    viewRef.current = { side, touch };
  }, [side, touch]);

  const push = useCallback(
    (mode: 'changed' | 'force' | 'smash' = 'changed') => {
      if (!activeRef.current) return;
      let sx = 0;
      let sy = 0;
      if (stick.current) {
        sx = stick.current.x;
        sy = stick.current.y;
      } else {
        for (const code of keys.current) {
          const d = KEY_DIRECTIONS[code];
          if (d) {
            sx += d[0];
            sy += d[1];
          }
        }
        sx = Math.sign(sx);
        sy = Math.sign(sy);
      }
      const canvas = canvasRef.current;
      const { side: mySide, touch: hasTouch } = viewRef.current;
      const dir = canvas
        ? screenDirToWorld(computeLayout(canvas.clientWidth, canvas.clientHeight, mySide, hasTouch), sx, sy)
        : { x: sx, y: sy };
      const x = round2(dir.x);
      const y = round2(dir.y);
      const signature = `${x},${y}`;
      if (mode === 'changed' && signature === lastSent.current) return;
      lastSent.current = signature;
      sendRef.current(mode === 'smash' ? { x, y, smash: true } : { x, y });
    },
    [canvasRef],
  );

  useEffect(() => {
    const held = keys.current;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) push('smash');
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
      stick.current = null;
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
        stick.current = vector;
        push();
      },
      smash: () => push('smash'),
    }),
    [push],
  );
}
