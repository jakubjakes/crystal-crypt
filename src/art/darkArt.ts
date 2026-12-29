import { Painter, toSprite } from './painter';
import type { PixelSprite } from './PixelArt';

/*
 * Postavy, nepřátelé a bossové v temném fantasy stylu. Vlastní kresba.
 * `f` = fáze animace (0/1 u stání, 0–3 u běhu).
 */

type Draw = (p: Painter, f: number) => void;

// ---------------------------------------------------------------- postavy (20×24)

interface Step {
  /** Pohupování těla (px dolů). */
  y: number;
  /** Posun levé/pravé nohy do stran a nahoru. */
  l: number;
  r: number;
}
const STEPS: Step[] = [
  { y: 0, l: 0, r: 0 },
  { y: 1, l: 0, r: 0 },
  { y: 0, l: -1, r: 1 },
  { y: 1, l: 0, r: 0 },
  { y: 0, l: 1, r: -1 },
  { y: 1, l: 0, r: 0 },
];

const HEROES: Record<string, (p: Painter, s: Step) => void> = {
  // Kael: hluboká fialová kápě, ve tmě jen svítící oči.
  necromancer: (p, s) => {
    const y = s.y;
    p.poly(
      [
        [6, 10 + y],
        [13, 10 + y],
        [17 + s.r, 22],
        [2 + s.l, 22],
      ],
      '#5b3a9c',
    ); // plášť
    p.poly(
      [
        [9, 12 + y],
        [10, 12 + y],
        [11, 22],
        [8, 22],
      ],
      '#2a1a4a',
    );
    p.line(5, 16 + y, 4 + s.l, 21, '#46297e');
    p.line(14, 16 + y, 15 + s.r, 21, '#46297e');
    p.ell(9.5, 6 + y, 6.5, 5, '#6b45b4'); // kápě
    p.poly(
      [
        [13, 1 + y],
        [17, 0 + y],
        [18, 2 + y],
        [14, 5 + y],
      ],
      '#6b45b4',
    ); // cíp
    p.raw(() => {
      p.ell(9.5, 7 + y, 4.2, 3.2, '#0d0818');
      p.rect(6, 7 + y, 3, 1, '#e86bff').rect(11, 7 + y, 3, 1, '#e86bff');
      p.px('#ffd0ff', [7, 7 + y], [12, 7 + y]);
      p.rect(9, 12 + y, 2, 2, '#e86bff').px('#ffe0ff', [9, 12 + y]);
    });
  },
  // Mág: velký ohnutý klobouk, blonďaté vlasy, modrá róba.
  mage: (p, s) => {
    const y = s.y;
    p.rect(6 + s.l, 21, 3, 2, '#5a3a24').rect(11 + s.r, 21, 3, 2, '#5a3a24');
    p.poly(
      [
        [6, 13 + y],
        [13, 13 + y],
        [16, 21],
        [3, 21],
      ],
      '#2f55b8',
    );
    p.rect(9, 14 + y, 2, 7, '#7fa4f0');
    p.ell(4, 16 + y, 1.5, 2.5, '#3f68cc').ell(15, 16 + y, 1.5, 2.5, '#3f68cc');
    p.rect(6, 9 + y, 8, 4, '#f3cba6');
    p.rect(6, 9 + y, 1, 4, '#e8c45a').rect(13, 9 + y, 1, 4, '#e8c45a');
    p.poly(
      [
        [5, 13 + y],
        [14, 13 + y],
        [12, 15 + y],
        [7, 15 + y],
      ],
      '#4d78dc',
    ); // šála
    p.poly(
      [
        [5, 8 + y],
        [14, 8 + y],
        [12, 4 + y],
        [15, 1 + y],
        [11, 0 + y],
        [8, 3 + y],
      ],
      '#3a62cc',
    );
    p.ell(9.5, 8 + y, 8.5, 1.2, '#4d78dc'); // krempa
    p.raw(() => {
      p.rect(7, 7 + y, 6, 1, '#f0c552');
      p.rect(8, 10 + y, 1, 2, '#22305e').rect(11, 10 + y, 1, 2, '#22305e');
      p.px('#fff0b0', [14, 1 + y]);
    });
  },
  // Ragnvald: rohatá helma, rezavý plnovous, kožešina přes ramena.
  viking: (p, s) => {
    const y = s.y;
    p.rect(5 + s.l, 20, 4, 3, '#4a3426').rect(11 + s.r, 20, 4, 3, '#4a3426');
    p.rect(4, 12 + y, 12, 8, '#7a4c2c');
    p.rect(4, 17 + y, 12, 2, '#3c2a1e').raw(() => p.rect(9, 17 + y, 2, 2, '#f0c552'));
    p.ell(2.5, 15 + y, 1.6, 3, '#e8b48c').ell(16.5, 15 + y, 1.6, 3, '#e8b48c');
    p.rect(1, 16 + y, 3, 2, '#8b92a5').rect(16, 16 + y, 3, 2, '#8b92a5');
    p.ell(4.5, 12 + y, 3, 1.8, '#a89272').ell(14.5, 12 + y, 3, 1.8, '#a89272'); // kožešina
    p.rect(6, 6 + y, 8, 4, '#e8b48c');
    p.poly(
      [
        [5, 9 + y],
        [14, 9 + y],
        [13, 14 + y],
        [10, 17 + y],
        [9, 17 + y],
        [6, 14 + y],
      ],
      '#c2622a',
    );
    p.ell(9.5, 4.5 + y, 5, 2.8, '#8b95a8');
    p.rect(5, 6 + y, 10, 1, '#c9a04a').rect(9, 5 + y, 2, 4, '#c3cad8');
    p.both(() =>
      p.poly(
        [
          [1, 1 + y],
          [2, 1 + y],
          [4, 4 + y],
          [4, 6 + y],
          [2, 5 + y],
        ],
        '#ece0c0',
      ),
    );
    p.raw(() =>
      p
        .rect(7, 7 + y, 1, 1, '#1d2c4a')
        .rect(12, 7 + y, 1, 1, '#1d2c4a')
        .rect(8, 11 + y, 4, 1, '#7a3418'),
    );
  },
  // Šermíř jako samuraj: přilba se zlatými rohy, lamelová zbroj.
  swordsman: (p, s) => {
    const y = s.y;
    p.rect(6 + s.l, 19, 3, 4, '#2c2a3e').rect(11 + s.r, 19, 3, 4, '#2c2a3e');
    p.poly(
      [
        [5, 16 + y],
        [14, 16 + y],
        [16, 20],
        [3, 20],
      ],
      '#b8402f',
    ); // suknice
    p.rect(9, 16 + y, 2, 4, '#7c2620');
    p.rect(5, 10 + y, 10, 6, '#c94a36');
    for (const r of [12, 14]) p.rect(5, r + y, 10, 1, '#e8a04a');
    p.both(() => {
      p.poly(
        [
          [1, 10 + y],
          [5, 10 + y],
          [5, 15 + y],
          [2, 15 + y],
        ],
        '#d65a40',
      );
      p.rect(2, 12 + y, 3, 1, '#e8a04a').rect(2, 15 + y, 2, 2, '#2c2a3e');
    });
    p.rect(6, 6 + y, 8, 4, '#e9c3a0').rect(6, 8 + y, 8, 2, '#3a3448'); // maska
    p.ell(9.5, 4 + y, 5.5, 2.6, '#8c2c28');
    p.poly(
      [
        [2, 6 + y],
        [5, 4 + y],
        [5, 9 + y],
        [3, 9 + y],
      ],
      '#a83a30',
    );
    p.poly(
      [
        [14, 4 + y],
        [17, 6 + y],
        [16, 9 + y],
        [14, 9 + y],
      ],
      '#a83a30',
    );
    p.raw(() => {
      p.both(() => p.line(8, 4 + y, 5, 1 + y, '#ffd45e').px('#ffe9a0', [5, 0 + y]));
      p.rect(9, 3 + y, 2, 2, '#ffe9a0');
      p.rect(7, 7 + y, 2, 1, '#1a1626').rect(11, 7 + y, 2, 1, '#1a1626');
    });
  },
};

