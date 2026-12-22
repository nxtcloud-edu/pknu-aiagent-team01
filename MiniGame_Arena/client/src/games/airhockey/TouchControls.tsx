// 기존 조이스틱과 스매시 버튼은 비활성화. 테이블에서 직접 포인터 입력을 받는다.
import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

type Vector = { x: number; y: number };
const KNOB_TRAVEL = 46;
const DEADZONE = 0.2;

interface Props {
  color: string;
  smashReady: boolean;
  onMove: (vector: Vector | null) => void;
  onSmash: () => void;
}

/**
 * 터치 기기용 조작: 왼쪽 조이스틱(이동) + 오른쪽 스매시 버튼.
 * 화면 배치(layout.ts)가 이 영역만큼 테이블을 비켜 그리므로 내 골문을 가리지 않는다.
 */
export function TouchControls({ color, smashReady, onMove }: Props) {
  const baseRef = useRef<HTMLDivElement>(null);
  const pointer = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  const track = (e: ReactPointerEvent<HTMLDivElement>) => {
    const rect = baseRef.current?.getBoundingClientRect();
    if (!rect) return;
    let dx = e.clientX - (rect.left + rect.width / 2);
    let dy = e.clientY - (rect.top + rect.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > KNOB_TRAVEL) {
      dx = (dx / len) * KNOB_TRAVEL;
      dy = (dy / len) * KNOB_TRAVEL;
    }
    setKnob({ x: dx, y: dy });
    const x = dx / KNOB_TRAVEL;
    const y = dy / KNOB_TRAVEL;
    onMove(Math.hypot(x, y) < DEADZONE ? { x: 0, y: 0 } : { x: Math.round(x * 20) / 20, y: Math.round(y * 20) / 20 });
  };

  const release = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pointer.current !== e.pointerId) return;
    pointer.current = null;
    setKnob({ x: 0, y: 0 });
    onMove(null);
  };

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-end justify-between p-3 pb-4">
      <div
        ref={baseRef}
        aria-label="이동 조이스틱"
        className="pointer-events-auto relative size-32 touch-none select-none rounded-full bg-white/5 ring-2 ring-white/15 backdrop-blur-sm"
        onPointerDown={(e) => {
          pointer.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          track(e);
        }}
        onPointerMove={(e) => {
          if (pointer.current === e.pointerId) track(e);
        }}
        onPointerUp={release}
        onPointerCancel={release}
      >
        <div
          className="absolute left-1/2 top-1/2 size-12 rounded-full shadow-lg ring-2 ring-white/50"
          style={{ background: color, transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }}
        />
      </div>
      <button
        type="button"
        aria-label="스매시"
        className={`pointer-events-auto size-24 touch-none select-none rounded-full font-display text-xl shadow-[0_5px_0_0_rgba(0,0,0,0.4)] ring-2 active:translate-y-[3px] ${
          smashReady ? 'bg-accent text-navy-950 ring-white/40' : 'bg-navy-700/80 text-white/60 ring-white/15'
        }`}
        onPointerDown={(e) => {
          e.preventDefault();
          // onSmash();
        }}
      >
        스매시
      </button>
    </div>
  );
}
