/**
 * Vlastní pixel art: sprite = mapa pixelů (řádky znaků) + paleta (znak → barva).
 * Z dat se při startu vyrobí textury a animace (žádné obrázky ke stažení).
 * '.' je vždy průhledná.
 */
export interface PixelSprite {
  /** Snímky animace; každý snímek = řádky stejně dlouhých řetězců. */
  frames: string[][];
  palette: Record<string, string>;
  /** Snímků za sekundu (u animovaných spritů). */
  fps?: number;
}

/** Ověří rozměry a znaky – chyba v kresbě se ukáže hned v testu, ne až ve hře. */
export function validateSprite(name: string, s: PixelSprite): string[] {
  const errors: string[] = [];
  const h = s.frames[0]?.length ?? 0;
  const w = s.frames[0]?.[0]?.length ?? 0;
  if (h === 0 || w === 0) errors.push(`${name}: prázdný sprite`);
  s.frames.forEach((f, fi) => {
    if (f.length !== h) errors.push(`${name}[${fi}]: ${f.length} řádků, čekáno ${h}`);
    f.forEach((row, ri) => {
      if (row.length !== w)
        errors.push(`${name}[${fi}] řádek ${ri}: délka ${row.length}, čekáno ${w} („${row}“)`);
      for (const ch of row)
        if (ch !== '.' && !(ch in s.palette))
          errors.push(`${name}[${fi}] řádek ${ri}: znak '${ch}' není v paletě`);
    });
  });
  return errors;
}

export function spriteSize(s: PixelSprite): { w: number; h: number } {
  return { w: s.frames[0]![0]!.length, h: s.frames[0]!.length };
}

/** Ztmaví/zesvětlí barvu (#rrggbb) – stíny a odlesky z jedné základní barvy. */
export function shade(hex: string, factor: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) =>
    Math.max(0, Math.min(255, Math.round(factor < 1 ? v * factor : v + (255 - v) * (factor - 1))));
  const r = f((n >> 16) & 255);
  const g = f((n >> 8) & 255);
  const b = f(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

/** Vykreslí všechny snímky vedle sebe do 2D kontextu (canvas). */
export function paintSprite(ctx: CanvasRenderingContext2D, s: PixelSprite): void {
  const { w } = spriteSize(s);
  s.frames.forEach((f, fi) => {
    f.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const ch = row[x]!;
        if (ch === '.') continue;
        ctx.fillStyle = s.palette[ch]!;
        ctx.fillRect(fi * w + x, y, 1, 1);
      }
    });
  });
}
