import Phaser from 'phaser';
import { planAttack, type BossEvent, type HazardStyle } from '../ai/BossAttacks';
import { BossBrain } from '../ai/BossBrain';
import { buildVolley, type BulletSpec } from '../ai/BulletPatterns';
import type { BrainOutput } from '../ai/EnemyBrain';
import { bus } from '../core/EventBus';
import { angleTo, distance, normalize, type Vec2 } from '../core/math';
import type { Rng } from '../core/rng';
import type { Balance, BossDef, EnemyDef } from '../data/schemas';
import { Enemy, type EnemyTickContext } from './Enemy';
import type { EnemyProjectile } from './EnemyProjectile';
import { t } from '../i18n/i18n';

/** Co boss potřebuje od scény běhu (v pixelech). */
export interface BossHost {
  playerCenter(): Vec2;
  /** Vnitřek místnosti v tilech. */
  room: { x0: number; y0: number; x1: number; y1: number };
  fireEnemyBullet(
    x: number,
    y: number,
    spec: BulletSpec,
    damage: number,
    texture: string,
  ): EnemyProjectile | null;
  hurtPlayer(damage: number): void;
  summon(enemyId: string, at: Vec2): void;
  shake(ms: number, intensity: number): void;
  toast(text: string): void;
}

/** Barvy podle stylu nebezpečí: oheň, kořeny, magie. */
const STYLE_COLOR: Record<HazardStyle, { warn: number; blast: number }> = {
  fire: { warn: 0xff2b2b, blast: 0xff7a2b },
  root: { warn: 0x9be05a, blast: 0x6b8f3a },
  arcane: { warn: 0xc07bff, blast: 0x9b5cff },
};

type Warning =
  | { kind: 'circle'; pos: Vec2; r: number; start: number; until: number; style: HazardStyle }
  | { kind: 'zone'; safe: Vec2[]; r: number; start: number; until: number }
  | { kind: 'cone'; angle: number; range: number; arc: number; start: number; until: number }
  | { kind: 'arrow'; angle: number; length: number; start: number; until: number }
  | {
      kind: 'laserWarn';
      angle: number;
      beams: number;
      length: number;
      start: number;
      until: number;
    }
  | { kind: 'charge'; start: number; until: number };

/** Z dat bosse udělá EnemyDef, aby boss mohl žít ve skupině nepřátel (střely, auto-aim, dotyk). */
function toEnemyDef(b: BossDef): EnemyDef {
  return {
    id: b.id,
    name: b.name,
    hp: b.hp,
    contactDamage: b.contactDamage,
    speed: b.speed,
    behavior: 'turret',
    attacks: [],
    elite: { hpMultiplier: 1, damageBonus: 0, extraDrops: 0 },
    points: 0,
    minWorld: b.world,
    summonOnly: true,
    drops: { coins: [0, 0], energyOrbChance: 0 },
    biomes: [],
    placeholderColor: b.placeholderColor,
  };
}

/**
 * Boss = nepřítel řízený BossBrainem. Útoky jsou časové osy událostí (BossAttacks),
 * které tady přehráváme: telegrafy kreslíme, zásahy vyhodnocujeme.
 */