export function heroSprites(id: string): { idle: PixelSprite; walk: PixelSprite } | null {
  const d = HEROES[id];
  if (!d) return null;
  const all = toSprite(
    STEPS.map((s) => {
      const p = new Painter(20, 24);
      d(p, s);
      return p;
    }),
    2,
  );
  return {
    idle: { frames: all.frames.slice(0, 2), palette: all.palette, fps: 2 },
    walk: { frames: all.frames.slice(2), palette: all.palette, fps: 9 },
  };
}

// ---------------------------------------------------------------- pomocné tvary

const FLAME = ['#e8562a', '#ff9a35', '#ffe88a'] as const;
function flame(
  p: Painter,
  x: number,
  y: number,
  r: number,
  f: number,
  col: readonly string[] = FLAME,
): void {
  p.raw(() => {
    p.poly(
      [
        [x - r, y],
        [x + r, y],
        [x + (f ? 1 : -1), y - r * 3],
      ],
      col[0]!,
    );
    p.ell(x, y, r, r, col[0]!);
    p.ell(x, y, r * 0.65, r * 0.75, col[1]!);
    p.ell(x, y + r * 0.25, r * 0.35, r * 0.4, col[2]!);
  });
}
function skull(p: Painter, x: number, y: number, r: number, eye = '#1a1220', c = '#e8dcbc'): void {
  p.ell(x, y, r, r * 0.85, c);
  p.rect(
    Math.round(x - r * 0.55),
    Math.round(y + r * 0.5),
    Math.round(r * 1.2),
    Math.round(r * 0.7),
    c,
  );
  p.raw(() => {
    const e = Math.max(1, Math.round(r * 0.42));
    p.rect(Math.round(x - r * 0.65), Math.round(y - e * 0.2), e, e, eye);
    p.rect(Math.round(x + r * 0.65 - e + 1), Math.round(y - e * 0.2), e, e, eye);
  });
}

