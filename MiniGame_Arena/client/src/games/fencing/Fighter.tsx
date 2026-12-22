import { useId } from 'react';
import { FENCING as C, type Fencer, type PlayerSlot } from '@arena/shared';
import { slotColor } from '../../ui/theme';

const ink = '#060925';
const gold = '#ffd43b';

function Helmet({ bunny, color, expression, tilt }: {
  bunny: boolean; color: string; expression: 'hit' | 'strike' | 'idle' | 'happy'; tilt: number;
}) {
  const id = useId();
  return (
    <g stroke={ink} strokeWidth="4" strokeLinejoin="round" fill={color}>
      <defs>
        <linearGradient id={id} x2="0.3" y2="1">
          <stop stopColor="#fff" /><stop offset=".33" stopColor={color} /><stop offset=".87" stopColor={color} />
          <stop offset="1" stopColor="#5555ae" />
        </linearGradient>
      </defs>
      {bunny ? [-23, 9].map((x,i) => (
        <g key={x} transform={`translate(${x} -20) rotate(${tilt - (i ? 7 : 36)})`}>
          <rect x="-10" y="-48" width="21" height="55" rx="11" fill={`url(#${id})`} />
          <path d="M0 -36 V-12" stroke="#831451" strokeWidth="7" strokeLinecap="round" />
        </g>
      )) : [-1,1].map(d => (
        <g key={d} transform={`scale(${d} 1)`}>
          <path d="M9 -26 L35 -48 Q40 -49 36 -7Z" />
          <path d="M20 -23 L31 -37 L31 -18Z" stroke="none" fill="#146280" />
        </g>
      ))}
      <rect x="-40" y="-31" width="80" height="62" rx="27" fill={`url(#${id})`} />
      <path d="M-13 -24 H6" strokeWidth="4" strokeLinecap="round" stroke="white" opacity=".8" />
      <rect x="-27" y="-17" width="69" height="41" rx="18" fill={ink} strokeWidth="2" />
      <path d="M-22 -4 Q-18 -15 -6 -14 H26 Q15 -6 -22 -4" fill="#323663" stroke="none" />
      <circle cx="-34" cy="5" r="10" fill="#202764" strokeWidth="3" />
      <circle cx="-34" cy="5" r="5" stroke="none" />
      <g stroke={color} strokeWidth="5.5" fill="none" strokeLinecap="round">
        {[-6, 26].map((x,i) => (
          <g key={x} transform={`translate(${x} 3) scale(${i ? -1 : 1} 1)`}>
            {expression === 'hit' ? <path d="M-5 -5 L5 5 M5 -5 L-5 5" /> :
              expression === 'happy' ? <path d="M-6 3 Q0 -9 6 3" /> :
              expression === 'strike' ? <path d="M-6 -4 L5 1 V5" /> : <path d="M0 -5 V4" />}
          </g>
        ))}
        <path d="M4 9 Q7 14 10 9 Q13 14 16 9" strokeWidth="2.5" />
      </g>
      <path d="M-18 11 h6 M31 11 h5" stroke="#ff80ac" strokeLinecap="round" strokeWidth="3" />
    </g>
  );
}

export function FencingIcon({ color = gold, className }: { color?: string; className?: string }) {
  return (
    <svg viewBox="-60 -56 124 118" className={className} aria-hidden>
      <g transform="translate(-9 4) rotate(-10) scale(.95)">
        <path d="M-27 20 L-48 40 L-23 36 L-28 49 L22 29" fill="#ff4fa3" />
        <Helmet color={color} bunny={color === slotColor(1)} expression="strike" tilt={-8} />
      </g>
      <g transform="translate(16 33) rotate(-58)" stroke={ink} strokeWidth="3">
        <path d="M-18 -4 H0 V4 H-18Z" fill={gold} />
        <path d="M4 -7 L80 0 L4 7Z" fill="#fff" />
        <path d="M0 -17 Q25 0 0 17Z" fill={color} />
      </g>
      <path d="M48 -43 l3 10 10 3 -10 3 -3 10 -3 -10 -10 -3 10 -3Z" fill="white" />
    </svg>
  );
}

interface Props { p: Fencer; slot: PlayerSlot; tick: number; hit: boolean; won: boolean; me: boolean; distance: number }

