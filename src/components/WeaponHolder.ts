import type { WeaponDef } from '../data/schemas';

/**
 * Sloty zbraní hráče (max. 2) a kadence střelby aktivní zbraně.
 * Samotné vytváření střel řeší systém Shooting + scéna.
 */
export class WeaponHolder {
  private slots: WeaponDef[];
  private activeIndex = 0;
  private cooldown = 0;

  constructor(
    weapons: WeaponDef[],
    activeIndex = 0,
    readonly maxSlots = 2,
  ) {
    if (weapons.length === 0) throw new Error('WeaponHolder potřebuje aspoň jednu zbraň');
    this.slots = weapons.slice(0, maxSlots);
    this.activeIndex = activeIndex >= 0 && activeIndex < this.slots.length ? activeIndex : 0;
  }

  /** Id zbraní ve slotech (pro přenos do další úrovně). */
  get ids(): string[] {
    return this.slots.map((w) => w.id);
  }

  /**
   * Sebere zbraň. Volný slot => přidá ji a vezme do ruky. Plné sloty => vymění
   * aktivní zbraň a tu starou vrátí (hráč ji položí na zem).
   */
  add(weapon: WeaponDef): WeaponDef | null {
    if (this.slots.length < this.maxSlots) {
      this.slots.push(weapon);
      this.activeIndex = this.slots.length - 1;
      return null;
    }
    const dropped = this.active;
    this.slots[this.activeIndex] = weapon;
    return dropped;
  }

  /** Zbraň v druhém slotu (pro HUD), nebo null. */
  get secondary(): WeaponDef | null {
    if (this.slots.length < 2) return null;
    return this.slots[(this.activeIndex + 1) % this.slots.length] ?? null;
  }

  get activeSlot(): number {
    return this.activeIndex;
  }

  get active(): WeaponDef {
    // Index je vždy platný – hlídá ho swap().
    return this.slots[this.activeIndex]!;
  }

  get count(): number {
    return this.slots.length;
  }

  swap(): void {
    this.activeIndex = (this.activeIndex + 1) % this.slots.length;
    this.cooldown = Math.min(this.cooldown, 0.15); // krátká prodleva po výměně
  }

  update(dt: number): void {
    this.cooldown = Math.max(0, this.cooldown - dt);
  }

  get ready(): boolean {
    return this.cooldown <= 0;
  }

  /** Zavolej po výstřelu – nastaví prodlevu podle fireRate (výstřely za sekundu). */
  markFired(fireRateMul = 1): void {
    this.cooldown = 1 / (this.active.fireRate * fireRateMul);
  }
}
