import { describe, expect, it } from 'vitest';
import {
  LocalLeaderboard,
  SupabaseLeaderboard,
  compareScores,
  createLeaderboard,
  isValidName,
  sanitizeName,
  type ScoreEntry,
} from '../src/meta/Leaderboard';
import type { KeyValueStorage } from '../src/meta/SaveSystem';

const memory = (): KeyValueStorage => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
};
const entry = (name: string, depth: number, kills = 0, durationSec = 100): ScoreEntry => ({
  name,
  depth,
  character: 'warden',
  kills,
  durationSec,
});

describe('Jméno hráče', () => {
  it('nechá písmena s diakritikou, čísla, mezeru, _ a -; zbytek zahodí', () => {
    expect(sanitizeName('  Kuba_<script>  ')).toBe('Kuba_script');
    expect(sanitizeName('Žluťoučký kůň 2')).toBe('Žluťoučký kůň 2');
    expect(sanitizeName('a'.repeat(40))).toHaveLength(16);
    expect(isValidName('x')).toBe(false);
    expect(isValidName('Jo')).toBe(true);
  });
});

describe('Pořadí', () => {
  it('hloubka > zabití > rychlost', () => {
    const list = [entry('A', 5, 10), entry('B', 7, 1), entry('C', 5, 20), entry('D', 5, 20, 50)];
    expect(list.sort(compareScores).map((e) => e.name)).toEqual(['B', 'D', 'C', 'A']);
  });
});

describe('Lokální žebříček', () => {
  it('ukládá, řadí a drží max. počet', async () => {
    const lb = new LocalLeaderboard(memory(), 3);
    for (const [n, d] of [
      ['Ana', 3],
      ['Bob', 9],
      ['Cyril', 1],
      ['Dan', 6],
    ] as const)
      await lb.submit(entry(n, d));
    expect((await lb.top(10)).map((e) => e.name)).toEqual(['Bob', 'Dan', 'Ana']);
  });

  it('odmítne nesmyslná data', async () => {
    const lb = new LocalLeaderboard(memory());
    await expect(lb.submit(entry('X', 0))).rejects.toThrow();
  });
});

describe('Supabase žebříček (s falešným fetch)', () => {
  it('zápis: POST na /rest/v1/scores s klíčem a snake_case poli', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const lb = new SupabaseLeaderboard('https://p.supabase.co', 'KEY', async (url, init) => {
      calls.push({ url, init });
      return new Response(null, { status: 201 });
    });
    await lb.submit(entry('Kuba!', 12, 40, 600));
    expect(calls[0]!.url).toBe('https://p.supabase.co/rest/v1/scores');
    const h = calls[0]!.init!.headers as Record<string, string>;
    expect(h.apikey).toBe('KEY');
    expect(JSON.parse(String(calls[0]!.init!.body))).toEqual({
      name: 'Kuba',
      depth: 12,
      character: 'warden',
      kills: 40,
      duration_sec: 600,
      mode: 'endless',
      day: null,
    });
  });

  it('denní výzva: zápis s dnem a dotaz filtruje režim a den', async () => {
    const urls: string[] = [];
    let body = '';
    const lb = new SupabaseLeaderboard('https://p.supabase.co', 'KEY', async (url, init) => {
      urls.push(url);
      if (init?.body) body = String(init.body);
      return new Response(init?.method === 'POST' ? null : '[]', {
        status: init?.method === 'POST' ? 201 : 200,
      });
    });
    await lb.submit({ ...entry('Kuba', 7, 10, 100), mode: 'daily', day: '2026-12-21' });
    expect(JSON.parse(body)).toMatchObject({ mode: 'daily', day: '2026-12-21' });
    await lb.top(10, { mode: 'daily', day: '2026-12-21' });
    expect(urls[1]).toContain('mode=eq.daily');
    expect(urls[1]).toContain('day=eq.2026-12-21');
  });

  it('lokální žebříček odděluje nekonečno a jednotlivé dny', async () => {
    const store = new Map<string, string>();
    const lb = new LocalLeaderboard({
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => void store.set(k, v),
    });
    await lb.submit(entry('Aaa', 30, 1, 1));
    await lb.submit({ ...entry('Bbb', 5, 1, 1), mode: 'daily', day: '2026-12-21' });
    await lb.submit({ ...entry('Ccc', 9, 1, 1), mode: 'daily', day: '2026-12-20' });
    expect((await lb.top(10)).map((e) => e.name)).toEqual(['Aaa']);
    expect((await lb.top(10, { mode: 'daily', day: '2026-12-21' })).map((e) => e.name)).toEqual([
      'Bbb',
    ]);
  });

  it('čtení: seřazený dotaz s limitem, vadné řádky přeskočí', async () => {
    let asked = '';
    const lb = new SupabaseLeaderboard('https://p.supabase.co', 'KEY', async (url) => {
      asked = url;
      return new Response(
        JSON.stringify([
          {
            name: 'Ana',
            depth: 20,
            character: 'mage',
            kills: 300,
            duration_sec: 1200,
            created_at: '2026-01-01',
          },
          { name: '<x>', depth: -5, character: 'hack', kills: 0, duration_sec: 0 },
        ]),
        { status: 200 },
      );
    });
    const top = await lb.top(10);
    expect(asked).toContain('order=depth.desc');
    expect(asked).toContain('limit=10');
    expect(top).toHaveLength(1);
    expect(top[0]).toMatchObject({ name: 'Ana', depth: 20, durationSec: 1200 });
  });

  it('chyba serveru se nepřejde potichu', async () => {
    const lb = new SupabaseLeaderboard(
      'https://p.supabase.co',
      'KEY',
      async () => new Response('no', { status: 401 }),
    );
    await expect(lb.top(5)).rejects.toThrow(/401/);
  });

  it('bez nastavení se použije lokální žebříček', () => {
    expect(createLeaderboard({}, memory()).kind).toBe('local');
    expect(createLeaderboard({ url: 'https://x.supabase.co/', key: 'k' }, memory()).kind).toBe(
      'online',
    );
  });
});
