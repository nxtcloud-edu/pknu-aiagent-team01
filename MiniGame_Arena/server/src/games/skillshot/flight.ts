import { SKILLSHOT as C, arenaPolygon, insideArena, type Missile, type ShotPoint, type SkillshotState } from '@arena/shared';

const polygon = arenaPolygon();
// 경기장 중심 (0, 0)에서 바깥을 향하는 단위 법선. 강둑은 외벽이 아니다.
const walls = polygon.map((p, i) => {
  const q = polygon[(i + 1) % polygon.length];
  const dx = q.x - p.x, dy = q.y - p.y;
  const length = Math.hypot(dx, dy) * Math.sign(p.x * dy - p.y * dx);
  const nx = dy / length, ny = -dx / length;
  return { nx, ny, limit: nx * p.x + ny * p.y };
});

/** 한 틱 동안 상대 이동까지 고려한 첫 접촉 시점. */
function contact(x: number, y: number, dx: number, dy: number, radius: number) {
  const c = x * x + y * y - radius * radius;
  if (c <= 0) return 0;
  const a = dx * dx + dy * dy, b = x * dx + y * dy;
  const d = b * b - a * c;
  return b < 0 && d >= 0 ? (-b - Math.sqrt(d)) / a : Infinity;
}

export type Impact = { missile: Missile; at: number; splash: boolean };

/** 외벽에 닿은 틱도 남은 이동량을 반사·귀환 경로에서 끝까지 판정한다. */
export function fly(game: SkillshotState, m: Missile, before: ShotPoint[], hits: Impact[]): boolean {
  const caster = game.players[m.owner], target = game.players[1 - m.owner];
  const prev = before[target.slot];
  const tx = target.x - prev.x, ty = target.y - prev.y;
  const speed = C.SHOTS[m.key].speed / C.HZ;
  const radius = C.SHOTS[m.key].radius * (m.scale ?? 1);
  const emit = (type: 'bounce' | 'recall' | 'blast') => {
    game.effects.push({ type, key: m.key, owner: m.owner, tick: game.tick, x: m.x, y: m.y, angle: m.angle });
  };
  let at = 0;
  while (at < 1) {
    let duration = 1 - at;
    let wall: (typeof walls)[number] | undefined;
    let arrives = false;
    if (m.returning) {
      const x = caster.x - m.x, y = caster.y - m.y;
      m.angle = Math.atan2(y, x);
      const travel = Math.hypot(x, y) / speed;
      arrives = travel <= duration;
      duration = Math.min(duration, travel);
    }
    const vx = Math.cos(m.angle) * speed, vy = Math.sin(m.angle) * speed;
    if (!m.returning && (m.ricochet || m.recall || m.unstable || m.turnedAt !== undefined)) {
      for (const edge of walls) {
        const outward = vx * edge.nx + vy * edge.ny;
        if (outward < 1e-9) continue;
        const time = Math.max(0, (edge.limit - m.x * edge.nx - m.y * edge.ny) / outward);
        if (time <= duration) {
          wall = edge;
          duration = time;
        }
      }
    }
    const impact = contact(m.x - prev.x - tx * at, m.y - prev.y - ty * at, vx - tx, vy - ty, C.RADIUS + radius);
    const travel = Math.min(impact, duration);
    m.x += vx * travel;
    m.y += vy * travel;
    at += travel;
    if (impact <= duration) {
      if (m.unstable) emit('blast');
      hits.push({ missile: m, at, splash: false });
      return false;
    }
    if (!wall) return !arrives && insideArena(m, radius);
    if (m.ricochet) {
      const dot = vx * wall.nx + vy * wall.ny;
      m.angle = Math.atan2(vy - 2 * dot * wall.ny, vx - 2 * dot * wall.nx);
      m.ricochet = false;
      m.turnedAt = game.tick;
      emit('bounce');
      continue;
    }
    if (m.unstable) {
      emit('blast');
      if (Math.hypot(m.x - prev.x - tx * at, m.y - prev.y - ty * at) <= C.BLAST_RADIUS + C.RADIUS) {
        hits.push({ missile: m, at, splash: true });
      }
    }
    if (!m.recall) return false;
    m.recall = false;
    m.returning = true;
    m.turnedAt = game.tick;
    m.angle = Math.atan2(caster.y - m.y, caster.x - m.x);
    emit('recall');
  }
  return true;
}
