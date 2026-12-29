import { Painter, toSprite } from './painter';
import type { PixelSprite } from './PixelArt';

/*
 * Nový „kamenný“ styl (temná fantasy): větší a podrobnější sprity než původní 12×16.
 * Vše je vlastní kresba. '.' průhledná, 'o' obrys.
 */

const O = '#15121f';

// ---------------------------------------------------------------- Sister Maren (18×24)

const MAREN_TOP = [
  '......oooooo......',
  '....oovvvvvvoo....',
  '...ovvVVVVvvvvo...',
  '...ovVwwwwwwvvo...',
  '..ovvwwwwwwwwvvo..',
  '..ovvwhhsshhwvvo..',
  '..ovvwssssssSvvo..',
  '..ovvwsessesSvvo..',
  '..ovvwsessesSvvo..',
  '..ovvvsssssSvvvo..',
  '..oovvvwwwwvvvoo..',
  '..ommowwggwwommo..',
  '.onmMowwggwwoMmno.',
  '.onmovggggggvomno.',
  '.omMovwwggwwvoMmo.',
  '.ossovrryyrrvosso.',
  '.ooovvwwggwwvvooo.',
  '..ovvvwwwwwWvvvo..',
  '..ovVvwwwwwWvVvo..',
  '.ovvVvwwwwwWvVvvo.',
  '.ovvvowwwwWWovvvo.',
];
const MAREN_LEGS = {
  stand: ['.ooonmowWWwonmooo.', '...onmo....onmo...', '...orro....orro...'],
  stride: ['.oonmoowWWwoonmoo.', '..onmo......onmo..', '..orro......orro..'],
  cross: ['.ooonmowWWwonmooo.', '....onmo..onmo....', '....orro..orro....'],
};
const MAREN_PALETTE = {
  o: O,
  v: '#46426b',
  V: '#736ea3',
  w: '#f4f0e6',
  W: '#c5bfce',
  s: '#f3cba6',
  S: '#d79f7c',
  e: '#2f6fc4',
  h: '#7a4630',
  g: '#eec355',
  y: '#ffe9a0',
  m: '#a9b3c4',
  n: '#dde4ee',
  M: '#6d7689',
  r: '#8a4a30',
};

export function marenSprites(): { idle: PixelSprite; walk: PixelSprite } {
  const f = (legs: string[]) => [...MAREN_TOP, ...legs];
  const stand = f(MAREN_LEGS.stand);
  // Nádech: horní část o pixel níž, nohy zůstanou.
  const breathe = ['.'.repeat(18), ...MAREN_TOP.slice(0, 20), ...MAREN_LEGS.stand];
  return {
    idle: { frames: [stand, breathe], palette: MAREN_PALETTE, fps: 2 },
    walk: {
      frames: [f(MAREN_LEGS.stride), breathe, f(MAREN_LEGS.cross), breathe],
      palette: MAREN_PALETTE,
      fps: 9,
    },
  };
}

// ---------------------------------------------------------------- truhla a mimik (20×20)

const LID = [
  '...oooooooooooooo...',
  '..omkkkkkkkkkkkkmo..',
  '.onmKKKKKnmKKKKKmno.',
  '.omkkkkkkyykkkkkkmo.',
  '.omKKKKKKyyKKKKKKmo.',
  '.onnnnnnnnnnnnnnmmo.',
];
const BOX = [
  '.onnnnnnnnnnnnnnmmo.',
  '.omkkkkkkyykkkkkkmo.',
  '.omKKKKKKyyKKKKKKmo.',
  '.omkkkkkkkkkkkkkkmo.',
  '.omKKKKKKKKKKKKKKmo.',
  '.ommMMMMMMMMMMMMMmo.',
  '..oooooooooooooooo..',
];
const EMPTY = '....................';

const MIMIC_OPEN = [
  ...LID,
  '.otRtRRtRRRRtRRtRto.',
  '.otRRgeRRRRRRegRRto.',
  '.orRRRRRRRRRRRRRRro.',
  '.orRRRRppppppRRRRro.',
  '.orRtRppppppppRtRro.',
  '.ottRtppPPPPpptRtto.',
  '.onnnnmpppppPmnnnmo.',
  '.omkkkkppppPPkkkkmo.',
  '.omKKKKpppPPpKKKKmo.',
  '.omkkkkkppppkkkkkmo.',
  '.omKKKKKoppoKKKKKmo.',
  '.ommMMMMMooMMMMMmmo.',
  '..oooooooooooooooo..',
  EMPTY,
];
const MIMIC_BITE = [
  EMPTY,
  EMPTY,
  EMPTY,
  EMPTY,
  ...LID,
  '.otrtrrtrrrrtrrtrto.',
  '.orgetrtrttrtrtegro.',
  ...BOX,
  EMPTY,
];

