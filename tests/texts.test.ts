import { describe, expect, it } from 'vitest';
import { levelLabel } from '../src/core/RunState';
import { DataRegistry } from '../src/data/DataRegistry';
import { t } from '../src/i18n/i18n';
import { STRINGS } from '../src/i18n/strings';
import { defaultSave, loadSave, SAVE_VERSION } from '../src/meta/SaveSystem';

const reg = DataRegistry.load();
/** České znaky s diakritikou – ve hře (texty pro hráče) nesmí být. */
const CZECH = /[áčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ]/;

describe('Texty (jen angličtina)', () => {
  it('žádný text UI není prázdný ani česky', () => {
    for (const [k, v] of Object.entries(STRINGS)) {
      expect(v.trim().length, k).toBeGreaterThan(0);
      expect(CZECH.test(v), `${k}: ${v}`).toBe(false);
    }
  });

  it('texty v datech (zbraně, bossové, postavy, buffy…) jsou anglicky', () => {
    const texts: [string, string][] = [];
    const add = (where: string, ...vals: (string | undefined)[]) =>
      vals.forEach((v) => v && texts.push([where, v]));
    reg.allWeapons().forEach((w) => add(w.id, w.name));
    reg.allEnemies().forEach((e) => add(e.id, e.name));
    reg.allBosses().forEach((b) => add(b.id, b.name, b.title));
    reg.allBuffs().forEach((b) => add(b.id, b.name, b.description, b.synergy));
    reg.allAccessories().forEach((a) => add(a.id, a.name, a.description));
    reg.statues.statues.forEach((s) => add(s.id, s.name, s.description));
    reg.loot.potions.forEach((p) => add(p.id, p.name));
    reg.worlds.forEach((w) => add(`world ${w.id}`, w.name));
    Object.values(reg.loot.rarityNames).forEach((r) => add('rarity', r));
    for (const c of reg.allCharacters()) {
      add(
        c.id,
        c.name,
        c.description,
        c.skill.name,
        c.skill.description,
        c.skill2.name,
        c.skill2.description,
      );
      if (c.passive) add(c.id, c.passive.name, c.passive.description);
      c.upgrades.forEach((u) => add(`${c.id}.${u.id}`, u.name, u.description));
    }
    expect(texts.length).toBeGreaterThan(200);
    for (const [where, v] of texts) expect(CZECH.test(v), `${where}: ${v}`).toBe(false);
  });

  it('t() doplní parametry', () => {
    expect(t('depth.label', { n: 7 })).toBe('Depth 7');
    expect(levelLabel(3)).toBe('Depth 3');
    expect(reg.loot.rarityNames.red).toBe('mythic');
    expect(reg.loot.rarityNames.orange).toBe('legendary');
  });
});

describe('Save v9: bez nastavení jazyka', () => {
  const mem = (raw: string) => ({ getItem: () => raw, setItem: () => undefined });

  it('save v8 s jazykem se převede a nic jiného se neztratí', () => {
    const d = defaultSave();
    const v8 = {
      version: 8,
      data: { ...d, gems: 288, settings: { ...d.settings, autoAim: false, language: 'cs' } },
    };
    const r = loadSave(mem(JSON.stringify(v8)));
    expect(SAVE_VERSION).toBe(9);
    expect(r.status).toBe('ok');
    expect(r.data.gems).toBe(288);
    expect(r.data.settings.autoAim).toBe(false);
    expect('language' in r.data.settings).toBe(false);
  });

  it('i starý save v6 (ještě bez jazyka) projde všemi převody', () => {
    const d = defaultSave();
    const { achievements: _a, ...v6data } = d;
    const r = loadSave(mem(JSON.stringify({ version: 6, data: { ...v6data, gems: 5 } })));
    expect(r.status).toBe('ok');
    expect(r.data.gems).toBe(5);
    expect(r.data.achievements.unlocked).toEqual([]);
  });
});
