import { describe, expect, it } from 'vitest';
import { createBrain } from '../src/ai/createBrain';
import type { BrainInput, BrainOutput, EnemyBrain } from '../src/ai/EnemyBrain';
import { Rng } from '../src/core/rng';
import { DataRegistry } from '../src/data/DataRegistry';

const reg = DataRegistry.load();
const DT = 1 / 60;

function make(id: string): EnemyBrain {
  const b = createBrain(reg.enemy(id), new Rng(1));
  b.activate([0.4, 0.8]);
  return b;
}

/** Pustí mozek `seconds` sekund a vrátí všechny výstupy. */
function run(b: EnemyBrain, seconds: number, input: Partial<BrainInput> = {}): BrainOutput[] {
  const outs: BrainOutput[] = [];
  const full: BrainInput = {
    dt: DT,
    self: { x: 0, y: 0 },
    target: { x: 5, y: 0 },
    targetVel: { x: 0, y: 0 },
    los: true,
    pathDir: null,
    ...input,
  };
  for (let i = 0; i < Math.round(seconds * 60); i++) outs.push(b.update(full));
  return outs;
}

describe('Mozky nepřátel', () => {
  it('Alert trvá 0,4–0,8 s, pak honí', () => {
    const b = make('dust_crawler');
    expect(b.state).toBe('alert');
    run(b, 0.35);
    expect(b.state).toBe('alert');
    run(b, 0.5);
    expect(b.state).toBe('chase');
  });

  it('honič jde k hráči', () => {
    const b = make('dust_crawler');
    const outs = run(b, 1);
    expect(outs.at(-1)!.move.x).toBeCloseTo(1);
  });

  it('střelec: telegraf 0,4 s, pak vějíř 3 střel, pak cooldown', () => {
    const b = make('bog_archer');
    const outs = run(b, 3, { target: { x: 5, y: 0 } });
    const firstTele = outs.findIndex((o) => o.telegraph);
    const firstShot = outs.findIndex((o) => o.volley);
    expect(firstTele).toBeGreaterThan(0);
    expect((firstShot - firstTele) * DT).toBeCloseTo(0.4, 1);
    expect(outs[firstShot]!.volley!.specs).toHaveLength(3);
    // za 3 s stihne max. 2 salvy (cooldown 1,8 s)
    expect(outs.filter((o) => o.volley).length).toBeLessThanOrEqual(2);
  });

  it('střelec bez výhledu nestřílí a jde blíž', () => {
    const b = make('bog_archer');
    const outs = run(b, 3, { los: false, pathDir: { x: 0, y: 1 } });
    expect(outs.some((o) => o.volley)).toBe(false);
    expect(outs.at(-1)!.move).toEqual({ x: 0, y: 1 });
  });

  it('střelec moc blízko couvá (mimo telegraf a útok)', () => {
    const b = make('bog_archer');
    const outs = run(b, 2, { target: { x: 2, y: 0 } });
    const shot = outs.findIndex((o) => o.volley);
    // pár ticků po výstřelu je v cooldownu a couvá od hráče
    expect(outs[shot + 10]!.move.x).toBeLessThan(0);
  });

  it('kamikadze: v dosahu zabliká a po pojistce vybuchne', () => {
    const b = make('ember_imp');
    const outs = run(b, 3, { target: { x: 1, y: 0 } });
    const tele = outs.findIndex((o) => o.telegraph);
    const boom = outs.findIndex((o) => o.explode);
    expect(tele).toBeGreaterThan(0);
    expect((boom - tele) * DT).toBeCloseTo(0.6, 1);
    expect(b.state).toBe('dead');
    expect(outs.filter((o) => o.explode)).toHaveLength(1);
  });

  it('totem vyvolává každých 5 s', () => {
    const b = make('bone_totem');
    const outs = run(b, 13);
    expect(outs.filter((o) => o.summon).length).toBe(2); // 0,6 + 2,5 + 0,5, pak +5,5
    expect(outs.every((o) => o.move.x === 0 && o.move.y === 0)).toBe(true);
  });

  it('věž střídá kruh, spirálu a rozpad', () => {
    const b = make('crystal_turret');
    const volleys = run(b, 12).flatMap((o) => (o.volley ? [o.volley.attack.pattern] : []));
    expect(volleys.slice(0, 4)).toEqual(['ring', 'spiral', 'split', 'ring']);
  });

  it('omráčení přeruší telegraf a útok se nekoná', () => {
    const b = make('bog_archer');
    const outs = run(b, 3);
    const tele = outs.findIndex((o) => o.telegraph);
    const b2 = make('bog_archer');
    run(b2, (tele + 5) * DT);
    expect(b2.state).toBe('telegraph');
    b2.stun(1);
    const during = run(b2, 0.9);
    expect(during.some((o) => o.volley || o.telegraph)).toBe(false);
    expect(b2.state).toBe('stunned');
    run(b2, 0.2);
    // po omráčení se vrátí do boje (a s výhledem rovnou chystá další útok)
    expect(['chase', 'telegraph']).toContain(b2.state);
  });
});