export const CHEST_PALETTE = {
  o: O,
  k: '#a5673a',
  K: '#74432a',
  m: '#8b92a5',
  n: '#c3cad8',
  M: '#5a6075',
  y: '#f0c552',
  t: '#f6edd4',
  r: '#9c2a40',
  R: '#3c0f1e',
  p: '#e8718a',
  P: '#b8445f',
  g: '#ffe14d',
  e: O,
};

export const MIMIC: PixelSprite = {
  frames: [MIMIC_OPEN, MIMIC_BITE],
  palette: CHEST_PALETTE,
  fps: 6,
};

/** Obyčejná truhla – zavřená vypadá úplně stejně jako mimik v převleku. */
export const CHEST_CLOSED: PixelSprite = {
  frames: [[...LID, ...BOX]],
  palette: CHEST_PALETTE,
};
export const CHEST_OPEN: PixelSprite = {
  frames: [
    [
      '..oooooooooooooooo..',
      '.onmKKKKKKKKKKKKmno.',
      '.omKRRRRRRRRRRRRKmo.',
      '.omRRRRRRRRRRRRRRmo.',
      '.omRRRyyRRyRRyyRRmo.',
      '.omRyyyyyyyyyyyyRmo.',
      ...BOX,
    ],
  ],
  palette: CHEST_PALETTE,
};

// ---------------------------------------------------------------- svaté kladivo (24×13)

export const HOLY_HAMMER: PixelSprite = {
  frames: [
    [
      '..............ooooooooo.',
      '.............onnnnnnnnmo',
      '.............onmmmmmmmMo',
      '.............onmmgggmmMo',
      '.............onmmmgmmmMo',
      'ooooooooooooognmgggggmMo',
      'ygrrrRrrrRrrrgnmmmgmmmMo',
      'ooooooooooooognmmmgmmmMo',
      '.............onmmmgmmmMo',
      '.............onmmmmmmmMo',
      '.............omMMMMMMMMo',
      '..............ooooooooo.',
    ],
  ],
  palette: {
    o: O,
    n: '#e4eaf3',
    m: '#b3bccb',
    M: '#727b8e',
    g: '#f0c552',
    y: '#ffe9a0',
    r: '#9a5a38',
    R: '#6d3c24',
  },
};

// ---------------------------------------------------------------- dekorace

const SKULL = ['.oooooo.', 'obbbbbBo', 'oeebeeBo', 'oeebeeBo', 'obbebbBo', '.obobBo.', '..oooo..'];
/** Hromádka: dvě lebky dole, jedna nahoře (skládá se z jedné kresby). */
function skullPile(): string[] {
  const g = Array.from({ length: 12 }, () => Array<string>(17).fill('.'));
  for (const [x0, y0] of [
    [4, 0],
    [0, 5],
    [9, 5],
  ] as const)
    SKULL.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        if (ch !== '.') g[y0 + y]![x0 + x] = ch;
      }),
    );
  return g.map((r) => r.join(''));
}
export const SKULL_PILE: PixelSprite = {
  frames: [skullPile()],
  palette: { o: O, b: '#efe3c2', B: '#b9a47e', e: '#2a1f2c' },
};

const TORCH: PixelSprite = {
  frames: [
    [
      '....f.....',
      '....ff....',
      '...fFff...',
      '..ffFFff..',
      '..fFyyFf..',
      '..fFyyFf..',
      '...FyyF...',
      '..onmmMo..',
      '...omMo...',
      '....oo....',
      '....rR....',
      '....rR....',
    ],
  ],
  palette: {
    o: O,
    f: '#e8562a',
    F: '#ff9a35',
    y: '#ffe88a',
    n: '#c3cad8',
    m: '#8b92a5',
    M: '#5a6075',
    r: '#8a5434',
    R: '#5c3420',
  },
};

/** Plamen podle světa: oranžový, zlatý, ledově modrý. */
const FLAMES = [
  ['#e8562a', '#ff9a35', '#ffe88a'],
  ['#c9962a', '#ffd24a', '#fff6c0'],
  ['#2a6ae8', '#5cb8ff', '#e0f6ff'],
] as const;
export function torchSprite(world: number): PixelSprite {
  const [f, F, y] = FLAMES[(world - 1) % FLAMES.length]!;
  return { ...TORCH, palette: { ...TORCH.palette, f, F, y } };
}
/** Barva záře pochodní a svíček (tint). */
export const GLOW_COLORS = [0xffb060, 0xffe070, 0x60b0ff] as const;

