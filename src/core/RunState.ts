import { emptyLoadout, type AccessoryLoadout } from '../systems/Accessories';
import { t } from '../i18n/i18n';

/**
 * Stav běhu, který se přenáší mezi úrovněmi (scéna se mezi nimi restartuje).
 * Ukládá se jen do paměti – mezi spuštěními hry se běh neukládá (sekce 15).
 */
export interface RunState {
  runSeed: number;
  characterId: string;
  /** Aktivní požehnání sochy (přenáší se mezi úrovněmi). */
  statueId: string | null;
  /** Hloubka sestupu 1, 2, 3, … (nekonečno). */
  depth: number;
  /** Odvozeno z hloubky (Endless.depthInfo) – biom a úroveň ve světě. */
  world: number;
  level: number;
  hp: number | null; // null = plné (nový běh)
  energy: number | null;
  weaponIds: string[] | null;
  activeWeapon: number;
  kills: number;
  /** Zlato platí jen v běhu – po smrti propadá. */
  gold: number;
  /** Získané buffy (id; stackovatelné se mohou opakovat). */
  buffIds: string[];
  /** Meta-progrese běhu (připíše se do save na konci). */
  bossesKilled: number;
  materials: { iron: number; wood: number; shard: number };
  weaponsSeen: string[];
  enemiesSeen: string[];
  /** Stínoví vojáci nekromanta (id nepřátel) – přecházejí mezi úrovněmi. */
  shadowArmy: string[];
  /** Elementová komba v tomto běhu (úspěch „Mistr komb“). */
  combos: number;
  /** Režim: nekonečný sestup, nebo denní výzva daného dne. */
  mode: 'endless' | 'daily';
  day: string | null;
  /** Doplňky: 1 amulet a 2 prsteny (platí jen pro tento běh). */
  accessories: AccessoryLoadout;
  /** Oživení za gemy jde jen jednou za běh. */
  revived: boolean;
  /** Čas začátku běhu (ms) – pro žebříček. */
  startedAt: number;
}

export function newRun(
  runSeed: number,
  characterId: string,
  now = Date.now(),
  daily: string | null = null,
): RunState {
  return {
    runSeed,
    combos: 0,
    mode: daily ? 'daily' : 'endless',
    day: daily,
    characterId,
    statueId: null,
    depth: 1,
    world: 1,
    level: 1,
    hp: null,
    energy: null,
    weaponIds: null,
    activeWeapon: 0,
    kills: 0,
    gold: 0,
    buffIds: [],
    bossesKilled: 0,
    materials: { iron: 0, wood: 0, shard: 0 },
    weaponsSeen: [],
    enemiesSeen: [],
    shadowArmy: [],
    accessories: emptyLoadout(),
    revived: false,
    startedAt: now,
  };
}

export const levelLabel = (depth: number): string => t('depth.label', { n: depth });
