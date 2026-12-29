import Phaser from 'phaser';
import type { DataRegistry } from '../data/DataRegistry';
import { paintSprite, spriteSize, type PixelSprite } from '../art/PixelArt';
import { ITEM_SPRITES } from '../art/itemArt';
import { OBJECTS } from '../art/objectArt';
import { weaponSprite } from '../art/weaponArt';
import { weaponTexture } from './itemTexture';
import { bossSprite, characterSprites, enemySprite } from '../art/sprites';
import {
  CHEST_CLOSED,
  CHEST_OPEN,
  paintStoneTiles,
  SKULL_PILE,
  STONE_TILE_COUNT,
  torchSprite,
  chestVariant,
  PROPS,
} from '../art/stoneStyle';

/** Pixel art → textura se snímky vedle sebe + animace `${key}_${name}`. */
function registerSprite(
  scene: Phaser.Scene,
  key: string,
  sprite: PixelSprite,
  anims: { name: string; frames: number[]; fps: number }[],
): void {
  const { w, h } = spriteSize(sprite);
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, w * sprite.frames.length, h);
  if (!tex) return;
  paintSprite(tex.getContext(), sprite);
  sprite.frames.forEach((_, i) => tex.add(i, 0, i * w, 0, w, h));
  tex.refresh();
  for (const a of anims) {
    const animKey = `${key}_${a.name}`;
    if (scene.anims.exists(animKey)) scene.anims.remove(animKey);
    scene.anims.create({
      key: animKey,
      frames: a.frames.map((f) => ({ key, frame: f })),
      frameRate: a.fps,
      repeat: -1,
    });
  }
}

/**
 * Placeholder grafika kreslená kódem (obdélníky a kruhy). Později ji nahradí
 * pixel-art assety s licencí CC0 – stačí pak jen načíst obrázky se stejnými klíči.
 */
