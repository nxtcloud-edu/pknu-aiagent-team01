/** 시간은 60Hz 서버 틱 단위. 경기장 중앙이 x=0이다. */
export const FENCING = {
  hz: 60, seconds: 90, win: 5, edge: 450, spawn: 205, gap: 84,
  walk: 260, reach: 168, lungeTravel: 134, retreat: 112,
  pause: 90, stun: 30, regenDelay: 30, regen: 25,
  moves: {
    thrust: { cost: 15, active: 7, recovery: 18 },
    lunge: { cost: 35, active: 15, recovery: 39 },
    parry: { cost: 20, active: 12, recovery: 24 },
    backstep: { cost: 20, active: 10, recovery: 6 },
  },
} as const;

export type FencingMove = keyof typeof FENCING.moves;
export interface FencingInput {
  move: -1 | 0 | 1;
  action?: FencingMove;
}
export interface Fencer {
  x: number;
  score: number;
  stamina: number;
  pose: FencingMove | 'idle' | 'stun' | 'block';
  age: number;
  walking: number;
  tired: number;
}
export interface FencingState {
  tick: number;
  players: [Fencer, Fencer];
  timeLeft: number;
  overtime: boolean;
  pause: number;
  event: 'touch' | 'double' | 'void' | 'out' | null;
  scorer: 0 | 1 | null;
}
