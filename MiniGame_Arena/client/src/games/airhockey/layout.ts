import { AIRHOCKEY as C, type AirHockeySide } from '@arena/shared';

/** 테이블 테두리(레일) 두께. 월드 단위 */
export const RAIL = 28;
/** 화면에 담을 영역: 테이블 + 레일 */
export const VIEW_W = C.TABLE_LENGTH + RAIL * 2;
export const VIEW_H = C.TABLE_WIDTH + RAIL * 2;

export interface Point {
  x: number;
  y: number;
}

/**
 * 월드 → 화면(CSS px) 변환.
 * 가로 화면은 P1 이 왼쪽(헤더와 같은 배치), 세로 화면은 테이블을 세워 내 골문이 아래로 오게 돌린다.
 */
export interface Layout {
  cx: number;
  cy: number;
  scale: number;
  /** 회전 각의 cos / sin (0° 또는 ±90° 라서 -1, 0, 1 중 하나) */
  cos: number;
  sin: number;
}

/** 렌더링과 포인터 좌표 변환에 같은 배치를 사용한다. */
export function computeLayout(width: number, height: number, mySide: AirHockeySide): Layout {
  const padTop = 64;
  const padBottom = 32;
  const w = Math.max(1, width - 24);
  const h = Math.max(1, height - padTop - padBottom);
  const flat = Math.min(w / VIEW_W, h / VIEW_H);
  const upright = Math.min(w / VIEW_H, h / VIEW_W);

  if (upright > flat * 1.08) {
    // P1(왼쪽 골문)은 -90°, P2(오른쪽 골문)는 +90° 돌리면 내 골문이 화면 아래로 온다
    return { cx: width / 2, cy: padTop + h / 2, scale: upright, cos: 0, sin: mySide < 0 ? -1 : 1 };
  }
  return { cx: width / 2, cy: padTop + h / 2, scale: flat, cos: 1, sin: 0 };
}

export function worldToScreen(l: Layout, x: number, y: number): Point {
  return { x: l.cx + l.scale * (l.cos * x - l.sin * y), y: l.cy + l.scale * (l.sin * x + l.cos * y) };
}

/** 캔버스 안의 CSS 픽셀 좌표를 테이블 좌표로 역변환한다. */
export function screenToWorld(l: Layout, x: number, y: number): Point {
  const dx = (x - l.cx) / l.scale;
  const dy = (y - l.cy) / l.scale;
  return { x: l.cos * dx + l.sin * dy, y: -l.sin * dx + l.cos * dy };
}
