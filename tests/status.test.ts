import { describe, expect, it } from 'vitest';
import {
  STATUS_RULES,
  Statuses,
  synergiesFrom,
  type ApplyOptions,
} from '../src/systems/StatusEffects';

const base: ApplyOptions = { synergies: new Set(), durationMul: 1, canFreeze: true };
const run = (s: Statuses, seconds: number) => {
  const total = { burn: 0, poison: 0 };
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    const d = s.tick(1 / 60);
    total.burn += d.burn;
    total.poison += d.poison;
  }
  return total;
};

describe('Elementy', () => {
  it('hoření dává poškození každých 0,5 s po 3 s', () => {
    const s = new Statuses(2);
    s.apply('fire', base);
    expect(run(s, 3.5).burn).toBe(12); // 6 tiků × 2
    expect(s.active).toEqual([]);
  });

  it('jed se sčítá do max. 5 stacků (se synergií 8)', () => {
    const s = new Statuses();
    for (let i = 0; i < 9; i++) s.apply('poison', base);
    expect(s.poison).toBe(STATUS_RULES.poisonMaxStacks);
    const syn = new Statuses();
    for (let i = 0; i < 9; i++) syn.apply('poison', { ...base, synergies: new Set(['poison']) });
    expect(syn.poison).toBe(8);
    expect(run(s, 1.01).poison).toBe(5);
  });

  it('třetí mráz zmrazí (se synergií druhý), bosse ne', () => {
    const s = new Statuses();
    expect(s.apply('ice', base)).toEqual([]);
    expect(s.speedMul).toBe(0.5);
    s.apply('ice', base);
    expect(s.apply('ice', base)).toEqual([{ kind: 'freeze', seconds: 1.2 }]);
    expect(s.speedMul).toBe(0);
    const syn = new Statuses();
    syn.apply('ice', { ...base, synergies: new Set(['ice']) });
    expect(syn.apply('ice', { ...base, synergies: new Set(['ice']) })[0]?.kind).toBe('freeze');
    const boss = new Statuses();
    for (let i = 0; i < 5; i++)
      expect(boss.apply('ice', { ...base, canFreeze: false })).toEqual([]);
  });

  it('kombo oheň + jed = toxická exploze podle stacků', () => {
    const s = new Statuses();
    for (let i = 0; i < 3; i++) s.apply('poison', base);
    expect(s.apply('fire', base)).toEqual([{ kind: 'combo', combo: 'toxicBlast', power: 3 }]);
    expect(s.poison).toBe(0);
    expect(s.burn).toBeGreaterThan(0);
  });

  it('kombo elektřina + zmražený = roztříštění, jinak výboj', () => {
    const s = new Statuses();
    expect(s.apply('shock', base)).toEqual([{ kind: 'arc', jumps: 1 }]);
    for (let i = 0; i < 3; i++) s.apply('ice', base);
    expect(s.apply('shock', base)).toEqual([{ kind: 'combo', combo: 'shatter', power: 1 }]);
    expect(s.frozen).toBe(0);
  });

  it('oheň a mráz se vyruší v páru', () => {
    const s = new Statuses();
    s.apply('ice', base);
    expect(s.apply('fire', base)[0]).toMatchObject({ combo: 'steam' });
    expect(s.burn).toBe(0);
    expect(s.chill).toBe(0);
  });

  it('synergie od dvou věcí stejného elementu', () => {
    expect([...synergiesFrom(['fire', 'ice', 'fire', null])]).toEqual(['fire']);
    expect(synergiesFrom(['fire', 'ice']).size).toBe(0);
  });
});