export class Boss extends Enemy {
  readonly boss: BossBrain;
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly gTop: Phaser.GameObjects.Graphics;
  private clock = 0;
  private queue: BossEvent[] = [];
  private attackElapsed = 0;
  private locks = new Map<number, number>();
  private warnings: Warning[] = [];
  private orbit: {
    bullets: EnemyProjectile[];
    radius: number;
    angularSpeed: number;
    left: number;
    releaseSpeed: number;
    age: number;
  } | null = null;
  private laser: {
    base: number;
    beams: number;
    length: number;
    width: number;
    angularSpeed: number;
    left: number;
    age: number;
    damage: number;
  } | null = null;
  private dash: { dir: Vec2; speed: number; left: number; damage: number } | null = null;
  /** Skok: let z `from` do `to` (v pixelech). */
  private leap: { from: Vec2; to: Vec2; age: number; duration: number } | null = null;
  /** Ohnivý dech: kužel, který se otáčí od base−sweep/2 do base+sweep/2. */
  private breath: {
    base: number;
    arc: number;
    range: number;
    sweep: number;
    age: number;
    duration: number;
    damage: number;
  } | null = null;
  /** Pozice hráče zamčené při telegrafu (honička kořenů). */
  private posLocks = new Map<number, Vec2>();
  private immuneTextCooldown = 0;
  /** Omráčený boss: útoky a pohyb se na chvíli zastaví (trvání ×0,5). */
  private stunLeft = 0;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    readonly bossDef: BossDef,
    balance: Balance,
    private readonly rng: Rng,
    private readonly host: BossHost,
  ) {
    super(scene, x, y, toEnemyDef(bossDef), balance, rng, false);
    this.boss = new BossBrain(bossDef, rng);
    this.g = scene.add.graphics().setDepth(1); // telegrafy na zemi (pod postavami)
    this.gTop = scene.add.graphics().setDepth(50_000); // lasery nad vším
  }

  override initBody(): void {
    super.initBody();
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setImmovable(true);
    body.pushable = false;
  }

  override get isInvulnerable(): boolean {
    return this.boss.invulnerable;
  }

  /** Při výpadu bolí dotyk víc. */
  override get contactDamage(): number {
    return this.dash ? this.dash.damage : this.bossDef.contactDamage;
  }

  override get dealsContactDamage(): boolean {
    return this.alive && this.boss.state !== 'intro' && !this.leap; // ve vzduchu nezraní
  }

  get hpFraction(): number {
    return this.health.current / this.health.max;
  }

  override stun(seconds: number): void {
    if (this.boss.invulnerable) return;
    this.stunLeft = Math.max(this.stunLeft, this.boss.statusDuration(seconds));
  }

  override activate(): void {
    // Boss nepoužívá mozek běžných nepřátel – jen ho držíme „vzhůru“.
    this.brain.activate([0, 0]);
  }

  override tick(dt: number, _ctx: EnemyTickContext): BrainOutput | null {
    if (!this.alive) return null;
    this.clock += dt;
    this.immuneTextCooldown -= dt;
    this.flashTimer -= dt;
    this.setDepth(this.y);

    if (this.stunLeft > 0) {
      this.stunLeft -= dt;
      (this.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
      this.drawWarnings();
      return null;
    }
    const d = this.boss.update(dt, this.hpFraction);
    if (d.phaseTransition) this.startTransition();
    if (d.enraged) this.host.toast(t('boss.enraged', { name: this.bossDef.name }));
    if (d.phaseTransition) bus.emit('boss:phase', { bossId: this.bossDef.id, phase: 2 });
    if (d.startAttack) {
      const T = this.T;
      const p = this.host.playerCenter();
      const plan = planAttack(d.startAttack, {
        boss: { x: this.x / T, y: this.y / T },
        player: { x: p.x / T, y: p.y / T },
        room: this.host.room,
        rng: this.rng,
      });
      this.queue = plan.events;
      this.attackElapsed = 0;
      this.locks.clear();
      this.posLocks.clear();
      this.boss.beginAttack(plan.duration);
    }

    // Přehraj události, jejichž čas nastal.
    this.attackElapsed += dt;
    while (this.queue.length > 0 && this.queue[0]!.t <= this.attackElapsed)
      this.exec(this.queue.shift()!);

    this.updateOrbit(dt);
    this.updateLaser(dt);
    this.updateBreath(dt);
    this.updateMovement(dt);
    this.drawWarnings();
    this.updateTint();
    return null;
  }

  // ---------------------------------------------------------------- události útoků

  private exec(e: BossEvent): void {
    const T = this.T;
    const now = this.clock;
    const player = this.host.playerCenter();
    switch (e.kind) {
      case 'circleWarn':
        this.warnings.push({
          kind: 'circle',
          pos: { x: e.pos.x * T, y: e.pos.y * T },
          r: e.radius * T,
          start: now,
          until: now + e.duration,
          style: e.style ?? 'fire',
        });
        break;
      case 'explode':
        this.blast({ x: e.pos.x * T, y: e.pos.y * T }, e.radius * T, e.damage, e.style ?? 'fire');
        break;
      case 'trackWarn': {
        // Kořen míří přesně pod hráče – pozice se zamkne, pak stačí uhnout.
        const pos = { x: player.x, y: player.y + 4 };
        this.posLocks.set(e.lock, pos);
        this.warnings.push({
          kind: 'circle',
          pos,
          r: e.radius * T,
          start: now,
          until: now + e.duration,
          style: 'root',
        });
        break;
      }
      case 'trackStrike': {
        const pos = this.posLocks.get(e.lock);
        if (pos) this.blast(pos, e.radius * T, e.damage, 'root');
        break;
      }
      case 'zoneWarn':
        this.warnings.push({
          kind: 'zone',
          safe: e.safe.map((p) => ({ x: p.x * T, y: p.y * T })),
          r: e.radius * T,
          start: now,
          until: now + e.duration,
        });
        break;
      case 'zoneBlast': {
        const r = this.host.room;
        const rect = this.scene.add
          .rectangle(
            r.x0 * T,
            r.y0 * T,
            (r.x1 - r.x0 + 1) * T,
            (r.y1 - r.y0 + 1) * T,
            0x9b5cff,
            0.55,
          )
          .setOrigin(0)
          .setDepth(60_000);
        this.scene.tweens.add({
          targets: rect,
          alpha: 0,
          duration: 420,
          onComplete: () => rect.destroy(),
        });
        bus.emit('explosion', { x: this.x, y: this.y });
        this.host.shake(220, 0.01);
        const safe = e.safe.some(
          (p) => distance(player, { x: p.x * T, y: p.y * T }) <= e.radius * T,
        );
        if (!safe) this.host.hurtPlayer(e.damage);
        break;
      }
      case 'leap':
        this.dash = null;
        this.leap = {
          from: { x: this.x, y: this.y },
          to: { x: e.pos.x * T, y: e.pos.y * T },
          age: 0,
          duration: e.duration,
        };
        break;
      case 'breathWarn': {
        const angle = angleTo(this.mouth, player);
        this.locks.set(e.lock, angle);
        this.warnings.push({
          kind: 'cone',
          angle,
          range: e.range * T,
          arc: e.arc,
          start: now,
          until: now + e.duration,
        });
        break;
      }
      case 'breath':
        this.breath = {
          base: this.locks.get(e.lock) ?? angleTo(this, player),
          arc: e.arc,
          range: e.range * T,
          sweep: e.sweep,
          age: 0,
          duration: e.duration,
          damage: e.damage,
        };
        break;
      case 'gapRing': {
        if (this.boss.invulnerable) break;
        const step = (Math.PI * 2 - e.gap) / e.count;
        for (let i = 0; i < e.count; i++) {
          const angle = e.gapAngle + e.gap / 2 + (i + 0.5) * step;
          this.host.fireEnemyBullet(
            this.x,
            this.y,
            { angle, speed: e.speed, delay: 0 },
            e.damage,
            e.sprite,
          );
        }
        break;
      }
      case 'chargeFlash':
        this.warnings.push({ kind: 'charge', start: now, until: now + e.duration });
        break;
      case 'volley': {
        const aim = angleTo(this, player);
        for (const spec of buildVolley(e.pattern, aim)) {
          const fire = () => {
            if (this.alive && !this.boss.invulnerable)
              this.host.fireEnemyBullet(this.x, this.y, spec, e.damage, e.sprite);
          };
          if (spec.delay > 0) this.scene.time.delayedCall(spec.delay * 1000, fire);
          else fire();
        }
        break;
      }
      case 'orbit': {
        const bullets: EnemyProjectile[] = [];
        for (let i = 0; i < e.count; i++) {
          const b = this.host.fireEnemyBullet(
            this.x,
            this.y,
            { angle: 0, speed: 0, delay: 0 },
            e.damage,
            'bullet_enemy_big',
          );
          if (b) bullets.push(b);
        }
        this.orbit = {
          bullets,
          radius: e.radius * T,
          angularSpeed: e.angularSpeed,
          left: e.duration,
          releaseSpeed: e.releaseSpeed * T,
          age: 0,
        };
        break;
      }
      case 'arrowWarn': {
        const angle = angleTo(this, player);
        this.locks.set(e.lock, angle); // směr se zamkne – šipka ukazuje přesně, kam boss vyrazí
        this.warnings.push({
          kind: 'arrow',
          angle,
          length: e.length * T,
          start: now,
          until: now + e.duration,
        });
        break;
      }
      case 'dash': {
        const angle = this.locks.get(e.lock) ?? angleTo(this, player);
        this.dash = {
          dir: { x: Math.cos(angle), y: Math.sin(angle) },
          speed: e.speed * T,
          left: e.distance * T,
          damage: e.damage,
        };
        break;
      }
      case 'laserWarn': {
        const angle = angleTo(this, player);
        this.locks.set(e.lock, angle);
        this.warnings.push({
          kind: 'laserWarn',
          angle,
          beams: e.beams,
          length: e.length * T,
          start: now,
          until: now + e.duration,
        });
        break;
      }
      case 'laser':
        this.laser = {
          base: this.locks.get(e.lock) ?? 0,
          beams: e.beams,
          length: e.length * T,
          width: e.width * T,
          angularSpeed: e.angularSpeed,
          left: e.duration,
          age: 0,
          damage: e.damage,
        };
        break;
      case 'summon':
        for (const id of e.enemyIds) {
          const a = this.rng.range(0, Math.PI * 2);
          this.host.summon(id, {
            x: this.x + Math.cos(a) * 2.5 * T,
            y: this.y + Math.sin(a) * 2.5 * T,
          });
        }
        break;
    }
  }

  /** Výbuch v kruhu (oheň/kořeny/magie) – zraní hráče uvnitř. */
  private blast(pos: Vec2, r: number, damage: number, style: HazardStyle): void {
    bus.emit('explosion', pos);
    const color = STYLE_COLOR[style].blast;
    const blast = this.scene.add.circle(pos.x, pos.y, r, color, 0.65).setDepth(pos.y + 500);
    this.scene.tweens.add({
      targets: blast,
      alpha: 0,
      scale: 1.25,
      duration: 260,
      onComplete: () => blast.destroy(),
    });
    if (style === 'root') {
      // Ostré kořeny vyrazí ze země a zase zalezou.
      const g = this.scene.add.graphics().setDepth(pos.y + 2);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.3;
        const bx = pos.x + Math.cos(a) * r * 0.45;
        const by = pos.y + Math.sin(a) * r * 0.35;
        g.fillStyle(i % 2 ? 0x5a3a1a : 0x7a5a2a).fillTriangle(
          bx - 3,
          by + 4,
          bx + 3,
          by + 4,
          bx,
          by - r * 0.9,
        );
      }
      g.fillStyle(0x6b4a2b).fillTriangle(
        pos.x - 4,
        pos.y + 5,
        pos.x + 4,
        pos.y + 5,
        pos.x,
        pos.y - r * 1.2,
      );
      this.scene.tweens.add({
        targets: g,
        alpha: 0,
        delay: 350,
        duration: 250,
        onComplete: () => g.destroy(),
      });
    }
    this.host.shake(90, 0.004);
    if (distance(this.host.playerCenter(), pos) <= r) this.host.hurtPlayer(damage);
  }

  /** Ohnivý dech: kreslení plamenů v kuželu a zásah hráče uvnitř. */
  /** Odkud drak chrlí oheň: tlama je nad středem spritu. */
  private get mouth(): Vec2 {
    return { x: this.x, y: this.y - this.height * 0.14 };
  }

  private updateBreath(dt: number): void {
    const b = this.breath;
    if (!b) return;
    b.age += dt;
    if (b.age >= b.duration || this.boss.invulnerable) {
      this.breath = null;
      return;
    }
    const k = b.age / b.duration;
    const dir = b.base - b.sweep / 2 + b.sweep * k;
    const g = this.gTop;
    const mouth = this.mouth;
    // Několik překrývajících se výsečí s náhodnou délkou = mihotavé plameny.
    for (let i = 0; i < 4; i++) {
      const len = b.range * (0.7 + Math.random() * 0.3);
      const col = [0xff3b1f, 0xff7a2b, 0xffb347, 0xffe680][i]!;
      g.fillStyle(col, 0.35 + i * 0.1);
      g.slice(
        mouth.x,
        mouth.y,
        len * (1 - i * 0.18),
        dir - (b.arc / 2) * (1 - i * 0.2),
        dir + (b.arc / 2) * (1 - i * 0.2),
        false,
      ).fillPath();
    }
    const p = this.host.playerCenter();
    const d = distance(p, mouth);
    const da = Math.abs(Phaser.Math.Angle.Wrap(angleTo(mouth, p) - dir));
    if (d <= b.range && da <= b.arc / 2) this.host.hurtPlayer(b.damage);
  }

  private updateOrbit(dt: number): void {
    const o = this.orbit;
    if (!o) return;
    o.age += dt;
    o.left -= dt;
    const n = o.bullets.length;
    o.bullets.forEach((b, i) => {
      if (!b.active) return;
      const a = (i / n) * Math.PI * 2 + o.angularSpeed * o.age;
      if (o.left > 0) {
        (b.body as Phaser.Physics.Arcade.Body).reset(
          this.x + Math.cos(a) * o.radius,
          this.y + Math.sin(a) * o.radius,
        );
      } else {
        // Konec kroužení: koule vystřelí ven po tečně/radiálně.
        this.scene.physics.velocityFromRotation(
          a,
          o.releaseSpeed,
          (b.body as Phaser.Physics.Arcade.Body).velocity,
        );
      }
    });
    if (o.left <= 0) this.orbit = null;
  }

  private get beamColor(): number {
    return this.bossDef.id === 'reactor_core' ? 0xffc23a : 0xff3b5c;
  }

  private updateLaser(dt: number): void {
    this.gTop.clear();
    const l = this.laser;
    if (!l) return;
    l.age += dt;
    l.left -= dt;
    if (l.left <= 0) {
      this.laser = null;
      return;
    }
    const player = this.host.playerCenter();
    for (let i = 0; i < l.beams; i++) {
      const a = l.base + (i / l.beams) * Math.PI * 2 + l.angularSpeed * l.age;
      const end = { x: this.x + Math.cos(a) * l.length, y: this.y + Math.sin(a) * l.length };
      this.gTop
        .lineStyle(l.width * 2, this.beamColor, 0.3)
        .lineBetween(this.x, this.y, end.x, end.y);
      this.gTop.lineStyle(l.width, 0xfff6dc, 0.95).lineBetween(this.x, this.y, end.x, end.y);
      if (distToSegment(player, this, end) <= l.width / 2 + 3) this.host.hurtPlayer(l.damage);
    }
  }

  private updateMovement(dt: number): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    if (this.leap) {
      // Let po oblouku: poloha lineárně, „výška“ přes zvětšení a posun nahoru.
      const l = this.leap;
      l.age += dt;
      const k = Math.min(1, l.age / l.duration);
      const x = l.from.x + (l.to.x - l.from.x) * k;
      const y = l.from.y + (l.to.y - l.from.y) * k - Math.sin(k * Math.PI) * 2.5 * this.T;
      body.reset(x, y);
      this.setScale(1 + Math.sin(k * Math.PI) * 0.35);
      if (k >= 1) {
        body.reset(l.to.x, l.to.y);
        this.setScale(1);
        this.leap = null;
      }
      return;
    }
    if (this.dash) {
      body.setVelocity(this.dash.dir.x * this.dash.speed, this.dash.dir.y * this.dash.speed);
      this.dash.left -= this.dash.speed * dt;
      if (this.dash.left <= 0 || !body.blocked.none) {
        if (!body.blocked.none) this.host.shake(120, 0.006); // náraz do zdi
        this.dash = null;
        body.setVelocity(0, 0);
      }
      return;
    }
    // Mezi útoky se pomalu přibližuje k hráči (drží si odstup).
    const p = this.host.playerCenter();
    if (this.bossDef.speed > 0 && this.boss.state === 'idle' && distance(this, p) > 5 * this.T) {
      const dir = normalize({ x: p.x - this.x, y: p.y - this.y });
      body.setVelocity(dir.x * this.bossDef.speed * this.T, dir.y * this.bossDef.speed * this.T);
      this.setFlipX(dir.x < 0);
    } else {
      body.setVelocity(0, 0);
    }
  }

  // ---------------------------------------------------------------- vizuály

  private drawWarnings(): void {
    const g = this.g;
    g.clear();
    const now = this.clock;
    this.warnings = this.warnings.filter((w) => w.until > now);
    for (const w of this.warnings) {
      const p = Math.min(1, (now - w.start) / Math.max(0.01, w.until - w.start));
      switch (w.kind) {
        case 'circle': {
          // Kruh na místě dopadu; vnitřní kruh roste až do okamžiku zásahu.
          const c = STYLE_COLOR[w.style].warn;
          g.fillStyle(c, 0.12 + 0.18 * p).fillCircle(w.pos.x, w.pos.y, w.r);
          g.fillStyle(c, 0.35).fillCircle(w.pos.x, w.pos.y, w.r * p);
          g.lineStyle(1, c, 0.9).strokeCircle(w.pos.x, w.pos.y, w.r);
          break;
        }
        case 'zone': {
          // Celá místnost fialově, bezpečné kruhy zeleně – tam se schovej.
          const T = this.T;
          const r = this.host.room;
          g.fillStyle(0x9b5cff, 0.1 + 0.2 * p).fillRect(
            r.x0 * T,
            r.y0 * T,
            (r.x1 - r.x0 + 1) * T,
            (r.y1 - r.y0 + 1) * T,
          );
          for (const s of w.safe) {
            g.fillStyle(0x3dff8a, 0.3).fillCircle(s.x, s.y, w.r);
            g.lineStyle(2, 0x9dffc4, 0.6 + 0.4 * p).strokeCircle(s.x, s.y, w.r);
          }
          break;
        }
        case 'cone':
          g.fillStyle(0xff5a1f, 0.1 + 0.25 * p);
          g.slice(
            this.mouth.x,
            this.mouth.y,
            w.range,
            w.angle - w.arc / 2,
            w.angle + w.arc / 2,
            false,
          ).fillPath();
          g.lineStyle(1, 0xff7a2b, 0.8).strokeCircle(this.mouth.x, this.mouth.y, w.range * p);
          break;
        case 'arrow': {
          // Červená šipka na zemi ve směru výpadu.
          const dx = Math.cos(w.angle);
          const dy = Math.sin(w.angle);
          const end = { x: this.x + dx * w.length, y: this.y + dy * w.length };
          g.lineStyle(10, 0xff2b2b, 0.15 + 0.25 * p).lineBetween(this.x, this.y, end.x, end.y);
          const hx = end.x - dx * 10;
          const hy = end.y - dy * 10;
          g.fillStyle(0xff2b2b, 0.5).fillTriangle(
            end.x,
            end.y,
            hx - dy * 8,
            hy + dx * 8,
            hx + dy * 8,
            hy - dx * 8,
          );
          break;
        }
        case 'laserWarn':
          for (let i = 0; i < w.beams; i++) {
            const a = w.angle + (i / w.beams) * Math.PI * 2;
            g.lineStyle(1, this.beamColor, 0.5 + 0.5 * p).lineBetween(
              this.x,
              this.y,
              this.x + Math.cos(a) * w.length,
              this.y + Math.sin(a) * w.length,
            );
          }
          break;
        case 'charge':
          break; // blikání řeší updateTint
      }
    }
  }

  private updateTint(): void {
    if (this.flashTimer > 0) return; // hit-flash má přednost
    const charging = this.warnings.some((w) => w.kind === 'charge');
    if (this.boss.state === 'transition' || (charging && Math.floor(this.clock / 0.08) % 2 === 0)) {
      this.setTintFill(0xffffff);
    } else if (this.boss.phase === 2) {
      this.setTint(0xff9a9a); // rozzuřený
    } else {
      this.clearTint();
    }
  }

  /** Přechod do fáze 2: zruš útok, rozpusť nebezpečí, krátce zatřes kamerou. */
  private startTransition(): void {
    this.queue = [];
    this.warnings = [];
    this.laser = null;
    this.dash = null;
    this.breath = null;
    if (this.leap) {
      (this.body as Phaser.Physics.Arcade.Body).reset(this.leap.to.x, this.leap.to.y);
      this.setScale(1);
      this.leap = null;
    }
    if (this.orbit) {
      this.orbit.left = 0;
      this.updateOrbit(0);
    }
    (this.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
    this.host.shake(400, 0.01);
    this.scene.tweens.add({
      targets: this,
      scaleX: 1.25,
      scaleY: 1.25,
      duration: 300,
      yoyo: true,
      repeat: 1,
    });
  }

  override takeHit(amount: number, knockDir: Vec2, _knockback: number): boolean {
    if (this.boss.invulnerable) {
      if (this.immuneTextCooldown <= 0) {
        this.immuneTextCooldown = 0.6;
        const label = this.scene.add
          .text(this.x, this.y - 22, t('boss.invulnerable'), {
            fontFamily: 'monospace',
            fontSize: '7px',
            color: '#b8bcc8',
            stroke: '#000',
            strokeThickness: 2,
          })
          .setOrigin(0.5)
          .setResolution(4)
          .setDepth(100_000);
        this.scene.tweens.add({
          targets: label,
          y: label.y - 10,
          alpha: 0,
          duration: 600,
          onComplete: () => label.destroy(),
        });
      }
      return false;
    }
    return super.takeHit(amount, knockDir, 0); // boss se neodhazuje
  }

  override die(): void {
    this.boss.kill();
    this.queue = [];
    this.warnings = [];
    this.laser = null;
    this.g.clear();
    this.gTop.clear();
    super.die();
  }

  override destroy(fromScene?: boolean): void {
    this.g.destroy();
    this.gTop.destroy();
    super.destroy(fromScene);
  }
}

/** Vzdálenost bodu od úsečky (pro zásah laserem). */
export function distToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const len2 = abx * abx + aby * aby;
  const t =
    len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / len2));
  return Math.hypot(p.x - (a.x + abx * t), p.y - (a.y + aby * t));
}
