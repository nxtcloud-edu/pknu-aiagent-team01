import { useState, type FormEvent } from 'react';
import { NICKNAME_MAX_LENGTH, sanitizeNickname } from '@arena/shared';
import { Button } from '../ui/Button';
import { Logo } from '../ui/Logo';
import { Panel } from '../ui/Panel';

interface Props {
  initialName: string;
  inviteCode: string | null;
  onSubmit: (nickname: string) => void;
}

export function NicknameScreen({ initialName, inviteCode, onSubmit }: Props) {
  const [name, setName] = useState(initialName);
  const nickname = sanitizeNickname(name);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (nickname) onSubmit(nickname);
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center px-4 py-10">
      <div className="animate-float">
        <Logo size="lg" />
      </div>
      <p className="mt-5 text-center text-white/65">
        회원가입 없이 닉네임만 정하면 끝!
        <br />
        친구와 1:1 실시간 미니게임 대결
      </p>

      <Panel className="mt-8 w-full p-6">
        {inviteCode && (
          <div className="mb-5 rounded-2xl bg-accent/10 px-4 py-3 text-sm text-accent ring-1 ring-accent/30">
            초대받은 방 <b className="font-display tracking-[0.2em]">{inviteCode}</b> 으로 바로 입장합니다.
          </div>
        )}
        <form onSubmit={submit}>
          <label htmlFor="nickname" className="font-display text-lg">
            닉네임
          </label>
          <input
            id="nickname"
            autoFocus
            autoComplete="off"
            value={name}
            maxLength={NICKNAME_MAX_LENGTH}
            onChange={(e) => setName(e.target.value)}
            placeholder={`최대 ${NICKNAME_MAX_LENGTH}자`}
            className="mt-2 h-14 w-full rounded-2xl bg-navy-950/70 px-5 text-lg font-bold outline-none ring-1 ring-white/15 placeholder:text-white/25 focus:ring-2 focus:ring-p1"
          />
          <Button type="submit" size="lg" className="mt-5 w-full" disabled={!nickname}>
            {inviteCode ? '입장하기' : '시작하기'}
          </Button>
        </form>
      </Panel>
    </main>
  );
}
