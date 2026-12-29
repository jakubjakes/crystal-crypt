import Phaser from 'phaser';
import type { WeaponDef } from '../data/schemas';
import { weaponTexture } from '../ui/itemTexture';

/**
 * Věc ležící na zemi (zbraň, prsten, amulet). Sebere se klávesou E (přes
 * Interactable v LootSystem). Mýtické věci mají pulzující červenou záři.
 */
export class GroundItem extends Phaser.GameObjects.Image {
  private readonly glow: Phaser.GameObjects.Ellipse;
  private readonly aura: Phaser.GameObjects.Arc | null = null;
  taken = false;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    texture: string,
    rarityColor: number,
    opts: { mythic?: boolean; tint?: number; rotation?: number } = {},
  ) {
    super(scene, x, y, texture);
    scene.add.existing(this);
    // Barevná „záře“ pod věcí v barvě rarity.
    this.glow = scene.add.ellipse(x, y + 4, 16, 6, rarityColor, 0.45).setDepth(y - 1);
    if (opts.tint !== undefined) this.setTint(opts.tint);
    if (opts.mythic) {
      this.aura = scene.add
        .circle(x, y, 11, rarityColor, 0.25)
        .setDepth(y - 2)
        .setBlendMode(Phaser.BlendModes.ADD);
      scene.tweens.add({
        targets: this.aura,
        scale: 1.5,
        alpha: 0.05,
        duration: 800,
        yoyo: true,
        repeat: -1,
      });
    }
    this.setDepth(y).setRotation(opts.rotation ?? -0.3);
    scene.tweens.add({
      targets: this,
      y: y - 2,
      duration: 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  override destroy(fromScene?: boolean): void {
    this.glow.destroy();
    this.aura?.destroy();
    super.destroy(fromScene);
  }
}

/** Zbraň na zemi. */
export class WeaponPickup extends GroundItem {
  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    readonly weapon: WeaponDef,
    rarityColor: number,
  ) {
    super(scene, x, y, weaponTexture(weapon), rarityColor, { mythic: weapon.rarity === 'red' });
  }
}
