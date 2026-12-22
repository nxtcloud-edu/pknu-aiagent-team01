import { useId } from 'react';

/** 위에서 내려다본 팽이 SVG (로비 카드·대기실 아바타) */
export function SpinTopIcon({ className, color = '#22d3ee' }: { className?: string; color?: string }) {
  const metalId = `metal-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <defs>
        <linearGradient id={metalId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f8fafc" />
          <stop offset="0.45" stopColor="#a5b4cb" />
          <stop offset="1" stopColor="#3f4a63" />
        </linearGradient>
      </defs>
      <circle cx="50" cy="50" r="48" fill="#0a0f2e" />
      <circle cx="50" cy="50" r="45" fill={`url(#${metalId})`} />
      <circle cx="50" cy="50" r="36" fill={color} />
      <g fill="#ffffff" fillOpacity="0.42">
        {[0, 120, 240].map((deg) => (
          <path key={deg} d="M50 50 Q66 22 86 46 Q68 44 50 50Z" transform={`rotate(${deg} 50 50)`} />
        ))}
      </g>
      <path d="M50 9 A41 41 0 0 1 86 30" fill="none" stroke="#fff" strokeOpacity="0.8" strokeWidth="4" strokeLinecap="round" />
      <circle cx="50" cy="50" r="14" fill="#0a0f2e" stroke={color} strokeWidth="4" />
      <circle cx="50" cy="50" r="5.5" fill="#fff" />
    </svg>
  );
}
