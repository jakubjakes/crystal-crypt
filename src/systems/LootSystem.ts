import Phaser from 'phaser';
import type { Wallet } from '../components/Wallet';
import { bus } from '../core/EventBus';
import { distance, type Vec2 } from '../core/math';
import type { Rng } from '../core/rng';
import type { DataRegistry } from '../data/DataRegistry';
import type { AccessoryDef, MaterialId, PotionDef, Rarity, WeaponDef } from '../data/schemas';
import { Chest, type ChestKind } from '../entities/Chest';
import type { Enemy } from '../entities/Enemy';
import { Pickup, type PickupKind } from '../entities/Pickup';
import type { Player } from '../entities/Player';
import { GroundItem, WeaponPickup } from '../entities/WeaponPickup';
import { accessoryTexture, weaponTexture } from '../ui/itemTexture';
import { spawnFloatingText } from '../ui/DamageNumbers';
import { findNearest, type Interactable } from './Interaction';
import {
  bossChestWeights,
  pickItem,
  rarityWeightsFor,
  rollAccessory,
  rollChest,
  rollEnemyDrops,
  rollWeapon,
  rollWeaponWithWeights,
  shopPrice,
  weaponPrice,
  type Drop,
} from './Loot';
import { t } from '../i18n/i18n';

export interface LootContext {
  reg: DataRegistry;
  world: number;
  player: Player;
  wallet: Wallet;
  /** Proud RNG pro loot (oddělený od mapy, takže sbírání mapu nemění). */
  rng: Rng;
  /** Zvláštní proud pro zboží v obchodě – nabídka je pevně daná seedem úrovně. */
  shopRng: Rng;
  walls: Phaser.Tilemaps.TilemapLayer;
  /** Násobek cen v obchodě (buff Smlouvání). */
  priceMul: () => number;
  /** Sebraný materiál pro kovárnu (meta-progrese). */
  onMaterial: (id: MaterialId) => void;
  /** Hloubka běhu (mýtické věci z bossů až od určité hloubky). */
  depth: number;
  /** Nasazené doplňky (aby obchod/truhla nenabízely stejné). */
  equippedAccessories: () => string[];
  /** Nasadí doplněk; vrátí odložený doplněk (položí se na zem), nebo null. */
  equipAccessory: (def: AccessoryDef) => AccessoryDef | null;
}

/**
 * Všechno kolem lootu ve scéně: pickupy s magnetem, zbraně na zemi, truhly, obchod
 * a interakce klávesou E. Rozhoduje čistá logika v Loot.ts, tady se jen kreslí a sbírá.
 */
