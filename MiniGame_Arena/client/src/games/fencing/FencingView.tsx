import { useEffect, useState } from 'react';
import { FENCING as C, type Fencer, type FencingMove, type FencingState, type PlayerSlot } from '@arena/shared';
import { KeyCap } from '../../ui/KeyCap';
import { slotColor } from '../../ui/theme';
import { useMediaQuery } from '../../ui/useMediaQuery';
import type { GameViewProps } from '../types';
import { Arena } from './Arena';
import { useFencingInput } from './useFencingInput';

const labels = { thrust: '찌르기', parry: '패링', lunge: '돌진', backstep: '백스텝' };
const messages = { touch: 'TOUCHÉ!', out: '라인 아웃!', double: '동시 득점!', void: '무효!' };

function Gauge({ player, slot }: { player: Fencer; slot: PlayerSlot }) {
  const color = slotColor(slot);
  return (
    <div className="w-full max-w-80">
      <div className={`flex items-center gap-2 ${slot ? 'flex-row-reverse' : ''}`}>
        <strong className="font-display text-3xl leading-none" style={{ color }}>{player.score}</strong>
        <div className={`flex flex-1 gap-1 ${slot ? 'flex-row-reverse' : ''}`}>
          {Array.from({ length: C.win }, (_,i) => (
            <div className="h-2 flex-1 -skew-x-12 rounded-sm sm:h-3" key={i}
              style={{ background: player.score > i ? color : '#ffffff24' }} />
          ))}
        </div>
      </div>
      <div className={`mt-1 flex items-center gap-2 ${slot ? 'flex-row-reverse' : ''}`}>
        <span className={`w-10 text-xs font-bold tabular-nums ${player.tired ? 'text-danger' : 'text-accent'}`}>
          ⚡{Math.ceil(player.stamina)}
        </span>
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
          <div className={`h-full ${slot ? 'ml-auto' : ''} ${player.tired || player.stamina < 15 ? 'bg-danger' : 'bg-accent'}`}
            style={{ width: player.stamina + '%' }} />
        </div>
      </div>
    </div>
  );
}

