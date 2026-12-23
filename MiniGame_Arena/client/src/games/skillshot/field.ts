import {
  SKILLSHOT as C,
  RIVER_NORMAL,
  fieldSize,
  bankPoint,
  bankPolygon,
  bankSize,
  arenaPolygon,
  type PlayerSlot,
  type ShotPoint,
} from '@arena/shared';
import { slotColor } from '../../ui/theme';
import { WIDTH, HEIGHT } from './viewport';
export { WIDTH, HEIGHT } from './viewport';

export type Pen = CanvasRenderingContext2D;

// 세로 화면은 내 진영이 아래에 오도록 두 축을 교환한다. 같은 변환으로 원래 좌표로 돌아간다.
export function orientField(c: Pen, axis: number) {
  if (axis) c.transform(0, axis, axis, 0, 0, 0);
}

function alignRiver(c: Pen) {
  const { x, y } = RIVER_NORMAL;
  c.transform(x, y, -y, x, 0, 0);
}

function path(c: Pen, points: ShotPoint[]) {
  c.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) c.lineTo(points[i].x, points[i].y);
  c.closePath();
}

export function traceArena(c: Pen, tick: number) {
  path(c, arenaPolygon(tick));
}

export const tau = Math.PI * 2;
const W = C.HALF_W,
  H = C.HALF_H,
  BANK = C.RIVER / 2;

export function circle(c: Pen, x: number, y: number, r: number, fill: string, stroke?: string, width = 1) {
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  c.fillStyle = fill;
  c.fill();
  if (stroke) {
    c.lineWidth = width;
    c.strokeStyle = stroke;
    c.stroke();
  }
}

export function poly(c: Pen, coords: number[], fill: string, stroke?: string, width = 1) {
  c.beginPath();
  for (let i = 0; i < coords.length; i += 2) c.lineTo(coords[i], coords[i + 1]);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  if (stroke) {
    c.lineWidth = width;
    c.strokeStyle = stroke;
    c.stroke();
  }
}

export function glow(c: Pen, x: number, y: number, radius: number, color: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + '00');
  c.fillStyle = g;
  c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

export function ring(c: Pen, r: number, color: string, width: number, from = 0, to = tau) {
  c.beginPath();
  c.arc(0, 0, r, from, to);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}

function tile(c: Pen, x: number, y: number, w: number, h: number, fill: string, edge: string, radius = 6) {
  c.beginPath();
  c.roundRect(x, y, w, h, radius);
  c.fillStyle = fill;
  c.fill();
  c.strokeStyle = edge;
  c.lineWidth = 1;
  c.stroke();
}

function beacon(c: Pen, x: number, y: number, color: string, scale = 1) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  circle(c, 0, 5, 24, '#060b20aa');
  for (const dy of [6, 0]) {
    poly(
      c,
      [-22, dy - 10, -11, dy - 20, 11, dy - 20, 22, dy - 10, 22, dy + 10, 11, dy + 20, -11, dy + 20, -22, dy + 10],
      dy ? '#0b132e' : '#34406b',
      '#101630',
      2,
    );
  }
  circle(c, 0, 0, 15, '#101932', '#7584ad', 2);
  glow(c, 0, 0, 48, color + '89');
  poly(c, [-10, 0, 0, -19, 10, 0, 0, 13], color, '#ffffffcc', 1);
  poly(c, [0, -18, 1, 2, -10, 0], '#ffffffce');
  poly(c, [0, 13, -10, 0, 10, 0], '#081f5b80');
  c.restore();
}

// 발판 문양은 바닥에만 새겨 투사체의 밝기와 분리한다.
function crest(c: Pen, slot: PlayerSlot) {
  const tint = slotColor(slot);
  c.save();
  c.globalAlpha = 0.21;
  ring(c, 114, tint, 1);
  ring(c, 92, tint, 2);
  for (let i = 0; i < 12; i++) {
    c.rotate(tau / 12);
    ring(c, 103, tint, i % 3 ? 2 : 6, 0.04, 0.48);
    if (i % 3 === 0) poly(c, [85, 0, 105, -9, 127, 0, 105, 9], tint);
  }
  poly(c, [0, -60, 37, 0, 0, 60, -37, 0], 'transparent', tint, 6);
  poly(c, [0, -32, 14, 0, 0, 32, -14, 0], tint);
  for (const side of [-1, 1]) poly(c, [side * 32, -28, side * 68, -43, side * 35, 24, side * 45, -2], tint);
  c.restore();
}

