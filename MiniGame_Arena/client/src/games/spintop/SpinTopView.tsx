import { useEffect, useMemo, useRef, useState } from 'react';
import { SPINTOP } from '@arena/shared';
import { KeyCap } from '../../ui/KeyCap';
import { slotColor } from '../../ui/theme';
import { useMediaQuery } from '../../ui/useMediaQuery';
import type { GameViewProps } from '../types';
import { SnapshotBuffer } from './interpolation';
import { SpinTopRenderer, type TopSkin } from './renderer';
import { TouchControls } from './TouchControls';
import { useSpinTopInput } from './useSpinTopInput';

interface Hud {
  timeLeft: number;
  shrinking: boolean;
  dashReady: boolean;
}

export function SpinTopView({ room, myId, subscribe, sendInput }: GameViewProps<'spintop'>) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [buffer] = useState(() => new SnapshotBuffer());
  const [hud, setHud] = useState<Hud>({ timeLeft: SPINTOP.TIME_LIMIT_SEC, shrinking: false, dashReady: true });
  const touchDevice = useMediaQuery('(pointer: coarse)');
  const controls = useSpinTopInput(sendInput, room.status === 'playing');
  const me = room.players.find((p) => p.id === myId);

  const skins = useMemo(
    () =>
      new Map<string, TopSkin>(
        room.players.map((p) => [
          p.id,
          { name: p.nickname, color: slotColor(p.slot), isMe: p.id === myId, offline: !p.connected },
        ]),
      ),
    [room.players, myId],
  );
  const skinsRef = useRef(skins);
  useEffect(() => {
    skinsRef.current = skins;
  }, [skins]);

  useEffect(() => subscribe((state) => buffer.push(state)), [subscribe, buffer]);

  // 버튼에 남은 포커스 때문에 스페이스바가 버튼을 누르지 않도록
  useEffect(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderer = new SpinTopRenderer(canvas);
    let raf = 0;
    let lastHud = 0;
    const frame = (now: number) => {
      const state = buffer.sample(now);
      renderer.draw(state, skinsRef.current, now);
      if (state && now - lastHud > 120) {
        lastHud = now;
        const mine = state.players.find((p) => p.id === myId);
        const next: Hud = {
          timeLeft: state.timeLeft,
          shrinking: state.arenaRadius < SPINTOP.ARENA_RADIUS,
          dashReady: !mine || mine.cooldown <= 0,
        };
        setHud((prev) =>
          prev.timeLeft === next.timeLeft && prev.shrinking === next.shrinking && prev.dashReady === next.dashReady
            ? prev
            : next,
        );
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [buffer, myId]);

  const urgent = hud.timeLeft <= 10;

  return (
    <div className="relative h-full w-full touch-none select-none">
      <canvas ref={canvasRef} className="block h-full w-full" aria-label="팽이 대전 경기장" />

      <div className="pointer-events-none absolute inset-x-0 top-3 flex flex-wrap justify-center gap-2 px-3">
        <div
          className={`flex items-baseline gap-2 rounded-full px-4 py-1.5 ring-1 backdrop-blur ${
            urgent ? 'bg-danger/20 text-danger ring-danger/50' : 'bg-navy-900/80 text-white ring-white/10'
          }`}
        >
          <span className="font-display text-xs tracking-widest opacity-60">TIME</span>
          <span className="w-8 text-center font-display text-2xl leading-none tabular-nums">{hud.timeLeft}</span>
        </div>
        {hud.shrinking && (
          <div className="animate-pulse rounded-full bg-danger/20 px-4 py-1.5 font-display text-lg text-danger ring-1 ring-danger/50">
            경기장 축소 중!
          </div>
        )}
      </div>

      {touchDevice ? (
        <TouchControls
          color={me ? slotColor(me.slot) : '#22d3ee'}
          dashReady={hud.dashReady}
          onMove={controls.setTouch}
          onDash={controls.dash}
        />
      ) : (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 px-3 text-sm text-white/75">
          <span className="flex items-center gap-1">
            {['←', '↑', '↓', '→'].map((k) => (
              <KeyCap key={k}>{k}</KeyCap>
            ))}
            <span className="ml-1.5">이동</span>
          </span>
          <span className="flex items-center gap-1.5">
            <KeyCap active={hud.dashReady}>SPACE</KeyCap>
            <span className={hud.dashReady ? 'font-bold text-accent' : ''}>{hud.dashReady ? '돌진 준비!' : '돌진 충전 중'}</span>
          </span>
        </div>
      )}
    </div>
  );
}
