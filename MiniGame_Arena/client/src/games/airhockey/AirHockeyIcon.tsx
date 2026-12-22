import { useId } from 'react';

/** 위에서 내려다본 말렛과 날아가는 퍽 SVG (로비 카드·대기실 아바타) */
export function AirHockeyIcon({ className, color = '#a78bfa' }: { className?: string; color?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const bodyId = `mallet-${uid}`;
  const knobId = `knob-${uid}`;
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <defs>
        <radialGradient id={bodyId} cx="0.35" cy="0.3" r="0.75">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.55" />
          <stop offset="0.55" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="1" stopColor="#000000" stopOpacity="0.3" />
        </radialGradient>
        <radialGradient id={knobId} cx="0.38" cy="0.32" r="0.7">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor={color} />
        </radialGradient>
      </defs>

      {/* 퍽이 날아간 자국 */}
      <g stroke="#ffd43b" strokeLinecap="round" strokeWidth="3.5">
        <path d="M58 61 L66 67" strokeOpacity="0.85" />
        <path d="M63 54 L70 59.5" strokeOpacity="0.5" />
        <path d="M55 69 L61 73.5" strokeOpacity="0.5" />
      </g>
      {/* 퍽 */}
      <circle cx="78" cy="77" r="14" fill="#0a0f2e" />
      <circle cx="78" cy="77" r="11.5" fill="#ffd43b" />
      <circle cx="78" cy="77" r="6.5" fill="none" stroke="#a87f00" strokeWidth="2" />

      {/* 말렛 */}
      <circle cx="40" cy="40" r="35" fill="#0a0f2e" />
      <circle cx="40" cy="40" r="31.5" fill={color} />
      <circle cx="40" cy="40" r="31.5" fill={`url(#${bodyId})`} />
      <circle cx="40" cy="40" r="20" fill="none" stroke="#000000" strokeOpacity="0.28" strokeWidth="3" />
      <circle cx="40" cy="40" r="13" fill={`url(#${knobId})`} stroke="#0a0f2e" strokeWidth="2.5" />
      <path d="M15 33 A26 26 0 0 1 30 15" fill="none" stroke="#ffffff" strokeOpacity="0.75" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
