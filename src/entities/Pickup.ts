import Phaser from 'phaser';
import { distance, normalize, type Vec2 } from '../core/math';
import type { Rng } from '../core/rng';
import type { MaterialId, PotionDef } from '../data/schemas';

export type PickupKind = 'coin' | 'energy' | 'hp' | 'potion' | 'material';

const TEXTURES: Record<Exclude<PickupKind, 'potion' | 'material'>, string> = {
  coin: 'coin',
  energy: 'orb_energy',
  hp: 'orb_hp',
};

/**
 * Sebratelná věc na zemi (mince, orb, lektvar). Po vypadnutí se „rozprskne“,
 * a když je hráč blízko (magnet), zrychluje směrem k němu.
 */
export class Pickup extends Phaser.Physics.Arcade.Image {
  /** Letí k hráči (magnet). Pak už nekoliduje se zdmi. */
  attracted = false;
  private speed = 0;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    readonly kind: PickupKind,
    readonly value: number,
    readonly potion: PotionDef | null = null,
    /** Materiál pro kovárnu (železo, dřevo, krystal). */
    readonly material: MaterialId | null = null,
  ) {
    super(
      scene,
      x,
      y,
      kind === 'potion' ? potion!.id : kind === 'material' ? `mat_${material}` : TEXTURES[kind],
    );
    scene.add.existing(this);
    scene.physics.add.existing(this);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setSize(this.width - 2, this.height - 2); // bez obrysu
    body.setDrag(260, 260);
    this.setDepth(y);
  }

  /** Rozprskne se náhodným směrem (při vypadnutí z nepřítele/truhly). */
  burst(rng: Rng, strength = 70): this {
    const a = rng.range(0, Math.PI * 2);
    const v = rng.range(strength * 0.5, strength);
    this.setVelocity(Math.cos(a) * v, Math.sin(a) * v);
    return this;
  }

  /** Magnet: v dosahu (nebo po vyčištění místnosti) zrychluje k hráči. */
  tick(dt: number, target: Vec2, magnetRadius: number, accel: number, canAttract: boolean): void {
    this.setDepth(this.y);
    if (!this.attracted && canAttract && distance(this, target) <= magnetRadius)
      this.attracted = true;
    if (!this.attracted) return;
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setDrag(0, 0);
    this.speed += accel * dt;
    const dir = normalize({ x: target.x - this.x, y: target.y - this.y });
    this.setVelocity(dir.x * this.speed, dir.y * this.speed);
  }
}
