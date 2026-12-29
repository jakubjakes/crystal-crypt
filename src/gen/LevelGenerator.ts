import type { Vec2 } from '../core/math';
import { Rng, hashSeed, pickWeighted } from '../core/rng';
import type { Balance, RoomTemplate } from '../data/schemas';
import { generateRoomGraph, type RoomType } from './RoomGraph';
import { parseRoomGrid, Tile, TileGrid } from './TileGrid';

/**
 * Generátor úrovně (sekce 9):
 * 1) abstraktní graf místností (RoomGraph),
 * 2) rasterizace – každá buňka dostane šablonu z JSON vycentrovanou na střed buňky,
 * 3) rovné chodby široké 5 tilů mezi sousedy,
 * 4) seznam dveří pro každou místnost.
 * Vše je čistá funkce seedu => stejný seed = stejná mapa.
 */

export type Side = 'north' | 'south' | 'east' | 'west';

export interface RoomInstance {
  id: number;
  type: RoomType;
  cell: Vec2;
  mainPath: boolean;
  templateId: string;
  /** Levý horní roh a rozměry v tilech (včetně zdí). */
  x0: number;
  y0: number;
  w: number;
  h: number;
  /** Prostřední tile místnosti. */
  center: Vec2;
  /** Dveře: tily ve zdi místnosti, kde do ní ústí chodba. */
  doors: { side: Side; toRoom: number; tiles: Vec2[] }[];
}

export interface LevelLayout {
  seed: number;
  world: number;
  level: number;
  grid: TileGrid;
  rooms: RoomInstance[];
  edges: [number, number][];
  /** Start hráče v tilech. */
  playerSpawn: Vec2;
}

export interface LevelGenInput {
  runSeed: number;
  world: number;
  level: number;
  templates: readonly RoomTemplate[];
  config: Balance['level'];
  /** Hloubka sestupu – z ní je seed úrovně (svět a úroveň se v nekonečnu opakují). */
  depth: number;
}

/** Číslo proudu PRNG pro mapu – loot, AI apod. mají jiné, takže mapu neovlivní. */
export const RNG_STREAM_MAP = 1;

export function levelSeed(runSeed: number, depth: number): number {
  return hashSeed(runSeed, depth);
}

export function generateLevel(input: LevelGenInput): LevelLayout {
  const { config: cfg, world, level } = input;
  const seed = levelSeed(input.runSeed, input.depth);
  const rng = new Rng(hashSeed(seed, RNG_STREAM_MAP));

  const graph = generateRoomGraph(rng, {
    gridSize: cfg.gridSize,
    mainPathSteps: level === cfg.levelsPerWorld ? cfg.bossLevelMainPathSteps : cfg.mainPathSteps,
    branches: cfg.branches,
    guaranteedRooms: cfg.guaranteedRooms,
    optionalRooms: cfg.optionalRooms,
    maxAttempts: cfg.maxAttempts,
    level,
    bossLevel: level === cfg.levelsPerWorld,
  });

  const size = cfg.gridSize * cfg.cellSpacing;
  const grid = TileGrid.filled(size, size, Tile.Void);
  let playerSpawn: Vec2 | null = null;

  // --- Rasterizace šablon ---
  const rooms: RoomInstance[] = graph.nodes.map((node) => {
    const candidates = input.templates.filter((t) => t.type === node.type && t.minWorld <= world);
    const template = pickWeighted(rng, candidates);
    if (!template) throw new Error(`Žádná šablona pro typ '${node.type}' ve světě ${world}`);

    const [w, h] = template.size;
    const cx = node.cell.x * cfg.cellSpacing + Math.floor(cfg.cellSpacing / 2);
    const cy = node.cell.y * cfg.cellSpacing + Math.floor(cfg.cellSpacing / 2);
    const x0 = cx - (w - 1) / 2;
    const y0 = cy - (h - 1) / 2;

    const parsed = parseRoomGrid(template.grid);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) grid.set(x0 + x, y0 + y, parsed.grid.get(x, y));
    }
    if (node.type === 'entrance') {
      const p = parsed.playerSpawn ?? { x: (w - 1) / 2, y: (h - 1) / 2 };
      playerSpawn = { x: x0 + p.x, y: y0 + p.y };
    }

    return {
      id: node.id,
      type: node.type,
      cell: node.cell,
      mainPath: node.mainPath,
      templateId: template.id,
      x0,
      y0,
      w,
      h,
      center: { x: cx, y: cy },
      doors: [],
    };
  });

  // --- Chodby ---
  for (const [a, b] of graph.edges) carveCorridor(grid, rooms[a]!, rooms[b]!, cfg.corridorWidth);

  if (!playerSpawn) throw new Error('Úroveň nemá vstupní místnost');
  return { seed, world, level, grid, rooms, edges: graph.edges, playerSpawn };
}

/**
 * Vykope rovnou chodbu mezi dvěma sousedními místnostmi a do jejich zdí udělá otvor.
 * Otvor je přesně na prostředním řádku/sloupci místnosti (proto liché rozměry šablon).
 */
export function carveCorridor(
  grid: TileGrid,
  a: RoomInstance,
  b: RoomInstance,
  width: number,
): void {
  const half = Math.floor(width / 2);
  const horizontal = a.cell.y === b.cell.y;

  if (horizontal) {
    const [left, right] = a.cell.x < b.cell.x ? [a, b] : [b, a];
    const cy = left.center.y;
    const xStart = left.x0 + left.w - 1; // východní zeď levé místnosti
    const xEnd = right.x0; // západní zeď pravé místnosti
    for (let x = xStart; x <= xEnd; x++) {
      for (let d = -half; d <= half; d++) grid.set(x, cy + d, Tile.Floor);
      for (const d of [-half - 1, half + 1]) {
        if (grid.get(x, cy + d) === Tile.Void) grid.set(x, cy + d, Tile.Wall);
      }
    }
    const column = (x: number) => range(-half, half).map((d) => ({ x, y: cy + d }));
    left.doors.push({ side: 'east', toRoom: right.id, tiles: column(xStart) });
    right.doors.push({ side: 'west', toRoom: left.id, tiles: column(xEnd) });
  } else {
    const [top, bottom] = a.cell.y < b.cell.y ? [a, b] : [b, a];
    const cx = top.center.x;
    const yStart = top.y0 + top.h - 1;
    const yEnd = bottom.y0;
    for (let y = yStart; y <= yEnd; y++) {
      for (let d = -half; d <= half; d++) grid.set(cx + d, y, Tile.Floor);
      for (const d of [-half - 1, half + 1]) {
        if (grid.get(cx + d, y) === Tile.Void) grid.set(cx + d, y, Tile.Wall);
      }
    }
    const row = (y: number) => range(-half, half).map((d) => ({ x: cx + d, y }));
    top.doors.push({ side: 'south', toRoom: bottom.id, tiles: row(yStart) });
    bottom.doors.push({ side: 'north', toRoom: top.id, tiles: row(yEnd) });
  }
}

/** Je tile (v souřadnicích úrovně) uvnitř místnosti? `inset` = kolik tilů od zdi. */
export function isInsideRoom(room: RoomInstance, tx: number, ty: number, inset = 1): boolean {
  return (
    tx >= room.x0 + inset &&
    tx <= room.x0 + room.w - 1 - inset &&
    ty >= room.y0 + inset &&
    ty <= room.y0 + room.h - 1 - inset
  );
}

function range(from: number, to: number): number[] {
  const out: number[] = [];
  for (let i = from; i <= to; i++) out.push(i);
  return out;
}
