import { z } from 'zod';
import type { KeyValueStorage } from './SaveSystem';

/**
 * Žebříček: kdo se dostal nejhlouběji. Online přes Supabase (REST API, bez SDK),
 * a když Supabase nastavený není, lokálně v prohlížeči. Herní kód zná jen rozhraní
 * LeaderboardProvider, takže se zdroj dá vyměnit bez dalších změn.
 */

export interface ScoreEntry {
  name: string;
  depth: number;
  character: string;
  kills: number;
  durationSec: number;
  createdAt?: string | undefined;
  /** Nekonečný sestup, nebo denní výzva (ta má vlastní žebříček pro každý den). */
  mode?: 'endless' | 'daily' | undefined;
  /** Den denní výzvy (RRRR-MM-DD). */
  day?: string | null | undefined;
}

/** Který žebříček: nekonečný, nebo denní výzva konkrétního dne. */
export type Board = { mode: 'endless' } | { mode: 'daily'; day: string };

const matches = (e: ScoreEntry, b: Board): boolean =>
  (e.mode ?? 'endless') === b.mode && (b.mode === 'endless' || e.day === b.day);

/** Validace – data ze serveru jsou cizí vstup, nikdy jim slepě nevěříme. */
export const ScoreSchema = z.object({
  name: z.string().min(2).max(16),
  depth: z.number().int().min(1).max(10_000),
  character: z.string().min(1).max(32),
  kills: z.number().int().min(0).max(1_000_000),
  durationSec: z.number().int().min(0).max(360_000),
  createdAt: z.string().optional(),
  mode: z.enum(['endless', 'daily']).optional(),
  day: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
});

/** Jméno hráče: jen písmena (i s diakritikou), čísla, mezera, _ a -, 2–16 znaků. */
export function sanitizeName(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16);
}

export const isValidName = (name: string): boolean => sanitizeName(name).length >= 2;

/** Pořadí: hlouběji je lepší; při shodě víc zabití; pak kdo to stihl rychleji. */
export function compareScores(a: ScoreEntry, b: ScoreEntry): number {
  return b.depth - a.depth || b.kills - a.kills || a.durationSec - b.durationSec;
}

export interface LeaderboardProvider {
  readonly kind: 'online' | 'local';
  submit(entry: ScoreEntry): Promise<void>;
  top(limit: number, board?: Board): Promise<ScoreEntry[]>;
}

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

/** Supabase REST (PostgREST). Anon klíč je veřejný; zápis hlídají RLS pravidla v supabase/schema.sql. */
export class SupabaseLeaderboard implements LeaderboardProvider {
  readonly kind = 'online' as const;

  constructor(
    private readonly url: string,
    private readonly anonKey: string,
    private readonly fetchFn: FetchFn = (u, i) => fetch(u, i),
  ) {}

  private headers(): Record<string, string> {
    return {
      apikey: this.anonKey,
      Authorization: `Bearer ${this.anonKey}`,
      'Content-Type': 'application/json',
    };
  }

  async submit(e: ScoreEntry): Promise<void> {
    const entry = ScoreSchema.parse({ ...e, name: sanitizeName(e.name) });
    const res = await this.fetchFn(`${this.url}/rest/v1/scores`, {
      method: 'POST',
      headers: { ...this.headers(), Prefer: 'return=minimal' },
      body: JSON.stringify({
        name: entry.name,
        depth: entry.depth,
        character: entry.character,
        kills: entry.kills,
        duration_sec: entry.durationSec,
        mode: entry.mode ?? 'endless',
        day: entry.mode === 'daily' ? entry.day : null,
      }),
    });
    if (!res.ok) throw new Error(`Leaderboard rejected the score (${res.status})`);
  }

  async top(limit: number, board: Board = { mode: 'endless' }): Promise<ScoreEntry[]> {
    const q = new URLSearchParams({
      select: 'name,depth,character,kills,duration_sec,created_at,mode,day',
      order: 'depth.desc,kills.desc,duration_sec.asc',
      limit: String(Math.min(100, Math.max(1, limit))),
      mode: `eq.${board.mode}`,
    });
    if (board.mode === 'daily') q.set('day', `eq.${board.day}`);
    const res = await this.fetchFn(`${this.url}/rest/v1/scores?${q}`, { headers: this.headers() });
    if (!res.ok) throw new Error(`Leaderboard request failed (${res.status})`);
    const rows: unknown = await res.json();
    if (!Array.isArray(rows)) return [];
    const out: ScoreEntry[] = [];
    for (const r of rows as Record<string, unknown>[]) {
      const parsed = ScoreSchema.safeParse({
        name: r.name,
        depth: r.depth,
        character: r.character,
        kills: r.kills,
        durationSec: r.duration_sec,
        createdAt: typeof r.created_at === 'string' ? r.created_at : undefined,
        mode: r.mode === 'daily' ? 'daily' : 'endless',
        day: typeof r.day === 'string' ? r.day : null,
      });
      if (parsed.success) out.push(parsed.data); // vadné řádky přeskočíme
    }
    return out;
  }
}

/** Lokální žebříček (jen tenhle prohlížeč) – záloha, dokud není nastavený Supabase. */
export class LocalLeaderboard implements LeaderboardProvider {
  readonly kind = 'local' as const;
  static readonly KEY = 'krystalova-kobka.leaderboard';

  constructor(
    private readonly storage: KeyValueStorage,
    private readonly max = 50,
  ) {}

  private read(): ScoreEntry[] {
    try {
      const raw: unknown = JSON.parse(this.storage.getItem(LocalLeaderboard.KEY) ?? '[]');
      return Array.isArray(raw)
        ? raw.flatMap((r) => (ScoreSchema.safeParse(r).success ? [r as ScoreEntry] : []))
        : [];
    } catch {
      return [];
    }
  }

  async submit(e: ScoreEntry): Promise<void> {
    const entry = ScoreSchema.parse({
      ...e,
      name: sanitizeName(e.name),
      createdAt: new Date().toISOString(),
    });
    const all = [...this.read(), entry].sort(compareScores).slice(0, this.max);
    this.storage.setItem(LocalLeaderboard.KEY, JSON.stringify(all));
  }

  async top(limit: number, board: Board = { mode: 'endless' }): Promise<ScoreEntry[]> {
    return this.read()
      .filter((e) => matches(e, board))
      .sort(compareScores)
      .slice(0, limit);
  }
}

/** Online, pokud jsou při buildu nastavené VITE_SUPABASE_URL a VITE_SUPABASE_ANON_KEY. */
export function createLeaderboard(
  env: { url?: string | undefined; key?: string | undefined },
  storage: KeyValueStorage,
): LeaderboardProvider {
  if (env.url && env.key) return new SupabaseLeaderboard(env.url.replace(/\/$/, ''), env.key);
  return new LocalLeaderboard(storage);
}

/** Promise s časovým limitem – ať se menu nezasekne na pomalé síti. */
export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Connection timed out')), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(t);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });
}

let provider: LeaderboardProvider | null = null;
export function leaderboard(): LeaderboardProvider {
  if (!provider) {
    const env = import.meta.env as Record<string, string | undefined>;
    const memory = new Map<string, string>();
    const storage: KeyValueStorage = (() => {
      try {
        return globalThis.localStorage;
      } catch {
        return { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v) };
      }
    })();
    provider = createLeaderboard(
      { url: env.VITE_SUPABASE_URL, key: env.VITE_SUPABASE_ANON_KEY },
      storage,
    );
  }
  return provider;
}
