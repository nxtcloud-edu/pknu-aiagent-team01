import { useEffect, useRef, type RefObject } from 'react';
import { malletPosition, type AirHockeyInput, type AirHockeySide } from '@arena/shared';
import { computeLayout, screenToWorld, type Point } from './layout';

interface Options {
  sendInput: (input: AirHockeyInput) => void;
  active: boolean;
  side: AirHockeySide;
  canvasRef: RefObject<HTMLCanvasElement | null>;
}

/** 마우스는 클릭 없이 추적하고 터치는 마지막으로 짚은 위치까지 이동한다. */
export function useAirHockeyInput({ sendInput, active, side, canvasRef }: Options) {
  const target = useRef<Point | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let frame = 0;
    const send = () => {
      const point = target.current;
      if (active && point) sendInput({ targetX: point.x, targetY: point.y });
    };
    const track = (e: PointerEvent) => {
      if (!e.isPrimary) return;
      if (e.pointerType !== 'mouse' && !canvas.hasPointerCapture(e.pointerId)) return;
      const rect = canvas.getBoundingClientRect();
      const layout = computeLayout(canvas.clientWidth, canvas.clientHeight, side);
      const { x, y } = screenToWorld(layout, e.clientX - rect.left, e.clientY - rect.top);
      target.current = malletPosition(side, x, y);
      if (active && !frame) {
        frame = requestAnimationFrame(() => {
          frame = 0;
          send();
        });
      }
    };
    const down = (e: PointerEvent) => {
      if (!e.isPrimary) return;
      if (e.pointerType !== 'mouse') canvas.setPointerCapture(e.pointerId);
      track(e);
    };
    const stop = () => {
      target.current = null;
      if (active) sendInput({ stop: true });
    };
    const cancel = (e: PointerEvent) => {
      if (e.isPrimary) stop();
    };

    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', track);
    canvas.addEventListener('pointercancel', cancel);
    window.addEventListener('blur', stop);
    // 카운트다운 중 지정한 위치를 반영하고 volatile 패킷 유실에 대비해 재전송한다.
    send();
    const timer = window.setInterval(send, 500);
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(timer);
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', track);
      canvas.removeEventListener('pointercancel', cancel);
      window.removeEventListener('blur', stop);
    };
  }, [active, canvasRef, sendInput, side]);
  return active ? target : null;
}
