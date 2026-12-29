import Phaser from 'phaser';
import type { Vec2 } from '../core/math';

export interface AllyTurretOptions {
  lifetime: number;
  damage: number;
  fireRate: number;
  rangeTiles: number;
}

/**
 * Spojenecká věžička (Mechanik, socha hlídky). Stojí, sama míří na nejbližšího
 * viditelného nepřítele a střílí hráčovými střelami. Po `lifetime` s zmizí.
 */
export class AllyTurret extends Phaser.GameObjects.Image {
  private life: number;
  private fireTimer = 0;
  private readonly barrel: Phaser.GameObjects.Image;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    readonly opts: AllyTurretOptions,
    /** Věžička ze sochy se nepočítá do limitu Mechanika. */
    readonly fromStatue = false,
  ) {
    super(scene, x, y, 'ally_turret');
    scene.add.existing(this);
    this.life = opts.lifetime;
    this.setDepth(y);
    this.barrel = scene.add
      .image(x, y - 4, 'gun_swarm_smg')
      .setOrigin(0.15, 0.5)
      .setDepth(y + 0.5);
    this.setScale(0.2);
    scene.tweens.add({ targets: this, scale: 1, duration: 200, ease: 'Back.easeOut' });
  }

  /** Vrací false, když věžičce vypršel čas. */
  tick(
    dt: number,
    findTarget: (from: Vec2, range: number) => Vec2 | null,
    fire: (x: number, y: number, angle: number, damage: number) => void,
    tileSize: number,
  ): boolean {
    this.life -= dt;
    if (this.life <= 0) return false;
    if (this.life < 2) this.setAlpha(Math.floor(this.life * 8) % 2 ? 1 : 0.4); // brzy zmizí

    this.fireTimer -= dt;
    const target = findTarget({ x: this.x, y: this.y - 4 }, this.opts.rangeTiles * tileSize);
    if (target) {
      const angle = Math.atan2(target.y - (this.y - 4), target.x - this.x);
      this.barrel.setRotation(angle).setFlipY(Math.cos(angle) < 0);
      if (this.fireTimer <= 0) {
        this.fireTimer = 1 / this.opts.fireRate;
        fire(
          this.x + Math.cos(angle) * 8,
          this.y - 4 + Math.sin(angle) * 8,
          angle,
          this.opts.damage,
        );
      }
    }
    return true;
  }

  override destroy(fromScene?: boolean): void {
    this.barrel.destroy();
    super.destroy(fromScene);
  }
}
