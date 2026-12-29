import type { Vec2 } from '../core/math';
import type { Rng } from '../core/rng';

/**
 * Krok 1 generátoru: abstraktní graf místností na hrubé mřížce.
 * Zatím žádné tily – jen „která buňka je jaká místnost a co s čím sousedí“.
 */

export type RoomType =
  'entrance' | 'combat' | 'chest' | 'statue' | 'portal' | 'shop' | 'boss' | 'artifact' | 'event';

export interface GraphNode {
  id: number;
  type: RoomType;
  /** Pozice na hrubé mřížce (buňka, ne tile). */
  cell: Vec2;
  /** Leží na hlavní cestě vstup → východ? */
  mainPath: boolean;
}

export interface RoomGraph {
  nodes: GraphNode[];
  /** Hrany jako dvojice id. Chodba vede jen tam, kde je hrana. */
  edges: [number, number][];
}

export interface GraphOptions {
  gridSize: number;
  /** Počet kroků hlavní cesty ze vstupu (3 => vstup, 2 bojové, východ). */
  mainPathSteps: number;
  branches: readonly [number, number];
  guaranteedRooms: readonly RoomType[];
  optionalRooms: readonly RoomType[];
  maxAttempts: number;
  /** Číslo úrovně ve světě (1–5) – kvůli pravidlům validace. */
  level: number;
  /** Poslední místnost hlavní cesty je boss (úroveň x-5), jinak portál. */
  bossLevel?: boolean;
}

