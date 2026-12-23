import { SKILLSHOT as C, fieldSize, type PlayerSlot, type ShotPoint } from '@arena/shared';

export const WIDTH = (C.HALF_W + 42) * 2;
export const HEIGHT = (C.HALF_H + 42) * 2;

export function shotViewport(w: number, h: number, slot: PlayerSlot, tick: number, offset = { x: 0, y: 0 }) {
  const vertical = h > w;
  const zoom = 1 + (1 - fieldSize(tick).w / C.HALF_W) * (vertical ? 1.35 : 1);
  return {
    w,
    h,
    x: w / 2 + offset.x,
    y: h / 2 + offset.y,
    scale: zoom * (vertical ? Math.min(w / HEIGHT, h / WIDTH) : Math.min(w / WIDTH, h / HEIGHT)),
    axis: vertical ? (slot ? 1 : -1) : 0,
  };
}
export type ShotViewport = ReturnType<typeof shotViewport>;

export function screenToWorld(view: ShotViewport, screen: ShotPoint): ShotPoint {
  const x = (screen.x - view.x) / view.scale,
    y = (screen.y - view.y) / view.scale;
  return view.axis ? { x: view.axis * y, y: view.axis * x } : { x, y };
}

export function worldToScreen(view: ShotViewport, point: ShotPoint): ShotPoint {
  return {
    x: view.x + view.scale * (view.axis ? view.axis * point.y : point.x),
    y: view.y + view.scale * (view.axis ? view.axis * point.x : point.y),
  };
}
