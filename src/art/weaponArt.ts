import { Painter, toSprite } from './painter';
import type { PixelSprite } from './PixelArt';
import { HOLY_HAMMER } from './stoneStyle';

/*
 * Ikony zbraní v temném fantasy stylu – každá zbraň má vlastní kresbu (klíč = id
 * z weapons.json). Zbraň míří doprava, rukojeť je vlevo. Kolem kresby zůstává
 * volný 1 px na automatický obrys.
 */

type Draw = (p: Painter) => void;
interface WeaponArt {
  size: [number, number];
  draw: Draw;
}

const STEEL = '#b3bccb';
const IRON = '#7d8698';
const DARK = '#4c5266';
const GOLD = '#e8b84a';
const WOOD = '#94583a';
const DARK_WOOD = '#6d4030';
const LEATHER = '#5a3a34';
const BONE = '#e8dcbc';
const RUST = '#a8603c';

// ---------------------------------------------------------------- společné díly

/** Dřevěná násada (2 px) s koncovkou a omotávkou. */
function shaft(p: Painter, x0: number, x1: number, y: number, c = WOOD, cap = GOLD): void {
  p.rect(x0, y, x1 - x0 + 1, 2, c);
  p.rect(x0, y, 2, 2, cap);
  p.raw(() => p.px('#3e2620', [x0 + 4, y], [x0 + 5, y + 1], [x0 + 7, y], [x0 + 8, y + 1]));
}

/** Jílec: hlavice, omotaná rukojeť a záštita. Osa je mezi řádky y a y+1. */
function hilt(p: Painter, y: number, len: number, guard: number, c = GOLD, grip = LEATHER): number {
  p.rect(1, y, 2, 2, c).rect(3, y, len, 2, grip);
  p.raw(() => {
    for (let x = 4; x < 3 + len; x += 2) p.px('#2e1e20', [x, y + 1]);
  });
  p.rect(3 + len, y - guard, 2, guard * 2 + 2, c);
  return 5 + len;
}

/** Rovná čepel se světlým ostřím, žlábkem a špičkou. */
function blade(p: Painter, x: number, y: number, len: number, half: number, c = STEEL): void {
  p.group(() => {
    for (let k = 0; k <= half; k++) {
      const l = len - k * 2;
      p.rect(x, y - k, l, 1, c).rect(x, y + 1 + k, l, 1, c);
    }
  });
}

/** Krystal: šestiboký hrot doprava. */
function crystal(p: Painter, x: number, y: number, r: number, len: number, c: string): void {
  p.group(() => {
    for (let k = -r; k <= r; k++) {
      const cut = Math.abs(k);
      p.rect(x + Math.ceil(cut / 2), y + k, Math.max(1, len - cut * 2), 1, c);
    }
  });
  p.raw(() => p.line(x + 1, y - 1, x + Math.max(2, len - 4), y - 1, '#ffffff'));
}

/** Zářící koule: tmavý okraj, barva, jádro. */
function orb(p: Painter, x: number, y: number, r: number, c: readonly [string, string, string]) {
  p.raw(() => {
    p.ell(x, y, r, r, c[0]);
    p.ell(x, y, r * 0.65, r * 0.65, c[1]);
    p.px(c[2], [Math.round(x), Math.round(y)], [Math.round(x) - 1, Math.round(y) - 1]);
  });
}

/** Zavřená kniha (16×18): vazba, hřbet, listy vpravo a dole, kování v rozích. */
function book(p: Painter, cover: string, spine: string, metal: string, page = '#e6d6ac'): void {
  p.rect(3, 2, 12, 15, page);
  p.raw(() => {
    p.rect(3, 15, 11, 1, '#b8a478').rect(14, 4, 1, 12, '#b8a478');
  });
  p.rect(2, 1, 12, 14, cover);
  p.rect(1, 1, 3, 16, spine);
  p.rect(1, 4, 3, 1, metal).rect(1, 12, 3, 1, metal);
  p.raw(() =>
    p.px(metal, [12, 1], [13, 1], [13, 2], [12, 14], [13, 14], [13, 13], [5, 1], [5, 14]),
  );
}

// ---------------------------------------------------------------- zbraně