/** Truhly: zbraňová modrá, bossova tmavá se zlatým kováním. */
export function chestVariant(kind: 'weapon' | 'boss', open: boolean): PixelSprite {
  const base = open ? CHEST_OPEN : CHEST_CLOSED;
  const extra: Record<string, string> =
    kind === 'weapon'
      ? { k: '#4a76c4', K: '#2f4f8c' }
      : { k: '#7a2440', K: '#4c1428', m: '#d29a34', n: '#ffd97a', M: '#8a5f1c' };
  return { ...base, palette: { ...base.palette, ...extra } };
}

// ---------------------------------------------------------------- rekvizity

const one = (w: number, h: number, fn: (p: Painter) => void): PixelSprite => {
  const p = new Painter(w, h);
  fn(p);
  return toSprite([p], 1);
};
export const PROPS: Record<string, PixelSprite> = {
  crate: one(16, 16, (p) => {
    p.rect(1, 1, 14, 14, '#74432a');
    for (const y of [3, 6, 9]) p.rect(3, y, 10, 3, '#a5673a');
    p.line(3, 11, 12, 3, '#8a5434', 2);
    for (const [x, y] of [
      [1, 1],
      [12, 1],
      [1, 12],
      [12, 12],
    ] as const)
      p.rect(x, y, 3, 3, '#8b92a5');
  }),
  barrel: one(14, 17, (p) => {
    p.ell(6.5, 8, 5.5, 7, '#a33a2a').rect(2, 2, 10, 13, '#a33a2a');
    p.rect(5, 2, 2, 13, '#b84a34').rect(1, 4, 12, 2, '#5a6075').rect(1, 11, 12, 2, '#5a6075');
    p.raw(() =>
      p
        .poly(
          [
            [6, 6],
            [7, 6],
            [9, 10],
            [4, 10],
          ],
          '#ffd24a',
        )
        .rect(6, 7, 1, 2, '#1a1220'),
    );
  }),
  door: one(16, 16, (p) => {
    for (const x of [1, 5, 9, 13]) p.rect(x, 0, 2, 16, '#7b8397');
    p.rect(0, 3, 16, 2, '#5a6075').rect(0, 11, 16, 2, '#5a6075');
    p.raw(() => {
      for (const x of [1, 5, 9, 13]) p.px('#c3cad8', [x, 3], [x, 11]);
    });
  }),
  candle: one(8, 12, (p) => {
    p.rect(2, 6, 3, 5, '#e8dcbc').rect(1, 9, 5, 2, '#d6c69c');
    p.raw(() => p.px('#ff9a35', [3, 2], [2, 3], [4, 3]).px('#ffe88a', [3, 3], [3, 4]));
  }),
  portal_arch: one(46, 52, (p) => {
    p.rect(4, 44, 38, 7, '#5b6076').rect(1, 48, 44, 3, '#747a92');
    p.both(() => {
      for (const y of [18, 26, 34])
        p.rect(2, y, 8, 8, '#747a92').raw(() => p.rect(5, y + 2, 1, 4, '#4be0c8'));
      p.rect(1, 42, 10, 5, '#8a90a8').rect(1, 15, 10, 4, '#8a90a8');
      p.poly(
        [
          [3, 14],
          [9, 6],
          [14, 9],
          [10, 15],
        ],
        '#747a92',
      ).poly(
        [
          [10, 6],
          [17, 2],
          [19, 7],
          [14, 9],
        ],
        '#7b8199',
      );
    });
    p.rect(18, 2, 10, 6, '#8a90a8').poly(
      [
        [22, 0],
        [23, 0],
        [26, 4],
        [23, 9],
        [22, 9],
        [19, 4],
      ],
      '#4be0c8',
    );
  }),
  portal: one(28, 28, (p) => {
    p.raw(() => {
      p.ell(13.5, 13.5, 13, 13, '#0f5f6a').ell(13.5, 13.5, 11, 11, '#1fa79c');
      for (let i = 0; i < 46; i++) {
        const a = i * 0.32;
        const r = 1 + i * 0.22;
        for (const o of [0, Math.PI])
          p.rect(
            Math.round(13 + Math.cos(a + o) * r),
            Math.round(13 + Math.sin(a + o) * r),
            2,
            1,
            i % 3 ? '#7ff5e0' : '#e6fffa',
          );
      }
    });
  }),
};

