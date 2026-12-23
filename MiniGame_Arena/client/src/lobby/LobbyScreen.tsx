import { useRef, useState, type FormEvent } from 'react';
import { ROOM_CODE_LENGTH, normalizeRoomCode, type GameId } from '@arena/shared';
import { GAME_MODULES, UPCOMING_GAMES } from '../games/registry';
import type { ClientGameModule } from '../games/types';
import { Button } from '../ui/Button';
import { Logo } from '../ui/Logo';
import { Panel } from '../ui/Panel';

interface Props {
  nickname: string;
  connected: boolean;
  onCreate: (gameId: GameId) => Promise<boolean>;
  onQuickJoin: (gameId: GameId) => Promise<boolean>;
  onJoin: (code: string) => Promise<boolean>;
  onChangeNickname: () => void;
}

export function LobbyScreen({ nickname, connected, onCreate, onQuickJoin, onJoin, onChangeNickname }: Props) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const run = async (task: () => Promise<boolean>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await task();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const submitJoin = (e: FormEvent) => {
    e.preventDefault();
    if (code.length === ROOM_CODE_LENGTH) void run(() => onJoin(code));
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-4 pb-12 pt-5 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Logo />
        <div className="flex items-center gap-2 rounded-full bg-navy-900/80 py-1.5 pl-3 pr-1.5 ring-1 ring-white/10">
          <span
            className={`size-2.5 rounded-full ${connected ? 'bg-ok shadow-[0_0_10px_var(--color-ok)]' : 'animate-pulse bg-danger'}`}
            title={connected ? '서버 연결됨' : '서버 연결 중'}
          />
          <span className="max-w-40 truncate text-sm font-bold">{nickname}</span>
          <Button size="xs" variant="ghost" onClick={onChangeNickname}>
            변경
          </Button>
        </div>
      </header>

      <Panel className="mt-8 flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-2xl">방 코드로 참가</h2>
          <p className="mt-1 text-sm text-white/60">
            친구에게 받은 숫자 {ROOM_CODE_LENGTH}자리를 입력하세요. 초대 링크를 붙여넣어도 돼요.
          </p>
        </div>
        <form onSubmit={submitJoin} className="flex shrink-0 gap-2">
          <input
            value={code}
            onChange={(e) => setCode(normalizeRoomCode(e.target.value))}
            inputMode="numeric"
            placeholder="0000"
            aria-label="방 코드"
            autoComplete="off"
            spellCheck={false}
            className="h-12 min-w-0 flex-1 rounded-2xl bg-navy-950/70 px-4 text-center font-display text-2xl tracking-[0.35em] text-accent outline-none ring-1 ring-white/15 placeholder:text-white/20 focus:ring-2 focus:ring-accent sm:w-40 sm:flex-none"
          />
          <Button type="submit" variant="secondary" disabled={!connected || busy || code.length !== ROOM_CODE_LENGTH}>
            참가
          </Button>
        </form>
      </Panel>

      {!connected && (
        <p className="mt-4 text-center text-sm text-danger">
          게임 서버에 연결하는 중입니다… 서버가 실행 중인지 확인하세요.
        </p>
      )}

      <section className="mt-10">
        <h1 className="font-display text-4xl sm:text-5xl">
          어떤 게임으로 <span className="text-accent">붙어볼까?</span>
        </h1>
        <p className="mt-2 text-white/60">친구와 방을 만들거나, 바로 입장으로 같은 게임의 상대를 만나세요.</p>
        <div className="mt-6 grid gap-5 md:grid-cols-2">
          {GAME_MODULES.map((mod) => (
            <GameCard
              key={mod.id}
              mod={mod}
              disabled={!connected || busy}
              onCreate={() => run(() => onCreate(mod.id))}
              onQuickJoin={() => run(() => onQuickJoin(mod.id))}
            />
          ))}
          {UPCOMING_GAMES.map((g) => (
            <ComingSoonCard key={g.key} title={g.title} tagline={g.tagline} />
          ))}
        </div>
      </section>
    </main>
  );
}

function GameCard({
  mod,
  disabled,
  onCreate,
  onQuickJoin,
}: {
  mod: ClientGameModule<GameId>;
  disabled: boolean;
  onCreate: () => void;
  onQuickJoin: () => void;
}) {
  const { meta } = mod;
  const Icon = meta.Icon;
  return (
    <Panel className="relative flex h-full flex-col overflow-hidden p-6 transition hover:-translate-y-0.5 hover:border-white/25">
      <div
        aria-hidden
        className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full opacity-25 blur-3xl"
        style={{ background: meta.accent }}
      />
      <div className="relative flex items-start gap-4 sm:gap-5">
        <div className="grid size-20 shrink-0 place-items-center rounded-2xl bg-navy-950/60 ring-1 ring-white/10 sm:size-28">
          <Icon className={`size-18 sm:size-20 ${meta.iconMotion ?? 'animate-spin-slow'}`} color={meta.accent} />
        </div>
        <div className="min-w-0">
          <h3 className="font-display text-2xl sm:text-3xl">{meta.title}</h3>
          <p className="mt-1 text-sm leading-relaxed text-white/65">{meta.tagline}</p>
        </div>
      </div>
      <div className="relative mt-auto grid grid-cols-2 gap-3 pt-6">
        <Button
          className="min-w-0 whitespace-nowrap"
          style={{ paddingInline: 8 }}
          variant="secondary"
          onClick={onCreate}
          disabled={disabled}
        >
          방 만들기
        </Button>
        <Button
          className="min-w-0 whitespace-nowrap"
          style={{ paddingInline: 8 }}
          onClick={onQuickJoin}
          disabled={disabled}
        >
          바로 입장
        </Button>
      </div>
    </Panel>
  );
}

function ComingSoonCard({ title, tagline }: { title: string; tagline: string }) {
  return (
    <div className="flex flex-col justify-between rounded-3xl border-2 border-dashed border-white/10 bg-navy-900/40 p-6">
      <div className="flex items-start gap-5">
        <div className="grid size-24 shrink-0 place-items-center rounded-2xl bg-navy-950/40 ring-1 ring-white/5 sm:size-28">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            className="size-10 text-white/25"
            aria-hidden
          >
            <rect x="4" y="11" width="16" height="10" rx="2.5" />
            <path d="M8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
        </div>
        <div>
          <span className="rounded-full bg-accent/10 px-2.5 py-0.5 font-display text-xs tracking-widest text-accent/80 ring-1 ring-accent/30">
            COMING SOON
          </span>
          <h3 className="mt-2 font-display text-3xl text-white/50">{title}</h3>
          <p className="mt-1 text-sm text-white/40">{tagline}</p>
        </div>
      </div>
      <div className="mt-6 flex justify-end">
        <Button variant="secondary" disabled>
          준비 중
        </Button>
      </div>
    </div>
  );
}
