import type { Health } from '../components/Health';
import type { Shield } from '../components/Shield';
import type { Rng } from '../core/rng';

/** Co potřebuje pipeline poškození vědět o hráči. */
export interface PlayerDefense {
  health: Health;
  shield: Shield;
  /** Zbývající čas nezranitelnosti po zásahu (s). */
  iFrames: number;
  /** Nezranitelnost ze skillu/kotoulu. */
  invulnerable: boolean;
  /** Pasiv „Pevný štít“: přebytek po rozbití štítu se zahodí. */
  steadyShield: boolean;
  /** Bublina (socha ochrany): pohltí celý příští zásah. */
  blockNextHit: boolean;
}

export interface HitResult {
  ignored: boolean;
  /** Zásah pohltila bublina. */
  blocked: boolean;
  shieldAbsorbed: number;
  hpLost: number;
  died: boolean;
}

/**
 * Zpracuje zásah hráče v pořadí ze specifikace (sekce 3):
 * 1) i-frames/nezranitelnost → ignoruj, 2) štít, 3) přebytek do HP (nebo zahodit),
 * 4) reset regenerace štítu, 5) spusť i-frames.
 */
export function applyHitToPlayer(
  target: PlayerDefense,
  damage: number,
  iFrameDuration: number,
): HitResult {
  if (target.iFrames > 0 || target.invulnerable || damage <= 0) {
    return { ignored: true, blocked: false, shieldAbsorbed: 0, hpLost: 0, died: false };
  }
  if (target.blockNextHit) {
    target.blockNextHit = false;
    target.iFrames = iFrameDuration;
    return { ignored: true, blocked: true, shieldAbsorbed: 0, hpLost: 0, died: false };
  }

  const hadShield = target.shield.current > 0;
  const shieldAbsorbed = target.shield.absorb(damage);
  let overflow = damage - shieldAbsorbed;

  // Štít byl a právě se rozbil → s pasivem přebytek nepropadne do HP.
  if (hadShield && overflow > 0 && target.steadyShield) overflow = 0;

  const hpLost = target.health.damage(overflow);
  target.shield.resetRegenTimer();
  target.iFrames = iFrameDuration;

  return { ignored: false, blocked: false, shieldAbsorbed, hpLost, died: target.health.isDead };
}

/** Hod na kritický zásah. critChance je v procentech (zbraň + hráč). */
export function rollDamage(
  baseDamage: number,
  critChancePercent: number,
  rng: Rng,
): { damage: number; crit: boolean } {
  const crit = rng.float() < critChancePercent / 100;
  return { damage: crit ? baseDamage * 2 : baseDamage, crit };
}
