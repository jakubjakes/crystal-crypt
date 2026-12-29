import type Phaser from 'phaser';
import type { MinimapRoom, MinimapView } from '../gen/Minimap';

const CELL = 26; // rozteč buněk na minimapě (px)
const ROOM = 18; // velikost čtverečku místnosti

/**
 * Vykreslí minimapu do Graphics. Kreslí jen viditelné místnosti, kotvou je pravý horní roh.
 * Ikony: dům = vstup, truhla, vykřičník = speciální místnost, vír = portál.
 */
export function drawMinimap(
  g: Phaser.GameObjects.Graphics,
  view: MinimapView,
  right: number,
  top: number,
): void {
  g.clear();
  const shown = view.rooms.filter((r) => r.visibility !== 'hidden');
  if (shown.length === 0) return;

  // Ořez na objevenou část mapy, ať minimapa nezabírá celých 7×7 buněk.
  const minX = Math.min(...shown.map((r) => r.cell.x));
  const maxX = Math.max(...shown.map((r) => r.cell.x));
  const minY = Math.min(...shown.map((r) => r.cell.y));
  const maxY = Math.max(...shown.map((r) => r.cell.y));
  const width = (maxX - minX + 1) * CELL;
  const height = (maxY - minY + 1) * CELL;
  const left = right - width - 12;

  g.fillStyle(0x000000, 0.55).fillRoundedRect(left - 6, top - 6, width + 12, height + 12, 6);

  const pos = (r: MinimapRoom) => ({
    x: left + (r.cell.x - minX) * CELL + CELL / 2,
    y: top + (r.cell.y - minY) * CELL + CELL / 2,
  });
  const byId = new Map(view.rooms.map((r) => [r.id, r]));

  // Chodby.
  g.lineStyle(4, 0x6b6b80, 1);
  for (const [a, b] of view.edges) {
    const pa = pos(byId.get(a)!);
    const pb = pos(byId.get(b)!);
    g.lineBetween(pa.x, pa.y, pb.x, pb.y);
  }

  for (const r of shown) {
    const { x, y } = pos(r);
    const x0 = x - ROOM / 2;
    const y0 = y - ROOM / 2;
    if (r.visibility === 'outline') {
      g.fillStyle(0x15151d, 1).fillRect(x0, y0, ROOM, ROOM);
      g.lineStyle(2, 0x6b6b80, 1).strokeRect(x0, y0, ROOM, ROOM);
      continue;
    }
    g.fillStyle(r.visibility === 'cleared' ? 0x4a4a60 : 0x7a2f35, 1).fillRect(x0, y0, ROOM, ROOM);
    if (r.type !== 'combat') g.fillStyle(0x4a4a60, 1).fillRect(x0, y0, ROOM, ROOM);
    drawIcon(g, r, x, y);
    if (r.current) g.lineStyle(2, 0xffffff, 1).strokeRect(x0 - 2, y0 - 2, ROOM + 4, ROOM + 4);
  }
}

function drawIcon(g: Phaser.GameObjects.Graphics, r: MinimapRoom, x: number, y: number): void {
  switch (r.type) {
    case 'entrance': // dům
      g.fillStyle(0xffffff, 1).fillTriangle(x - 6, y - 1, x + 6, y - 1, x, y - 7);
      g.fillRect(x - 4, y - 1, 8, 7);
      break;
    case 'chest': // truhla
      g.fillStyle(0xe0a93b, 1).fillRect(x - 6, y - 4, 12, 9);
      g.fillStyle(0x6b4a12, 1).fillRect(x - 6, y - 1, 12, 2);
      break;
    case 'statue':
    case 'shop': // vykřičník
      g.fillStyle(0xffe14d, 1)
        .fillRect(x - 1.5, y - 7, 3, 9)
        .fillRect(x - 1.5, y + 4, 3, 3);
      break;
    case 'portal': // vír
      g.lineStyle(3, 0xb06cff, 1).strokeCircle(x, y, 6);
      g.fillStyle(0xe0c2ff, 1).fillCircle(x, y, 2);
      break;
    case 'boss': // helma
      g.fillStyle(0xff4d4d, 1).fillCircle(x, y, 6);
      break;
    default:
      break;
  }
}
