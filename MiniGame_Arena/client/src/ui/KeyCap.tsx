import type { ReactNode } from 'react';

export function KeyCap({ children, active = false }: { children: ReactNode; active?: boolean }) {
  return (
    <kbd
      className={`inline-grid h-7 min-w-7 place-items-center rounded-lg px-1.5 font-display text-xs shadow-[0_3px_0_0_rgba(0,0,0,0.45)] ring-1 ring-inset ${
        active ? 'bg-accent text-navy-950 ring-accent' : 'bg-navy-700 text-white ring-white/20'
      }`}
    >
      {children}
    </kbd>
  );
}

export interface ControlHint {
  keys: string[];
  label: string;
}

export function ControlsList({ controls }: { controls: ControlHint[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-white/70">
      {controls.map((c) => (
        <span key={c.label} className="flex items-center gap-1">
          {c.keys.map((k) => (
            <KeyCap key={k}>{k}</KeyCap>
          ))}
          <span className="ml-1.5">{c.label}</span>
        </span>
      ))}
    </div>
  );
}
