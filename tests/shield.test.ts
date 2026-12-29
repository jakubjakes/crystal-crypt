import { describe, expect, it } from 'vitest';
import { Shield } from '../src/components/Shield';

/** Simuluje `seconds` sekund po krocích 1/60 s (jako fixní krok hry). */
function run(shield: Shield, seconds: number): void {
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps; i++) shield.update(1 / 60);
}

describe('Shield – regenerace', () => {
  it('neobnovuje se dřív než po 4 s bez zásahu', () => {
    const s = new Shield(5, 4, 1);
    s.absorb(3);
    s.resetRegenTimer();
    run(s, 3.9);
    expect(s.current).toBe(2);
  });

  it('po 4 s se obnovuje 1 bod za sekundu', () => {
    const s = new Shield(5, 4, 1);
    s.absorb(3);
    s.resetRegenTimer();
    run(s, 4 + 1.01);
    expect(s.current).toBe(3);
    run(s, 1);
    expect(s.current).toBe(4);
  });

  it('nepřeteče přes maximum', () => {
    const s = new Shield(5, 4, 1);
    s.absorb(1);
    s.resetRegenTimer();
    run(s, 20);
    expect(s.current).toBe(5);
  });

  it('zásah během regenerace vynuluje časovač', () => {
    const s = new Shield(5, 4, 1);
    s.absorb(5);
    s.resetRegenTimer();
    run(s, 3.5);
    s.resetRegenTimer(); // nový zásah (štít je už prázdný)
    run(s, 3.5);
    expect(s.current).toBe(0);
  });
});
