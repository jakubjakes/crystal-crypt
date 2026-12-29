/**
 * mulberry32 – malý, rychlý a deterministický PRNG.
 * Stejný seed => stejná posloupnost čísel. Nikdy nepoužívej Math.random() v herní logice.
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pohodlný obal nad PRNG s pomocnými metodami. */
export class Rng {
  private readonly next: () => number;

  constructor(seed: number) {
    this.next = mulberry32(seed);
  }

  /** Desetinné číslo v intervalu [0, 1). */
  float(): number {
    return this.next();
  }

  /** Desetinné číslo v intervalu [min, max). */
  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  /** Celé číslo v intervalu [min, max] včetně obou mezí. */
  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
  }

  /** true s pravděpodobností p (0–1). */
  chance(p: number): boolean {
    return this.next() < p;
  }
}

/** Jednoduchý hash pro odvození dílčích seedů (např. hash(runSeed, world, level)). */
export function hashSeed(...parts: number[]): number {
  let h = 2166136261 >>> 0; // FNV-1a
  for (const p of parts) {
    h ^= p >>> 0;
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/** Vážený náhodný výběr podle pole `weight`. Prázdný seznam / nulové váhy => null. */
export function pickWeighted<T extends { weight: number }>(
  rng: Rng,
  items: readonly T[],
): T | null {
  const total = items.reduce((s, i) => s + i.weight, 0);
  if (items.length === 0 || total <= 0) return null;
  let roll = rng.range(0, total);
  for (const item of items) {
    roll -= item.weight;
    if (roll < 0) return item;
  }
  return items[items.length - 1]!;
}