export class LootSystem {
  readonly pickups: Phaser.Physics.Arcade.Group;
  private interactables: Interactable[] = [];
  private lastPrompt = '';
  private readonly T: number;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly ctx: LootContext,
  ) {
    this.T = ctx.reg.balance.tileSize;
    this.pickups = scene.physics.add.group();
    // Pickupy se odráží od zdí, dokud je nepřitáhne magnet (pak letí přes vše přímo k hráči).
    scene.physics.add.collider(this.pickups, ctx.walls, undefined, (p) => !(p as Pickup).attracted);
  }

  private get table() {
    return this.ctx.reg.loot;
  }

  rarityColor(w: { rarity: WeaponDef['rarity'] }): string {
    return this.table.rarityColors[w.rarity];
  }

  private colorNum(item: { rarity: WeaponDef['rarity'] }): number {
    return Phaser.Display.Color.HexStringToColor(this.rarityColor(item)).color;
  }

  /** Doplněk (prsten/amulet) ležící na zemi. */
  spawnAccessory(acc: AccessoryDef, x: number, y: number): void {
    const color = this.colorNum(acc);
    const item = new GroundItem(this.scene, x, y, accessoryTexture(acc), color, {
      mythic: acc.rarity === 'red',
      tint: color,
      rotation: 0,
    });
    this.interactables.push({
      get x() {
        return item.x;
      },
      get y() {
        return item.y;
      },
      get available() {
        return !item.taken;
      },
      prompt: () => ({
        text: t('loot.pickAccessory', {
          name: acc.name,
          rarity: this.table.rarityNames[acc.rarity],
          desc: acc.description,
        }),
        color: this.rarityColor(acc),
      }),
      interact: () => {
        item.taken = true;
        item.destroy();
        this.wearAccessory(acc);
      },
    });
  }

  private wearAccessory(acc: AccessoryDef): void {
    const pl = this.ctx.player;
    const dropped = this.ctx.equipAccessory(acc);
    spawnFloatingText(this.scene, pl.x, pl.y - 16, acc.name, this.rarityColor(acc));
    bus.emit('item:picked', { kind: 'accessory', id: acc.id });
    if (dropped) this.spawnAccessory(dropped, pl.x, pl.y + 8);
  }

  /** Odměna z události: zbraň aspoň dané rarity (bez mýtických). */
  rewardWeapon(x: number, y: number, rarity: Rarity): void {
    const w = pickItem(this.ctx.rng, this.ctx.reg.allWeapons(), rarity, {
      excludeIds: this.ctx.player.weapons.ids,
    });
    if (w) this.spawnWeapon(w, x, y);
  }

  /** Odměna z události: doplněk dané rarity. */
  rewardAccessory(x: number, y: number, rarity: Rarity): void {
    const a = pickItem(this.ctx.rng, this.ctx.reg.allAccessories(), rarity, {
      excludeIds: this.ctx.equippedAccessories(),
    });
    if (a) this.spawnAccessory(a, x, y);
  }

  dropAccessory(x: number, y: number, boss: boolean): void {
    const weights = boss
      ? bossChestWeights(this.table, this.ctx.depth)
      : rarityWeightsFor(this.table, this.ctx.world);
    const a = rollAccessory(
      this.ctx.rng,
      this.ctx.reg.allAccessories(),
      weights,
      this.ctx.equippedAccessories(),
    );
    if (a) this.spawnAccessory(a, x, y);
  }

  /** Další systémy (sochy…) sem mohou přidat vlastní interaktivní objekty. */
  addInteractable(i: Interactable): void {
    this.interactables.push(i);
  }

  // ------------------------------------------------------------------ vytváření

  dropFromEnemy(enemy: Enemy): void {
    const drops = rollEnemyDrops(this.ctx.rng, enemy.def, this.table);
    if (enemy.elite) {
      // Elitní nepřítel: navíc mince a jistý orb energie.
      for (let i = 0; i < enemy.def.elite.extraDrops; i++) drops.push({ kind: 'coin', value: 1 });
      drops.push({ kind: 'energy', value: this.table.pickups.energyOrbAmount });
    }
    this.spawnDrops(enemy.x, enemy.y, drops);
  }

  spawnDrops(x: number, y: number, drops: readonly Drop[]): void {
    for (const d of drops) this.spawnPickup(d.kind, d.value, x, y);
  }

  spawnPickup(
    kind: PickupKind,
    value: number,
    x: number,
    y: number,
    potion: PotionDef | null = null,
    material: MaterialId | null = null,
  ): void {
    const p = new Pickup(this.scene, x, y, kind, value, potion, material).burst(this.ctx.rng);
    this.pickups.add(p);
    // Group.add může přenastavit těleso – útlum nastavíme znovu.
    (p.body as Phaser.Physics.Arcade.Body).setDrag(260, 260);
  }

  spawnWeapon(weapon: WeaponDef, x: number, y: number): void {
    const wp = new WeaponPickup(this.scene, x, y, weapon, this.colorNum(weapon));
    const rarityName = this.table.rarityNames[weapon.rarity];
    this.interactables.push({
      get x() {
        return wp.x;
      },
      get y() {
        return wp.y;
      },
      get available() {
        return !wp.taken;
      },
      prompt: () => ({
        text: t('loot.pickWeapon', {
          name: weapon.name,
          rarity: rarityName,
          cost: costLabel(weapon),
        }),
        color: this.rarityColor(weapon),
      }),
      interact: () => {
        wp.taken = true;
        wp.destroy();
        this.equip(weapon);
      },
    });
  }

  spawnChest(kind: ChestKind, x: number, y: number): void {
    const chest = new Chest(this.scene, x, y, kind);
    this.interactables.push({
      x,
      y,
      get available() {
        return !chest.opened;
      },
      prompt: () => ({
        text: kind === 'boss' ? t('loot.openBossChest') : t('loot.openChest'),
        color: '#ffe066',
      }),
      interact: () => {
        chest.open();
        this.openChest(chest);
      },
    });
  }

  private openChest(chest: Chest): void {
    const { x, y } = chest;
    const owned = this.ctx.player.weapons.ids;
    const dropWeapon = () => {
      const w = rollWeapon(
        this.ctx.rng,
        this.ctx.reg.allWeapons(),
        this.table,
        this.ctx.world,
        owned,
      );
      if (w) this.spawnWeapon(w, x, y + 14);
    };
    if (chest.kind === 'weapon') return dropWeapon();
    if (chest.kind === 'boss') {
      const w = rollWeaponWithWeights(
        this.ctx.rng,
        this.ctx.reg.allWeapons(),
        bossChestWeights(this.table, this.ctx.depth),
        owned,
      );
      if (w) this.spawnWeapon(w, x - 10, y + 14);
      for (let i = 0; i < this.table.bossChest.accessories; i++)
        this.dropAccessory(x + 12 + i * 12, y + 14, true);
      return;
    }

    // Každá odměnová truhla dá kus many navíc (3–5 orbů) – k hlavnímu obsahu.
    const [bmin, bmax] = this.table.clearChest.bonusEnergyOrbs;
    const bonus = this.ctx.rng.int(bmin, bmax);
    for (let i = 0; i < bonus; i++)
      this.spawnPickup('energy', this.table.pickups.energyOrbAmount, x, y);

    const content = rollChest(this.ctx.rng, this.table);
    switch (content.kind) {
      case 'energy':
        for (let i = 0; i < content.orbs; i++) {
          this.spawnPickup('energy', this.table.pickups.energyOrbAmount, x, y);
        }
        break;
      case 'coins':
        for (let i = 0; i < content.amount; i++) this.spawnPickup('coin', 1, x, y);
        break;
      case 'potion':
        this.spawnPickup('potion', 0, x, y + 10, this.ctx.reg.potion(content.potionId));
        break;
      case 'weapon':
        dropWeapon();
        break;
      case 'accessory':
        this.dropAccessory(x, y + 14, false);
        break;
    }
  }

  /** Obchodník + 4 položky (2 zbraně, lektvar zdraví, lektvar energie). */
  setupShop(center: Vec2): void {
    const T = this.T;
    this.scene.add.image(center.x, center.y - 4 * T, 'merchant').setDepth(center.y - 4 * T);
    this.scene.add
      .text(center.x, center.y - 5.6 * T, t('loot.merchant'), worldText('#d9b8ff'))
      .setOrigin(0.5)
      .setResolution(4)
      .setDepth(100_000);

    const weapons: WeaponDef[] = [];
    for (let i = 0; i < this.table.shop.weaponSlots; i++) {
      const exclude = [...weapons.map((w) => w.id), ...this.ctx.player.weapons.ids];
      const w = rollWeapon(
        this.ctx.shopRng,
        this.ctx.reg.allWeapons(),
        this.table,
        this.ctx.world,
        exclude,
      );
      if (w) weapons.push(w);
    }
    const accessories: AccessoryDef[] = [];
    for (let i = 0; i < this.table.shop.accessorySlots; i++) {
      const a = rollAccessory(
        this.ctx.shopRng,
        this.ctx.reg.allAccessories(),
        rarityWeightsFor(this.table, this.ctx.world),
        [...this.ctx.equippedAccessories(), ...accessories.map((x) => x.id)],
      );
      if (a) accessories.push(a);
    }
    const potions = this.table.shop.potionIds.map((id) => this.ctx.reg.potion(id));
    type ShopItem =
      | { kind: 'weapon'; weapon: WeaponDef }
      | { kind: 'accessory'; acc: AccessoryDef }
      | { kind: 'potion'; potion: PotionDef };
    const items: ShopItem[] = [
      ...weapons.map((w) => ({ kind: 'weapon' as const, weapon: w })),
      ...accessories.map((a) => ({ kind: 'accessory' as const, acc: a })),
      ...potions.map((p) => ({ kind: 'potion' as const, potion: p })),
    ];

    items.forEach((item, i) => {
      const x = center.x + (i - (items.length - 1) / 2) * 3 * T;
      const y = center.y + T;
      this.scene.add.image(x, y + 6, 'pedestal').setDepth(y);
      const name =
        item.kind === 'weapon'
          ? item.weapon.name
          : item.kind === 'accessory'
            ? `${item.acc.name} – ${item.acc.description}`
            : item.potion.name;
      const color =
        item.kind === 'weapon'
          ? this.rarityColor(item.weapon)
          : item.kind === 'accessory'
            ? this.rarityColor(item.acc)
            : '#ffffff';
      const base =
        item.kind === 'weapon'
          ? weaponPrice(item.weapon, this.ctx.world, this.table)
          : item.kind === 'accessory'
            ? shopPrice(this.table.shop.rarityPrices[item.acc.rarity], this.ctx.world, this.table)
            : shopPrice(item.potion.price, this.ctx.world, this.table);
      const price = Math.max(1, Math.round(base * this.ctx.priceMul()));
      const img = this.scene.add
        .image(
          x,
          y - 2,
          item.kind === 'weapon'
            ? weaponTexture(item.weapon)
            : item.kind === 'accessory'
              ? accessoryTexture(item.acc)
              : item.potion.id,
        )
        .setDepth(y + 1);
      if (item.kind === 'accessory') img.setTint(this.colorNum(item.acc));
      const label = this.scene.add
        .text(x, y + 14, t('common.gold', { n: price }), worldText('#ffe066'))
        .setOrigin(0.5)
        .setResolution(4)
        .setDepth(100_000);
      let sold = false;

      this.interactables.push({
        x,
        y,
        get available() {
          return !sold;
        },
        prompt: () => {
          const afford = this.ctx.wallet.gold >= price;
          return {
            text: t('loot.buy', {
              name,
              price,
              poor: afford ? '' : t('common.notEnoughGoldShort'),
            }),
            color: afford ? color : '#ff6b6b',
          };
        },
        interact: () => {
          if (!this.ctx.wallet.trySpend(price)) {
            spawnFloatingText(this.scene, x, y - 12, t('common.notEnoughGold'), '#ff6b6b');
            return;
          }
          sold = true;
          img.destroy();
          label.destroy();
          if (item.kind === 'weapon') this.equip(item.weapon);
          else if (item.kind === 'accessory') this.wearAccessory(item.acc);
          else this.drink(item.potion);
        },
      });
    });
  }

  /** Po vyčištění místnosti magnet přitáhne všechny dropy v ní (obdélník v px). */
  attractAllIn(rect: Phaser.Geom.Rectangle): void {
    for (const p of this.pickups.getChildren() as Pickup[]) {
      if (p.kind !== 'potion' && rect.contains(p.x, p.y)) p.attracted = true;
    }
  }

  // ------------------------------------------------------------------ smyčka

  update(dt: number, interactPressed: boolean): void {
    const player = this.ctx.player;
    const target = player.center;
    const cfg = this.table.pickups;
    const T = this.T;

    for (const p of [...(this.pickups.getChildren() as Pickup[])]) {
      const useful = this.isUseful(p);
      p.tick(dt, target, cfg.magnetRadiusTiles * T, cfg.magnetAccel, useful);
      if (useful && distance(p, target) <= cfg.collectRadiusTiles * T) this.collect(p);
    }

    this.interactables = this.interactables.filter((i) => i.available);
    const nearest = findNearest(target, this.interactables, cfg.interactRadiusTiles * T);
    if (nearest && interactPressed) nearest.interact();

    const prompt = nearest?.available ? nearest.prompt() : null;
    const key = prompt ? `${prompt.text}|${prompt.color}` : '';
    if (key !== this.lastPrompt) {
      this.lastPrompt = key;
      bus.emit('hud:prompt', prompt);
    }
  }

  /** Lektvar se sebere jen když pomůže (plné HP => zůstane ležet). */
  private isUseful(p: Pickup): boolean {
    if (p.kind !== 'potion' || !p.potion) return true;
    const pl = this.ctx.player;
    return (
      (p.potion.hp > 0 && pl.health.current < pl.health.max) ||
      (p.potion.energy > 0 && pl.energy.current < pl.energy.max)
    );
  }

  private collect(p: Pickup): void {
    const pl = this.ctx.player;
    switch (p.kind) {
      case 'coin':
        this.ctx.wallet.add(p.value);
        break;
      case 'energy':
        pl.energy.restore(p.value);
        spawnFloatingText(this.scene, pl.x, pl.y - 14, t('run.energy', { n: p.value }), '#8ab8ff');
        break;
      case 'hp':
        pl.health.heal(p.value);
        spawnFloatingText(this.scene, pl.x, pl.y - 14, t('run.hp', { n: p.value }), '#ff8a8a');
        break;
      case 'potion':
        if (p.potion) this.drink(p.potion);
        break;
      case 'material':
        if (p.material) {
          this.ctx.onMaterial(p.material);
          const names = { iron: t('mat.iron'), wood: t('mat.wood'), shard: t('mat.shard') };
          spawnFloatingText(this.scene, pl.x, pl.y - 14, `+1 ${names[p.material]}`, '#d9c8a0');
        }
        break;
    }
    bus.emit('item:picked', { kind: p.kind, id: p.potion?.id ?? p.material ?? p.kind });
    p.destroy();
  }

  private drink(potion: PotionDef): void {
    const pl = this.ctx.player;
    pl.health.heal(potion.hp);
    pl.energy.restore(potion.energy);
    spawnFloatingText(
      this.scene,
      pl.x,
      pl.y - 14,
      potion.name,
      potion.hp > 0 ? '#ff8a8a' : '#8ab8ff',
    );
    bus.emit('item:picked', { kind: 'potion', id: potion.id });
  }

  /** Vezme zbraň do ruky; při plných slotech položí tu aktivní na zem. */
  private equip(weapon: WeaponDef): void {
    const pl = this.ctx.player;
    const dropped = pl.weapons.add(weapon);
    pl.refreshGun();
    spawnFloatingText(this.scene, pl.x, pl.y - 16, weapon.name, this.rarityColor(weapon));
    bus.emit('item:picked', { kind: 'weapon', id: weapon.id });
    if (dropped) this.spawnWeapon(dropped, pl.x, pl.y + 8);
  }
}

function costLabel(w: WeaponDef): string {
  return w.energyCost > 0 ? t('loot.energyCost', { n: w.energyCost }) : t('common.free');
}

function worldText(color: string): Phaser.Types.GameObjects.Text.TextStyle {
  return { fontFamily: 'monospace', fontSize: '7px', color, stroke: '#000000', strokeThickness: 2 };
}