const WEAPONS: Record<string, WeaponArt> = {
  // ---- palné zbraně: křesadlové, dřevo a kov
  rusty_pistol: {
    size: [16, 11],
    draw: (p) => {
      p.rect(2, 5, 3, 5, DARK_WOOD).rect(3, 4, 8, 3, WOOD);
      p.rect(5, 2, 10, 3, IRON);
      p.rect(4, 1, 2, 2, DARK);
      p.raw(() => p.px(RUST, [8, 2], [9, 3], [12, 3], [13, 2], [10, 3]).px(DARK, [6, 7], [7, 7]));
    },
  },
  copper_revolver: {
    size: [20, 13],
    draw: (p) => {
      p.rect(2, 7, 3, 5, DARK_WOOD).rect(3, 5, 4, 3, '#b86a3c').rect(3, 2, 2, 3, DARK);
      p.rect(12, 3, 7, 2, '#d0804a').rect(5, 2, 8, 2, '#d0804a').rect(12, 5, 4, 1, '#8a4c30');
      p.rect(6, 3, 6, 5, STEEL);
      p.raw(() =>
        p
          .rect(7, 4, 4, 1, DARK)
          .rect(7, 6, 4, 1, DARK)
          .px('#ffe0b0', [17, 2])
          .px(DARK, [7, 9], [8, 9], [9, 8]),
      );
    },
  },
  crystal_carbine: {
    size: [24, 12],
    draw: (p) => {
      p.rect(1, 5, 5, 4, WOOD).rect(6, 7, 2, 4, DARK_WOOD);
      p.rect(5, 4, 11, 4, IRON).rect(15, 5, 5, 2, STEEL);
      crystal(p, 18, 5, 2, 5, '#5cc4f0');
      p.raw(() =>
        p
          .px('#5cc4f0', [8, 3], [9, 2], [9, 3], [10, 3], [12, 3], [12, 2], [13, 3])
          .px('#d8f6ff', [9, 1], [12, 1])
          .rect(8, 5, 6, 1, '#5cc4f0'),
      );
    },
  },
  swarm_smg: {
    size: [20, 14],
    draw: (p) => {
      p.rect(1, 4, 4, 3, DARK).rect(4, 7, 2, 5, DARK_WOOD);
      p.rect(4, 3, 11, 4, '#5e6478').rect(15, 4, 4, 2, STEEL);
      p.ell(10, 9, 3, 3, '#e8a83a');
      p.raw(() =>
        p
          .px('#5a3418', [9, 8], [11, 8], [10, 10], [8, 10], [12, 10])
          .px('#ffe88a', [6, 4], [8, 4], [10, 4], [12, 4]),
      );
    },
  },
  shard_scattergun: {
    size: [23, 13],
    draw: (p) => {
      p.rect(1, 6, 5, 4, WOOD).rect(6, 7, 3, 4, DARK_WOOD);
      p.rect(5, 4, 6, 4, DARK).rect(10, 3, 9, 3, IRON).rect(10, 6, 9, 3, IRON);
      p.rect(18, 2, 3, 8, STEEL);
      p.raw(() =>
        p
          .px(
            '#c07bff',
            [12, 2],
            [13, 1],
            [13, 2],
            [15, 2],
            [16, 1],
            [16, 2],
            [7, 3],
            [8, 2],
            [8, 3],
          )
          .px('#f0dcff', [13, 1], [8, 2])
          .px('#c07bff', [20, 4], [20, 5], [20, 7]),
      );
    },
  },
  thunder_shotgun: {
    size: [25, 13],
    draw: (p) => {
      p.rect(1, 6, 6, 4, DARK_WOOD).rect(6, 7, 3, 4, WOOD);
      p.rect(6, 4, 6, 4, GOLD).rect(11, 3, 12, 3, '#66708c').rect(11, 6, 12, 3, '#66708c');
      p.rect(13, 2, 2, 8, GOLD).rect(20, 2, 2, 8, GOLD);
      p.raw(() =>
        p
          .px('#8af0ff', [16, 4], [17, 5], [18, 4], [16, 7], [17, 6], [18, 7])
          .px('#ffffff', [17, 5], [17, 6], [9, 5])
          .px('#8af0ff', [8, 5], [9, 6]),
      );
    },
  },
  needle_rifle: {
    size: [29, 12],
    draw: (p) => {
      p.rect(1, 5, 6, 4, DARK_WOOD).rect(7, 7, 2, 4, DARK_WOOD);
      p.rect(6, 5, 9, 3, DARK).rect(14, 5, 10, 2, IRON);
      p.rect(11, 3, 2, 2, DARK).rect(9, 1, 6, 2, GOLD).rect(17, 7, 2, 3, IRON);
      p.raw(() =>
        p
          .rect(8, 6, 5, 1, '#8ee05a')
          .px('#e4ffb8', [9, 6])
          .rect(14, 1, 1, 2, '#bfe8ff')
          .rect(24, 5, 4, 1, '#e8f2ff')
          .px('#8ee05a', [27, 5]),
      );
    },
  },

  // ---- hole: násada + hlavice podle živlu
  ember_staff: {
    size: [28, 13],
    draw: (p) => {
      shaft(p, 1, 18, 6, DARK_WOOD);
      p.line(18, 5, 21, 1, DARK, 2).line(18, 7, 21, 10, DARK, 2);
      p.line(21, 1, 24, 1, DARK).line(21, 11, 24, 11, DARK);
      orb(p, 23, 6, 3, ['#e8562a', '#ff9a35', '#ffe88a']);
      p.raw(() => p.px('#ff9a35', [26, 4]).px('#e8562a', [26, 3], [25, 3]));
    },
  },
  frost_staff: {
    size: [29, 13],
    draw: (p) => {
      shaft(p, 1, 18, 5, '#6a7a96', STEEL);
      p.rect(17, 4, 3, 4, STEEL);
      p.line(19, 3, 22, 1, '#8adcf8', 2).line(19, 7, 22, 10, '#8adcf8', 2);
      crystal(p, 19, 6, 3, 9, '#5cc4f0');
    },
  },
  comet_staff: {
    size: [30, 14],
    draw: (p) => {
      shaft(p, 1, 18, 6, '#7a3c30');
      p.rect(16, 5, 3, 4, GOLD);
      p.raw(() =>
        p
          .line(17, 2, 22, 5, '#e8562a', 2)
          .line(15, 1, 18, 2, '#e8562a')
          .line(17, 11, 22, 8, '#e8562a', 2)
          .line(15, 12, 18, 11, '#e8562a')
          .line(18, 3, 22, 5, '#ff9a35')
          .line(18, 11, 22, 9, '#ff9a35'),
      );
      p.ell(24, 6.5, 4, 4, '#ff9a35');
      p.raw(() => p.ell(24.5, 6, 2, 2, '#ffe88a').px('#ffffff', [25, 5], [24, 5]));
    },
  },
  star_burner: {
    size: [30, 15],
    draw: (p) => {
      shaft(p, 1, 17, 6, '#4a2030');
      p.ell(22.5, 6.5, 6, 6, GOLD);
      p.raw(() => {
        p.ell(22.5, 6.5, 4.4, 4.4, '#3a0f1c');
        p.rect(22, 2, 2, 10, '#ff4d4d').rect(18, 6, 10, 2, '#ff4d4d');
        p.rect(20, 4, 6, 6, '#ff4d4d').rect(21, 5, 4, 4, '#ffb060').rect(22, 6, 2, 2, '#ffffff');
      });
    },
  },
  apprentice_staff: {
    size: [26, 12],
    draw: (p) => {
      shaft(p, 1, 17, 5, WOOD, DARK_WOOD);
      p.line(17, 4, 20, 1, WOOD, 2).line(20, 1, 23, 2, WOOD, 2).line(23, 3, 23, 5, WOOD, 2);
      orb(p, 20, 6, 2, ['#7a4ae0', '#b08aff', '#f0e6ff']);
    },
  },
  storm_rod: {
    size: [29, 13],
    draw: (p) => {
      shaft(p, 1, 17, 5, '#56608a');
      p.rect(12, 4, 2, 4, GOLD).rect(16, 3, 2, 6, GOLD);
      p.line(18, 2, 26, 1, STEEL, 2).line(18, 8, 26, 9, STEEL, 2);
      p.raw(() =>
        p
          .line(18, 5, 20, 7, '#ffe14d')
          .line(20, 7, 22, 4, '#ffe14d')
          .line(22, 4, 24, 7, '#ffe14d')
          .line(24, 7, 26, 5, '#ffe14d')
          .px('#ffffff', [20, 7], [22, 4], [24, 7]),
      );
    },
  },
  meteor_staff: {
    size: [29, 15],
    draw: (p) => {
      shaft(p, 1, 17, 6, '#3e4478');
      p.ell(21, 6.5, 6, 6, GOLD).ell(23.5, 6.5, 5, 5, '');
      p.raw(() =>
        p
          .rect(23, 3, 2, 8, '#ffe88a')
          .rect(20, 6, 8, 2, '#ffe88a')
          .rect(22, 5, 4, 4, '#ffe88a')
          .rect(23, 6, 2, 2, '#ffffff'),
      );
    },
  },
  shadow_staff: {
    size: [27, 14],
    draw: (p) => {
      shaft(p, 1, 17, 6, '#43345c', '#8a5cff');
      p.line(17, 4, 20, 1, '#5a3f8a', 2).line(17, 8, 20, 11, '#5a3f8a', 2);
      p.ell(21, 6.5, 3.6, 3.6, BONE).rect(23, 4, 2, 6, BONE);
      p.raw(() =>
        p
          .rect(20, 4, 2, 2, '#2a1440')
          .rect(20, 8, 2, 2, '#2a1440')
          .px('#c07bff', [21, 4], [21, 8])
          .px('#2a1440', [23, 6], [23, 7], [25, 5], [25, 7]),
      );
    },
  },

  // ---- meče a sekery
  rusty_sword: {
    size: [23, 9],
    draw: (p) => {
      const x = hilt(p, 3, 4, 2, IRON);
      blade(p, x, 3, 13, 1, '#a09a98');
      p.raw(() => p.px(RUST, [11, 4], [12, 4], [15, 3], [16, 2], [18, 4], [13, 5]).px('', [14, 2]));
    },
  },
  holy_blade: {
    size: [25, 11],
    draw: (p) => {
      const x = hilt(p, 4, 4, 3, GOLD, '#3e5a9a');
      blade(p, x, 4, 15, 1, '#dfe6f2');
      p.raw(() => p.rect(x, 4, 9, 1, GOLD).px('#5cc4f0', [7, 4], [8, 4], [7, 5], [8, 5]));
    },
  },
  crystal_blade: {
    size: [26, 11],
    draw: (p) => {
      const x = hilt(p, 4, 4, 3, '#8a5cff', '#3a3058');
      blade(p, x, 4, 16, 2, '#6cc8f4');
      p.raw(() =>
        p
          .line(x + 1, 3, x + 9, 3, '#ffffff')
          .px('#b8ecff', [x + 4, 5], [x + 5, 6], [x + 9, 5], [x + 10, 4])
          .px('#ffffff', [x + 14, 4]),
      );
    },
  },
  war_axe: {
    size: [25, 18],
    draw: (p) => {
      const half = (y: (k: number) => number) =>
        p.group(() => {
          for (const [k, x, w] of [
            [0, 12, 9],
            [1, 10, 13],
            [2, 11, 11],
            [3, 13, 7],
            [4, 14, 5],
            [5, 14, 5],
          ] as const)
            p.rect(x, y(k), w, 1, STEEL);
        });
      half((k) => 1 + k);
      half((k) => 16 - k);
      shaft(p, 1, 22, 8, WOOD, IRON);
      p.rect(14, 7, 5, 4, DARK);
      p.raw(() =>
        p
          .rect(12, 1, 9, 1, '#f4f8ff')
          .px('#f4f8ff', [10, 2], [11, 2], [21, 2], [22, 2])
          .px(GOLD, [16, 8], [15, 9], [17, 9], [16, 9]),
      );
    },
  },
  bearded_axe: {
    size: [25, 16],
    draw: (p) => {
      p.group(() => {
        for (const [y, x, w] of [
          [5, 15, 5],
          [6, 15, 5],
          [7, 15, 6],
          [8, 14, 7],
          [9, 13, 9],
          [10, 11, 11],
          [11, 9, 14],
          [12, 9, 14],
          [13, 11, 10],
        ] as const)
          p.rect(x, y, w, 1, STEEL);
      });
      shaft(p, 1, 22, 3, WOOD, IRON);
      p.rect(15, 2, 5, 4, DARK);
      p.raw(() =>
        p
          .rect(11, 13, 10, 1, '#f4f8ff')
          .px('#f4f8ff', [9, 12], [10, 12], [21, 12], [22, 12])
          .px(GOLD, [16, 3], [17, 4], [18, 3])
          .px('#5e6880', [16, 8], [17, 9], [18, 8], [17, 7]),
      );
    },
  },

  // ---- dýky a nože
  dagger_rusty: {
    size: [16, 8],
    draw: (p) => {
      const x = hilt(p, 3, 3, 1, IRON);
      blade(p, x, 3, 7, 1, '#a09a98');
      p.raw(() => p.px(RUST, [9, 4], [11, 3], [12, 4]));
    },
  },
  dagger_shadow: {
    size: [18, 9],
    draw: (p) => {
      const x = hilt(p, 3, 3, 2, '#8a5cff', '#2e2444');
      p.rect(x, 2, 6, 4, '#54487a')
        .rect(x + 6, 3, 2, 3, '#54487a')
        .rect(x + 8, 5, 1, 1, '#54487a');
      p.raw(() => p.line(x + 1, 3, x + 6, 3, '#c07bff').px('#8ee05a', [x + 4, 5], [x + 6, 5]));
    },
  },
  throwing_knives: {
    size: [19, 14],
    draw: (p) => {
      for (const [x, y] of [
        [1, 1],
        [4, 6],
        [1, 11],
      ] as const) {
        p.rect(x, y, 4, 2, LEATHER).rect(x + 4, y, 1, 2, GOLD);
        p.group(() => p.rect(x + 5, y, 7, 2, STEEL).rect(x + 12, y, 1, 1, STEEL));
        p.raw(() =>
          p.rect(x + 6, y, 6, 1, '#f4f8ff').px('#8ee05a', [x + 9, y + 1], [x + 10, y + 1]),
        );
      }
    },
  },

  // ---- velké meče
  greatsword_iron: {
    size: [31, 13],
    draw: (p) => {
      const x = hilt(p, 5, 6, 4, IRON);
      blade(p, x, 5, 19, 2);
      p.raw(() => p.rect(x, 5, 12, 1, DARK).rect(x, 6, 11, 1, '#8c95a8'));
    },
  },
  greatsword_dawn: {
    size: [32, 15],
    draw: (p) => {
      const x = hilt(p, 6, 6, 4, GOLD, '#8a2c3c');
      p.rect(x - 1, 2, 3, 2, GOLD).rect(x - 1, 10, 3, 2, GOLD);
      blade(p, x, 6, 20, 2, '#ffe2a0');
      p.raw(() =>
        p
          .rect(x + 1, 6, 13, 2, '#ff9a35')
          .rect(x + 2, 6, 10, 1, '#fff6d8')
          .px('#e8562a', [x - 2, 6], [x - 1, 6], [x - 2, 7], [x - 1, 7]),
      );
    },
  },
  myth_soulreaper: {
    size: [32, 19],
    draw: (p) => {
      shaft(p, 1, 25, 5, '#3a3048', BONE);
      p.group(() => {
        p.rect(21, 7, 7, 2, '#7ab8d8').rect(18, 9, 10, 2, '#7ab8d8');
        p.rect(15, 11, 11, 2, '#7ab8d8').rect(12, 13, 11, 2, '#7ab8d8');
        p.rect(9, 15, 9, 2, '#7ab8d8');
      });
      p.ell(23.5, 5, 3.5, 3.5, BONE);
      p.raw(() =>
        p
          .px(
            '#eafcff',
            [27, 9],
            [26, 10],
            [25, 11],
            [24, 12],
            [22, 13],
            [21, 14],
            [17, 15],
            [16, 16],
          )
          .rect(22, 4, 2, 2, '#1a1220')
          .rect(25, 4, 1, 2, '#1a1220')
          .px('#ff4d4d', [23, 4], [25, 4])
          .px('#1a1220', [22, 8], [24, 8]),
      );
    },
  },

  // ---- palcáty a kladiva
  mace_iron: {
    size: [25, 15],
    draw: (p) => {
      shaft(p, 1, 14, 6, WOOD, IRON);
      p.rect(17, 1, 2, 12, BONE).rect(12, 6, 12, 2, BONE);
      p.line(14, 3, 21, 10, BONE).line(21, 3, 14, 10, BONE);
      p.ell(17.5, 6.5, 3.4, 3.4, IRON).rect(12, 5, 2, 4, GOLD);
      p.raw(() => p.px('#f4f8ff', [16, 5], [16, 4], [15, 5]).px(DARK, [18, 7], [19, 8]));
    },
  },
  warhammer: {
    size: [25, 15],
    draw: (p) => {
      shaft(p, 1, 16, 6, DARK_WOOD, STEEL);
      p.rect(15, 1, 8, 13, IRON).rect(14, 1, 10, 3, STEEL).rect(14, 11, 10, 3, STEEL);
      p.rect(13, 5, 2, 4, GOLD);
      p.raw(() => p.rect(18, 6, 2, 3, '#4a8ae8').px('#cfe4ff', [18, 6]));
    },
  },
  stormhammer: {
    size: [27, 16],
    draw: (p) => {
      shaft(p, 1, 16, 7, '#3e4478');
      p.rect(15, 2, 10, 12, '#66708c').rect(14, 1, 3, 14, GOLD).rect(23, 1, 3, 14, GOLD);
      p.raw(() =>
        p
          .px('#8af0ff', [21, 3], [20, 4], [19, 5], [18, 6], [19, 7], [20, 7], [21, 7])
          .px('#8af0ff', [21, 8], [20, 9], [19, 10], [18, 11], [18, 12])
          .px('#ffffff', [19, 6], [20, 6], [20, 8], [19, 9]),
      );
    },
  },
  myth_worldbreaker: {
    size: [30, 19],
    draw: (p) => {
      shaft(p, 1, 17, 8, '#4a2030', '#ff4d4d');
      p.rect(16, 3, 11, 13, '#544a5c');
      p.rect(14, 1, 15, 5, '#6e6278').rect(14, 13, 15, 5, '#6e6278');
      p.rect(15, 7, 2, 5, GOLD);
      p.raw(() =>
        p
          .px('', [14, 1], [28, 1], [14, 17], [28, 17], [22, 1])
          .line(19, 2, 22, 8, '#ff5a2a')
          .line(22, 8, 20, 12, '#ff5a2a')
          .line(20, 12, 24, 17, '#ff5a2a')
          .line(22, 8, 27, 5, '#ff5a2a')
          .line(23, 10, 26, 14, '#ff5a2a')
          .px('#ffe88a', [22, 8], [22, 9], [21, 10], [21, 6], [21, 13], [24, 7]),
      );
    },
  },

  // ---- hůlky: krátké, na konci kouzelný hrot
  wand_spark: {
    size: [19, 10],
    draw: (p) => {
      p.rect(1, 4, 11, 2, WOOD).rect(1, 4, 4, 2, LEATHER).rect(11, 3, 2, 4, IRON);
      p.raw(() =>
        p
          .rect(15, 1, 1, 8, '#ffe14d')
          .rect(13, 4, 5, 2, '#ffe14d')
          .rect(14, 3, 3, 4, '#ffe14d')
          .rect(15, 4, 1, 2, '#ffffff'),
      );
    },
  },
  wand_seeker: {
    size: [19, 11],
    draw: (p) => {
      p.rect(1, 4, 11, 2, DARK_WOOD).rect(1, 4, 3, 2, GOLD);
      p.line(8, 3, 11, 2, '#5f9a3e').line(7, 6, 10, 7, '#5f9a3e');
      p.ell(14.5, 4.5, 3.4, 3.4, '#e6efe0');
      p.raw(() =>
        p.rect(14, 3, 3, 4, '#58b84a').rect(15, 4, 1, 2, '#14241a').px('#ffffff', [14, 3]),
      );
    },
  },
  wand_prism: {
    size: [20, 11],
    draw: (p) => {
      p.rect(1, 4, 12, 2, STEEL).rect(1, 4, 4, 2, '#4a4a78').rect(11, 3, 2, 4, GOLD);
      p.raw(() => {
        p.rect(13, 3, 1, 4, '#ff6aa0').rect(14, 2, 1, 6, '#ff9a55').rect(15, 1, 1, 8, '#ffe066');
        p.rect(16, 2, 1, 6, '#7dff9a').rect(17, 3, 1, 4, '#6ac8ff').rect(18, 4, 1, 2, '#b08aff');
        p.px('#ffffff', [15, 2], [14, 3]);
      });
    },
  },
  wand_hex: {
    size: [20, 11],
    draw: (p) => {
      p.line(1, 5, 5, 4, '#4a3a4e', 2)
        .line(5, 4, 9, 5, '#4a3a4e', 2)
        .line(9, 5, 12, 4, '#4a3a4e', 2);
      p.line(12, 2, 16, 1, '#6a5470').line(12, 7, 16, 8, '#6a5470');
      orb(p, 15, 4.5, 2.6, ['#4a8a2a', '#8ee05a', '#f0ffc8']);
      p.raw(() => p.px('#c07bff', [4, 5], [8, 5], [11, 5]));
    },
  },

  // ---- knihy: společná vazba, znak podle kouzla
  tome_embers: {
    size: [16, 18],
    draw: (p) => {
      book(p, '#a8332c', '#7a2028', GOLD);
      p.raw(() =>
        p
          .px('#ff9a35', [8, 4], [8, 5], [9, 5], [7, 6], [8, 6], [9, 6])
          .rect(6, 7, 5, 4, '#ff9a35')
          .px('#ff9a35', [11, 7], [11, 8], [7, 11], [8, 11], [9, 11])
          .rect(7, 8, 3, 3, '#ffe88a')
          .px('#ffffff', [8, 9], [8, 10]),
      );
    },
  },
  tome_thunder: {
    size: [16, 18],
    draw: (p) => {
      book(p, '#34508e', '#263a6c', '#c9d2e2');
      p.raw(() =>
        p
          .px('#ffe14d', [9, 3], [10, 3], [8, 4], [9, 4], [7, 5], [8, 5], [6, 6], [7, 6])
          .rect(6, 7, 5, 1, '#ffe14d')
          .px('#ffe14d', [9, 8], [10, 8], [8, 9], [9, 9], [7, 10], [8, 10], [7, 11], [6, 12])
          .px('#ffffff', [8, 5], [8, 7], [8, 9]),
      );
    },
  },
  tome_bones: {
    size: [16, 18],
    draw: (p) => {
      book(p, '#4e6240', '#38482f', BONE);
      p.raw(() =>
        p
          .rect(6, 4, 6, 5, BONE)
          .rect(7, 3, 4, 1, BONE)
          .rect(7, 9, 4, 2, BONE)
          .rect(6, 6, 2, 2, '#1e2a18')
          .rect(10, 6, 2, 2, '#1e2a18')
          .px('#8ee05a', [7, 6], [10, 6])
          .px('#1e2a18', [8, 10], [10, 10])
          .px('#b8a478', [6, 12], [7, 12], [9, 12], [11, 12], [12, 12]),
      );
    },
  },
  tome_void: {
    size: [16, 18],
    draw: (p) => {
      book(p, '#33234e', '#221636', '#ff9a35', '#b8a8cc');
      p.raw(() =>
        p
          .ell(8.5, 7.5, 3.6, 3.6, '#8a5cff')
          .ell(8.5, 7.5, 2.4, 2.4, '#0c0616')
          .px('#e2d4ff', [6, 5], [5, 7], [11, 10], [12, 8])
          .px('#ff9a35', [8, 7], [9, 8])
          .px('#c07bff', [6, 12], [11, 3]),
      );
    },
  },
  myth_starfall: {
    size: [16, 18],
    draw: (p) => {
      book(p, '#6e1830', '#480e22', '#ffd24a', '#f4e6c0');
      p.raw(() =>
        p
          .rect(8, 3, 2, 9, '#ffd24a')
          .rect(5, 6, 8, 2, '#ffd24a')
          .rect(7, 5, 4, 5, '#ffd24a')
          .rect(8, 6, 2, 2, '#ffffff')
          .px('#ff5a5a', [6, 4], [11, 4], [6, 10], [11, 10], [5, 12], [12, 12]),
      );
    },
  },

  // ---- zvláštní zbraně
  chakram: {
    size: [17, 17],
    draw: (p) => {
      p.poly(
        [
          [6, 3],
          [10, 3],
          [11, 1],
        ],
        STEEL,
      );
      p.rect(7, 1, 3, 2, STEEL).rect(7, 14, 3, 2, STEEL);
      p.rect(1, 7, 2, 3, STEEL).rect(14, 7, 2, 3, STEEL);
      p.ell(8, 8, 6, 6, GOLD).ell(8, 8, 3.2, 3.2, '');
      p.raw(() =>
        p.px('#4a8ae8', [8, 3], [8, 13], [3, 8], [13, 8]).px('#fff6d8', [5, 4], [4, 5], [6, 3]),
      );
    },
  },
  orb_launcher: {
    size: [25, 14],
    draw: (p) => {
      p.rect(1, 5, 5, 4, DARK_WOOD).rect(6, 8, 3, 5, DARK_WOOD);
      p.rect(5, 4, 11, 5, '#66708c').rect(8, 3, 2, 7, GOLD).rect(14, 2, 3, 9, GOLD);
      p.line(17, 1, 22, 1, STEEL, 2).line(17, 10, 22, 10, STEEL, 2);
      orb(p, 20, 6, 3, ['#2a8aa0', '#8affef', '#ffffff']);
      p.raw(() => p.px('#8affef', [11, 5], [12, 6], [11, 7]));
    },
  },
  flamethrower: {
    size: [26, 14],
    draw: (p) => {
      p.rect(3, 8, 3, 5, DARK_WOOD).ell(5.5, 5.5, 4, 3.6, '#a8402f');
      p.rect(9, 4, 9, 3, IRON).rect(11, 7, 2, 3, DARK).rect(17, 3, 3, 5, GOLD);
      p.rect(5, 2, 2, 8, GOLD);
      p.raw(() =>
        p
          .rect(20, 4, 3, 3, '#e8562a')
          .px('#e8562a', [23, 3], [24, 2], [23, 6], [21, 3])
          .rect(20, 5, 3, 1, '#ffe88a')
          .px('#ff9a35', [23, 5], [24, 5], [22, 4]),
      );
    },
  },
  myth_void_eye: {
    size: [19, 19],
    draw: (p) => {
      for (const [x, y] of [
        [8, 1],
        [8, 16],
        [1, 8],
        [16, 8],
        [3, 3],
        [14, 3],
        [3, 14],
        [14, 14],
      ] as const)
        p.rect(x, y, 2, 2, '#8a2c4c');
      p.ell(8.5, 8.5, 6.5, 6.5, '#4a1c4a').ell(8.5, 8.5, 5, 4, '#efe0ea');
      p.raw(() =>
        p
          .ell(9.5, 8.5, 3, 3, '#8a5cff')
          .rect(9, 6, 2, 6, '#0c0616')
          .px('#ffffff', [8, 7])
          .px('#ff4d4d', [4, 8], [5, 9], [5, 7], [6, 10]),
      );
    },
  },
};

const cache = new Map<string, PixelSprite>();

/** Ikona zbraně podle id (null = zbraň nemá kresbu, chybu odhalí test). */
export function weaponSprite(id: string): PixelSprite | null {
  if (id === 'holy_hammer') return HOLY_HAMMER;
  const art = WEAPONS[id];
  if (!art) return null;
  let sprite = cache.get(id);
  if (!sprite) {
    const p = new Painter(...art.size);
    art.draw(p);
    sprite = toSprite([p], 1);
    cache.set(id, sprite);
  }
  return sprite;
}

export const WEAPON_ART_IDS = [...Object.keys(WEAPONS), 'holy_hammer'];
