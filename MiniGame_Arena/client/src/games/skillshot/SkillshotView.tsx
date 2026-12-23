import { useEffect, useRef, useState } from 'react';
import { SKILLS, SKILLSHOT as C, type PlayerSlot, type ShotKey, type SkillshotState } from '@arena/shared';
import { slotColor } from '../../ui/theme';
import { useMediaQuery } from '../../ui/useMediaQuery';
import type { GameViewProps } from '../types';
import { Sigil, skillInfo } from './icons';
import { Scene } from './scene';
import './skillshot.css';

function Life({ slot, hp, marked }: { slot: PlayerSlot; hp: number; marked: boolean }) {
  const color = slotColor(slot);
  return (
    <div className="ss-life" style={{ color, flexDirection: slot ? 'row-reverse' : 'row' }}>
      <strong>
        {hp} <small>/ {C.HP}</small>
      </strong>
      <div
        className="ss-track"
        role="meter"
        aria-label={`P${slot + 1} 체력`}
        aria-valuemin={0}
        aria-valuemax={C.HP}
        aria-valuenow={hp}
      >
        <div style={{ width: (hp * 100) / C.HP + '%', marginLeft: slot ? 'auto' : 0 }} />
      </div>
      {marked && (
        <span className="ss-mark" aria-label="표식">
          ◆
        </span>
      )}
    </div>
  );
}