// ---------------------------------------------------------------- kamenné dlaždice (12 × 16×16)

/** Počet dlaždic v kamenné sadě: 0–7 stejný význam jako původní, 8–10 další podlahy, 11 vršek zdi B. */
export const STONE_TILE_COUNT = 12;

interface StoneTheme {
  floor: [string, string, string];
  seam: string;
  hi: string;
  lo: string;
  /** Kameny zdi: líc A/B, odlesk, stín; vršek A/B, odlesk, stín. */
  face: [string, string, string, string];
  cap: [string, string, string, string];
  growth: [string, string];
  /** Skvrny na podlaze (dlaždice 9): vlhkost, mech, krev. */
  stain: string;
  /** Velké skvrny místo tenkých spár (mech, krev). */
  blotch: boolean;
}

/** Motivy světů: 1 krypta, 2 zarostlé ruiny, 3 krvavá krypta. */
const THEMES: StoneTheme[] = [
  {
    floor: ['#35334d', '#383651', '#33314a'],
    seam: '#2a283e',
    hi: '#3f3d5a',
    lo: '#2e2c44',
    face: ['#5b6076', '#656a80', '#8a90a8', '#434759'],
    cap: ['#747a92', '#7b8199', '#99a0b8', '#5a5f75'],
    growth: ['#3f7a4a', '#66a862'],
    stain: '#35595f',
    blotch: false,
  },
  {
    floor: ['#333a2e', '#373f31', '#30372c'],
    seam: '#262c22',
    hi: '#414a39',
    lo: '#2a3025',
    face: ['#5f5e4c', '#696854', '#918f72', '#454436'],
    cap: ['#77755d', '#7f7d64', '#a3a083', '#5a5946'],
    growth: ['#3f7d2c', '#74b344'],
    stain: '#3f5f2b',
    blotch: true,
  },
  {
    floor: ['#212b3f', '#243046', '#1f283b'],
    seam: '#171e2d',
    hi: '#2d3a54',
    lo: '#1a2233',
    face: ['#34506e', '#3b597a', '#5f86ac', '#233850'],
    cap: ['#44658a', '#4a6d94', '#6f97bd', '#2f4a68'],
    growth: ['#6e1420', '#a3202e'],
    stain: '#5a1420',
    blotch: true,
  },
];

