import Phaser from 'phaser';

export type PropKind = 'crate' | 'barrel' | 'wall';

/**
 * Zničitelná rekvizita: dřevěná bedna (může v ní být mana nebo mince)
 * nebo výbušný sud (při zničení vybuchne a může odpálit další sudy).
 */
export class Prop extends Phaser.Physics.Arcade.Image {
  private hp: number;
  broken = false;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    readonly kind: PropKind,
    hp: number,
  ) {
    super(scene, x, y, kind);
    this.hp = hp;
    scene.add.existing(this);
    scene.physics.add.existing(this, true); // statické těleso – blokuje pohyb
    this.setDepth(y);
  }

  /** Zásah; vrací true, když se rekvizita právě rozbila. */
  hit(damage: number): boolean {
    if (this.broken) return false;
    this.hp -= damage;
    this.setTintFill(0xffffff);
    this.scene.time.delayedCall(60, () => this.active && this.clearTint());
    if (this.hp > 0) return false;
    this.broken = true;
    (this.body as Phaser.Physics.Arcade.StaticBody).enable = false;
    this.scene.tweens.add({
      targets: this,
      alpha: 0,
      scaleX: 1.4,
      scaleY: 0.5,
      duration: 150,
      onComplete: () => this.destroy(),
    });
    return true;
  }
}
