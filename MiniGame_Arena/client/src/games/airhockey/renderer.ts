import {
  AIRHOCKEY as C,
  type AirHockeyPlayerState,
  type AirHockeyPuckState,
  type AirHockeySide,
  type AirHockeyState,
  type PlayerSlot,
} from '@arena/shared';
import { SLOT_COLORS } from '../../ui/theme';
import { computeLayout, RAIL, VIEW_H, VIEW_W, worldToScreen, type Point } from './layout';

export interface MalletSkin {
  name: string;
  color: string;
  slot: PlayerSlot;
  isMe: boolean;
  /** 연결이 끊겨 재접속을 기다리는 중 */
  offline: boolean;
}

interface Burst {
  x: number;
  y: number;
  power: number;
  born: number;
  /** 스매시로 친 타격 */
  smash?: boolean;
}

const TAU = Math.PI * 2;
const HX = C.TABLE_LENGTH / 2;
const HY = C.TABLE_WIDTH / 2;
const GOAL_HALF = C.GOAL_WIDTH / 2;
const CORNER = C.CORNER_RADIUS;
const CREASE_RADIUS = 115;
const PUCK_COLOR = '#ffd43b';
const SPARK_MS = 320;
const SMASH_TEXT_MS = 650;
const RIPPLE_MS = 300;
const GOAL_FLASH_MS = 1200;
const PUCK_FADE_MS = 320;
const PUCK_SPAWN_MS = 280;
const TRAIL_LENGTH = 10;
const LABEL_FONT = '700 13px "Noto Sans KR", system-ui, sans-serif';
const SMASH_FONT = '28px "Black Han Sans", "Noto Sans KR", system-ui, sans-serif';

/**
 * Canvas 2D 렌더러. 위치·판정은 서버 스냅샷을 그대로 그리고,
 * 퍽 잔상·타격 불꽃·골 연출·화면 흔들림 같은 효과만 클라이언트에서 계산한다.
 */
