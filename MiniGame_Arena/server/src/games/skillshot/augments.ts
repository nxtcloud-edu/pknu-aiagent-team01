import {
  AUGMENT_IDS,
  SKILLS,
  SKILLSHOT as C,
  type AugmentId,
  type ShotFighter,
  type SkillshotState,
} from '@arena/shared';

export function grantAugment(p: ShotFighter, id: AugmentId, tick: number) {
  if (p.augments.length >= C.AUGMENT_LIMIT || p.augments.includes(id)) return false;
  p.augments.push(id);
  p.augmentOffer = null;
  if (id === 'cooldown')
    for (const key of SKILLS) {
      p.ready[key] = tick + Math.ceil(Math.max(0, p.ready[key] - tick) / 2);
    }
  if (id === 'ink') p.nextInkAt = tick + C.INK_INTERVAL * C.HZ;
  return true;
}

export function pickAugment(p: ShotFighter, choice: unknown, round: unknown, tick: number) {
  const offer = p.augmentOffer;
  if (
    !offer ||
    round !== offer.round ||
    typeof choice !== 'string' ||
    !offer.options.includes(choice as AugmentId)
  )
    return false;
  return grantAugment(p, choice as AugmentId, tick);
}

// 둘 다 먼저 골라도 동일하게 3초를 보장한다. 전투 시계는 여기서 흐르지 않는다.
export function stepSelection(game: SkillshotState, random: () => number) {
  if (--game.pickTicks > 0) return;
  for (const p of game.players) {
    const offer = p.augmentOffer;
    if (offer) {
      grantAugment(p, offer.options[Math.floor(random() * offer.options.length)], game.tick);
    }
  }
}

export function stepAugments(game: SkillshotState, random: () => number = Math.random) {
  for (const p of game.players) {
    if (p.nextInkAt && game.tick >= p.nextInkAt) {
      const target = game.players[1 - p.slot];
      target.inkUntil = game.tick + C.INK_DURATION * C.HZ;
      p.nextInkAt = game.tick + C.INK_INTERVAL * C.HZ;
    }
    if (game.tick % (C.AUGMENT_INTERVAL * C.HZ) !== 0 || p.augments.length >= C.AUGMENT_LIMIT || p.augmentOffer)
      continue;
    const pool = AUGMENT_IDS.filter((id) => !p.augments.includes(id));
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    game.pickTicks = C.AUGMENT_PICK_TIME * C.HZ;
    p.augmentOffer = {
      round: game.tick / (C.AUGMENT_INTERVAL * C.HZ),
      options: pool.slice(0, 3),
    };
  }
}
