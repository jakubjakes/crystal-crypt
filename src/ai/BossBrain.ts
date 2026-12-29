import { pickWeighted, type Rng } from '../core/rng';
import type { BossAttackDef, BossDef } from '../data/schemas';

export type BossState = 'intro' | 'idle' | 'attacking' | 'transition' | 'dead';

/** Co se má právě stát (zpracuje entita bosse). */
export interface BossDecision {
  /** Začni tento útok (entita si ho naplánuje a řekne délku přes beginAttack). */
  startAttack: BossAttackDef | null;
  /** Právě začal přechod do fáze 2 – zruš rozběhnutý útok. */
  phaseTransition: boolean;
  /** Fáze 2 právě začala. */
  enraged: boolean;
}

/**
 * Mozek bosse (sekce 8):
 * Intro → (pauza → útok)… → při 50 % HP nezranitelný přechod → fáze 2 (rozzuřená:
 * kratší pauzy, víc střel, nový útok). Útoky se vybírají váženě a stejný nikdy
 * dvakrát po sobě.
 */
export class BossBrain {
  state: BossState = 'intro';
  phase: 1 | 2 = 1;
  private timer: number;
  private lastAttackId: string | null = null;

  constructor(
    readonly def: BossDef,
    private readonly rng: Rng,
  ) {
    this.timer = def.introTime;
  }

  /** Během přechodu fází je boss nezranitelný. */
  get invulnerable(): boolean {
    return this.state === 'transition' || this.state === 'intro';
  }

  private get phaseDef(): BossDef['phases'][number] {
    return this.phase === 1 ? this.def.phases[0] : this.def.phases[1];
  }

  get attacks(): BossAttackDef[] {
    return this.phaseDef.attacks;
  }

  /** Status efekty (omráčení, mráz…) trvají na bossech kratší dobu. */
  statusDuration(base: number): number {
    return base * this.def.statusDurationMultiplier;
  }

  /** Entita řekne, jak dlouho naplánovaný útok trvá. */
  beginAttack(duration: number): void {
    this.state = 'attacking';
    this.timer = duration;
  }

  kill(): void {
    this.state = 'dead';
  }

  update(dt: number, hpFraction: number): BossDecision {
    const out: BossDecision = { startAttack: null, phaseTransition: false, enraged: false };
    if (this.state === 'dead') return out;

    // Přechod do fáze 2 přeruší cokoli (kromě intra).
    if (
      this.phase === 1 &&
      this.state !== 'transition' &&
      this.state !== 'intro' &&
      hpFraction <= this.def.phaseThreshold
    ) {
      this.state = 'transition';
      this.timer = this.def.transitionTime;
      out.phaseTransition = true;
      return out;
    }

    this.timer -= dt;
    if (this.timer > 0) return out;

    switch (this.state) {
      case 'intro':
        this.enterIdle();
        break;
      case 'transition':
        this.phase = 2;
        this.lastAttackId = null;
        out.enraged = true;
        this.enterIdle(0.5);
        break;
      case 'attacking':
        this.enterIdle();
        break;
      case 'idle':
        out.startAttack = this.pickAttack();
        this.lastAttackId = out.startAttack.id;
        // Bezpečnostní délka; entita ji hned přepíše přes beginAttack().
        this.beginAttack(1);
        break;
    }
    return out;
  }

  private enterIdle(fixed?: number): void {
    const [a, b] = this.phaseDef.pause;
    this.state = 'idle';
    this.timer = fixed ?? this.rng.range(a, b);
  }

  /** Vážený výběr bez opakování posledního útoku. */
  pickAttack(): BossAttackDef {
    const options = this.attacks.filter((a) => a.id !== this.lastAttackId);
    return pickWeighted(this.rng, options.length > 0 ? options : this.attacks)!;
  }
}
