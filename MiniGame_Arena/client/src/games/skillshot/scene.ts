import {
  SKILLSHOT as C,
  advance,
  fighterBlink,
  moveSpeed,
  projectileScale,
  qAngles,
  clamp,
  onBank,
  type PlayerSlot,
  type Missile,
  type ShotEffect,
  type ShotKey,
  type ShotPoint,
  type SkillshotInput,
  type SkillshotState,
  type AugmentId,
} from '@arena/shared';
import { slotColor } from '../../ui/theme';
import { circle, paintField, drawField, orientField, traceArena, ring, tau } from './field';
import { shotViewport, screenToWorld, type ShotViewport } from './viewport';
import { charge, effect, missile } from './effects';
import { drawFighter } from './fighters';
import { DuelSound } from './sound';

type Command = ShotKey | 'move';
const dist = (a: ShotPoint, b: ShotPoint) => Math.hypot(a.x - b.x, a.y - b.y);

export class Scene {
  private readonly field = paintField();
  private readonly pen: CanvasRenderingContext2D;
  readonly sound = new DuelSound();
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private state: SkillshotState | null = null;
  private received = 0;
  private lastFrame = 0;
  private effects: (ShotEffect & {
    firstFrame?: number;
    predicted?: boolean;
    predictedTicks?: number;
    confirmed?: number;
  })[] = [];
  private casts = new Map<number, { shots: Missile[]; sent: number }>();
  private flightProgress = new Map<string, { ticks: number; seen: number }>();
  private seq = 0;
  private lastInput?: { seq: number; sent: number };
  private local?: ShotPoint;
  private prediction?: { seq: number; goal: ShotPoint; sent: number; bank: PlayerSlot; blink?: boolean };
  private pendingAugment?: number;
  private latency = 0;
  private click?: { goal: ShotPoint; time: number };
  private pointer?: ShotPoint;
  private view?: ShotViewport;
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
    const { width, height } = this.canvas.getBoundingClientRect();
    return shotViewport(width, height, this.slot);
  }

  aim(clientX: number, clientY: number) {
    this.pointer = { x: clientX, y: clientY };
  }

  // 창 크기와 위치가 바뀌어도 화면의 커서 위치로 다시 계산한다.
  private target(view: ShotViewport) {
    if (!this.pointer || !view.scale) return;
    const rect = this.canvas.getBoundingClientRect();
    return screenToWorld(view, { x: this.pointer.x - rect.left, y: this.pointer.y - rect.top });
  }

  receive(state: SkillshotState) {
    if (
      this.state &&
      (state.tick < this.state.tick ||
        (state.revision !== undefined && this.state.revision !== undefined && state.revision <= this.state.revision))
    )
      return false;
    const now = performance.now();
    const p = state.players[this.slot];
    if (p.augmentOffer?.round !== this.pendingAugment) this.pendingAugment = undefined;
    if (this.lastInput && p.ack === this.lastInput.seq) {
      // 확인 왕복 시간의 절반만 보정해 고지연에서 이동을 두 배로 앞서 예측하지 않는다.
      this.latency = this.latency * 0.4 + clamp((now - this.lastInput.sent) / 2, 0, 250) * 0.6;
      this.lastInput = undefined;
    }
    if (this.prediction && p.ack >= this.prediction.seq) this.prediction = undefined;
    if (state.pickTicks && !this.state?.pickTicks) {
      this.prediction = undefined;
      this.casts.clear();
      this.flightProgress.clear();
      this.effects = this.effects.filter((e) => !e.predicted);
      for (const effect of this.effects) effect.predictedTicks = undefined;
    }
    if (!this.state) {
      this.local = { x: p.x, y: p.y };
      this.seq = p.ack;
      this.effects = [];
      this.casts.clear();
      this.flightProgress.clear();
    }
    this.seq = Math.max(this.seq, p.ack);
    this.received = now;
    this.state = state;
    for (const e of state.effects) {
      const preview = e.owner === this.slot && e.seq !== undefined ? this.casts.get(e.seq) : undefined;
      if (preview) this.effects = this.effects.filter((fx) => !(fx.predicted && fx.seq === e.seq));
      this.effects.push({
        ...e,
        firstFrame: preview ? now : undefined,
        predictedTicks: preview ? ((now - preview.sent) * C.HZ) / 1000 : undefined,
        confirmed: preview ? now : undefined,
      });
      if (!preview) this.sound.play(e);
    }
    for (const seq of this.casts.keys()) {
      if (seq <= p.ack) {
        this.casts.delete(seq);
        this.effects = this.effects.filter((e) => !(e.predicted && e.seq === seq));
      }
    }
    return true;
  }

  command(action: Command) {
    const p = this.state?.players[this.slot];
    if (!p || !this.state || this.state.pickTicks || !this.active) return;
    const tick = this.state.tick;
    if (action !== 'move' && p.stunnedUntil > tick) return;
    if (action === 'E' && this.prediction?.blink && performance.now() - this.prediction.sent < 1000) return;
    const nextView = this.layout();
    const rewind = action === 'E' && p.rewind && tick <= p.rewind.until ? p.rewind : undefined;
    const target = rewind ?? this.target(this.view?.w === nextView.w && this.view.h === nextView.h ? this.view : nextView);
    if (!target) return;
    const sent = performance.now(),
      seq = ++this.seq;
    if (action === 'move') {
      const bank = this.prediction?.bank ?? p.bank;
      const goal = onBank(bank, target);
      this.click = { goal, time: sent };
      this.prediction = { seq, sent, goal, bank };
    } else if (!p.chargeUntil && action === 'E' && this.local && (rewind || (p.ready.E <= tick && dist(this.local, target) > 0.01))) {
      const to = rewind ?? fighterBlink(
        { ...p, ...this.local, bank: this.prediction?.bank ?? p.bank },
        Math.atan2(target.y - this.local.y, target.x - this.local.x),
      );
      if (dist(this.local, to) > 0.01) {
        this.local = to;
        this.prediction = { seq, sent, goal: to, bank: to.bank, blink: true };
        this.click = undefined;
      }
    } else if (
      (action === 'Q' || action === 'W') &&
      !p.chargeUntil &&
      p.ready[action] <= tick &&
      dist(this.local ?? p, target) > 0.01 &&
      ![...this.casts.values()].some((cast) => cast.shots[0].key === action && sent - cast.sent < 1000)
    ) {
      // 발사 연출만 즉시 예측한다. 체력·표식·쿨타임은 서버 확인으로만 바뀐다.
      const origin = this.local ?? p;
      const angle = Math.atan2(target.y - origin.y, target.x - origin.x);
      const shots: Missile[] = (action === 'Q' ? qAngles(p, angle) : [angle]).map((direction, pellet) => ({
        ...origin,
        angle: direction,
        key: action,
        owner: this.slot,
        born: tick,
        seq,
        pellet,
        scale: projectileScale(p, action),
      }));
      const fx: ShotEffect = { ...origin, angle, owner: this.slot, seq, key: action, type: 'fire', tick };
      this.casts.set(seq, { shots, sent });
      this.effects.push({ ...fx, firstFrame: sent, predicted: true });
      this.sound.play(fx);
    }
    this.lastInput = { seq, sent };
    this.send({ action, x: target.x, y: target.y, seq });
  }

  chooseAugment(choice: AugmentId, round: number) {
    const offer = this.state?.players[this.slot].augmentOffer;
    if (
      !this.active ||
      !offer ||
      offer.round !== round ||
      !offer.options.includes(choice) ||
      this.pendingAugment === round
    )
      return;
    this.pendingAugment = round;
    this.send({ action: 'augment', seq: ++this.seq, offer: round, choice });
  }

  chooseAugmentIndex(index: number) {
    const offer = this.state?.players[this.slot].augmentOffer;
    const choice = offer?.options[index];
    if (choice && offer) this.chooseAugment(choice, offer.round);
  }

  draw(now: number) {
    const c = this.pen,
      canvas = this.canvas;
    const layout = this.layout();
    const { w, h, scale, axis } = layout;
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
    const age = this.active && !state.pickTicks && state.tick ? clamp(now - this.received, 0, 60) / 1000 : 0;
    // 최종 스냅샷 뒤에도 마지막 일격의 흔들림과 잔상은 자연스럽게 끝낸다.
    const ended = state.players.some((p) => p.hp === 0);
    const tick = state.tick + (ended ? clamp(now - this.received, 0, 800) / 1000 : age) * C.HZ;
    this.effects = this.effects.filter((e) => tick - e.tick < 45);
    for (const [id, flight] of this.flightProgress) {
      if (now - flight.seen > 1000) this.flightProgress.delete(id);
    }
    const shake = this.calm
      ? 0
      : this.effects.reduce(
          (amount, e) =>
            e.type === 'hit'
              ? Math.max(amount, (1 - (tick - e.tick) / 12) * (e.combo || e.key === 'R' ? 8 : 3))
              : amount,
          0,
        );
    this.view = {
      ...layout,
      x: w / 2 + shake * Math.cos(now * 0.14),
      y: h / 2 + shake * Math.sin(now * 0.12),
    };
    c.translate(this.view.x, this.view.y);
    c.scale(scale, scale);
    orientField(c, axis);
    drawField(c, this.field, now);

    const positions = state.players.map((p, i) => {
      if (state.pickTicks || p.chargeUntil || p.stunnedUntil > state.tick || !this.active) {
        if (i === this.slot) this.local = { x: p.x, y: p.y };
        return p;
      }
      if (i !== this.slot) return onBank(p.bank, advance(p, p.goal, age, moveSpeed(p)));
      // 내 클릭은 즉시 반영하고 서버 확인 뒤 작은 오차를 여러 프레임에 걸쳐 보정한다.
      const pending = this.prediction && now - this.prediction.sent < 1000 ? this.prediction : undefined;
      const predicted = advance(this.local ?? p, pending?.goal ?? p.goal, dt, moveSpeed(p));
      const auth = advance(p, p.goal, age + this.latency / 1000, moveSpeed(p));
      const blend = pending ? 0 : dist(predicted, auth) > 55 ? 1 : 1 - Math.exp(-dt * 26);
      this.local = onBank(pending?.bank ?? p.bank, {
        x: predicted.x + (auth.x - predicted.x) * blend,
        y: predicted.y + (auth.y - predicted.y) * blend,
      });
      return this.local;
    });

    c.save();
    c.beginPath();
    traceArena(c);
    c.clip();
    const pos = positions[this.slot];
    const rewind = state.players[this.slot].rewind;
    if (rewind && rewind.until >= tick) {
      c.save();
      c.translate(rewind.x, rewind.y);
      circle(c, 0, 0, 23, '#b28aff33', '#cbb3ff88', 2);
      ring(c, 23, '#f2e9ff', 3, -tau / 4, -tau / 4 + tau * (rewind.until - tick) / (C.REWIND_TIME * C.HZ));
      c.restore();
    }
    const cursor = this.target(this.view);
    if (
      cursor &&
      !state.pickTicks &&
      this.active &&
      !state.players[this.slot].chargeUntil &&
      state.players[this.slot].stunnedUntil <= tick
    ) {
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
      if (this.selected === 'E' && !rewind) {
        const p = state.players[this.slot];
        const to = fighterBlink(
          { ...p, ...pos, bank: this.prediction?.bank ?? p.bank },
          Math.atan2(y - pos.y, x - pos.x),
        );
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
      const walking = this.active && !state.pickTicks && !p.chargeUntil && p.stunnedUntil <= tick && dist(here, p.goal) > 1;
      const screenFacing = axis ? (axis * Math.PI) / 2 - facing : facing;
      drawFighter(c, p, screenFacing, mine, walking, this.effects, now, tick);
      c.restore();
    }
    c.save();
    c.beginPath();
    traceArena(c);
    c.clip();
    for (const m of state.missiles) {
      const launch = state.pickTicks || m.turnedAt !== undefined ? undefined : this.effects.find(
        (e) => e.type === 'fire' && e.key === m.key && e.owner === m.owner && e.tick === m.born,
      );
      let drawTick = tick;
      if (launch && launch.predictedTicks !== undefined && launch.confirmed !== undefined) {
        // 서버 승인을 기다리며 그린 내 탄은 뒤로 되감지 않고, 서버가 따라올 때까지 전진 속도를 보정한다.
        const sinceConfirmation = (Math.max(0, now - launch.confirmed) * C.HZ) / 1000;
        drawTick = Math.max(tick, m.born + launch.predictedTicks + sinceConfirmation * 0.25);
      } else if (launch) {
        // 여러 스냅샷이 한 프레임에 도착해도 첫 화면은 발사 위치에서 시작한다.
        // 밀린 시간만 90ms에 걸쳐 따라잡고, 서버에서 사라진 탄은 다시 그리지 않는다.
        const visibleMs = now - (launch.firstFrame ??= now);
        const skipped = Math.max(0, tick - m.born - 1 - (visibleMs * C.HZ) / 1000);
        drawTick -= skipped * Math.max(0, 1 - visibleMs / 90);
      }
      const id = `${m.owner}/${m.key}/${m.seq ?? m.born}/${m.pellet ?? 0}` +
        (m.echo ? '/echo' : '') + (m.turnedAt !== undefined ? '/' + m.turnedAt : '');
      const progress = Math.max(drawTick - m.born, this.flightProgress.get(id)?.ticks ?? 0);
      this.flightProgress.set(id, { ticks: progress, seen: now });
      drawTick = m.born + progress;
      const length = (C.SHOTS[m.key].speed * (drawTick - state.tick)) / C.HZ;
      missile(c, { ...m, x: m.x + Math.cos(m.angle) * length, y: m.y + Math.sin(m.angle) * length }, drawTick);
    }
    for (const [seq, { shots, sent }] of this.casts) {
      const elapsed = Math.max(0, now - sent) / 1000;
      if (elapsed > 1) {
        this.casts.delete(seq);
        this.effects = this.effects.filter((e) => !(e.predicted && e.seq === seq));
        continue;
      }
      for (const shot of shots) {
        const length = C.SHOTS[shot.key].speed * elapsed;
        this.flightProgress.set(`${shot.owner}/${shot.key}/${seq}/${shot.pellet ?? 0}`, {
          ticks: elapsed * C.HZ,
          seen: now,
        });
        missile(
          c,
          {
            ...shot,
            x: shot.x + Math.cos(shot.angle) * length,
            y: shot.y + Math.sin(shot.angle) * length,
          },
          shot.born + elapsed * C.HZ,
        );
      }
    }
    c.restore();
    for (const e of this.effects) effect(c, e, (tick - e.tick) / C.HZ, axis);
  }
}