/** Nakreslí sadu světa do canvasu (deterministicky). */
export function paintStoneTiles(ctx: CanvasRenderingContext2D, world: number): void {
  const th = THEMES[(world - 1) % THEMES.length]!;
  const T = 16;
  const px = (c: string, x: number, y: number, w = 1, h = 1) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h);
  };
  // --- podlaha: nepravidelné modrofialové kameny s tmavou spárou
  const F = th.floor;
  const seam = th.seam;
  const layouts: [number, number, number, number][][] = [
    [
      [0, 0, 9, 7],
      [10, 0, 6, 9],
      [0, 8, 5, 8],
      [6, 8, 9, 8],
    ],
    [
      [0, 0, 6, 9],
      [7, 0, 9, 6],
      [7, 7, 5, 9],
      [0, 10, 6, 6],
      [13, 7, 3, 9],
    ],
    [
      [0, 0, 16, 5],
      [0, 6, 7, 10],
      [8, 6, 8, 6],
      [8, 13, 8, 3],
    ],
  ];
  const floor = (x0: number, v: number) => {
    px(seam, x0, 0, T, T);
    layouts[v]!.forEach(([x, y, w, h], i) => {
      px(F[(i + v) % 3]!, x0 + x, y, w, h);
      px(th.hi, x0 + x, y, w, 1); // horní odlesk
      px(th.lo, x0 + x, y + h - 1, w, 1); // spodní stín
      if (w > 5 && h > 5) px(th.hi, x0 + x + 2, y + 3, 2, 1);
    });
  };
  // --- líc zdi: velké otesané bloky
  const face = (x0: number) => {
    px('#1f1d2c', x0, 0, T, T);
    const row = (y: number, xs: [number, number][]) =>
      xs.forEach(([x, w], i) => {
        px(i % 2 ? th.face[1] : th.face[0], x0 + x, y, w, 4);
        px(th.face[2], x0 + x, y, w, 1);
        px(th.face[3], x0 + x, y + 3, w, 1);
      });
    row(3, [
      [0, 7],
      [8, 8],
    ]);
    row(8, [
      [0, 3],
      [4, 8],
      [13, 3],
    ]);
    row(13, [
      [0, 9],
      [10, 6],
    ]);
    px(th.cap[2], x0, 0, T, 1); // hrana vršku zdi
    px(th.cap[0], x0, 1, T, 1);
    px('#12101a', x0, 2, T, 1);
    px('#12101a', x0, T - 1, T, 1);
  };
  // --- vršek zdi
  const cap = (x0: number, v: number) => {
    px(th.cap[3], x0, 0, T, T);
    const blocks: [number, number, number, number][] =
      v === 0
        ? [
            [0, 0, 10, 7],
            [11, 0, 5, 7],
            [0, 8, 6, 7],
            [7, 8, 9, 7],
          ]
        : [
            [0, 0, 7, 9],
            [8, 0, 8, 5],
            [8, 6, 8, 9],
            [0, 10, 7, 5],
          ];
    blocks.forEach(([x, y, w, h], i) => {
      px(i % 2 ? th.cap[1] : th.cap[0], x0 + x, y, w, h);
      px(th.cap[2], x0 + x, y, w, 1);
      px(th.cap[3], x0 + x, y + h - 1, w, 1);
      px(th.cap[3], x0 + x + 2, y + 3, 2, 1);
    });
  };
  floor(0, 0);
  cap(T, 0);
  floor(T * 2, 1);
  face(T * 3);
  floor(T * 4, 0); // prasklá
  for (const [x, y, w, h] of [
    [4, 2, 1, 3],
    [5, 5, 2, 1],
    [7, 6, 1, 3],
    [8, 9, 3, 1],
    [11, 10, 1, 3],
  ] as const)
    px('#1b1929', T * 4 + x, y, w, h);
  face(T * 5); // mech
  for (const [x, y, w, h] of [
    [0, 1, 7, 2],
    [1, 3, 3, 3],
    [5, 3, 1, 2],
    [10, 9, 6, 2],
    [12, 11, 3, 3],
  ] as const) {
    px(th.growth[0], T * 5 + x, y, w, h);
    px(th.growth[1], T * 5 + x, y, w, 1);
  }
  face(T * 6); // praskliny
  for (const [x, y, w, h] of [
    [6, 3, 1, 3],
    [7, 6, 1, 3],
    [5, 9, 2, 1],
    [8, 9, 1, 4],
    [9, 12, 2, 1],
  ] as const)
    px('#15131f', T * 6 + x, y, w, h);
  floor(T * 7, 1); // kosti
  px('#d9ccaa', T * 7 + 3, 9, 7, 1);
  px('#d9ccaa', T * 7 + 2, 8, 2, 1);
  px('#d9ccaa', T * 7 + 2, 10, 2, 1);
  px('#d9ccaa', T * 7 + 9, 8, 2, 1);
  px('#a8987a', T * 7 + 9, 10, 2, 1);
  floor(T * 8, 2);
  floor(T * 9, 2); // vlhký mech ve spárách
  const stains: [number, number, number, number][] = th.blotch
    ? [
        [3, 4, 8, 5],
        [2, 5, 10, 3],
        [5, 3, 4, 8],
        [12, 11, 2, 2],
        [1, 12, 2, 1],
      ]
    : [
        [0, 5, 9, 1],
        [7, 5, 1, 6],
        [3, 4, 3, 1],
        [8, 12, 5, 1],
      ];
  for (const [x, y, w, h] of stains) px(th.stain, T * 9 + x, y, w, h);
  if (th.blotch)
    for (const [x, y] of [
      [4, 5],
      [8, 4],
      [6, 9],
      [9, 6],
    ] as const)
      px(th.growth[0], T * 9 + x, y, 2, 1);
  floor(T * 10, 1); // kamínky, v ruinách a krvavé kryptě rozstříknuté kapky
  if (th.blotch) {
    for (const [x, y, w, h] of [
      [1, 6, 5, 3],
      [2, 5, 3, 5],
      [8, 3, 3, 2],
      [12, 5, 1, 2],
      [7, 10, 2, 2],
      [11, 12, 3, 2],
      [5, 13, 1, 1],
    ] as const)
      px(th.stain, T * 10 + x, y, w, h);
    px(th.growth[0], T * 10 + 2, 6, 2, 1);
    px(th.growth[0], T * 10 + 9, 3, 1, 1);
  } else
    for (const [x, y] of [
      [4, 4],
      [11, 9],
      [6, 12],
    ] as const) {
      px(th.face[2], T * 10 + x, y, 2, 1);
      px(th.seam, T * 10 + x, y + 1, 2, 1);
    }
  cap(T * 11, 1);
}