export function Fighter({ p, slot, tick, hit, won, me, distance }: Props) {
  const color = slotColor(slot);
  const { pose, age } = p;
  const striking = pose === 'thrust' || pose === 'lunge';
  const guard = pose === 'block' || (pose === 'parry' && age <= C.moves.parry.active);
  const hurt = hit || pose === 'stun';
  const retreat = pose === 'backstep';
  const phase = striking ? age / C.moves[pose].active : 0;
  const extend = striking ? Math.max(0, phase < 1 ? phase ** 3 : 1 - (phase - 1) * .7) : 0;
  const stride = p.walking && !hit ? Math.sin(tick * .39) * 12 : 0;
  const bob = Math.sin(tick * .105 + slot) * 2 + Math.abs(stride) * .3;
  const lean = hurt ? -18 : retreat ? -9 : extend * 14;
  const y = retreat ? -Math.sin(age / 16 * Math.PI) * 20 : bob + extend * 7;
  // 근접 대치 중에는 검을 세워 평상시 검 끝이 상대 몸을 관통하지 않게 한다.
  const readyAngle = -26 - Math.max(0, 170 - distance) * .63;
  const sword = hurt ? 46 : guard ? -74 : retreat ? -52 : readyAngle * (1 - extend) + bob;
  const hand = guard ? 50 : 34 + extend * 31;
  return (
    <g transform={`translate(${p.x} 0) scale(${slot ? -1 : 1} 1)`} strokeLinejoin="round" strokeLinecap="round">
      <ellipse cy="2" rx="61" ry="9" fill={ink} opacity=".8" />
      <ellipse cy="2" rx="43" ry="5" fill={color} opacity=".35" />
      {me && <path d="M-10 22 L0 13 L10 22Z" fill={gold} />}
      {!won && (retreat || (pose === 'lunge' && phase <= 1)) && [0,1,2].map(i => (
        <path key={i} d={`M${retreat ? 60 : -62} ${-28 - i*22} h${(retreat ? 1 : -1) * (50+i*12)}`} stroke={color} strokeWidth="4" opacity=".65" />
      ))}
      {[-1,1].map(d => {
        const foot = d * (24 + extend * 17 + stride);
        const lift = Math.max(0, stride * d) + Math.min(0, y);
        return (
          <g key={d}>
            <path d={`M0 ${-35+y} L${foot+6} ${-25+lift} L${foot} ${-8+lift}`} fill="none" stroke={ink} strokeWidth="18" />
            <g transform={`translate(${foot} ${lift})`}>
              <path d="M-11 -14 Q-3 -21 9 -15 L17 -9 Q21 0 12 0 H-11Z" fill={color} stroke={ink} strokeWidth="4" />
              <path d="M-8 -4 H14" stroke="white" strokeWidth="4" />
            </g>
          </g>
        );
      })}
      <g transform={`translate(${lean} ${y})`}>
        <path d={`M-6 -69 Q-41 -82 -86 ${-56+bob*3} L-64 -53 L-78 -37 Q-39 -61 -14 -48Z`} fill={gold} stroke={ink} strokeWidth="4" />
        <path d="M-10 -51 L-40 -34" stroke={ink} strokeWidth="15" />
        <circle cx="-41" cy="-35" r="10" fill={color} stroke={ink} strokeWidth="4" />
        <path d="M-18 -63 H15 L22 -33 Q0 -19 -23 -32Z" fill="#e2eaff" stroke={ink} strokeWidth="5" />
        <path d="M-19 -43 L18 -51 L20 -40 L-18 -32Z" fill={color} />
        <rect x="-25" y="-69" width="47" height="14" rx="6" fill={gold} stroke={ink} strokeWidth="3" />
        <g transform={`translate(0 -91) rotate(${hurt ? -18 : extend*13})`}>
          <Helmet color={color} bunny={slot === 1} tilt={-extend*40+bob*2} expression={hurt ? 'hit' : won ? 'happy' : guard || striking ? 'strike' : 'idle'} />
        </g>
      </g>
      <g transform={`translate(0 ${y-51})`}>
        <path d={`M${lean+10} 1 L${hand} 0`} stroke={ink} strokeWidth="17" />
        <g transform={`translate(${hand} 0) rotate(${sword})`}>
          {extend > .35 && <path d="M0 0 L-66 -17 L97 0 L-43 11Z" fill={color} opacity=".65" />}
          <path d="M10 -5 L88 0 L10 5Z" fill="white" stroke={guard ? gold : color} strokeWidth="2.5" />
          <circle cx="89" r="3" fill="white" />
          <path d="M-17 0 H14" stroke={ink} strokeWidth="9" />
          <path d="M5 -15 Q29 0 5 15Z" fill={gold} stroke={ink} strokeWidth="3" />
          <circle r="10" fill={color} stroke={ink} strokeWidth="3" />
        </g>
      </g>
      {guard && <path d="M47 -133 Q104 -80 59 -26" fill="none" stroke={gold} strokeWidth="6" />}
      {pose === 'stun' && <text y="-164" textAnchor="middle" fontSize="27" fill={gold}>✦ ✦</text>}
    </g>
  );
}
