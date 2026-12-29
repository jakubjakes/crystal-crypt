import { describe, expect, it } from 'vitest';
import {
  bossHpMultiplier,
  depthInfo,
  eliteChance,
  enemyScaling,
  waveBudget,
} from '../src/core/Endless';
import { DataRegistry } from '../src/data/DataRegistry';

const reg = DataRegistry.load();
const c = reg.balance.endless;

describe('Nekonečný sestup', () => {
  it('hloubka → svět, úroveň, kolo a boss každou 5. úroveň', () => {
    expect(depthInfo(1, 5, 3)).toMatchObject({
      world: 1,
      level: 1,
      loop: 0,
      tier: 1,
      isBoss: false,
    });
    expect(depthInfo(5, 5, 3)).toMatchObject({ world: 1, level: 5, isBoss: true });
    expect(depthInfo(6, 5, 3)).toMatchObject({ world: 2, level: 1, tier: 2 });
    expect(depthInfo(15, 5, 3)).toMatchObject({
      world: 3,
      level: 5,
      loop: 0,
      tier: 3,
      isBoss: true,
    });
    // Po třetím světě se biomy opakují, ale obsah zůstává na nejvyšším tieru.
    expect(depthInfo(16, 5, 3)).toMatchObject({ world: 1, level: 1, loop: 1, tier: 3 });
    expect(depthInfo(47, 5, 3)).toMatchObject({ world: 1, level: 2, loop: 3 });
  });

  it('nepřátelé s hloubkou sílí (HP i poškození)', () => {
    expect(enemyScaling(1, c)).toEqual({ hpMul: 1, damageBonus: 0 });
    const d20 = enemyScaling(20, c);
    expect(d20.hpMul).toBeGreaterThan(2);
    expect(d20.damageBonus).toBe(1);
    expect(enemyScaling(50, c).hpMul).toBeGreaterThan(d20.hpMul);
  });

  it('bossové v dalších kolech mají víc HP, vlny větší rozpočet, víc elit (se stropem)', () => {
    expect(bossHpMultiplier(0, c)).toBe(1);
    expect(bossHpMultiplier(2, c)).toBeGreaterThan(bossHpMultiplier(1, c));
    expect(waveBudget([8, 12], 11, c)[0]).toBeGreaterThan(8);
    expect(eliteChance(1, c)).toBeCloseTo(c.eliteChanceBase);
    expect(eliteChance(1000, c)).toBe(c.eliteChanceMax);
  });

  it('každá hloubka má jinou mapu, i když se biom opakuje', async () => {
    const { generateLevel } = await import('../src/gen/LevelGenerator');
    const gen = (depth: number) => {
      const i = depthInfo(depth, 5, 3);
      return generateLevel({
        runSeed: 7,
        world: i.tier,
        level: i.level,
        depth,
        templates: reg.allRooms(),
        config: reg.balance.level,
      }).grid.toString();
    };
    expect(gen(1)).not.toBe(gen(16)); // stejný biom i úroveň ve světě, jiná hloubka
  });
});
