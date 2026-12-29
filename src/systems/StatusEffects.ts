/**
 * Elementy a stavy nepřátel (čistá logika, testovatelná bez Phaseru).
 *
 * Oheň  → hoření: poškození každých 0,5 s.
 * Jed   → stacky (max. 5, se synergií 8): každý stack 1 poškození za sekundu.
 * Mráz  → zpomalení; třetí zásah mrazem (se synergií druhý) nepřítele zmrazí.
 * Elektřina → výboj přeskočí na nejbližšího nepřítele (se synergií na dva).
 *
 * Komba (když se elementy potkají):
 *  oheň + jed     = Toxická exploze (plošné poškození podle stacků jedu)
 *  elektřina + led (zmražený) = Roztříštění (velké poškození)
 *  oheň + mráz    = Pára (zruší hoření i mráz, menší plošné poškození)
 */
export type ElementType = 'fire' | 'poison' | 'ice' | 'shock';
export const ELEMENTS: readonly ElementType[] = ['fire', 'poison', 'ice', 'shock'];

export type ComboKind = 'toxicBlast' | 'shatter' | 'steam';

export type StatusEvent =
  | { kind: 'combo'; combo: ComboKind; power: number }
  | { kind: 'arc'; jumps: number }
  | { kind: 'freeze'; seconds: number };

export const STATUS_RULES = {
  burnDuration: 3,
  burnInterval: 0.5,
  poisonDuration: 4,
  poisonInterval: 1,
  poisonMaxStacks: 5,
  poisonMaxStacksSynergy: 8,
  chillDuration: 2,
  chillSlow: 0.5,
  freezeHits: 3,
  freezeHitsSynergy: 2,
  freezeDuration: 1.2,
  freezeDurationSynergy: 1.8,
  shockJumps: 1,
  shockJumpsSynergy: 2,
} as const;

export interface ApplyOptions {
  /** Elementy s aktivní synergií (2+ věci stejného elementu). */
  synergies: ReadonlySet<ElementType>;
  /** Násobek délky stavů (bossové ×0,5). */
  durationMul: number;
  /** Bossové se zmrazit nedají (jen zpomalí). */
  canFreeze: boolean;
}

export class Statuses {
  burn = 0;
  private burnTimer = 0;
  poison = 0;
  private poisonLeft = 0;
  private poisonTimer = 0;
  chill = 0;
  private chillHits = 0;
  frozen = 0;

  /** Poškození za tik hoření (scéna ho škáluje s hloubkou). */
  constructor(public burnDamage = 1) {}

  /** Aplikuje element; vrátí události, které má scéna vyřešit (komba, výboj, zmražení). */
  apply(type: ElementType, o: ApplyOptions): StatusEvent[] {
    const R = STATUS_RULES;
    const ev: StatusEvent[] = [];
    switch (type) {
      case 'fire':
        if (this.chill > 0 || this.frozen > 0) {
          ev.push({ kind: 'combo', combo: 'steam', power: 1 });
          this.chill = 0;
          this.chillHits = 0;
          this.frozen = 0;
          return ev; // pára oheň „spotřebuje“
        }
        if (this.poison > 0) {
          ev.push({ kind: 'combo', combo: 'toxicBlast', power: this.poison });
          this.clearPoison();
        }
        this.burn = R.burnDuration * o.durationMul;
        break;
      case 'poison': {
        if (this.burn > 0) {
          ev.push({ kind: 'combo', combo: 'toxicBlast', power: this.poison + 1 });
          this.clearPoison();
          break;
        }
        const max = o.synergies.has('poison') ? R.poisonMaxStacksSynergy : R.poisonMaxStacks;
        this.poison = Math.min(max, this.poison + 1);
        this.poisonLeft = R.poisonDuration * o.durationMul;
        break;
      }
      case 'ice': {
        if (this.burn > 0) {
          ev.push({ kind: 'combo', combo: 'steam', power: 1 });
          this.burn = 0;
          break;
        }
        this.chill = R.chillDuration * o.durationMul;
        this.chillHits++;
        const need = o.synergies.has('ice') ? R.freezeHitsSynergy : R.freezeHits;
        if (o.canFreeze && this.chillHits >= need && this.frozen <= 0) {
          const secs = o.synergies.has('ice') ? R.freezeDurationSynergy : R.freezeDuration;
          this.frozen = secs;
          this.chillHits = 0;
          ev.push({ kind: 'freeze', seconds: secs });
        }
        break;
      }
      case 'shock':
        if (this.frozen > 0) {
          ev.push({ kind: 'combo', combo: 'shatter', power: 1 });
          this.frozen = 0;
          this.chill = 0;
          this.chillHits = 0;
          break;
        }
        ev.push({
          kind: 'arc',
          jumps: o.synergies.has('shock') ? R.shockJumpsSynergy : R.shockJumps,
        });
        break;
    }
    return ev;
  }

  private clearPoison(): void {
    this.poison = 0;
    this.poisonLeft = 0;
    this.poisonTimer = 0;
  }

  /** Posune čas; vrátí poškození z hoření a jedu, které má padnout teď. */
  tick(dt: number): { burn: number; poison: number } {
    const R = STATUS_RULES;
    let burn = 0;
    let poison = 0;
    if (this.burn > 0) {
      this.burn -= dt;
      this.burnTimer += dt;
      while (this.burnTimer >= R.burnInterval) {
        this.burnTimer -= R.burnInterval;
        burn += this.burnDamage;
      }
      if (this.burn <= 0) this.burnTimer = 0;
    }
    if (this.poison > 0) {
      this.poisonLeft -= dt;
      this.poisonTimer += dt;
      while (this.poisonTimer >= R.poisonInterval) {
        this.poisonTimer -= R.poisonInterval;
        poison += this.poison;
      }
      if (this.poisonLeft <= 0) this.clearPoison();
    }
    if (this.chill > 0) {
      this.chill -= dt;
      if (this.chill <= 0) this.chillHits = 0;
    }
    if (this.frozen > 0) this.frozen -= dt;
    return { burn, poison };
  }

  /** Násobek rychlosti pohybu (zmražený stojí, prochlazený zpomalí). */
  get speedMul(): number {
    if (this.frozen > 0) return 0;
    return this.chill > 0 ? STATUS_RULES.chillSlow : 1;
  }

  /** Aktivní stavy (pro ikonky nad nepřítelem). */
  get active(): ElementType[] {
    const a: ElementType[] = [];
    if (this.burn > 0) a.push('fire');
    if (this.poison > 0) a.push('poison');
    if (this.chill > 0 || this.frozen > 0) a.push('ice');
    return a;
  }
}

/** Kolik věcí (zbraně + doplňky) má který element → synergie od 2 kusů. */
export function synergiesFrom(
  elements: readonly (ElementType | null | undefined)[],
): Set<ElementType> {
  const count = new Map<ElementType, number>();
  for (const e of elements) if (e) count.set(e, (count.get(e) ?? 0) + 1);
  return new Set([...count].filter(([, n]) => n >= 2).map(([e]) => e));
}
