import { z } from 'zod';

/**
 * Ukládání meta-progrese do localStorage jako { version, data }.
 * Od začátku máme verzi a migrace: když se struktura změní, starý save se
 * postupně převede (v1 → v2 → …) místo toho, aby se rozbil.
 * Stav běhu se NEUKLÁDÁ (sekce 15) – jen to, co přežije smrt.
 */

export const SAVE_VERSION = 9;
export const SAVE_KEY = 'krystalova-kobka.save';

const MaterialsSchema = z.object({
  iron: z.number().int().min(0),
  wood: z.number().int().min(0),
  shard: z.number().int().min(0),
});

export const SettingsSchema = z.object({
  masterVolume: z.number().min(0).max(1),
  sfxVolume: z.number().min(0).max(1),
  musicVolume: z.number().min(0).max(1),
  autoAim: z.boolean(),
  damageNumbers: z.enum(['off', 'normal', 'cumulative']),
  screenShake: z.boolean(),
});
export type Settings = z.infer<typeof SettingsSchema>;

export const defaultSettings = (): Settings => ({
  masterVolume: 0.8,
  sfxVolume: 0.8,
  musicVolume: 0.6,
  autoAim: true,
  damageNumbers: 'normal',
  screenShake: true,
});

/** Aktuální podoba uložených dat (verze 9). */
export const SaveDataSchema = z.object({
  /** Jméno pro žebříček (prázdné = nezapisovat). */
  profile: z.object({ name: z.string().max(16) }),
  settings: SettingsSchema,
  gems: z.number().int().min(0),
  materials: MaterialsSchema,
  selectedCharacter: z.string(),
  /** Koupená vylepšení: id postavy → seznam id vylepšení. */
  upgrades: z.record(z.string(), z.array(z.string())),
  /** Vykovaná zbraň čekající na další běh. */
  forge: z.object({ slot: z.string().nullable() }),
  stats: z.object({
    runs: z.number().int().min(0),
    wins: z.number().int().min(0),
    kills: z.number().int().min(0),
    /** Nejhlubší dosažená úroveň (pořadové číslo 1–16). */
    bestDepth: z.number().int().min(0),
    gemsEarned: z.number().int().min(0),
  }),
  discovered: z.object({ weapons: z.array(z.string()), enemies: z.array(z.string()) }),
  /** Získané úspěchy a průběh k nim (porazení bossové, nalezené tajné místnosti). */
  achievements: z.object({
    unlocked: z.array(z.string()),
    bossesDefeated: z.array(z.string()),
    secretsFound: z.number().int().min(0),
  }),
});
export type SaveData = z.infer<typeof SaveDataSchema>;
export type Materials = z.infer<typeof MaterialsSchema>;

export function defaultSave(): SaveData {
  return {
    profile: { name: '' },
    settings: defaultSettings(),
    gems: 0,
    materials: { iron: 0, wood: 0, shard: 0 },
    selectedCharacter: 'paladin',
    upgrades: {},
    forge: { slot: null },
    stats: { runs: 0, wins: 0, kills: 0, bestDepth: 0, gemsEarned: 0 },
    discovered: { weapons: [], enemies: [] },
    achievements: { unlocked: [], bossesDefeated: [], secretsFound: 0 },
  };
}

/**
 * Migrace: index = verze, ze které se převádí. Každá funkce dostane data té verze
 * a vrátí data verze o jedna vyšší. Nová verze = přidat funkci na konec.
 */
