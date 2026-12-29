import Phaser from 'phaser';

/**
 * Nepřátelská střela z poolu (1 024 kusů). Je pomalejší a výrazně barevná,
 * aby se jí dalo uhnout. Umí se po čase rozpadnout na kruh menších (delayedSplit).
 */
export class EnemyProjectile extends Phaser.Physics.Arcade.Image {
  damage = 0;
  private life = 0;
  private age = 0;
  split: { after: number; count: number; speed: number } | null = null;

  constructor(scene: Phaser.Scene, x: number, y: number, texture = 'bullet_enemy') {
    super(scene, x, y, texture);
  }

  fire(opts: {
    x: number;
    y: number;
    angle: number;
    speed: number; // px/s
    damage: number;
    texture: string;
    lifetime: number;
    split?: { after: number; count: number; speed: number } | undefined;
  }): void {
    this.setTexture(opts.texture);
    this.setActive(true).setVisible(true);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.enable = true;
    body.reset(opts.x, opts.y);
    // Hitbox menší než sprite – férovější uhýbání.
    // Obrys (1 px na každé straně) se do zásahu nepočítá.
    const r = Math.max(1.5, (this.width - 2) * 0.3);
    body.setCircle(r, this.width / 2 - r, this.height / 2 - r);
    this.scene.physics.velocityFromRotation(opts.angle, opts.speed, body.velocity);
    this.damage = opts.damage;
    this.life = opts.lifetime;
    this.age = 0;
    this.split = opts.split ?? null;
    this.setDepth(opts.y + 1000);
  }

  /** Vrací 'split', když se má střela právě rozpadnout (scéna vytvoří kruh). */
  tick(dt: number): 'split' | null {
    if (!this.active) return null;
    this.age += dt;
    this.life -= dt;
    this.setDepth(this.y + 1000);
    if (this.split && this.age >= this.split.after) return 'split';
    if (this.life <= 0) this.release();
    return null;
  }

  release(): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.stop();
    body.enable = false;
    this.setActive(false).setVisible(false);
    this.damage = 0;
    this.life = 0;
    this.age = 0;
    this.split = null;
  }
}
