import { describe, expect, it } from 'vitest';
import {
  aimedWithLead,
  buildVolley,
  burst,
  delayedSplit,
  fan,
  ring,
  spiral,
} from '../src/ai/BulletPatterns';
import { findPath } from '../src/ai/Pathfinding';
import { StateMachine } from '../src/ai/StateMachine';
import { parseRoomGrid } from '../src/gen/TileGrid';

const TAU = Math.PI * 2;
const deg = (r: number) => (r * 180) / Math.PI;

describe('BulletPatterns', () => {
  it('ring: n střel rovnoměrně po 360°', () => {
    const r = ring(8, 5);
    expect(r).toHaveLength(8);
    r.forEach((b, i) => expect(b.angle).toBeCloseTo((i * TAU) / 8));
    expect(new Set(r.map((b) => b.speed))).toEqual(new Set([5]));
  });

  it('ring s posunem začíná ve směru offset', () => {
    expect(ring(4, 5, 1)[0]!.angle).toBeCloseTo(1);
  });

  it('fan: souměrný kolem míření, krajní úhly = ±polovina rozptylu', () => {
    const f = fan(3, 30, 0, 5);
    expect(f.map((b) => Math.round(deg(b.angle)))).toEqual([-15, 0, 15]);
    const f5 = fan(5, 40, Math.PI / 2, 5);
    expect(deg(f5[0]!.angle)).toBeCloseTo(70);
    expect(deg(f5[4]!.angle)).toBeCloseTo(110);
  });

  it('fan s jednou střelou míří přímo', () => {
    expect(fan(1, 90, 2, 5)).toEqual([{ angle: 2, speed: 5, delay: 0 }]);
  });

  it('spiral: ramena × salvy, každá salva pootočená a zpožděná', () => {
    const s = spiral(3, 10, 4, 0.2, 0, 4);
    expect(s).toHaveLength(12);
    expect(s[3]!.delay).toBeCloseTo(0.2);
    expect(deg(s[3]!.angle)).toBeCloseTo(10);
    expect(s.at(-1)!.delay).toBeCloseTo(0.6);
  });

  it('burst: stejný směr, rostoucí zpoždění', () => {
    const b = burst(3, 0.1, 1.5, 6);
    expect(b.map((x) => x.delay)).toEqual([0, 0.1, 0.2]);
    expect(new Set(b.map((x) => x.angle))).toEqual(new Set([1.5]));
  });

  it('delayedSplit nese parametry rozpadu', () => {
    expect(delayedSplit(0, 3, { after: 1, count: 8, speed: 4 })[0]!.split?.count).toBe(8);
  });

  it('aimedWithLead: střela se potká s pohybujícím se cílem', () => {
    const from = { x: 0, y: 0 };
    const target = { x: 10, y: 0 };
    const vel = { x: 0, y: 3 };
    const speed = 6;
    const a = aimedWithLead(from, target, vel, speed);
    // Simulace: najdi čas, kdy jsou střela a cíl nejblíž.
    let best = Infinity;
    for (let t = 0; t < 5; t += 0.001) {
      const bx = Math.cos(a) * speed * t;
      const by = Math.sin(a) * speed * t;
      best = Math.min(best, Math.hypot(bx - target.x - vel.x * t, by - target.y - vel.y * t));
    }
    expect(best).toBeLessThan(0.05);
  });

  it('aimedWithLead: stojící cíl => míří přímo', () => {
    expect(aimedWithLead({ x: 0, y: 0 }, { x: 0, y: 5 }, { x: 0, y: 0 }, 5)).toBeCloseTo(
      Math.PI / 2,
    );
  });

  it('buildVolley vybere vzor podle dat', () => {
    expect(buildVolley({ pattern: 'ring', count: 12, bulletSpeed: 4 }, 0)).toHaveLength(12);
    expect(
      buildVolley({ pattern: 'fan', count: 3, spreadDeg: 30, bulletSpeed: 5 }, 0),
    ).toHaveLength(3);
  });
});

describe('Pathfinding (A*)', () => {
  const room = parseRoomGrid([
    '#########',
    '#.......#',
    '#.#####.#',
    '#.#...#.#',
    '#.#.#.#.#',
    '#...#...#',
    '#########',
  ]);
  const b = { x0: 0, y0: 0, x1: 8, y1: 6 };

  it('najde cestu kolem zdí a každý krok je sousední a volný', () => {
    const path = findPath(room.grid, { x: 3, y: 3 }, { x: 5, y: 3 }, b);
    expect(path.at(-1)).toEqual({ x: 5, y: 3 });
    let prev = { x: 3, y: 3 };
    for (const p of path) {
      expect(Math.max(Math.abs(p.x - prev.x), Math.abs(p.y - prev.y))).toBe(1);
      expect(room.grid.isSolid(p.x, p.y)).toBe(false);
      prev = p;
    }
  });

  it('nedosažitelný cíl (zeď) => prázdná cesta', () => {
    expect(findPath(room.grid, { x: 1, y: 1 }, { x: 2, y: 2 }, b)).toEqual([]);
  });

  it('neřeže rohy sloupů', () => {
    const r = parseRoomGrid(['#####', '#...#', '#.#.#', '#...#', '#####']);
    const path = findPath(r.grid, { x: 1, y: 1 }, { x: 3, y: 3 }, { x0: 0, y0: 0, x1: 4, y1: 4 });
    expect(path.length).toBe(4); // musí obejít sloup: 1,1 → 2,1 → 3,1 → 3,2 → 3,3
  });
});

describe('StateMachine', () => {
  it('časovaný stav vyprší', () => {
    const sm = new StateMachine<'a' | 'b'>('a');
    sm.enter('b', 0.5);
    sm.tick(0.3);
    expect(sm.expired).toBe(false);
    sm.tick(0.3);
    expect(sm.expired).toBe(true);
  });
});
