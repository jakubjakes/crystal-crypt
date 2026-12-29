import { hashSeed } from './rng';

/**
 * Denní výzva: stejný seed (mapa, loot, bossové) a stejná postava pro všechny
 * hráče daný den (UTC). Vylepšení z lobby ani kovárna se nepočítají – férové
 * podmínky pro samostatný žebříček.
 */
export function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10); // RRRR-MM-DD (UTC)
}

export function dailySeed(day: string): number {
  const n = Number(day.replace(/-/g, ''));
  return hashSeed(n, 0xda11) >>> 0;
}

export function dailyCharacter(day: string, characters: readonly string[]): string {
  if (characters.length === 0) throw new Error('Žádné postavy pro denní výzvu');
  return characters[hashSeed(Number(day.replace(/-/g, '')), 7) % characters.length]!;
}
