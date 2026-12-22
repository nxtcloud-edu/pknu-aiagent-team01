import { useEffect, useMemo, useRef, useState } from 'react';
import { AIRHOCKEY, airHockeySide, type PlayerSlot } from '@arena/shared';
import { KeyCap } from '../../ui/KeyCap';
import { slotColor } from '../../ui/theme';
import { useMediaQuery } from '../../ui/useMediaQuery';
import type { GameViewProps } from '../types';
import { SnapshotBuffer } from './interpolation';
import { AirHockeyRenderer, type MalletSkin } from './renderer';
import { TouchControls } from './TouchControls';
import { useAirHockeyInput } from './useAirHockeyInput';

interface Hud {
  timeLeft: number;
  overtime: boolean;
  /** slot 순 득점 */
  scores: [number, number];
  smashReady: boolean;
}

interface GoalBanner {
  seq: number;
  color: string;
  text: string;
}

const BANNER_MS = 1300;

export function AirHockeyView({ room, myId, subscribe, sendInput }: GameViewProps<'airhockey'>) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [buffer] = useState(() => new SnapshotBuffer());
  const [hud, setHud] = useState<Hud>({
    timeLeft: AIRHOCKEY.TIME_LIMIT_SEC,
    overtime: false,
    scores: [0, 0],
    smashReady: true,
  });
  const [banner, setBanner] = useState<GoalBanner | null>(null);
  const touchDevice = useMediaQuery('(pointer: coarse)');
  const me = room.players.find((p) => p.id === myId);
  const mySide = airHockeySide(me?.slot ?? 0);
  const controls = useAirHockeyInput({
    sendInput,
    active: room.status === 'playing',
    side: mySide,
    touch: touchDevice,
    canvasRef,
  });

  const skins = useMemo(
    () =>
      new Map<string, MalletSkin>(
        room.players.map((p) => [
          p.id,
          { name: p.nickname, color: slotColor(p.slot), slot: p.slot, isMe: p.id === myId, offline: !p.connected },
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
    const renderer = new AirHockeyRenderer(canvas);
    let raf = 0;
    let lastHud = 0;
    let lastGoalSeq = -1;
    const frame = (now: number) => {
      const state = buffer.sample(now);
      renderer.draw(state, skinsRef.current, mySide, touchDevice, now);
      if (state) {
        if (lastGoalSeq >= 0 && state.goal.seq > lastGoalSeq) {
          const scorer = state.goal.scorerId ? skinsRef.current.get(state.goal.scorerId) : undefined;
          setBanner({
            seq: state.goal.seq,
            color: scorer?.color ?? '#ffffff',
            text: !scorer ? '' : scorer.isMe ? '득점! 나이스 샷!' : `${scorer.name}님의 득점`,
          });
        }
        lastGoalSeq = state.goal.seq;

        if (now - lastHud > 100) {
          lastHud = now;
          const scores: [number, number] = [0, 0];
          let smashReady = true;
          for (const p of state.players) {
            const skin = skinsRef.current.get(p.id);
            if (!skin) continue;
            scores[skin.slot] = p.score;
            if (skin.isMe) smashReady = p.cooldown <= 0;
          }
          setHud((prev) =>
            prev.timeLeft === state.timeLeft &&
            prev.overtime === state.overtime &&
            prev.scores[0] === scores[0] &&
            prev.scores[1] === scores[1] &&
            prev.smashReady === smashReady
              ? prev
              : { timeLeft: state.timeLeft, overtime: state.overtime, scores, smashReady },
          );
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [buffer, mySide, touchDevice]);

  useEffect(() => {
    if (!banner) return;
    const timer = window.setTimeout(() => setBanner(null), BANNER_MS);
    return () => window.clearTimeout(timer);
  }, [banner]);

  const urgent = hud.timeLeft <= 10;

  return (
    <div className="relative h-full w-full touch-none select-none">
      <canvas
        ref={canvasRef}
        className="block h-full w-full"
        aria-label="에어하키 테이블"
        onContextMenu={(e) => e.preventDefault()}
      />

      <div className="pointer-events-none absolute inset-x-0 top-3 flex flex-wrap items-center justify-center gap-2 px-3">
        <div
          className={`flex items-center gap-4 rounded-full px-5 py-1.5 ring-1 backdrop-blur ${
            urgent ? 'bg-danger/20 ring-danger/50' : 'bg-navy-900/80 ring-white/10'
          }`}
        >
          <ScoreBadge score={hud.scores[0]} slot={0} />
          <div className={`flex items-baseline gap-2 ${urgent ? 'text-danger' : 'text-white'}`}>
            <span className="font-display text-xs tracking-widest opacity-60">{hud.overtime ? 'OT' : 'TIME'}</span>
            <span className="w-8 text-center font-display text-2xl leading-none tabular-nums">{hud.timeLeft}</span>
          </div>
          <ScoreBadge score={hud.scores[1]} slot={1} />
        </div>
        {hud.overtime && (
          <div className="animate-pulse rounded-full bg-accent/15 px-4 py-1.5 font-display text-lg text-accent ring-1 ring-accent/50">
            골든골! 먼저 넣으면 승리
          </div>
        )}
      </div>

      {banner && (
        <div key={banner.seq} className="pointer-events-none absolute inset-0 z-20 grid place-items-center">
          <div className="animate-pop text-center">
            <div
              className="font-display text-[6rem] leading-none sm:text-[9rem]"
              style={{ color: banner.color, textShadow: `0 0 36px ${banner.color}` }}
            >
              GOAL!
            </div>
            {banner.text && <p className="mt-2 font-display text-xl text-white/90 sm:text-2xl">{banner.text}</p>}
          </div>
        </div>
      )}

      {touchDevice ? (
        <TouchControls
          color={me ? slotColor(me.slot) : slotColor(0)}
          smashReady={hud.smashReady}
          onMove={controls.setTouch}
          onSmash={controls.smash}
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
            <KeyCap active={hud.smashReady}>SPACE</KeyCap>
            <span className={hud.smashReady ? 'font-bold text-accent' : ''}>
              {hud.smashReady ? '스매시 준비!' : '스매시 충전 중'}
            </span>
          </span>
        </div>
      )}
    </div>
  );
}

/** 득점 + 목표 점수까지 남은 칸 */
function ScoreBadge({ score, slot }: { score: number; slot: PlayerSlot }) {
  const color = slotColor(slot);
  return (
    <div className="flex flex-col items-center gap-1">
      <span key={score} className="animate-pop font-display text-3xl leading-none tabular-nums" style={{ color }}>
        {score}
      </span>
      <span className="flex gap-1">
        {Array.from({ length: AIRHOCKEY.WIN_SCORE }, (_, i) => (
          <span
            key={i}
            className="size-1.5 rounded-full"
            style={{ background: i < score ? color : 'rgba(255, 255, 255, 0.18)' }}
          />
        ))}
      </span>
    </div>
  );
}
