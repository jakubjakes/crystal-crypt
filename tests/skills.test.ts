import { describe, expect, it } from 'vitest';
import { DataRegistry } from '../src/data/DataRegistry';
import type { SkillDef } from '../src/data/schemas';
import { createSkillFromDef, createSkills } from '../src/skills/createSkill';
import type { Skill, SkillContext } from '../src/skills/Skill';
import { StatueBlessing, statuePrice } from '../src/systems/StatueBlessing';
import { applyHitToPlayer } from '../src/systems/Damage';
import { Health } from '../src/components/Health';
import { Shield } from '../src/components/Shield';

const reg = DataRegistry.load();
const DT = 1 / 60;

/** Falešný kontext, který si zapisuje, co skill udělal. */
function fakeCtx(move = { x: 0, y: 0 }) {
  const log: string[] = [];
  const ctx: SkillContext = {
    moveDir: () => move,
    aimDir: () => ({ x: 1, y: 0 }),
    setInvulnerable: (on) => log.push(`invuln:${on}`),
    dash: (dir, dist) => log.push(`dash:${dir.x.toFixed(2)},${dir.y.toFixed(2)}:${dist}`),
    setWhirlwind: (o) => log.push(o ? `whirl:${o.damage}` : 'whirl:off'),
    chainLightning: (o) => log.push(`chain:${o.targets}x${o.damage}`),
    setHolyShield: (on) => log.push(`holy:${on}`),
    groundSlam: (o) => log.push(`smite:${o.damage}/${o.radiusTiles}`),
    strikeAround: (o) => log.push(`around:${o.damage}`),
    raiseDead: (n) => log.push(`raise:${n}`),
    releaseSouls: (o) => log.push(`release:${o.damage}`),
    setCultivating: (m) => log.push(m === null ? 'cultivate:off' : `cultivate:${m}`),
    warCry: (o) => log.push(`warcry:${o.radiusTiles}`),
    throwAxe: (o) => log.push(`axe:${o.damage}`),
    emitUsed: (id) => log.push(`used:${id}`),
  };
  return { ctx, log };
}

function run(skill: Skill, ctx: SkillContext, seconds: number): void {
  for (let i = 0; i < Math.round(seconds * 60); i++) skill.update(DT, ctx);
}

