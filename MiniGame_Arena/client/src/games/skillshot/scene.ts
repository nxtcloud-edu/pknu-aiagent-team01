import {
  SKILLSHOT as C,
  advance,
  blinkEnd,
  clamp,
  fieldSize,
  onBank,
  type PlayerSlot,
  type ShotEffect,
  type ShotKey,
  type ShotPoint,
  type SkillshotInput,
  type SkillshotState,
} from '@arena/shared';
import { slotColor } from '../../ui/theme';
import { HEIGHT, WIDTH, circle, paintField, drawField, orientField, ring, tau } from './field';
import { charge, effect, missile } from './effects';
import { drawFighter } from './fighters';
import { DuelSound } from './sound';

type Command = SkillshotInput['action'];
const dist = (a: ShotPoint, b: ShotPoint) => Math.hypot(a.x - b.x, a.y - b.y);

export class Scene {
  private readonly field = paintField();
  private readonly pen: CanvasRenderingContext2D;
  readonly sound = new DuelSound();
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private state: SkillshotState | null = null;
  private received = 0;
  private lastFrame = 0;
  private effects: (ShotEffect & { firstFrame?: number })[] = [];
  private seq = 0;
  private lastInput?: { seq: number; sent: number };
  private local?: ShotPoint;
  private prediction?: { seq: number; goal: ShotPoint; sent: number };
  private latency = 0;
  private click?: { goal: ShotPoint; time: number };
  private pointer?: ShotPoint;
  selected: ShotKey | null = null;
  active = false;

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly slot: PlayerSlot,
    private send: (input: SkillshotInput) => void,
  ) {
    this.pen = canvas.getContext('2d')!;
  }

  private layout() {
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight;
    const vertical = h > w;
    const bounds = fieldSize(this.state?.tick ?? 0);
    const zoom = 1 + (1 - bounds.w / C.HALF_W) * (vertical ? 1.35 : 1);
    return {
      w,
      h,
      scale: zoom * (vertical ? Math.min(w / HEIGHT, h / WIDTH) : Math.min(w / WIDTH, h / HEIGHT)),
      axis: vertical ? (this.slot ? 1 : -1) : 0,
    };
  }

  aim(clientX: number, clientY: number) {
    const r = this.canvas.getBoundingClientRect();
    this.pointer = { x: clientX - r.left - r.width / 2, y: clientY - r.top - r.height / 2 };
  }

  // 축소 중에도 정지한 커서가 가리키는 지점을 현재 카메라 배율로 계산한다.
  private target(scale: number, axis: number) {
    if (!this.pointer || !scale) return;
    const dx = this.pointer.x / scale,
      dy = this.pointer.y / scale;
    return axis ? { x: axis * dy, y: axis * dx } : { x: dx, y: dy };
  }

  receive(state: SkillshotState) {
    const now = performance.now();
    const p = state.players[this.slot];
    if (this.lastInput && p.ack === this.lastInput.seq) {
      this.latency = this.latency * 0.4 + clamp(now - this.lastInput.sent - 12, 0, 150) * 0.6;
      this.lastInput = undefined;
    }
    if (this.prediction && p.ack >= this.prediction.seq) this.prediction = undefined;
    if (!this.state || !state.tick || state.tick < this.state.tick) {
      this.local = { x: p.x, y: p.y };
      this.seq = p.ack;
      this.effects = [];
    }
    this.received = now;
    this.state = state;
    for (const e of state.effects) {
      this.effects.push({ ...e });
      this.sound.play(e);
    }
  }

  command(action: Command) {
    const p = this.state?.players[this.slot];
    if (!p || !this.state || !this.active) return;
    const tick = this.state.tick;
    const { scale, axis } = this.layout();
    const target = this.target(scale, axis);
    if (!target) return;
    const sent = performance.now(),
      seq = ++this.seq;
    if (action === 'move') {
      const goal = onBank(this.slot, target, tick);
      this.click = { goal, time: sent };
      this.prediction = { seq, sent, goal };
    } else if (!p.chargeUntil && action === 'E' && p.ready.E <= tick && this.local && dist(this.local, target) > 0.01) {
      const to = blinkEnd(this.slot, this.local, Math.atan2(target.y - this.local.y, target.x - this.local.x), tick);
      if (dist(this.local, to) > 0.01) {
        this.local = to;
        this.prediction = { seq, sent, goal: to };
        this.click = undefined;
      }
    }
    this.lastInput = { seq, sent };
    this.send({ action, x: target.x, y: target.y, seq });
  }

  draw(now: number) {
    const c = this.pen,
      canvas = this.canvas;
    const { w, h, scale, axis } = this.layout();
    if (scale <= 0) return;
    const dpr = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    const state = this.state;
    if (!state) return;
    const dt = clamp(now - this.lastFrame, 0, 60) / 1000;
    this.lastFrame = now;
    // 이웃 스냅샷 사이에서는 확정된 이동 속도만큼 보간한다. 패킷 정체 때는 60ms 뒤 정지.
    const age = this.active && state.tick ? clamp(now - this.received, 0, 60) / 1000 : 0;
    // 최종 스냅샷 뒤에도 마지막 일격의 흔들림과 잔상은 자연스럽게 끝낸다.
    const ended = state.players.some((p) => p.hp === 0);
    const tick = state.tick + (ended ? clamp(now - this.received, 0, 800) / 1000 : age) * C.HZ;
    this.effects = this.effects.filter((e) => tick - e.tick < 45);
    const shake = this.calm
      ? 0
      : this.effects.reduce(
          (amount, e) =>
            e.type === 'hit'
              ? Math.max(amount, (1 - (tick - e.tick) / 12) * (e.combo || e.key === 'R' ? 8 : 3))
              : amount,
          0,
        );
    c.translate(w / 2 + shake * Math.cos(now * 0.14), h / 2 + shake * Math.sin(now * 0.12));
    c.scale(scale, scale);
    orientField(c, axis);
    drawField(c, this.field, tick, now);
    const size = fieldSize(tick);

    const positions = state.players.map((p, i) => {
      if (p.chargeUntil || !this.active) {
        if (i === this.slot) this.local = { x: p.x, y: p.y };
        return p;
      }
      if (i !== this.slot) return onBank(p.slot, advance(p, p.goal, age), tick);
      // 내 클릭은 즉시 반영하고 서버 확인 뒤 작은 오차를 여러 프레임에 걸쳐 보정한다.
      const pending = this.prediction && now - this.prediction.sent < 300 ? this.prediction : undefined;
      const predicted = advance(this.local ?? p, pending?.goal ?? p.goal, dt);
      const auth = advance(p, p.goal, age + this.latency / 1000);
      const blend = pending ? 0 : dist(predicted, auth) > 55 ? 1 : 1 - Math.exp(-dt * 26);
      this.local = onBank(
        p.slot,
        {
          x: predicted.x + (auth.x - predicted.x) * blend,
          y: predicted.y + (auth.y - predicted.y) * blend,
        },
        tick,
      );
      return this.local;
    });

    c.save();
    c.beginPath();
    c.rect(-size.w, -size.h, size.w * 2, size.h * 2);
    c.clip();
    const pos = positions[this.slot];
    const cursor = this.target(scale, axis);
    if (cursor && this.active && !state.players[this.slot].chargeUntil) {
      const { x, y } = cursor;
      c.save();
      c.translate(pos.x, pos.y);
      c.rotate(Math.atan2(y - pos.y, x - pos.x));
      c.strokeStyle = slotColor(this.slot) + '92';
      c.setLineDash([4, 8]);
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(40, 0);
      c.lineTo(Math.max(40, dist(pos, cursor)), 0);
      c.stroke();
      c.restore();
      circle(c, x, y, 8, 'transparent', '#ffffffb0', 1.5);
      if (this.selected === 'E') {
        const to = blinkEnd(this.slot, pos, Math.atan2(y - pos.y, x - pos.x), tick);
        circle(c, to.x, to.y, 22, '#8fffd536', '#8fffd5', 2);
      }
    }
    if (this.click && now - this.click.time < 450) {
      const k = clamp((now - this.click.time) / 450, 0, 1);
      c.save();
      c.translate(this.click.goal.x, this.click.goal.y);
      c.globalAlpha = 1 - k;
      ring(c, 10 + 18 * k, '#ffe466', 2);
      for (let j = 0; j < 4; j++) {
        c.rotate(tau / 4);
        ring(c, 14 - k * 6, '#ffe466', 5, -0.28, 0.28);
      }
      c.restore();
    }
    for (const p of state.players) charge(c, p, tick);
    c.restore();
    for (const p of state.players) {
      const mine = p.slot === this.slot;
      const here = positions[p.slot];
      const casting =
        p.chargeUntil || this.effects.some((e) => e.owner === p.slot && e.type === 'fire' && tick - e.tick < 15);
      const aim = mine ? cursor : undefined;
      const facing = aim && !casting ? Math.atan2(aim.y - here.y, aim.x - here.x) : p.angle;
      c.save();
      c.translate(here.x, here.y);
      orientField(c, axis);
      const walking = this.active && !p.chargeUntil && dist(here, p.goal) > 1;
      const screenFacing = axis ? (axis * Math.PI) / 2 - facing : facing;
      drawFighter(c, p, screenFacing, mine, walking, this.effects, now, tick);
      c.restore();
    }
    c.save();
    c.beginPath();
    c.rect(-size.w - 6, -size.h - 6, 2 * size.w + 12, 2 * size.h + 12);
    c.clip();
    for (const m of state.missiles) {
      const launch = m.key === 'Q' && this.effects.find(
        (e) => e.type === 'fire' && e.key === 'Q' && e.owner === m.owner && e.tick === m.born,
      );
      let drawTick = tick;
      if (launch) {
        // 여러 스냅샷이 한 프레임에 도착해도 첫 화면은 발사 위치에서 시작한다.
        // 밀린 시간만 90ms에 걸쳐 따라잡고, 서버에서 사라진 탄은 다시 그리지 않는다.
        const visibleMs = now - (launch.firstFrame ??= now);
        const skipped = Math.max(0, tick - m.born - 1 - (visibleMs * C.HZ) / 1000);
        drawTick -= skipped * Math.max(0, 1 - visibleMs / 90);
      }
      const length = (C.SHOTS[m.key].speed * (drawTick - state.tick)) / C.HZ;
      missile(c, { ...m, x: m.x + Math.cos(m.angle) * length, y: m.y + Math.sin(m.angle) * length }, drawTick);
    }
    c.restore();
    for (const e of this.effects) effect(c, e, (tick - e.tick) / C.HZ, axis);
  }
}
