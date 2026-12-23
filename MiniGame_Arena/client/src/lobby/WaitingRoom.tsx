import { useState } from 'react';
import { COUNTDOWN_SEC, MAX_PLAYERS, type PlayerInfo, type PlayerSlot, type RoomState } from '@arena/shared';
import { getGameModule } from '../games/registry';
import type { GameMeta } from '../games/types';
import { buildInviteLink, copyText, useShareTarget, type ShareScope } from '../net/share';
import { Button } from '../ui/Button';
import { ControlsList } from '../ui/KeyCap';
import { Panel } from '../ui/Panel';
import { slotColor, slotLabel } from '../ui/theme';

interface Props {
  room: RoomState;
  myId: string;
  onReady: (ready: boolean) => void;
  onLeave: () => void;
}

const SCOPE_INFO: Record<ShareScope, { label: string; tone: string; hint: string }> = {
  'same-network': {
    label: '같은 네트워크',
    tone: 'bg-p1/15 text-p1 ring-p1/40',
    hint: '같은 와이파이·공유기에 연결된 친구가 열 수 있어요. 학교·회사 와이파이는 기기끼리 연결이 막혀 있을 수 있어요.',
  },
  internet: {
    label: '인터넷 공개',
    tone: 'bg-ok/15 text-ok ring-ok/40',
    hint: '인터넷이 되는 곳이라면 어디서든 열 수 있는 링크예요.',
  },
  'this-device': {
    label: '이 컴퓨터 전용',
    tone: 'bg-danger/15 text-danger ring-danger/40',
    hint: '네트워크 주소를 찾지 못해 이 컴퓨터에서만 열리는 링크예요. 와이파이 연결을 확인해 주세요.',
  },
};

