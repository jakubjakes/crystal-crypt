import type Phaser from 'phaser';
import type { MusicDef } from '../data/schemas';

/** Která skladba hraje v úrovni: střídají se podle hloubky (čistá funkce – testovaná). */
export function levelTrack(depth: number, levels: readonly string[]): string {
  return levels[(Math.max(1, depth) - 1) % levels.length]!;
}

/**
 * Hudba na pozadí: hraje vždy jednu skladbu ve smyčce a mezi skladbami plynule
 * přechází (prolínání). Prohlížeč pustí zvuk až po první interakci – do té doby
 * si jen pamatuje, co má hrát.
 */
/** Klíč skladby v cache Phaseru. */
export const musicKey = (id: string) => `music_${id}`;

export class MusicSystem {
  private current: { id: string; sound: Phaser.Sound.BaseSound } | null = null;
  private wanted: string | null = null;
  private volume = 0.5;

  constructor(
    private readonly sound: Phaser.Sound.BaseSoundManager,
    private readonly def: MusicDef,
    /** Je skladba už stažená? (Hudba se dotahuje na pozadí – MusicLoaderScene.) */
    private readonly isLoaded: (key: string) => boolean = () => true,
  ) {
    // Po odemknutí zvuku (první klik/klávesa) spusť, co mělo hrát.
    sound.once('unlocked', () => {
      if (this.wanted) {
        const w = this.wanted;
        this.wanted = null;
        this.play(w);
      }
    });
  }

  private trackVolume(id: string): number {
    return (this.def.tracks.find((t) => t.id === id)?.volume ?? 1) * this.volume;
  }

  /** master × hudba z nastavení. */
  setVolume(v: number): void {
    this.volume = v;
    if (this.current) setVol(this.current.sound, this.trackVolume(this.current.id));
  }

  play(id: string): void {
    if (this.current?.id === id) return;
    if (this.sound.locked || !this.isLoaded(musicKey(id))) {
      // Zatím nejde hrát (zvuk zamčený, nebo se skladba ještě stahuje) – zapamatuj si ji.
      this.wanted = id;
      return;
    }
    this.wanted = null;
    const old = this.current;
    if (old) fade(old.sound, getVol(old.sound), 0, this.def.fadeMs, () => old.sound.destroy());
    const snd = this.sound.add(musicKey(id), { loop: true, volume: 0 });
    snd.play();
    this.current = { id, sound: snd };
    fade(snd, 0, this.trackVolume(id), this.def.fadeMs);
  }

  /** Volá MusicLoaderScene po stažení skladby: pokud na ni čekáme, začni hrát. */
  onLoaded(key: string): void {
    if (this.wanted && musicKey(this.wanted) === key) this.play(this.wanted);
  }

  stop(): void {
    this.wanted = null;
    const old = this.current;
    this.current = null;
    if (old) fade(old.sound, getVol(old.sound), 0, this.def.fadeMs, () => old.sound.destroy());
  }
}

// Phaser BaseSound nemá v typech `volume`, ale WebAudio/HTML5 zvuky ho mají.
type WithVolume = { volume: number };
const getVol = (s: Phaser.Sound.BaseSound) => (s as unknown as WithVolume).volume ?? 0;
const setVol = (s: Phaser.Sound.BaseSound, v: number) => {
  (s as unknown as WithVolume).volume = v;
};

/** Plynulá změna hlasitosti (nezávislá na scénách, takže přežije i jejich přepnutí). */
function fade(
  s: Phaser.Sound.BaseSound,
  from: number,
  to: number,
  ms: number,
  done?: () => void,
): void {
  if (ms <= 0) {
    setVol(s, to);
    done?.();
    return;
  }
  const start = performance.now();
  const tick = () => {
    const t = Math.min(1, (performance.now() - start) / ms);
    setVol(s, from + (to - from) * t);
    if (t < 1) requestAnimationFrame(tick);
    else done?.();
  };
  requestAnimationFrame(tick);
}

let music: MusicSystem | null = null;
export function setMusic(m: MusicSystem): void {
  music = m;
}
export function getMusic(): MusicSystem | null {
  return music;
}
