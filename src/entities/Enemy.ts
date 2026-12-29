import type { Affix } from '../core/Endless';
import { Statuses } from '../systems/StatusEffects';
import Phaser from 'phaser';
import { createBrain } from '../ai/createBrain';
import type { AIState, BrainOutput, EnemyBrain } from '../ai/EnemyBrain';
import { findPath, type Bounds } from '../ai/Pathfinding';
import { Health } from '../components/Health';
import { distance, normalize, type Vec2 } from '../core/math';
import type { Rng } from '../core/rng';
import type { Balance, EnemyDef } from '../data/schemas';
import type { TileGrid } from '../gen/TileGrid';

let nextEnemyId = 1;

/** Co nepřítel potřebuje ze scény (v pixelech). */
export interface EnemyTickContext {
  target: Vec2;
  targetVel: Vec2;
  grid: TileGrid;
  /** Vidí na hráče? (počítá scéna raycastem po mřížce) */
  los: boolean;
  /** Odpudivá síla od ostatních nepřátel. */
  separation: Vec2;
}

/**
 * Nepřítel = sprite + zdraví + mozek (EnemyBrain). Mozek rozhoduje, entita jen
 * provádí: hýbe tělem po cestě A*, kreslí telegrafy a vrací výstup mozku scéně
 * (salvy, výbuch, vyvolání), která je zhmotní.
 */
export class Enemy extends Phaser.Physics.Arcade.Sprite {
  /** Stavy z elementů (hoření, jed, mráz). */
  readonly statuses = new Statuses();
  /** Vlastnosti z hloubky (štít, dělení, teleport, ohnivá stopa). */
  affixes: Affix[] = [];
  /** Štít vlastnosti „štítový“ – pohltí poškození, než začne ubývat zdraví. */
  affixShield = 0;
  /** Časovač teleportu / ohnivé stopy (s). */
  affixTimer = 0;
  readonly uid = nextEnemyId++;
  readonly health: Health;
  readonly brain: EnemyBrain;
  /** Id totemu, který nepřítele vyvolal (kvůli limitu vyvolaných). */
  summonerId: number | null = null;
  /** Místnost, ve které nepřítel žije – omezuje hledání cesty. */
  roomBounds: Bounds | null = null;

