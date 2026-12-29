import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';
import { BuffSelectScene } from './scenes/BuffSelectScene';
import { LobbyScene } from './scenes/LobbyScene';
import { MainMenuScene } from './scenes/MainMenuScene';
import { SettingsScene } from './scenes/SettingsScene';
import { GameOverScene } from './scenes/GameOverScene';
import { HudScene } from './scenes/HudScene';
import { PreloadScene } from './scenes/PreloadScene';
import { MusicLoaderScene } from './scenes/MusicLoaderScene';
import { RunScene } from './scenes/RunScene';

/**
 * Vnitřní rozlišení 1440×810. Herní svět kreslíme se zoomem 3 (=> 480×270 „pixel-art“ pixelů),
 * HUD bez zoomu, takže text je ostrý. pixelArt vypne vyhlazování textur.
 */
const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: 1440,
  height: 810,
  pixelArt: true,
  // DOM vrstva nad canvasem – pro textové pole se jménem v hlavním menu.
  dom: { createContainer: true },
  backgroundColor: '#0b0b12',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  physics: {
    default: 'arcade',
    arcade: { fps: 60, fixedStep: true, debug: false },
  },
  scene: [
    BootScene,
    PreloadScene,
    MusicLoaderScene,
    MainMenuScene,
    LobbyScene,
    RunScene,
    HudScene,
    BuffSelectScene,
    GameOverScene,
    SettingsScene,
  ],
});

// Jen při vývoji: přístup ke hře z konzole prohlížeče (ladění, budoucí debug panel F1).
if (import.meta.env.DEV) (window as unknown as { __game: Phaser.Game }).__game = game;