export function createPlaceholderTextures(
  scene: Phaser.Scene,
  reg: DataRegistry,
  characterIds: string[],
  enemyIds: string[],
): void {
  const T = reg.balance.tileSize;
  const draw = (
    key: string,
    w: number,
    h: number,
    paint: (g: Phaser.GameObjects.Graphics) => void,
  ) => {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    paint(g);
    g.generateTexture(key, w, h);
    g.destroy();
  };

  // Kamenná sada dlaždic pro každý svět (motivy v stoneStyle.ts) a pochodně v barvě světa.
  for (const w of reg.worlds) {
    const key = `tiles_${w.id}`;
    if (scene.textures.exists(key)) scene.textures.remove(key);
    const tex = scene.textures.createCanvas(key, T * STONE_TILE_COUNT, T);
    if (tex) {
      paintStoneTiles(tex.getContext(), w.id);
      tex.refresh();
    }
    registerSprite(scene, `torch_${w.id}`, torchSprite(w.id), []);
  }

  // Postavy: vlastní pixel art (src/art/sprites.ts) s animací stání a běhu.
  for (const id of characterIds) {
    const art = characterSprites(id);
    if (!art) continue;
    registerSprite(
      scene,
      `char_${id}`,
      { frames: [...art.idle.frames, ...art.walk.frames], palette: art.idle.palette },
      [
        { name: 'idle', frames: [0, 1], fps: art.idle.fps ?? 2 },
        { name: 'walk', frames: [2, 3, 4, 5], fps: art.walk.fps ?? 10 },
      ],
    );
  }

  // Nepřátelé a bossové: kresba podle id (src/art/darkArt.ts).
  for (const id of [...enemyIds, ...reg.allBosses().map((b) => b.id)]) {
    const art = enemySprite(id) ?? bossSprite(id);
    if (!art) throw new Error(`Chybí sprite pro '${id}'`);
    registerSprite(scene, `enemy_${id}`, art, [
      { name: 'idle', frames: [0, 1], fps: art.fps ?? 4 },
    ]);
  }

  // Střely, pickupy a doplňky (src/art/itemArt.ts).
  for (const [key, art] of Object.entries(ITEM_SPRITES)) registerSprite(scene, key, art, []);

  // Zbraně: každá má vlastní ikonu podle id (sprite v ruce, na zemi, v HUD i v kovárně).
  for (const w of reg.allWeapons()) {
    const art = weaponSprite(w.id);
    if (!art) throw new Error(`Chybí ikona zbraně '${w.id}'`);
    registerSprite(scene, weaponTexture(w), art, []);
  }

  // Truhly, obchodník.
  // Nový styl: truhla (stejná jako mimik), dekorace, pochodeň.
  for (const [key, sprite] of Object.entries({
    chest: CHEST_CLOSED,
    chest_open: CHEST_OPEN,
    skulls: SKULL_PILE,
    chest_weapon: chestVariant('weapon', false),
    chest_weapon_open: chestVariant('weapon', true),
    chest_boss: chestVariant('boss', false),
    chest_boss_open: chestVariant('boss', true),
    ...PROPS,
    ...OBJECTS,
  }))
    registerSprite(scene, key, sprite, []);
  draw('target_ring', 18, 8, (g) => {
    g.lineStyle(1, 0xff3b3b, 1).strokeEllipse(9, 4, 16, 6);
  });
  draw('spawn_ring', 16, 16, (g) => {
    g.lineStyle(2, 0xb06cff, 1).strokeCircle(8, 8, 6);
  });
  draw('bubble', 22, 22, (g) => {
    g.fillStyle(0x9fd3ff, 0.18).fillCircle(11, 11, 10);
    g.lineStyle(1, 0xd6eeff, 0.9).strokeCircle(11, 11, 10);
  });
  draw('px', 2, 2, (g) => {
    g.fillStyle(0xffffff).fillRect(0, 0, 2, 2);
  });
  draw('muzzle', 10, 8, (g) => {
    g.fillStyle(0xfff3a0, 0.9).fillTriangle(0, 1, 0, 7, 10, 4);
    g.fillStyle(0xffffff).fillCircle(2, 4, 2);
  });
  // Vinětace – tmavé okraje obrazovky (náladu dělá zadarmo).
  if (!scene.textures.exists('vignette')) {
    const w = 720;
    const h = 405;
    const tex = scene.textures.createCanvas('vignette', w, h);
    if (tex) {
      const ctx = tex.getContext();
      const grad = ctx.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, w * 0.62);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.55)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      tex.refresh();
    }
  }
  if (!scene.textures.exists('glow')) {
    const tex = scene.textures.createCanvas('glow', 48, 48);
    if (tex) {
      const ctx = tex.getContext();
      const grad = ctx.createRadialGradient(24, 24, 0, 24, 24, 24);
      grad.addColorStop(0, 'rgba(255,255,255,0.55)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 48, 48);
      tex.refresh();
    }
  }
  draw('boss_rune', 112, 112, (g) => {
    const c = 56;
    g.lineStyle(2, 0xb06cff, 0.55).strokeCircle(c, c, 52).strokeCircle(c, c, 40);
    g.lineStyle(1, 0xb06cff, 0.45).strokeCircle(c, c, 30);
    // Hvězda z čar a runy po obvodu.
    for (let i = 0; i < 5; i++) {
      const a1 = -Math.PI / 2 + (i * 4 * Math.PI) / 5;
      const a2 = -Math.PI / 2 + ((i + 1) * 4 * Math.PI) / 5;
      g.lineBetween(
        c + Math.cos(a1) * 40,
        c + Math.sin(a1) * 40,
        c + Math.cos(a2) * 40,
        c + Math.sin(a2) * 40,
      );
    }
    g.fillStyle(0xb06cff, 0.6);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.fillRect(c + Math.cos(a) * 46 - 1, c + Math.sin(a) * 46 - 2, 3, 4);
    }
  });
  draw('spark', 3, 3, (g) => {
    g.fillStyle(0xffffff).fillRect(0, 0, 3, 3);
  });
}
