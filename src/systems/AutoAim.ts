import { distance, type Vec2 } from '../core/math';

export interface AimCandidate extends Vec2 {
  id: number;
}

export interface AutoAimOptions {
  /** Maximální dosah v pixelech. */
  range: number;
  /** 0.15 = nový cíl musí být aspoň o 15 % blíž než ten současný. */
  hysteresis: number;
}

/**
 * Vybere cíl auto-aimu: nejbližší nepřítel v dosahu, na kterého je vidět.
 * Hystereze brání „skákání“ zaměřovače mezi dvěma skoro stejně vzdálenými cíli.
 */
export function selectTarget<T extends AimCandidate>(
  origin: Vec2,
  candidates: readonly T[],
  currentId: number | null,
  opts: AutoAimOptions,
  hasLineOfSight: (from: Vec2, to: Vec2) => boolean,
): T | null {
  let best: T | null = null;
  let bestDist = Infinity;
  let current: T | null = null;
  let currentDist = Infinity;

  for (const c of candidates) {
    const d = distance(origin, c);
    if (d > opts.range) continue;
    if (!hasLineOfSight(origin, c)) continue;
    if (c.id === currentId) {
      current = c;
      currentDist = d;
    }
    if (d < bestDist) {
      best = c;
      bestDist = d;
    }
  }

  if (current && best && best !== current) {
    return bestDist < currentDist * (1 - opts.hysteresis) ? best : current;
  }
  return current ?? best;
}
