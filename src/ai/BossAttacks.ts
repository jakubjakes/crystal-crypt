import type { Vec2 } from '../core/math';
import type { Rng } from '../core/rng';
import type { BossAttackDef } from '../data/schemas';
import type { AttackPattern } from './BulletPatterns';

/**
 * Útok bosse jako ČASOVÁ OSA událostí (čistá data). Scéna události jen přehrává
 * v pořadí podle času `t`. Díky tomu jde testovat, že telegraf vždy předchází
 * zásahu (např. stín meteoru 1,0 s před dopadem).
 * Pozice jsou v tilech.
 */
/** Vzhled výbuchu/telegrafu: oheň (výchozí), kořeny ze země, magie. */
export type HazardStyle = 'fire' | 'root' | 'arcane';

export type BossEvent =
  | {
      t: number;
      kind: 'circleWarn';
      pos: Vec2;
      radius: number;
      duration: number;
      style?: HazardStyle;
    }
  | {
      t: number;
      kind: 'explode';
      pos: Vec2;
      radius: number;
      damage: number;
      style?: HazardStyle;
    }
  /** Telegraf/zásah na pozici hráče zjištěné až při spuštění (honička kořenů). */
  | { t: number; kind: 'trackWarn'; lock: number; radius: number; duration: number }
  | { t: number; kind: 'trackStrike'; lock: number; radius: number; damage: number }
  | { t: number; kind: 'zoneWarn'; safe: Vec2[]; radius: number; duration: number }
  | { t: number; kind: 'zoneBlast'; safe: Vec2[]; radius: number; damage: number }
  | { t: number; kind: 'leap'; pos: Vec2; duration: number }
  | {
      t: number;
      kind: 'breathWarn';
      lock: number;
      range: number;
      arc: number;
      duration: number;
    }
  | {
      t: number;
      kind: 'breath';
      lock: number;
      range: number;
      arc: number;
      sweep: number;
      duration: number;
      damage: number;
    }
  | {
      t: number;
      kind: 'gapRing';
      count: number;
      gapAngle: number;
      gap: number;
      speed: number;
      damage: number;
      sprite: string;
    }
  | { t: number; kind: 'chargeFlash'; duration: number }
  | {
      t: number;
      kind: 'volley';
      pattern: AttackPattern;
      damage: number;
      sprite: string;
      /** 'player' = zamíří na hráče až v okamžiku výstřelu. */
      aim: 'player';
    }
  | {
      t: number;
      kind: 'orbit';
      count: number;
      radius: number;
      angularSpeed: number;
      duration: number;
      releaseSpeed: number;
      damage: number;
    }
  | { t: number; kind: 'arrowWarn'; lock: number; length: number; duration: number }
  | { t: number; kind: 'dash'; lock: number; speed: number; distance: number; damage: number }
  | { t: number; kind: 'laserWarn'; lock: number; beams: number; length: number; duration: number }
  | {
      t: number;
      kind: 'laser';
      lock: number;
      beams: number;
      length: number;
      width: number;
      angularSpeed: number;
      duration: number;
      damage: number;
    }
  | { t: number; kind: 'summon'; enemyIds: string[] };

export interface PlanContext {
  boss: Vec2;
  player: Vec2;
  /** Vnitřek místnosti v tilech (bez zdí). */
  room: { x0: number; y0: number; x1: number; y1: number };
  rng: Rng;
}

export interface AttackPlan {
  events: BossEvent[];
  /** Jak dlouho útok trvá (pak přijde pauza). */
  duration: number;
}

/** Délka „dohry“ události (např. laser trvá, dash nějakou dobu letí). */
function tail(e: BossEvent): number {
  switch (e.kind) {
    case 'circleWarn':
    case 'arrowWarn':
    case 'laserWarn':
    case 'chargeFlash':
    case 'orbit':
    case 'laser':
    case 'trackWarn':
    case 'zoneWarn':
    case 'leap':
    case 'breathWarn':
    case 'breath':
      return e.duration;
    case 'dash':
      return e.distance / e.speed;
    case 'volley': {
      const p = e.pattern;
      return p.pattern === 'spiral' ? (p.volleys ?? 1) * (p.interval ?? 0) : 0;
    }
    default:
      return 0;
  }
}

