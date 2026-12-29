import { describe, expect, it } from 'vitest';
import { FixedStep } from '../src/core/FixedStep';
import { StatSystem } from '../src/core/StatSystem';
import { EventBus } from '../src/core/EventBus';
import { WeaponHolder } from '../src/components/WeaponHolder';
import { computeShots } from '../src/systems/Shooting';
import { Rng } from '../src/core/rng';
import { DataRegistry, defaultRawData } from '../src/data/DataRegistry';

describe('FixedStep', () => {
  it('rozdělí čas snímku na fixní kroky a zbytek si pamatuje', () => {
    const fs = new FixedStep(1 / 60);
    let n = 0;
    fs.advance(1 / 30 + 0.001, () => n++);
    expect(n).toBe(2);
    expect(fs.alpha).toBeGreaterThan(0);
  });

  it('stejná logika na 144 Hz i 60 Hz', () => {
    const count = (fps: number) => {
      const fs = new FixedStep(1 / 60);
      let n = 0;
      for (let i = 0; i < fps; i++) fs.advance(1 / fps, () => n++);
      return n;
    };
    expect(Math.abs(count(144) - count(60))).toBeLessThanOrEqual(1);
  });

  it('strop chrání před „spirálou smrti“', () => {
    const fs = new FixedStep(1 / 60, 0.25);
    let n = 0;
    fs.advance(10, () => n++);
    expect(n).toBe(15);
  });
});

describe('StatSystem', () => {
  it('(báze + add) × mul a odebrání podle zdroje', () => {
    const s = new StatSystem({ energy: 180 });
    s.addModifier({ stat: 'energy', op: 'add', value: 20, source: 'buff_a' });
    s.addModifier({ stat: 'energy', op: 'mul', value: 1.5, source: 'buff_b' });
    expect(s.get('energy')).toBe(300);
    s.removeBySource('buff_b');
    expect(s.get('energy')).toBe(200);
  });
});

describe('EventBus', () => {
  it('doručí událost a odhlášení funguje', () => {
    const bus = new EventBus<{ ping: { n: number } }>();
    const got: number[] = [];
    const off = bus.on('ping', (p) => got.push(p.n));
    bus.emit('ping', { n: 1 });
    off();
    bus.emit('ping', { n: 2 });
    expect(got).toEqual([1]);
  });
});

describe('Data + zbraně', () => {
  const reg = DataRegistry.load();

  it('všechna JSON data projdou validací', () => {
    expect(reg.character('paladin').stats.hp).toBe(7);
    expect(reg.enemy('dust_crawler').hp).toBe(8);
  });

  it('vadná data shodí načtení s čitelnou chybou', () => {
    const bad = { ...defaultRawData, enemies: [{ id: 'x', hp: -1 }] };
    expect(() => DataRegistry.load(bad)).toThrow(/enemies\.json/);
  });

  it('neexistující odkaz (startovní zbraň) shodí načtení', () => {
    const chars = structuredClone(defaultRawData.characters) as { startWeapon: string }[];
    chars[0]!.startWeapon = 'neexistuje';
    expect(() => DataRegistry.load({ ...defaultRawData, characters: chars })).toThrow(/neexistuje/);
  });

  it('startovní zbraň stojí 0 energie', () => {
    expect(reg.weapon(reg.character('paladin').startWeapon).energyCost).toBe(0);
  });

  it('computeShots: počet střel a rozptyl v mezích inaccuracy', () => {
    const base = reg.weapon('crystal_carbine');
    const w = { ...base, projectile: { ...base.projectile!, count: 6 } };
    const shots = computeShots(w, 0, 0, new Rng(3));
    expect(shots).toHaveLength(6);
    const half = (w.inaccuracy / 2) * (Math.PI / 180);
    for (const s of shots) expect(Math.abs(s.angle)).toBeLessThanOrEqual(half);
  });

  it('WeaponHolder: kadence a výměna', () => {
    const h = new WeaponHolder([reg.weapon('rusty_pistol'), reg.weapon('crystal_carbine')]);
    expect(h.ready).toBe(true);
    h.markFired();
    expect(h.ready).toBe(false);
    h.update(1 / h.active.fireRate);
    expect(h.ready).toBe(true);
    h.swap();
    expect(h.active.id).toBe('crystal_carbine');
    h.swap();
    expect(h.active.id).toBe('rusty_pistol');
  });
});
