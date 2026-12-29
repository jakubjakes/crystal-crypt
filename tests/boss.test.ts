import { describe, expect, it } from 'vitest';
import { attackIntensity, planAttack, type BossEvent } from '../src/ai/BossAttacks';
import { BossBrain } from '../src/ai/BossBrain';
import { Rng } from '../src/core/rng';
import { DataRegistry } from '../src/data/DataRegistry';
import type { BossAttackDef } from '../src/data/schemas';
import { generateLevel } from '../src/gen/LevelGenerator';
import { pickBossId } from '../src/core/Endless';

const reg = DataRegistry.load();
const DT = 1 / 60;
const ctx = (seed = 1) => ({
  boss: { x: 10, y: 10 },
  player: { x: 14, y: 12 },
  room: { x0: 1, y0: 1, x1: 19, y1: 19 },
  rng: new Rng(seed),
});
const attack = (bossId: string, phase: 0 | 1, id: string): BossAttackDef =>
  reg.boss(bossId).phases[phase].attacks.find((a) => a.id === id)!;

describe('Data bossů', () => {
  it('3 bossové, jeden na svět, HP 480 / 720 / 960', () => {
    expect([1, 2, 3].map((w) => reg.bossForWorld(w).hp)).toEqual([480, 720, 960]);
  });

  it('fáze 2 je těžší: kratší pauzy, aspoň jeden nový útok, víc střel (všichni bossové)', () => {
    for (const b of reg.allBosses()) {
      const [p1, p2] = b.phases;
      expect(p2.pause[0]).toBeLessThan(p1.pause[0]);
      expect(p2.pause[1]).toBeLessThan(p1.pause[1]);
      const ids1 = new Set(p1.attacks.map((a) => a.id));
      expect(p2.attacks.some((a) => !ids1.has(a.id))).toBe(true);
      for (const a2 of p2.attacks) {
        const a1 = p1.attacks.find((a) => a.id === a2.id);
        if (a1) expect(attackIntensity(a2)).toBeGreaterThanOrEqual(attackIntensity(a1));
      }
    }
  });

  it('Šaman: fáze 1 = 3 meteory, fáze 2 = 4 meteory', () => {
    const count = (a: BossAttackDef) =>
      planAttack(a, ctx()).events.filter((e) => e.kind === 'explode').length;
    expect(count(attack('crypt_shaman', 0, 'meteors'))).toBe(3);
    expect(count(attack('crypt_shaman', 1, 'meteors'))).toBe(4);
  });
});

describe('Telegrafy (časová osa útoků)', () => {
  it('každý výbuch meteoru má stín přesně 1,0 s předem na stejném místě', () => {
    const { events } = planAttack(attack('crypt_shaman', 0, 'meteors'), ctx());
    const explodes = events.filter((e) => e.kind === 'explode');
    for (const ex of explodes) {
      const warn = events.find(
        (e): e is Extract<BossEvent, { kind: 'circleWarn' }> =>
          e.kind === 'circleWarn' && e.pos.x === ex.pos.x && e.pos.y === ex.pos.y,
      )!;
      expect(ex.t - warn.t).toBeCloseTo(1.0);
    }
  });

  it('první meteor míří přesně na hráče', () => {
    const { events } = planAttack(attack('crypt_shaman', 0, 'meteors'), ctx());
    expect(events.find((e) => e.kind === 'explode')!.pos).toEqual({ x: 14, y: 12 });
  });

  it('výpad: šipka na zemi vždy před nájezdem, řetěz ve fázi 2', () => {
    const { events } = planAttack(attack('rust_knight', 1, 'dash'), ctx());
    const dashes = events.filter((e) => e.kind === 'dash');
    expect(dashes).toHaveLength(2);
    for (const d of dashes) {
      const warn = events.find(
        (e) => e.kind === 'arrowWarn' && e.lock === (d as { lock: number }).lock,
      )!;
      expect(d.t - warn.t).toBeCloseTo(0.7);
    }
  });

  it('laser: tenká varovná čára před laserem', () => {
    const { events } = planAttack(attack('reactor_core', 0, 'lasers'), ctx());
    expect(events.map((e) => e.kind)).toEqual(['laserWarn', 'laser']);
    expect(events[1]!.t).toBeCloseTo(1.0);
  });

  it('mřížka výbuchů: šachovnice, ve fázi 2 dvě vlny pokrývají jiná pole', () => {
    const p1 = planAttack(attack('reactor_core', 0, 'grid'), ctx()).events.filter(
      (e) => e.kind === 'explode',
    );
    const p2 = planAttack(attack('reactor_core', 1, 'grid'), ctx()).events.filter(
      (e) => e.kind === 'explode',
    );
    expect(p2.length).toBeGreaterThan(p1.length);
    const key = (e: BossEvent) => ('pos' in e ? `${e.pos.x},${e.pos.y}` : '');
    const wave0 = new Set(p2.filter((e) => e.t < 1.5).map(key));
    const wave1 = p2.filter((e) => e.t >= 1.5).map(key);
    for (const k of wave1) expect(wave0.has(k)).toBe(false);
  });

  it('délka útoku pokryje poslední událost (všichni bossové)', () => {
    for (const b of reg.allBosses()) {
      for (const ph of b.phases) {
        for (const a of ph.attacks) {
          const plan = planAttack(a, ctx());
          expect(plan.duration).toBeGreaterThanOrEqual(Math.max(...plan.events.map((e) => e.t)));
        }
      }
    }
  });
});

