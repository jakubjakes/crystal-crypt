import { angleTo, distance, normalize, type Vec2 } from '../core/math';
import type { Rng } from '../core/rng';
import type { AttackDef, EnemyDef } from '../data/schemas';
import { aimedWithLead, buildVolley, type BulletSpec } from './BulletPatterns';
import { StateMachine } from './StateMachine';

/** Stavy nepřítele podle sekce 7. Stunned/Frozen přeruší jakýkoli stav. */
export type AIState =
  'idle' | 'alert' | 'chase' | 'telegraph' | 'attack' | 'cooldown' | 'stunned' | 'frozen' | 'dead';

/** Co mozek dostává každý tick. Vzdálenosti jsou v tilech (mozek nezná pixely). */
export interface BrainInput {
  dt: number;
  self: Vec2;
  target: Vec2;
  targetVel: Vec2;
  /** Vidí nepřítel na hráče (žádná zeď mezi nimi)? */
  los: boolean;
  /** Směr k dalšímu uzlu cesty A* (nebo null = jdi přímo). */
  pathDir: Vec2 | null;
}

/** Rozhodnutí mozku pro tento tick – entita a scéna ho jen provedou. */
export interface BrainOutput {
  /** Směr pohybu (jednotkový nebo nulový). */
  move: Vec2;
  /** Násobek rychlosti (např. pomalejší chůze při telegrafu). */
  speedScale: number;
  /** Salva střel, která se má právě vystřelit. */
  volley: { specs: BulletSpec[]; attack: AttackDef } | null;
  explode: boolean;
  summon: boolean;
  /** Probíhá varování před útokem (blikání, varovná čára). */
  telegraph: boolean;
  /** Kam míří (pro varovnou čáru a otočení spritu). */
  aimAngle: number;
}

/**
 * Základ všech mozků. Řeší společné věci (Alert prodleva, omráčení, cyklus útoku)
 * a konkrétní chování dodá podtřída v `think()`.
 */
export abstract class EnemyBrain {
  readonly fsm = new StateMachine<AIState>('idle');
  protected attackIndex = 0;
  protected lockedAim = 0;

  constructor(
    readonly def: EnemyDef,
    protected readonly rng: Rng,
  ) {}

  get state(): AIState {
    return this.fsm.state;
  }

  /** Hráč vstoupil do místnosti → po náhodné prodlevě (ať nestřílí všichni naráz) se rozběhne. */
  activate(alertDelay: readonly [number, number]): void {
    if (this.fsm.is('idle')) this.fsm.enter('alert', this.rng.range(alertDelay[0], alertDelay[1]));
  }

  /** Zásah probudí spícího nepřítele hned. */
  wake(): void {
    if (this.fsm.is('idle', 'alert')) this.onReady();
  }

  /** Omráčení / zmražení přeruší cokoli, i rozběhnutý útok. */
  stun(duration: number, kind: 'stunned' | 'frozen' = 'stunned'): void {
    if (this.fsm.is('dead')) return;
    this.fsm.enter(kind, duration);
  }

  kill(): void {
    this.fsm.enter('dead');
  }

  update(input: BrainInput): BrainOutput {
    this.fsm.tick(input.dt);
    const out: BrainOutput = {
      move: { x: 0, y: 0 },
      speedScale: 1,
      volley: null,
      explode: false,
      summon: false,
      telegraph: false,
      aimAngle: angleTo(input.self, input.target),
    };
    switch (this.fsm.state) {
      case 'idle':
      case 'dead':
        return out;
      case 'alert':
      case 'stunned':
      case 'frozen':
        if (this.fsm.expired) this.onReady();
        return out;
      default:
        return this.think(input, out);
    }
  }

  /** Kam přejít po Alert/omráčení. Většina mozků rovnou honí hráče. */
  protected onReady(): void {
    this.fsm.enter('chase');
  }

  protected abstract think(input: BrainInput, out: BrainOutput): BrainOutput;

  // ---------------------------------------------------------------- pomocníci

  protected dist(input: BrainInput): number {
    return distance(input.self, input.target);
  }

  /** Směr k hráči – po cestě A*, nebo přímo. */
  protected towards(input: BrainInput): Vec2 {
    return (
      input.pathDir ??
      normalize({ x: input.target.x - input.self.x, y: input.target.y - input.self.y })
    );
  }

  protected get currentAttack(): AttackDef | null {
    const list = this.def.attacks;
    return list.length > 0 ? list[this.attackIndex % list.length]! : null;
  }

  /**
   * Cyklus útoku: Chase → Telegraph → Attack → Cooldown → Chase.
   * Míření se zamkne na začátku telegrafu, takže varovná čára ukazuje přesně, kam to letí.
   */
  protected runAttackCycle(input: BrainInput, out: BrainOutput, canStart: boolean): void {
    const attack = this.currentAttack;
    if (!attack) return;
    const fsm = this.fsm;

    if (fsm.is('chase') && canStart) {
      this.lockedAim = attack.lead
        ? aimedWithLead(input.self, input.target, input.targetVel, attack.bulletSpeed)
        : angleTo(input.self, input.target);
      fsm.enter('telegraph', attack.telegraph);
    }
    if (fsm.is('telegraph')) {
      out.telegraph = true;
      out.aimAngle = this.lockedAim;
      if (fsm.expired) fsm.enter('attack');
    }
    if (fsm.is('attack')) {
      out.volley = { specs: buildVolley(attack, this.lockedAim), attack };
      out.aimAngle = this.lockedAim;
      this.attackIndex++; // věž s více útoky je střídá
      fsm.enter('cooldown', attack.cooldown);
    } else if (fsm.is('cooldown') && fsm.expired) {
      fsm.enter('chase');
    }
  }
}
