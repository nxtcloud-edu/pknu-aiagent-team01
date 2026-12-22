export interface Toast {
  id: number;
  kind: 'info' | 'warn';
  message: string;
}

export function Toasts({ toasts }: { toasts: Toast[] }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-50 flex flex-col items-center gap-2 px-4">
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className={`animate-rise rounded-2xl px-4 py-2.5 text-sm font-bold shadow-lg ring-1 backdrop-blur ${
            t.kind === 'warn' ? 'bg-danger/20 text-red-100 ring-danger/50' : 'bg-navy-800/90 text-white ring-white/15'
          }`}
        >
          {t.message}
        </div>
      ))}
    </div>
  );
}