export class AirHockeyRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  /** 움직이지 않는 테이블 그림 (크기가 바뀔 때만 다시 그린다) */
  private table: HTMLCanvasElement | null = null;
  /** 이번 프레임의 월드 1단위당 장치 픽셀 수 (그림자 번짐 크기 계산용) */
  private px = 1;
  /** 이번 프레임의 화면 회전 각 */
  private angle = 0;
  private sparks: Burst[] = [];
  private smashTexts: Burst[] = [];
  private ripples: Burst[] = [];
  private trail: Point[] = [];
  private lastHitSeq = -1;
  private lastBounceSeq = -1;
  private lastGoalSeq = -1;
  private puckLive: boolean | null = null;
  private goalFlash: { x: number; color: string; born: number } | null = null;
  private goalAt = 0;
  private spawnAt = 0;
  private shakeUntil = 0;
  private shakeMs = 1;
  private shakePower = 0;

  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D를 사용할 수 없습니다.');
    this.canvas = canvas;
    this.ctx = ctx;
  }

  draw(
    state: AirHockeyState | null,
    skins: ReadonlyMap<string, MalletSkin>,
    mySide: AirHockeySide,
    now: number,
    pointer?: Point | null,
  ): void {
    const { canvas, ctx } = this;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelW = Math.round(width * dpr);
    const pixelH = Math.round(height * dpr);
    if (canvas.width !== pixelW || canvas.height !== pixelH) {
      canvas.width = pixelW;
      canvas.height = pixelH;
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pixelW, pixelH);
    if (state) this.track(state, skins, now);

    const layout = computeLayout(width, height, mySide);
    if (!pointer && now < this.shakeUntil) {
      const amount = this.shakePower * 8 * ((this.shakeUntil - now) / this.shakeMs);
      layout.cx += (Math.random() * 2 - 1) * amount;
      layout.cy += (Math.random() * 2 - 1) * amount;
    }
    const s = layout.scale * dpr;
    this.px = s;
    this.angle = Math.atan2(layout.sin, layout.cos);

    // 월드 좌표 (테이블 중심 = 0,0). 세로 화면이면 90° 돌아간다
    ctx.setTransform(s * layout.cos, s * layout.sin, -s * layout.sin, s * layout.cos, dpr * layout.cx, dpr * layout.cy);
    ctx.drawImage(this.tableImage(s), -VIEW_W / 2, -VIEW_H / 2, VIEW_W, VIEW_H);
    if (state?.overtime) this.drawOvertimeGlow(now);
    this.drawGoalFlash(now);
    if (!state) return;

    this.drawRipples(now);
    this.drawPuck(state.puck, now);
    // 내 말렛과 이름표만 서버 왕복·보간을 기다리지 않고 포인터에 맞춘다.
    const players = pointer
      ? state.players.map(p => skins.get(p.id)?.isMe ? { ...p, ...pointer } : p)
      : state.players;
    for (const p of players) this.drawMallet(p, skins.get(p.id));
    this.drawSparks(now);

    // 이름표·SMASH 글자는 화면 좌표로 그려 글자가 돌아가거나 흐려지지 않게 한다
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const p of players) {
      const skin = skins.get(p.id);
      if (!skin) continue;
      const pos = worldToScreen(layout, p.x, p.y);
      this.drawLabel(pos.x, pos.y - (C.MALLET_RADIUS + 9) * layout.scale - 10, skin);
    }
    this.smashTexts = this.smashTexts.filter((s) => now - s.born < SMASH_TEXT_MS);
    for (const s of this.smashTexts) this.drawSmashText(worldToScreen(layout, s.x, s.y), (now - s.born) / SMASH_TEXT_MS);
  }

  private tableImage(s: number): HTMLCanvasElement {
    const w = Math.max(1, Math.ceil(VIEW_W * s));
    const h = Math.max(1, Math.ceil(VIEW_H * s));
    if (this.table && this.table.width === w && this.table.height === h) return this.table;
    const image = this.table ?? document.createElement('canvas');
    image.width = w;
    image.height = h;
    const g = image.getContext('2d');
    if (g) {
      g.setTransform(w / VIEW_W, 0, 0, h / VIEW_H, w / 2, h / 2);
      drawTable(g, s);
    }
    this.table = image;
    return image;
  }

  private track(state: AirHockeyState, skins: ReadonlyMap<string, MalletSkin>, now: number): void {
    const { hit, bounce, goal, puck } = state;
    if (this.lastHitSeq >= 0 && hit.seq > this.lastHitSeq) {
      this.sparks.push({ x: hit.x, y: hit.y, power: hit.power, born: now, smash: hit.smash });
      if (hit.smash) {
        this.smashTexts.push({ x: hit.x, y: hit.y, power: 1, born: now });
        this.shake(now, 0.85, 240);
      } else if (hit.power > 0.45) {
        this.shake(now, hit.power * 0.7, 180);
      }
    }
    this.lastHitSeq = hit.seq;

    if (this.lastBounceSeq >= 0 && bounce.seq > this.lastBounceSeq) {
      this.ripples.push({ x: bounce.x, y: bounce.y, power: bounce.power, born: now });
    }
    this.lastBounceSeq = bounce.seq;

    if (this.lastGoalSeq >= 0 && goal.seq > this.lastGoalSeq) {
      const color = (goal.scorerId && skins.get(goal.scorerId)?.color) || '#ffffff';
      this.goalFlash = { x: goal.x, color, born: now };
      this.goalAt = now;
      this.shake(now, 1, 360);
    }
    this.lastGoalSeq = goal.seq;

    if (this.puckLive === false && puck.live) {
      this.spawnAt = now;
      this.trail = [];
    }
    this.puckLive = puck.live;
  }

  private shake(now: number, power: number, ms: number): void {
    if (now < this.shakeUntil && power < this.shakePower) return; // 더 센 흔들림이 진행 중
    this.shakeUntil = now + ms;
    this.shakeMs = ms;
    this.shakePower = power;
  }

  /** 골든골 연장전: 테두리가 금색으로 맥박친다 */
  private drawOvertimeGlow(now: number): void {
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha = 0.4 + 0.35 * Math.sin(now / 140);
    ctx.shadowColor = PUCK_COLOR;
    ctx.shadowBlur = 22 * this.px;
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.strokeStyle = PUCK_COLOR;
    for (const side of [-1, 1] as const) {
      halfBorder(ctx, side);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawGoalFlash(now: number): void {
    const flash = this.goalFlash;
    if (!flash) return;
    const k = (now - flash.born) / GOAL_FLASH_MS;
    if (k >= 1) {
      this.goalFlash = null;
      return;
    }
    const { ctx } = this;
    ctx.save();
    roundedRect(ctx, HX, HY, CORNER);
    ctx.clip();
    const glow = ctx.createRadialGradient(flash.x, 0, 0, flash.x, 0, 340);
    glow.addColorStop(0, withAlpha(flash.color, 0.5 * (1 - k)));
    glow.addColorStop(1, withAlpha(flash.color, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(-HX, -HY, C.TABLE_LENGTH, C.TABLE_WIDTH);
    ctx.restore();

    // 골문 입구가 번쩍인다
    ctx.save();
    ctx.globalAlpha = 1 - k;
    ctx.shadowColor = flash.color;
    ctx.shadowBlur = 30 * this.px;
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(flash.x, -GOAL_HALF);
    ctx.lineTo(flash.x, GOAL_HALF);
    ctx.stroke();
    ctx.restore();
  }

  private drawRipples(now: number): void {
    const { ctx } = this;
    this.ripples = this.ripples.filter((r) => now - r.born < RIPPLE_MS);
    for (const r of this.ripples) {
      const k = (now - r.born) / RIPPLE_MS;
      ctx.save();
      ctx.globalAlpha = (1 - k) * (0.35 + r.power * 0.65);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(r.x, r.y, 6 + 26 * k * (0.5 + r.power), 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawPuck(puck: AirHockeyPuckState, now: number): void {
    const { ctx } = this;
    const r = C.PUCK_RADIUS;
    let alpha = 1;
    let size = 1;
    if (!puck.live) {
      // 골문 안으로 빨려 들어가며 사라진다
      const k = (now - this.goalAt) / PUCK_FADE_MS;
      if (k >= 1) return;
      alpha = 1 - k;
      size = 1 - 0.45 * k;
    } else if (now - this.spawnAt < PUCK_SPAWN_MS) {
      const k = (now - this.spawnAt) / PUCK_SPAWN_MS;
      size = 0.4 + 0.6 * easeOutBack(k);
      alpha = Math.min(1, k * 2);
    }
    const speed = Math.hypot(puck.vx, puck.vy);
    const fast = Math.min(1, Math.max(0, (speed - 350) / 800));

    // 빠를수록 길게 남는 잔상
    if (puck.live) {
      this.trail.push({ x: puck.x, y: puck.y });
      if (this.trail.length > TRAIL_LENGTH) this.trail.shift();
      if (fast > 0) {
        ctx.save();
        ctx.fillStyle = PUCK_COLOR;
        const n = this.trail.length;
        for (let i = 0; i < n - 1; i++) {
          const k = (i + 1) / n;
          ctx.globalAlpha = 0.28 * k * fast;
          ctx.beginPath();
          ctx.arc(this.trail[i].x, this.trail[i].y, r * (0.45 + 0.5 * k), 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      }
    } else {
      this.trail = [];
    }

    ctx.save();
    ctx.translate(puck.x, puck.y);
    ctx.rotate(-this.angle); // 화면이 돌아가도 빛과 그림자 방향은 그대로
    ctx.globalAlpha = alpha;
    ctx.scale(size, size);

    ctx.beginPath();
    ctx.ellipse(3, 5, r, r * 0.9, 0, 0, TAU);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.fill();

    ctx.save();
    if (fast > 0) {
      ctx.shadowColor = PUCK_COLOR;
      ctx.shadowBlur = 24 * fast * this.px;
    }
    const body = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
    body.addColorStop(0, '#fff6c8');
    body.addColorStop(0.55, PUCK_COLOR);
    body.addColorStop(1, '#d19a00');
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#5c4300';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, r * 0.6, 0, TAU);
    ctx.strokeStyle = 'rgba(92, 67, 0, 0.45)';
    ctx.stroke();
    ctx.restore();
  }

  private drawMallet(p: AirHockeyPlayerState, skin: MalletSkin | undefined): void {
    const { ctx } = this;
    const color = skin?.color ?? '#94a3b8';
    const r = C.MALLET_RADIUS;
    const alpha = skin?.offline ? 0.45 : 1;
    ctx.save();
    ctx.translate(p.x, p.y);

    // 스매시 돌진 잔상 (속도는 월드 좌표라 회전 전에 그린다)
    if (p.smashing) {
      ctx.fillStyle = color;
      for (let k = 3; k >= 1; k--) {
        ctx.globalAlpha = alpha * (0.32 - k * 0.07);
        ctx.beginPath();
        ctx.arc(-p.vx * 0.016 * k, -p.vy * 0.016 * k, r * (1 - k * 0.08), 0, TAU);
        ctx.fill();
      }
    }
    ctx.rotate(-this.angle);
    ctx.globalAlpha = alpha;

    ctx.beginPath();
    ctx.ellipse(4, 7, r, r * 0.9, 0, 0, TAU);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.fill();

    // 몸체
    ctx.save();
    if (p.smashing) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 28 * this.px;
    }
    const body = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.15, 0, 0, r);
    body.addColorStop(0, mix(color, '#ffffff', 0.35));
    body.addColorStop(0.7, color);
    body.addColorStop(1, mix(color, '#000000', 0.35));
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#0a0f2e';
    ctx.stroke();

    ctx.lineCap = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.beginPath();
    ctx.arc(0, 0, r - 4, Math.PI * 1.05, Math.PI * 1.6);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.64, 0, TAU);
    ctx.stroke();

    // 손잡이
    const knob = ctx.createRadialGradient(-r * 0.12, -r * 0.16, r * 0.04, 0, 0, r * 0.42);
    knob.addColorStop(0, '#ffffff');
    knob.addColorStop(1, mix(color, '#ffffff', 0.15));
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.42, 0, TAU);
    ctx.fillStyle = knob;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = mix(color, '#000000', 0.45);
    ctx.stroke();

    /* 스매시 비활성화
    // 내 말렛: 스매시 쿨다운 게이지 (꽉 차면 노란색 = 사용 가능)
    if (skin?.isMe) {
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.beginPath();
      ctx.arc(0, 0, r + 8, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = p.cooldown <= 0 ? '#ffd43b' : 'rgba(255, 212, 59, 0.55)';
      ctx.beginPath();
      ctx.arc(0, 0, r + 8, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - p.cooldown));
      ctx.stroke();
    }
    */
    ctx.restore();
  }

  private drawSparks(now: number): void {
    const { ctx } = this;
    this.sparks = this.sparks.filter((s) => now - s.born < SPARK_MS);
    for (const s of this.sparks) {
      const k = (now - s.born) / SPARK_MS;
      const reach = (14 + 42 * k * (0.6 + s.power)) * (s.smash ? 1.6 : 1);
      const rays = s.smash ? 12 : 8;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.globalAlpha = 1 - k;
      ctx.lineCap = 'round';
      ctx.lineWidth = s.smash ? 4 : 3;
      ctx.strokeStyle = PUCK_COLOR;
      for (let i = 0; i < rays; i++) {
        const a = (i / rays) * TAU + s.born * 0.001;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * reach * 0.45, Math.sin(a) * reach * 0.45);
        ctx.lineTo(Math.cos(a) * reach, Math.sin(a) * reach);
        ctx.stroke();
      }
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, reach * 0.5, 0, TAU);
      ctx.stroke();
      if (s.smash) {
        // 스매시 충격파
        ctx.globalAlpha = (1 - k) * 0.8;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, 20 + 90 * k, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /** 스매시 타격 지점에서 떠오르며 사라지는 글자 (화면 좌표, k = 0 ~ 1 진행도) */
  private drawSmashText(pos: Point, k: number): void {
    const { ctx } = this;
    const pop = k < 0.2 ? 0.6 + 2 * k : 1;
    ctx.save();
    ctx.globalAlpha = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
    ctx.translate(pos.x, pos.y - 34 - 26 * k);
    ctx.scale(pop, pop);
    ctx.font = SMASH_FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(5, 8, 25, 0.9)';
    ctx.strokeText('SMASH!', 0, 0);
    ctx.fillStyle = PUCK_COLOR;
    ctx.fillText('SMASH!', 0, 0);
    ctx.restore();
  }

  private drawLabel(x: number, y: number, skin: MalletSkin): void {
    const { ctx } = this;
    ctx.font = LABEL_FONT;
    const text = skin.offline ? `${skin.name} · 연결 끊김` : skin.name;
    const w = ctx.measureText(text).width + 18;
    const h = 22;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h, w, h, 11);
    ctx.fillStyle = 'rgba(5, 8, 25, 0.8)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = skin.offline ? '#ff5a5f' : skin.color;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y - h / 2 + 1);
    if (skin.isMe) {
      ctx.beginPath();
      ctx.moveTo(x - 5, y + 1);
      ctx.lineTo(x + 5, y + 1);
      ctx.lineTo(x, y + 7);
      ctx.closePath();
      ctx.fillStyle = '#ffd43b';
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

/** 테이블: 레일, 바닥, 공기 구멍, 라인, 골문, 네온 테두리 (월드 좌표, 회전 전) */
function drawTable(g: CanvasRenderingContext2D, px: number): void {
  const sides = [
    [-1, SLOT_COLORS[0]],
    [1, SLOT_COLORS[1]],
  ] as const;

  // 레일
  roundedRect(g, HX + RAIL, HY + RAIL, CORNER + RAIL);
  g.fillStyle = '#0b1235';
  g.fill();
  g.lineWidth = 3;
  g.strokeStyle = 'rgba(129, 140, 248, 0.35)';
  g.stroke();
  g.fillStyle = 'rgba(255, 255, 255, 0.16)';
  g.beginPath();
  for (let i = 0; i <= 12; i++) {
    const x = -HX + 70 + ((C.TABLE_LENGTH - 140) * i) / 12;
    dot(g, x, -HY - RAIL / 2, 2.2);
    dot(g, x, HY + RAIL / 2, 2.2);
  }
  for (const x of [-HX - RAIL / 2, HX + RAIL / 2]) {
    for (const y of [-HY + 75, -GOAL_HALF - 28, GOAL_HALF + 28, HY - 75]) dot(g, x, y, 2.2);
  }
  g.fill();

  // 골문: 레일을 뚫은 홈
  for (const [side] of sides) {
    const pocket = g.createLinearGradient(side * HX, 0, side * (HX + RAIL), 0);
    pocket.addColorStop(0, '#060a22');
    pocket.addColorStop(1, '#000000');
    g.fillStyle = pocket;
    g.fillRect(side < 0 ? -HX - RAIL - 1 : HX, -GOAL_HALF, RAIL + 1, C.GOAL_WIDTH);
  }

  // 바닥
  roundedRect(g, HX, HY, CORNER);
  const floor = g.createRadialGradient(0, 0, 40, 0, 0, HX);
  floor.addColorStop(0, '#24318a');
  floor.addColorStop(1, '#141c52');
  g.fillStyle = floor;
  g.fill();

  g.save();
  roundedRect(g, HX, HY, CORNER);
  g.clip();

  // 진영 색: 골문 쪽으로 갈수록 그 플레이어 색이 짙어진다
  const tint = g.createLinearGradient(-HX, 0, HX, 0);
  tint.addColorStop(0, withAlpha(SLOT_COLORS[0], 0.16));
  tint.addColorStop(0.5, withAlpha(SLOT_COLORS[0], 0));
  tint.addColorStop(0.5, withAlpha(SLOT_COLORS[1], 0));
  tint.addColorStop(1, withAlpha(SLOT_COLORS[1], 0.16));
  g.fillStyle = tint;
  g.fillRect(-HX, -HY, C.TABLE_LENGTH, C.TABLE_WIDTH);

  // 공기 구멍
  g.fillStyle = 'rgba(255, 255, 255, 0.075)';
  g.beginPath();
  for (let x = -HX + 15; x < HX; x += 25) {
    for (let y = -HY + 15; y < HY; y += 25) dot(g, x, y, 1.5);
  }
  g.fill();

  // 센터라인, 센터 서클
  g.lineWidth = 3;
  g.strokeStyle = 'rgba(255, 255, 255, 0.2)';
  g.beginPath();
  g.moveTo(0, -HY);
  g.lineTo(0, HY);
  g.stroke();
  g.lineWidth = 2.5;
  g.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  g.beginPath();
  g.arc(0, 0, 80, 0, TAU);
  g.stroke();
  g.beginPath();
  g.arc(0, 0, 9, 0, TAU);
  g.fillStyle = 'rgba(255, 212, 59, 0.2)';
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = 'rgba(255, 212, 59, 0.5)';
  g.stroke();

  // 골 에어리어와 서브 위치
  for (const [side, color] of sides) {
    g.beginPath();
    g.arc(side * HX, 0, CREASE_RADIUS, side < 0 ? -Math.PI / 2 : Math.PI / 2, side < 0 ? Math.PI / 2 : Math.PI * 1.5);
    g.fillStyle = withAlpha(color, 0.07);
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = withAlpha(color, 0.45);
    g.stroke();
    g.beginPath();
    g.arc(side * C.SERVE_OFFSET, 0, 7, 0, TAU);
    g.lineWidth = 2;
    g.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    g.stroke();
  }
  g.restore();

  // 네온 테두리: 각 진영을 그 플레이어 색으로
  g.save();
  g.lineWidth = 5;
  g.lineCap = 'round';
  for (const [side, color] of sides) {
    g.shadowColor = color;
    g.shadowBlur = 16 * px;
    g.strokeStyle = color;
    halfBorder(g, side);
    g.stroke();
  }
  // 골문 입구 (점선)
  g.lineWidth = 3;
  g.setLineDash([8, 7]);
  for (const [side, color] of sides) {
    g.shadowColor = color;
    g.shadowBlur = 10 * px;
    g.strokeStyle = withAlpha(color, 0.7);
    g.beginPath();
    g.moveTo(side * HX, -GOAL_HALF);
    g.lineTo(side * HX, GOAL_HALF);
    g.stroke();
  }
  g.restore();
}

/** 한쪽 진영의 테두리: 센터라인에서 시작해 모서리를 돌아 골대까지 (골문 입구는 비운다) */
function halfBorder(g: CanvasRenderingContext2D, side: AirHockeySide): void {
  g.beginPath();
  g.moveTo(0, -HY);
  g.lineTo(side * (HX - CORNER), -HY);
  g.arcTo(side * HX, -HY, side * HX, -HY + CORNER, CORNER);
  g.lineTo(side * HX, -GOAL_HALF);
  g.moveTo(side * HX, GOAL_HALF);
  g.lineTo(side * HX, HY - CORNER);
  g.arcTo(side * HX, HY, side * (HX - CORNER), HY, CORNER);
  g.lineTo(0, HY);
}

function roundedRect(g: CanvasRenderingContext2D, hx: number, hy: number, r: number): void {
  g.beginPath();
  g.roundRect(-hx, -hy, hx * 2, hy * 2, r);
}

function dot(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.moveTo(x + r, y);
  g.arc(x, y, r, 0, TAU);
}

function parseHex(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = parseHex(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function mix(hex: string, other: string, t: number): string {
  const a = parseHex(hex);
  const b = parseHex(other);
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(', ')})`;
}

function easeOutBack(k: number): number {
  const c = 1.70158;
  return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2;
}
