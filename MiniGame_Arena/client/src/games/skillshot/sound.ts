import type { ShotEffect } from '@arena/shared';

// 사용자 입력 이후에만 활성화하는 짧은 합성음. 계정·기기 권한이 필요 없다.
export class DuelSound {
  private ctx?: AudioContext;
  enabled = true;

  unlock() {
    if (!this.enabled || !window.AudioContext) return;
    this.ctx ??= new AudioContext();
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
  }

  close() {
    void this.ctx?.close();
  }

  play(e: ShotEffect) {
    const a = this.ctx;
    if (!this.enabled || !a || a.state !== 'running') return;
    const tone = (
      start: number,
      end: number,
      duration: number,
      volume: number,
      type: OscillatorType = 'sine',
      delay = 0,
    ) => {
      const osc = a.createOscillator(),
        gain = a.createGain(),
        t = a.currentTime + delay;
      osc.type = type;
      osc.frequency.setValueAtTime(start, t);
      osc.frequency.exponentialRampToValueAtTime(end, t + duration);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(volume, t + 0.007);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      osc.connect(gain).connect(a.destination);
      osc.start(t);
      osc.stop(t + duration);
    };
    if (e.type === 'hit') {
      tone(210, 42, 0.24, 0.25, 'triangle');
      tone(950, 240, 0.1, 0.07, 'square');
      if (e.combo || e.key === 'W') {
        tone(690, 900, 0.24, 0.13);
        tone(1380, 1320, 0.38, 0.08, 'sine', 0.055);
      }
    } else if (e.type === 'blast') tone(150, 32, 0.28, 0.18, 'sawtooth');
    else if (e.type === 'bounce') tone(1650, 920, 0.11, 0.08);
    else if (e.type === 'recall') tone(340, 950, 0.19, 0.08);
    else if (e.type === 'charge') tone(110, 900, 0.95, 0.09, 'triangle');
    else if (e.type === 'blink') tone(310, 1800, 0.23, 0.1);
    else if (e.key === 'R') tone(280, 37, 0.55, 0.15, 'sawtooth');
    else if (e.key === 'W') tone(770, 410, 0.32, 0.1);
    else tone(930, 130, 0.2, 0.1, 'triangle');
  }
}
