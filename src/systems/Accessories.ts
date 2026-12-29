import type { AccessoryDef } from '../data/schemas';
import { RARITY_ORDER } from './Loot';

/** Nasazené doplňky: 1 amulet a 2 prsteny (id, null = prázdný slot). */
export interface AccessoryLoadout {
  amulet: string | null;
  rings: [string | null, string | null];
}

export const emptyLoadout = (): AccessoryLoadout => ({ amulet: null, rings: [null, null] });

export function equippedIds(l: AccessoryLoadout): string[] {
  return [l.amulet, ...l.rings].filter((x): x is string => x !== null);
}

/**
 * Nasadí doplněk. Amulet nahradí ten starý; prsten jde do volného slotu, jinak
 * nahradí ten slabší (nižší rarita, při shodě první). Vrací nový stav a id
 * odloženého doplňku (ten se položí na zem, aby si to hráč mohl rozmyslet).
 */
export function equipAccessory(
  l: AccessoryLoadout,
  def: AccessoryDef,
  lookup: (id: string) => AccessoryDef,
): { loadout: AccessoryLoadout; dropped: string | null } {
  if (def.slot === 'amulet') {
    return { loadout: { ...l, amulet: def.id }, dropped: l.amulet };
  }
  const rings: [string | null, string | null] = [...l.rings];
  const free = rings.indexOf(null);
  if (free >= 0) {
    rings[free] = def.id;
    return { loadout: { ...l, rings }, dropped: null };
  }
  const rank = (id: string) => RARITY_ORDER.indexOf(lookup(id).rarity);
  const weaker = rank(rings[1]!) < rank(rings[0]!) ? 1 : 0;
  const dropped = rings[weaker]!;
  rings[weaker] = def.id;
  return { loadout: { ...l, rings }, dropped };
}

/** Odebere doplněk (např. Fénixův amulet po oživení shoří). */
export function removeAccessory(l: AccessoryLoadout, id: string): AccessoryLoadout {
  return {
    amulet: l.amulet === id ? null : l.amulet,
    rings: l.rings.map((r) => (r === id ? null : r)) as [string | null, string | null],
  };
}

export function hasEffect(
  l: AccessoryLoadout,
  effect: NonNullable<AccessoryDef['effect']>,
  lookup: (id: string) => AccessoryDef,
): AccessoryDef | null {
  for (const id of equippedIds(l)) {
    const d = lookup(id);
    if (d.effect === effect) return d;
  }
  return null;
}
