import type { ElementType } from '../systems/StatusEffects';
import Phaser from 'phaser';

/**
 * Střela z poolu. Nikdy se neničí – po zásahu/vypršení se vrátí do poolu (release)
 * a příště se znovu použije. Tím se vyhneme práci garbage collectoru při bullet-hellu.
 */
export class Projectile extends Phaser.Physics.Arcade.Image {
  damage = 0;
  crit = false;
  pierceLeft = 0;
  /** Kolikrát se ještě odrazí od zdi. */
  bounceLeft = 0;
  /** Samonavádění: rychlost otáčení k nepříteli (rad/s), 0 = rovně. */
  homing = 0;
  /** Sekera vikinga: doletí na dosah a vrátí se k hráči. */
  boomerang: { range: number; travelled: number; returning: boolean } | null = null;
  /** Plošné efekty hole (výbuch / řetězový blesk) – vyhodnotí scéna při zásahu. */
  explosion: { radiusTiles: number; damage: number } | null = null;
  chain: { jumps: number; rangeTiles: number; damage: number } | null = null;
  /** Tomy: koule obíhá kolem hráče (úhel, poloměr v px, rychlost rad/s). */
  orbit: { angle: number; radius: number; speed: number } | null = null;
  /** Koule bije bleskem nejbližšího nepřítele v dosahu (px) každých `interval` s. */
  zap: { range: number; damage: number; interval: number; timer: number } | null = null;
  /** Černá díra: poškození v kruhu (px) + přitahování nepřátel. */
  aura: { radius: number; damage: number; interval: number; pull: number; timer: number } | null =
    null;
  /** Za jak dlouho smí obíhající koule znovu zasáhnout stejného nepřítele. */
  rehit = 0;
  knockback = 0;
  /** Element zbraně (šance na stav při zásahu). */
  element: { type: ElementType; chance: number } | null = null;
  private life = 0;
  /** Nepřátelé, které už tahle střela zasáhla (kvůli pierce). */
  readonly hitIds = new Set<number>();

  constructor(scene: Phaser.Scene, x: number, y: number, texture = 'bullet_player') {
    super(scene, x, y, texture);
  }

  fire(opts: {
    x: number;
    y: number;
    angle: number;
    speed: number; // px/s
    lifetime: number;
    damage: number;
    crit: boolean;
    pierce: number;
    bounce: number;
    knockback: number;
    texture: string;
    homing?: number;
    explosion?: { radiusTiles: number; damage: number } | undefined;
    chain?: { jumps: number; rangeTiles: number; damage: number } | undefined;
    boomerangRange?: number | undefined;
    orbit?: { angle: number; radius: number; speed: number } | undefined;
    zap?: { range: number; damage: number; interval: number } | undefined;
    aura?: { radius: number; damage: number; interval: number; pull: number } | undefined;
    element?: { type: ElementType; chance: number } | undefined;
  }): void {
    this.setTexture(opts.texture);
    this.setActive(true).setVisible(true);
    this.setRotation(opts.angle);
    this.setTint(opts.crit ? 0xffe14d : 0xffffff);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.enable = true;
    body.reset(opts.x, opts.y);
    body.setCircle(2, this.width / 2 - 2, this.height / 2 - 2);
    this.scene.physics.velocityFromRotation(opts.angle, opts.speed, body.velocity);
    this.life = opts.lifetime;
    this.damage = opts.damage;
    this.crit = opts.crit;
    this.pierceLeft = opts.pierce;
    this.bounceLeft = opts.bounce;
    this.homing = opts.homing ?? 0;
    this.explosion = opts.explosion ?? null;
    this.chain = opts.chain ?? null;
    this.orbit = opts.orbit ?? null;
    this.element = opts.element ?? null;
    this.zap = opts.zap ? { ...opts.zap, timer: opts.zap.interval * 0.5 } : null;
    this.aura = opts.aura ? { ...opts.aura, timer: 0 } : null;
    this.rehit = 0;
    if (this.orbit) body.setVelocity(0, 0);
    this.boomerang = opts.boomerangRange
      ? { range: opts.boomerangRange, travelled: 0, returning: false }
      : null;
    // bounce 1 = Arcade fyzika při nárazu do zdi otočí rychlost podle normály.
    body.setBounce(opts.bounce > 0 ? 1 : 0);
    this.knockback = opts.knockback;
    this.hitIds.clear();
    this.setDepth(opts.y + 1000); // střely vždy nad postavami
  }

  tick(dt: number): void {
    if (!this.active) return;
    this.life -= dt;
    if (this.life <= 0) this.release();
    else this.setDepth(this.y + 1000);
  }

  /** Natočí letící střelu o kousek směrem k cíli (samonavádění). */
  steerTowards(target: { x: number; y: number }, dt: number): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    const speed = body.velocity.length();
    const cur = Math.atan2(body.velocity.y, body.velocity.x);
    const want = Math.atan2(target.y - this.y, target.x - this.x);
    const diff = Phaser.Math.Angle.Wrap(want - cur);
    const turn = Phaser.Math.Clamp(diff, -this.homing * dt, this.homing * dt);
    this.scene.physics.velocityFromRotation(cur + turn, speed, body.velocity);
    this.setRotation(cur + turn);
  }

  /** Náraz do zdi: odrazí se (pokud může), jinak vrací false a má se uvolnit. */
  bounceOffWall(): boolean {
    if (this.bounceLeft <= 0) return false;
    this.bounceLeft--;
    const v = (this.body as Phaser.Physics.Arcade.Body).velocity;
    this.setRotation(Math.atan2(v.y, v.x));
    return true;
  }

  /** Vrátí střelu do poolu a vyresetuje její stav. */
  release(): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.stop();
    body.enable = false;
    this.setActive(false).setVisible(false);
    this.clearTint();
    this.damage = 0;
    this.crit = false;
    this.pierceLeft = 0;
    this.bounceLeft = 0;
    this.homing = 0;
    this.explosion = null;
    this.chain = null;
    this.boomerang = null;
    this.orbit = null;
    this.element = null;
    this.zap = null;
    this.aura = null;
    this.rehit = 0;
    this.setScale(1);
    body.setBounce(0);
    this.knockback = 0;
    this.life = 0;
    this.hitIds.clear();
  }
}
