import { SKILLSHOT as C, projectileScale, type Missile, type ShotEffect, type ShotFighter } from '@arena/shared';
import { slotColor } from '../../ui/theme';
import { circle, glow, orientField, poly, ring, tau, type Pen } from './field';

export function charge(c: Pen, p: ShotFighter, tick: number) {
  if (p.chargeUntil <= tick) return;
  const power = 1 - (p.chargeUntil - tick) / (C.CHARGE * C.HZ);
  const color = slotColor(p.slot);
  c.save();
  c.translate(p.x, p.y);
  c.rotate(p.angle);
  const width = C.SHOTS.R.radius * projectileScale(p, 'R');
  c.fillStyle = color + '27';
  c.fillRect(0, -width, 1400, width * 2);
  c.fillStyle = color;
  for (const y of [-width, width]) c.fillRect(0, y - 1, 1400, 2);
  c.setLineDash([14, 10]);
  c.lineDashOffset = -tick;
  c.strokeStyle = '#ffffffa0';
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(1400, 0);
  c.stroke();
  c.setLineDash([]);
  ring(c, 47, color, 4, 0, power * tau);
  for (let i = 0; i < 17; i++) {
    const a = i * 2.4 + tick * 0.025;
    const r = 28 + (1 - ((power * 2 + i * 0.37) % 1)) * 78;
    circle(c, Math.cos(a) * r, Math.sin(a) * r, 2 * power + 1, 'white');
  }
  c.restore();
}

export function missile(c: Pen, m: Missile, tick: number) {
  const color = slotColor(m.owner);
  const trail = m.key === 'R' ? 220 : m.key === 'Q' ? C.RIVER : 106;
  const scale = m.scale ?? 1;
  const age = Math.max(0, tick - (m.turnedAt ?? m.born));
  const length = Math.min((age * C.SHOTS[m.key].speed) / C.HZ, trail) / scale;
  c.save();
  c.translate(m.x, m.y);
  c.rotate(m.angle);
  c.scale(scale, scale);
  const tail = c.createLinearGradient(-length, 0, 0, 0);
  tail.addColorStop(0, color + '00');
  tail.addColorStop(1, color + 'e6');
  c.lineCap = 'round';
  if (m.key === 'R') {
    const r = C.SHOTS.R.radius;
    c.fillStyle = tail;
    c.fillRect(-length, -r, length, r * 2);
    glow(c, 0, 0, 130, color + 'b0');
    for (let i = 0; i < 13; i++) {
      c.fillStyle = i % 3 ? color : '#ffffffb3';
      c.fillRect(-Math.abs(Math.sin(tick * 0.4 + i * 2)) * length, i * 9 - 54, length * 0.45, 3);
    }
    c.shadowBlur = 16;
    c.shadowColor = color;
    poly(c, [-26, -r, 10, -r, 52, -r * 0.46, 62, 0, 52, r * 0.46, 10, r, -26, r, 15, 0], '#e4fcff', color, 6);
    poly(c, [-10, -r, 31, 0, -10, r, 49, 0], color);
    c.fillStyle = 'white';
    c.fillRect(-length / 2, -4, length / 2 + 24, 8);
  } else {
    const orb = m.key === 'W';
    if (m.returning || m.echo) {
      const shade = m.returning ? '#a6f8d3' : '#86deff';
      for (const x of [-12, -21]) poly(c, [x, -9, x + 7, 0, x, 9, x - 4, 9, x + 2, 0, x - 4, -9], shade);
    }
    c.fillStyle = tail;
    c.beginPath();
    c.moveTo(-length, 0);
    c.lineTo(0, orb ? -17 : -9);
    c.lineTo(0, orb ? 17 : 9);
    c.fill();
    glow(c, 0, 0, orb ? 49 : 36, color);
    c.shadowColor = color;
    c.shadowBlur = 14;
    if (orb) {
      circle(c, 0, 0, 16, color, '#fff3b8', 2);
      c.rotate(tick * 0.11);
      poly(c, [-10, 0, 0, -13, 10, 0, 0, 13], 'white');
      for (let i = 0; i < 3; i++) {
        c.rotate(tau / 3);
        ring(c, 21, '#ffdf70', 2.5, 0, 1.3);
      }
    } else {
      if (m.unstable) ring(c, 15, '#ff9989', 2, tick / 6, tick / 6 + 4);
      // 양쪽 강둑 위에서도 탄두와 발사 방향을 분명히 보여 준다.
      const core = [-Math.min(40, length), 0, -4, -9, 12, 0, -4, 9];
      poly(c, core, color, '#07122c', 6);
      poly(c, core, 'white', color, 3);
      c.fillStyle = '#ffffffa9';
      c.fillRect(-length * 0.8, -1, length * 0.68, 2);
    }
  }
  c.restore();
}

