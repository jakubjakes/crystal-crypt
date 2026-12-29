import { describe, expect, it } from 'vitest';
import { DataRegistry } from '../src/data/DataRegistry';
import { generateLevel, isInsideRoom, type LevelLayout } from '../src/gen/LevelGenerator';
import { shortestPath } from '../src/gen/RoomGraph';
import type { TileGrid } from '../src/gen/TileGrid';

const reg = DataRegistry.load();
const gen = (runSeed: number, world = 1, level = 1): LevelLayout =>
  generateLevel({
    runSeed,
    world,
    level,
    depth: (world - 1) * 5 + level,
    templates: reg.allRooms(),
    config: reg.balance.level,
  });

/** Flood fill po podlaze – kam se dá dojít pěšky. */
function reachable(grid: TileGrid, from: { x: number; y: number }): Set<string> {
  const seen = new Set<string>([`${from.x},${from.y}`]);
  const stack = [from];
  while (stack.length > 0) {
    const c = stack.pop()!;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const n = { x: c.x + dx, y: c.y + dy };
      const k = `${n.x},${n.y}`;
      if (!seen.has(k) && !grid.isSolid(n.x, n.y)) {
        seen.add(k);
        stack.push(n);
      }
    }
  }
  return seen;
}

const SEEDS = Array.from({ length: 40 }, (_, i) => i * 7919 + 1);

describe('LevelGenerator', () => {
  it('stejný seed = stejná mapa', () => {
    const a = gen(12345);
    const b = gen(12345);
    expect(a.grid.toString()).toBe(b.grid.toString());
    expect(a.rooms).toEqual(b.rooms);
  });

  it('různé seedy / úrovně dávají různé mapy', () => {
    expect(gen(1).grid.toString()).not.toBe(gen(2).grid.toString());
    expect(gen(1, 1, 1).grid.toString()).not.toBe(gen(1, 1, 2).grid.toString());
  });

  it.each(SEEDS)('seed %i: ≥5 místností, hlavní cesta přes 2 bojové', (seed) => {
    const lvl = gen(seed);
    expect(lvl.rooms.length).toBeGreaterThanOrEqual(5);
    const entrance = lvl.rooms.find((r) => r.type === 'entrance')!;
    const portal = lvl.rooms.find((r) => r.type === 'portal')!;
    const path = shortestPath({ nodes: lvl.rooms, edges: lvl.edges }, entrance.id, portal.id);
    const middle = path.slice(1, -1).map((id) => lvl.rooms[id]!.type);
    expect(middle).toEqual(['combat', 'combat']);
    expect(lvl.rooms.filter((r) => r.type === 'chest')).toHaveLength(1);
    // start na okraji patra a nejvýš jedna křižovatka (místnost se 3+ chodbami)
    const g = reg.balance.level.gridSize - 1;
    expect([0, g].includes(entrance.cell.x) || [0, g].includes(entrance.cell.y)).toBe(true);
    const degree = (id: number) => lvl.edges.filter(([a, b]) => a === id || b === id).length;
    expect(lvl.rooms.filter((r) => degree(r.id) >= 3).length).toBeLessThanOrEqual(1);
    // obchod je garantovaný a nikdy na hlavní cestě
    const shops = lvl.rooms.filter((r) => r.type === 'shop');
    expect(shops).toHaveLength(1);
    expect(shops[0]!.mainPath).toBe(false);
  });

  it.each(SEEDS.slice(0, 10))('seed %i: úroveň x-5 vede přes 3 bojové místnosti', (seed) => {
    const lvl = gen(seed, 1, 5);
    const entrance = lvl.rooms.find((r) => r.type === 'entrance')!;
    const exit = lvl.rooms.find((r) => r.type === 'boss')!;
    const path = shortestPath({ nodes: lvl.rooms, edges: lvl.edges }, entrance.id, exit.id);
    expect(path.length - 2).toBe(3);
  });

  it.each(SEEDS)('seed %i: všechny místnosti jsou pěšky dosažitelné ze startu', (seed) => {
    const lvl = gen(seed);
    expect(lvl.grid.isSolid(lvl.playerSpawn.x, lvl.playerSpawn.y)).toBe(false);
    const reach = reachable(lvl.grid, lvl.playerSpawn);
    // (střed místnosti může být sloup, proto kontrolujeme dveře)
    for (const r of lvl.rooms) {
      expect(r.doors.length).toBeGreaterThan(0);
      for (const t of r.doors.flatMap((d) => d.tiles))
        expect(reach.has(`${t.x},${t.y}`)).toBe(true);
    }
  });

  it.each(SEEDS.slice(0, 10))(
    'seed %i: místnosti se nepřekrývají a dveře jsou v chodbě',
    (seed) => {
      const lvl = gen(seed);
      for (const a of lvl.rooms) {
        for (const b of lvl.rooms) {
          if (a === b) continue;
          const overlap =
            a.x0 < b.x0 + b.w && b.x0 < a.x0 + a.w && a.y0 < b.y0 + b.h && b.y0 < a.y0 + a.h;
          expect(overlap).toBe(false);
        }
        for (const d of a.doors) {
          expect(d.tiles).toHaveLength(reg.balance.level.corridorWidth);
          for (const t of d.tiles) {
            expect(lvl.grid.isSolid(t.x, t.y)).toBe(false);
            // dveře leží ve zdi (na okraji) místnosti, ne uvnitř
            expect(isInsideRoom(a, t.x, t.y, 0)).toBe(true);
            expect(isInsideRoom(a, t.x, t.y, 1)).toBe(false);
          }
        }
      }
    },
  );
});