export function SkillshotView({ room, myId, sendInput, subscribe }: GameViewProps<'skillshot'>) {
  const slot = room.players.find((p) => p.id === myId)?.slot ?? 0;
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Scene | null>(null);
  const [hud, setHud] = useState<SkillshotState | null>(null);
  const [rRefundTick, setRRefundTick] = useState(-Infinity);
  const [selected, setSelected] = useState<ShotKey | null>(null);
  const [sound, setSound] = useState(true);
  const touch = useMediaQuery('(pointer: coarse)');
  const playing = room.status === 'playing';
  const tick = hud?.tick ?? 0;
  const me = hud?.players[slot];
  const remaining = Math.ceil(C.SHRINK_START - tick / C.HZ);
  const closing = remaining <= 0;

  useEffect(() => {
    const scene = new Scene(canvas.current!, slot, sendInput);
    engine.current = scene;
    let lastHud = -1,
      raf = 0;
    const unsub = subscribe((state) => {
      if (!scene.receive(state)) return;
      if (
        state.players[slot].ready.R > state.tick &&
        state.effects.some((e) => e.type === 'hit' && e.key === 'Q' && e.owner === slot)
      ) {
        setRRefundTick(state.tick);
      }
      if (lastHud < 0 || state.tick - lastHud >= 3 || state.effects.length || state.tick === 0) {
        setHud(state);
        lastHud = state.tick;
      }
    });
    const frame = () => {
      // 밀린 프레임의 예약 시각은 직전 클릭보다 빠를 수 있다. 입력과 같은 기준으로 시간을 읽는다.
      scene.draw(performance.now());
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      unsub();
      scene.sound.close();
      engine.current = null;
    };
  }, [slot, sendInput, subscribe]);

  useEffect(() => {
    const scene = engine.current!;
    scene.active = playing;
    const aim = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') scene.aim(e.clientX, e.clientY);
    };
    const selectNone = () => {
      scene.selected = null;
      setSelected(null);
    };
    const keyDown = (e: KeyboardEvent) => {
      if (!playing || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Escape') return selectNone();
      const key = SKILLS.find((k) => 'Key' + k === e.code);
      if (!key) return;
      e.preventDefault();
      scene.sound.unlock();
      selectNone();
      scene.command(key);
    };
    window.addEventListener('keydown', keyDown);
    window.addEventListener('pointermove', aim);
    window.addEventListener('blur', selectNone);
    return () => {
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('pointermove', aim);
      window.removeEventListener('blur', selectNone);
    };
  }, [playing, slot, sendInput]);

  const select = (key: ShotKey | null) => {
    if (engine.current) engine.current.selected = key;
    setSelected(key);
  };
  return (
    <div
      className="ss-game select-none"
      onContextMenu={(e) => {
        if (playing) e.preventDefault();
      }}
    >
      <div className="ss-status">
        <Life slot={0} hp={hud?.players[0].hp ?? C.HP} marked={(hud?.players[0].markedUntil ?? 0) > tick} />
        <div className={'ss-clock font-display ' + (remaining <= 10 ? 'ss-warn' : '')}>
          <svg aria-hidden viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" strokeWidth="2" fill="none">
            <path d="M3 3v6h6M21 3v6h-6M3 21v-6h6M21 21v-6h-6" />
          </svg>
          {closing
            ? tick / C.HZ < C.SHRINK_START + C.SHRINK_DURATION
              ? '축소 중'
              : '최종 진영'
            : `축소 ${remaining}초`}
        </div>
        <Life slot={1} hp={hud?.players[1].hp ?? C.HP} marked={(hud?.players[1].markedUntil ?? 0) > tick} />
      </div>
      <canvas
        aria-label="Skillshot 대전 경기장"
        ref={canvas}
        className="ss-canvas"
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (!playing || !e.isPrimary || (e.button !== 0 && e.button !== 2)) return;
          const scene = engine.current!;
          e.preventDefault();
          scene.sound.unlock();
          scene.aim(e.clientX, e.clientY);
          scene.command(selected && !e.button ? selected : 'move');
          select(null);
        }}
      />
      <div className="ss-footer">
        <div className="ss-hint">
          <span style={{ color: slotColor(slot) }}>P{slot + 1}</span>
          {selected ? '발사 지점을 선택하세요' : touch ? '탭 이동 · 스킬 선택 후 조준' : '클릭 이동 · 커서 방향 시전'}
        </div>
        <div className="ss-skills">
          {SKILLS.map((key) => {
            const { color, name, tip } = skillInfo[key];
            const cd = Math.max(0, (me?.ready[key] ?? 0) - tick) / C.HZ;
            const charging = key === 'R' && (me?.chargeUntil ?? 0) > tick;
            return (
              <button
                key={key}
                type="button"
                className="ss-skill"
                aria-pressed={key === selected}
                aria-label={key + ' ' + name}
                disabled={!playing || cd > 0 || !!me?.chargeUntil}
                title={`${key} · ${name} (${C.CD[key]}초) — ${tip}`}
                style={{ color }}
                onClick={() => {
                  engine.current?.sound.unlock();
                  select(selected === key ? null : key);
                }}
              >
                <span className="ss-gem">
                  <Sigil skill={key} />
                  {cd > 0 && (
                    <span
                      className="ss-cd"
                      style={{ background: `conic-gradient(#050819e6 ${(cd * 360) / C.CD[key]}deg, #0508198c 0deg)` }}
                    >
                      {charging && <small>충전</small>}
                      {(Math.ceil(cd * 10) / 10).toFixed(1)}
                    </span>
                  )}
                </span>
                {key === 'R' && cd > 0 && tick - rRefundTick < C.HZ * 0.45 && (
                  <span className="ss-refund" key={rRefundTick}>
                    −{C.REFUND}초
                  </span>
                )}
                <kbd className="font-display">{key}</kbd>
                <span className="ss-name">{name}</span>
              </button>
            );
          })}
        </div>
        <button
          className="ss-sound"
          type="button"
          aria-label={sound ? '효과음 끄기' : '효과음 켜기'}
          aria-pressed={sound}
          onClick={() => {
            const audio = engine.current!.sound;
            audio.enabled = !sound;
            audio.unlock();
            setSound(!sound);
          }}
        >
          <svg
            width="19"
            height="19"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M3 9h4l5-5v16l-5-5H3z" />
            <path d={sound ? 'M16 8q4 4 0 8m3-11q7 7 0 14' : 'M16 9l6 6m0-6-6 6'} />
          </svg>
        </button>
      </div>
    </div>
  );
}
