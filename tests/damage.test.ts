import { describe, expect, it } from 'vitest';
import { Health } from '../src/components/Health';
import { Shield } from '../src/components/Shield';
import { Energy } from '../src/components/Energy';
import { Rng } from '../src/core/rng';
import { applyHitToPlayer, rollDamage, type PlayerDefense } from '../src/systems/Damage';

function makePlayer(hp = 6, shield = 5, steadyShield = false): PlayerDefense {
  return {
    health: new Health(hp),
    shield: new Shield(shield, 4, 1),
    iFrames: 0,
    invulnerable: false,
    steadyShield,
    blockNextHit: false,
  };
}

describe('applyHitToPlayer – pořadí zpracování zásahu', () => {
  it('štít pohltí zásah jako první', () => {
    const p = makePlayer();
    const r = applyHitToPlayer(p, 2, 0.6);
    expect(r).toMatchObject({ ignored: false, shieldAbsorbed: 2, hpLost: 0 });
    expect(p.shield.current).toBe(3);
    expect(p.health.current).toBe(6);
  });

  it('přebytek po rozbití štítu jde do HP', () => {
    const p = makePlayer(6, 1);
    const r = applyHitToPlayer(p, 3, 0.6);
    expect(r.shieldAbsorbed).toBe(1);
    expect(r.hpLost).toBe(2);
    expect(p.health.current).toBe(4);
  });

  it('Pevný štít zahodí přebytek po rozbití štítu', () => {
    const p = makePlayer(6, 1, true);
    applyHitToPlayer(p, 3, 0.6);
    expect(p.shield.current).toBe(0);
    expect(p.health.current).toBe(6);
  });

  it('Pevný štít nechrání, když už je štít prázdný', () => {
    const p = makePlayer(6, 0, true);
    applyHitToPlayer(p, 2, 0.6);
    expect(p.health.current).toBe(4);
  });

  it('během i-frames se zásah ignoruje', () => {
    const p = makePlayer();
    applyHitToPlayer(p, 2, 0.6);
    expect(p.iFrames).toBeCloseTo(0.6);
    const r = applyHitToPlayer(p, 2, 0.6);
    expect(r.ignored).toBe(true);
    expect(p.shield.current).toBe(3);
  });

  it('nezranitelnost (kotoul/skill) zásah ignoruje', () => {
    const p = makePlayer();
    p.invulnerable = true;
    expect(applyHitToPlayer(p, 5, 0.6).ignored).toBe(true);
  });

  it('hlásí smrt, když HP klesne na 0', () => {
    const p = makePlayer(2, 0);
    expect(applyHitToPlayer(p, 3, 0.6).died).toBe(true);
    expect(p.health.current).toBe(0);
  });
});

describe('rollDamage', () => {
  it('0 % kritu nikdy nekrituje, 100 % vždy (2× poškození)', () => {
    const rng = new Rng(1);
    for (let i = 0; i < 50; i++) {
      expect(rollDamage(3, 0, rng)).toEqual({ damage: 3, crit: false });
      expect(rollDamage(3, 100, rng)).toEqual({ damage: 6, crit: true });
    }
  });
});

describe('Energy', () => {
  it('výstřel ubere energii, bez energie dražší zbraň nevystřelí', () => {
    const e = new Energy(2);
    expect(e.tryConsume(1)).toBe(true);
    expect(e.tryConsume(1)).toBe(true);
    expect(e.current).toBe(0);
    expect(e.tryConsume(1)).toBe(false);
  });

  it('zbraň s cenou 0 střílí vždy', () => {
    const e = new Energy(0);
    expect(e.tryConsume(0)).toBe(true);
  });
});

describe('Health', () => {
  it('nejde pod nulu', () => {
    const h = new Health(3);
    expect(h.damage(10)).toBe(3);
    expect(h.current).toBe(0);
    expect(h.isDead).toBe(true);
  });
});
