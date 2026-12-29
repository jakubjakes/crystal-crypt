import Phaser from 'phaser';
import { data } from '../data/DataRegistry';
import { getMusic, musicKey } from '../systems/MusicSystem';

/**
 * Neviditelná scéna, která na pozadí dotahuje hudbu (několik MB), aby start hry
 * nečekal. Běží celou dobu (nikdy se nezastaví), takže stahování nepřeruší
 * přepnutí scén. Pořadí: nejdřív hudba úrovní, potom boss.
 */
export class MusicLoaderScene extends Phaser.Scene {
  constructor() {
    super('MusicLoader');
  }

  create(): void {
    const m = data().music;
    const order = [...new Set([...m.levels, m.boss, m.bossEnraged])];
    const cache = this.game.cache.audio;
    for (const id of order) {
      const t = m.tracks.find((x) => x.id === id);
      if (t && !cache.exists(musicKey(id))) this.load.audio(musicKey(id), t.file);
    }
    this.load.on(Phaser.Loader.Events.FILE_COMPLETE, (key: string) => getMusic()?.onLoaded(key));
    this.load.start();
  }
}
