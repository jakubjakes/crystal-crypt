import Phaser from 'phaser';

/** Boot: nejmenší možná scéna – později tu načteme jen grafiku pro loading bar. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    this.scene.start('Preload');
  }
}
