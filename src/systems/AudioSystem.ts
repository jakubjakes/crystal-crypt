import type { SfxDef } from '../data/schemas';

/**
 * Zvukové efekty syntetizované přes WebAudio (žádné soubory, žádné cizí assety).
 * Každý efekt = oscilátor nebo šum s frekvenčním sweepem a obálkou hlasitosti.
 * Hlasitost se bere z nastavení, opakované zvuky se omezují (minInterval).
 */
export class AudioSystem {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private lastPlayed = new Map<string, number>();
  private volume = 0.64;

  constructor(private readonly defs: Record<string, SfxDef>) {}

  /** Prohlížeč pustí zvuk až po první interakci uživatele – kontext tvoříme líně. */
  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const AC =
      globalThis.AudioContext ??
      (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.ctx.destination);
    // Bílý šum pro výstřely z brokovnice a výbuchy (1 s, přehrává se kus).
    const len = this.ctx.sampleRate;
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1; // šum je jen zvuk, ne herní logika
    return this.ctx;
  }

  /** master × sfx z nastavení. */
  setVolume(master: number, sfx: number): void {
    this.volume = master * sfx;
    if (this.master) this.master.gain.value = this.volume;
  }

  resume(): void {
    void this.ensure()?.resume();
  }

  play(id: string): void {
    const def = this.defs[id];
    if (!def || this.volume <= 0) return;
    const ctx = this.ensure();
    if (!ctx || !this.master || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (now - (this.lastPlayed.get(id) ?? -1) < def.minInterval) return;
    this.lastPlayed.set(id, now);

    const pitch = 1 + (Math.random() * 2 - 1) * def.pitchJitter;
    const [f0, f1] = def.freq;
    const end = now + def.duration;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(def.volume, now + Math.min(0.01, def.duration / 4));
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    gain.connect(this.master);

    if (def.wave === 'noise') {
      // Šum přes filtr, jehož frekvence klesá = „bum“ / „pšš“.
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(f0 * pitch, now);
      filter.frequency.exponentialRampToValueAtTime(f1 * pitch, end);
      src.connect(filter).connect(gain);
      src.start(now, Math.random() * 0.5, def.duration);
    } else {
      const osc = ctx.createOscillator();
      osc.type = def.wave;
      osc.frequency.setValueAtTime(f0 * pitch, now);
      osc.frequency.exponentialRampToValueAtTime(f1 * pitch, end);
      osc.connect(gain);
      osc.start(now);
      osc.stop(end + 0.02);
    }
  }
}

/** Jedna instance pro celou hru (vytvoří ji PreloadScene). */
let audio: AudioSystem | null = null;
export function setAudio(a: AudioSystem): void {
  audio = a;
}
export function sfx(id: string): void {
  audio?.play(id);
}
export function getAudio(): AudioSystem | null {
  return audio;
}
