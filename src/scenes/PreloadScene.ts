import { applyUnlocks } from '../meta/Achievements';
import { t } from '../i18n/i18n';
import Phaser from 'phaser';
import { DataRegistry, setRegistry } from '../data/DataRegistry';
import { initMeta, meta } from '../meta/MetaStore';
import { AudioSystem, getAudio, setAudio } from '../systems/AudioSystem';
import { MusicSystem, getMusic, musicKey, setMusic } from '../systems/MusicSystem';
import { wireSfx } from '../systems/SfxListener';
import { createPlaceholderTextures } from '../ui/PlaceholderTextures';

/**
 * Preload: validace všech JSON dat, načtení hudby a příprava textur.
 * Chybná data hru zastaví hned tady.
 */
export class PreloadScene extends Phaser.Scene {
  private reg: DataRegistry | null = null;
  private error: unknown = null;

  constructor() {
    super('Preload');
  }

  preload(): void {
    try {
      this.reg = DataRegistry.load();
    } catch (err) {
      this.error = err;
      return;
    }
    // Hudba: hned jen krátká smyčka pro menu, zbytek (několik MB) stáhne na pozadí MusicLoaderScene.
    const menu = this.reg.music.tracks.find((t) => t.id === this.reg?.music.menu);
    if (menu) this.load.audio(musicKey(menu.id), menu.file);
    const { width: w, height: h } = this.scale;
    const label = this.add
      .text(w / 2, h / 2, t('loading'), {
        fontFamily: 'monospace',
        fontSize: '24px',
        color: '#9a9aa8',
      })
      .setOrigin(0.5);
    this.load.on('progress', (p: number) =>
      label.setText(t('loadingPct', { n: Math.round(p * 100) })),
    );
    // Chybějící skladba hru nezastaví – jen nebude hrát.
    this.load.on('loaderror', (file: Phaser.Loader.File) =>
      console.warn('[music] Failed to load', file.src),
    );
  }

  create(): void {
    const reg = this.reg;
    if (!reg) {
      console.error(this.error);
      this.add
        .text(20, 20, t('dataError', { err: String(this.error) }), {
          fontFamily: 'monospace',
          fontSize: '18px',
          color: '#ff6b6b',
          wordWrap: { width: this.scale.width - 40 },
        })
        .setOrigin(0);
      return;
    }
    setRegistry(reg);
    createPlaceholderTextures(
      this,
      reg,
      reg.allCharacters().map((c) => c.id),
      reg.allEnemies().map((e) => e.id),
    );
    initMeta(); // načte save (s migrací) z localStorage
    // Zamčené věci (odměny za úspěchy) nepadají, dokud je hráč neodemkne.
    applyUnlocks([...reg.allWeapons(), ...reg.allAccessories()], meta().achievements.unlocked);
    // Zvuk: hlasitost z nastavení; prohlížeč ho povolí až po první interakci.
    setAudio(new AudioSystem(reg.sfx));
    setMusic(new MusicSystem(this.sound, reg.music, (key) => this.cache.audio.exists(key)));
    applyAudioSettings();
    wireSfx();
    const unlock = () => getAudio()?.resume();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    this.scene.launch('MusicLoader'); // hudba úrovní a bossů se stahuje na pozadí
    this.scene.start('MainMenu');
  }
}

/** Přenese hlasitost z nastavení do zvukových efektů i hudby. */
export function applyAudioSettings(): void {
  const st = meta().settings;
  getAudio()?.setVolume(st.masterVolume, st.sfxVolume);
  getMusic()?.setVolume(st.masterVolume * st.musicVolume);
}