// ---------------------------------------------------------------- nepřátelé

const ENEMIES: Record<string, { size: [number, number]; fps: number; draw: Draw }> = {
  dust_crawler: {
    size: [20, 14],
    fps: 6,
    draw: (p, f) => {
      p.both(() => {
        p.line(6, 8, 2, 4 + f, '#7c3426').line(2, 4 + f, 1, 10, '#7c3426');
        p.line(6, 10, 3, 9 - f, '#7c3426').line(3, 9 - f, 2, 12, '#7c3426');
      });
      p.ell(9.5, 7, 5.5, 4, '#c0563b').ell(9.5, 5, 3, 1.5, '#d9785a');
      p.rect(7, 10, 2, 2, '#efe3c2').rect(11, 10, 2, 2, '#efe3c2');
      p.raw(() => p.px('#ffe14d', [7, 8], [12, 8], [9, 7], [10, 7]));
    },
  },
  crypt_mite: {
    size: [12, 9],
    fps: 7,
    draw: (p, f) => {
      p.both(() => p.line(3, 5, 1, 7 - f, '#6e6248').line(4, 6, 3, 7, '#6e6248'));
      p.ell(5.5, 4, 3.5, 2.6, '#a89672');
      p.raw(() => p.px('#ff5a5a', [4, 4], [7, 4]));
    },
  },
  bog_archer: {
    size: [18, 21],
    fps: 4,
    draw: (p, f) => {
      p.rect(6, 17, 2, 3, '#3a2c20').rect(10, 17, 2, 3, '#3a2c20');
      p.poly(
        [
          [5, 9 + f],
          [12, 9 + f],
          [14, 18],
          [3, 18],
        ],
        '#46703a',
      );
      p.ell(8.5, 5 + f, 5, 4, '#5a8c46').poly(
        [
          [3, 3 + f],
          [6, 0 + f],
          [8, 2 + f],
        ],
        '#5a8c46',
      );
      p.raw(() => p.ell(8.5, 6 + f, 3, 2.2, '#101a10').px('#ff5a4a', [7, 6 + f], [10, 6 + f]));
      p.line(15, 5 + f, 16, 11 + f, '#8a5a34').line(16, 11 + f, 15, 17 + f, '#8a5a34');
      p.raw(() => p.line(14, 6 + f, 14, 16 + f, '#d8d8c8'));
    },
  },
  ember_imp: {
    size: [16, 18],
    fps: 8,
    draw: (p, f) => {
      flame(p, 7, 10, 5, f);
      p.raw(() => {
        p.rect(4, 9, 2, 2, '#3a0d08').rect(9, 9, 2, 2, '#3a0d08').rect(5, 13, 5, 1, '#3a0d08');
        p.px('#fff6c8', [4, 9], [9, 9]);
        p.px('#ffb347', [2, 4 + f], [12, 3 - f + 1], [11, 1 + f]);
      });
    },
  },
  bone_totem: {
    size: [18, 26],
    fps: 3,
    draw: (p, f) => {
      p.rect(4, 22, 10, 3, '#6b6478').rect(8, 8, 2, 15, '#8a7a58');
      skull(p, 8.5, 18, 4);
      skull(p, 8.5, 11, 4);
      p.both(() => p.line(5, 5, 2, 1, '#cdbf98'));
      skull(p, 8.5, 5, 4, f ? '#d07bff' : '#9b4fe0');
    },
  },
  crystal_turret: {
    size: [18, 24],
    fps: 3,
    draw: (p, f) => {
      p.ell(8.5, 21, 7, 2, '#5b6076').rect(5, 17, 8, 3, '#747a92');
      p.poly(
        [
          [8, 1 + f],
          [13, 8 + f],
          [8, 16 + f],
          [4, 8 + f],
        ],
        '#5cc4ee',
      );
      p.poly(
        [
          [8, 1 + f],
          [8, 16 + f],
          [4, 8 + f],
        ],
        '#a5e6ff',
      );
      p.poly(
        [
          [2, 12],
          [4, 9],
          [5, 15],
        ],
        '#3f9ed0',
      ).poly(
        [
          [13, 15],
          [14, 10],
          [16, 13],
        ],
        '#3f9ed0',
      );
      p.raw(() => p.px('#ffffff', [7, 6 + f], [7, 7 + f], [6, 8 + f]));
    },
  },
  // Kultista s lebkou na holi a ohněm v ruce.
  rust_gunner: {
    size: [24, 24],
    fps: 4,
    draw: (p, f) => {
      p.line(3, 6, 4, 22, '#7a4a2a');
      skull(p, 3, 4, 2.6);
      p.poly(
        [
          [9, 9 + f],
          [15, 9 + f],
          [19, 22],
          [6, 22],
        ],
        '#33303e',
      );
      p.poly(
        [
          [11, 11 + f],
          [13, 11 + f],
          [14, 22],
          [10, 22],
        ],
        '#1e1c28',
      );
      p.line(8, 12 + f, 5, 13, '#3e3a4c', 2).line(15, 12 + f, 19, 13, '#3e3a4c', 2);
      p.ell(12, 6 + f, 4.5, 4.5, '#3e3a4c').poly(
        [
          [10, 2 + f],
          [14, 2 + f],
          [12, 0 + f],
        ],
        '#3e3a4c',
      );
      p.raw(() =>
        p
          .ell(12, 7 + f, 2.7, 2.7, '#08060c')
          .px('#ff3b3b', [11, 7 + f], [13, 7 + f])
          .rect(11, 14 + f, 3, 1, '#d9a02c'),
      );
      flame(p, 20, 12, 2, f);
    },
  },
  // Létající lebka s ohnivým ocasem.
  flying_skull: {
    size: [16, 18],
    fps: 6,
    draw: (p, f) => {
      p.raw(() =>
        p
          .poly(
            [
              [4, 4],
              [11, 4],
              [8 + f, 0],
            ],
            '#6d4bd0',
          )
          .poly(
            [
              [5, 5],
              [10, 5],
              [7, 2 - f],
            ],
            '#a78bff',
          ),
      );
      p.ell(7.5, 8, 5.2, 4.5, '#e4e0dc').rect(4, 11, 7, 2, '#d8d2cc');
      p.rect(5, 14 + f, 6, 2, '#c4bdb8');
      p.raw(() => {
        p.rect(4, 7, 3, 3, '#1a0c14').rect(9, 7, 3, 3, '#1a0c14').rect(7, 11, 2, 1, '#1a0c14');
        p.px('#ff3b3b', [5, 8], [10, 8]).px('#5a5058', [5, 12], [7, 12], [9, 12]);
      });
    },
  },
  // Rudý duch: prázdný plášť, prolétá zdmi.
  red_ghost: {
    size: [18, 24],
    fps: 5,
    draw: (p, f) => {
      p.poly(
        [
          [5, 7],
          [12, 7],
          [15, 16],
          [14 + f, 21],
          [11, 18],
          [9, 22 - f],
          [6, 18],
          [2 + f, 21],
          [3, 14],
        ],
        '#a02a36',
      );
      p.line(7, 11, 5, 18, '#6e1a28').line(11, 11, 12, 18, '#6e1a28');
      p.ell(8.5, 5, 4.5, 4, '#b83440');
      p.raw(() => p.ell(9, 5.5, 3, 2.7, '#080408').px('#ff9a8a', [8, 5], [11, 5]));
    },
  },
  // Vrah: tmavá kápě a lesklá dýka.
  assassin: {
    size: [20, 22],
    fps: 5,
    draw: (p, f) => {
      p.poly(
        [
          [7, 9 + f],
          [13, 9 + f],
          [16, 20],
          [4, 20],
        ],
        '#2f3b3a',
      );
      p.line(10, 12 + f, 10, 20, '#1b2423');
      p.ell(10, 6 + f, 4.8, 4.6, '#3a4a48').poly(
        [
          [8, 2 + f],
          [12, 2 + f],
          [11, 0 + f],
        ],
        '#3a4a48',
      );
      p.rect(8, 6 + f, 5, 3, '#e0a27c');
      p.raw(() => p.rect(7, 5 + f, 6, 1, '#101616').px('#b2f5d0', [9, 6 + f], [12, 6 + f]));
      p.line(6, 12 + f, 3, 13 + f, '#3a4a48', 2);
      p.raw(() =>
        p
          .line(3, 12 + f, 1, 7 + f, '#eef3f7')
          .line(4, 12 + f, 2, 8 + f, '#a9b3c4')
          .px('#ffffff', [1, 6 + f]),
      );
    },
  },
  // Přízrak: bílý plášť, černé cáry místo rukou.
  wraith: {
    size: [26, 26],
    fps: 4,
    draw: (p, f) => {
      p.poly(
        [
          [9, 8],
          [2, 9 + f],
          [1, 13 + f],
          [5, 12],
          [4, 16],
          [10, 14],
        ],
        '#1d2430',
      );
      p.poly(
        [
          [16, 8],
          [23, 9 - f + 1],
          [24, 13],
          [20, 12],
          [21, 16],
          [15, 14],
        ],
        '#1d2430',
      );
      p.poly(
        [
          [9, 8],
          [16, 8],
          [19, 20],
          [17, 24 - f],
          [14, 21],
          [11, 24],
          [8, 20],
          [5, 23 + f],
          [7, 14],
        ],
        '#c4d0de',
      );
      p.poly(
        [
          [12, 10],
          [14, 10],
          [16, 21],
          [12, 22],
        ],
        '#141a24',
      );
      p.ell(12.5, 5, 4, 4.2, '#dfe8f2').poly(
        [
          [9, 3],
          [6, 1],
          [11, 1],
        ],
        '#dfe8f2',
      );
      p.raw(() => p.ell(13, 6, 2.4, 2.8, '#070a10').px('#7fe0ff', [12, 5], [14, 5]));
    },
  },
  // Padlý křižák: kbelíková přilba, velký štít (zepředu ho nezraníš).
  fallen_crusader: {
    size: [24, 25],
    fps: 3,
    draw: (p, f) => {
      p.rect(8, 21, 3, 3, '#5a6075').rect(13, 21, 3, 3, '#5a6075');
      p.poly(
        [
          [7, 10 + f],
          [16, 10 + f],
          [18, 21],
          [5, 21],
        ],
        '#cfc8bc',
      );
      p.raw(() => p.rect(11, 11 + f, 2, 10 - f, '#a02a36').rect(8, 14 + f, 8, 2, '#a02a36'));
      p.rect(8, 2 + f, 8, 8, '#8b95a8').rect(11, 2 + f, 2, 8, '#b4bccb');
      p.raw(() =>
        p
          .rect(8, 5 + f, 8, 1, '#0c0a12')
          .px('#ff4a4a', [10, 5 + f], [13, 5 + f])
          .px('#3a3f50', [9, 8 + f], [14, 8 + f]),
      );
      p.poly(
        [
          [15, 10 + f],
          [22, 10 + f],
          [22, 17 + f],
          [18, 22 + f],
          [15, 17 + f],
        ],
        '#ddd6c8',
      );
      p.raw(() => p.rect(18, 11 + f, 2, 9, '#a02a36').rect(16, 13 + f, 6, 2, '#a02a36'));
      p.line(3, 6 + f, 5, 16 + f, '#b4bccb', 2).rect(3, 15 + f, 5, 1, '#c9a04a');
    },
  },
};

