import Phaser from 'phaser';
import { Energy } from '../components/Energy';
import { Health } from '../components/Health';
import { Shield } from '../components/Shield';
import { WeaponHolder } from '../components/WeaponHolder';
import type { Vec2 } from '../core/math';
import { StatSystem, type StatModifier } from '../core/StatSystem';
import type { Balance, CharacterDef, WeaponDef } from '../data/schemas';
import type { PlayerDefense } from '../systems/Damage';
import { weaponTexture } from '../ui/itemTexture';

/** Hráčova postava: sprite + komponenty (zdraví, štít, energie, zbraně). */
export class Player extends Phaser.Physics.Arcade.Sprite implements PlayerDefense {
  readonly stats: StatSystem;
  readonly health: Health;
  readonly shield: Shield;
  readonly energy: Energy;
  readonly weapons: WeaponHolder;
  readonly gun: Phaser.GameObjects.Image;
  private readonly bubble: Phaser.GameObjects.Image;
  /** Zlatá bariéra Paladina (Svatý štít). */
  holyShield = false;
  /** Meditace Mága (Kultivace): nehýbe se a neútočí. */
  rooted = false;

  iFrames = 0;
  invulnerable = false;
  blockNextHit = false;
  aimAngle = 0;
  /** Směr posledního pohybu – fallback míření. */
  lastMoveDir: Vec2 = { x: 1, y: 0 };

