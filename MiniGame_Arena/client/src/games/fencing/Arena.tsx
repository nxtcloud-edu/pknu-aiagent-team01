import { memo } from 'react';
import { FENCING as C, type FencingState } from '@arena/shared';
import { slotColor } from '../../ui/theme';
import { useMediaQuery } from '../../ui/useMediaQuery';
import { Fighter } from './Fighter';

const slots = [0, 1] as const;
const range = (size: number) => Array.from({ length: size }, (_, i) => i);

// 정적인 관중석과 조명은 서버 틱마다 다시 그리지 않는다.
const Stage = memo(function Stage() {
  return (
    <g>
      <defs>
        <linearGradient id="f-sky" x2="0" y2="1">
          <stop stopColor="#050819" stopOpacity="0" />
          <stop offset=".68" stopColor="#27296d" /><stop offset="1" stopColor="#111444" />
        </linearGradient>
        <linearGradient id="f-floor" x2="0" y2="1">
          <stop stopColor="#121946" /><stop offset="1" stopColor="#343c87" />
        </linearGradient>
        <linearGradient id="f-light" x2="0" y2="1">
          <stop stopColor="white" stopOpacity=".21" /><stop offset="1" stopColor="white" stopOpacity="0" />
        </linearGradient>
        <pattern id="f-crowd" width="93" height="34" patternUnits="userSpaceOnUse">
          {[0,1,2,3].map(i => (
            <g key={i} transform={`translate(${12+i*23} ${i%2 ? 18 : 22})`}>
              <rect x="-10" y="-11" width="20" height="22" rx="8" fill="#090e30" />
              <path d="M-4 -4 v3 M4 -4 v3" stroke="#8592ff" strokeWidth="3" />
              {i%2 === 0 && <path d="M-11 4 l-3 -14" stroke={i ? '#ed75bd' : '#54bfea'} strokeWidth="3" />}
            </g>
          ))}
        </pattern>
      </defs>
      <rect x="-1800" y="-430" width="3600" height="442" fill="url(#f-sky)" />
      <g opacity=".35" stroke="#8991fe" fill="none">
        {[74,90,124,161].map(r => <circle key={r} cy="-146" r={r} strokeDasharray={r === 90 ? '3 7' : undefined} />)}
        <path d="M-540 -290 Q0 -168 540 -290 M-540 -267 Q0 -145 540 -267" />
      </g>
      <g transform="translate(0 -150)" opacity=".37" fill="#b0bbff">
        {[-1,1].map(d => <path key={d} transform={`scale(${d} 1)`} d="M-30 31 L-35 26 L-21 12 L-29 4 L-25 0 L-17 8 L22 -31 L36 -36 L31 -22 L-8 17 L0 25 L-4 29 L-12 21Z" />)}
        <path d="M-14 -37 L-19 -55 L-7 -47 L0 -61 L7 -47 L19 -55 L14 -37Z" fill="#ffd43b" />
      </g>
      {slots.map(i => (
        <g key={i} transform={`scale(${i ? -1 : 1} 1)`} fill={slotColor(i)}>
          <path d="M-610 -162 L-111 -112 V-26 H-610Z" fill="#10163f" />
          <path d="M-610 -162 L-111 -112 V-26 H-610Z" fill="url(#f-crowd)" opacity=".72" />
          <path d="M-610 -162 L-111 -112" stroke={slotColor(i)} strokeWidth="3" />
          <path d="M-393 -270 L-328 -256 L-328 -167 L-361 -152 L-393 -177Z" opacity=".68" />
          <path d="M-379 -222 L-361 -207 L-343 -214 V-204 L-361 -196 L-379 -211Z" fill="white" opacity=".8" />
          <path d="M-298 -307 H-213 L74 -12 H-267Z" fill="url(#f-light)" />
          <path d="M-509 -322 H-445 L-189 -15 H-463Z" fill="url(#f-light)" />
          {range(6).map(n => <rect key={n} x={-300+n*17} y={-309+n*2} width="12" height="7" rx="3" fill="#edf7ff" />)}
          {range(28).map(n => <circle key={n} cx={-25-(n*97)%470} cy={-108-(n*57)%219} r={n%3+1} opacity=".5" />)}
          <path d="M-516 -36 H-113 L-83 -16 H-516Z" fill="#070b27" />
          {range(13).map(n => <path key={n} d={`M${-485+n*29} -29 h19`} stroke={slotColor(i)} strokeWidth="4" />)}
        </g>
      ))}
      <path d="M-450 -19 H450 L519 45 H-519Z" fill="url(#f-floor)" stroke="#7e8acf" strokeWidth="2" />
      {range(19).map(i => <path key={i} d={`M${(i-9)*50} -18 L${(i-9)*57} 45`} stroke="white" opacity={i===9 ? .7 : .12} strokeWidth={i===9 ? 3 : 1} />)}
      <path d="M-519 45 H519 L501 69 H-501Z" fill="#080c2c" stroke="#343d77" strokeWidth="2" />
      {slots.map(i => (
        <g key={i} transform={`scale(${i ? -1 : 1} 1)`}>
          <path d="M-448 -16 L-512 43 H-440 L-388 -16Z" fill="#ff5a5f" opacity=".24" />
          <path d="M-450 -16 L-514 43" stroke="#ff646b" strokeWidth="8" />
          <path d="M-506 52 H-24" stroke={slotColor(i)} strokeWidth="5" />
          {range(21).map(n => <path key={n} d={`M${-420+n*20} 42 v${n%5 ? -4 : -10}`} stroke="#8c9bd7" strokeWidth="2" />)}
        </g>
      ))}
      <path d="M-12 50 L0 62 L12 50Z" fill="#ffd43b" />
    </g>
  );
});

