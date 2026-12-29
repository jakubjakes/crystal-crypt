import { shade, type PixelSprite } from './PixelArt';

type Pt = readonly [number, number];
interface Cell {
  c: string;
  id: number;
  raw: boolean;
}

/**
 * Kreslení větších spritů z jednoduchých tvarů. Každý tvar dostane automaticky
 * odlesk nahoře vlevo a stín dole vpravo, celá silueta tmavý obrys – všechny
 * sprity tak drží jeden styl. `raw` tvary (oči, záře) se nestínují.
 */
export class Painter {
  private readonly g: (Cell | null)[];
  private id = 0;
  private mir = false;
  private rawMode = false;
  private grouped = false;

  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.g = Array<Cell | null>(w * h).fill(null);
  }

  /** Vše uvnitř se kreslí i zrcadlově (podle svislé osy). */
  both(fn: () => void): this {
    this.mir = true;
    fn();
    this.mir = false;
    return this;
  }

  /** Bez stínování: oči, plameny, znaky. */
  raw(fn: () => void): this {
    this.rawMode = true;
    fn();
    this.rawMode = false;
    return this;
  }

  /** Tvary uvnitř se stínují jako jeden celek (čepel nebo krystal z více řádků). */
  group(fn: () => void): this {
    this.id++;
    this.grouped = true;
    fn();
    this.grouped = false;
    return this;
  }

  private nextId(): void {
    if (!this.grouped) this.id++;
  }

  private put(x: number, y: number, c: string): void {
    const set = (px: number) => {
      if (px < 0 || y < 0 || px >= this.w || y >= this.h) return;
      this.g[y * this.w + px] =
        c === '' ? null : { c, id: this.id + (px === x ? 0 : 0.5), raw: this.rawMode };
    };
    set(x);
    if (this.mir) set(this.w - 1 - x);
  }

  rect(x: number, y: number, w: number, h: number, c: string): this {
    this.nextId();
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.put(x + i, y + j, c);
    return this;
  }

  px(c: string, ...pts: Pt[]): this {
    this.nextId();
    for (const [x, y] of pts) this.put(x, y, c);
    return this;
  }

  ell(cx: number, cy: number, rx: number, ry: number, c: string): this {
    this.nextId();
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++)
      for (let x = Math.floor(cx - rx); x <= cx + rx; x++)
        if (((x - cx) / (rx + 0.25)) ** 2 + ((y - cy) / (ry + 0.25)) ** 2 <= 1) this.put(x, y, c);
    return this;
  }

  poly(pts: readonly Pt[], c: string): this {
    this.nextId();
    const ys = pts.map((p) => p[1]);
    for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
      for (let x = 0; x < this.w; x++) {
        let inside = false;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const [xi, yi] = pts[i]!;
          const [xj, yj] = pts[j]!;
          if (
            yi > y + 0.01 !== yj > y + 0.01 &&
            x < ((xj - xi) * (y + 0.01 - yi)) / (yj - yi) + xi + 0.5
          )
            inside = !inside;
        }
        if (inside) this.put(x, y, c);
      }
    }
    return this;
  }

  line(x0: number, y0: number, x1: number, y1: number, c: string, th = 1): this {
    this.nextId();
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++)
      for (let k = 0; k < th; k++)
        for (let m = 0; m < th; m++)
          this.put(
            Math.round(x0 + ((x1 - x0) * i) / n) + k,
            Math.round(y0 + ((y1 - y0) * i) / n) + m,
            c,
          );
    return this;
  }

  /** Vystínuje, přidá obrys a vrátí mřížku barev. */
  grid(outline = '#15121f'): (string | null)[] {
    const { w, h, g } = this;
    const at = (x: number, y: number) =>
      x < 0 || y < 0 || x >= w || y >= h ? null : g[y * w + x]!;
    return g.map((c, i) => {
      const x = i % w;
      const y = Math.floor(i / w);
      if (!c) {
        const near = [at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)].some((n) => n);
        return near ? outline : null;
      }
      if (c.raw) return c.c;
      const same = (n: Cell | null) => n !== null && Math.floor(n.id) === Math.floor(c.id);
      if (!same(at(x, y + 1)) || (!same(at(x + 1, y)) && same(at(x - 1, y))))
        return shade(c.c, 0.72);
      if (!same(at(x, y - 1)) || (!same(at(x - 1, y)) && same(at(x + 1, y))))
        return shade(c.c, 1.22);
      return c.c;
    });
  }
}

/** Snímky z Painteru → PixelSprite (barvy dostanou znaky palety). */
export function toSprite(frames: readonly Painter[], fps: number, outline?: string): PixelSprite {
  const palette: Record<string, string> = {};
  const chars = new Map<string, string>();
  const out = frames.map((p) => {
    const g = p.grid(outline);
    return Array.from({ length: p.h }, (_, y) =>
      Array.from({ length: p.w }, (_, x) => {
        const c = g[y * p.w + x];
        if (!c) return '.';
        let ch = chars.get(c);
        if (!ch) {
          ch = String.fromCharCode(0x100 + chars.size);
          chars.set(c, ch);
          palette[ch] = c;
        }
        return ch;
      }).join(''),
    );
  });
  return { frames: out, palette, fps };
}