  private blinkTimer = 0;
  private recoil = 0;
  /** Švih zbraně na blízko (zbývající čas a šířka oblouku). */
  private swingLeft = 0;
  private swingArc = 0;
  private dashVel: Vec2 = { x: 0, y: 0 };
  private dashLeft = 0;
  /** Dočasné modifikátory statistik (např. +50 % krit po kotoulu). */
  private timedMods: { source: string; left: number }[] = [];

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    readonly def: CharacterDef,
    weapons: WeaponDef[],
    private readonly balance: Balance,
    activeWeapon = 0,
  ) {
    super(scene, x, y, `char_${def.id}`, 0); // snímek 0 – textura obsahuje celý pás animace
    scene.add.existing(this);
    scene.physics.add.existing(this);

    // skillCooldown je taky statistika – vylepšení a buffy ho pak jen upraví modifikátorem.
    this.stats = new StatSystem({
      ...def.stats,
      skillCooldown: 1, // násobek cooldownu obou skillů (vylepšení a buffy ho snižují)
      // Statistiky pro buffy – výchozí hodnoty „bez efektu“.
      accuracy: 1,
      fireRate: 1,
      extraPellets: 0,
      bounceBonus: 0,
      critPierce: 0,
      damageBonus: 0,
      shieldRegenDelay: balance.shield.regenDelay,
      shopPrice: 1,
      steadyShield: 0,
      meleeDamageMul: 1,
      meleeReach: 1,
      meleeReflect: 0,
      aoeDamageMul: 1,
      aoeRadiusMul: 1,
      staffDiscount: 0,
      // Pasivy postav přidá RunScene jako modifikátory z dat (characters.json).
      maxMinions: 0,
      minionDamageMul: 1,
      manaOnKill: 0,
      berserk: 0,
      skillDamageMul: 1,
      skillDurationMul: 1,
    });
    this.health = new Health(this.stats.get('hp'));
    this.shield = new Shield(
      this.stats.get('shield'),
      balance.shield.regenDelay,
      balance.shield.regenPerSecond,
    );
    this.energy = new Energy(this.stats.get('energy'));
    this.weapons = new WeaponHolder(weapons, activeWeapon);

    // Hitbox je menší než sprite (cca 60 %) a sedí u nohou – hra působí férověji.
    const s = balance.player.hitboxScale;
    // Větší sprity nového stylu nesmí mít větší hitbox než původní 12×16.
    const w = Math.min(7, Math.round(this.width * s));
    const h = Math.min(10, Math.round(this.height * s));
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setSize(w, h);
    body.setOffset((this.width - w) / 2, this.height - h);

    this.gun = scene.add.image(x, y, weaponTexture(this.weapons.active)).setOrigin(0.15, 0.5);
    this.refreshGun();
    this.bubble = scene.add.image(x, y, 'bubble').setVisible(false).setAlpha(0.8);
  }

  /** Pod polovinou zdraví je zraněný (Berserk vikinga). */
  get wounded(): boolean {
    return this.health.current <= this.health.max / 2;
  }

  /** Výpad: po `time` s se hráč pohybuje pevnou rychlostí a ignoruje ovládání. */
  dash(dir: Vec2, distancePx: number, time: number): void {
    this.dashLeft = time;
    this.dashVel = { x: (dir.x * distancePx) / time, y: (dir.y * distancePx) / time };
  }

  get dashing(): boolean {
    return this.dashLeft > 0;
  }

  addTimedModifier(mod: StatModifier, seconds: number): void {
    this.stats.removeBySource(mod.source); // obnoví se, nestackuje
    this.timedMods = this.timedMods.filter((m) => m.source !== mod.source);
    this.stats.addModifier(mod);
    this.timedMods.push({ source: mod.source, left: seconds });
  }

  /** Pasiv Pevný štít – od postavy (Strážce) nebo z buffu. */
  get steadyShield(): boolean {
    return this.stats.get('steadyShield') > 0;
  }

  /**
   * Po změně statistik (buff) přepočítá maxima zdraví, štítu a energie.
   * Aktuální hodnoty se jen ořežou na nové maximum – doplnění řeší buff sám (onPick).
   */
  recalculateVitals(): void {
    this.health.max = Math.round(this.stats.get('hp'));
    this.health.current = Math.min(this.health.current, this.health.max);
    this.shield.max = Math.round(this.stats.get('shield'));
    this.shield.current = Math.min(this.shield.current, this.shield.max);
    this.shield.regenDelay = this.stats.get('shieldRegenDelay');
    this.energy.max = Math.round(this.stats.get('energy'));
    this.energy.current = Math.min(this.energy.current, this.energy.max);
  }

  /** Pixely za sekundu z rychlosti v tilech za sekundu. */
  get speedPx(): number {
    return this.stats.get('speed') * this.balance.tileSize;
  }

  /** Bod, ze kterého vylétají střely (konec hlavně). */
  get muzzle(): Vec2 {
    return {
      x: this.gun.x + Math.cos(this.aimAngle) * 9,
      y: this.gun.y + Math.sin(this.aimAngle) * 9,
    };
  }

  /** Bod uprostřed těla – odtud míří auto-aim a myš. */
  get center(): Vec2 {
    return { x: this.x, y: this.y + 2 };
  }

  move(dir: Vec2): void {
    // Animace: běh při pohybu, jinak „dýchání“ na místě.
    const moving = dir.x !== 0 || dir.y !== 0 || this.dashLeft > 0;
    const anim = `${this.texture.key}_${moving ? 'walk' : 'idle'}`;
    if (this.scene.anims.exists(anim)) this.play(anim, true);
    if (this.dashLeft > 0) {
      this.setVelocity(this.dashVel.x, this.dashVel.y);
      return;
    }
    if (this.rooted) {
      this.setVelocity(0, 0);
      return;
    }
    this.setVelocity(dir.x * this.speedPx, dir.y * this.speedPx);
    if (dir.x !== 0 || dir.y !== 0) this.lastMoveDir = dir;
  }

  /** Po výměně/sebrání zbraně přepne sprite v ruce. */
  refreshGun(): void {
    this.gun.setTexture(weaponTexture(this.weapons.active));
    // Knihy, čakram a oko jsou skoro čtvercové – v plné velikosti by postavu zakryly.
    this.gun.setScale(this.gun.width < this.gun.height * 1.2 ? 0.65 : 1);
  }

  /** Animace seknutí: zbraň projede obloukem během 0,12 s. */
  swing(arcRad: number): void {
    this.swingLeft = 0.12;
    this.swingArc = arcRad;
  }

  kick(): void {
    this.recoil = 2; // zpětný ráz zbraně o 2 px
  }

  /** Logika závislá na čase (i-frames, štít, kadence). */
  tick(dt: number): void {
    this.iFrames = Math.max(0, this.iFrames - dt);
    this.shield.update(dt);
    this.weapons.update(dt);
    this.recoil = Math.max(0, this.recoil - dt * 20);
    this.swingLeft = Math.max(0, this.swingLeft - dt);
    this.dashLeft = Math.max(0, this.dashLeft - dt);
    for (const m of this.timedMods) {
      m.left -= dt;
      if (m.left <= 0) this.stats.removeBySource(m.source);
    }
    this.timedMods = this.timedMods.filter((m) => m.left > 0);

    // Blikání během i-frames: alfa 0,3/1,0 každých 80 ms.
    if (this.invulnerable) {
      this.setAlpha(0.6); // kotoul / nezranitelnost
    } else if (this.iFrames > 0) {
      this.blinkTimer += dt;
      const phase = Math.floor(this.blinkTimer / this.balance.player.blinkInterval) % 2;
      this.setAlpha(phase === 0 ? 0.3 : 1);
    } else {
      this.blinkTimer = 0;
      this.setAlpha(1);
    }
  }

  /** Vizuální synchronizace zbraně a otočení – volá se každý snímek. */
  syncVisuals(): void {
    const facingLeft = Math.cos(this.aimAngle) < 0;
    this.setFlipX(facingLeft); // postava se otáčí podle míření, ne podle pohybu
    this.setDepth(this.y);

    const r = this.recoil;
    this.gun.setPosition(
      this.x - Math.cos(this.aimAngle) * r,
      this.y + 3 - Math.sin(this.aimAngle) * r,
    );
    // Při seknutí projede zbraň obloukem od jednoho okraje k druhému.
    const swingT = this.swingLeft > 0 ? 1 - this.swingLeft / 0.12 : 0.5;
    const swingOffset =
      this.swingLeft > 0 ? (swingT - 0.5) * this.swingArc * (facingLeft ? -1 : 1) : 0;
    this.gun.setRotation(this.aimAngle + swingOffset);
    this.gun.setFlipY(facingLeft); // mezi 90° a 270° zbraň zrcadlíme
    this.gun.setDepth(this.y + 0.5);
    this.gun.setAlpha(this.alpha);

    // Bublina (socha ochrany) je modrá, Svatý štít zlatý a větší.
    this.bubble
      .setVisible(this.blockNextHit || this.holyShield)
      .setTint(this.holyShield ? 0xffd24a : 0xffffff)
      .setScale(this.holyShield ? 1.5 : 1)
      .setPosition(this.x, this.y + 1)
      .setDepth(this.y + 1);
  }

  override destroy(fromScene?: boolean): void {
    this.gun.destroy();
    this.bubble.destroy();
    super.destroy(fromScene);
  }
}
