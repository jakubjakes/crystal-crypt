import { degToRad, type Vec2 } from '../core/math';

/**
 * Knihovna vzorů střel (sekce 7). Čisté funkce: vrací jen popis střel
 * (úhel, rychlost, zpoždění), samotné střely vytvoří scéna z poolu.
 */
export interface BulletSpec {
  /** Směr v radiánech. */
  angle: number;
  /** Rychlost v tilech za sekundu. */
  speed: number;
  /** Za kolik sekund od začátku útoku střela vyletí (dávky, spirály). */
  delay: number;
  /** Velká střela, která se po `after` s rozpadne na kruh `count` menších. */
  split?: { after: number; count: number; speed: number };
}

const TAU = Math.PI * 2;

/** Jedna střela přímo daným směrem. */
export function single(angle: number, speed: number): BulletSpec[] {
  return [{ angle, speed, delay: 0 }];
}

/** n střel rovnoměrně do 360°, první ve směru `offset`. */
export function ring(n: number, speed: number, offset = 0): BulletSpec[] {
  return Array.from({ length: n }, (_, i) => ({ angle: offset + (i * TAU) / n, speed, delay: 0 }));
}

/** Vějíř n střel o celkové šířce `spreadDeg`, souměrně kolem `aimAngle`. */
export function fan(n: number, spreadDeg: number, aimAngle: number, speed: number): BulletSpec[] {
  if (n === 1) return single(aimAngle, speed);
  const spread = degToRad(spreadDeg);
  const step = spread / (n - 1);
  return Array.from({ length: n }, (_, i) => ({
    angle: aimAngle - spread / 2 + i * step,
    speed,
    delay: 0,
  }));
}

/**
 * Spirála: `volleys` salv po `interval` s, každá má `arms` ramen (kruh)
 * a je pootočená o `rotationDeg` proti předchozí.
 */
export function spiral(
  arms: number,
  rotationDeg: number,
  volleys: number,
  interval: number,
  startAngle: number,
  speed: number,
): BulletSpec[] {
  const out: BulletSpec[] = [];
  for (let v = 0; v < volleys; v++) {
    for (const b of ring(arms, speed, startAngle + degToRad(rotationDeg) * v)) {
      out.push({ ...b, delay: v * interval });
    }
  }
  return out;
}

/** Dávka: n střel stejným směrem po `interval` sekundách. */
export function burst(n: number, interval: number, angle: number, speed: number): BulletSpec[] {
  return Array.from({ length: n }, (_, i) => ({ angle, speed, delay: i * interval }));
}

/** Velká střela, která se po čase rozpadne na kruh menších. */
export function delayedSplit(
  angle: number,
  speed: number,
  split: { after: number; count: number; speed: number },
): BulletSpec[] {
  return [{ angle, speed, delay: 0, split }];
}

/**
 * Úhel s předsazením: kam vystřelit, aby se střela potkala s cílem, který se
 * pohybuje rychlostí `targetVel`. Řeší |cíl + v·t − start| = rychlost·t (kvadratická rovnice).
 * Když řešení neexistuje (cíl je rychlejší než střela), míří přímo.
 */
export function aimedWithLead(from: Vec2, target: Vec2, targetVel: Vec2, speed: number): number {
  const dx = target.x - from.x;
  const dy = target.y - from.y;
  const a = targetVel.x ** 2 + targetVel.y ** 2 - speed ** 2;
  const b = 2 * (dx * targetVel.x + dy * targetVel.y);
  const c = dx * dx + dy * dy;
  let t = -1;
  if (Math.abs(a) < 1e-9) {
    if (Math.abs(b) > 1e-9) t = -c / b;
  } else {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const s = Math.sqrt(disc);
      const t1 = (-b - s) / (2 * a);
      const t2 = (-b + s) / (2 * a);
      t = Math.min(...[t1, t2].filter((x) => x > 0), Infinity);
      if (!Number.isFinite(t)) t = -1;
    }
  }
  if (t <= 0) return Math.atan2(dy, dx);
  return Math.atan2(dy + targetVel.y * t, dx + targetVel.x * t);
}

/** Popis útoku z JSON (podmnožina, kterou vzory potřebují). */
export interface AttackPattern {
  pattern: 'single' | 'fan' | 'ring' | 'spiral' | 'burst' | 'split';
  count: number;
  bulletSpeed: number;
  spreadDeg?: number | undefined;
  interval?: number | undefined;
  volleys?: number | undefined;
  rotationDeg?: number | undefined;
  split?: { after: number; count: number; speed: number } | undefined;
}

/** Postaví salvu podle dat útoku. `aimAngle` už má případné předsazení. */
export function buildVolley(attack: AttackPattern, aimAngle: number): BulletSpec[] {
  const s = attack.bulletSpeed;
  switch (attack.pattern) {
    case 'single':
      return single(aimAngle, s);
    case 'fan':
      return fan(attack.count, attack.spreadDeg ?? 30, aimAngle, s);
    case 'ring':
      return ring(attack.count, s, aimAngle);
    case 'spiral':
      return spiral(
        attack.count,
        attack.rotationDeg ?? 15,
        attack.volleys ?? 6,
        attack.interval ?? 0.15,
        aimAngle,
        s,
      );
    case 'burst':
      return burst(attack.count, attack.interval ?? 0.12, aimAngle, s);
    case 'split':
      return delayedSplit(aimAngle, s, attack.split ?? { after: 0.8, count: 8, speed: s });
  }
}
