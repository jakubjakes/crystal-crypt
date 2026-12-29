import type { Vec2 } from '../core/math';
import type { RoomType } from './RoomGraph';

/** Jak se místnost na minimapě zobrazí. */
export type MinimapVisibility = 'hidden' | 'outline' | 'discovered' | 'cleared';

export interface MinimapRoom {
  id: number;
  type: RoomType;
  cell: Vec2;
  visibility: MinimapVisibility;
  current: boolean;
}

export interface MinimapView {
  rooms: MinimapRoom[];
  /** Chodby mezi zobrazenými místnostmi. */
  edges: [number, number][];
}

/**
 * Stav minimapy: objevené místnosti se zobrazí celé, jejich sousedé jen jako obrys
 * (hráč ví, že tam něco je, ale ne co). Ostatní jsou skryté.
 */
export class MinimapState {
  private discovered = new Set<number>();
  private cleared = new Set<number>();
  current: number | null = null;

  constructor(
    private readonly rooms: readonly { id: number; type: RoomType; cell: Vec2 }[],
    private readonly edges: readonly [number, number][],
  ) {}

  enter(id: number): void {
    this.current = id;
    this.discovered.add(id);
  }

  markCleared(id: number): void {
    this.cleared.add(id);
  }

  isCleared(id: number): boolean {
    return this.cleared.has(id);
  }

  view(): MinimapView {
    const neighborOfDiscovered = new Set<number>();
    for (const [a, b] of this.edges) {
      if (this.discovered.has(a)) neighborOfDiscovered.add(b);
      if (this.discovered.has(b)) neighborOfDiscovered.add(a);
    }
    const rooms = this.rooms.map((r): MinimapRoom => {
      let visibility: MinimapVisibility = 'hidden';
      if (this.cleared.has(r.id) && this.discovered.has(r.id)) visibility = 'cleared';
      else if (this.discovered.has(r.id)) visibility = 'discovered';
      else if (neighborOfDiscovered.has(r.id)) visibility = 'outline';
      return { id: r.id, type: r.type, cell: r.cell, visibility, current: r.id === this.current };
    });
    const shown = new Set(rooms.filter((r) => r.visibility !== 'hidden').map((r) => r.id));
    const edges = this.edges.filter(
      ([a, b]) =>
        shown.has(a) && shown.has(b) && (this.discovered.has(a) || this.discovered.has(b)),
    );
    return { rooms, edges: [...edges] };
  }
}
