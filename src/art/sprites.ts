import { DARK_ENEMY_IDS, darkBoss, darkEnemy, heroSprites } from './darkArt';
import type { PixelSprite } from './PixelArt';
import { marenSprites, MIMIC } from './stoneStyle';

/* Rozcestník spritů: kdo je kdo podle id z dat. Vlastní kresba je v darkArt.ts a stoneStyle.ts. */

export const characterSprites = (id: string): { idle: PixelSprite; walk: PixelSprite } | null =>
  id === 'paladin' ? marenSprites() : heroSprites(id);

export const enemySprite = (id: string): PixelSprite | null =>
  id === 'mimic' ? MIMIC : darkEnemy(id);

export const bossSprite = (id: string): PixelSprite | null => darkBoss(id);

export const ENEMY_ART_IDS = [...DARK_ENEMY_IDS, 'mimic'];
