import { SKILLSHOT as C, RIVER_NORMAL, fieldSize, riverDistance, type PlayerSlot } from '@arena/shared';
import { slotColor } from '../../ui/theme';

export type Pen = CanvasRenderingContext2D;

// 세로 화면은 내 진영이 아래에 오도록 두 축을 교환한다. 같은 변환으로 원래 좌표로 돌아간다.
export function orientField(c: Pen, axis: number) {
  if (axis) c.transform(0, axis, axis, 0, 0, 0);
}

function alignRiver(c: Pen) {
  const { x, y } = RIVER_NORMAL;
  c.transform(x, y, -y, x, 0, 0);
}

export const tau = Math.PI * 2;
const W = C.HALF_W,
  H = C.HALF_H,
  BANK = C.RIVER / 2;
export const PAD = 42;
export const WIDTH = (W + PAD) * 2,
  HEIGHT = (H + PAD) * 2;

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
  c.translate(337, -55);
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
export function paintField() {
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
  tile(c, -W - 19, -H - 12, W * 2 + 38, H * 2 + 42, '#050a1b', '#273861', 30);
  tile(c, -W - 16, -H - 16, W * 2 + 32, H * 2 + 32, '#19274c', '#53648d', 24);
  c.save();
  c.beginPath();
  c.roundRect(-W, -H, W * 2, H * 2, 12);
  c.clip();

  const land = c.createLinearGradient(-W, H, W, -H);
  land.addColorStop(0, '#12435b');
  land.addColorStop(0.4, '#223454');
  land.addColorStop(0.6, '#322e56');
  land.addColorStop(1, '#51254e');
  c.fillStyle = land;
  c.fillRect(-W, -H, W * 2, H * 2);
  for (let j = -6; j <= 6; j++) {
    for (let i = -9; i <= 9; i++) {
      const x = i * 72 + (j % 2) * 36,
        y = j * 62.35;
      const coords = [];
      for (let k = 0; k < 6; k++) coords.push(x + 40.7 * Math.sin((k * tau) / 6), y + 40.7 * Math.cos((k * tau) / 6));
      poly(c, coords, random() > 0.5 ? '#b8dfff06' : '#070f270e', '#030c242b');
      if (random() < 0.22) poly(c, [x - 5, y, x, y - 5, x + 5, y, x, y + 5], '#ffffff0b');
    }
  }

  for (const slot of [0, 1] as const) {
    c.save();
    if (!slot) c.rotate(Math.PI);
    const color = slotColor(slot);
    crest(c, slot);
    for (const y of [-H + 24, H - 24]) {
      tile(c, 367, y - 3, 127, 6, '#080e2966', '#abbef421');
      for (let i = 0; i < 4; i++) tile(c, 382 + 26 * i, y - 1.5, 20, 3, color + '88', 'transparent');
    }
    c.restore();
  }

  c.save();
  alignRiver(c);
  const water = c.createLinearGradient(-BANK, 0, BANK, 0);
  for (const [i, hex] of [
    '#106b88',
    '#126180',
    '#11456e',
    '#112b59',
    '#0c254d',
    '#112f5e',
    '#10456b',
    '#105678',
    '#197d91',
  ].entries()) {
    water.addColorStop(i / 8, hex);
  }
  c.fillStyle = water;
  c.fillRect(-BANK, -650, BANK * 2, 1300);
  for (let i = 0; i < 510; i++) {
    const x = (random() - 0.5) * C.RIVER,
      y = (random() - 0.5) * 1100;
    const l = 6 + random() * 90;
    poly(
      c,
      [x, y, x + 2, y + l * 0.33, x - 1, y + l, x - 2, y + l * 0.62],
      random() < 0.45 ? '#4edbfb0f' : '#04173922',
    );
  }
  for (const slot of [0, 1] as const) {
    c.save();
    if (!slot) c.rotate(Math.PI);
    const color = slotColor(slot);
    c.fillStyle = '#081633af';
    c.fillRect(BANK - 9, -630, 23, 1260);
    for (let j = -13; j < 14; j++) {
      const y = j * 42;
      tile(c, BANK - 5, y, 16, 41, '#243459', '#5a7698', 3);
      tile(c, BANK - 7, y + 2, 4, 37, color, 'transparent', 1);
      tile(c, BANK + 3, y + 4, 3, 32, '#496386', 'transparent', 1);
      glow(c, BANK - 14, y + 20, 48, color + '47');
      if (j % 4 === 0) {
        for (let i = 0; i < 11; i++) {
          const x = BANK - 11 - random() * 20,
            v = y + random() * 45;
          circle(c, x, v, random() * 6 + 1, '#203d59', '#3885a1');
        }
        beacon(c, BANK - 4, y + 21, color, 0.72);
      }
    }
    c.restore();
  }
  c.restore();
  c.restore();

  // 외곽 석재와 수정 장식
  for (const slot of [0, 1] as const) {
    c.save();
    if (!slot) c.rotate(Math.PI);
    const color = slotColor(slot);
    for (let i = -10; i < 10; i++) {
      const x = i * 55;
      tile(c, x + 1, H + 1, 53, 14, '#2c365c', '#57618b', 3);
      const edgeColor = riverDistance({ x: x + 27.5, y: H }) < 0 ? slotColor(slot ? 0 : 1) : color;
      tile(c, x + 6, H + 3, 43, 2, edgeColor, 'transparent', 1);
    }
    for (let i = -6; i < 6; i++) {
      tile(c, W + 1, i * 50 + 1, 14, 48, '#2c365c', '#57618b', 3);
      tile(c, W + 3, i * 50 + 6, 2, 37, color, 'transparent', 1);
    }
    for (const y of [-H, H]) {
      c.save();
      c.translate(W, y);
      if (y < 0) c.scale(1, -1);
      for (let i = 0; i < 46; i++) {
        const x = -random() * 159 + 12,
          v = 3 + random() * 21;
        const r = random() * 11 + 4;
        for (const [u, w] of [
          [x, v],
          [v, x],
        ]) {
          circle(c, u, w, r, '#121b36', '#090f29', 2);
          circle(c, u - 1, w - 3, r * 0.79, slot ? '#562956' : '#13435d');
          poly(c, [u - 5, w, u - 13, w - 18, u + 2, w - 6, u + 7, w - 17, u + 6, w], color + '60');
        }
      }
      c.restore();
      beacon(c, W, y, color, 1.25);
    }
    beacon(c, W + 8, 0, color, 0.83);
    c.restore();
  }
  return image;
}