describe('BossBrain', () => {
  function runBrain(brain: BossBrain, seconds: number, hp: () => number) {
    const started: string[] = [];
    const flags = { transition: 0, enraged: 0, invulnSeen: false };
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      const d = brain.update(DT, hp());
      if (d.startAttack) {
        started.push(d.startAttack.id);
        brain.beginAttack(planAttack(d.startAttack, ctx(i)).duration);
      }
      if (d.phaseTransition) flags.transition++;
      if (d.enraged) flags.enraged++;
      if (brain.state === 'transition' && brain.invulnerable) flags.invulnSeen = true;
    }
    return { started, flags };
  }

  it('stejný útok nikdy dvakrát po sobě', () => {
    const brain = new BossBrain(reg.bossForWorld(1), new Rng(3));
    const { started } = runBrain(brain, 120, () => 1);
    expect(started.length).toBeGreaterThan(10);
    for (let i = 1; i < started.length; i++) expect(started[i]).not.toBe(started[i - 1]);
  });

  it('intro: chvíli neútočí a je nezranitelný', () => {
    const brain = new BossBrain(reg.bossForWorld(1), new Rng(3));
    expect(brain.invulnerable).toBe(true);
    const { started } = runBrain(brain, 1.4, () => 1);
    expect(started).toHaveLength(0);
  });

  it('při 50 % HP nezranitelný přechod, pak fáze 2 s novými útoky', () => {
    const brain = new BossBrain(reg.bossForWorld(1), new Rng(5));
    let hp = 1;
    runBrain(brain, 5, () => hp);
    hp = 0.49;
    const { started, flags } = runBrain(brain, 40, () => hp);
    expect(flags.transition).toBe(1);
    expect(flags.invulnSeen).toBe(true);
    expect(flags.enraged).toBe(1);
    expect(brain.phase).toBe(2);
    expect(started).toContain('spiral'); // útok, který fáze 1 nemá
  });

  it('status efekty trvají na bossovi polovinu', () => {
    expect(new BossBrain(reg.bossForWorld(2), new Rng(1)).statusDuration(1.5)).toBeCloseTo(0.75);
  });
});

describe('Úroveň x-5', () => {
  it('končí místností s bossem a nemá portál (ten se objeví až po bossovi)', () => {
    for (let seed = 1; seed < 15; seed++) {
      const lvl = generateLevel({
        runSeed: seed,
        world: 1,
        level: 5,
        depth: 5,
        templates: reg.allRooms(),
        config: reg.balance.level,
      });
      expect(lvl.rooms.filter((r) => r.type === 'boss')).toHaveLength(1);
      expect(lvl.rooms.filter((r) => r.type === 'portal')).toHaveLength(0);
      expect(lvl.rooms.find((r) => r.type === 'boss')!.mainPath).toBe(true);
    }
  });
});

