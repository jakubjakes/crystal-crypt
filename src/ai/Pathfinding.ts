import type { Vec2 } from '../core/math';

export interface Walkable {
  isSolid(x: number, y: number): boolean;
}

export interface Bounds {
  x0: number;
  y0: number;
  x1: number; // včetně
  y1: number;
}

const DIRS = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
] as const;

/**
 * A* na mřížce tilů, 8 směrů, bez „řezání rohů“ (šikmo jen když jsou volné obě
 * sousední buňky – jinak by se nepřítel zasekl o hranu sloupu).
 * Vrací seznam tilů od prvního kroku po cíl (bez startu); nedosažitelný cíl => [].
 * `bounds` omezí hledání na místnost, takže je rychlé.
 */
export function findPath(
  grid: Walkable,
  start: Vec2,
  goal: Vec2,
  bounds: Bounds,
  maxNodes = 4000,
): Vec2[] {
  const inside = (x: number, y: number) =>
    x >= bounds.x0 && x <= bounds.x1 && y >= bounds.y0 && y <= bounds.y1;
  if (!inside(goal.x, goal.y) || grid.isSolid(goal.x, goal.y)) return [];
  if (start.x === goal.x && start.y === goal.y) return [];

  const w = bounds.x1 - bounds.x0 + 1;
  const id = (x: number, y: number) => (y - bounds.y0) * w + (x - bounds.x0);
  // Oktilová heuristika – přesná pro 8 směrů s cenou √2 na diagonálu.
  const h = (x: number, y: number) => {
    const dx = Math.abs(x - goal.x);
    const dy = Math.abs(y - goal.y);
    return dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy);
  };

  const g = new Map<number, number>([[id(start.x, start.y), 0]]);
  const came = new Map<number, number>();
  const open = new MinHeap();
  open.push(id(start.x, start.y), h(start.x, start.y));
  const closed = new Set<number>();

  let expanded = 0;
  while (open.size > 0 && expanded++ < maxNodes) {
    const cur = open.pop()!;
    if (closed.has(cur)) continue;
    closed.add(cur);
    const cx = (cur % w) + bounds.x0;
    const cy = Math.floor(cur / w) + bounds.y0;
    if (cx === goal.x && cy === goal.y)
      return reconstruct(came, cur, w, bounds, id(start.x, start.y));

    for (const [dx, dy, cost] of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!inside(nx, ny) || grid.isSolid(nx, ny)) continue;
      if (dx !== 0 && dy !== 0 && (grid.isSolid(cx + dx, cy) || grid.isSolid(cx, cy + dy)))
        continue;
      const nid = id(nx, ny);
      if (closed.has(nid)) continue;
      const ng = g.get(cur)! + cost;
      if (ng < (g.get(nid) ?? Infinity)) {
        g.set(nid, ng);
        came.set(nid, cur);
        open.push(nid, ng + h(nx, ny));
      }
    }
  }
  return [];
}

function reconstruct(
  came: Map<number, number>,
  end: number,
  w: number,
  b: Bounds,
  startId: number,
): Vec2[] {
  const path: Vec2[] = [];
  let cur: number | undefined = end;
  while (cur !== undefined && cur !== startId) {
    path.unshift({ x: (cur % w) + b.x0, y: Math.floor(cur / w) + b.y0 });
    cur = came.get(cur);
  }
  return path;
}

/** Jednoduchá binární halda (prioritní fronta) pro A*. */
class MinHeap {
  private items: { id: number; f: number }[] = [];

  get size(): number {
    return this.items.length;
  }

  push(id: number, f: number): void {
    const a = this.items;
    a.push({ id, f });
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p]!.f <= a[i]!.f) break;
      [a[p], a[i]] = [a[i]!, a[p]!];
      i = p;
    }
  }

  pop(): number | undefined {
    const a = this.items;
    if (a.length === 0) return undefined;
    const top = a[0]!.id;
    const last = a.pop()!;
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l]!.f < a[m]!.f) m = l;
        if (r < a.length && a[r]!.f < a[m]!.f) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i]!, a[m]!];
        i = m;
      }
    }
    return top;
  }
}
