/**
 * Fixní krok logiky (akumulátor). Render běží, jak rychle umí monitor (60/144 Hz),
 * ale herní logika vždy po přesně `step` sekundách. Díky tomu se hra chová stejně
 * na každém počítači a je deterministická.
 */
export class FixedStep {
  private acc = 0;

  constructor(
    readonly step = 1 / 60,
    /** Strop na jeden snímek – po zamrznutí tabu nechceme dohánět 1 000 ticků. */
    private readonly maxFrame = 0.25,
  ) {}

  /** Přidá uplynulý čas a zavolá `tick` tolikrát, kolikrát se vejde celý krok. */
  advance(dtSeconds: number, tick: (dt: number) => void): number {
    this.acc += Math.min(dtSeconds, this.maxFrame);
    let ticks = 0;
    while (this.acc >= this.step) {
      tick(this.step);
      this.acc -= this.step;
      ticks++;
    }
    return ticks;
  }

  /** Kolik z dalšího kroku už uběhlo (0–1) – pro interpolaci renderu. */
  get alpha(): number {
    return this.acc / this.step;
  }
}
