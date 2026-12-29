/**
 * Úspěchy: cíle mezi běhy. Každý dá gemy, nebo odemkne věc do lootu
 * (zamčené zbraně a doplňky do té doby vůbec nepadají).
 * Čistá logika – scéna jen posílá signály a zobrazí výsledek.
 */
export interface AchievementDef {
  id: string;
  reward: { gems?: number; unlock?: string };
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: 'first_boss', reward: { gems: 50 } },
  { id: 'depth_10', reward: { unlock: 'myth_starfall' } },
  { id: 'depth_25', reward: { unlock: 'amulet_dragonheart' } },
  { id: 'dragon_slayer', reward: { unlock: 'myth_soulreaper' } },
  { id: 'all_bosses', reward: { unlock: 'myth_void_eye' } },
  { id: 'kills_1000', reward: { unlock: 'myth_worldbreaker' } },
  { id: 'combo_master', reward: { unlock: 'ring_eclipse' } },
  { id: 'untouchable', reward: { gems: 150 } },
  { id: 'daily', reward: { gems: 100 } },
  { id: 'secrets', reward: { unlock: 'amulet_phoenix' } },
  { id: 'collector', reward: { gems: 80 } },
];

/** Věci, které jsou zamčené, dokud hráč nezíská příslušný úspěch. */
export const LOCKED_ITEMS: readonly string[] = ACHIEVEMENTS.flatMap((a) =>
  a.reward.unlock ? [a.reward.unlock] : [],
);

export type AchievementSignal =
  | { kind: 'bossKilled'; bossId: string; hitless: boolean }
  | { kind: 'depth'; depth: number; daily: boolean }
  | { kind: 'combos'; inRun: number }
  | { kind: 'kills'; total: number }
  | { kind: 'secrets'; total: number }
  | { kind: 'accessories'; equipped: number };

export interface AchievementProgress {
  unlocked: readonly string[];
  /** Id bossů, které hráč kdy porazil. */
  bossesDefeated: readonly string[];
}

/** Které úspěchy signál nově splnil (už získané se nevrací). */
export function evaluate(
  sig: AchievementSignal,
  p: AchievementProgress,
  allBossIds: readonly string[],
): string[] {
  const got: string[] = [];
  const earn = (id: string, ok: boolean) => {
    if (ok && !p.unlocked.includes(id) && !got.includes(id)) got.push(id);
  };
  switch (sig.kind) {
    case 'bossKilled': {
      const defeated = new Set([...p.bossesDefeated, sig.bossId]);
      earn('first_boss', true);
      earn('dragon_slayer', sig.bossId === 'ember_dragon');
      earn('untouchable', sig.hitless);
      earn(
        'all_bosses',
        allBossIds.every((id) => defeated.has(id)),
      );
      break;
    }
    case 'depth':
      earn('depth_10', sig.depth >= 10);
      earn('depth_25', sig.depth >= 25);
      earn('daily', sig.daily && sig.depth >= 6); // denní výzva: projdi prvním bossem
      break;
    case 'combos':
      earn('combo_master', sig.inRun >= 10);
      break;
    case 'kills':
      earn('kills_1000', sig.total >= 1000);
      break;
    case 'secrets':
      earn('secrets', sig.total >= 3);
      break;
    case 'accessories':
      earn('collector', sig.equipped >= 3);
      break;
  }
  return got;
}

export function achievement(id: string): AchievementDef {
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  if (!a) throw new Error(`Neznámý úspěch: ${id}`);
  return a;
}

/** Odemčené věci (z odměn získaných úspěchů). */
export function unlockedItems(unlocked: readonly string[]): Set<string> {
  return new Set(unlocked.flatMap((id) => achievement(id).reward.unlock ?? []));
}

/** Zamčené věci nepadají: dostanou váhu 0 (originál si pamatujeme pro odemčení). */
const originalWeight = new Map<string, number>();
export function applyUnlocks(
  items: readonly { id: string; weight: number }[],
  unlocked: readonly string[],
): void {
  const open = unlockedItems(unlocked);
  for (const it of items) {
    if (!LOCKED_ITEMS.includes(it.id)) continue;
    if (!originalWeight.has(it.id)) originalWeight.set(it.id, it.weight);
    it.weight = open.has(it.id) ? originalWeight.get(it.id)! : 0;
  }
}
