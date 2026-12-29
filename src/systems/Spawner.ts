import type { Rng } from '../core/rng';

export interface SpawnableEnemy {
  id: string;
  points: number;
}

/** Jeden nepřítel ve vlně. */
export interface WaveEntry {
  id: string;
  elite: boolean;
}

export interface WaveOptions {
  budget: readonly [number, number];
  waves: readonly [number, number];
  /** Šance, že vybraný nepřítel bude elitní (pokud na něj zbývá rozpočet). */
  eliteChance?: number;
  /** Elitní nepřítel stojí body × tento násobek (slabý 1 bod => elitní 3 body). */
  eliteCostMultiplier?: number;
}

/**
 * Rozdělí „rozpočet bodů“ bojové místnosti do vln (sekce 7).
 * Vrací seznam vln; každá vlna je seznam nepřátel.
 */
export function planWaves(
  rng: Rng,
  opts: WaveOptions,
  pool: readonly SpawnableEnemy[],
): WaveEntry[][] {
  const eliteChance = opts.eliteChance ?? 0;
  const eliteMul = opts.eliteCostMultiplier ?? 3;
  let budget = rng.int(opts.budget[0], opts.budget[1]);
  const picks: WaveEntry[] = [];

  for (let guard = 0; guard < 1000; guard++) {
    const affordable = pool.filter((e) => e.points <= budget);
    if (affordable.length === 0) break;
    const e = affordable[rng.int(0, affordable.length - 1)]!;
    const elite = rng.chance(eliteChance) && e.points * eliteMul <= budget;
    picks.push({ id: e.id, elite });
    budget -= elite ? e.points * eliteMul : e.points;
  }
  if (picks.length === 0) return [];

  // Vln nesmí být víc než nepřátel – každá vlna má aspoň jednoho.
  const waveCount = Math.min(picks.length, rng.int(opts.waves[0], opts.waves[1]));
  const waves: WaveEntry[][] = Array.from({ length: waveCount }, () => []);
  picks.forEach((p, i) => waves[i % waveCount]!.push(p));
  return waves;
}

/** Spočítá body vlny (pro testy a ladění). */
export function wavePoints(
  waves: readonly WaveEntry[][],
  pool: readonly SpawnableEnemy[],
  eliteCostMultiplier = 3,
): number {
  const pts = new Map(pool.map((p) => [p.id, p.points]));
  return waves
    .flat()
    .reduce((s, e) => s + (pts.get(e.id) ?? 0) * (e.elite ? eliteCostMultiplier : 1), 0);
}
