import type { SkillDef } from '../data/schemas';

/**
 * Co skill smí ve hře udělat. Implementuje to scéna běhu – skill sám nezná Phaser,
 * takže se dá testovat s falešným kontextem.
 */
export interface SkillContext {
  /** Směr pohybu hráče (může být nulový) a směr míření. */
  moveDir(): { x: number; y: number };
  aimDir(): { x: number; y: number };
  setInvulnerable(on: boolean): void;
  dash(dir: { x: number; y: number }, distanceTiles: number, time: number): void;
  /** Vichřice (Šermíř): null = konec. */
  setWhirlwind(opts: { radiusTiles: number; damage: number; interval: number } | null): void;
  /** Řetězový blesk od nejbližšího nepřítele (Mág). */
  chainLightning(opts: {
    targets: number;
    damage: number;
    rangeTiles: number;
    stunSeconds: number;
  }): void;
  /** Svatý štít (Paladin): zlatá bariéra, null = konec. */
  setHolyShield(on: boolean): void;
  /** Boží trest: úder kladivem do země, vlna kolem hráče. */
  groundSlam(opts: { damage: number; radiusTiles: number; stunSeconds: number }): void;
  /** Úder kolem sebe (konec Výpadu). */
  strikeAround(opts: { damage: number; radiusTiles: number }): void;
  /** Nekromant: oživí padlé nepřátele jako stínové vojáky. */
  raiseDead(count: number): void;
  /** Nekromant: vojáci vybuchnou. */
  releaseSouls(opts: { damage: number; radiusTiles: number }): void;
  /** Kultivace (Mág): meditace – stojí, doplňuje manu; null = konec. */
  setCultivating(manaPerSecond: number | null): void;
  /** Viking: odhodí a omráčí nepřátele kolem, doplní štít. */
  warCry(opts: { radiusTiles: number; stunSeconds: number }): void;
  /** Viking: sekera letí a vrátí se. */
  throwAxe(opts: { damage: number; rangeTiles: number }): void;
  /** Ohlásí použití skillu (událost skill:used – na ni reagují sochy). */
  emitUsed(skillId: string): void;
}

/**
 * Základ skillu. Řeší časování společné všem typům:
 *  - instant: efekt hned, pak cooldown,
 *  - duration: efekt trvá `duration` s a cooldown začne až po skončení,
 *  - charges: víc nábojů, každý se dobíjí zvlášť (po jednom za cooldown).
 * Cooldown se bere z funkce, aby ho mohly měnit vylepšení a buffy (StatSystem).
 */
export abstract class Skill {
  private activeLeft = 0;
  private chargesLeft: number;
  /** Jak dlouho se dobíjí další náboj. */
  private rechargeTime = 0;

  constructor(
    readonly def: SkillDef,
    private readonly cooldownOf: () => number,
    /** Násobek trvání (buffy jako „Aegis of Dawn“). */
    private readonly durationMul: () => number = () => 1,
  ) {
    this.chargesLeft = this.maxCharges;
  }

  get maxCharges(): number {
    return this.def.kind === 'charges' ? (this.def.charges ?? 1) : 1;
  }

  get charges(): number {
    return this.chargesLeft;
  }

  get active(): boolean {
    return this.activeLeft > 0;
  }

  get activeRemaining(): number {
    return this.activeLeft;
  }

  get cooldown(): number {
    return Math.max(0.1, this.cooldownOf());
  }

  /** 0 = právě použit, 1 = další náboj připraven (pro kruhový ukazatel v HUD). */
  get readiness(): number {
    if (this.chargesLeft >= this.maxCharges) return 1;
    if (this.active) return 0;
    return Math.min(1, this.rechargeTime / this.cooldown);
  }

  canActivate(): boolean {
    return !this.active && this.chargesLeft > 0;
  }

  tryActivate(ctx: SkillContext): boolean {
    if (!this.canActivate()) return false;
    this.chargesLeft--;
    this.activeLeft =
      this.def.kind === 'duration' ? (this.def.duration ?? 0) * this.durationMul() : 0;
    this.activate(ctx);
    ctx.emitUsed(this.def.id);
    if (this.activeLeft <= 0) this.end(ctx); // instant skill hned končí
    return true;
  }

  update(dt: number, ctx: SkillContext): void {
    if (this.activeLeft > 0) {
      this.onUpdate(dt, ctx);
      this.activeLeft -= dt;
      if (this.activeLeft <= 0) {
        this.activeLeft = 0;
        this.end(ctx);
      }
      return; // během trvání se nic nedobíjí
    }
    if (this.chargesLeft < this.maxCharges) {
      this.rechargeTime += dt;
      if (this.rechargeTime >= this.cooldown) {
        this.chargesLeft++;
        this.rechargeTime = 0;
      }
    }
  }

  /** Prodlouží běžící skill (např. Dvojí zbraň při zabití). */
  extend(seconds: number): void {
    if (this.activeLeft > 0) this.activeLeft += seconds;
  }

  /** Zavolá scéna, když hráč zabije nepřítele. */
  onKill(): void {
    // výchozí: nic
  }

  protected abstract activate(ctx: SkillContext): void;
  protected onUpdate(_dt: number, _ctx: SkillContext): void {
    // výchozí: nic
  }
  protected end(_ctx: SkillContext): void {
    // výchozí: nic
  }
}
