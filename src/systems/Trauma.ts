/**
 * Trauma model screen shaku (sekce 12): události přidávají „trauma“ (0–1),
 * síla otřesu = trauma², trauma lineárně opadá (1,5 za sekundu).
 * Druhá mocnina dělá malé otřesy jemné a velké výrazné.
 */
export class Trauma {
  private value = 0;

  constructor(private readonly decayPerSecond = 1.5) {}

  add(amount: number): void {
    this.value = Math.min(1, this.value + amount);
  }

  update(dt: number): void {
    this.value = Math.max(0, this.value - this.decayPerSecond * dt);
  }

  get trauma(): number {
    return this.value;
  }

  /** Síla otřesu 0–1 (trauma²). */
  get shake(): number {
    return this.value * this.value;
  }
}
