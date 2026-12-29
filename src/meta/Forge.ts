import type { RecipeDef } from '../data/schemas';
import type { SaveData } from './SaveSystem';

export type CraftResult = 'ok' | 'slotFull' | 'noGems' | 'noMaterials';

export function canCraft(save: SaveData, r: RecipeDef): CraftResult {
  if (save.forge.slot !== null) return 'slotFull';
  const m = save.materials;
  if (m.iron < r.materials.iron || m.wood < r.materials.wood || m.shard < r.materials.shard)
    return 'noMaterials';
  if (save.gems < r.gems) return 'noGems';
  return 'ok';
}

/** Kovárna: materiály + gemy → zbraň do slotu, odkud ji vezmeš do dalšího běhu. */
export function craft(save: SaveData, r: RecipeDef): CraftResult {
  const check = canCraft(save, r);
  if (check !== 'ok') return check;
  save.gems -= r.gems;
  save.materials.iron -= r.materials.iron;
  save.materials.wood -= r.materials.wood;
  save.materials.shard -= r.materials.shard;
  save.forge.slot = r.weaponId;
  return 'ok';
}

/** Na začátku běhu: vezme zbraň ze slotu (slot se vyprázdní). */
export function takeForgedWeapon(save: SaveData): string | null {
  const w = save.forge.slot;
  save.forge.slot = null;
  return w;
}
