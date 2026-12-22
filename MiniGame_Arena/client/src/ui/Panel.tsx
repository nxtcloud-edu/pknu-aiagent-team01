import type { HTMLAttributes } from 'react';

/** 로비·대기실·결과 화면이 공유하는 카드 컨테이너 */
export function Panel({ className = '', ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={`rounded-3xl border border-white/10 bg-navy-900/80 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.8)] backdrop-blur-sm ${className}`}
      {...rest}
    />
  );
}