export function planAttack(a: BossAttackDef, ctx: PlanContext): AttackPlan {
  const events: BossEvent[] = [];
  switch (a.type) {
    case 'meteors': {
      // První meteor míří přesně na hráče, další kolem něj.
      for (let i = 0; i < a.count; i++) {
        const t = i * a.stagger;
        const off =
          i === 0
            ? { x: 0, y: 0 }
            : { x: ctx.rng.range(-1, 1) * a.spreadTiles, y: ctx.rng.range(-1, 1) * a.spreadTiles };
        const pos = clampToRoom({ x: ctx.player.x + off.x, y: ctx.player.y + off.y }, ctx.room);
        events.push({ t, kind: 'circleWarn', pos, radius: a.radiusTiles, duration: a.telegraph });
        events.push({
          t: t + a.telegraph,
          kind: 'explode',
          pos,
          radius: a.radiusTiles,
          damage: a.damage,
        });
      }
      break;
    }
    case 'orbit':
      events.push({ t: 0, kind: 'chargeFlash', duration: 0.3 });
      events.push({
        t: 0.3,
        kind: 'orbit',
        count: a.count,
        radius: a.radiusTiles,
        angularSpeed: a.angularSpeed,
        duration: a.duration,
        releaseSpeed: a.releaseSpeed,
        damage: a.damage,
      });
      break;
    case 'volley':
      events.push({ t: 0, kind: 'chargeFlash', duration: a.telegraph });
      for (let i = 0; i < a.repeats; i++) {
        events.push({
          t: a.telegraph + i * a.repeatInterval,
          kind: 'volley',
          pattern: a.pattern,
          damage: a.damage,
          sprite: a.sprite,
          aim: 'player',
        });
      }
      break;
    case 'dash': {
      // Každý výpad: šipka na zemi (směr se zamkne na hráče), pak nájezd.
      let t = 0;
      for (let i = 0; i < a.chain; i++) {
        events.push({
          t,
          kind: 'arrowWarn',
          lock: i,
          length: a.distanceTiles,
          duration: a.telegraph,
        });
        events.push({
          t: t + a.telegraph,
          kind: 'dash',
          lock: i,
          speed: a.speed,
          distance: a.distanceTiles,
          damage: a.damage,
        });
        t += a.telegraph + a.distanceTiles / a.speed + 0.25;
      }
      break;
    }
    case 'laser':
      events.push({
        t: 0,
        kind: 'laserWarn',
        lock: 0,
        beams: a.beams,
        length: a.lengthTiles,
        duration: a.telegraph,
      });
      events.push({
        t: a.telegraph,
        kind: 'laser',
        lock: 0,
        beams: a.beams,
        length: a.lengthTiles,
        width: a.widthTiles,
        angularSpeed: a.angularSpeed,
        duration: a.duration,
        damage: a.damage,
      });
      break;
    case 'explosionGrid': {
      // Šachovnice výbuchů přes celou místnost; ve fázi 2 se střídají dvě vlny (sudá/lichá pole).
      for (let w = 0; w < a.waves; w++) {
        const t = w * a.waveInterval;
        let iy = 0;
        for (let y = ctx.room.y0 + 1; y <= ctx.room.y1 - 1; y += a.spacingTiles, iy++) {
          let ix = 0;
          for (let x = ctx.room.x0 + 1; x <= ctx.room.x1 - 1; x += a.spacingTiles, ix++) {
            if ((ix + iy) % 2 !== w % 2) continue;
            const pos = { x: x + 0.5, y: y + 0.5 };
            events.push({
              t,
              kind: 'circleWarn',
              pos,
              radius: a.radiusTiles,
              duration: a.telegraph,
            });
            events.push({
              t: t + a.telegraph,
              kind: 'explode',
              pos,
              radius: a.radiusTiles,
              damage: a.damage,
            });
          }
        }
      }
      break;
    }
    case 'summon':
      events.push({ t: 0, kind: 'chargeFlash', duration: a.telegraph });
      events.push({ t: a.telegraph, kind: 'summon', enemyIds: [...a.enemyIds] });
      break;
    case 'safeZones': {
      // Bezpečné kruhy náhodně v místnosti (ne moc u zdí, ne přes sebe).
      const r = ctx.room;
      for (let w = 0; w < a.waves; w++) {
        const t = w * (a.telegraph + 0.4);
        const safe: Vec2[] = [];
        for (let i = 0; i < a.safeCount; i++) {
          let p: Vec2 = { x: 0, y: 0 };
          for (let tries = 0; tries < 20; tries++) {
            p = {
              x: ctx.rng.range(r.x0 + a.safeRadiusTiles, r.x1 + 1 - a.safeRadiusTiles),
              y: ctx.rng.range(r.y0 + a.safeRadiusTiles, r.y1 + 1 - a.safeRadiusTiles),
            };
            if (safe.every((q) => Math.hypot(q.x - p.x, q.y - p.y) > a.safeRadiusTiles * 2.5))
              break;
          }
          safe.push(p);
        }
        events.push({ t, kind: 'chargeFlash', duration: a.telegraph });
        events.push({
          t,
          kind: 'zoneWarn',
          safe,
          radius: a.safeRadiusTiles,
          duration: a.telegraph,
        });
        events.push({
          t: t + a.telegraph,
          kind: 'zoneBlast',
          safe,
          radius: a.safeRadiusTiles,
          damage: a.damage,
        });
      }
      break;
    }
    case 'leap': {
      // Skok míří na místo, kde hráč stál při zahájení – stačí včas uhnout.
      let t = 0;
      for (let i = 0; i < a.chain; i++) {
        const target =
          i === 0
            ? clampToRoom(ctx.player, ctx.room)
            : clampToRoom(
                {
                  x: ctx.player.x + ctx.rng.range(-2, 2),
                  y: ctx.player.y + ctx.rng.range(-2, 2),
                },
                ctx.room,
              );
        events.push({
          t,
          kind: 'circleWarn',
          pos: target,
          radius: a.radiusTiles,
          duration: a.telegraph,
        });
        events.push({ t, kind: 'leap', pos: target, duration: a.telegraph });
        events.push({
          t: t + a.telegraph,
          kind: 'explode',
          pos: target,
          radius: a.radiusTiles,
          damage: a.damage,
        });
        if (a.ringCount > 0) {
          events.push({
            t: t + a.telegraph + 0.01,
            kind: 'volley',
            pattern: { pattern: 'ring', count: a.ringCount, bulletSpeed: a.ringSpeed },
            damage: Math.max(1, Math.round(a.damage / 2)),
            sprite: 'bullet_enemy',
            aim: 'player',
          });
        }
        t += a.telegraph + 0.45;
      }
      break;
    }
    case 'roots': {
      if (a.mode === 'line') {
        // Řady kořenů vyráží od bosse směrem k hráči (u více řad do vějíře).
        const base = Math.atan2(ctx.player.y - ctx.boss.y, ctx.player.x - ctx.boss.x);
        for (let l = 0; l < a.lines; l++) {
          const ang = base + (l - (a.lines - 1) / 2) * 0.45;
          for (let i = 0; i < a.count; i++) {
            const d = (i + 1) * a.spacingTiles;
            const pos = clampToRoom(
              { x: ctx.boss.x + Math.cos(ang) * d, y: ctx.boss.y + Math.sin(ang) * d },
              ctx.room,
            );
            const t = i * a.interval;
            events.push({
              t,
              kind: 'circleWarn',
              pos,
              radius: a.radiusTiles,
              duration: a.telegraph,
              style: 'root',
            });
            events.push({
              t: t + a.telegraph,
              kind: 'explode',
              pos,
              radius: a.radiusTiles,
              damage: a.damage,
              style: 'root',
            });
          }
        }
      } else {
        // Honička: každý kořen míří tam, kde hráč je v okamžiku telegrafu.
        for (let i = 0; i < a.count; i++) {
          const t = i * a.interval;
          events.push({
            t,
            kind: 'trackWarn',
            lock: i,
            radius: a.radiusTiles,
            duration: a.telegraph,
          });
          events.push({
            t: t + a.telegraph,
            kind: 'trackStrike',
            lock: i,
            radius: a.radiusTiles,
            damage: a.damage,
          });
        }
      }
      break;
    }
    case 'breath': {
      const arc = (a.arcDeg * Math.PI) / 180;
      events.push({
        t: 0,
        kind: 'breathWarn',
        lock: 0,
        range: a.rangeTiles,
        arc,
        duration: a.telegraph,
      });
      events.push({
        t: a.telegraph,
        kind: 'breath',
        lock: 0,
        range: a.rangeTiles,
        arc,
        sweep: (a.sweepDeg * Math.PI) / 180,
        duration: a.duration,
        damage: a.damage,
      });
      break;
    }
    case 'gapRing': {
      if (a.telegraph > 0) events.push({ t: 0, kind: 'chargeFlash', duration: a.telegraph });
      // Mezera se s každým kruhem posune – hráč musí běhat dokola.
      let gapAngle = ctx.rng.range(0, Math.PI * 2);
      for (let i = 0; i < a.rings; i++) {
        events.push({
          t: a.telegraph + i * a.interval,
          kind: 'gapRing',
          count: a.bulletCount,
          gapAngle,
          gap: (a.gapDeg * Math.PI) / 180,
          speed: a.bulletSpeed,
          damage: a.damage,
          sprite: a.sprite,
        });
        gapAngle += ctx.rng.range(0.6, 1.4) * (ctx.rng.chance(0.5) ? 1 : -1);
      }
      break;
    }
  }
  events.sort((x, y) => x.t - y.t);
  const duration = Math.max(0, ...events.map((e) => e.t + tail(e))) + 0.2;
  return { events, duration };
}

