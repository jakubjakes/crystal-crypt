import { pickWeighted, type Rng } from '../core/rng';
import type { StatSystem } from '../core/StatSystem';
import type { BuffDef } from '../data/schemas';

/**
 * Buffy (sekce 6) – čistá logika bez Phaseru.
 *  - modifikátory jdou do StatSystemu (zdroj = id buffu, takže jdou i odebrat),
 *  - triggery reagují na události („enemy:killed“ …) a volají akce, které dodá scéna.
 */

export type BuffEvent = BuffDef['triggers'][number]['event'];

/** Akce, které triggery umí spustit. Implementuje je scéna běhu. */
export interface BuffActions {
  spawnPickup(type: string, amount: number, at: { x: number; y: number } | null): void;
  heal(amount: number): void;
  restoreEnergy(fraction: number): void;
  restoreShield(fraction: number): void;
}

export class BuffSystem {
  private readonly owned: BuffDef[] = [];
  /** Zbývající cooldown každého triggeru (klíč „idBuffu#index“). */
  private cooldowns = new Map<string, number>();

  constructor(
    private readonly stats: StatSystem,
    private readonly rng: Rng,
  ) {}

  get buffs(): readonly BuffDef[] {
    return this.owned;
  }

  has(id: string): boolean {
    return this.owned.some((b) => b.id === id);
  }

  /** Kolikrát už hráč buff má (stackovatelné se sčítají). */
  count(id: string): number {
    return this.owned.filter((b) => b.id === id).length;
  }

  add(buff: BuffDef): void {
    if (this.has(buff.id) && !buff.stackable) return; // nestackovatelný se neopakuje
    this.owned.push(buff);
    // Každá kopie má vlastní zdroj, aby se modifikátory sčítaly a šly odebrat jednotlivě.
    const source = `${buff.id}#${this.count(buff.id)}`;
    for (const m of buff.modifiers) this.stats.addModifier({ ...m, source });
  }

  update(dt: number): void {
    for (const [k, v] of this.cooldowns) this.cooldowns.set(k, Math.max(0, v - dt));
  }

  /** Událost ze hry → projdi triggery všech buffů. */
  handle(event: BuffEvent, actions: BuffActions, at: { x: number; y: number } | null = null): void {
    for (const buff of this.owned) {
      buff.triggers.forEach((t, i) => {
        if (t.event !== event) return;
        const key = `${buff.id}#${i}`;
        if ((this.cooldowns.get(key) ?? 0) > 0) return;
        if (!this.rng.chance(t.chance)) return;
        if (t.cooldown > 0) this.cooldowns.set(key, t.cooldown);
        const num = (k: string, d: number) =>
          typeof t.params[k] === 'number' ? (t.params[k] as number) : d;
        switch (t.action) {
          case 'spawnPickup':
            actions.spawnPickup(String(t.params.type ?? 'energy'), num('amount', 1), at);
            break;
          case 'heal':
            actions.heal(num('amount', 1));
            break;
          case 'restoreEnergy':
            actions.restoreEnergy(num('fraction', 0.3));
            break;
          case 'restoreShield':
            actions.restoreShield(num('fraction', 0.5));
            break;
        }
      });
    }
  }
}

/**
 * Nabídka buffů k výběru: `count` různých, bez již získaných a bez těch,
 * které postava nemá dostat. Rarity jsou vážené (běžné častěji).
 */
export function rollBuffChoices(
  rng: Rng,
  all: readonly BuffDef[],
  ownedIds: readonly string[],
  characterId: string,
  count: number,
  rarityWeights: Record<BuffDef['rarity'], number>,
): BuffDef[] {
  const pool = all
    .filter(
      (b) =>
        (b.stackable || !ownedIds.includes(b.id)) &&
        !b.excludeForCharacters.includes(characterId) &&
        (b.forCharacters.length === 0 || b.forCharacters.includes(characterId)),
    )
    .map((b) => ({ b, weight: rarityWeights[b.rarity] }));
  const out: BuffDef[] = [];
  // Aspoň jeden buff „na míru“ postavě, pokud nějaký zbývá – ať je každá postava jiná.
  const mine = pool.filter((p) => p.b.forCharacters.includes(characterId));
  if (mine.length > 0 && count > 0) {
    const pick = pickWeighted(rng, mine)!;
    out.push(pick.b);
    pool.splice(pool.indexOf(pick), 1);
  }
  while (out.length < count && pool.length > 0) {
    const pick = pickWeighted(rng, pool);
    if (!pick) break;
    out.push(pick.b);
    pool.splice(pool.indexOf(pick), 1);
  }
  return out;
}
