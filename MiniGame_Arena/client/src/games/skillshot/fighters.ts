import { SKILLSHOT as C, type ShotEffect, type ShotFighter } from '@arena/shared';
import { slotColor } from '../../ui/theme';
import { circle, glow, poly, ring, tau, type Pen } from './field';

const ink = '#08102a';

function fist(c: Pen, color: string, shade: string, size: number) {
  c.save();
  c.scale(size, size);
  poly(c, [-13, -6, -6, -12, 8, -11, 14, -5, 14, 6, 7, 11, -7, 11, -13, 5], shade, ink, 3);
  poly(c, [-11, -5, -5, -10, 8, -9, 12, -4, 11, 0, -6, 2], color);
  for (const j of [-1, 0, 1]) {
    c.fillStyle = j ? '#99acc9' : '#f9fcff';
    c.strokeStyle = ink;
    c.lineWidth = 1.4;
    c.beginPath();
    c.roundRect(7, j * 6 - 3, 8, 6, 2);
    c.fill();
    c.stroke();
  }
  poly(c, [-10, 0, -3, -7, 4, 0, -3, 7], color, ink, 2);
  circle(c, -3, 0, 2.8, 'white');
  c.restore();
}

export function drawFighter(
  c: Pen,
  p: ShotFighter,
  angle: number,
  mine: boolean,
  walking: boolean,
  fx: ShotEffect[],
  now: number,
  tick: number,
) {
  const color = slotColor(p.slot);
  const shade = p.slot === 0 ? '#1577bb' : '#b12673';
  const light = p.slot === 0 ? '#adfcff' : '#ffc0e2';
  let fire: ShotEffect | undefined, impact: ShotEffect | undefined;
  for (const e of fx) {
    if (e.type === 'fire' && e.owner === p.slot) fire = e;
    if (e.type === 'hit' && e.owner !== p.slot) impact = e;
  }
  const flash = impact ? Math.max(0, 1 - (tick - impact.tick) / 11) : 0;
  const recoil = fire ? Math.max(0, 1 - (tick - fire.tick) / 15) : 0;
  const thrust = Math.sin(recoil * Math.PI);
  const charging = p.chargeUntil > tick;
  const stride = walking ? Math.sin(now * 0.024) : 0;
  const bob = walking ? Math.abs(stride) * 3 : Math.sin(now * 0.004 + p.slot) * 1.3;
  const dir = Math.cos(angle) < 0 ? -1 : 1;
  c.save();
  c.lineJoin = 'round';
  c.lineCap = 'round';
  glow(c, 0, 5, 50, color + '40');
  c.save();
  c.scale(1, 0.63);
  circle(c, 0, 17, 29, '#030922a0');
  c.restore();
  ring(c, C.RADIUS + 6, color + 'ae', 1.6);
  c.save();
  c.rotate(angle);
  poly(c, [29, -5, 38, 0, 29, 5], color, ink, 1.4);
  c.restore();

  c.save();
  c.translate(-Math.cos(angle) * thrust * 3 + flash * Math.sin(now * 0.14) * 4, -bob);
  c.rotate(stride * 0.07);
  // 뒤로 흐르는 스카프와 보행
  c.save();
  c.scale(dir, 1);
  poly(c, [-6, -4, -30, -5 + bob, -45, 5 + bob, -32, 6, -35, 13, -12, 8], shade, ink, 2);
  poly(c, [-12, -3, -29, -3 + bob, -38, 3 + bob, -16, 4], color);
  for (const i of [-1, 1]) {
    const offset = i * stride * 5;
    circle(c, i * 9 + offset, 16 + offset, 8, shade, ink, 3);
    circle(c, i * 9 + offset + 2, 16 + offset, 4, '#9cafcf');
  }
  circle(c, 0, 6, 16, '#33426b', ink, 3);
  poly(c, [-12, 1, 0, 6, 13, 0, 9, 12, 0, 17, -10, 12], color, ink, 2);
  c.restore();

  // Q와 W는 서로 다른 주먹으로, 파동포는 양손으로 쏜다.
  c.save();
  c.rotate(angle);
  const reach = charging ? 19 : 21;
  const two = charging || (fire?.key === 'R' && recoil > 0);
  for (const i of [-1, 1]) {
    c.save();
    const lead = i === (fire?.key === 'W' && recoil ? -1 : 1) * dir;
    c.translate((two || lead ? reach + thrust * 13 : 10) + i * stride * 2, i * (two ? 16 : 18));
    if (lead && fire?.key === 'W') c.rotate(i * thrust * 0.9);
    if (two || (lead && thrust > 0)) glow(c, 0, 0, 24, color + 'bb');
    fist(c, color, shade, two || lead ? 1 : 0.84);
    c.restore();
  }
  c.restore();

  c.save();
  c.translate(0, -10 + 2 * Math.sin(angle));
  c.scale(dir, 1);
  // 짧은 귀와 긴 귀로 색상 외에도 두 투사를 구분한다.
  for (const i of [-1, 1]) {
    c.save();
    c.scale(i, 1);
    if (p.slot === 0) {
      poly(c, [5, -11, 20, -24, 19, -2], color, ink, 2.5);
      poly(c, [10, -11, 18, -18, 16, -6], shade);
    } else {
      poly(c, [7, -9, 8, -19, 16, -29, 20, -26, 18, -10], light, ink, 2.5);
      poly(c, [11, -12, 16, -23, 16, -11], shade);
    }
    c.restore();
  }
  circle(c, 0, 0, 19, shade, ink, 3);
  circle(c, -1, -3, 16, color);
  poly(c, [-14, -6, -6, -15, 6, -16, -3, -11], light);
  c.translate(3, 1);
  c.beginPath();
  c.roundRect(-15, -7, 31, 19, 8);
  c.fillStyle = '#0a1332';
  c.fill();
  c.lineWidth = 2;
  c.strokeStyle = light;
  c.stroke();
  for (const i of [-1, 1]) {
    c.save();
    c.translate(i * 6.5, 2);
    c.rotate(-i * 0.25);
    c.shadowColor = color;
    c.shadowBlur = 6;
    circle(c, 0, 0, 3.2, color);
    circle(c, 0, -0.8, 1.8, 'white');
    c.restore();
  }
  poly(c, [-5, -9, 0, -15, 5, -9, 0, -4], '#ffe890', ink, 1.4);
  c.restore();
  c.restore();

  if (charging) {
    glow(c, Math.cos(angle) * 33, Math.sin(angle) * 33, 52, color + 'e0');
    circle(c, Math.cos(angle) * 33, Math.sin(angle) * 33, 8 + 3 * Math.sin(now * 0.042), '#ffffff', color, 3);
  }
  if (flash > 0) {
    c.globalAlpha = flash * 0.8;
    glow(c, 0, 0, 42, '#ffffff');
    c.globalAlpha = 1;
  }
  if (mine) {
    const y = -54 + Math.sin(now * 0.005) * 2;
    poly(c, [-8, y - 5, 8, y - 5, 0, y + 3], '#ffdf56', ink, 2);
  }
  if (p.stunnedUntil > tick) {
    c.save();
    c.translate(0, -44);
    c.rotate(now * 0.008);
    for (let i = 0; i < 3; i++) {
      c.rotate(tau / 3);
      poly(c, [19, -4, 22, 0, 19, 4, 16, 0], '#ffe879', ink, 1.5);
    }
    c.restore();
  }
  if (p.markedUntil > tick) {
    c.save();
    c.rotate(now * 0.004);
    for (let i = 0; i < 4; i++) {
      c.rotate(tau / 4);
      ring(c, 37, '#ffcf4c', 3, 0.14, 1.08);
      poly(c, [33, 0, 39, -5, 45, 0, 39, 5], '#fff2a1', '#ffb329', 2);
    }
    c.restore();
    ring(c, 32, '#ffec8c', 2, -Math.PI / 2, -Math.PI / 2 + (tau * (p.markedUntil - tick)) / (C.MARK * C.HZ));
  }
  c.restore();
}
