import type { SpinTopState } from '@arena/shared';

/** 서버 스냅샷(30Hz) 사이를 보간해 60fps 로 부드럽게 그리기 위한 버퍼 */
const INTERP_DELAY_MS = 70;
const MAX_SNAPSHOTS = 40;

export class SnapshotBuffer {
  private snaps: SpinTopState[] = [];
  /** performance.now() - 서버 시뮬레이션 시간. 가장 빨리 도착한 패킷 기준으로 추정 */
  private offset: number | null = null;

  push(state: SpinTopState): void {
    const last = this.snaps[this.snaps.length - 1];
    if (last && state.t < last.t) {
      this.snaps = [];
      this.offset = null;
    }
    if (last && state.t === last.t) this.snaps[this.snaps.length - 1] = state;
    else this.snaps.push(state);
    if (this.snaps.length > MAX_SNAPSHOTS) this.snaps.shift();

    // t = 0 은 카운트다운 중 정지 화면이므로 시간 추정에 쓰지 않는다
    if (state.t > 0) {
      const sample = performance.now() - state.t;
      if (this.offset === null || sample < this.offset) this.offset = sample;
      else this.offset += (sample - this.offset) * 0.02;
    }
  }

  sample(now: number): SpinTopState | null {
    const n = this.snaps.length;
    if (n === 0) return null;
    const newest = this.snaps[n - 1];
    if (this.offset === null || n === 1) return newest;

    const renderT = now - this.offset - INTERP_DELAY_MS;
    if (renderT >= newest.t) return newest;
    let i = n - 1;
    while (i > 0 && this.snaps[i - 1].t > renderT) i--;
    if (i === 0) return this.snaps[0];

    const a = this.snaps[i - 1];
    const b = this.snaps[i];
    return lerpState(a, b, (renderT - a.t) / (b.t - a.t || 1));
  }
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

function lerpState(a: SpinTopState, b: SpinTopState, k: number): SpinTopState {
  return {
    ...b,
    arenaRadius: lerp(a.arenaRadius, b.arenaRadius, k),
    players: b.players.map((pb) => {
      const pa = a.players.find((p) => p.id === pb.id);
      if (!pa) return pb;
      return { ...pb, x: lerp(pa.x, pb.x, k), y: lerp(pa.y, pb.y, k), fall: lerp(pa.fall, pb.fall, k) };
    }),
  };
}
