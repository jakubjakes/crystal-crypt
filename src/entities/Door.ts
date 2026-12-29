import Phaser from 'phaser';

/**
 * Jeden tile dveří (mříže). Otevřené dveře jsou neviditelné a průchozí,
 * zavřené mají kolizi. Celé dveře jsou 5 takových tilů vedle sebe.
 */
export class Door extends Phaser.Physics.Arcade.Image {
  private closed = false;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y, 'door');
    scene.add.existing(this);
    scene.physics.add.existing(this, true); // true = statické těleso
    this.setDepth(y - 8).setVisible(false);
    (this.body as Phaser.Physics.Arcade.StaticBody).enable = false;
  }

  get isClosed(): boolean {
    return this.closed;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    (this.body as Phaser.Physics.Arcade.StaticBody).enable = true;
    // Animace mříže: vyjede ze země.
    this.setVisible(true).setScale(1, 0.1).setAlpha(0.5);
    this.scene.tweens.add({
      targets: this,
      scaleY: 1,
      alpha: 1,
      duration: 180,
      ease: 'Back.easeOut',
    });
  }

  open(): void {
    if (!this.closed) return;
    this.closed = false;
    (this.body as Phaser.Physics.Arcade.StaticBody).enable = false;
    this.scene.tweens.add({
      targets: this,
      scaleY: 0.1,
      alpha: 0,
      duration: 200,
      onComplete: () => this.setVisible(false),
    });
  }
}
