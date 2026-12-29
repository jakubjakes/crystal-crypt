import { degToRad } from '../core/math';
import type { Rng } from '../core/rng';
import type { WeaponDef } from '../data/schemas';
import { rollDamage } from './Damage';

/** Popis jedné střely, kterou má scéna vytvořit. */
export interface ShotSpec {
  angle: number; // radiány
  damage: number;
  crit: boolean;
}

/** Úpravy střelby od hráče (krit postavy, buffy). Vše volitelné. */
export interface ShotModifiers {
  critBonus?: number;
  /** Násobek rozptylu (0,7 = o 30 % přesnější). */
  accuracy?: number;
  /** Střely navíc – jen pro brokovnice. */
  extraPellets?: number;
  damageBonus?: number;
}

/**
 * Spočítá střely jednoho výstřelu: počet (brokovnice víc), rozptyl podle
 * `inaccuracy` (celková šířka kužele ve stupních) a krit pro každou střelu zvlášť.
 * Stejnou funkci používá i kopie zbraně ze skillu Dvojí zbraň, takže buffy
 * (např. „+2 střely brokovnic“) na ni působí automaticky – synergie zadarmo.
 */
export function computeShots(
  weapon: WeaponDef,
  aimAngle: number,
  mods: ShotModifiers | number,
  rng: Rng,
): ShotSpec[] {
  const m: ShotModifiers = typeof mods === 'number' ? { critBonus: mods } : mods;
  const shots: ShotSpec[] = [];
  const halfSpread = (degToRad(weapon.inaccuracy) * (m.accuracy ?? 1)) / 2;
  const extra = weapon.category === 'shotgun' ? (m.extraPellets ?? 0) : 0;
  for (let i = 0; i < (weapon.projectile?.count ?? 1) + extra; i++) {
    const angle = aimAngle + rng.range(-halfSpread, halfSpread);
    const { damage, crit } = rollDamage(
      weapon.damage + (m.damageBonus ?? 0),
      weapon.critChance + (m.critBonus ?? 0),
      rng,
    );
    shots.push({ angle, damage, crit });
  }
  return shots;
}
