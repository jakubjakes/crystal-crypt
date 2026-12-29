import { describe, expect, it } from 'vitest';
import { selectTarget } from '../src/systems/AutoAim';

const always = () => true;
const opts = { range: 100, hysteresis: 0.15 };
const origin = { x: 0, y: 0 };

describe('AutoAim.selectTarget', () => {
  it('vybere nejbližšího nepřítele', () => {
    const t = selectTarget(
      origin,
      [
        { id: 1, x: 50, y: 0 },
        { id: 2, x: 20, y: 0 },
      ],
      null,
      opts,
      always,
    );
    expect(t?.id).toBe(2);
  });

  it('ignoruje cíle mimo dosah', () => {
    expect(selectTarget(origin, [{ id: 1, x: 150, y: 0 }], null, opts, always)).toBeNull();
  });

  it('ignoruje cíle za zdí', () => {
    const t = selectTarget(
      origin,
      [
        { id: 1, x: 10, y: 0 },
        { id: 2, x: 40, y: 0 },
      ],
      null,
      opts,
      (_from, to) => to.x !== 10, // nepřítel 1 je za zdí
    );
    expect(t?.id).toBe(2);
  });

  it('hystereze: drží současný cíl, když nový není aspoň o 15 % blíž', () => {
    const cands = [
      { id: 1, x: 50, y: 0 },
      { id: 2, x: 45, y: 0 }, // jen o 10 % blíž
    ];
    expect(selectTarget(origin, cands, 1, opts, always)?.id).toBe(1);
  });

  it('hystereze: přepne, když je nový cíl výrazně blíž', () => {
    const cands = [
      { id: 1, x: 50, y: 0 },
      { id: 2, x: 30, y: 0 }, // o 40 % blíž
    ];
    expect(selectTarget(origin, cands, 1, opts, always)?.id).toBe(2);
  });

  it('když současný cíl zmizí, vezme nejbližší', () => {
    expect(selectTarget(origin, [{ id: 3, x: 70, y: 0 }], 1, opts, always)?.id).toBe(3);
  });
});
