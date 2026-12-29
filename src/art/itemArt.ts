import { Painter, toSprite } from './painter';
import type { PixelSprite } from './PixelArt';

/*
 * Střely, pickupy a doplňky v temném fantasy stylu. Klíč = klíč textury.
 * Střely hráče se otáčejí podle směru letu (kresba letí doprava), nepřátelské ne –
 * ty musí být ze všech stran stejné. Kolem kresby je 1 px na obrys.
 */

interface ItemArt {
  size: [number, number];
  /** Barva obrysu; magie a oheň mají tmavý odstín své barvy, věci černý. */
  outline?: string;
  draw: (p: Painter) => void;
}
type Glow = readonly [string, string, string];

const STEEL = '#b3bccb';
const GOLD = '#e8b84a';
const BONE = '#e8dcbc';
const LEATHER = '#5a3a34';

/** Nepřátelská koule: sytý okraj, světlý střed, lesk. Průměr d = šířka bez obrysu. */
function enemyBall(d: number, c: Glow, extra?: (p: Painter) => void): ItemArt {
  const m = (d + 1) / 2;
  const r = (d - 1) / 2 + 0.2; // i nejmenší koule je kulatá, ne kosočtverec
  return {
    size: [d + 2, d + 2],
    draw: (p) => {
      p.raw(() => {
        p.ell(m, m, r, r, c[0])
          .ell(m, m, r * 0.62, r * 0.62, c[1])
          .ell(m, m, r * 0.25, r * 0.25, c[2]);
      });
      extra?.(p);
    },
  };
}

/** Magická střela hráče: koule s ohonem doleva. */
function comet(c: Glow, outline: string, extra?: (p: Painter) => void): ItemArt {
  return {
    size: [15, 10],
    outline,
    draw: (p) => {
      p.raw(() => {
        p.rect(3, 3, 6, 4, c[0]).rect(1, 4, 4, 1, c[0]).rect(2, 6, 3, 1, c[0]);
        p.ell(9.5, 4.5, 3.6, 3.6, c[0]).ell(10, 4.5, 2.3, 2.3, c[1]);
        p.rect(5, 4, 4, 1, c[1]).rect(10, 4, 2, 2, c[2]);
      });
      extra?.(p);
    },
  };
}

function potion(c: string, light: string): ItemArt {
  return {
    size: [10, 13],
    draw: (p) => {
      p.rect(3, 3, 4, 3, '#c8d4e4').ell(4.5, 7.8, 3.5, 3.6, '#c8d4e4');
      p.rect(3, 1, 4, 2, '#94583a');
      p.raw(() =>
        p
          .rect(2, 7, 6, 3, c)
          .rect(3, 10, 4, 1, c)
          .rect(2, 7, 6, 1, light)
          .px('#ffffff', [2, 6], [3, 8], [3, 9]),
      );
    },
  };
}

