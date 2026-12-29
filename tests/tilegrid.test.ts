import { describe, expect, it } from 'vitest';
import { parseRoomGrid } from '../src/gen/TileGrid';

const room = parseRoomGrid(['#######', '#.....#', '#..#..#', '#P...E#', '#######']);

describe('parseRoomGrid', () => {
  it('najde start hráče a spawny nepřátel', () => {
    expect(room.playerSpawn).toEqual({ x: 1, y: 3 });
    expect(room.enemySpawns).toEqual([{ x: 5, y: 3 }]);
    expect(room.grid.isSolid(3, 2)).toBe(true);
    expect(room.grid.isSolid(2, 2)).toBe(false);
  });

  it('mimo mřížku je vždy zeď', () => {
    expect(room.grid.isSolid(-1, 0)).toBe(true);
    expect(room.grid.isSolid(100, 100)).toBe(true);
  });

  it('odmítne neznámý znak a nestejně dlouhé řádky', () => {
    expect(() => parseRoomGrid(['#P?#'])).toThrow();
    expect(() => parseRoomGrid(['#P#', '##'])).toThrow();
  });
});

describe('TileGrid.hasLineOfSight', () => {
  const g = room.grid;
  it('volná přímka v řádku 3', () => {
    expect(g.hasLineOfSight({ x: 1.5, y: 3.5 }, { x: 5.5, y: 3.5 })).toBe(true);
  });

  it('sloup na [3,2] blokuje šikmý pohled přes něj', () => {
    expect(g.hasLineOfSight({ x: 1.5, y: 1.5 }, { x: 5.5, y: 1.5 })).toBe(true);
    expect(g.hasLineOfSight({ x: 1.5, y: 1.5 }, { x: 5.5, y: 2.5 })).toBe(false);
    expect(g.hasLineOfSight({ x: 2.5, y: 2.5 }, { x: 4.5, y: 2.5 })).toBe(false);
  });

  it('svislá a vodorovná úsečka v jedné buňce', () => {
    expect(g.hasLineOfSight({ x: 2.2, y: 1.2 }, { x: 2.8, y: 1.8 })).toBe(true);
  });
});
