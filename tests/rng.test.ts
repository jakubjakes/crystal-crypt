import { describe, expect, it } from 'vitest';
import { Rng, hashSeed, mulberry32 } from '../src/core/rng';

describe('RNG', () => {
  it('stejný seed dává stejnou posloupnost', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 100; i++) expect(a()).toBe(b());
  });

  it('různé seedy dávají různé posloupnosti', () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });

  it('int() drží meze včetně', () => {
    const rng = new Rng(7);
    for (let i = 0; i < 1000; i++) {
      const v = rng.int(1, 3);
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(3);
    }
  });

  it('hashSeed je deterministický a závisí na pořadí', () => {
    expect(hashSeed(1, 2, 3)).toBe(hashSeed(1, 2, 3));
    expect(hashSeed(1, 2, 3)).not.toBe(hashSeed(3, 2, 1));
  });
});