  protected readonly T: number;
  private path: Vec2[] = [];
  private repathTimer: number;
  protected flashTimer = 0;
  private knockTimer = 0;
  private blinkClock = 0;
  private telegraphG: Phaser.GameObjects.Graphics | null = null;
  private aura: Phaser.GameObjects.Ellipse | null = null;
  private dying = false;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    readonly def: EnemyDef,
    private readonly balance: Balance,
    rng: Rng,
    readonly elite = false,
    /** Síla podle hloubky sestupu (nekonečný režim). */
    private readonly scaling: { hpMul: number; damageBonus: number } = { hpMul: 1, damageBonus: 0 },
  ) {
    const key = `enemy_${def.id}`;
    // Pixel-art nepřátelé mají animační pás (snímek 0); bossové jednu kresbu.
    super(scene, x, y, key, scene.textures.get(key).has('0') ? 0 : undefined);
    scene.add.existing(this);
    this.T = balance.tileSize;
    const idle = `enemy_${def.id}_idle`;
    if (scene.anims.exists(idle))
      this.play({ key: idle, startFrame: Math.floor(Math.random() * 2) }); // ať nepulzují všichni naráz (jen vizuál)
    this.health = new Health(
      Math.round(def.hp * (elite ? def.elite.hpMultiplier : 1) * scaling.hpMul),
    );
    this.brain = createBrain(def, rng);
    // Rozložený tick A*: každý nepřítel začne s jiným zpožděním, ať nepočítají všichni naráz.
    this.repathTimer = rng.range(0, balance.enemyAI.repathInterval);

    if (elite) {
      // Elitní varianta: fialová pulzující aura a o kus větší.
      this.setScale(1.2);
      this.aura = scene.add.ellipse(x, y + this.height * 0.5, this.width * 1.6, 7, 0xb36bff, 0.55);
      scene.tweens.add({ targets: this.aura, alpha: 0.2, duration: 500, yoyo: true, repeat: -1 });
    }
  }

  /** Nastaví hitbox – volat až po přidání do physics group (ta body přenastavuje). */
  initBody(): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setSize(this.width * 0.8, this.height * 0.7);
    body.setOffset(this.width * 0.1, this.height * 0.3);
    if (this.def.speed === 0) {
      body.setImmovable(true); // věž/totem nejde odstrčit
      body.pushable = false;
    }
  }

  /** Nezranitelný (boss při přechodu fází). Střely se o něj jen rozbijí. */
  get isInvulnerable(): boolean {
    return false;
  }

  get alive(): boolean {
    return this.brain.state !== 'dead';
  }

  get aiState(): AIState {
    return this.brain.state;
  }

  get damageBonus(): number {
    return (this.elite ? this.def.elite.damageBonus : 0) + this.scaling.damageBonus;
  }

  get contactDamage(): number {
    return this.def.contactDamage > 0 ? this.def.contactDamage + this.damageBonus : 0;
  }

  /** Zraňuje dotykem jen probuzený nepřítel (ne během spawnu/Alert). */
  get dealsContactDamage(): boolean {
    return this.alive && !this.brain.fsm.is('idle', 'alert') && this.contactDamage > 0;
  }

  /** Omráčení (blesk Mága): mozek přeruší vše a chvíli stojí. */
  stun(seconds: number): void {
    if (this.alive) this.brain.stun(seconds);
  }

  activate(): void {
    this.brain.activate(this.balance.enemyAI.alertDelay);
  }

  tick(dt: number, ctx: EnemyTickContext): BrainOutput | null {
    if (!this.alive) return null;
    const T = this.T;

    this.flashTimer -= dt;
    if (this.flashTimer <= 0) this.clearTint();
    this.setDepth(this.y);
    this.aura?.setPosition(this.x, this.y + this.displayHeight * 0.45).setDepth(this.y - 1);

    // Duch cestu nehledá – letí přímo skrz zdi.
    const pathDir = this.def.speed > 0 && !this.def.phasing ? this.followPath(dt, ctx) : null;
    if (this.def.frontShield) this.turnShield(dt, ctx.target);
    const out = this.brain.update({
      dt,
      self: { x: this.x / T, y: this.y / T },
      target: { x: ctx.target.x / T, y: ctx.target.y / T },
      targetVel: { x: ctx.targetVel.x / T, y: ctx.targetVel.y / T },
      los: ctx.los || !!this.def.phasing,
      pathDir,
    });

    this.applyMovement(dt, out, ctx.separation);
    this.drawTelegraph(dt, out);
    if (out.move.x !== 0) this.setFlipX(out.move.x < 0);
    return out;
  }

  /** Cesta A* se přepočítá jen jednou za `repathInterval` s; mezitím jde po uzlech. */
  private followPath(dt: number, ctx: EnemyTickContext): Vec2 | null {
    const T = this.T;
    this.repathTimer -= dt;
    if (this.repathTimer <= 0 && this.roomBounds) {
      this.repathTimer = this.balance.enemyAI.repathInterval;
      const from = { x: Math.floor(this.x / T), y: Math.floor(this.y / T) };
      const to = { x: Math.floor(ctx.target.x / T), y: Math.floor(ctx.target.y / T) };
      this.path = findPath(ctx.grid, from, to, this.roomBounds);
    }
    const me = { x: this.x / T, y: this.y / T };
    while (this.path.length > 0 && distance(me, center(this.path[0]!)) < 0.35) this.path.shift();
    const next = this.path[0];
    // S výhledem a blízko jde přímo – cesta po tilech by působila kostrbatě.
    if (!next || (ctx.los && distance(this, ctx.target) < 2 * T)) return null;
    return normalize({ x: center(next).x - me.x, y: center(next).y - me.y });
  }

  private applyMovement(dt: number, out: BrainOutput, sep: Vec2): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    if (this.def.speed === 0) {
      body.setVelocity(0, 0);
      return;
    }
    this.knockTimer -= dt;
    if (this.knockTimer > 0) {
      body.velocity.scale(0.85); // tření po odhození
      return;
    }
    const k = this.balance.enemyAI.separationStrength;
    const moving = out.move.x !== 0 || out.move.y !== 0;
    const dir = moving
      ? normalize({ x: out.move.x + sep.x * k, y: out.move.y + sep.y * k })
      : { x: sep.x * k * 0.5, y: sep.y * k * 0.5 };
    const speed = this.def.speed * this.T * out.speedScale * this.statuses.speedMul;
    body.setVelocity(dir.x * speed, dir.y * speed);
  }

  /** Telegraf: blikání + varovná čára (střelec) nebo kruh výbuchu (kamikadze). */
  private drawTelegraph(dt: number, out: BrainOutput): void {
    this.telegraphG?.clear();
    if (!out.telegraph) {
      this.blinkClock = 0;
      return;
    }
    this.blinkClock += dt;
    if (Math.floor(this.blinkClock / 0.07) % 2 === 0) this.setTintFill(0xffffff);
    else if (this.flashTimer <= 0) this.clearTint();

    this.telegraphG ??= this.scene.add.graphics().setDepth(this.y - 2);
    const g = this.telegraphG.setDepth(this.y - 2);
    const T = this.T;
    if (this.def.behavior === 'ranged_kiter') {
      const len = 6 * T;
      g.lineStyle(1, 0xff3b5c, 0.8).lineBetween(
        this.x,
        this.y,
        this.x + Math.cos(out.aimAngle) * len,
        this.y + Math.sin(out.aimAngle) * len,
      );
    } else if (this.def.behavior === 'kamikaze' && this.def.explode) {
      const r = this.def.explode.radiusTiles * T;
      const progress = Math.min(1, this.brain.fsm.time / this.def.explode.fuse);
      g.fillStyle(0xff3b3b, 0.12 + 0.2 * progress).fillCircle(this.x, this.y, r);
      g.lineStyle(1, 0xff3b3b, 0.9).strokeCircle(this.x, this.y, r);
    }
  }

  /** Kam míří štít (rad). Otáčí se pomalu, takže se dá oběhnout. */
  shieldAngle = Math.PI / 2;

  private turnShield(dt: number, target: Vec2): void {
    const want = Math.atan2(target.y - this.y, target.x - this.x);
    const diff = Phaser.Math.Angle.Wrap(want - this.shieldAngle);
    this.shieldAngle += Phaser.Math.Clamp(diff, -1.1 * dt, 1.1 * dt);
  }

  /** Zastaví štít zásah letící směrem `dir`? (Omráčený se nebrání.) */
  blocks(dir: Vec2): boolean {
    if (!this.def.frontShield || this.brain.state === 'stunned') return false;
    if (dir.x === 0 && dir.y === 0) return false; // hoření, jed, blesk
    const from = Math.atan2(-dir.y, -dir.x);
    return Math.abs(Phaser.Math.Angle.Wrap(from - this.shieldAngle)) < 1.05;
  }

  /** Zásah. Vrací true, pokud nepřítel zemřel. */
  takeHit(amount: number, knockDir: Vec2, knockback: number): boolean {
    if (!this.alive) return false;
    if (this.affixShield > 0 && amount > 0) {
      const absorbed = Math.min(this.affixShield, amount);
      this.affixShield -= absorbed;
      amount -= absorbed;
    }
    this.health.damage(amount);
    this.setTintFill(0xffffff); // hit-flash
    this.flashTimer = this.balance.enemyAI.hitFlash;
    if (knockback > 0 && this.def.speed > 0) {
      const v = knockback * this.T * 6;
      this.setVelocity(knockDir.x * v, knockDir.y * v);
      this.knockTimer = 0.1;
    }
    this.brain.wake(); // zásah probudí i spícího nepřítele
    if (this.health.isDead) {
      this.die();
      return true;
    }
    return false;
  }

  /** Smrt (i výbuch kamikadze): „duch“ vybledne a zmizí. */
  die(): void {
    if (this.dying) return; // kamikadze má stav 'dead' už z mozku, proto vlastní příznak
    this.dying = true;
    this.brain.kill();
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.stop();
    body.enable = false;
    this.telegraphG?.destroy();
    this.telegraphG = null;
    this.aura?.destroy();
    this.aura = null;
    this.clearTint();
    this.scene.tweens.add({
      targets: this,
      alpha: 0,
      scaleX: this.scaleX * 1.4,
      scaleY: this.scaleY * 0.6,
      duration: 250,
      onComplete: () => this.destroy(),
    });
  }

  override destroy(fromScene?: boolean): void {
    this.telegraphG?.destroy();
    this.aura?.destroy();
    super.destroy(fromScene);
  }
}

const center = (t: Vec2): Vec2 => ({ x: t.x + 0.5, y: t.y + 0.5 });
