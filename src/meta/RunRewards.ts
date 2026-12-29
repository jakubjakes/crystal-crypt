import type { Balance } from '../data/schemas';
import type { Materials, SaveData } from './SaveSystem';

/** Shrnutí běhu pro výpočet odměn. */
export interface RunResult {
  /** Dosažená hloubka sestupu (1, 2, 3, …). */
  depth: number;
  bossesKilled: number;
  kills: number;
  materials: Materials;
  weaponsSeen: readonly string[];
  enemiesSeen: readonly string[];
}

/** Gemy za běh: za dokončené úrovně, bosse a zabití. */
export function computeGems(r: RunResult, m: Balance['meta']): number {
  const levelsCleared = Math.max(0, r.depth - 1);
  return (
    levelsCleared * m.gemsPerLevel +
    r.bossesKilled * m.gemsPerBoss +
    Math.floor(r.kills / m.killsPerGem)
  );
}

/** Připíše výsledek běhu do save (gemy, materiály, statistiky, galerie). Vrací získané gemy. */
export function bankRun(save: SaveData, r: RunResult, m: Balance['meta']): number {
  const gems = computeGems(r, m);
  save.gems += gems;
  save.materials.iron += r.materials.iron;
  save.materials.wood += r.materials.wood;
  save.materials.shard += r.materials.shard;
  save.stats.runs++;
  save.stats.kills += r.kills;
  save.stats.bestDepth = Math.max(save.stats.bestDepth, r.depth);
  save.stats.gemsEarned += gems;
  const add = (list: string[], ids: readonly string[]) =>
    ids.forEach((id) => list.includes(id) || list.push(id));
  add(save.discovered.weapons, r.weaponsSeen);
  add(save.discovered.enemies, r.enemiesSeen);
  return gems;
}