export function effect(c: Pen, e: ShotEffect, age: number, axis: number) {
  const color = slotColor(e.owner);
  c.save();
  c.translate(e.x, e.y);
  c.rotate(e.angle);
  if (e.type === 'blast' && age < 0.36) {
    const t = age / 0.36;
    const radius = C.BLAST_RADIUS * (1 - (1 - t) ** 4);
    c.globalAlpha = 1 - t;
    circle(c, 0, 0, radius, '#ff693b66', '#ffbc70', 4 * (1 - t));
    glow(c, 0, 0, C.BLAST_RADIUS, '#fff39b');
    for (let i = 0; i < 9; i++) {
      c.rotate(tau / 9);
      poly(c, [radius * .55, -4, radius + 7, 0, radius * .55, 4], i % 2 ? '#ff7649' : '#fff7b5');
    }
  }
  if ((e.type === 'bounce' || e.type === 'recall') && age < 0.28) {
    const t = age / 0.28;
    const tint = e.type === 'bounce' ? '#ffce79' : '#a6f8d3';
    c.globalAlpha = 1 - t;
    ring(c, 6 + t * 26, tint, 3);
    for (const angle of [-0.65, 0, 0.65]) {
      c.save();
      c.rotate(angle);
      c.translate(t * 42, 0);
      poly(c, [-8, 0, 0, -3, 12, 0, 0, 3], tint);
      c.restore();
    }
  }
  if (e.type === 'blink' && age < 0.4) {
    const t = age / 0.4;
    const dist = Math.hypot(e.to.x - e.x, e.to.y - e.y);
    c.globalAlpha = 1 - t;
    for (let i = 0; i < 8; i++) {
      const x = dist * (0.05 + i * 0.12);
      poly(c, [x - 21, -11, x + 4, 0, x - 21, 11, x - 12, 0], i % 2 ? color : '#ffffff91');
    }
    for (const x of [0, dist]) {
      c.save();
      c.translate(x, 0);
      c.scale(0.54, 1);
      ring(c, 18 + 32 * t, color, 6 * (1 - t));
      ring(c, 15 + 29 * t, 'white', 2);
      c.restore();
    }
  }
  if (e.type === 'fire' && age < 0.22) {
    c.translate(28, 0);
    c.globalAlpha = 1 - age / 0.22;
    if (e.key === 'Q') glow(c, 0, 0, 32, '#ecffff');
    c.scale(0.55, 1);
    ring(c, 12 + age * (e.key === 'R' ? 320 : 125), color, 5);
    ring(c, 8 + age * 110, 'white', 3);
  }
  if (e.type === 'hit' && age < 0.7) {
    // 발사와 피격이 한 프레임에 몰려도 강을 가로지른 궤적은 잠시 남긴다.
    if (e.key === 'Q' && !e.splash && age < 0.13) {
      const tail = c.createLinearGradient(-C.RIVER, 0, 0, 0);
      tail.addColorStop(0, color + '00');
      tail.addColorStop(0.6, color);
      tail.addColorStop(1, '#ffffff');
      c.globalAlpha = 1 - age / 0.13;
      c.fillStyle = tail;
      c.fillRect(-C.RIVER, -2, C.RIVER, 4);
    }
    const strong = e.combo || e.key === 'R';
    const burst = Math.min(1, age / (strong ? 0.42 : 0.29));
    const tint = e.combo || e.key === 'W' ? '#ffe46e' : color;
    if (burst < 1) {
      c.globalAlpha = 1 - burst;
      glow(c, 0, 0, strong ? 110 : 65, tint);
      ring(c, 20 + burst * (strong ? 90 : 55), tint, 4);
      for (let i = 0; i < (strong ? 23 : 13); i++) {
        c.save();
        c.rotate(2.4 * i);
        const r = 18 + (1 - (1 - burst) ** 3) * (24 + ((i * 43) % 54)) * (strong ? 1.4 : 1);
        poly(c, [r - 14, -2, r + 14, 0, r - 14, 2], i % 2 ? 'white' : tint);
        c.restore();
      }
    }
    c.rotate(-e.angle);
    orientField(c, axis);
    c.globalAlpha = Math.min(1, (0.7 - age) * 4);
    c.font = '900 ' + (strong ? 32 : 23) + 'px system-ui, sans-serif';
    c.textAlign = 'center';
    c.lineJoin = 'round';
    c.strokeStyle = '#101634';
    c.lineWidth = 6;
    c.fillStyle = tint;
    const label = e.damage ? (e.combo ? '✦ ' : '') + '−' + e.damage : '표식';
    const y = -39 - 50 * Math.sqrt(age);
    c.strokeText(label, 0, y);
    c.fillText(label, 0, y);
  }
  c.restore();
}
