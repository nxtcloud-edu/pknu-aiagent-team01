import { SPINTOP as C, type SpinTopPlayerState, type SpinTopState } from '@arena/shared';

export interface TopSkin {
  name: string;
  color: string;
  isMe: boolean;
  /** 연결이 끊겨 재접속을 기다리는 중 */
  offline: boolean;
}

interface Spark {
  x: number;
  y: number;
  power: number;
  born: number;
}

const TAU = Math.PI * 2;
const VIEW_MARGIN = 40;
const SPARK_MS = 320;
const SHAKE_MS = 200;
const LABEL_FONT = '700 13px "Noto Sans KR", system-ui, sans-serif';

/**
 * Canvas 2D 렌더러. 위치·판정은 서버 스냅샷을 그대로 그리고,
 * 팽이 회전·충돌 불꽃·화면 흔들림 같은 연출만 클라이언트에서 계산한다.
 */
export class SpinTopRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly spin = new Map<string, number>();
  private sparks: Spark[] = [];
  private lastClashSeq = -1;
  private shakeUntil = 0;
  private shakePower = 0;
  private lastFrame = 0;

  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D를 사용할 수 없습니다.');
    this.canvas = canvas;
    this.ctx = ctx;
  }

  draw(state: SpinTopState | null, skins: ReadonlyMap<string, TopSkin>, now: number): void {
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
    const dt = this.lastFrame ? Math.min(0.05, (now - this.lastFrame) / 1000) : 0;
    this.lastFrame = now;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pixelW, pixelH);
    if (state) this.trackClash(state, now);

    const scale = Math.min(width, height) / (2 * (C.ARENA_RADIUS + VIEW_MARGIN));
    let cx = width / 2;
    let cy = height / 2;
    if (now < this.shakeUntil) {
      const amount = this.shakePower * 7 * ((this.shakeUntil - now) / SHAKE_MS);
      cx += (Math.random() * 2 - 1) * amount;
      cy += (Math.random() * 2 - 1) * amount;
    }

    // 월드 좌표 (경기장 중심 = 0,0)
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * cx, dpr * cy);
    this.drawArena(state?.arenaRadius ?? C.ARENA_RADIUS, now);
    if (!state) return;

    const ordered = [...state.players].sort((a, b) => Number(b.out) - Number(a.out));
    for (const p of ordered) this.drawTop(p, skins.get(p.id), dt);
    this.drawSparks(now);

    // 이름표는 화면 좌표로 그려 글자가 흐려지지 않게 한다
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const p of state.players) {
      const skin = skins.get(p.id);
      if (!skin || p.fall > 0.25) continue;
      this.drawLabel(cx + p.x * scale, cy + (p.y - C.TOP_RADIUS - 10) * scale - 12, skin);
    }
  }

  private drawArena(radius: number, now: number): void {
    const { ctx } = this;
    const R = C.ARENA_RADIUS;
    const shrinking = radius < R - 0.5;

    // 경기장 외벽
    ctx.beginPath();
    ctx.arc(0, 0, R + 22, 0, TAU);
    ctx.fillStyle = '#0b1235';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(129, 140, 248, 0.35)';
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * (R + 11), Math.sin(a) * (R + 11), 2.2, 0, TAU);
      ctx.fill();
    }

    // 무너진 바닥 영역
    if (shrinking) {
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, TAU);
      ctx.fillStyle = '#04060f';
      ctx.fill();
      ctx.setLineDash([10, 10]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255, 90, 95, 0.35)';
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 바닥
    const floor = ctx.createRadialGradient(0, -radius * 0.25, radius * 0.05, 0, 0, radius);
    floor.addColorStop(0, '#2b3a8c');
    floor.addColorStop(0.65, '#1a2463');
    floor.addColorStop(1, '#121a4a');
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, TAU);
    ctx.fillStyle = floor;
    ctx.fill();

    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    for (const k of [0.33, 0.66]) {
      ctx.beginPath();
      ctx.arc(0, 0, radius * k, 0, TAU);
      ctx.stroke();
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + Math.PI / 8;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * radius * 0.12, Math.sin(a) * radius * 0.12);
      ctx.lineTo(Math.cos(a) * radius * 0.94, Math.sin(a) * radius * 0.94);
      ctx.stroke();
    }

    // 중앙 표시
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, TAU);
    ctx.fillStyle = 'rgba(255, 212, 59, 0.18)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 212, 59, 0.45)';
    ctx.stroke();

    // 가장자리 위험 구역
    const band = ctx.createRadialGradient(0, 0, Math.max(0, radius - 44), 0, 0, radius);
    band.addColorStop(0, 'rgba(255, 90, 95, 0)');
    band.addColorStop(1, 'rgba(255, 90, 95, 0.28)');
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, TAU);
    ctx.fillStyle = band;
    ctx.fill();

    // 네온 테두리 (축소 중에는 빨간색으로 깜빡임)
    ctx.save();
    const glow = shrinking ? '#ff5a5f' : '#22d3ee';
    ctx.shadowColor = glow;
    ctx.shadowBlur = 18;
    ctx.globalAlpha = shrinking ? 0.55 + 0.45 * Math.sin(now / 110) : 1;
    ctx.lineWidth = 5;
    ctx.strokeStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  private drawTop(p: SpinTopPlayerState, skin: TopSkin | undefined, dt: number): void {
    const { ctx } = this;
    const alpha = (1 - p.fall) * (skin?.offline ? 0.45 : 1);
    if (alpha <= 0.02) return;
    const color = skin?.color ?? '#94a3b8';
    const r = C.TOP_RADIUS;
    const spinSpeed = (p.dashing ? 30 : 16) * (1 - p.fall * 0.8);
    const angle = (this.spin.get(p.id) ?? Math.random() * TAU) + spinSpeed * dt;
    this.spin.set(p.id, angle);

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.globalAlpha = alpha;

    // 돌진 잔상
    if (p.dashing) {
      ctx.fillStyle = color;
      for (let k = 3; k >= 1; k--) {
        ctx.globalAlpha = alpha * (0.3 - k * 0.07);
        ctx.beginPath();
        ctx.arc(-p.vx * 0.018 * k, -p.vy * 0.018 * k, r * (1 - k * 0.08), 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = alpha;
    }

    const size = 1 - p.fall * 0.6; // 떨어질수록 작아짐
    ctx.scale(size, size);

    // 그림자
    ctx.beginPath();
    ctx.ellipse(4, 7, r, r * 0.9, 0, 0, TAU);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fill();

    // 금속 테두리
    ctx.save();
    if (p.dashing) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 28;
    }
    const metal = ctx.createLinearGradient(-r, -r, r, r);
    metal.addColorStop(0, '#f8fafc');
    metal.addColorStop(0.45, '#a5b4cb');
    metal.addColorStop(1, '#3f4a63');
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fillStyle = metal;
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#0a0f2e';
    ctx.stroke();

    // 플레이어 색 원판
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.8, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();

    // 회전하는 날개와 하이라이트
    ctx.save();
    ctx.rotate(angle);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
    for (let i = 0; i < 3; i++) {
      ctx.rotate(TAU / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(r * 0.5, -r * 0.65, r * 0.8, -r * 0.1);
      ctx.quadraticCurveTo(r * 0.42, -r * 0.12, 0, 0);
      ctx.fill();
    }
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.9, 0, 0.9);
    ctx.stroke();
    ctx.restore();

    // 중심 축
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.36, 0, TAU);
    ctx.fillStyle = '#0a0f2e';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.14, 0, TAU);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    // 내 팽이: 돌진 쿨다운 게이지
    if (skin?.isMe && !p.out) {
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.beginPath();
      ctx.arc(0, 0, r + 8, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = p.cooldown <= 0 ? '#ffd43b' : 'rgba(255, 212, 59, 0.55)';
      ctx.beginPath();
      ctx.arc(0, 0, r + 8, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - p.cooldown));
      ctx.stroke();
    }
    ctx.restore();
  }

  private trackClash(state: SpinTopState, now: number): void {
    const { seq, x, y, power } = state.clash;
    if (this.lastClashSeq >= 0 && seq > this.lastClashSeq) {
      this.sparks.push({ x, y, power, born: now });
      this.shakeUntil = now + SHAKE_MS;
      this.shakePower = Math.max(0.3, power);
    }
    this.lastClashSeq = seq;
  }

  private drawSparks(now: number): void {
    const { ctx } = this;
    this.sparks = this.sparks.filter((s) => now - s.born < SPARK_MS);
    for (const s of this.sparks) {
      const k = (now - s.born) / SPARK_MS;
      const reach = 16 + 48 * k * (0.6 + s.power);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.globalAlpha = 1 - k;
      ctx.lineCap = 'round';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffd43b';
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU + s.born * 0.001;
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
      ctx.restore();
    }
  }

  private drawLabel(x: number, y: number, skin: TopSkin): void {
    const { ctx } = this;
    ctx.font = LABEL_FONT;
    const text = skin.offline ? `${skin.name} · 연결 끊김` : skin.name;
    const w = ctx.measureText(text).width + 18;
    const h = 22;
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
  }
}