export function WaitingRoom({ room, myId, onReady, onLeave }: Props) {
  const { meta } = getGameModule(room.gameId);
  const me = room.players.find((p) => p.id === myId);
  const rival = room.players.find((p) => p.id !== myId);
  const full = room.players.length === MAX_PLAYERS;
  const quick = room.mode === 'quick';
  const share = useShareTarget();
  const link = share ? buildInviteLink(share.origin, room.code) : null;
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);

  const copy = async (text: string, kind: 'code' | 'link') => {
    if (await copyText(text)) {
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 1600);
    } else {
      window.prompt('아래 내용을 복사해 친구에게 보내세요', text);
    }
  };

  const rivalOffline = !!rival && !rival.connected;
  const canReady = full && !rivalOffline;
  const readyLabel = !full
    ? '상대를 기다리는 중…'
    : rivalOffline
      ? '상대 재접속 대기 중…'
      : me?.ready
        ? '준비 취소'
        : '준비 완료!';
  const hint = !full
    ? quick
      ? '상대를 찾고 있어요. 기다리는 동안 아래에서 조작법을 확인해 주세요.'
      : '친구가 들어오면 준비할 수 있어요.'
    : rivalOffline
      ? '상대가 다시 연결되면 준비할 수 있어요.'
      : me?.ready
        ? '상대가 준비하면 바로 시작합니다!'
        : `둘 다 준비하면 ${COUNTDOWN_SEC}초 뒤 시작합니다.`;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col px-4 pb-12 pt-5 sm:px-6">
      <header className="flex items-center justify-between gap-3">
        <Button variant="ghost" size="sm" onClick={onLeave}>
          ← 로비로
        </Button>
        <span
          className="rounded-full bg-navy-900/80 px-4 py-1.5 font-display text-sm ring-1 ring-white/10"
          style={{ color: meta.accent }}
        >
          {meta.title} 대기실
        </span>
      </header>

      <Panel className="mt-6 p-6 text-center sm:p-8">
        {quick && (
          <p role="status" className="mb-4 font-bold text-ok">
            {rivalOffline
              ? '상대의 재접속을 기다리고 있어요…'
              : full
                ? '상대를 찾았어요! 조작법을 확인하고 준비해 주세요.'
                : '같은 게임의 상대를 찾고 있어요…'}
          </p>
        )}
        <p className="font-display text-sm tracking-[0.3em] text-white/45">ROOM CODE</p>
        <div className="mt-3 flex justify-center gap-2 sm:gap-3" aria-label={`방 코드 ${room.code}`}>
          {room.code.split('').map((ch, i) => (
            <span
              key={i}
              className="grid h-16 w-14 place-items-center rounded-2xl bg-navy-950/70 font-display text-4xl text-accent shadow-[inset_0_-5px_0_rgba(0,0,0,0.35)] ring-1 ring-accent/30 sm:h-20 sm:w-16 sm:text-5xl"
            >
              {ch}
            </span>
          ))}
        </div>

        <div className="mx-auto mt-6 max-w-xl rounded-2xl bg-navy-950/60 p-4 text-left ring-1 ring-white/10">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white/55">초대 링크</span>
            {share && (
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ${SCOPE_INFO[share.scope].tone}`}>
                {SCOPE_INFO[share.scope].label}
              </span>
            )}
          </div>
          <p className="mt-1.5 break-all font-mono text-sm text-p1" data-testid="invite-link">
            {link ?? '주소 확인 중…'}
          </p>
        </div>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button size="sm" onClick={() => link && copy(link, 'link')} disabled={!link}>
            {copied === 'link' ? '복사됨!' : '초대 링크 복사'}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => copy(room.code, 'code')}>
            {copied === 'code' ? '복사됨!' : '코드만 복사'}
          </Button>
        </div>
        {share && (
          <p className="mx-auto mt-3 max-w-xl text-xs leading-relaxed text-white/50">{SCOPE_INFO[share.scope].hint}</p>
        )}
      </Panel>

      <div className="mt-6 grid items-stretch gap-4 sm:grid-cols-[1fr_auto_1fr]">
        <SlotCard player={room.players.find((p) => p.slot === 0)} slot={0} myId={myId} meta={meta} quick={quick} />
        <div className="grid place-items-center font-display text-3xl text-white/30">VS</div>
        <SlotCard player={room.players.find((p) => p.slot === 1)} slot={1} myId={myId} meta={meta} quick={quick} />
      </div>

      <div className="mt-8 flex flex-col items-center gap-3">
        <Button
          size="lg"
          className="min-w-64"
          variant={!canReady || me?.ready ? 'secondary' : 'primary'}
          disabled={!canReady}
          onClick={() => onReady(!me?.ready)}
        >
          {readyLabel}
        </Button>
        <p className="text-sm text-white/55">{hint}</p>
      </div>

      <Panel className="mt-8 grid gap-6 p-6 sm:grid-cols-2">
        <div>
          <h3 className="font-display text-lg text-white/85">조작법</h3>
          <div className="mt-3">
            <ControlsList controls={meta.controls} />
          </div>
        </div>
        <div>
          <h3 className="font-display text-lg text-white/85">규칙</h3>
          <ul className="mt-3 space-y-1.5 text-sm text-white/65">
            {meta.rules.map((rule) => (
              <li key={rule} className="flex gap-2">
                <span className="text-accent">▸</span>
                {rule}
              </li>
            ))}
          </ul>
        </div>
      </Panel>
    </main>
  );
}

function SlotCard({
  player,
  slot,
  myId,
  meta,
  quick,
}: {
  player?: PlayerInfo;
  slot: PlayerSlot;
  myId: string;
  meta: GameMeta;
  quick: boolean;
}) {
  const { Icon } = meta;
  const color = slotColor(slot);
  if (!player) {
    return (
      <div className="flex min-h-56 flex-col items-center justify-center rounded-3xl border-2 border-dashed border-white/15 bg-navy-900/30 p-6 text-center">
        <div className="size-20 animate-pulse rounded-full border-2 border-dashed border-white/25" />
        <p className="mt-4 font-display text-xl text-white/60">빈 자리</p>
        <p className="mt-1 text-sm text-white/40">
          {quick ? '같은 게임을 선택한 상대를 기다리는 중이에요' : '초대 링크나 방 코드를 친구에게 보내세요'}
        </p>
      </div>
    );
  }
  const isMe = player.id === myId;
  return (
    <Panel
      className={`flex min-h-56 flex-col items-center justify-center p-6 text-center ${player.connected ? '' : 'opacity-60'}`}
      style={{ borderColor: `${color}66`, boxShadow: `0 0 50px -18px ${color}` }}
    >
      <Icon
        className={`size-20 ${player.ready ? (meta.iconMotion ?? 'animate-spin-slow') : ''} ${player.connected ? '' : 'grayscale'}`}
        color={color}
      />
      <div className="mt-3 flex max-w-full items-center gap-2">
        <span className="rounded-md px-1.5 py-0.5 font-display text-xs text-navy-950" style={{ background: color }}>
          {slotLabel(slot)}
        </span>
        <span className="truncate font-display text-2xl" style={{ color }}>
          {player.nickname}
        </span>
      </div>
      <p className="mt-1 text-xs text-white/50">
        {isMe ? '나' : '상대'}
        {player.wins > 0 ? ` · ${player.wins}승` : ''}
      </p>
      {player.connected ? (
        <span
          className={`mt-3 rounded-full px-3 py-1 font-display text-sm ring-1 ${
            player.ready ? 'bg-ok/15 text-ok ring-ok/40' : 'bg-white/5 text-white/50 ring-white/10'
          }`}
        >
          {player.ready ? 'READY!' : '준비 중'}
        </span>
      ) : (
        <span className="mt-3 animate-pulse rounded-full bg-danger/15 px-3 py-1 font-display text-sm text-danger ring-1 ring-danger/40">
          연결 끊김 · 재접속 대기
        </span>
      )}
    </Panel>
  );
}
