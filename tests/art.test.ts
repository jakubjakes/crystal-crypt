import { describe, expect, it } from 'vitest';
import { shade, spriteSize, validateSprite } from '../src/art/PixelArt';
import { bossSprite, characterSprites, ENEMY_ART_IDS, enemySprite } from '../src/art/sprites';
import { ITEM_SPRITES } from '../src/art/itemArt';
import { OBJECTS } from '../src/art/objectArt';
import { WEAPON_ART_IDS, weaponSprite } from '../src/art/weaponArt';
import { weaponTexture } from '../src/ui/itemTexture';
import { DataRegistry } from '../src/data/DataRegistry';

const reg = DataRegistry.load();

describe('Pixel art', () => {
  it('každá postava ze hry má sprite (idle + běh) se správnými rozměry a paletou', () => {
    for (const c of reg.allCharacters()) {
      const s = characterSprites(c.id);
      expect(s, c.id).not.toBeNull();
      expect(validateSprite(`${c.id}.idle`, s!.idle)).toEqual([]);
      expect(validateSprite(`${c.id}.walk`, s!.walk)).toEqual([]);
    }
  });

  it('každý nepřítel ze hry má sprite bez chyb', () => {
    for (const e of reg.allEnemies()) {
      const s = enemySprite(e.id);
      expect(s, e.id).not.toBeNull();
      expect(validateSprite(e.id, s!)).toEqual([]);
    }
    expect(ENEMY_ART_IDS.length).toBe(reg.allEnemies().length);
  });

  it('každý boss má sprite bez chyb a je větší než běžný nepřítel', () => {
    for (const b of reg.allBosses()) {
      const s = bossSprite(b.id);
      expect(s, b.id).not.toBeNull();
      expect(validateSprite(b.id, s!)).toEqual([]);
      expect(s!.frames[0]!.length).toBeGreaterThan(40);
    }
  });

  it('každá zbraň má vlastní ikonu bez chyb', () => {
    const weapons = reg.allWeapons();
    for (const w of weapons) {
      const s = weaponSprite(w.id);
      expect(s, w.id).not.toBeNull();
      expect(validateSprite(w.id, s!)).toEqual([]);
    }
    expect(WEAPON_ART_IDS.length).toBe(weapons.length);
    expect(new Set(weapons.map(weaponTexture)).size).toBe(weapons.length);
    expect(new Set(weapons.map((w) => weaponSprite(w.id)!.frames[0]!.join('|'))).size).toBe(
      weapons.length,
    );
  });

  it('střely ze zbraní a bossů, lektvary a doplňky mají kresbu bez chyb', () => {
    for (const [key, s] of Object.entries(ITEM_SPRITES)) expect(validateSprite(key, s)).toEqual([]);
    for (const w of reg.allWeapons())
      if (w.projectile) expect(ITEM_SPRITES, w.id).toHaveProperty(w.projectile.sprite);
    for (const key of ['potion_hp', 'potion_energy', 'acc_ring', 'acc_amulet', 'fire_puddle'])
      expect(ITEM_SPRITES).toHaveProperty(key);
  });

  it('nepřátelské střely mají stejnou velikost zásahu jako dřív (šířka bez obrysu)', () => {
    const widths = Object.entries(ITEM_SPRITES)
      .filter(([k]) => k.startsWith('bullet_') && k !== 'bullet_player')
      .map(([k, s]) => [k, s.frames[0]![0]!.length - 2]);
    expect(Object.fromEntries(widths)).toEqual({
      bullet_enemy: 6,
      bullet_enemy_big: 12,
      bullet_fire: 10,
      bullet_seed: 8,
      bullet_arcane: 10,
    });
  });

  it('obchodník a objekty místností mají kresbu bez chyb, zeď má přesně jednu dlaždici', () => {
    for (const [key, s] of Object.entries(OBJECTS)) expect(validateSprite(key, s)).toEqual([]);
    expect(spriteSize(OBJECTS.wall!)).toEqual({ w: 16, h: 16 });
  });

  it('shade ztmaví i zesvětlí barvu', () => {
    expect(shade('#808080', 0.5)).toBe('#404040');
    expect(shade('#000000', 2)).toBe('#ffffff');
  });
});
