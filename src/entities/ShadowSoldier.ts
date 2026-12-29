import Phaser from 'phaser';
import { distance, normalize, type Vec2 } from '../core/math';

/**
 * Stínový voják nekromanta: oživený nepřítel, který bojuje za hráče.
 * Je to tmavě fialová kopie původního nepřítele. Nepřátelé na něj neútočí
 * (je to „duch“), ale vojáků je málo – víc jich dají vylepšení a buffy.
 */
export class ShadowSoldier extends Phaser.Physics.Arcade.Sprite {
  private attackCd = 0;
  /** Jak dlouho se voják snaží jít, ale stojí o zeď/dveře (s). */
  stuck = 0;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    readonly defId: string,
  ) {
    const key = `enemy_${defId}`;
    super(scene, x, y, key, scene.textures.get(key).has('0') ? 0 : undefined);
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setTint(0x8a5cff).setAlpha(0.85);
    const idle = `${key}_idle`;
    if (scene.anims.exists(idle)) this.play(idle);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body
      .setSize(this.width * 0.7, this.height * 0.6)
      .setOffset(this.width * 0.15, this.height * 0.4);
    // Objeví se z temného kouře.
    this.setScale(0.2);
    scene.tweens.add({ targets: this, scale: 1, duration: 250, ease: 'Back.easeOut' });
  }

  /**
   * Jde k cíli a zraní ho dotykem; bez cíle následuje vůdce (hráče).
   * Vrací true, když právě zasáhl (scéna pak udělí poškození).
   */
  tick(dt: number, target: Vec2 | null, leader: Vec2, speedPx: number): boolean {
    this.attackCd -= dt;
    this.setDepth(this.y);
    const goal = target ?? leader;
    const d = distance(this, goal);
    const stopAt = target ? 8 : 26; // k nepříteli až těsně, k hráči jen do blízka
    const body = this.body as Phaser.Physics.Arcade.Body;
    if (d > stopAt) {
      const dir = normalize({ x: goal.x - this.x, y: goal.y - this.y });
      body.setVelocity(dir.x * speedPx, dir.y * speedPx);
      this.setFlipX(dir.x < 0);
      // Chce jít, ale naráží (zeď, zavřené dveře) → počítáme, jak dlouho.
      this.stuck = body.blocked.none ? 0 : this.stuck + dt;
    } else {
      body.setVelocity(0, 0);
      this.stuck = 0;
    }
    if (target && d <= 14 && this.attackCd <= 0) {
      this.attackCd = 0.6;
      return true;
    }
    return false;
  }
}
