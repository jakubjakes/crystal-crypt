import { describe, expect, it } from 'vitest';
import { dailyCharacter, dailySeed, dayKey } from '../src/core/Daily';
import { rollAffixes } from '../src/core/Endless';
import { Rng } from '../src/core/rng';
import { DataRegistry } from '../src/data/DataRegistry';
import {
  ACHIEVEMENTS,
  applyUnlocks,
  evaluate,
  LOCKED_ITEMS,
  unlockedItems,
} from '../src/meta/Achievements';
import { pickItem } from '../src/systems/Loot';

const reg = DataRegistry.load();
const bossIds = reg.allBosses().map((b) => b.id);

describe('Denní výzva', () => {
  it('stejný den = stejný seed a postava, jiný den = jiný seed', () => {
    const day = dayKey(new Date('2026-12-21T23:30:00Z'));
    expect(day).toBe('2026-12-21');
    expect(dailySeed(day)).toBe(dailySeed('2026-12-21'));
    expect(dailySeed(day)).not.toBe(dailySeed('2026-12-22'));
    const chars = reg.balance.run.characters;
    expect(chars).toContain(dailyCharacter(day, chars));
    const seen = new Set(
      Array.from({ length: 30 }, (_, i) =>
        dailyCharacter(`2027-01-${String(i + 1).padStart(2, '0')}`, chars),
      ),
    );
    expect(seen.size).toBeGreaterThan(2); // postava se střídá
  });
});

describe('Vlastnosti nepřátel', () => {
  it('do hloubky 3 nic, elity od 4 vždy jednu, od 15 dvě různé', () => {
    const rng = new Rng(1);
    expect(rollAffixes(rng, 3, true)).toEqual([]);
    expect(rollAffixes(rng, 4, true)).toHaveLength(1);
    for (let i = 0; i < 50; i++) {
      const a = rollAffixes(rng, 20, true);
      expect(a).toHaveLength(2);
      expect(new Set(a).size).toBe(2);
    }
  });

  it('běžní nepřátelé je mají častěji v hloubce', () => {
    const rate = (depth: number) => {
      const rng = new Rng(5);
      let n = 0;
      for (let i = 0; i < 2000; i++) n += rollAffixes(rng, depth, false).length;
      return n / 2000;
    };
    expect(rate(5)).toBeLessThan(rate(12));
    expect(rate(40)).toBeCloseTo(0.5, 1);
  });
});

describe('Úspěchy', () => {
  const none = { unlocked: [], bossesDefeated: [] };

  it('každý úspěch má odměnu a texty', async () => {
    const { STRINGS } = await import('../src/i18n/strings');
    for (const a of ACHIEVEMENTS) {
      expect(a.reward.gems || a.reward.unlock, a.id).toBeTruthy();
      expect(STRINGS[`ach.${a.id}.name` as keyof typeof STRINGS], a.id).toBeTruthy();
      expect(STRINGS[`ach.${a.id}.desc` as keyof typeof STRINGS], a.id).toBeTruthy();
    }
    // Odemykané věci opravdu existují.
    for (const id of LOCKED_ITEMS)
      expect(
        reg.allWeapons().some((w) => w.id === id) || reg.allAccessories().some((x) => x.id === id),
        id,
      ).toBe(true);
  });

  it('boss: první trofej, drakobijce, nedotknutelný, lovec legend', () => {
    expect(
      evaluate({ kind: 'bossKilled', bossId: 'ember_dragon', hitless: true }, none, bossIds).sort(),
    ).toEqual(['dragon_slayer', 'first_boss', 'untouchable'].sort());
    const almost = {
      unlocked: ['first_boss'],
      bossesDefeated: bossIds.filter((id) => id !== 'archmage'),
    };
    expect(
      evaluate({ kind: 'bossKilled', bossId: 'archmage', hitless: false }, almost, bossIds),
    ).toEqual(['all_bosses']);
  });

  it('získaný úspěch se znovu nevrací', () => {
    expect(
      evaluate(
        { kind: 'depth', depth: 30, daily: false },
        { unlocked: ['depth_10'], bossesDefeated: [] },
        bossIds,
      ),
    ).toEqual(['depth_25']);
    expect(evaluate({ kind: 'depth', depth: 6, daily: true }, none, bossIds)).toEqual(['daily']);
  });

  it('zamčené věci nepadají, po odemčení ano', () => {
    const items = reg.allWeapons().map((w) => ({ ...w }));
    applyUnlocks(items, []);
    const starfall = items.find((w) => w.id === 'myth_starfall')!;
    expect(starfall.weight).toBe(0);
    const rng = new Rng(1);
    for (let i = 0; i < 500; i++)
      expect(pickItem(rng, items, 'red', { allowRed: true })?.id).not.toBe('myth_starfall');
    applyUnlocks(items, ['depth_10']);
    expect(starfall.weight).toBeGreaterThan(0);
    expect(unlockedItems(['depth_10'])).toEqual(new Set(['myth_starfall']));
  });
});
