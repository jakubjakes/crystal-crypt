import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { StatSystem } from '../src/core/StatSystem';
import { DataRegistry } from '../src/data/DataRegistry';
import { BuffSystem, rollBuffChoices, type BuffActions } from '../src/systems/BuffSystem';
import { computeShots } from '../src/systems/Shooting';

const reg = DataRegistry.load();
const buffs = reg.allBuffs();
const weights = reg.balance.run.buffRarityWeights;

function fakeActions() {
  const log: string[] = [];
  const actions: BuffActions = {
    spawnPickup: (t, n) => log.push(`pickup:${t}:${n}`),
    heal: (n) => log.push(`heal:${n}`),
    restoreEnergy: (f) => log.push(`energy:${f}`),
    restoreShield: (f) => log.push(`shield:${f}`),
  };
  return { log, actions };
}

describe('Data buffů', () => {
  it('aspoň 15 buffů ve všech 5 kategoriích, každý s popisem synergie', () => {
    expect(buffs.length).toBeGreaterThanOrEqual(15);
    expect(new Set(buffs.map((b) => b.category)).size).toBe(5);
    for (const b of buffs) expect(b.synergy.length).toBeGreaterThan(5);
  });
});

describe('Výběr buffu', () => {
  it('3 různé buffy, bez již získaných nestackovatelných', () => {
    const owned = ['vital_core', 'ricochet'];
    for (let seed = 0; seed < 100; seed++) {
      const c = rollBuffChoices(new Rng(seed), buffs, owned, 'mage', 3, weights);
      expect(c).toHaveLength(3);
      expect(new Set(c.map((b) => b.id)).size).toBe(3);
      for (const b of c) if (!b.stackable) expect(owned).not.toContain(b.id);
    }
  });

  it('Paladinovi se nenabízí Unbreakable (už ho má jako pasiv)', () => {
    for (let seed = 0; seed < 200; seed++) {
      const c = rollBuffChoices(new Rng(seed), buffs, [], 'paladin', 3, weights);
      expect(c.map((b) => b.id)).not.toContain('steady_shield');
    }
  });

  it('nestackovatelné se nenabídnou znovu, stackovatelné ano (nabídka nikdy nedojde)', () => {
    const all = buffs.map((b) => b.id);
    const c = rollBuffChoices(new Rng(1), buffs, all, 'mage', 3, weights);
    expect(c).toHaveLength(3);
    for (const b of c) expect(b.stackable).toBe(true);
  });

  it('stackovatelný buff se sčítá', () => {
    const stats = new StatSystem({ hp: 6, shield: 5 });
    const bs = new BuffSystem(stats, new Rng(1));
    bs.add(reg.buff('vital_core'));
    bs.add(reg.buff('vital_core'));
    bs.add(reg.buff('steel_skin'));
    expect(stats.get('hp')).toBe(10);
    expect(stats.get('shield')).toBe(6);
    expect(bs.count('vital_core')).toBe(2);
  });
});

describe('Buffy pro postavu', () => {
  it('buff jiné postavy se nenabídne, aspoň jeden „na míru“ ano', () => {
    for (let seed = 0; seed < 100; seed++) {
      const c = rollBuffChoices(new Rng(seed), buffs, [], 'necromancer', 3, weights);
      for (const b of c)
        expect(b.forCharacters.length === 0 || b.forCharacters.includes('necromancer')).toBe(true);
      expect(c.some((b) => b.forCharacters.includes('necromancer'))).toBe(true);
    }
  });

  it('každá postava má vlastní buffy a obecné buffy mají anglická „cool“ jména', () => {
    for (const ch of reg.balance.run.characters)
      expect(buffs.filter((b) => b.forCharacters.includes(ch)).length).toBeGreaterThanOrEqual(3);
    expect(reg.buff('bargain').name).toBe("Merchant's Favor");
  });
});

describe('BuffSystem', () => {
  it('modifikátory jdou přes StatSystem (žádná změna na místě)', () => {
    const stats = new StatSystem({ hp: 6, skillCooldown: 1, speed: 6.5 });
    const bs = new BuffSystem(stats, new Rng(1));
    bs.add(reg.buff('vital_core'));
    bs.add(reg.buff('ricochet'));
    bs.add(reg.buff('ricochet')); // nestackovatelný: podruhé nic
    expect(stats.get('hp')).toBe(8);
    expect(bs.count('ricochet')).toBe(1);
    expect(bs.buffs).toHaveLength(2);
  });

  it('trigger se šancí 30 % se spustí zhruba ve 30 % případů', () => {
    const bs = new BuffSystem(new StatSystem({}), new Rng(7));
    bs.add(reg.buff('mana_harvest'));
    const { log, actions } = fakeActions();
    for (let i = 0; i < 10_000; i++) bs.handle('enemy:killed', actions);
    expect(log.length / 10_000).toBeCloseTo(0.3, 1);
    expect(log[0]).toBe('pickup:energy:8');
  });

  it('trigger s cooldownem (Druhý dech) se spustí max. jednou za 20 s', () => {
    const bs = new BuffSystem(new StatSystem({}), new Rng(1));
    bs.add(reg.buff('second_wind'));
    const { log, actions } = fakeActions();
    bs.handle('shield:broken', actions);
    bs.handle('shield:broken', actions);
    expect(log).toEqual(['shield:0.5']);
    for (let i = 0; i < 20 * 60 + 1; i++) bs.update(1 / 60);
    bs.handle('shield:broken', actions);
    expect(log).toHaveLength(2);
  });

  it('trigger reaguje jen na svou událost', () => {
    const bs = new BuffSystem(new StatSystem({}), new Rng(1));
    bs.add(reg.buff('level_recharge'));
    const { log, actions } = fakeActions();
    bs.handle('enemy:killed', actions);
    bs.handle('level:started', actions);
    expect(log).toEqual(['energy:0.3']);
  });
});

describe('Buffy a střelba (synergie)', () => {
  const shotgun = reg.weapon('shard_scattergun');
  const pistol = reg.weapon('rusty_pistol');

  it('+2 střely jen pro brokovnice', () => {
    expect(computeShots(shotgun, 0, { extraPellets: 2 }, new Rng(1))).toHaveLength(7);
    expect(computeShots(pistol, 0, { extraPellets: 2 }, new Rng(1))).toHaveLength(1);
  });

  it('přesnost zmenší rozptyl, těžké náboje přidají poškození', () => {
    const half = ((shotgun.inaccuracy * 0.5) / 2) * (Math.PI / 180);
    for (const s of computeShots(shotgun, 0, { accuracy: 0.5, damageBonus: 1 }, new Rng(2))) {
      expect(Math.abs(s.angle)).toBeLessThanOrEqual(half + 1e-9);
      expect([3, 6]).toContain(s.damage);
    }
  });
});

describe('Světy', () => {
  it('každý svět má jméno a barvy', () => {
    expect([1, 2, 3].map((n) => reg.world(n).name)).toEqual([
      'Crystal Crypt',
      'Overgrown Ruins',
      'Blood Crypt',
    ]);
  });
});
