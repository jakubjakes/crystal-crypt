import { describe, expect, it } from 'vitest';
import { DataRegistry } from '../src/data/DataRegistry';
import { canCraft, craft, takeForgedWeapon } from '../src/meta/Forge';
import { bankRun, computeGems, type RunResult } from '../src/meta/RunRewards';
import {
  SAVE_KEY,
  SAVE_VERSION,
  defaultSave,
  loadSave,
  migrate,
  writeSave,
  type KeyValueStorage,
} from '../src/meta/SaveSystem';
import { applyUpgrades, buyUpgrade } from '../src/meta/Upgrades';

const reg = DataRegistry.load();
const memory = (
  init: Record<string, string> = {},
): KeyValueStorage & { map: Map<string, string> } => {
  const map = new Map(Object.entries(init));
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
};

describe('SaveSystem', () => {
  it('nový hráč dostane výchozí save', () => {
    const r = loadSave(memory());
    expect(r.status).toBe('new');
    expect(r.data.gems).toBe(0);
  });

  it('uloží {version, data} a znovu načte totéž', () => {
    const st = memory();
    const d = defaultSave();
    d.gems = 123;
    d.upgrades.warden = ['hp'];
    writeSave(st, d);
    expect(JSON.parse(st.map.get(SAVE_KEY)!).version).toBe(SAVE_VERSION);
    const r = loadSave(st);
    expect(r.status).toBe('ok');
    expect(r.data).toEqual(d);
  });

  it('migrace v2 → v3 doplní výchozí nastavení a zbytek nechá', () => {
    const { settings: _s, profile: _p, ...v2 } = defaultSave();
    const { data, from } = migrate({ version: 2, data: { ...v2, gems: 42 } });
    expect(from).toBe(2);
    expect(data.gems).toBe(42);
    expect(data.settings.damageNumbers).toBe('normal');
    expect(data.profile.name).toBe(''); // a hned dál v3 → v4
    expect(data.settings.musicVolume).toBe(0.6); // a v4 → v5
  });

  it('migrace v1 → v3: úrovně statů na id vylepšení, doplní nové sekce', () => {
    const v1 = {
      version: 1,
      data: {
        gems: 777,
        upgrades: { warden: { hp: 1, shield: 0, skillCooldown: 1 } },
        stats: { runs: 4, wins: 1, kills: 90 },
      },
    };
    const { data, from } = migrate(v1);
    expect(from).toBe(1);
    expect(data.gems).toBe(777);
    expect(data.upgrades.warden).toEqual(['hp', 'cooldown']);
    expect(data.stats.runs).toBe(4);
    expect(data.forge.slot).toBeNull();
    expect(data.materials).toEqual({ iron: 0, wood: 0, shard: 0 });
  });

  it('načtení v1 ze storage vrátí převedená data', () => {
    const st = memory({ [SAVE_KEY]: JSON.stringify({ version: 1, data: { gems: 5 } }) });
    const r = loadSave(st);
    expect(r.status).toBe('ok');
    expect(r.status === 'ok' && r.migratedFrom).toBe(1);
    expect(r.data.gems).toBe(5);
  });

  it('poškozený save se zálohuje a začne se znovu', () => {
    const st = memory({ [SAVE_KEY]: '{tohle není json' });
    const r = loadSave(st);
    expect(r.status).toBe('corrupt');
    expect(st.map.get(`${SAVE_KEY}.corrupt`)).toBe('{tohle není json');
  });

  it('starší záloha poškozeného savu se nikdy nepřepíše', () => {
    const st = memory({
      [SAVE_KEY]: '{druhý pokus',
      [`${SAVE_KEY}.corrupt`]: 'PŮVODNÍ CENNÝ SAVE',
    });
    expect(loadSave(st).status).toBe('corrupt');
    expect(st.map.get(`${SAVE_KEY}.corrupt`)).toBe('PŮVODNÍ CENNÝ SAVE');
    expect(st.map.get(`${SAVE_KEY}.corrupt.2`)).toBe('{druhý pokus');
  });

  it('save z novější verze hry se nepřepíše', () => {
    const st = memory({ [SAVE_KEY]: JSON.stringify({ version: 99, data: {} }) });
    expect(loadSave(st).status).toBe('tooNew');
  });
});

