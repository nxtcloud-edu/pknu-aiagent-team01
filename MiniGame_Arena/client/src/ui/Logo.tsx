function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden>
      <rect x="2" y="2" width="36" height="36" rx="11" fill="#10184a" stroke="#ffd43b" strokeWidth="2.5" />
      <path d="M23 7 L12 22 H19 L17 33 L28 17 H21 Z" fill="#ffd43b" />
    </svg>
  );
}

export function Logo({ size = 'md' }: { size?: 'md' | 'lg' }) {
  if (size === 'lg') {
    return (
      <div className="flex flex-col items-center gap-4 text-center">
        <LogoMark className="size-16 drop-shadow-[0_0_24px_rgba(255,212,59,0.45)]" />
        <h1 className="font-display text-6xl leading-[0.85] sm:text-7xl">
          <span className="block text-p1 drop-shadow-[0_0_18px_rgba(34,211,238,0.45)]">MINIGAME</span>
          <span className="block text-p2 drop-shadow-[0_0_18px_rgba(255,79,163,0.45)]">ARENA</span>
        </h1>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark className="size-9" />
      <span className="font-display text-2xl leading-none">
        <span className="text-p1">MINIGAME</span> <span className="text-p2">ARENA</span>
      </span>
    </div>
  );
}
