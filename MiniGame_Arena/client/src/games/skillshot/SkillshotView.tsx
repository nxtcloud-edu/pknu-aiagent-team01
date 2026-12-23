import { useEffect, useRef, useState } from 'react';
import {
  SKILLS,
  AUGMENT_INFO,
  SKILLSHOT as C,
  skillCooldown,
  type AugmentId,
  type PlayerSlot,
  type ShotKey,
  type SkillshotState,
} from '@arena/shared';
import { slotColor } from '../../ui/theme';
import { useMediaQuery } from '../../ui/useMediaQuery';
import type { GameViewProps } from '../types';
import { Sigil, skillInfo } from './icons';
import { Scene } from './scene';
import './skillshot.css';

/** 서버의 남은 시간으로 투명도를 계산해 재접속해도 처음부터 짙어지지 않는다. */
function Ink({ until, tick }: { until: number; tick: number }) {
  const remaining = (until - tick) / (C.INK_DURATION * C.HZ);
  const rotation = Math.floor(until / (C.INK_INTERVAL * C.HZ)) * 90;
  return (
    <svg className="ss-ink" viewBox="-300 -300 600 600" aria-hidden="true"
      style={{ opacity: Math.min(1, remaining * 1.25) }}>
      <defs>
        <radialGradient id="ss-ink-tone" cx="44%" cy="35%" r="70%">
          <stop stopColor="#211439" />
          <stop offset=".7" stopColor="#0a071a" />
          <stop offset="1" stopColor="#04020d" />
        </radialGradient>
        <g id="ss-splat" fill="url(#ss-ink-tone)">
          <path d="M-83 -28 C-114 -70 -61 -44 -58 -80 Q-55 -112 -35 -88
            C-9 -49 22 -119 51 -74 S70 -58 94 -62 Q113 -64 93 -36
            C67 -5 133 22 84 46 S73 96 41 74 Q13 53 -5 104
            C-25 148 -19 59 -53 70 S-117 64 -88 34 Q-68 9 -114 4 Q-153 -7 -99 -10 Q-72 -11 -83 -28Z" />
          <circle cx="-91" cy="-65" r="10" /><circle cx="-115" cy="-80" r="5" />
          <circle cx="87" cy="83" r="14" /><circle cx="114" cy="101" r="5" />
          <ellipse cx="-9" cy="138" rx="6" ry="10" />
          <path d="M-31 -48 Q-15 -65 10 -64 M25 -66 l6 1" stroke="#c7adff" strokeOpacity=".34"
            strokeWidth="6" strokeLinecap="round" fill="none" />
        </g>
      </defs>
      <g transform={`rotate(${rotation % 360})`}>
        <use href="#ss-splat" transform="translate(-106 -74) rotate(-15)" />
        <use href="#ss-splat" transform="translate(117 76) rotate(22) scale(.87)" />
        <use href="#ss-splat" transform="translate(106 -134) rotate(72) scale(.43)" />
        <use href="#ss-splat" transform="translate(-85 135) rotate(30) scale(.55)" />
      </g>
    </svg>
  );
}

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
  const offer = me?.augmentOffer;
  const owned = me?.augments ?? [];
  const nextOffer = Math.floor(tick / (C.AUGMENT_INTERVAL * C.HZ)) + 1;
  const remaining = Math.max(0, Math.ceil(nextOffer * C.AUGMENT_INTERVAL - tick / C.HZ));
  const pickTicks = hud?.pickTicks ?? 0;
  const paused = pickTicks > 0;
  const offerSeconds = Math.ceil(pickTicks / C.HZ);

  useEffect(() => {
    const scene = new Scene(canvas.current!, slot, sendInput);
    engine.current = scene;
    let lastHud = -1,
      previousPick = 0,
      raf = 0;
    const unsub = subscribe((state) => {
      if (!scene.receive(state)) return;
      if (
        state.players[slot].ready.R > state.tick &&
        state.effects.some((e) => e.type === 'hit' && !e.splash && e.key === 'Q' && e.owner === slot)
      ) {
        setRRefundTick(state.tick);
      }
      if (state.pickTicks && !previousPick) {
        scene.selected = null;
        setSelected(null);
      }
      if (state.pickTicks || previousPick || lastHud < 0 || state.tick - lastHud >= 3 || state.effects.length || state.tick === 0) {
        setHud(state);
        lastHud = state.tick;
      }
      previousPick = state.pickTicks;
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
      const digit = /^(?:Digit|Numpad)([123])$/.exec(e.code);
      if (digit) {
        e.preventDefault();
        scene.chooseAugmentIndex(Number(digit[1]) - 1);
        return;
      }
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
        <div className={'ss-clock font-display ' + (paused ? 'ss-warn' : '')}>
          <svg aria-hidden viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" strokeWidth="2" fill="none">
            <path d="m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3Z" />
          </svg>
          {paused ? `${offer ? '선택' : '재개'} ${offerSeconds}초` : owned.length >= C.AUGMENT_LIMIT ? '증강 5 / 5' : `증강 ${remaining}초`}
        </div>
        <Life slot={1} hp={hud?.players[1].hp ?? C.HP} marked={(hud?.players[1].markedUntil ?? 0) > tick} />
      </div>
      <div className="ss-arena">
        <canvas
          aria-label="Skillshot 대전 경기장"
          ref={canvas}
          className="ss-canvas"
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => {
            if (!playing || paused || !e.isPrimary || (e.button !== 0 && e.button !== 2)) return;
            const scene = engine.current!;
            e.preventDefault();
            scene.sound.unlock();
            scene.aim(e.clientX, e.clientY);
            scene.command(selected && !e.button ? selected : 'move');
            select(null);
          }}
        />
        {playing && me && me.inkUntil > tick && <Ink until={me.inkUntil} tick={tick} />}
        {playing && (me?.stunnedUntil ?? 0) > tick && (
          <div className="ss-stun-notice" role="status">
            기절
          </div>
        )}
      </div>
      <div className="ss-augment-dock">
        {playing && offer ? (
          <aside className="ss-augment-picker" aria-label="증강 선택">
            <div className="ss-augment-options">
              {offer.options.map((id, index) => {
                const info = AUGMENT_INFO[id];
                return (
                  <button
                    key={id}
                    type="button"
                    className="ss-augment-option"
                    style={{ color: info.color }}
                    onClick={() => engine.current?.chooseAugment(id, offer.round)}
                    aria-label={info.name}
                  >
                    <span className="ss-augment-icon" aria-hidden>
                      {info.icon}
                    </span>
                    <strong>{info.name}</strong>
                    <kbd>{index + 1}</kbd>
                    <span className="ss-augment-description">{info.description}</span>
                  </button>
                );
              })}
            </div>
            <div className="ss-augment-time">
              <div
                style={{ width: Math.max(0, (pickTicks * 100) / (C.AUGMENT_PICK_TIME * C.HZ)) + '%' }}
              />
            </div>
          </aside>
        ) : (
          <div className="ss-loadout" aria-label="보유 증강">
            {Array.from({ length: C.AUGMENT_LIMIT }, (_, i) => {
              const id = owned[i] as AugmentId | undefined,
                info = id ? AUGMENT_INFO[id] : null;
              return (
                <span
                  key={i}
                  className={'ss-owned-augment ' + (info ? 'ss-owned-filled' : '')}
                  style={{ color: info?.color }}
                  title={info ? `${info.name} — ${info.description}` : '아직 획득하지 않은 증강'}
                  aria-label={info?.name ?? '빈 증강 슬롯'}
                >
                  {info?.icon ?? '·'}
                </span>
              );
            })}
          </div>
        )}
      </div>
      <div className="ss-footer">
        <div className="ss-hint">
          <span style={{ color: slotColor(slot) }}>P{slot + 1}</span>
          {paused ? (offer ? '전투 정지 · 미선택 시 자동 선택' : '선택 완료 · 전투 재개 대기 중') : selected ? '발사 지점을 선택하세요' : touch ? '탭 이동 · 스킬 선택 후 조준' : '클릭 이동 · 커서 방향 시전'}
        </div>
        <div className="ss-skills">
          {SKILLS.map((key) => {
            const { color, name, tip } = skillInfo[key];
            const cd = Math.max(0, (me?.ready[key] ?? 0) - tick) / C.HZ;
            const charging = key === 'R' && (me?.chargeUntil ?? 0) > tick;
            const rewind = key === 'E' && me?.rewind && me.rewind.until >= tick ? me.rewind : null;
            const baseCd = me ? skillCooldown(me, key) : C.CD[key];
            return (
              <button
                key={key}
                type="button"
                className="ss-skill"
                aria-pressed={key === selected}
                aria-label={rewind ? 'E 시간 역행' : key + ' ' + name}
                disabled={!playing || paused || (!rewind && cd > 0) || !!me?.chargeUntil || (me?.stunnedUntil ?? 0) > tick}
                title={rewind ? 'E · 원래 위치로 즉시 복귀' : `${key} · ${name} (${baseCd}초) — ${tip}`}
                style={{ color: rewind ? AUGMENT_INFO.rewind.color : color }}
                onClick={() => {
                  engine.current?.sound.unlock();
                  if (rewind) {
                    select(null);
                    engine.current?.command('E');
                  } else select(selected === key ? null : key);
                }}
              >
                <span className="ss-gem">
                  <Sigil skill={key} />
                  {rewind && (
                    <span className="ss-cd" style={{ background: '#38176999' }}>
                      <small>복귀</small>{((rewind.until - tick) / C.HZ).toFixed(1)}
                    </span>
                  )}
                  {!rewind && cd > 0 && (
                    <span
                      className="ss-cd"
                      style={{ background: `conic-gradient(#050819e6 ${(cd * 360) / baseCd}deg, #0508198c 0deg)` }}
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
                <span className="ss-name">{rewind ? '시간 역행' : name}</span>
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
