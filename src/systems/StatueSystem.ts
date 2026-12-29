import Phaser from 'phaser';
import type { Wallet } from '../components/Wallet';
import { bus } from '../core/EventBus';
import { distance, type Vec2 } from '../core/math';
import type { StatueDef } from '../data/schemas';
import type { AllyTurretOptions } from '../entities/AllyTurret';
import type { Player } from '../entities/Player';
import { spawnFloatingText } from '../ui/DamageNumbers';
import type { LootSystem } from './LootSystem';
import { StatueBlessing } from './StatueBlessing';
import { t } from '../i18n/i18n';

/** Co sochy potřebují od scény běhu. */
export interface StatueHost {
  player: Player;
  tileSize: number;
  fireHomingVolley(count: number, damage: number, speedTiles: number): void;
  deployTurret(opts: AllyTurretOptions, fromStatue: boolean): void;
}

/**
 * Sochy (sekce 10): za zlato dají požehnání, které se spustí při každém použití
 * skillu (událost skill:used) s vlastním cooldownem. Aktivní je jen jedna socha.
 * Systém jen poslouchá event bus – se skillem nemá žádnou přímou vazbu.
 */
export class StatueSystem {
  blessing: StatueBlessing | null = null;
  private zone: {
    pos: Vec2;
    radius: number;
    left: number;
    energyPerSecond: number;
    shieldPerSecond: number;
    shieldAcc: number;
    g: Phaser.GameObjects.Graphics;
  } | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly host: StatueHost,
    private readonly loot: LootSystem,
    private readonly wallet: Wallet,
    initial: StatueDef | null,
  ) {
    if (initial) this.blessing = new StatueBlessing(initial);
    const off = bus.on('skill:used', () => {
      if (this.blessing?.onSkillUsed()) this.trigger(this.blessing.def);
    });
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, off);
  }

  /** Socha v místnosti; modlitba (E) stojí zlato a nahradí dosavadní požehnání. */
  placeStatue(def: StatueDef, pos: Vec2, price: number): void {
    const color = Phaser.Display.Color.HexStringToColor(def.color).color;
    const img = this.scene.add
      .image(pos.x, pos.y, 'statue')
      .setTint(color)
      .setDepth(pos.y + 8);
    let used = false;
    this.loot.addInteractable({
      x: pos.x,
      y: pos.y + 8,
      get available() {
        return !used;
      },
      prompt: () => {
        const afford = this.wallet.gold >= price;
        return {
          text: t('statue.buy', {
            name: def.name,
            price,
            desc: def.description,
            poor: afford ? '' : t('common.notEnoughGoldShort'),
          }),
          color: afford ? def.color : '#ff6b6b',
        };
      },
      interact: () => {
        if (!this.wallet.trySpend(price)) {
          spawnFloatingText(this.scene, pos.x, pos.y - 16, t('common.notEnoughGold'), '#ff6b6b');
          return;
        }
        used = true;
        this.blessing = new StatueBlessing(def);
        img.setTint(0xffffff);
        this.scene.tweens.add({ targets: img, alpha: 0.5, duration: 400, yoyo: true });
        bus.emit('hud:toast', { text: t('statue.blessing', { name: def.name }) });
      },
    });
  }

  update(dt: number): void {
    this.blessing?.update(dt);
    this.updateZone(dt);
  }

  private trigger(def: StatueDef): void {
    const p = def.params;
    const pl = this.host.player;
    spawnFloatingText(this.scene, pl.x, pl.y - 20, def.name, def.color);
    switch (def.effect) {
      case 'homing_volley':
        this.host.fireHomingVolley(p.count ?? 8, p.damage ?? 3, p.speed ?? 9);
        break;
      case 'bubble':
        pl.blockNextHit = true;
        break;
      case 'summon_turret':
        this.host.deployTurret(
          {
            lifetime: p.lifetime ?? 12,
            damage: p.damage ?? 3,
            fireRate: p.fireRate ?? 3,
            rangeTiles: p.rangeTiles ?? 8,
          },
          true,
        );
        break;
      case 'regen_zone':
        this.zone?.g.destroy();
        this.zone = {
          pos: { x: pl.x, y: pl.y },
          radius: (p.radiusTiles ?? 2) * this.host.tileSize,
          left: p.duration ?? 3,
          energyPerSecond: p.energyPerSecond ?? 10,
          shieldPerSecond: p.shieldPerSecond ?? 1,
          shieldAcc: 0,
          g: this.scene.add.graphics().setDepth(1),
        };
        break;
    }
  }

  /** Regenerační kruh: dokud v něm hráč stojí, dobíjí energii a štít. */
  private updateZone(dt: number): void {
    const z = this.zone;
    if (!z) return;
    z.left -= dt;
    z.g.clear();
    if (z.left <= 0) {
      z.g.destroy();
      this.zone = null;
      return;
    }
    z.g.fillStyle(0x3e8ef7, 0.15).fillCircle(z.pos.x, z.pos.y, z.radius);
    z.g.lineStyle(1, 0x8ab8ff, 0.8).strokeCircle(z.pos.x, z.pos.y, z.radius);
    const pl = this.host.player;
    if (distance(pl, z.pos) > z.radius) return;
    pl.energy.restore(z.energyPerSecond * dt);
    z.shieldAcc += z.shieldPerSecond * dt;
    while (z.shieldAcc >= 1) {
      z.shieldAcc -= 1;
      pl.shield.current = Math.min(pl.shield.max, pl.shield.current + 1);
    }
  }
}
