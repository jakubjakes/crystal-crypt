import { distance, type Vec2 } from '../core/math';

/** Cokoli, s čím jde interagovat klávesou E (zbraň na zemi, truhla, zboží…). */
export interface Interactable extends Vec2 {
  /** Text výzvy v HUD a jeho barva. */
  prompt(): { text: string; color: string };
  interact(): void;
  /** false = už nejde použít (otevřená truhla, prodané zboží). */
  readonly available: boolean;
}

/** Najde nejbližší dostupný objekt v dosahu (v pixelech). */
export function findNearest<T extends Vec2 & { available: boolean }>(
  from: Vec2,
  items: readonly T[],
  radius: number,
): T | null {
  let best: T | null = null;
  let bestDist = radius;
  for (const it of items) {
    if (!it.available) continue;
    const d = distance(from, it);
    if (d <= bestDist) {
      best = it;
      bestDist = d;
    }
  }
  return best;
}
