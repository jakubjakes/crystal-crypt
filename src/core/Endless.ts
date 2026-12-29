import { hashSeed } from './rng';
/**
 * Nekonečný sestup: úrovně se počítají jako HLOUBKA (1, 2, 3, …).
 * Z hloubky se odvodí svět (biom se střídá dokola), úroveň ve světě, kolo (loop)
 * a jak moc jsou nepřátelé silnější. Vše čisté funkce – snadno testovatelné a laditelné v JSON.
 */
export interface EndlessConfig {
  /** Násobek HP nepřátel za každou hloubku navíc (0,08 = +8 % za úroveň). */
  hpPerDepth: number;
  /** Každých N hloubek +1 poškození nepřátel. */
  damageEveryDepths: number;
  /** Bossové: +x × základní HP za každé další kolo všemi světy. */
  bossHpPerLoop: number;
  /** Rozpočet bodů vln navíc za hloubku. */
  budgetPerDepth: number;
  eliteChanceBase: number;
  eliteChancePerDepth: number;
  eliteChanceMax: number;
}

export interface DepthInfo {
  depth: number;
  /** Biom 1..worlds (dokola). */
  world: number;
  /** Úroveň ve světě 1..levelsPerWorld (poslední = boss). */
  level: number;
  /** Kolikáté kolo všemi světy (0 = první). */
  loop: number;
  /** „Úroveň obsahu“ 1..worlds – určuje nepřátele, rarity a ceny; po prvním kole zůstane max. */
  tier: number;
  isBoss: boolean;
}

export function depthInfo(depth: number, levelsPerWorld: number, worlds: number): DepthInfo {
  const zero = Math.max(0, depth - 1);
  const block = Math.floor(zero / levelsPerWorld);
  return {
    depth,
    world: (block % worlds) + 1,
    level: (zero % levelsPerWorld) + 1,
    loop: Math.floor(block / worlds),
    tier: Math.min(worlds, block + 1),
    isBoss: zero % levelsPerWorld === levelsPerWorld - 1,
  };
}

/** Jak silní jsou běžní nepřátelé v dané hloubce. */
export function enemyScaling(
  depth: number,
  c: EndlessConfig,
): { hpMul: number; damageBonus: number } {
  return {
    hpMul: 1 + c.hpPerDepth * (depth - 1),
    damageBonus: Math.floor((depth - 1) / c.damageEveryDepths),
  };
}

export function bossHpMultiplier(loop: number, c: EndlessConfig): number {
  return 1 + c.bossHpPerLoop * loop;
}

export function waveBudget(
  base: readonly [number, number],
  depth: number,
  c: EndlessConfig,
): [number, number] {
  const extra = Math.floor(c.budgetPerDepth * (depth - 1));
  return [base[0] + extra, base[1] + extra];
}

export function eliteChance(depth: number, c: EndlessConfig): number {
  return Math.min(c.eliteChanceMax, c.eliteChanceBase + c.eliteChancePerDepth * (depth - 1));
}

/**
 * Který boss čeká na konci úrovně `depth` (deterministicky ze seedu běhu).
 * V prvním kole jen bossové daného světa (každý svět má 2–3 možné), od druhého
 * kola kdokoli. Nikdy ne stejný boss dvakrát po sobě.
 */
export function pickBossId(
  bosses: readonly { id: string; world: number }[],
  runSeed: number,
  depth: number,
  levelsPerWorld: number,
  worlds: number,
): string {
  const info = depthInfo(depth, levelsPerWorld, worlds);
  const prevDepth = depth - levelsPerWorld;
  const prev =
    prevDepth >= 1 ? pickBossId(bosses, runSeed, prevDepth, levelsPerWorld, worlds) : null;
  const pool = info.loop === 0 ? bosses.filter((b) => b.world === info.world) : [...bosses];
  const options = pool.length > 1 ? pool.filter((b) => b.id !== prev) : pool;
  if (options.length === 0) throw new Error(`Žádný boss pro hloubku ${depth}`);
  const h = hashSeed(runSeed, depth, 0xb055);
  return options[h % options.length]!.id;
}

/** Vlastnosti nepřátel v hloubce (dělají je jinými, ne jen silnějšími). */
export const AFFIXES = ['shielded', 'splitting', 'teleporting', 'burning'] as const;
export type Affix = (typeof AFFIXES)[number];

/**
 * Které vlastnosti nepřítel dostane. Od hloubky 4 se objevují (šance roste
 * po 5 % za úroveň, max. 50 %); elity je mají vždy a od hloubky 15 dvě.
 */
export function rollAffixes(
  rng: { chance(p: number): boolean; int(a: number, b: number): number },
  depth: number,
  elite: boolean,
): Affix[] {
  if (depth < 4) return [];
  const chance = Math.min(0.5, (depth - 3) * 0.05);
  const count = elite ? (depth >= 15 ? 2 : 1) : rng.chance(chance) ? 1 : 0;
  const pool: Affix[] = [...AFFIXES];
  const out: Affix[] = [];
  for (let i = 0; i < count && pool.length > 0; i++)
    out.push(pool.splice(rng.int(0, pool.length - 1), 1)[0]!);
  return out;
}