// 시드가 같은 두 화면에 같은 돌, 풀, 물결을 배치한다.
let cachedField: HTMLCanvasElement | undefined;
export function paintField() {
  if (cachedField) return cachedField;
  const image = document.createElement('canvas');
  const scale = 2;
  image.width = WIDTH * scale;
  image.height = HEIGHT * scale;
  const c = image.getContext('2d')!;
  c.scale(scale, scale);
  c.translate(WIDTH / 2, HEIGHT / 2);
  c.lineJoin = 'round';
  let seed = 135;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  c.beginPath();
  traceArena(c, 0);
  c.fillStyle = '#15243e';
  c.fill();
  c.strokeStyle = '#030819';
  c.lineWidth = 35;
  c.stroke();
  c.strokeStyle = '#415578';
  c.lineWidth = 18;
  c.stroke();
  c.save();
  c.clip();

  const land = c.createLinearGradient(-W, H, W, -H);
  land.addColorStop(0, '#12435b');
  land.addColorStop(0.5, '#253451');
  land.addColorStop(1, '#51254e');
  c.fillStyle = land;
  c.fillRect(-W, -H, W * 2, H * 2);
  for (let j = -5; j <= 5; j++)
    for (let i = -6; i <= 6; i++) {
      const x = i * 72 + (j % 2) * 36,
        y = j * 62.35,
        coords = [];
      for (let k = 0; k < 6; k++) coords.push(x + 40.7 * Math.sin((k * tau) / 6), y + 40.7 * Math.cos((k * tau) / 6));
      poly(c, coords, random() > 0.5 ? '#b8dfff08' : '#070f2718', '#030c2444');
    }
  for (const slot of [0, 1] as const) {
    c.save();
    c.beginPath();
    path(c, bankPolygon(slot, 0));
    c.clip();
    const center = bankPoint(slot, BANK + C.BANK_DEPTH * 0.55, 0);
    c.translate(center.x, center.y);
    c.scale(0.68, 0.68);
    crest(c, slot);
    c.restore();
  }
  c.save();
  alignRiver(c);
  const { inner } = bankSize(0);
  const water = c.createLinearGradient(-BANK, 0, BANK, 0);
  for (const [i, hex] of ['#177b93', '#125b7e', '#123b66', '#102954', '#112f5b', '#126180', '#1a8295'].entries()) {
    water.addColorStop(i / 6, hex);
  }
  c.fillStyle = water;
  c.fillRect(-BANK, -inner, BANK * 2, inner * 2);
  for (let i = 0; i < 190; i++) {
    const x = (random() - 0.5) * C.RIVER,
      y = (random() - 0.5) * inner * 2,
      length = 8 + random() * 65;
    poly(
      c,
      [x, y, x + 2, y + length * 0.3, x - 1, y + length, x - 2, y + length * 0.6],
      random() < 0.5 ? '#6ee7ff18' : '#04173930',
    );
  }
  for (const slot of [0, 1] as const) {
    c.save();
    if (!slot) c.rotate(Math.PI);
    const color = slotColor(slot);
    c.fillStyle = '#081633bf';
    c.fillRect(BANK - 5, -inner, 14, inner * 2);
    for (let y = -inner; y < inner; y += 36) {
      tile(c, BANK - 3, y + 1, 11, 34, '#243459', '#6785a4', 2);
      tile(c, BANK - 5, y + 3, 3, 30, color, 'transparent', 1);
      glow(c, BANK - 10, y + 18, 27, color + '38');
    }
    for (const y of [-inner * 0.55, inner * 0.55]) beacon(c, BANK + 2, y, color, 0.5);
    c.restore();
  }
  c.restore();
  c.restore();

  for (const slot of [0, 1] as const) {
    const vertices = bankPolygon(slot, 0),
      color = slotColor(slot);
    c.save();
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(vertices[1].x, vertices[1].y);
    for (let i = 2; i < 5; i++) c.lineTo(vertices[i % 4].x, vertices[i % 4].y);
    c.strokeStyle = '#58658a';
    c.lineWidth = 16;
    c.stroke();
    c.strokeStyle = '#17233e';
    c.lineWidth = 10;
    c.stroke();
    c.strokeStyle = color + 'a0';
    c.lineWidth = 2;
    c.stroke();
    for (const p of vertices) beacon(c, p.x, p.y, color, 0.65);
    c.restore();
  }
  cachedField = image;
  return image;
}

export function drawField(c: Pen, field: HTMLCanvasElement, tick: number, now: number) {
  c.drawImage(field, -WIDTH / 2, -HEIGHT / 2, WIDTH, HEIGHT);
  c.save();
  c.beginPath();
  traceArena(c, tick);
  c.clip();
  alignRiver(c);
  const { inner } = bankSize(tick);
  c.lineCap = 'round';
  for (let i = 1; i <= 38; i++) {
    const y = ((i * 791 + now * ((i % 4) + 2) * 0.016) % (inner * 2)) - inner;
    const x = Math.sin(i * 153) * (BANK - 13) + Math.sin(y * 0.035 + i) * 4;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + 3, y + 9, x - 1, y + (i % 5) * 6 + 5);
    c.strokeStyle = i % 5 === 0 ? '#95fdff82' : '#55cbea4a';
    c.lineWidth = i % 4 ? 1.2 : 2.4;
    c.stroke();
  }
  c.restore();
  if (fieldSize(tick).w >= W) return;
  c.beginPath();
  traceArena(c, 0);
  traceArena(c, tick);
  c.fillStyle = '#06081ac9';
  c.fill('evenodd');
  c.beginPath();
  traceArena(c, tick);
  c.shadowColor = '#ff8648';
  c.shadowBlur = 12;
  c.strokeStyle = '#ffb85c';
  c.lineWidth = 2.5;
  c.stroke();
  c.shadowBlur = 0;
}