function TouchPad({ controls, player }: {
  controls: ReturnType<typeof useFencingInput>; player: Fencer;
}) {
  const actions: FencingMove[] = ['backstep','parry','thrust','lunge'];
  const base = 'touch-none rounded-2xl font-display ring-1 ring-inset ring-white/25 shadow-[0_4px_0_#03061b] active:translate-y-1 active:brightness-125';
  return (
    <div className="flex w-full max-w-4xl items-center justify-between gap-2 px-2 pb-1">
      <div className="flex gap-1.5">
        {([-1,1] as const).map(dir => (
          <button key={dir} aria-label={dir < 0 ? '왼쪽' : '오른쪽'} className={`${base} size-12 bg-navy-600 text-2xl sm:size-16`}
            onPointerDown={e => {
              e.currentTarget.setPointerCapture(e.pointerId);
              controls.press(String(e.pointerId),dir);
            }}
            onPointerUp={e => controls.release(String(e.pointerId))}
            onPointerCancel={e => controls.release(String(e.pointerId))}
            onLostPointerCapture={e => controls.release(String(e.pointerId))}>
            {dir < 0 ? '←' : '→'}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 landscape:grid-cols-4">
        {actions.map(action => (
          <button key={action} onPointerDown={() => controls.push(action)}
            className={`${base} h-11 min-w-16 px-2 text-sm sm:h-14 sm:min-w-20 ${action === 'thrust' ? 'bg-accent text-navy-950' : 'bg-navy-700'} ${player.stamina < C.moves[action].cost ? 'opacity-50' : ''}`}>
            {labels[action]} <small>{C.moves[action].cost}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

export function FencingView({ room, myId, subscribe, sendInput }: GameViewProps<'fencing'>) {
  const [state, setState] = useState<FencingState | null>(null);
  const touch = useMediaQuery('(any-pointer: coarse)');
  const compact = useMediaQuery('(orientation: portrait)');
  const mine = room.players.find(p => p.id === myId)?.slot ?? 0;
  const controls = useFencingInput(room.status === 'playing', mine, sendInput);
  useEffect(() => subscribe(setState), [subscribe]);
  if (!state) return null;
  const { players, event, scorer, timeLeft, overtime } = state;
  const block = players.findIndex(p => p.pose === 'stun');
  const banner = event ? messages[event] : block >= 0 ? 'PARRY!' : players[mine].tired ? '스태미나 부족' : null;
  const highlight = scorer ?? (block === 0 ? 1 : block === 1 ? 0 : null);
  return (
    <div className="relative isolate flex h-full touch-none select-none flex-col items-center overflow-hidden"
      onContextMenu={e => e.preventDefault()}
      onPointerDown={e => {
        if (e.pointerType !== 'mouse' || (e.target as Element).closest('button')) return;
        if (e.button === 0 || e.button === 2) controls.push(e.button === 0 ? 'thrust' : 'parry');
      }}>
      <div className="z-10 mt-[min(2vh,20px)] flex w-[95%] max-w-4xl items-center justify-center gap-3 rounded-2xl bg-navy-900/85 px-3 py-2 ring-1 ring-white/10 sm:gap-7 sm:px-6">
        <Gauge player={players[0]} slot={0} />
        <div className="min-w-12 text-center font-display">
          <div className="text-[10px] tracking-widest text-white/60">{overtime ? 'GOLDEN' : 'TIME'}</div>
          <div className={`text-3xl leading-none tabular-nums ${overtime || timeLeft <= 10 ? 'text-accent' : ''}`}>{overtime ? 'OT' : timeLeft}</div>
        </div>
        <Gauge player={players[1]} slot={1} />
      </div>
      <div className="relative min-h-0 w-full max-w-[1500px] flex-1">
        <Arena state={state} mine={mine} compact={compact} />
        {compact && (
          <div aria-label="선수 위치" className="absolute inset-x-[16%] bottom-[14%] flex h-4 items-center border-x-2 border-danger">
            <div className="h-0.5 w-full bg-white/25" />
            <div className="absolute left-1/2 h-2 w-px bg-white/60" />
            {([0, 1] as const).map(i => (
              <div key={i} className="absolute size-2.5 -translate-x-1/2 rounded-full"
                style={{ left: (50 + players[i].x * 50 / C.edge) + '%', background: slotColor(i) }} />
            ))}
          </div>
        )}
        {banner && (
          <div key={banner} className="pointer-events-none absolute inset-x-0 top-[6%] text-center font-display">
            <div className="animate-pop text-[clamp(24px,6vmin,66px)] leading-none drop-shadow-[0_4px_0_#050819]"
              style={{ color: highlight === null ? '#ffd43b' : slotColor(highlight) }}>{banner}</div>
            {event && <span className="rounded-full bg-navy-950/75 px-3 py-1 text-sm">
              {scorer !== null ? (mine === scorer ? '내 득점 +1' : '상대 득점 +1') : event === 'double' ? '양쪽 +1' : '다시 한 번!'}
            </span>}
          </div>
        )}
      </div>
      <div className="z-10 flex w-full shrink-0 justify-center pb-[max(10px,env(safe-area-inset-bottom))]">
        {touch ? <TouchPad controls={controls} player={players[mine]} /> : (
          <div className="flex flex-wrap justify-center gap-x-5 gap-y-2 px-2 text-sm text-white/80">
            <span><KeyCap>A</KeyCap> <KeyCap>D</KeyCap> 이동</span>
            <span><KeyCap>{mine === 0 ? '→ → / D D' : '← ← / A A'}</KeyCap> 돌진 찌르기</span>
            <span><KeyCap>{mine === 0 ? '← ← / A A' : '→ → / D D'}</KeyCap> 백스텝</span>
            <span><KeyCap>좌클릭 / J</KeyCap> 찌르기</span>
            <span><KeyCap>우클릭 / K</KeyCap> 패링</span>
          </div>
        )}
      </div>
    </div>
  );
}
