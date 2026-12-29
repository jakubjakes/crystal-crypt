import Phaser from 'phaser';

/**
 * Plovoucí texty (čísla poškození, „KRIT!“, „+8 energie“…) z POOLU.
 * Vytvořit Text je drahé (vlastní canvas), proto se texty recyklují.
 * Každá scéna má vlastní pool (WeakMap), při restartu scény se zahodí.
 */
const POOL_SIZE = 48;

class TextPool {
  private items: Phaser.GameObjects.Text[] = [];
  private next = 0;
  /** Kumulativní režim: text, který právě patří danému cíli. */
  private byTarget = new Map<number, Phaser.GameObjects.Text>();

  constructor(private readonly scene: Phaser.Scene) {}

  /** Zahodí texty zničené spolu se scénou (restart scény) – jinak by pool sahal na mrtvé objekty. */
  private prune(): void {
    if (this.items.some((x) => !x.scene)) {
      this.items = this.items.filter((x) => x.scene);
      this.next = 0;
      for (const [k, v] of this.byTarget) if (!v.scene) this.byTarget.delete(k);
    }
  }

  private take(): Phaser.GameObjects.Text {
    this.prune();
    let t = this.items.find((x) => !x.visible);
    if (!t && this.items.length < POOL_SIZE) {
      t = this.scene.add
        .text(0, 0, '', {
          fontFamily: 'monospace',
          fontSize: '9px',
          color: '#ffffff',
          stroke: '#000000',
          strokeThickness: 2,
        })
        .setOrigin(0.5)
        .setResolution(4)
        .setDepth(100_000)
        .setVisible(false);
      this.items.push(t);
    }
    if (!t) {
      // Pool je plný – recyklujeme nejstarší.
      t = this.items[this.next]!;
      this.next = (this.next + 1) % this.items.length;
    }
    this.scene.tweens.killTweensOf(t);
    for (const [k, v] of this.byTarget) if (v === t) this.byTarget.delete(k);
    return t;
  }

  show(
    x: number,
    y: number,
    text: string,
    color: string,
    size: number,
    rise: number,
    ms: number,
    targetId?: number,
  ): void {
    this.prune();
    let t = targetId !== undefined ? this.byTarget.get(targetId) : undefined;
    if (t && t.visible) {
      this.scene.tweens.killTweensOf(t);
    } else {
      t = this.take();
      if (targetId !== undefined) this.byTarget.set(targetId, t);
    }
    t.setText(text)
      .setColor(color)
      .setFontSize(size)
      .setPosition(x, y)
      .setAlpha(1)
      .setScale(1)
      .setVisible(true);
    const target = t;
    this.scene.tweens.add({
      targets: target,
      y: y - rise,
      alpha: 0,
      duration: ms,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        target.setVisible(false);
        if (targetId !== undefined && this.byTarget.get(targetId) === target)
          this.byTarget.delete(targetId);
      },
    });
  }
}

const pools = new WeakMap<Phaser.Scene, TextPool>();
function pool(scene: Phaser.Scene): TextPool {
  let p = pools.get(scene);
  if (
    !p ||
    (p as unknown as { scene: Phaser.Scene }).scene.sys.settings.status === Phaser.Scenes.DESTROYED
  ) {
    p = new TextPool(scene);
    pools.set(scene, p);
  }
  return p;
}

/** Zahodí pool scény (volá RunScene při shutdown – texty patří ukončené scéně). */
export function resetTextPool(scene: Phaser.Scene): void {
  pools.delete(scene);
}

/**
 * Číslo poškození: normální bílé, krit větší žluté.
 * S `targetId` (kumulativní režim) se číslo nad stejným cílem jen přepíše.
 */
export function spawnDamageNumber(
  scene: Phaser.Scene,
  x: number,
  y: number,
  amount: number,
  crit: boolean,
  targetId?: number,
): void {
  pool(scene).show(
    x,
    y - 8,
    String(amount),
    crit ? '#ffe14d' : '#ffffff',
    crit ? 12 : 9,
    14,
    600,
    targetId,
  );
}

export function spawnFloatingText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  msg: string,
  color = '#9fd3ff',
): void {
  pool(scene).show(x, y, msg, color, 8, 14, 700);
}
