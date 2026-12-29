import type { AccessoryDef, WeaponDef } from '../data/schemas';

/** Textura ikony zbraně: `sprite` z dat, jinak podle id (kresba ve weaponArt.ts). */
export const weaponTexture = (w: WeaponDef): string => w.sprite ?? `gun_${w.id}`;

/** Textura doplňku (bílá kresba, barvu rarity dodá tint). */
export const accessoryTexture = (a: AccessoryDef): string => `acc_${a.slot}`;

/** Zvětšení ikony, aby se vešla do rámečku (nejvýš 4×). */
export const iconScale = (icon: { width: number; height: number }, w: number, h: number): number =>
  Math.min(4, w / icon.width, h / icon.height);
