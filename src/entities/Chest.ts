import Phaser from 'phaser';

export type ChestKind = 'reward' | 'weapon' | 'boss';

/** Truhla: odměnová (po vyčištění místnosti) nebo zbraňová (místnost s truhlou). */
export class Chest extends Phaser.GameObjects.Image {
  opened = false;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    readonly kind: ChestKind,
  ) {
    super(scene, x, y, Chest.texture(kind, false));
    scene.add.existing(this);
    this.setDepth(y);
    // Truhla „spadne“ na místo.
    this.setScale(1.4, 0.6);
    scene.tweens.add({ targets: this, scaleX: 1, scaleY: 1, duration: 250, ease: 'Back.easeOut' });
  }

  static texture(kind: ChestKind, open: boolean): string {
    const base = kind === 'weapon' ? 'chest_weapon' : kind === 'boss' ? 'chest_boss' : 'chest';
    return open ? `${base}_open` : base;
  }

  open(): void {
    if (this.opened) return;
    this.opened = true;
    this.setTexture(Chest.texture(this.kind, true));
    this.scene.tweens.add({ targets: this, scaleY: 1.15, duration: 80, yoyo: true });
  }
}
