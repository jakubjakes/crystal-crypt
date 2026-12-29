import type { Vec2 } from '../core/math';

/** Typy dlaždic v mřížce místnosti. */
export const Tile = {
  Floor: 0,
  Wall: 1,
  /** Prázdno mimo místnosti a chodby (nekreslí se, je neprůchodné). */
  Void: 2,
} as const;
export type TileId = (typeof Tile)[keyof typeof Tile];

/** Mřížka místnosti (1 buňka = 1 tile). Souřadnice jsou v tilech, ne v pixelech. */
export class TileGrid {
  constructor(
    readonly width: number,
    readonly height: number,
    private readonly cells: TileId[],
  ) {}

  get(x: number, y: number): TileId {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return Tile.Wall;
    return this.cells[y * this.width + x] ?? Tile.Wall;
  }

  set(x: number, y: number, tile: TileId): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    this.cells[y * this.width + x] = tile;
  }

  isSolid(x: number, y: number): boolean {
    return this.get(x, y) !== Tile.Floor;
  }

  /** Vytvoří mřížku vyplněnou jedním typem dlaždice. */
  static filled(width: number, height: number, tile: TileId): TileGrid {
    return new TileGrid(width, height, new Array<TileId>(width * height).fill(tile));
  }

  /** Kompaktní textová podoba (pro testy determinismu a ladění). */
  toString(): string {
    const ch = ['.', '#', ' '];
    return this.toRows()
      .map((row) => row.map((t) => ch[t]).join(''))
      .join('\n');
  }

  /** Řádky pro Phaser tilemapu (2D pole indexů). */
  toRows(): number[][] {
    const rows: number[][] = [];
    for (let y = 0; y < this.height; y++) {
      rows.push(this.cells.slice(y * this.width, (y + 1) * this.width));
    }
    return rows;
  }

  /**
   * Přímá viditelnost mezi dvěma body (v tilech) – průchod mřížkou algoritmem
   * Amanatides & Woo (DDA). Projde všechny buňky, kterými úsečka vede, a když
   * narazí na zeď, vrátí false.
   */
  hasLineOfSight(a: Vec2, b: Vec2): boolean {
    let x = Math.floor(a.x);
    let y = Math.floor(a.y);
    const endX = Math.floor(b.x);
    const endY = Math.floor(b.y);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const stepX = Math.sign(dx);
    const stepY = Math.sign(dy);
    // Jak velký kus parametru t (0–1) odpovídá posunu o jednu buňku v ose.
    const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
    const tDeltaY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
    // Kdy úsečka poprvé překročí hranici buňky v ose.
    let tMaxX = dx > 0 ? (x + 1 - a.x) * tDeltaX : dx < 0 ? (a.x - x) * tDeltaX : Infinity;
    let tMaxY = dy > 0 ? (y + 1 - a.y) * tDeltaY : dy < 0 ? (a.y - y) * tDeltaY : Infinity;

    for (let guard = 0; guard < 10_000; guard++) {
      if (this.isSolid(x, y)) return false;
      if (x === endX && y === endY) return true;
      if (tMaxX < tMaxY) {
        tMaxX += tDeltaX;
        x += stepX;
      } else {
        tMaxY += tDeltaY;
        y += stepY;
      }
    }
    return false;
  }
}

export interface ParsedRoom {
  grid: TileGrid;
  /** Jen vstupní místnost má 'P'. */
  playerSpawn: Vec2 | null;
  enemySpawns: Vec2[];
}

/**
 * Převede ASCII šablonu místnosti na mřížku.
 * Legenda: '#' zeď, 'o' sloup (zeď), '.' podlaha, 'P' start hráče, 'E' spawn nepřítele.
 */
export function parseRoomGrid(rows: readonly string[]): ParsedRoom {
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  const cells: TileId[] = [];
  let playerSpawn: Vec2 | null = null;
  const enemySpawns: Vec2[] = [];

  rows.forEach((row, y) => {
    if (row.length !== width) throw new Error(`Řádek ${y} má délku ${row.length}, čekáno ${width}`);
    [...row].forEach((ch, x) => {
      switch (ch) {
        case '#':
        case 'o':
          cells.push(Tile.Wall);
          break;
        case '.':
          cells.push(Tile.Floor);
          break;
        case 'P':
          cells.push(Tile.Floor);
          playerSpawn = { x, y };
          break;
        case 'E':
          cells.push(Tile.Floor);
          enemySpawns.push({ x, y });
          break;
        default:
          throw new Error(`Neznámý znak '${ch}' na [${x}, ${y}]`);
      }
    });
  });

  return { grid: new TileGrid(width, height, cells), playerSpawn, enemySpawns };
}
