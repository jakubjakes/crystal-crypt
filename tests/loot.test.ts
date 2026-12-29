import { describe, expect, it } from 'vitest';
import { Wallet } from '../src/components/Wallet';
import { WeaponHolder } from '../src/components/WeaponHolder';
import { Rng } from '../src/core/rng';
import { DataRegistry } from '../src/data/DataRegistry';
import type { Rarity } from '../src/data/schemas';
import { findNearest } from '../src/systems/Interaction';
import {
  pickWeapon,
  rarityWeightsFor,
  rollChest,
  rollEnemyDrops,
  rollRarity,
  rollWeapon,
  shopPrice,
  weaponPrice,
} from '../src/systems/Loot';

const reg = DataRegistry.load();
const table = reg.loot;
const weapons = reg.allWeapons();

describe('Data zbraní', () => {
  it('aspoň 8 zbraní v aspoň 5 kategoriích', () => {
    expect(weapons.length).toBeGreaterThanOrEqual(8);
    expect(new Set(weapons.map((w) => w.category)).size).toBeGreaterThanOrEqual(5);
  });

  it('odstřelovačka odpovídá referenci (25 dmg / 9 energie / 50 % krit)', () => {
    const s = reg.weapon('needle_rifle');
    expect([s.damage, s.energyCost, s.critChance]).toEqual([25, 9, 50]);
  });
});

describe('Rarity', () => {
  it('rozložení odpovídá vahám světa 1', () => {
    const rng = new Rng(42);
    const w = rarityWeightsFor(table, 1);
    const counts: Record<string, number> = {};
    const N = 20_000;
    for (let i = 0; i < N; i++) {
      const r = rollRarity(rng, w);
      counts[r] = (counts[r] ?? 0) + 1;
    }
    const total = Object.values(w).reduce((a, b) => a + b, 0);
    for (const r of Object.keys(w) as Rarity[]) {
      expect((counts[r] ?? 0) / N).toBeCloseTo(w[r] / total, 1);
    }
    expect(counts.red).toBeUndefined();
  });

  it('svět mimo tabulku použije poslední řádek', () => {
    expect(rarityWeightsFor(table, 99)).toEqual(table.rarityWeightsByWorld.at(-1));
  });
});

describe('Výběr zbraně', () => {
  it('nikdy nevybere startovní zbraň (weight 0) ani červenou', () => {
    const rng = new Rng(1);
    for (let i = 0; i < 2000; i++) {
      const w = rollWeapon(rng, weapons, table, 3)!;
      expect(w.weight).toBeGreaterThan(0);
      expect(w.rarity).not.toBe('red');
    }
  });

  it('když chybí požadovaná rarita, vezme nižší', () => {
    // Červená ve hře není a nepovolíme ji => spadne na oranžovou.
    expect(pickWeapon(new Rng(1), weapons, 'red')?.rarity).toBe('orange');
  });

  it('excludeIds vynechá zbraně, které hráč už má', () => {
    const rng = new Rng(5);
    for (let i = 0; i < 300; i++) {
      expect(pickWeapon(rng, weapons, 'orange', { excludeIds: ['comet_staff'] })?.id).not.toBe(
        'comet_staff',
      );
    }
  });
});

describe('Truhla a dropy', () => {
  it('obsah truhly odpovídá vahám (mana, mince, lektvar, zbraň, doplněk)', () => {
    const rng = new Rng(9);
    const N = 20_000;
    const counts = { energy: 0, coins: 0, potion: 0, weapon: 0, accessory: 0 };
    for (let i = 0; i < N; i++) {
      const c = rollChest(rng, table);
      counts[c.kind]++;
      if (c.kind === 'energy') expect(c.orbs).toBeGreaterThanOrEqual(3);
    }
    const w = table.clearChest.weights;
    const sum = w.energy + w.coins + w.potion + w.weapon + w.accessory;
    for (const k of ['energy', 'coins', 'potion', 'weapon', 'accessory'] as const)
      expect(counts[k] / N).toBeCloseTo(w[k] / sum, 1);
    expect(counts.accessory).toBeGreaterThan(0);
  });

  it('nepřítel: mince v 60 % případů, orb energie dává 8', () => {
    const rng = new Rng(3);
    const enemy = reg.enemy('dust_crawler');
    const N = 10_000;
    let withCoins = 0;
    for (let i = 0; i < N; i++) {
      const d = rollEnemyDrops(rng, enemy, table);
      if (d.some((x) => x.kind === 'coin')) withCoins++;
      for (const x of d.filter((x) => x.kind === 'energy')) expect(x.value).toBe(8);
    }
    expect(withCoins / N).toBeCloseTo(0.6, 1);
  });

  it('buff může zvýšit šanci na orb energie (30 %)', () => {
    const rng = new Rng(4);
    const enemy = reg.enemy('dust_crawler');
    let orbs = 0;
    for (let i = 0; i < 10_000; i++) {
      if (rollEnemyDrops(rng, enemy, table, 0.3).some((x) => x.kind === 'energy')) orbs++;
    }
    expect(orbs / 10_000).toBeCloseTo(0.3, 1);
  });
});

describe('Obchod a peníze', () => {
  it('cena = rarita × koeficient světa', () => {
    expect(weaponPrice(reg.weapon('needle_rifle'), 1, table)).toBe(45);
    expect(weaponPrice(reg.weapon('needle_rifle'), 2, table)).toBe(68);
    expect(shopPrice(10, 3, table)).toBe(20);
  });

  it('Wallet: nákup jen když je dost zlata', () => {
    const w = new Wallet(10);
    expect(w.trySpend(15)).toBe(false);
    expect(w.trySpend(10)).toBe(true);
    expect(w.gold).toBe(0);
  });
});

describe('WeaponHolder.add', () => {
  it('volný slot přidá a vezme do ruky, plné sloty vymění aktivní', () => {
    const h = new WeaponHolder([reg.weapon('rusty_pistol')]);
    expect(h.add(reg.weapon('ember_staff'))).toBeNull();
    expect(h.active.id).toBe('ember_staff');
    expect(h.secondary?.id).toBe('rusty_pistol');
    const dropped = h.add(reg.weapon('needle_rifle'));
    expect(dropped?.id).toBe('ember_staff');
    expect(h.ids).toEqual(['rusty_pistol', 'needle_rifle']);
  });
});

describe('Interakce', () => {
  it('vybere nejbližší dostupný objekt v dosahu', () => {
    const items = [
      { x: 10, y: 0, available: true, n: 'a' },
      { x: 5, y: 0, available: false, n: 'b' },
      { x: 8, y: 0, available: true, n: 'c' },
      { x: 50, y: 0, available: true, n: 'd' },
    ];
    expect(findNearest({ x: 0, y: 0 }, items, 20)?.n).toBe('c');
    expect(findNearest({ x: 0, y: 0 }, items, 6)).toBeNull();
  });
});