const ITEMS: Record<string, ItemArt> = {
  // ---- střely nepřátel a bossů
  bullet_enemy: enemyBall(6, ['#ff2f55', '#ff8aa0', '#ffffff']),
  bullet_enemy_big: enemyBall(12, ['#9a48f0', '#cf9aff', '#ffffff'], (p) =>
    p.raw(() =>
      p.px('#5a1ea8', [3, 9], [4, 10], [9, 10], [10, 9], [10, 4]).px('#f2e2ff', [4, 3], [3, 4]),
    ),
  ),
  bullet_fire: enemyBall(10, ['#e8431f', '#ff9a35', '#fff0a0'], (p) =>
    p.raw(() => p.px('#a82418', [2, 8], [9, 8], [8, 9]).px('#ffd060', [3, 3], [8, 3], [5, 2])),
  ),
  bullet_seed: enemyBall(8, ['#5c9a34', '#a4e060', '#f0ffc0'], (p) =>
    p.raw(() => p.px('#3a6a24', [2, 6], [6, 7], [7, 6]).px('#e0ff9a', [3, 2])),
  ),
  bullet_arcane: enemyBall(10, ['#5a34d0', '#c07bff', '#ffffff'], (p) =>
    p.raw(() => p.px('#ffffff', [5, 2], [6, 9], [2, 6], [9, 5])),
  ),

  // ---- střely hráče: kov a kosti
  bullet_player: {
    size: [10, 7],
    draw: (p) =>
      p.raw(() =>
        p
          .rect(1, 2, 6, 3, '#f0b840')
          .rect(3, 1, 4, 5, '#f0b840')
          .rect(4, 2, 4, 3, '#ffe88a')
          .rect(6, 3, 3, 1, '#ffffff'),
      ),
  },
  pellet: {
    size: [6, 6],
    draw: (p) =>
      p.raw(() => p.rect(1, 1, 4, 4, '#f0b840').rect(2, 1, 3, 3, '#ffe9a0').px('#ffffff', [3, 2])),
  },
  needle: {
    size: [15, 5],
    draw: (p) =>
      p.raw(() =>
        p.rect(1, 2, 13, 1, '#d8ecff').rect(4, 1, 5, 3, '#8ee05a').rect(5, 1, 3, 1, '#e4ffb8'),
      ),
  },
  knife: {
    size: [14, 6],
    draw: (p) => {
      p.rect(1, 2, 3, 2, LEATHER).rect(4, 1, 1, 4, GOLD);
      p.group(() => p.rect(5, 2, 7, 2, STEEL).rect(12, 2, 1, 1, STEEL));
      p.raw(() => p.rect(5, 2, 7, 1, '#f4f8ff'));
    },
  },
  chakram: {
    size: [15, 15],
    draw: (p) => {
      p.rect(6, 1, 3, 2, STEEL)
        .rect(6, 12, 3, 2, STEEL)
        .rect(1, 6, 2, 3, STEEL)
        .rect(12, 6, 2, 3, STEEL);
      p.ell(7, 7, 5, 5, GOLD).ell(7, 7, 2.6, 2.6, '');
      p.raw(() =>
        p.px('#fff6d8', [4, 4], [5, 3], [3, 5]).px('#4a8ae8', [7, 2], [7, 12], [2, 7], [12, 7]),
      );
    },
  },
  axe_proj: {
    size: [16, 16],
    draw: (p) => {
      p.group(() => p.rect(9, 1, 3, 7, STEEL).rect(12, 2, 2, 5, STEEL));
      p.group(() => p.rect(4, 8, 3, 7, STEEL).rect(2, 9, 2, 5, STEEL));
      p.rect(7, 1, 2, 14, '#94583a');
      p.raw(() =>
        p
          .rect(14, 3, 1, 3, '#f4f8ff')
          .rect(1, 10, 1, 3, '#f4f8ff')
          .px(GOLD, [7, 4], [8, 5], [7, 10], [8, 11]),
      );
    },
  },
  skull: {
    size: [12, 11],
    outline: '#1e2a18',
    draw: (p) => {
      p.ell(6.5, 4, 3.8, 3, BONE).rect(5, 7, 5, 3, BONE);
      p.raw(() =>
        p
          .rect(1, 3, 2, 1, '#8ee05a')
          .rect(1, 6, 3, 1, '#8ee05a')
          .rect(5, 4, 2, 2, '#1e2a18')
          .rect(8, 4, 2, 2, '#1e2a18')
          .px('#b8ff7a', [6, 4], [9, 4])
          .px('#1e2a18', [7, 7], [6, 9], [8, 9]),
      );
    },
  },

  // ---- střely hráče: magie
  orb_fire: comet(['#e8562a', '#ff9a35', '#fff0a0'], '#5c1410'),
  orb_ice: comet(['#3f9fe0', '#a4e4ff', '#ffffff'], '#123a5c', (p) =>
    p.raw(() => p.px('#e6f8ff', [9, 1], [9, 8], [12, 2], [12, 7])),
  ),
  orb_arcane: comet(['#7a4ae0', '#b99aff', '#ffffff'], '#2a1460'),
  orb_shadow: comet(['#4a2c78', '#1c0e30', '#c07bff'], '#7a4ae0', (p) =>
    p.raw(() =>
      p.px('#c07bff', [10, 3], [10, 6], [11, 3], [11, 6]).px('#1c0e30', [10, 4], [10, 5]),
    ),
  ),
  // Koule obíhající kolem hráče – bez ohonu, směr by neseděl.
  orb_ember: {
    size: [12, 12],
    outline: '#5c1410',
    draw: (p) => {
      p.ell(5.5, 5.5, 4, 4, '#a83a24');
      p.raw(() =>
        p
          .ell(5.5, 5.5, 2.4, 2.4, '#ff9a35')
          .rect(5, 5, 2, 2, '#fff0a0')
          .px('#ff9a35', [2, 4], [8, 2], [9, 7], [4, 9]),
      );
    },
  },
  star_orb: {
    size: [15, 15],
    outline: '#5c1410',
    draw: (p) =>
      p.raw(() =>
        p
          .rect(6, 1, 3, 13, '#ff4d4d')
          .rect(1, 6, 13, 3, '#ff4d4d')
          .rect(3, 3, 9, 9, '#ff4d4d')
          .rect(7, 2, 1, 11, '#ffd24a')
          .rect(2, 7, 11, 1, '#ffd24a')
          .rect(5, 5, 5, 5, '#ffd24a')
          .rect(6, 6, 3, 3, '#ffffff'),
      ),
  },
  orb_void: {
    size: [18, 18],
    outline: '#1a0a2a',
    draw: (p) =>
      p.raw(() =>
        p
          .ell(8.5, 8.5, 7, 7, '#5a34a8')
          .ell(8.5, 8.5, 5.6, 5.6, '#a86cff')
          .ell(8.5, 8.5, 4.2, 4.2, '#0c0616')
          .line(3, 5, 6, 3, '#e2d4ff')
          .line(11, 14, 14, 12, '#e2d4ff')
          .px('#ff9a35', [7, 8], [9, 9], [10, 7]),
      ),
  },
  orb_storm: {
    size: [14, 14],
    outline: '#123240',
    draw: (p) =>
      p.raw(() =>
        p
          .ell(6.5, 6.5, 5, 5, '#2a8aa0')
          .ell(6.5, 6.5, 3.4, 3.4, '#8affef')
          .line(5, 3, 7, 6, '#ffffff')
          .line(7, 6, 5, 7, '#ffffff')
          .line(5, 7, 8, 10, '#ffffff')
          .px('#d8fffa', [2, 4], [11, 8]),
      ),
  },
  bolt_wand: {
    size: [12, 7],
    outline: '#1c3a6c',
    draw: (p) =>
      p.raw(() =>
        p
          .rect(1, 3, 6, 1, '#6ab4ff')
          .rect(4, 2, 5, 3, '#9fd3ff')
          .rect(8, 1, 1, 5, '#9fd3ff')
          .rect(6, 3, 5, 1, '#ffffff'),
      ),
  },
  bolt_prism: {
    size: [13, 7],
    outline: '#2c2448',
    draw: (p) =>
      p.raw(() =>
        p
          .rect(1, 2, 2, 3, '#ff6aa0')
          .rect(3, 2, 2, 3, '#ffb055')
          .rect(5, 1, 2, 5, '#ffe066')
          .rect(7, 1, 2, 5, '#7dff9a')
          .rect(9, 2, 2, 3, '#6ac8ff')
          .rect(11, 3, 1, 1, '#ffffff')
          .rect(5, 3, 5, 1, '#ffffff'),
      ),
  },
  flame: {
    size: [14, 11],
    outline: '#6b1a14',
    draw: (p) =>
      p.raw(() =>
        p
          .ell(8.5, 5, 4, 4, '#e8431f')
          .rect(3, 3, 5, 5, '#e8431f')
          .rect(1, 2, 3, 1, '#e8431f')
          .rect(1, 5, 3, 1, '#e8431f')
          .rect(2, 8, 3, 1, '#e8431f')
          .ell(9, 5, 2.6, 2.6, '#ff9a35')
          .rect(5, 5, 3, 1, '#ff9a35')
          .rect(9, 4, 2, 3, '#ffe88a'),
      ),
  },
  wave: {
    size: [14, 26],
    outline: '#8a5a20',
    draw: (p) =>
      p.raw(() =>
        p
          .ell(2, 12.5, 10, 11.5, '#ffc24a')
          .ell(1, 12.5, 9.4, 10.4, '#fff0b8')
          .ell(0, 12.5, 8.6, 9.6, '#ffffff')
          .ell(-2, 12.5, 8.6, 10.6, '')
          .rect(0, 0, 1, 26, ''),
      ),
  },
  soul: {
    size: [10, 13],
    outline: '#2a1460',
    draw: (p) =>
      p.raw(() =>
        p
          .ell(4.5, 8, 3.4, 3.4, '#7a4ae0')
          .rect(3, 3, 3, 4, '#7a4ae0')
          .rect(4, 1, 1, 3, '#7a4ae0')
          .ell(4.5, 8.4, 2, 2, '#c8b0ff')
          .rect(4, 5, 1, 3, '#c8b0ff')
          .px('#1c0e30', [3, 8], [6, 8]),
      ),
  },
  // Louže ohně pod hořícím nepřítelem.
  fire_puddle: {
    size: [16, 13],
    outline: '#5c1410',
    draw: (p) =>
      p.raw(() =>
        p
          .ell(7.5, 9, 6, 2.6, '#c83a1c')
          .rect(3, 5, 2, 4, '#e8562a')
          .rect(7, 2, 2, 7, '#e8562a')
          .rect(6, 4, 4, 5, '#e8562a')
          .rect(11, 4, 2, 5, '#e8562a')
          .rect(7, 5, 2, 5, '#ff9a35')
          .rect(3, 8, 2, 2, '#ff9a35')
          .rect(11, 7, 2, 3, '#ff9a35')
          .rect(7, 8, 2, 2, '#ffe88a'),
      ),
  },

  // ---- pickupy
  coin: {
    size: [9, 9],
    draw: (p) => {
      p.ell(4, 4, 3, 3, '#e0a030');
      p.raw(() =>
        p.rect(3, 3, 3, 3, '#ffd860').rect(4, 3, 1, 3, '#a86c1c').px('#fff6d0', [2, 2], [3, 1]),
      );
    },
  },
  orb_energy: {
    size: [9, 10],
    draw: (p) => {
      p.group(() => {
        p.rect(4, 1, 1, 8, '#3e8ef7').rect(3, 2, 3, 6, '#3e8ef7').rect(2, 3, 5, 4, '#3e8ef7');
        p.rect(1, 4, 7, 2, '#3e8ef7');
      });
      p.raw(() => p.rect(3, 3, 2, 3, '#a8d4ff').px('#ffffff', [3, 3], [4, 2]));
    },
  },
  orb_hp: {
    size: [9, 9],
    draw: (p) => {
      p.group(() => {
        p.rect(1, 1, 3, 3, '#e0344a').rect(5, 1, 3, 3, '#e0344a').rect(1, 2, 7, 3, '#e0344a');
        p.rect(2, 5, 5, 1, '#e0344a').rect(3, 6, 3, 1, '#e0344a').rect(4, 7, 1, 1, '#e0344a');
      });
      p.raw(() => p.px('#ffc0c8', [2, 2], [2, 3], [3, 2]));
    },
  },
  potion_hp: potion('#d8303c', '#ff8a90'),
  potion_energy: potion('#2f74e8', '#8ac0ff'),
  mat_iron: {
    size: [13, 10],
    draw: (p) => {
      p.group(() => p.rect(3, 2, 8, 2, '#c4ccda').rect(2, 3, 10, 1, '#c4ccda'));
      p.group(() => p.rect(1, 4, 11, 4, '#7d8698').rect(2, 8, 9, 1, '#7d8698'));
      p.raw(() => p.rect(4, 2, 4, 1, '#ffffff').rect(4, 5, 5, 2, '#5e6880'));
    },
  },
  mat_wood: {
    size: [15, 11],
    draw: (p) => {
      // Dvě polena, vlevo řez s letokruhy.
      p.rect(5, 1, 8, 4, '#94583a').rect(4, 5, 10, 5, '#a8683f');
      p.raw(() => {
        p.rect(3, 1, 3, 4, '#e0b478').rect(4, 2, 1, 2, '#a87440');
        p.rect(1, 5, 4, 5, '#e0b478').rect(2, 6, 2, 3, '#a87440').px('#e0b478', [2, 7]);
        p.rect(8, 3, 4, 1, '#6d4030').rect(7, 7, 5, 1, '#6d4030');
      });
    },
  },
  mat_shard: {
    size: [11, 13],
    draw: (p) => {
      p.group(() => p.rect(5, 1, 1, 10, '#b06cff').rect(4, 3, 3, 9, '#b06cff'));
      p.group(() => p.rect(2, 6, 1, 5, '#8a4ae0').rect(1, 8, 3, 4, '#8a4ae0'));
      p.group(() => p.rect(8, 5, 1, 6, '#8a4ae0').rect(7, 7, 3, 5, '#8a4ae0'));
      p.raw(() => p.rect(4, 4, 1, 5, '#ecd8ff').px('#ffffff', [5, 2], [2, 7], [8, 6]));
    },
  },

  // ---- doplňky: šedá kresba, barvu rarity dodá tint
  acc_ring: {
    size: [12, 14],
    draw: (p) => {
      p.ell(5.5, 8.5, 4, 4, '#c8c8c8').ell(5.5, 8.5, 2.2, 2.2, '');
      p.group(() => p.rect(4, 1, 4, 4, '#f0f0f0').rect(3, 2, 6, 2, '#f0f0f0'));
      p.raw(() => p.px('#ffffff', [4, 2], [5, 2], [5, 1], [2, 7], [2, 8]));
    },
  },
  acc_amulet: {
    size: [13, 15],
    draw: (p) => {
      p.raw(() =>
        p.px(
          '#b8b8b8',
          [2, 1],
          [1, 2],
          [1, 3],
          [2, 4],
          [2, 5],
          [3, 6],
          [4, 7],
          [10, 1],
          [11, 2],
          [11, 3],
          [10, 4],
          [10, 5],
          [9, 6],
          [8, 7],
        ),
      );
      p.ell(6, 10, 3, 3, '#a8a8a8');
      p.raw(() => p.rect(5, 9, 3, 3, '#f4f4f4').px('#ffffff', [5, 9]).px('#d0d0d0', [7, 11]));
    },
  },
};

/** Všechny střely, pickupy a doplňky (klíč textury → sprite). */
export const ITEM_SPRITES: Record<string, PixelSprite> = Object.fromEntries(
  Object.entries(ITEMS).map(([key, art]) => {
    const p = new Painter(...art.size);
    art.draw(p);
    return [key, toSprite([p], 1, art.outline)];
  }),
);
