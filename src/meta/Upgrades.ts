import type { StatModifier } from '../core/StatSystem';
import type { CharacterDef, UpgradeDef } from '../data/schemas';
import type { SaveData } from './SaveSystem';

export function ownedUpgrades(save: SaveData, characterId: string): string[] {
  return save.upgrades[characterId] ?? [];
}

export type BuyResult = 'ok' | 'owned' | 'noGems';

/** Koupí vylepšení postavy za gemy (každé jen jednou). Mění save. */
export function buyUpgrade(save: SaveData, characterId: string, up: UpgradeDef): BuyResult {
  const owned = ownedUpgrades(save, characterId);
  if (owned.includes(up.id)) return 'owned';
  if (save.gems < up.cost) return 'noGems';
  save.gems -= up.cost;
  save.upgrades[characterId] = [...owned, up.id];
  return 'ok';
}

/**
 * Postava pro běh s koupenými vylepšeními: upravený skill, modifikátory statistik
 * a informace, jestli je aktivní pasiv (u pasivů, které se odemykají vylepšením).
 */
export function applyUpgrades(
  ch: CharacterDef,
  ownedIds: readonly string[],
): { character: CharacterDef; modifiers: StatModifier[]; passiveActive: boolean } {
  const owned = ch.upgrades.filter((u) => ownedIds.includes(u.id));
  const modifiers = owned.flatMap((u) =>
    u.modifiers.map((m) => ({ ...m, source: `upgrade:${u.id}` })),
  );
  let skill = ch.skill;
  let skill2 = ch.skill2;
  for (const u of owned) {
    if (u.skillPatch) skill = { ...skill, ...u.skillPatch };
    if (u.skill2Patch) skill2 = { ...skill2, ...u.skill2Patch };
  }
  const passiveActive =
    !!ch.passive && (!ch.passive.requiresUpgrade || owned.some((u) => u.unlocksPassive));
  return { character: { ...ch, skill, skill2 }, modifiers, passiveActive };
}
