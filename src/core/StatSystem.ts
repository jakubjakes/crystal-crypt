/**
 * Statistiky = báze + modifikátory. Hodnoty se NIKDY nemění na místě:
 * buff přidá modifikátor, StatSystem z něj vždy znovu spočítá výsledek.
 * Vzorec: (báze + součet add) × součin mul.
 */
export const STAT_IDS = [
  'hp',
  'shield',
  'energy',
  'crit',
  'speed',
  'meleeDamage',
  'skillCooldown',
  /** Násobek rozptylu zbraní (1 = beze změny, 0,7 = přesnější). */
  'accuracy',
  /** Násobek kadence. */
  'fireRate',
  /** Střely navíc pro brokovnice. */
  'extraPellets',
  /** Odrazy od zdí navíc pro všechny hráčovy střely (i věžiček). */
  'bounceBonus',
  /** > 0 = kritické střely prorážejí jednoho nepřítele navíc. */
  'critPierce',
  /** Poškození navíc ke každé střele. */
  'damageBonus',
  /** Za kolik sekund bez zásahu se začne obnovovat štít. */
  'shieldRegenDelay',
  /** Násobek cen v obchodě. */
  'shopPrice',
  /** > 0 = efekt pasivu Pevný štít. */
  'steadyShield',
  /** Násobek poškození zbraní na blízko. */
  'meleeDamageMul',
  /** Násobek dosahu a oblouku sekání. */
  'meleeReach',
  /** > 0 = sekání střely odráží zpět (místo zničení). */
  'meleeReflect',
  /** Násobek plošného poškození (výbuchy, blesky). */
  'aoeDamageMul',
  /** Násobek poloměru výbuchů. */
  'aoeRadiusMul',
  /** O kolik je levnější výstřel z hole (pasiv Mága). */
  'staffDiscount',
  /** Nekromant: max. počet stínových vojáků. */
  'maxMinions',
  /** Násobek poškození stínových vojáků. */
  'minionDamageMul',
  /** Mana za každé zabití. */
  'manaOnKill',
  /** Viking: poškození navíc pod polovinou zdraví. */
  'berserk',
  /** Násobek poškození skillů (pro buffy konkrétních postav). */
  'skillDamageMul',
  /** Násobek trvání skillů. */
  'skillDurationMul',
] as const;

export type StatId = (typeof STAT_IDS)[number];

export interface StatModifier {
  stat: StatId;
  op: 'add' | 'mul';
  value: number;
  /** Odkud modifikátor přišel (id buffu, sochy…), aby šel zase odebrat. */
  source: string;
}

export class StatSystem {
  private modifiers: StatModifier[] = [];
  private cache = new Map<StatId, number>();

  constructor(private readonly base: Partial<Record<StatId, number>>) {
    this.recalculate();
  }

  addModifier(mod: StatModifier): void {
    this.modifiers.push(mod);
    this.recalculate();
  }

  removeBySource(source: string): void {
    this.modifiers = this.modifiers.filter((m) => m.source !== source);
    this.recalculate();
  }

  get(stat: StatId): number {
    return this.cache.get(stat) ?? 0;
  }

  recalculate(): void {
    this.cache.clear();
    const stats = new Set<StatId>([
      ...(Object.keys(this.base) as StatId[]),
      ...this.modifiers.map((m) => m.stat),
    ]);
    for (const stat of stats) {
      let add = 0;
      let mul = 1;
      for (const m of this.modifiers) {
        if (m.stat !== stat) continue;
        if (m.op === 'add') add += m.value;
        else mul *= m.value;
      }
      this.cache.set(stat, ((this.base[stat] ?? 0) + add) * mul);
    }
  }
}