const DIRS: readonly Vec2[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

const key = (c: Vec2) => `${c.x},${c.y}`;

/** Vygeneruje graf; když se pokus nepovede nebo neprojde validací, zkusí to znovu. */
export function generateRoomGraph(rng: Rng, opts: GraphOptions): RoomGraph {
  for (let attempt = 0; attempt < opts.maxAttempts; attempt++) {
    const graph = tryGenerate(rng, opts);
    if (graph && validateGraph(graph, opts) === null) return graph;
  }
  throw new Error(`Generátor nenašel platný graf ani po ${opts.maxAttempts} pokusech`);
}

function tryGenerate(rng: Rng, opts: GraphOptions): RoomGraph | null {
  const inBounds = (c: Vec2) => c.x >= 0 && c.y >= 0 && c.x < opts.gridSize && c.y < opts.gridSize;
  const occupied = new Set<string>();
  const nodes: GraphNode[] = [];
  const edges: [number, number][] = [];

  const addNode = (type: RoomType, cell: Vec2, mainPath: boolean): GraphNode => {
    const node = { id: nodes.length, type, cell, mainPath };
    nodes.push(node);
    occupied.add(key(cell));
    return node;
  };
  const freeNeighbors = (c: Vec2) =>
    DIRS.map((d) => ({ x: c.x + d.x, y: c.y + d.y })).filter(
      (n) => inBounds(n) && !occupied.has(key(n)),
    );

  // --- Hlavní cesta: start vždy na okraji mřížky, pak náhodná procházka bez návratu. ---
  const edgeCells: Vec2[] = [];
  for (let i = 0; i < opts.gridSize; i++) {
    edgeCells.push({ x: i, y: 0 }, { x: i, y: opts.gridSize - 1 });
    if (i > 0 && i < opts.gridSize - 1)
      edgeCells.push({ x: 0, y: i }, { x: opts.gridSize - 1, y: i });
  }
  let prev = addNode('entrance', edgeCells[rng.int(0, edgeCells.length - 1)]!, true);
  for (let step = 1; step <= opts.mainPathSteps; step++) {
    const options = freeNeighbors(prev.cell);
    if (options.length === 0) return null; // zaseklo se – nový pokus
    const cell = options[rng.int(0, options.length - 1)]!;
    const exit: RoomType = opts.bossLevel ? 'boss' : 'portal';
    const type: RoomType = step === opts.mainPathSteps ? exit : 'combat';
    const node = addNode(type, cell, true);
    edges.push([prev.id, node.id]);
    prev = node;
  }

  // --- Větve: listy připojené k místnostem hlavní cesty (kromě východu). ---
  const branchCount = Math.max(
    opts.guaranteedRooms.length,
    rng.int(opts.branches[0], opts.branches[1]),
  );
  const pool: RoomType[] = [...opts.guaranteedRooms]; // např. truhla a obchod
  const optional: RoomType[] = [...opts.optionalRooms];
  while (pool.length < branchCount && optional.length > 0) {
    pool.push(optional.splice(rng.int(0, optional.length - 1), 1)[0]!);
  }

  // Jediná křižovatka: všechny větve vycházejí z JEDNÉ místnosti hlavní cesty.
  // Větev je řetízek místností za sebou (každá má jen vchod a východ), takže
  // další rozcestí nevznikne.
  const parents = nodes.filter((n) => n.mainPath && n.type !== 'portal' && n.type !== 'boss');
  const hub = parents[rng.int(0, parents.length - 1)]!;
  const exits = freeNeighbors(hub.cell);
  if (exits.length === 0) return null;
  const chainCount = Math.min(exits.length, rng.int(1, 2), pool.length);
  const chains: GraphNode[] = []; // poslední místnost každého řetízku
  for (let i = 0; i < pool.length; i++) {
    let parent: GraphNode;
    let cell: Vec2 | undefined;
    if (i < chainCount) {
      parent = hub;
      const free = freeNeighbors(hub.cell);
      cell = free[rng.int(0, free.length - 1)];
    } else {
      // Prodlouží náhodný řetízek o další místnost.
      const tail = chains[rng.int(0, chains.length - 1)]!;
      parent = tail;
      const free = freeNeighbors(tail.cell);
      cell = free[rng.int(0, free.length - 1)];
    }
    if (!cell) return null;
    const node = addNode(pool[i]!, cell, false);
    edges.push([parent.id, node.id]);
    if (parent === hub) chains.push(node);
    else chains[chains.indexOf(parent)] = node;
  }

  return { nodes, edges };
}

/** Vrací popis chyby, nebo null když je graf v pořádku. */
export function validateGraph(graph: RoomGraph, opts: GraphOptions): string | null {
  const { nodes, edges } = graph;
  if (nodes.length < 5) return 'Méně než 5 místností';
  if (nodes.filter((n) => n.type === 'boss').length > 1) return 'Víc než jeden boss';
  if (nodes.filter((n) => n.type === 'entrance').length !== 1) return 'Musí být právě jeden vstup';
  if (opts.level === 1 && nodes.some((n) => n.type === 'shop' && n.mainPath)) {
    return 'Obchod na hlavní cestě v úrovni x-1';
  }

  // Souvislost grafu – BFS ze vstupu musí dojít ke všem místnostem.
  const adj = adjacency(graph);
  const seen = new Set<number>([0]);
  const queue = [0];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const n of adj.get(cur) ?? []) {
      if (!seen.has(n)) {
        seen.add(n);
        queue.push(n);
      }
    }
  }
  if (seen.size !== nodes.length) return 'Graf není souvislý';

  // Start na okraji mřížky a nejvýš jedna křižovatka (místnost se 3+ chodbami).
  const entrance = nodes.find((n) => n.type === 'entrance')!;
  const g = opts.gridSize - 1;
  if (![0, g].includes(entrance.cell.x) && ![0, g].includes(entrance.cell.y))
    return 'Start není na okraji';
  if ([...adj.values()].filter((list) => list.length >= 3).length > 1)
    return 'Víc než jedna křižovatka';

  // Hrany jen mezi sousedními buňkami (chodby jsou rovné).
  for (const [a, b] of edges) {
    const ca = nodes[a]!.cell;
    const cb = nodes[b]!.cell;
    if (Math.abs(ca.x - cb.x) + Math.abs(ca.y - cb.y) !== 1)
      return 'Hrana mezi nesousedními buňkami';
  }
  return null;
}

export function adjacency(graph: RoomGraph): Map<number, number[]> {
  const adj = new Map<number, number[]>();
  for (const n of graph.nodes) adj.set(n.id, []);
  for (const [a, b] of graph.edges) {
    adj.get(a)!.push(b);
    adj.get(b)!.push(a);
  }
  return adj;
}

/** Nejkratší cesta (BFS) mezi dvěma místnostmi – seznam id. */
export function shortestPath(graph: RoomGraph, from: number, to: number): number[] {
  const adj = adjacency(graph);
  const prev = new Map<number, number>();
  const queue = [from];
  const seen = new Set([from]);
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur === to) break;
    for (const n of adj.get(cur) ?? []) {
      if (!seen.has(n)) {
        seen.add(n);
        prev.set(n, cur);
        queue.push(n);
      }
    }
  }
  const path = [to];
  while (path[0] !== from) {
    const p = prev.get(path[0]!);
    if (p === undefined) return [];
    path.unshift(p);
  }
  return path;
}
