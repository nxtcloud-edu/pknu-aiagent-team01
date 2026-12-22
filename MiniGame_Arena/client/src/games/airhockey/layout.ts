import { AIRHOCKEY as C, type AirHockeySide } from '@arena/shared';

/** 테이블 테두리(레일) 두께. 월드 단위 */
export const RAIL = 28;
/** 화면에 담을 영역: 테이블 + 레일 */
export const VIEW_W = C.TABLE_LENGTH + RAIL * 2;
export const VIEW_H = C.TABLE_WIDTH + RAIL * 2;
/** 터치 조작부(조이스틱·스매시 버튼)가 차지하는 화면 영역 (CSS px). 테이블이 그 아래로 들어가지 않게 비워 둔다 */
const TOUCH_BOTTOM = 156;
const TOUCH_SIDE = 150;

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

/**
 * touch 가 true 면 조작부 자리를 비운다: 세로 배치는 아래쪽, 가로 배치는 양옆.
 * 렌더러와 입력(방향 변환)이 같은 값을 써야 하므로 항상 이 함수로 계산한다.
 */
export function computeLayout(width: number, height: number, mySide: AirHockeySide, touch = false): Layout {
  // 위쪽은 점수판, 아래쪽은 조작 안내가 테이블을 가리지 않도록 비워 둔다
  const padTop = Math.min(64, height * 0.09);
  const padBottom = Math.min(48, height * 0.065);

  const flatW = Math.max(1, width - 24 - (touch ? TOUCH_SIDE * 2 : 0));
  const flatH = Math.max(1, height - padTop - padBottom);
  const flat = Math.min(flatW / VIEW_W, flatH / VIEW_H);

  const uprightW = Math.max(1, width - 24);
  const uprightH = Math.max(1, height - padTop - (touch ? Math.max(padBottom, TOUCH_BOTTOM) : padBottom));
  const upright = Math.min(uprightW / VIEW_H, uprightH / VIEW_W);

  if (upright > flat * 1.08) {
    // P1(왼쪽 골문)은 -90°, P2(오른쪽 골문)는 +90° 돌리면 내 골문이 화면 아래로 온다
    return { cx: width / 2, cy: padTop + uprightH / 2, scale: upright, cos: 0, sin: mySide < 0 ? -1 : 1 };
  }
  return { cx: width / 2, cy: padTop + flatH / 2, scale: flat, cos: 1, sin: 0 };
}

export function worldToScreen(l: Layout, x: number, y: number): Point {
  return { x: l.cx + l.scale * (l.cos * x - l.sin * y), y: l.cy + l.scale * (l.sin * x + l.cos * y) };
}

/** 화면 기준 방향(방향키·조이스틱)을 월드 방향으로 */
export function screenDirToWorld(l: Layout, dx: number, dy: number): Point {
  return { x: l.cos * dx + l.sin * dy, y: -l.sin * dx + l.cos * dy };
}