function clampToRoom(p: Vec2, r: PlanContext['room']): Vec2 {
  return {
    x: Math.min(r.x1 + 0.5, Math.max(r.x0 + 0.5, p.x)),
    y: Math.min(r.y1 + 0.5, Math.max(r.y0 + 0.5, p.y)),
  };
}

/** Kolik střel/zásahových míst útok vytvoří (pro porovnání fází v testech a ladění). */
export function attackIntensity(a: BossAttackDef): number {
  switch (a.type) {
    case 'meteors':
      return a.count;
    case 'orbit':
      return a.count;
    case 'volley': {
      const p = a.pattern;
      const perVolley =
        p.pattern === 'spiral'
          ? p.count * (p.volleys ?? 1)
          : p.pattern === 'split'
            ? (p.split?.count ?? 1)
            : p.count;
      return perVolley * a.repeats;
    }
    case 'dash':
      return a.chain;
    case 'laser':
      return a.beams;
    case 'explosionGrid':
      return a.waves;
    case 'summon':
      return a.enemyIds.length;
    case 'safeZones':
      return a.waves * 3 - a.safeCount * 0.5;
    case 'leap':
      return a.chain * (1 + a.ringCount / 8);
    case 'roots':
      return a.count * a.lines;
    case 'breath':
      return a.duration * 2 + a.sweepDeg / 45;
    case 'gapRing':
      return a.rings * (a.bulletCount / 10) * (90 / a.gapDeg);
  }
}