describe('Noví bossové a jejich útoky', () => {
  it('7 bossů, každý svět má aspoň dva', () => {
    expect(reg.allBosses()).toHaveLength(7);
    for (const w of [1, 2, 3])
      expect(reg.allBosses().filter((b) => b.world === w).length).toBeGreaterThanOrEqual(2);
  });

  it('každý zásah má telegraf předem (kruh/zóna/kužel)', () => {
    for (const b of reg.allBosses()) {
      for (const ph of b.phases) {
        for (const a of ph.attacks) {
          const { events } = planAttack(a, ctx(3));
          for (const e of events) {
            if (e.kind === 'explode') {
              const warn = events.find(
                (w) =>
                  w.kind === 'circleWarn' &&
                  w.pos.x === e.pos.x &&
                  w.pos.y === e.pos.y &&
                  w.t < e.t,
              );
              expect(warn, `${b.id}/${a.id}`).toBeDefined();
              expect(e.t - warn!.t).toBeGreaterThanOrEqual(0.5);
            }
            if (e.kind === 'trackStrike')
              expect(
                events.some((w) => w.kind === 'trackWarn' && w.lock === e.lock && w.t <= e.t - 0.5),
              ).toBe(true);
            if (e.kind === 'zoneBlast')
              expect(events.some((w) => w.kind === 'zoneWarn' && w.t <= e.t - 1)).toBe(true);
            if (e.kind === 'breath')
              expect(events.some((w) => w.kind === 'breathWarn' && w.t <= e.t - 0.5)).toBe(true);
          }
        }
      }
    }
  });

  it('Mág: bezpečné kruhy jsou uvnitř místnosti a nepřekrývají se', () => {
    const { events } = planAttack(attack('archmage', 1, 'safe_zones'), ctx(7));
    const zones = events.filter((e) => e.kind === 'zoneWarn');
    expect(zones).toHaveLength(2);
    for (const z of zones) {
      if (z.kind !== 'zoneWarn') continue;
      expect(z.safe).toHaveLength(2);
      for (const p of z.safe) {
        expect(p.x - z.radius).toBeGreaterThanOrEqual(1);
        expect(p.x + z.radius).toBeLessThanOrEqual(20);
      }
      const [a, b] = z.safe;
      expect(Math.hypot(a!.x - b!.x, a!.y - b!.y)).toBeGreaterThan(z.radius * 2);
    }
  });

  it('Drak: kruh ohně má mezeru (žádná střela v ní)', () => {
    const { events } = planAttack(attack('ember_dragon', 0, 'fire_rings'), ctx(2));
    const rings = events.filter((e) => e.kind === 'gapRing');
    expect(rings).toHaveLength(3);
    for (const r of rings) {
      if (r.kind !== 'gapRing') continue;
      expect(r.gap).toBeGreaterThan(0.8); // ~55°, hráč se protáhne
    }
  });

  it('Rostlina: kořeny v řadě vedou od bosse přes hráče', () => {
    const { events } = planAttack(attack('thorn_mother', 0, 'root_line'), ctx());
    const hits = events.filter((e) => e.kind === 'explode');
    expect(hits).toHaveLength(8);
    const d = (e: BossEvent) => ('pos' in e ? Math.hypot(e.pos.x - 14, e.pos.y - 12) : 0);
    // Řada míří přes hráče: některý kořen vyrazí přímo pod ním.
    expect(Math.min(...hits.map(d))).toBeLessThan(1);
  });

  it('Rytíř: skok dopadne tam, kde hráč stál, a pošle kruh střel', () => {
    const { events } = planAttack(attack('dread_knight', 0, 'leap'), ctx());
    const leap = events.find((e) => e.kind === 'leap');
    expect(leap && 'pos' in leap ? leap.pos : null).toEqual({ x: 14, y: 12 });
    expect(events.some((e) => e.kind === 'volley' && e.pattern.pattern === 'ring')).toBe(true);
  });
});

describe('Výběr bosse', () => {
  const bosses = reg.allBosses();
  const pick = (seed: number, depth: number) => pickBossId(bosses, seed, depth, 5, 3);

  it('v prvním kole jen bossové daného světa', () => {
    for (let seed = 0; seed < 30; seed++) {
      expect(reg.boss(pick(seed, 5)).world).toBe(1);
      expect(reg.boss(pick(seed, 10)).world).toBe(2);
      expect(reg.boss(pick(seed, 15)).world).toBe(3);
    }
  });

  it('nikdy stejný boss dvakrát po sobě a výběr je ze seedu stejný', () => {
    for (let seed = 0; seed < 30; seed++) {
      for (let depth = 10; depth <= 60; depth += 5)
        expect(pick(seed, depth)).not.toBe(pick(seed, depth - 5));
      expect(pick(seed, 25)).toBe(pick(seed, 25));
    }
  });

  it('různé běhy potkají různé bosse', () => {
    const first = new Set(Array.from({ length: 40 }, (_, s) => pick(s, 5)));
    expect(first.size).toBe(2);
    const all = new Set(
      Array.from({ length: 40 }, (_, s) => [20, 25, 30].map((d) => pick(s, d))).flat(),
    );
    expect(all.size).toBeGreaterThanOrEqual(6);
  });
});
