import type { PlayerInfo, RoomState } from '@arena/shared';
import { Button } from '../ui/Button';
import { slotColor, slotLabel } from '../ui/theme';

interface Props {
  room: RoomState;
  myId: string;
  title: string;
  onLeave: () => void;
}

/** 모든 게임 화면 상단에 공통으로 붙는 대전 정보 바 */
export function GameHeader({ room, myId, title, onLeave }: Props) {
  const p1 = room.players.find((p) => p.slot === 0);
  const p2 = room.players.find((p) => p.slot === 1);

  const leave = () => {
    const inGame = room.status === 'playing' || room.status === 'countdown';
    if (inGame && !window.confirm('지금 나가면 패배 처리됩니다. 나갈까요?')) return;
    onLeave();
  };

  return (
    <header className="relative z-20 flex items-center gap-3 border-b border-white/10 bg-navy-950/70 px-3 py-2.5 backdrop-blur sm:px-5">
      <PlayerTag player={p1} isMe={p1?.id === myId} />
      <div className="shrink-0 text-center">
        <div className="text-[11px] font-bold tracking-wider text-white/50">
          {title} · ROUND {room.round}
        </div>
        <div className="font-display text-2xl leading-tight tabular-nums">
          <span className="text-p1">{p1?.wins ?? 0}</span>
          <span className="mx-2 text-white/30">:</span>
          <span className="text-p2">{p2?.wins ?? 0}</span>
        </div>
      </div>
      <PlayerTag player={p2} isMe={p2?.id === myId} alignRight />
      <Button variant="ghost" size="xs" onClick={leave} aria-label="방 나가기">
        나가기
      </Button>
    </header>
  );
}

function PlayerTag({ player, isMe, alignRight = false }: { player?: PlayerInfo; isMe: boolean; alignRight?: boolean }) {
  if (!player) return <div className="flex-1" />;
  const color = slotColor(player.slot);
  return (
    <div className={`flex min-w-0 flex-1 items-center gap-2.5 ${alignRight ? 'flex-row-reverse text-right' : ''}`}>
      <span className="size-3 shrink-0 rounded-full" style={{ background: color, boxShadow: `0 0 12px ${color}` }} />
      <div className="min-w-0">
        <div className="truncate font-display text-lg leading-tight" style={{ color }}>
          {player.nickname}
        </div>
        {player.connected ? (
          <div className="text-xs text-white/50">
            {slotLabel(player.slot)}
            {isMe ? ' · 나' : ''}
          </div>
        ) : (
          <div className="animate-pulse text-xs font-bold text-danger">연결 끊김</div>
        )}
      </div>
    </div>
  );
}
