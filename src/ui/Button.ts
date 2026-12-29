import Phaser from 'phaser';

export interface ButtonOptions {
  width: number;
  height: number;
  fontSize?: number;
  color?: number;
  textColor?: string;
  enabled?: boolean;
  /** Zvýrazněné (např. vybraná záložka). */
  active?: boolean;
}

/** Jednoduché tlačítko pro menu: obdélník + text, hover, vypnutý stav. */
export class Button extends Phaser.GameObjects.Container {
  private readonly bg: Phaser.GameObjects.Rectangle;
  private readonly label: Phaser.GameObjects.Text;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    text: string,
    onClick: () => void,
    o: ButtonOptions,
  ) {
    super(scene, x, y);
    const enabled = o.enabled ?? true;
    const color = o.active ? 0x6b3fa0 : (o.color ?? 0x2a2840);
    this.bg = scene.add
      .rectangle(0, 0, o.width, o.height, enabled ? color : 0x1a1a22)
      .setStrokeStyle(2, o.active ? 0xb06cff : enabled ? 0x5b5674 : 0x2a2a33);
    this.label = scene.add
      .text(0, 0, text, {
        fontFamily: 'monospace',
        fontSize: `${o.fontSize ?? 18}px`,
        color: enabled ? (o.textColor ?? '#ffffff') : '#5a5a66',
        align: 'center',
        wordWrap: { width: o.width - 12 },
      })
      .setOrigin(0.5);
    this.add([this.bg, this.label]);
    scene.add.existing(this);
    if (enabled) {
      this.bg
        .setInteractive({ useHandCursor: true })
        .on('pointerover', () => this.bg.setFillStyle(o.active ? 0x7b4fb0 : 0x3d3952))
        .on('pointerout', () => this.bg.setFillStyle(color))
        .on('pointerdown', onClick);
    }
  }
}
