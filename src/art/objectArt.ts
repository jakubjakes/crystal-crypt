import { Painter, toSprite } from './painter';
import type { PixelSprite } from './PixelArt';

/* Obchodník a objekty speciálních místností v temném fantasy stylu. Klíč = klíč textury. */

const one = (w: number, h: number, fn: (p: Painter) => void): PixelSprite => {
  const p = new Painter(w, h);
  fn(p);
  return toSprite([p], 1);
};

const STONE = '#747a92';
const STONE_DARK = '#5b6076';
const STONE_LIGHT = '#8a90a8';
const GOLD = '#e8b84a';
const BONE = '#e8dcbc';

export const OBJECTS: Record<string, PixelSprite> = {
  // Kupec v kápi s nacpaným batohem a lucernou.
  merchant: one(24, 25, (p) => {
    p.ell(16, 11, 6, 7, '#7d4a32').rect(12, 3, 8, 3, '#a8683f'); // batoh a srolovaná deka
    p.rect(20, 8, 2, 5, '#a8683f').rect(17, 1, 2, 3, '#b3bccb');
    p.rect(5, 21, 3, 3, '#3e2620').rect(11, 21, 3, 3, '#3e2620');
    p.poly(
      [
        [6, 10],
        [13, 10],
        [16, 22],
        [3, 22],
      ],
      '#5a3a86',
    );
    p.rect(8, 12, 3, 10, '#7a54ac').rect(5, 16, 9, 2, '#5a3a34');
    p.ell(9.5, 7, 4.8, 5, '#6b469c'); // kápě
    p.raw(() => {
      p.ell(9, 8, 3, 3, '#1c1228');
      p.px('#ffd860', [8, 8], [11, 8]).px(GOLD, [9, 16], [10, 16], [9, 17], [10, 17]);
    });
    p.rect(8, 11, 3, 2, '#d8d0c4'); // vous
    p.line(4, 12, 2, 14, '#5a3a86', 2);
    p.rect(1, 15, 4, 5, GOLD);
    p.raw(() => p.rect(2, 16, 2, 3, '#ff9a35').px('#fff0a0', [2, 17], [3, 17]));
  }),
  // Kamenný podstavec se suknem, na něm leží zboží.
  pedestal: one(18, 10, (p) => {
    p.rect(1, 1, 16, 3, STONE_LIGHT).rect(3, 4, 12, 3, STONE_DARK).rect(2, 7, 14, 2, STONE);
    p.rect(6, 1, 6, 5, '#6b469c');
    p.raw(() => p.rect(6, 5, 6, 1, GOLD).rect(6, 1, 6, 1, '#8a64bc'));
  }),
  // Socha požehnání: šedá kresba, barvu dodá tint.
  statue: one(18, 28, (p) => {
    p.rect(1, 24, 16, 3, '#a0a0a8').rect(3, 21, 12, 3, '#84848c');
    p.both(() => {
      p.poly(
        [
          [5, 8],
          [1, 4],
          [1, 13],
          [5, 17],
        ],
        '#b8b8c0',
      ); // křídla
    });
    p.poly(
      [
        [6, 8],
        [11, 8],
        [13, 21],
        [4, 21],
      ],
      '#d4d4dc',
    );
    p.ell(8.5, 5, 3, 3.6, '#e4e4ec');
    p.raw(() => p.rect(7, 5, 4, 3, '#55555e').px('#ffffff', [7, 6], [10, 6]));
    p.rect(8, 10, 2, 10, '#f4f4fa').rect(6, 12, 6, 1, '#f4f4fa'); // meč hrotem dolů
  }),
  // Krvavý oltář s mísou, lebkami a kapkou.
  altar: one(26, 24, (p) => {
    p.rect(3, 13, 20, 7, STONE_DARK).rect(1, 20, 24, 3, STONE).rect(1, 10, 24, 3, STONE_LIGHT);
    p.ell(12.5, 9, 7, 2.6, '#4c5266');
    p.raw(() => {
      p.ell(12.5, 8.4, 5.6, 1.4, '#c01c34').rect(9, 8, 4, 1, '#ff5a70');
      p.rect(8, 11, 1, 2, '#a3202e').rect(9, 11, 1, 5, '#a3202e').rect(16, 11, 1, 7, '#a3202e');
      p.px('#ff3b5c', [12, 1], [12, 2], [13, 2], [11, 3], [12, 3], [13, 3], [11, 4], [12, 4]);
      p.px('#ff3b5c', [13, 4], [12, 5]).px('#ffc0c8', [11, 3]);
    });
    p.raw(() => {
      for (const x of [3, 18]) {
        p.rect(x, 14, 5, 3, BONE)
          .rect(x + 1, 13, 3, 1, BONE)
          .rect(x + 1, 17, 3, 1, '#b8a478');
        p.px('#1a1220', [x + 1, 15], [x + 3, 15], [x + 2, 17]);
      }
    });
    p.raw(() => p.rect(12, 14, 2, 4, '#ff5a70').rect(11, 15, 4, 1, '#ff5a70'));
  }),
  // Kámen výzvy: runový menhir se zabodnutým mečem.
  challenge_stone: one(22, 28, (p) => {
    p.poly(
      [
        [5, 8],
        [8, 3],
        [14, 4],
        [17, 10],
        [18, 23],
        [3, 23],
      ],
      STONE,
    );
    p.rect(1, 23, 20, 4, STONE_DARK).rect(3, 21, 5, 3, STONE_LIGHT).rect(15, 21, 4, 3, STONE_LIGHT);
    p.raw(() => {
      p.line(6, 9, 7, 12, '#434759').line(15, 12, 14, 16, '#434759');
      p.rect(10, 7, 2, 11, '#ffb347').rect(8, 9, 6, 2, '#ffb347').rect(10, 19, 2, 2, '#ffb347');
      p.rect(10, 8, 1, 9, '#fff0a0').px('#ff7a2a', [7, 14], [8, 15], [13, 15], [14, 14]);
      p.px('#ff7a2a', [7, 18], [14, 18]);
    });
  }),
  // Věžička: okovaný podstavec s kotoučem, hlaveň se kreslí zvlášť.
  ally_turret: one(16, 13, (p) => {
    p.line(4, 7, 1, 11, '#6d4030', 2).line(10, 7, 13, 10, '#6d4030', 2).rect(7, 7, 2, 5, '#6d4030');
    p.rect(3, 2, 10, 6, '#7d8698').rect(3, 6, 10, 2, GOLD);
    p.raw(() =>
      p.rect(6, 3, 4, 2, '#ff9a35').rect(7, 3, 2, 1, '#fff0a0').px('#4c5266', [4, 4], [11, 4]),
    );
  }),
  // Popraskaná zeď tajné místnosti (přesně jedna dlaždice).
  wall: one(16, 16, (p) => {
    p.rect(0, 0, 16, 16, '#3a3e50');
    for (const [x, y, w, h, c] of [
      [0, 0, 7, 4, STONE],
      [8, 0, 8, 4, STONE_DARK],
      [0, 5, 3, 5, STONE_DARK],
      [4, 5, 7, 5, STONE],
      [12, 5, 4, 5, STONE],
      [0, 11, 7, 5, STONE_DARK],
      [8, 11, 8, 5, STONE],
    ] as const)
      p.rect(x, y, w, h, c);
    p.raw(() => {
      const k = '#15121f';
      p.line(5, 0, 7, 4, k).line(7, 4, 6, 7, k).line(6, 7, 9, 10, k).line(9, 10, 8, 15, k);
      p.line(9, 9, 13, 7, k).line(6, 7, 2, 9, k).line(9, 12, 12, 14, k).rect(7, 8, 2, 2, k);
      p.px(STONE_LIGHT, [6, 0], [8, 4], [10, 10], [3, 10], [13, 8]);
    });
  }),
};
