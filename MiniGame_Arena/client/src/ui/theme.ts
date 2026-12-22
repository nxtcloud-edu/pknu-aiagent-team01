import type { PlayerSlot } from '@arena/shared';

/** 플레이어 슬롯 색상 — index.css 의 --color-p1 / --color-p2 와 같은 값 */
export const SLOT_COLORS: Record<PlayerSlot, string> = {
  0: '#22d3ee',
  1: '#ff4fa3',
};

export const slotColor = (slot: PlayerSlot): string => SLOT_COLORS[slot];
export const slotLabel = (slot: PlayerSlot): string => (slot === 0 ? 'P1' : 'P2');
