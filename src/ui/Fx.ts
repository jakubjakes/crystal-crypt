import Phaser from 'phaser';

/**
 * Částicové efekty (sekce 12): jiskry při nárazu, „duch“ při smrti, prach, záblesk hlavně.
 * Emitory se vytvoří jednou za scénu a pak jen „vybuchují“ – žádné nové objekty za běhu.
 */
export class Fx {
  private readonly sparks: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly burst: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly dustEm: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly muzzle: Phaser.GameObjects.Image;
  private muzzleLeft = 0;

  constructor(scene: Phaser.Scene) {
    this.sparks = scene.add
      .particles(0, 0, 'px', {
        lifespan: { min: 120, max: 220 },
        speed: { min: 30, max: 90 },
        scale: { start: 1, end: 0 },
        alpha: { start: 1, end: 0 },
        tint: 0xfff3a0,
        emitting: false,
      })
      .setDepth(100_000);
    this.burst = scene.add
      .particles(0, 0, 'px', {
        lifespan: { min: 250, max: 450 },
        speed: { min: 20, max: 70 },
        scale: { start: 1.5, end: 0 },
        alpha: { start: 1, end: 0 },
        gravityY: -40, // „duch“ stoupá vzhůru
        emitting: false,
      })
      .setDepth(100_000);
    this.dustEm = scene.add
      .particles(0, 0, 'px', {
        lifespan: 300,
        speed: { min: 5, max: 25 },
        scale: { start: 2, end: 0 },
        alpha: { start: 0.6, end: 0 },
        tint: 0xb8b0a0,
        emitting: false,
      })
      .setDepth(50);
    this.muzzle = scene.add
      .image(0, 0, 'muzzle')
      .setVisible(false)
      .setDepth(100_001)
      .setBlendMode(Phaser.BlendModes.ADD);
  }

  spark(x: number, y: number, count = 4): void {
    this.sparks.explode(count, x, y);
  }

  death(x: number, y: number, color: number, count = 12): void {
    this.burst.particleTint = color;
    this.burst.explode(count, x, y);
  }

  dust(x: number, y: number): void {
    this.dustEm.explode(6, x, y);
  }

  muzzleFlash(x: number, y: number, angle: number): void {
    this.muzzle
      .setPosition(x, y)
      .setRotation(angle)
      .setVisible(true)
      .setScale(0.8 + Math.random() * 0.4);
    this.muzzleLeft = 0.05;
  }

  update(dt: number): void {
    if (this.muzzleLeft > 0) {
      this.muzzleLeft -= dt;
      if (this.muzzleLeft <= 0) this.muzzle.setVisible(false);
    }
  }
}
