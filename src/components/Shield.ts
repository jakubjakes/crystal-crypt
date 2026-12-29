/**
 * Štít absorbuje zásahy jako první. Když hráč `regenDelay` sekund nedostane zásah,
 * obnovuje se rychlostí `regenPerSecond` bodů za sekundu.
 */
export class Shield {
  current: number;
  private timeSinceHit = 0;
  /** Zlomky bodu, které se nasčítaly během regenerace. */
  private regenProgress = 0;

  constructor(
    public max: number,
    public regenDelay: number,
    private readonly regenPerSecond: number,
  ) {
    this.current = max;
  }

  /** Pohltí co nejvíc poškození, vrátí kolik pohltil. */
  absorb(amount: number): number {
    const absorbed = Math.min(this.current, Math.max(0, amount));
    this.current -= absorbed;
    return absorbed;
  }

  /** Každý zásah (i plně pohlcený) resetuje časovač regenerace. */
  resetRegenTimer(): void {
    this.timeSinceHit = 0;
    this.regenProgress = 0;
  }

  update(dt: number): void {
    this.timeSinceHit += dt;
    if (this.current >= this.max) {
      this.regenProgress = 0;
      return;
    }
    if (this.timeSinceHit < Math.max(0.5, this.regenDelay)) return; // stackované buffy nesmí jít pod 0,5 s

    this.regenProgress += dt * this.regenPerSecond;
    while (this.regenProgress >= 1 && this.current < this.max) {
      this.current++;
      this.regenProgress -= 1;
    }
  }
}
