import type { GameResult, PlayerInfo, RoomState } from '@arena/shared';
import type { Outcome } from '../games/types';
import { Button } from '../ui/Button';
import { Panel } from '../ui/Panel';
import { slotColor } from '../ui/theme';

export function CountdownOverlay({ value }: { value: number }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-30 grid place-items-center bg-navy-950/35">
      <div className="text-center">
        <div
          key={value}
          className="animate-pop font-display text-[8rem] leading-none text-accent drop-shadow-[0_0_30px_rgba(255,212,59,0.6)] sm:text-[11rem]"
        >
          {value}
        </div>
        <p className="mt-2 font-display text-xl text-white/80">준비하세요!</p>
      </div>
    </div>
  );
}

export function GoOverlay() {
  return (
    <div className="pointer-events-none absolute inset-0 z-30 grid place-items-center">
      <div className="animate-pop font-display text-[8rem] leading-none text-ok drop-shadow-[0_0_30px_rgba(163,230,53,0.6)] sm:text-[10rem]">
        GO!
      </div>
    </div>
  );
}

const TITLE: Record<Outcome, string> = { win: '승리!', lose: '패배…', draw: '무승부' };
const TONE: Record<Outcome, string> = { win: 'text-accent', lose: 'text-p2', draw: 'text-white' };
const DEFAULT_DETAIL: Record<Outcome, string> = {
  win: '멋진 승리입니다!',
  lose: '아쉽네요. 한 판 더?',
  draw: '승부를 가리지 못했어요.',
};

interface ResultProps {
  room: RoomState;
  myId: string;
  describe?: (result: GameResult, outcome: Outcome) => string;
  onReady: (ready: boolean) => void;
  onLeave: () => void;
}

export function ResultOverlay({ room, myId, describe, onReady, onLeave }: ResultProps) {
  const result = room.lastResult;
  const me = room.players.find((p) => p.id === myId);
  const rival = room.players.find((p) => p.id !== myId);
  const outcome: Outcome = !result?.winnerId ? 'draw' : result.winnerId === myId ? 'win' : 'lose';
  const detail = result ? (describe?.(result, outcome) ?? DEFAULT_DETAIL[outcome]) : '';

  return (
    <div className="absolute inset-0 z-30 grid place-items-center bg-navy-950/60 px-4 backdrop-blur-[2px]">
      <Panel className="animate-rise w-full max-w-md p-8 text-center">
        <p className="font-display text-sm tracking-[0.3em] text-white/45">ROUND {room.round} RESULT</p>
        <h2 className={`mt-2 font-display text-7xl ${TONE[outcome]}`}>{TITLE[outcome]}</h2>
        <p className="mt-3 text-white/75">{detail}</p>

        <div className="mt-6 flex items-center justify-center gap-5">
          <Score player={room.players.find((p) => p.slot === 0)} />
          <span className="font-display text-3xl text-white/25">:</span>
          <Score player={room.players.find((p) => p.slot === 1)} />
        </div>

        <div className="mt-8 flex flex-col gap-3">
          <Button size="lg" variant={me?.ready ? 'secondary' : 'primary'} onClick={() => onReady(!me?.ready)}>
            {me?.ready ? '상대를 기다리는 중… (취소)' : '재경기'}
          </Button>
          {rival && !rival.connected ? (
            <p className="animate-pulse text-sm font-bold text-danger">{rival.nickname}님의 연결이 끊겼어요. 재접속을 기다리는 중…</p>
          ) : (
            rival?.ready &&
            !me?.ready && <p className="animate-pulse text-sm font-bold text-ok">{rival.nickname}님이 재경기를 원해요!</p>
          )}
          <Button variant="ghost" onClick={onLeave}>
            로비로 나가기
          </Button>
        </div>
      </Panel>
    </div>
  );
}

/** 서버와 연결이 끊긴 동안 방 화면 위에 표시 — 다시 연결되면 같은 자리로 자동 복귀 */
export function ReconnectOverlay() {
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-navy-950/75 px-4 backdrop-blur-sm" role="alert">
      <Panel className="animate-rise w-full max-w-sm p-7 text-center">
        <div className="mx-auto size-12 animate-spin rounded-full border-4 border-white/15 border-t-accent" />
        <h2 className="mt-4 font-display text-2xl">다시 연결하는 중…</h2>
        <p className="mt-2 text-sm leading-relaxed text-white/65">
          서버와 연결이 끊어졌어요. 연결되면 원래 자리로 자동으로 돌아갑니다.
        </p>
      </Panel>
    </div>
  );
}

function Score({ player }: { player?: PlayerInfo }) {
  if (!player) return null;
  const color = slotColor(player.slot);
  return (
    <div className="min-w-0 text-center">
      <div className="font-display text-5xl tabular-nums" style={{ color }}>
        {player.wins}
      </div>
      <div className="max-w-32 truncate text-xs text-white/55">{player.nickname}</div>
    </div>
  );
}
