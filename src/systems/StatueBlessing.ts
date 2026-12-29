import type { StatueDef } from '../data/schemas';

/**
 * Požehnání sochy (čistá logika). Aktivní je vždy jen jedno. Spustí se při každém
 * použití skillu, ale má vlastní cooldown.
 */
export class StatueBlessing {
  private cooldownLeft = 0;

  constructor(readonly def: StatueDef) {}

  /** Volá se na událost skill:used. Vrací true, když se má efekt spustit. */
  onSkillUsed(): boolean {
    if (this.cooldownLeft > 0) return false;
    this.cooldownLeft = this.def.cooldown;
    return true;
  }

  update(dt: number): void {
    this.cooldownLeft = Math.max(0, this.cooldownLeft - dt);
  }

  /** 0 = právě spuštěna, 1 = připravena. */
  get readiness(): number {
    return this.def.cooldown <= 0 ? 1 : 1 - this.cooldownLeft / this.def.cooldown;
  }
}

/** Cena sochy roste s hloubkou běhu (1-1 je nejlevnější). */
export function statuePrice(
  basePrice: number,
  pricePerLevel: number,
  world: number,
  level: number,
  levelsPerWorld: number,
): number {
  const depth = (world - 1) * levelsPerWorld + (level - 1);
  return basePrice + pricePerLevel * depth;
}
