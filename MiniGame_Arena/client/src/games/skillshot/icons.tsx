import { SKILLSHOT as C, type ShotKey } from '@arena/shared';

export function Gauntlet({ className, color = '#64f5cd' }: { className?: string; color?: string }) {
  return (
    <svg className={className} viewBox="0 0 92 92" fill="none" aria-hidden>
      <g transform="rotate(32 46 46)" stroke="#070c24" strokeWidth="3" strokeLinejoin="round">
        <path d="M22 55 17 29l5-10h47l4 9-6 28-10 7H34z" fill="#394473" />
        {[0, 1, 2, 3].map((i) => (
          <path
            key={i}
            transform={`translate(${15 + i * 15} ${i === 0 || i === 3 ? 6 : 0})`}
            d="M0 22 2 10l6-3 6 3 1 14-3 6H3z"
            fill={color}
          />
        ))}
        <path d="M67 40 77 24l7 5-7 24-17 12-2-13z" fill="#e2edff" />
        <path d="M18 30 61 27l9 8-5 21-20 12-21-11z" fill={color} />
        <path d="M24 48 45 61l20-14-1 11-20 13-19-12z" fill="#43659c" />
        <path d="M19 60 45 68l24-11-3 20-22 6-20-4z" fill="#deeaff" />
        <path d="m33 44 11-12 13 11-12 13z" fill="#071837" />
        <path d="m39 44 5-6 6 5-5 6z" fill="white" stroke="none" />
        <path d="m25 69 20 6 18-8" stroke="#879cd2" />
      </g>
      <path
        d="M19 4 22 14 32 17 22 20 19 30 16 20 6 17 16 14ZM81 61 83 67 90 69 83 71 81 78 79 71 72 69 79 67Z"
        fill="#ffdf67"
      />
    </svg>
  );
}

export const skillInfo = {
  Q: { color: '#58e6ff', name: '에너지탄', tip: `피해 1 · 적중 시 Q 포함 모든 쿨타임 ${C.REFUND}초 감소` },
  W: { color: '#ffd45f', name: '표식 구체', tip: '4초간 표식 · 다음 Q 또는 R에 추가 피해 2' },
  E: { color: '#77ffbc', name: '순간이동', tip: '커서 방향으로 순간이동' },
  R: { color: '#db9bff', name: '파동포', tip: '0.8초 충전 · 넓은 파동으로 피해 3' },
} as const;

export function Sigil({ skill }: { skill: ShotKey }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {skill === 'Q' && (
        <>
          <path d="M5 41 20 16Q26 5 41 7q2 14-10 21Z" fill="currentColor" opacity=".35" />
          <path d="m5 31 14-19M17 42l20-16M7 41l19-19" />
          <path d="M18 30 26 15q4-6 12-5-1 9-6 12Z" fill="white" />
        </>
      )}
      {skill === 'W' && (
        <>
          <circle cx="24" cy="24" r="15" opacity=".75" />
          <path d="M24 3v9m0 24v9M3 24h9m24 0h9" />
          <path d="m24 14 8 10-8 10-8-10Z" fill="white" />
          <path d="m9 10 3 3m24 22 3 3m-3-25 3-3M9 38l3-3" />
        </>
      )}
      {skill === 'E' && (
        <>
          <path d="m6 18 11-11-5 15 4 10-11 9 4-15z" fill="currentColor" opacity=".35" />
          <path d="m14 40 11-20-6-3L39 5 28 25l6 3Z" fill="white" />
          <path d="M36 18h8m-4-4v8M7 9h6m-3-3v6" />
        </>
      )}
      {skill === 'R' && (
        <>
          <path d="M4 34Q5 8 37 5L24 14l16-1L13 40l1-16Z" fill="currentColor" opacity=".32" />
          <path d="M5 27Q8 10 28 5m-8 38q19-4 23-23" />
          <path d="M7 41 24 16l18-10-10 18Z" fill="white" />
          <path d="m7 24 9-9m8 25 10-10" />
        </>
      )}
    </svg>
  );
}