const MIGRATIONS: Record<number, (d: Record<string, unknown>) => Record<string, unknown>> = {
  // v1 (první prototyp): upgrades byly { postava: { stat: úroveň } } a nebyla
  // kovárna, zahrada, materiály ani galerie.
  1: (d) => {
    const old = (d.upgrades ?? {}) as Record<string, Record<string, number>>;
    const statToId: Record<string, string> = {
      hp: 'hp',
      shield: 'shield',
      energy: 'energy',
      skillCooldown: 'cooldown',
    };
    const upgrades: Record<string, string[]> = {};
    for (const [char, stats] of Object.entries(old)) {
      upgrades[char] = Object.entries(stats)
        .filter(([, level]) => level > 0)
        .map(([stat]) => statToId[stat] ?? stat);
    }
    const base = defaultSave();
    const oldStats = (d.stats ?? {}) as Partial<SaveData['stats']>;
    const { settings: _ignored, profile: _p, ...v2base } = base;
    return {
      ...v2base,
      gems: d.gems ?? 0,
      selectedCharacter: d.selectedCharacter ?? base.selectedCharacter,
      upgrades,
      stats: { ...base.stats, ...oldStats },
    };
  },
  // v2 → v3: přibylo nastavení (hlasitost, auto-aim, čísla poškození, otřesy).
  2: (d) => ({ ...d, settings: defaultSettings() }),
  // v3 → v4: jméno hráče pro online žebříček.
  3: (d) => ({ ...d, profile: { name: '' } }),
  // v4 → v5: hlasitost hudby.
  4: (d) => ({ ...d, settings: { ...(d.settings as object), musicVolume: 0.6 } }),
  // v5 → v6: zahrada zrušena (záhony a buffy ze zahrady zahodíme).
  5: (d) => {
    const { garden: _g, pendingStartBuffs: _p, ...rest } = d;
    return rest;
  },
  // v6 → v7: jazyk hry (čeština/angličtina) – výchozí podle prohlížeče.
  6: (d) => ({ ...d, settings: { ...(d.settings as object), language: 'en' } }),
  // v7 → v8: úspěchy (zatím žádné získané).
  7: (d) => ({ ...d, achievements: { unlocked: [], bossesDefeated: [], secretsFound: 0 } }),
  // v8 → v9: hra je jen anglicky – nastavení jazyka zmizelo.
  8: (d) => {
    const { language: _l, ...settings } = (d.settings ?? {}) as Record<string, unknown>;
    return { ...d, settings };
  },
};

export type LoadResult =
  | { status: 'new'; data: SaveData }
  | { status: 'ok'; data: SaveData; migratedFrom?: number }
  | { status: 'corrupt'; data: SaveData; error: string }
  | { status: 'tooNew'; data: SaveData; version: number };

/** Převede libovolný uložený objekt na aktuální verzi (nebo vyhodí chybu). */
export function migrate(raw: unknown): { data: SaveData; from: number } {
  if (typeof raw !== 'object' || raw === null) throw new Error('Save není objekt');
  const r = raw as { version?: unknown; data?: unknown };
  if (typeof r.version !== 'number') throw new Error('Save nemá verzi');
  if (r.version > SAVE_VERSION) throw new Error(`Save je z novější verze (${r.version})`);
  let version = r.version;
  let data = r.data as Record<string, unknown>;
  while (version < SAVE_VERSION) {
    const step = MIGRATIONS[version];
    if (!step) throw new Error(`Chybí migrace z verze ${version}`);
    data = step(data);
    version++;
  }
  return { data: SaveDataSchema.parse(data), from: r.version };
}

/** Úložiště (v prohlížeči localStorage, v testech obyčejná mapa). */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function loadSave(storage: KeyValueStorage): LoadResult {
  const text = storage.getItem(SAVE_KEY);
  if (text === null) return { status: 'new', data: defaultSave() };
  try {
    const parsed: unknown = JSON.parse(text);
    const v = (parsed as { version?: unknown })?.version;
    if (typeof v === 'number' && v > SAVE_VERSION) {
      // Novější save nepřepisujeme – hrajeme s výchozími daty a jen v paměti.
      return { status: 'tooNew', data: defaultSave(), version: v };
    }
    const { data, from } = migrate(parsed);
    return from === SAVE_VERSION
      ? { status: 'ok', data }
      : { status: 'ok', data, migratedFrom: from };
  } catch (err) {
    // Poškozený save zálohujeme, ať o něj hráč nepřijde úplně, a začneme znovu.
    // Starší zálohu nikdy nepřepíšeme (ta bývá ta cenná) – volný slot ze tří.
    const slots = [`${SAVE_KEY}.corrupt`, `${SAVE_KEY}.corrupt.2`, `${SAVE_KEY}.corrupt.3`];
    const free = slots.find((k) => storage.getItem(k) === null) ?? slots[slots.length - 1]!;
    storage.setItem(free, text);
    return { status: 'corrupt', data: defaultSave(), error: String(err) };
  }
}

export function writeSave(storage: KeyValueStorage, data: SaveData): void {
  storage.setItem(SAVE_KEY, JSON.stringify({ version: SAVE_VERSION, data }));
}