function Sparks({ x, age }: { x: number; age: number }) {
  const k = Math.min(1, age / 24);
  return (
    <g transform={`translate(${x} -56)`} opacity={1-k}>
      <circle r={18+60*k} fill="none" stroke="white" strokeWidth="3" />
      {range(16).map(i => (
        <path key={i} transform={`rotate(${i*22.5}) translate(${10+68*k} 0)`} d={`M0 -4 L${i%2 ? 20 : 49} 0 L0 4Z`} fill={i%2 ? 'white' : '#ffd43b'} />
      ))}
    </g>
  );
}

export function Arena({ state, mine, compact }: { state: FencingState; mine: number; compact: boolean }) {
  const { players, pause, event, scorer, tick } = state;
  const short = useMediaQuery('(max-height: 510px) and (orientation: landscape)');
  const age = C.pause - pause;
  const hit = event === 'touch' || event === 'double';
  const parry = players.find(p => p.pose === 'stun');
  const shake = parry ? parry.age : hit ? age : 10;
  const offset = shake < 9 ? Math.sin(shake*2) * (9-shake) * .7 : 0;
  const mid = (players[0].x + players[1].x) / 2;
  // 세로 화면에서 가까운 두 선수를 확대하되 양쪽 끝선을 지나치지 않는다.
  const width = compact ? Math.min(1080, Math.max(545, players[1].x - players[0].x + 252)) : 1080;
  const center = Math.max(width/2 - 540, Math.min(540 - width/2, mid));
  const zoom = hit && age < 35 ? 1 + (1 - age/35)*.045 : 1;
  return (
    <svg className="h-full w-full overflow-visible" viewBox={`${center-width/2} ${short ? -205 : -305} ${width} ${short ? 276 : 392}`} aria-label="펜싱 경기장">
      <g transform={`translate(${offset} 0) scale(${zoom})`}>
        <Stage />
        {(scorer === 0 ? [1, 0] as const : slots).map(i => {
          const p = players[i];
          const lost = hit && scorer !== i;
          const recoil = lost ? Math.min(1, Math.max(0,(age-6)/18)) : 0;
          return (
            <g key={i} transform={`translate(${(i ? 1 : -1)*recoil*23} ${-Math.sin(recoil*Math.PI)*18})`}>
              <Fighter p={p} slot={i} tick={pause ? tick-age : tick} hit={lost} won={scorer === i} me={mine === i}
                distance={players[1].x - players[0].x} />
              {Math.abs(p.x) > C.edge - 100 && <path d={`M${p.x-21} 10 h42`} stroke="#ff5a5f" strokeWidth="5" />}
            </g>
          );
        })}
        {parry && <Sparks x={mid} age={parry.age} />}
        {hit && age < 24 && <Sparks x={scorer === null ? mid : players[1-scorer].x} age={age} />}
      </g>
    </svg>
  );
}
