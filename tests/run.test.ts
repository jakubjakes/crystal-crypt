import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { MinimapState } from '../src/gen/Minimap';
import { planWaves, wavePoints } from '../src/systems/Spawner';

describe('planWaves', () => {
  const pool = [{ id: 'weak', points: 1 }];

  it('utratí rozpočet a dodrží počet vln', () => {
    for (let seed = 0; seed < 50; seed++) {
      const waves = planWaves(new Rng(seed), { budget: [8, 12], waves: [1, 3] }, pool);
      const total = wavePoints(waves, pool);
      expect(total).toBeGreaterThanOrEqual(8);
      expect(total).toBeLessThanOrEqual(12);
      expect(waves.length).toBeGreaterThanOrEqual(1);
      expect(waves.length).toBeLessThanOrEqual(3);
      for (const w of waves) expect(w.length).toBeGreaterThan(0);
    }
  });

  it('elitní nepřítel stojí 3 body a rozpočet se nepřekročí', () => {
    let elites = 0;
    for (let seed = 0; seed < 200; seed++) {
      const waves = planWaves(
        new Rng(seed),
        { budget: [10, 10], waves: [2, 2], eliteChance: 0.3 },
        pool,
      );
      elites += waves.flat().filter((e) => e.elite).length;
      expect(wavePoints(waves, pool)).toBe(10);
    }
    expect(elites).toBeGreaterThan(0);
  });

  it('dražší nepřátelé se do rozpočtu vejdou', () => {
    const waves = planWaves(new Rng(1), { budget: [5, 5], waves: [1, 1] }, [
      { id: 'big', points: 3 },
    ]);
    expect(waves.flat()).toEqual([{ id: 'big', elite: false }]);
  });
});

describe('MinimapState', () => {
  const rooms = [
    { id: 0, type: 'entrance' as const, cell: { x: 0, y: 0 } },
    { id: 1, type: 'combat' as const, cell: { x: 1, y: 0 } },
    { id: 2, type: 'portal' as const, cell: { x: 2, y: 0 } },
  ];
  const edges: [number, number][] = [
    [0, 1],
    [1, 2],
  ];

  it('objevená místnost je vidět, sousedé jako obrys, zbytek skrytý', () => {
    const m = new MinimapState(rooms, edges);
    m.enter(0);
    const v = m.view();
    expect(v.rooms.map((r) => r.visibility)).toEqual(['discovered', 'outline', 'hidden']);
    expect(v.edges).toEqual([[0, 1]]);
    expect(v.rooms[0]!.current).toBe(true);
  });

  it('vyčištěná místnost se označí', () => {
    const m = new MinimapState(rooms, edges);
    m.enter(1);
    m.markCleared(1);
    expect(m.view().rooms[1]!.visibility).toBe('cleared');
  });
});