describe('Skilly postav', () => {
  it('každá postava má 2 skilly a startovní zbraň zdarma', () => {
    const chars = reg.allCharacters();
    expect(chars.map((c) => c.id)).toEqual([
      'paladin',
      'necromancer',
      'mage',
      'viking',
      'swordsman',
    ]);
    for (const c of chars) {
      expect(c.skill.id).not.toBe(c.skill2.id);
      expect(reg.weapon(c.startWeapon).energyCost).toBe(0);
    }
  });

  it('Paladin: Svatý štít trvá 2,5 s, cooldown 9 s běží až po skončení', () => {
    const [shield] = createSkills(reg.character('paladin'), (b) => b);
    const { ctx, log } = fakeCtx();
    shield.tryActivate(ctx);
    expect(log).toEqual(['holy:true', 'used:holy_shield']);
    run(shield, ctx, 2.45);
    expect(shield.active).toBe(true);
    run(shield, ctx, 0.1);
    expect(log.at(-1)).toBe('holy:false');
    run(shield, ctx, 8.9);
    expect(shield.canActivate()).toBe(false);
    run(shield, ctx, 0.2);
    expect(shield.canActivate()).toBe(true);
  });

  it('Paladin: Boží trest je úder do země kolem sebe', () => {
    const [, smite] = createSkills(reg.character('paladin'), (b) => b);
    const { ctx, log } = fakeCtx();
    smite.tryActivate(ctx);
    expect(log[0]).toBe('smite:10/3.5');
  });

  it('Nekromant: Povstaňte a Propuštění duší', () => {
    const [raise, release] = createSkills(reg.character('necromancer'), (b) => b);
    const { ctx, log } = fakeCtx();
    raise.tryActivate(ctx);
    release.tryActivate(ctx);
    expect(log).toEqual(['raise:3', 'used:raise_dead', 'release:8', 'used:release_souls']);
  });

  it('Mág: Kultivace drží 2,5 s a pak skončí; buff na trvání ji prodlouží', () => {
    const [, cult] = createSkills(reg.character('mage'), (b) => b);
    const { ctx, log } = fakeCtx();
    cult.tryActivate(ctx);
    expect(log[0]).toBe('cultivate:45');
    run(cult, ctx, 2.55);
    expect(log.at(-1)).toBe('cultivate:off');
    const [, longer] = createSkills(
      reg.character('mage'),
      (b) => b,
      () => 1.4,
    );
    const b = fakeCtx();
    longer.tryActivate(b.ctx);
    run(longer, b.ctx, 3.3);
    expect(longer.active).toBe(true); // 2,5 × 1,4 = 3,5 s
  });

  it('Viking: pokřik a vrhací sekera', () => {
    const [cry, axe] = createSkills(reg.character('viking'), (b) => b);
    const { ctx, log } = fakeCtx();
    cry.tryActivate(ctx);
    axe.tryActivate(ctx);
    expect(log).toEqual(['warcry:3', 'used:war_cry', 'axe:7', 'used:axe_throw']);
  });

  it('Šermíř: Výpad ve směru pohybu, nezranitelný, pak sek kolem sebe', () => {
    const [, lunge] = createSkills(reg.character('swordsman'), (b) => b);
    const { ctx, log } = fakeCtx({ x: 0, y: 1 });
    lunge.tryActivate(ctx);
    expect(log.slice(0, 2)).toEqual(['invuln:true', 'dash:0.00,1.00:4']);
    run(lunge, ctx, 0.3);
    expect(log.slice(-2)).toEqual(['invuln:false', 'around:5']);
  });

  it('cooldown je násobek (vylepšení −15 %)', () => {
    let mul = 1;
    const [smite] = [createSkillFromDef(reg.character('paladin').skill2, () => 6 * mul)];
    const { ctx } = fakeCtx();
    smite.tryActivate(ctx);
    mul = 0.85;
    run(smite, ctx, 5.2);
    expect(smite.canActivate()).toBe(true);
  });

  it('náboje: každý se dobíjí zvlášť', () => {
    const def: SkillDef = { ...reg.character('viking').skill2, kind: 'charges', charges: 2 };
    const s = createSkillFromDef(def, () => 2);
    const { ctx } = fakeCtx();
    expect(s.tryActivate(ctx)).toBe(true);
    expect(s.tryActivate(ctx)).toBe(true);
    expect(s.tryActivate(ctx)).toBe(false);
    run(s, ctx, 2.05);
    expect(s.charges).toBe(1);
  });
});

describe('Sochy', () => {
  const flame = reg.statues.statues.find((x) => x.effect === 'homing_volley')!;

  it('spustí se při skillu, ale má vlastní cooldown', () => {
    const b = new StatueBlessing(flame);
    expect(b.onSkillUsed()).toBe(true);
    expect(b.onSkillUsed()).toBe(false);
    for (let i = 0; i < flame.cooldown * 60 + 2; i++) b.update(DT);
    expect(b.onSkillUsed()).toBe(true);
  });

  it('cena roste s hloubkou (15 zl. na začátku)', () => {
    expect(statuePrice(15, 5, 1, 1, 5)).toBe(15);
  });

  it('bublina ze sochy pohltí jeden zásah', () => {
    const p = {
      health: new Health(6),
      shield: new Shield(5, 4, 1),
      iFrames: 0,
      invulnerable: false,
      steadyShield: false,
      blockNextHit: true,
    };
    const r = applyHitToPlayer(p, 3, 0.6);
    expect(r.blocked).toBe(true);
    expect(p.shield.current).toBe(5);
  });
});