// ---------------------------------------------------------------- bossové

const BOSSES: Record<string, { size: [number, number]; draw: Draw }> = {
  // Hořící smrťák s pochodní.
  crypt_shaman: {
    size: [46, 50],
    draw: (p, f) => {
      p.line(9, 14, 14, 30, '#6b4326', 2);
      p.poly(
        [
          [17, 16],
          [31, 16],
          [36, 30],
          [33, 40 + f * 2],
          [29, 36],
          [26, 47 - f],
          [22, 38],
          [18, 45 + f],
          [15, 36],
          [14, 26],
        ],
        '#5c1420',
      );
      p.poly(
        [
          [21, 20],
          [27, 20],
          [28, 40],
          [23, 42],
        ],
        '#36101a',
      );
      p.line(18, 22, 17, 36, '#7e1e2c').line(30, 22, 32, 34, '#7e1e2c');
      p.poly(
        [
          [18, 18],
          [12, 24],
          [11, 31],
          [16, 30],
          [20, 24],
        ],
        '#7e1e2c',
      ); // rukávy
      p.poly(
        [
          [30, 18],
          [38, 22],
          [42, 28 + f],
          [38, 29],
          [37, 33],
          [31, 25],
        ],
        '#7e1e2c',
      );
      p.line(12, 29, 14, 31, '#cdbb92', 2)
        .line(38, 30, 37, 36, '#cdbb92')
        .line(40, 30, 40, 35, '#cdbb92');
      p.ell(24, 10, 8, 8.5, '#94222e').poly(
        [
          [29, 4],
          [37, 2 + f],
          [38, 5 + f],
          [31, 9],
        ],
        '#94222e',
      );
      p.poly(
        [
          [15, 17],
          [33, 17],
          [29, 22],
          [19, 22],
        ],
        '#b03440',
      );
      p.raw(() => p.ell(23.5, 11, 5.5, 6, '#12060a'));
      skull(p, 23.5, 10.5, 4.6, '#ff8a2b', '#b99f72');
      flame(p, 9, 11, 4, f);
      p.raw(() => p.px('#ff9a35', [4, 5 + f], [14, 3 - f + 1], [40, 14 + f], [36, 10 - f]));
    },
  },
  // Vlkodlak.
  rust_knight: {
    size: [50, 44],
    draw: (p, f) => {
      p.poly(
        [
          [16, 28],
          [24, 28],
          [24, 36],
          [21, 40],
          [14, 40],
          [15, 35],
        ],
        '#565a78',
      );
      p.poly(
        [
          [29, 27],
          [37, 28],
          [39, 34],
          [37, 40],
          [30, 40],
          [31, 35],
        ],
        '#4a4e6a',
      );
      p.both(() => {});
      p.poly(
        [
          [11, 10],
          [28, 7],
          [36, 14],
          [35, 28],
          [18, 31],
          [11, 22],
        ],
        '#7c81a4',
      ); // trup
      p.poly(
        [
          [17, 16],
          [28, 15],
          [28, 28],
          [20, 29],
        ],
        '#a4a9c8',
      );
      p.poly(
        [
          [10, 11],
          [4, 18],
          [3, 28 + f],
          [8, 32 + f],
          [11, 28],
          [10, 21],
          [15, 16],
        ],
        '#8a8fb2',
      ); // paže
      p.poly(
        [
          [34, 14],
          [42, 18],
          [46, 26 + f],
          [43, 31 + f],
          [39, 27],
          [35, 22],
        ],
        '#8a8fb2',
      );
      p.poly(
        [
          [8, 12],
          [13, 3],
          [18, 6],
          [22, 2],
          [26, 6],
          [30, 3],
          [31, 12],
          [20, 14],
        ],
        '#3e4160',
      ); // hříva
      p.poly(
        [
          [25, 6],
          [27, 0],
          [30, 5],
        ],
        '#565a78',
      ).poly(
        [
          [33, 6],
          [37, 1],
          [37, 8],
        ],
        '#565a78',
      );
      p.ell(32, 11, 6.5, 6, '#8a8fb2');
      p.poly(
        [
          [33, 11],
          [43, 12],
          [44, 15],
          [34, 19],
        ],
        '#a4a9c8',
      );
      p.poly(
        [
          [33, 17],
          [42, 17 + f],
          [40, 20 + f],
          [33, 20],
        ],
        '#7c81a4',
      );
      p.raw(() => {
        p.rect(42, 11, 3, 2, '#14121c').rect(34, 16, 8, 1, '#3c0f1e');
        for (const x of [35, 37, 39, 41]) p.px('#f6edd4', [x, 16], [x, 17]);
        p.rect(31, 9, 3, 2, '#ff2f3f').rect(36, 9, 2, 2, '#ff2f3f').px('#ffd0c0', [32, 9], [36, 9]);
        for (const x of [3, 5, 7]) p.px('#f0ead8', [x, 32 + f], [x, 33 + f]);
        for (const x of [40, 42, 44]) p.px('#f0ead8', [x, 31 + f], [x, 32 + f]);
        for (const x of [14, 17, 31, 34]) p.px('#f0ead8', [x, 41]);
      });
    },
  },
  // Padlý serafín: zlatá zbroj, křídla, svatozář.
  reactor_core: {
    size: [58, 48],
    draw: (p, f) => {
      p.raw(() => p.ell(28.5, 10, 11, 10, '#f0b83c').ell(28.5, 10, 9, 8, '#fff0b8'));
      p.both(() => {
        const u = f * 2;
        p.poly(
          [
            [22, 18],
            [14, 6 - f + 1],
            [6, 2 + u],
            [1, 8 + u],
            [3, 20 + u],
            [10, 30],
            [20, 28],
          ],
          '#c98a24',
        );
        for (const [a, b, c, d] of [
          [20, 19, 3, 9],
          [20, 22, 4, 16],
          [20, 25, 7, 23],
          [21, 27, 11, 29],
        ] as const)
          p.line(a, b, c, d + u, '#efbc48', 2);
      });
      p.rect(23, 36, 5, 10, '#c0902c').rect(30, 36, 5, 10, '#c0902c');
      p.poly(
        [
          [22, 30],
          [35, 30],
          [38, 40],
          [31, 38],
          [29, 43],
          [26, 38],
          [19, 40],
        ],
        '#3f7fc0',
      );
      p.poly(
        [
          [20, 17],
          [37, 17],
          [35, 31],
          [22, 31],
        ],
        '#e0ac3c',
      );
      p.both(() => p.ell(18.5, 20, 4, 3.6, '#f0c552').ell(17, 27, 2.6, 4.5, '#b9862a'));
      p.poly(
        [
          [22, 16],
          [35, 16],
          [32, 19],
          [25, 19],
        ],
        '#2f6aa8',
      );
      p.ell(28.5, 11, 5, 5.5, '#e6b444').rect(27, 5, 3, 11, '#f6d67a');
      p.both(() => p.line(24, 7, 20, 2, '#f6d67a', 1));
      p.raw(() => {
        p.rect(24, 10, 10, 2, '#1c1208')
          .rect(28, 10, 2, 5, '#1c1208')
          .px('#ff5a3a', [25, 10], [32, 10]);
        p.rect(28, 21, 2, 8, '#ffffff').rect(25, 23, 8, 2, '#ffffff');
        p.rect(12, 20, 2, 24, '#eef3f7')
          .rect(9, 31, 8, 2, '#ffe9a0')
          .px('#ffffff', [12, 45], [13, 45]);
      });
    },
  },
  // Arcimág: černá róba, hůl s lebkou, v ruce runový oheň.
  archmage: {
    size: [44, 48],
    draw: (p, f) => {
      p.line(6, 9, 8, 45, '#5c3a22', 2);
      skull(p, 6.5, 6, 4.5, '#b45cff');
      p.poly(
        [
          [16, 17],
          [28, 17],
          [36, 40],
          [33, 46 - f],
          [28, 42],
          [23, 46],
          [17, 42],
          [11, 46 - f],
          [10, 38],
        ],
        '#2c2744',
      );
      p.poly(
        [
          [20, 20],
          [24, 20],
          [28, 44],
          [17, 44],
        ],
        '#443a72',
      );
      p.poly(
        [
          [16, 19],
          [9, 24],
          [7, 30],
          [13, 31],
          [18, 26],
        ],
        '#3a3360',
      );
      p.poly(
        [
          [28, 19],
          [35, 23],
          [38, 29],
          [32, 30],
          [27, 26],
        ],
        '#3a3360',
      );
      p.ell(22, 11, 7.5, 8, '#3a3360').poly(
        [
          [17, 5],
          [27, 5],
          [23, 0],
        ],
        '#3a3360',
      );
      p.raw(() => {
        p.ell(22, 12, 4.8, 5.2, '#07050e');
        p.rect(18, 11, 3, 2, '#c07bff')
          .rect(24, 11, 3, 2, '#c07bff')
          .px('#ffffff', [19, 11], [25, 11]);
        p.rect(19, 27, 7, 2, '#f0c552').rect(21, 29, 3, 3, '#f0c552').px('#c07bff', [22, 30]);
        for (const y of [34, 37, 40]) p.px('#c07bff', [22, y], [21, y + 1], [23, y + 1]);
      });
      flame(p, 37, 24, 4, f, ['#6d35c8', '#b06cff', '#f0d8ff']);
    },
  },
  // Mortis: černá zbroj, potrhaný plášť, zelený oheň v přilbě, obří meč.
  dread_knight: {
    size: [48, 48],
    draw: (p, f) => {
      p.poly(
        [
          [12, 14],
          [34, 14],
          [40, 38 + f],
          [35, 35],
          [31, 44 - f],
          [24, 38],
          [17, 45],
          [13, 36],
          [7, 41 + f],
        ],
        '#4c1326',
      );
      p.rect(16, 32, 6, 13, '#343a4c').rect(25, 32, 6, 13, '#343a4c');
      p.rect(15, 37, 8, 2, '#5a6280').rect(24, 37, 8, 2, '#5a6280');
      p.poly(
        [
          [14, 16],
          [33, 16],
          [31, 32],
          [16, 32],
        ],
        '#3a4156',
      );
      p.rect(22, 17, 3, 15, '#5a6280');
      p.both(() => {
        p.ell(12.5, 18, 5, 4.5, '#4a526c').poly(
          [
            [8, 15],
            [6, 9],
            [12, 14],
          ],
          '#6a7391',
        );
        p.ell(11, 26, 2.8, 5, '#343a4c');
      });
      p.ell(23.5, 9, 6, 7, '#4a526c').both(() =>
        p.poly(
          [
            [18, 6],
            [13, 1],
            [19, 3],
          ],
          '#6a7391',
        ),
      );
      p.raw(() => {
        p.rect(18, 8, 12, 3, '#05070a').rect(22, 8, 4, 7, '#05070a');
        p.rect(19, 8, 3, 2, '#5dff8a').rect(26, 8, 3, 2, '#5dff8a').px('#e0ffe8', [20, 8], [27, 8]);
        p.poly(
          [
            [20, 3],
            [27, 3],
            [23 + f * 2, -2],
          ],
          '#3cd070',
        );
      });
      p.poly(
        [
          [38, 4],
          [42, 4],
          [42, 32],
          [38, 32],
        ],
        '#9aa4b8',
      ).line(40, 5, 40, 30, '#dde4ee');
      p.poly(
        [
          [38, 4],
          [42, 4],
          [40, 0],
        ],
        '#dde4ee',
      )
        .rect(34, 32, 12, 2, '#8a6a34')
        .rect(39, 34, 2, 8, '#5c3a22');
    },
  },
  // Trnová matka: květ s tlamou, listy, trnité šlahouny.
  thorn_mother: {
    size: [54, 50],
    draw: (p, f) => {
      p.both(() => {
        p.line(24, 40, 12, 44, '#3f7a36', 3)
          .line(12, 44, 4, 36 - f, '#3f7a36', 3)
          .line(4, 36 - f, 3, 28 + f, '#58994a', 2);
        p.poly(
          [
            [22, 38],
            [10, 30],
            [5, 33],
            [12, 39],
          ],
          '#4f9444',
        );
      });
      p.poly(
        [
          [23, 26],
          [30, 26],
          [33, 46],
          [20, 46],
        ],
        '#3f7a36',
      );
      p.ell(26.5, 46, 12, 2.5, '#5a3a24');
      p.both(() => {
        p.ell(14, 8 + f, 6, 5.5, '#b82a5e')
          .ell(9.5, 18, 6, 5.5, '#a4224f')
          .ell(15, 27 - f, 6, 5, '#b82a5e');
      });
      p.ell(26.5, 4.5, 6, 4, '#cf3a70');
      p.ell(26.5, 17, 12.5, 11.5, '#dc4c80');
      p.raw(() => {
        p.ell(26.5, 19, 9.5, 6.5 + f * 0.7, '#2a0612').ell(26.5, 22, 5, 3, '#8f2338');
        p.both(() => {
          for (const x of [18, 21, 24])
            p.poly(
              [
                [x, 13],
                [x + 2, 13],
                [x + 1, 17],
              ],
              '#f6edd4',
            ).poly(
              [
                [x, 25 + f],
                [x + 2, 25 + f],
                [x + 1, 21 + f],
              ],
              '#f6edd4',
            );
          p.ell(20, 9, 2, 1.6, '#ffe14d').rect(20, 8, 1, 3, '#2a0612');
          p.px('#efe3c2', [2, 30], [6, 35], [9, 42], [15, 41]);
        });
      });
    },
  },
  // Ignarax: drak s rozevřenými křídly.
  ember_dragon: {
    size: [66, 50],
    draw: (p, f) => {
      const u = f * 3;
      p.both(() => {
        p.poly(
          [
            [27, 20],
            [18, 6 + u],
            [2, 2 + u],
            [5, 14 + u],
            [3, 24 + u],
            [11, 21 + u],
            [14, 30],
            [20, 25],
            [26, 32],
          ],
          '#e0a030',
        );
        for (const [x, y] of [
          [2, 2],
          [3, 24],
          [14, 30],
        ] as const)
          p.line(20, 9 + u, x, y + (y === 30 ? 0 : u), '#9c2420', 1);
        p.line(27, 20, 18, 7 + u, '#c4342a', 3).line(18, 6 + u, 2, 2 + u, '#c4342a', 2);
      });
      p.line(38, 40, 52, 44, '#a82a24', 4)
        .line(52, 44, 60, 38 + f, '#a82a24', 3)
        .poly(
          [
            [59, 38 + f],
            [64, 33 + f],
            [63, 41 + f],
          ],
          '#e0a030',
        );
      p.both(() =>
        p.poly(
          [
            [22, 34],
            [27, 32],
            [28, 44],
            [20, 46],
            [19, 42],
          ],
          '#b02c26',
        ),
      );
      p.ell(32.5, 30, 9.5, 12, '#cc3a2c').ell(32.5, 32, 5.5, 9, '#eab054');
      for (const y of [27, 31, 35, 38]) p.rect(28, y, 10, 1, '#b8742e');
      p.poly(
        [
          [27, 22],
          [38, 22],
          [37, 12],
          [28, 12],
        ],
        '#cc3a2c',
      );
      p.poly(
        [
          [25, 6],
          [40, 6],
          [41, 12],
          [37, 20],
          [28, 20],
          [24, 12],
        ],
        '#dc4632',
      );
      p.both(() =>
        p.poly(
          [
            [26, 7],
            [21, 1],
            [24, 0],
            [29, 5],
          ],
          '#ece0c0',
        ),
      );
      p.raw(() => {
        p.rect(26, 9, 4, 2, '#ffe14d')
          .rect(36, 9, 4, 2, '#ffe14d')
          .rect(28, 9, 1, 2, '#1a0808')
          .rect(37, 9, 1, 2, '#1a0808');
        p.px('#3a0a0a', [30, 14], [35, 14])
          .rect(28, 17, 10, 2, '#3a0a0a')
          .rect(30, 18, 6, 2, '#ff9a35');
        for (const x of [28, 31, 34, 37]) p.px('#f6edd4', [x, 17]);
        for (const x of [19, 22, 25, 40, 43, 46]) p.px('#f0ead8', [x, 46]);
      });
    },
  },
};

function anim(size: [number, number], draw: Draw, fps: number): PixelSprite {
  return toSprite(
    [0, 1].map((f) => {
      const p = new Painter(size[0], size[1]);
      draw(p, f);
      return p;
    }),
    fps,
  );
}

export const DARK_ENEMY_IDS = Object.keys(ENEMIES);
export function darkEnemy(id: string): PixelSprite | null {
  const e = ENEMIES[id];
  return e ? anim(e.size, e.draw, e.fps) : null;
}
export function darkBoss(id: string): PixelSprite | null {
  const b = BOSSES[id];
  return b ? anim(b.size, b.draw, 3) : null;
}