export function drawField(c: Pen, field: HTMLCanvasElement, tick: number, now: number) {
  c.drawImage(field, -WIDTH / 2, -HEIGHT / 2, WIDTH, HEIGHT);
  c.save();
  c.beginPath();
  c.rect(-W, -H, 2 * W, 2 * H);
  c.clip();
  alignRiver(c);
  c.lineCap = 'round';
  for (let i = 1; i <= 94; i++) {
    const y = ((i * 791 + now * ((i % 4) + 2) * 0.016) % 1060) - 530;
    const x = Math.sin(i * 153) * 102 + Math.sin(y * 0.035 + i) * 5;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + 3, y + 9, x - 1, y + (i % 5) * 8 + 5);
    c.strokeStyle = i % 5 === 0 ? '#95fdff82' : '#55cbea4a';
    c.lineWidth = i % 4 ? 1.2 : 2.4;
    c.stroke();
    if (i % 6 === 0) circle(c, x - 4, y - 4, 1.8, '#a0faffab');
  }
  c.restore();

  const { w, h } = fieldSize(tick);
  if (w >= W) return;
  c.beginPath();
  c.roundRect(-W, -H, 2 * W, 2 * H, 10);
  c.rect(-w, -h, w * 2, h * 2);
  c.fillStyle = '#06081abf';
  c.fill('evenodd');
  c.shadowColor = '#ff8648';
  c.shadowBlur = 14;
  c.strokeStyle = '#ffb85c';
  c.lineWidth = 3;
  c.strokeRect(-w, -h, w * 2, h * 2);
  c.shadowBlur = 0;
}