describe('Vylepšení postav', () => {
  it('ceny podle reference: 500 / 1000 / 1500 / 2000 / 2500', () => {
    expect(reg.character('paladin').upgrades.map((u) => u.cost)).toEqual([
      500, 1000, 1500, 2000, 2500,
    ]);
  });

  it('koupě jen s dostatkem gemů a jen jednou', () => {
    const s = defaultSave();
    const up = reg.character('paladin').upgrades[0]!;
    expect(buyUpgrade(s, 'paladin', up)).toBe('noGems');
    s.gems = 600;
    expect(buyUpgrade(s, 'paladin', up)).toBe('ok');
    expect(s.gems).toBe(100);
    expect(buyUpgrade(s, 'paladin', up)).toBe('owned');
  });

  it('applyUpgrades: modifikátory a úprava skillu', () => {
    const w = applyUpgrades(reg.character('paladin'), ['hp', 'cooldown', 'skill']);
    expect(w.modifiers.map((m) => `${m.stat}${m.op}${m.value}`)).toEqual([
      'hpadd1',
      'skillCooldownmul0.85',
    ]);
    expect(w.character.skill.duration).toBe(3.5);
    expect(w.passiveActive).toBe(true);
    const n = applyUpgrades(reg.character('necromancer'), ['army']);
    expect(n.modifiers).toEqual([
      { stat: 'maxMinions', op: 'add', value: 1, source: 'upgrade:army' },
    ]);
  });
});

describe('Kovárna', () => {
  const recipe = reg.recipes[0]!;
  it('potřebuje materiály i gemy a volný slot', () => {
    const s = defaultSave();
    expect(canCraft(s, recipe)).toBe('noMaterials');
    s.materials = { iron: 9, wood: 9, shard: 9 };
    expect(canCraft(s, recipe)).toBe('noGems');
    s.gems = 1000;
    expect(craft(s, recipe)).toBe('ok');
    expect(s.forge.slot).toBe(recipe.weaponId);
    expect(s.materials.iron).toBe(9 - recipe.materials.iron);
    expect(canCraft(s, recipe)).toBe('slotFull');
    expect(takeForgedWeapon(s)).toBe(recipe.weaponId);
    expect(s.forge.slot).toBeNull();
  });
});

describe('Odměny za běh', () => {
  const m = reg.balance.meta;
  const base: RunResult = {
    depth: 1,
    bossesKilled: 0,
    kills: 0,
    materials: { iron: 0, wood: 0, shard: 0 },
    weaponsSeen: [],
    enemiesSeen: [],
  };

  it('smrt v 1-1 bez zabití = 0 gemů, víc postupu = víc gemů', () => {
    expect(computeGems(base, m)).toBe(0);
    const mid = computeGems({ ...base, depth: 6, bossesKilled: 1, kills: 45 }, m);
    expect(mid).toBe(5 * m.gemsPerLevel + m.gemsPerBoss + 4);
  });

  it('bankRun připíše gemy, materiály, statistiky a galerii', () => {
    const s = defaultSave();
    const g = bankRun(
      s,
      {
        ...base,
        depth: 3,
        kills: 20,
        materials: { iron: 1, wood: 0, shard: 2 },
        weaponsSeen: ['ember_staff'],
        enemiesSeen: ['dust_crawler'],
      },
      m,
    );
    expect(s.gems).toBe(g);
    expect(s.materials.shard).toBe(2);
    expect(s.stats).toMatchObject({ runs: 1, kills: 20, bestDepth: 3 });
    bankRun(s, { ...base, weaponsSeen: ['ember_staff'] }, m);
    expect(s.discovered.weapons).toEqual(['ember_staff']);
  });
});
