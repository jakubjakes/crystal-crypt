import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { DataRegistry } from '../src/data/DataRegistry';
import {
  emptyLoadout,
  equipAccessory,
  equippedIds,
  hasEffect,
  removeAccessory,
} from '../src/systems/Accessories';
import {
  bossChestWeights,
  pickItem,
  rarityWeightsFor,
  RARITY_ORDER,
  rollAccessory,
  rollWeapon,
  rollWeaponWithWeights,
} from '../src/systems/Loot';

const reg = DataRegistry.load();
const acc = (id: string) => reg.accessory(id);

describe('Zbraně', () => {
  const weapons = reg.allWeapons();

  it('je jich dost a pokrývají nové typy', () => {
    expect(weapons.length).toBeGreaterThanOrEqual(40);
    for (const cat of ['tome', 'wand', 'dagger', 'greatsword', 'blunt', 'thrown', 'special'])
      expect(
        weapons.some((w) => w.category === cat),
        cat,
      ).toBe(true);
  });

  it('každá rarita má zbraně, mýtické jsou aspoň 4', () => {
    for (const r of RARITY_ORDER)
      expect(
        weapons.some((w) => w.rarity === r),
        r,
      ).toBe(true);
    expect(weapons.filter((w) => w.rarity === 'red').length).toBeGreaterThanOrEqual(4);
  });

  it('zvláštní mechaniky mají smysluplná data', () => {
    for (const w of weapons) {
      if (w.orbit || w.zap || w.aura || w.homing || w.boomerangTiles)
        expect(w.projectile, w.id).toBeDefined();
      if (w.orbit) expect(w.projectile!.lifetime).toBeGreaterThanOrEqual(w.orbit.duration);
      if (w.melee?.wave || w.melee?.slam || w.melee?.windup) expect(w.melee).toBeDefined();
    }
    expect(weapons.some((w) => w.orbit)).toBe(true);
    expect(weapons.some((w) => w.aura && w.aura.pull > 0)).toBe(true);
    expect(weapons.some((w) => w.melee?.slam)).toBe(true);
    expect(weapons.some((w) => w.melee?.wave)).toBe(true);
  });

  it('běžný loot nikdy nedá mýtickou zbraň', () => {
    const rng = new Rng(1);
    for (let i = 0; i < 3000; i++)
      expect(rollWeapon(rng, weapons, reg.loot, 3)?.rarity).not.toBe('red');
  });

  it('bossova truhla: mýtické až od hloubky 10', () => {
    const early = bossChestWeights(reg.loot, 5);
    expect(early.red).toBe(0);
    expect(early.orange).toBe(
      reg.loot.bossChest.rarityWeights.orange + reg.loot.bossChest.rarityWeights.red,
    );
    const late = bossChestWeights(reg.loot, 10);
    expect(late.red).toBeGreaterThan(0);
    const rng = new Rng(4);
    let mythic = 0;
    for (let i = 0; i < 2000; i++)
      if (rollWeaponWithWeights(rng, weapons, late)?.rarity === 'red') mythic++;
    expect(mythic).toBeGreaterThan(0);
  });
});

describe('Doplňky', () => {
  it('rarity seřazené: legendární je oranžová, mýtická červená (nejvyšší)', () => {
    expect(RARITY_ORDER.at(-1)).toBe('red');
    expect(reg.loot.rarityNames.red).toBe('mythic');
    expect(reg.loot.rarityNames.orange).toBe('legendary');
  });

  it('prsteny: dva sloty, třetí nahradí ten slabší a ten spadne na zem', () => {
    let l = emptyLoadout();
    l = equipAccessory(l, acc('ring_vitality'), acc).loadout; // bílý
    l = equipAccessory(l, acc('ring_might'), acc).loadout; // modrý
    expect(l.rings).toEqual(['ring_vitality', 'ring_might']);
    const r = equipAccessory(l, acc('ring_thorns'), acc); // fialový
    expect(r.dropped).toBe('ring_vitality');
    expect(r.loadout.rings).toEqual(['ring_thorns', 'ring_might']);
  });

  it('amulet: jen jeden, starý spadne na zem', () => {
    let l = equipAccessory(emptyLoadout(), acc('amulet_guardian'), acc).loadout;
    const r = equipAccessory(l, acc('amulet_phoenix'), acc);
    expect(r.dropped).toBe('amulet_guardian');
    l = r.loadout;
    expect(equippedIds(l)).toEqual(['amulet_phoenix']);
    expect(hasEffect(l, 'phoenix', acc)?.id).toBe('amulet_phoenix');
    expect(hasEffect(removeAccessory(l, 'amulet_phoenix'), 'phoenix', acc)).toBeNull();
  });

  it('každý doplněk něco dělá (staty nebo efekt) a mýtické padají jen z bossů', () => {
    for (const a of reg.allAccessories())
      expect(a.modifiers.length + (a.effect ? 1 : 0) + (a.element ? 1 : 0), a.id).toBeGreaterThan(
        0,
      );
    const rng = new Rng(2);
    const normal = rarityWeightsFor(reg.loot, 3);
    for (let i = 0; i < 2000; i++)
      expect(rollAccessory(rng, reg.allAccessories(), normal)?.rarity).not.toBe('red');
    const boss = bossChestWeights(reg.loot, 12);
    const got = new Set(
      Array.from({ length: 2000 }, () => rollAccessory(rng, reg.allAccessories(), boss)?.rarity),
    );
    expect(got.has('red')).toBe(true);
  });

  it('nenabídne doplněk, který už máš', () => {
    const rng = new Rng(3);
    const all = reg.allAccessories();
    const except = all.filter((a) => a.id !== 'ring_haste').map((a) => a.id);
    for (let i = 0; i < 50; i++)
      expect(pickItem(rng, all, 'white', { excludeIds: except })?.id).toBe('ring_haste');
  });
});
