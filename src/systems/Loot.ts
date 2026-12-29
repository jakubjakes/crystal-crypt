import { pickWeighted, type Rng } from '../core/rng';
import type { AccessoryDef, EnemyDef, LootTables, Rarity, WeaponDef } from '../data/schemas';

/**
 * Čistá logika lootu (bez Phaseru): co padne, jaké rarity a za kolik.
 * Scéna pak výsledky jen „zhmotní“ jako sprity.
 */

export const RARITY_ORDER: readonly Rarity[] = [
  'white',
  'green',
  'blue',
  'purple',
  'orange',
  'red',
];

/** Váhy rarit pro daný svět (svět mimo tabulku použije poslední řádek). */
export function rarityWeightsFor(table: LootTables, world: number): Record<Rarity, number> {
  const rows = table.rarityWeightsByWorld;
  return rows[Math.min(world, rows.length) - 1]!;
}

export function rollRarity(rng: Rng, weights: Record<Rarity, number>): Rarity {
  const items = RARITY_ORDER.map((r) => ({ r, weight: weights[r] }));
  return pickWeighted(rng, items)?.r ?? 'white';
}

/** Cokoli s raritou a váhou: zbraně i doplňky. */
interface Lootable {
  id: string;
  rarity: Rarity;
  weight: number;
}

/**
 * Vybere věc dané rarity (váženě podle `weight`). Když taková není, zkusí nižší
 * raritu, pak vyšší. Startovní zbraně (weight 0) a mýtické (červené, jen od bossů) vynechá.
 */
export function pickItem<T extends Lootable>(
  rng: Rng,
  items: readonly T[],
  rarity: Rarity,
  opts: { allowRed?: boolean; excludeIds?: readonly string[] } = {},
): T | null {
  const eligible = items.filter(
    (w) =>
      w.weight > 0 &&
      (opts.allowRed || w.rarity !== 'red') &&
      !(opts.excludeIds ?? []).includes(w.id),
  );
  const idx = RARITY_ORDER.indexOf(rarity);
  const order = [
    ...RARITY_ORDER.slice(0, idx + 1).reverse(), // požadovaná a nižší
    ...RARITY_ORDER.slice(idx + 1), // pak vyšší
  ];
  for (const r of order) {
    const pick = pickWeighted(
      rng,
      eligible.filter((w) => w.rarity === r),
    );
    if (pick) return pick;
  }
  return null;
}

export const pickWeapon = (
  rng: Rng,
  weapons: readonly WeaponDef[],
  rarity: Rarity,
  opts: { allowRed?: boolean; excludeIds?: readonly string[] } = {},
): WeaponDef | null => pickItem(rng, weapons, rarity, opts);

/** Váhy bossovy truhly: mýtické až od dané hloubky (dřív se jejich váha převede na legendární). */
export function bossChestWeights(table: LootTables, depth: number): Record<Rarity, number> {
  const w = { ...table.bossChest.rarityWeights };
  if (depth < table.bossChest.mythicMinDepth) {
    w.orange += w.red;
    w.red = 0;
  }
  return w;
}

/** Doplněk (prsten/amulet) z běžné tabulky rarit světa. */
export function rollAccessory(
  rng: Rng,
  accessories: readonly AccessoryDef[],
  weights: Record<Rarity, number>,
  excludeIds: readonly string[] = [],
): AccessoryDef | null {
  return pickItem(rng, accessories, rollRarity(rng, weights), {
    excludeIds,
    allowRed: weights.red > 0,
  });
}

export function rollWeapon(
  rng: Rng,
  weapons: readonly WeaponDef[],
  table: LootTables,
  world: number,
  excludeIds: readonly string[] = [],
): WeaponDef | null {
  return pickWeapon(rng, weapons, rollRarity(rng, rarityWeightsFor(table, world)), { excludeIds });
}

/** Výběr zbraně s vlastní tabulkou rarit (bossova truhla; smí i červenou). */
export function rollWeaponWithWeights(
  rng: Rng,
  weapons: readonly WeaponDef[],
  weights: Record<Rarity, number>,
  excludeIds: readonly string[] = [],
): WeaponDef | null {
  return pickWeapon(rng, weapons, rollRarity(rng, weights), { excludeIds, allowRed: true });
}

export type ChestContent =
  | { kind: 'energy'; orbs: number }
  | { kind: 'coins'; amount: number }
  | { kind: 'potion'; potionId: string }
  | { kind: 'weapon' }
  | { kind: 'accessory' };

/** Obsah odměnové truhly po vyčištění místnosti (sekce 10). */
export function rollChest(rng: Rng, table: LootTables): ChestContent {
  const c = table.clearChest;
  const kinds = (['energy', 'coins', 'potion', 'weapon', 'accessory'] as const).map((kind) => ({
    kind,
    weight: c.weights[kind],
  }));
  const kind = pickWeighted(rng, kinds)?.kind ?? 'coins';
  switch (kind) {
    case 'energy':
      return { kind, orbs: rng.int(c.energyOrbs[0], c.energyOrbs[1]) };
    case 'coins':
      return { kind, amount: rng.int(c.coins[0], c.coins[1]) };
    case 'potion':
      return { kind, potionId: table.potions[rng.int(0, table.potions.length - 1)]!.id };
    case 'weapon':
    case 'accessory':
      return { kind };
  }
}

export interface Drop {
  kind: 'coin' | 'energy' | 'hp';
  value: number;
}

/** Co upustí zabitý nepřítel. Každá mince je zvlášť (kvůli efektu sbírání). */
export function rollEnemyDrops(
  rng: Rng,
  enemy: EnemyDef,
  table: LootTables,
  energyOrbChance = enemy.drops.energyOrbChance,
): Drop[] {
  const drops: Drop[] = [];
  if (rng.chance(table.enemyDrops.coinChance)) {
    const n = rng.int(enemy.drops.coins[0], enemy.drops.coins[1]);
    for (let i = 0; i < n; i++) drops.push({ kind: 'coin', value: 1 });
  }
  if (rng.chance(energyOrbChance))
    drops.push({ kind: 'energy', value: table.pickups.energyOrbAmount });
  if (rng.chance(table.enemyDrops.hpOrbChance))
    drops.push({ kind: 'hp', value: table.pickups.hpOrbAmount });
  return drops;
}

/** Cena v obchodě: základ × koeficient světa. */
export function shopPrice(base: number, world: number, table: LootTables): number {
  const m = table.shop.worldMultiplier;
  return Math.round(base * m[Math.min(world, m.length) - 1]!);
}

export function weaponPrice(weapon: WeaponDef, world: number, table: LootTables): number {
  return shopPrice(table.shop.rarityPrices[weapon.rarity], world, table);
}
