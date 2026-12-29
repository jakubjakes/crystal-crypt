import { describe, expect, it } from 'vitest';
import { CumulativeNumbers } from '../src/systems/CumulativeNumbers';
import { Trauma } from '../src/systems/Trauma';

describe('Trauma (screen shake)', () => {
  it('síla otřesu = trauma², malé otřesy jsou jemné', () => {
    const t = new Trauma();
    t.add(0.3);
    expect(t.shake).toBeCloseTo(0.09);
    t.add(0.5);
    expect(t.shake).toBeCloseTo(0.64);
  });

  it('trauma je max. 1 a opadá 1,5 za sekundu', () => {
    const t = new Trauma();
    t.add(5);
    expect(t.trauma).toBe(1);
    t.update(0.5);
    expect(t.trauma).toBeCloseTo(0.25);
    t.update(1);
    expect(t.trauma).toBe(0);
  });
});

describe('Kumulativní čísla poškození', () => {
  it('zásahy do stejného cíle v okně 0,6 s se sčítají', () => {
    const c = new CumulativeNumbers(0.6);
    expect(c.add(1, 3, false, 0)).toEqual({ total: 3, isNew: true, crit: false });
    expect(c.add(1, 3, true, 0.3)).toEqual({ total: 6, isNew: false, crit: true });
    expect(c.add(2, 5, false, 0.3).isNew).toBe(true); // jiný cíl
    expect(c.add(1, 2, false, 2).isNew).toBe(true); // po okně začne znovu
  });
});

describe('Hudba', () => {
  it('úrovně střídají skladby podle hloubky', async () => {
    const { levelTrack } = await import('../src/systems/MusicSystem');
    const levels = ['a', 'b'];
    expect([1, 2, 3, 4].map((d) => levelTrack(d, levels))).toEqual(['a', 'b', 'a', 'b']);
  });

  it('všechny skladby mají soubor v public/music a autora s licencí', async () => {
    const { DataRegistry } = await import('../src/data/DataRegistry');
    // Seznam souborů v public/music zjistí Vite (bez Node API).
    const files = Object.keys(import.meta.glob('../public/music/*.ogg')).map((f) =>
      f.replace('../public/', ''),
    );
    const reg = DataRegistry.load();
    for (const t of reg.music.tracks) {
      expect(files, t.file).toContain(t.file);
      expect(t.credit.license).toBe('CC0');
    }
  });
});
