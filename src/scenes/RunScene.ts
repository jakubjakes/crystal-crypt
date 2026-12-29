import { achievement, applyUnlocks, evaluate, type AchievementSignal } from '../meta/Achievements';
import { dailyCharacter, dailySeed, dayKey } from '../core/Daily';
import type { Affix } from '../core/Endless';
import { synergiesFrom, type ComboKind, type ElementType } from '../systems/StatusEffects';
import type { UiKey } from '../i18n/strings';
import {
  emptyLoadout,
  equipAccessory,
  equippedIds,
  hasEffect,
  removeAccessory,
} from '../systems/Accessories';
import Phaser from 'phaser';
import { Wallet } from '../components/Wallet';
import { bus, type VitalsSnapshot } from '../core/EventBus';
import { FixedStep } from '../core/FixedStep';
import { angleTo, distance, normalize, type Vec2 } from '../core/math';
import { Rng, hashSeed } from '../core/rng';
import { meta, persistMeta } from '../meta/MetaStore';
import { applyUpgrades, ownedUpgrades } from '../meta/Upgrades';
import { type RunResult } from '../meta/RunRewards';
import {
  bossHpMultiplier,
  depthInfo,
  eliteChance,
  enemyScaling,
  pickBossId,
  rollAffixes,
  type DepthInfo,
  waveBudget,
} from '../core/Endless';
import { levelLabel, newRun, type RunState } from '../core/RunState';
import {
  BuffSystem,
  rollBuffChoices,
  type BuffActions,
  type BuffEvent,
} from '../systems/BuffSystem';
import { data, type DataRegistry } from '../data/DataRegistry';
import type { Balance, WeaponDef } from '../data/schemas';
import { Door } from '../entities/Door';
import { Enemy } from '../entities/Enemy';
import { Boss } from '../entities/Boss';
import { Player } from '../entities/Player';
import { Projectile } from '../entities/Projectile';
import { EnemyProjectile } from '../entities/EnemyProjectile';
import { ring as ringPattern, type BulletSpec } from '../ai/BulletPatterns';
import type { BrainOutput } from '../ai/EnemyBrain';
import {
  generateLevel,
  isInsideRoom,
  type LevelLayout,
  type RoomInstance,
} from '../gen/LevelGenerator';
import { MinimapState } from '../gen/Minimap';
import { Tile } from '../gen/TileGrid';
import { KeyboardMouseInput } from '../input/KeyboardMouseInput';
import type { InputState } from '../input/InputState';
import { selectTarget } from '../systems/AutoAim';
import { applyHitToPlayer } from '../systems/Damage';
import { LootSystem } from '../systems/LootSystem';
import { StatueSystem } from '../systems/StatueSystem';
import { statuePrice } from '../systems/StatueBlessing';
import { AllyTurret, type AllyTurretOptions } from '../entities/AllyTurret';
import { createSkills } from '../skills/createSkill';
import { ShadowSoldier } from '../entities/ShadowSoldier';
import { Prop } from '../entities/Prop';
import type { Skill, SkillContext } from '../skills/Skill';
import { pickWeighted } from '../core/rng';
import { computeShots } from '../systems/Shooting';
import { planWaves, type WaveEntry } from '../systems/Spawner';
import { spawnDamageNumber, spawnFloatingText } from '../ui/DamageNumbers';
import { Fx } from '../ui/Fx';
import { getMusic, levelTrack } from '../systems/MusicSystem';
import { sfx } from '../systems/AudioSystem';
import { Trauma } from '../systems/Trauma';
import { CumulativeNumbers } from '../systems/CumulativeNumbers';
import { t } from '../i18n/i18n';
import { Chest } from '../entities/Chest';
import { GLOW_COLORS } from '../art/stoneStyle';

/** Stav jedné místnosti za běhu. */
interface RoomRuntime {
  layout: RoomInstance;
  state: 'idle' | 'active' | 'cleared';
  /** Výzva v událostní místnosti: po vyčištění legendární zbraň místo truhly. */
  challenge?: boolean;
  /** Mimik už v místnosti byl – po jeho porážce je truhla pravá. */
  mimicDone?: boolean;
  waves: WaveEntry[][];
  waveIndex: number;
  doors: Door[];
}

/** Proudy PRNG odvozené od seedu úrovně (mapa má proud 1 v generátoru). */
const RNG_STREAM = {
  decor: 11,
  spawn: 3,
  combat: 4,
  ai: 5,
  loot: 6,
  shop: 7,
  statue: 8,
  buffs: 9,
  buffChoice: 10,
} as const;

/**
 * Jedna úroveň běhu (např. 1-3). Mezi úrovněmi se scéna restartuje a dostane nový RunState.
 *
 * Pořadí v jednom fixním ticku (sekce 15):
 * Input → AI → Zbraně → Pohyb → (kolize a poškození řeší Arcade Physics callbacky)
 * → časovače komponent → Místnosti/Spawner → Portál. Kamera a UI jednou za snímek v update().
 */
export class RunScene extends Phaser.Scene {
  private reg!: DataRegistry;
  private bal!: Balance;
  private run!: RunState;
  private level!: LevelLayout;
  private rooms: RoomRuntime[] = [];
  private minimap!: MinimapState;

  private player!: Player;
  private enemies!: Phaser.Physics.Arcade.Group;
  private bullets!: Phaser.Physics.Arcade.Group;
  private enemyBullets!: Phaser.Physics.Arcade.Group;
  private doorGroup!: Phaser.Physics.Arcade.StaticGroup;
  private wallLayer!: Phaser.Tilemaps.TilemapLayer;
  private portal: Phaser.GameObjects.Image | null = null;
  private loot!: LootSystem;
  /** Běžící Vichřice Šermíře (null = neběží). */
  private whirl: {
    radius: number;
    damage: number;
    interval: number;
    timer: number;
    angle: number;
    g: Phaser.GameObjects.Graphics;
  } | null = null;
  private slashG!: Phaser.GameObjects.Graphics;
  /** Svět, úroveň, kolo a „tier“ odvozené z hloubky. */
  private info!: DepthInfo;
  private fx!: Fx;
  private trauma = new Trauma();
  private cumulative = new CumulativeNumbers();
  /** Hit-stop: na pár desítek ms se herní logika zastaví (pocit „úderu“). */
  private hitStop = 0;
  private statues!: StatueSystem;
  private buffs!: BuffSystem;
  /** [hlavní skill (Mezerník/PTM), druhý skill (F)]. */
  private skills!: [Skill, Skill];
  /** Stínoví vojáci nekromanta a „duše“ padlých, ze kterých jdou povolat. */
  private minions: ShadowSoldier[] = [];
  private minionGroup!: Phaser.Physics.Arcade.Group;
  /** Zničitelné bedny a sudy. */
  private props!: Phaser.Physics.Arcade.StaticGroup;
  private corpses: {
    x: number;
    y: number;
    defId: string;
    wisp: Phaser.GameObjects.Image;
    until: number;
  }[] = [];
  /** Kultivace: mana za sekundu (null = nemedituje). */
  private cultivating: {
    manaPerSecond: number;
    shieldAcc: number;
    g: Phaser.GameObjects.Graphics;
  } | null = null;
  private skillCtx!: SkillContext;
  private turrets: AllyTurret[] = [];
  private lastMove: Vec2 = { x: 0, y: 0 };
  /** Elementy s aktivní synergií (2+ věci stejného elementu). */
  private synergies = new Set<ElementType>();
  /** Prokletá truhla: další bojová místnost bude plná elit. */
  private curse = false;
  private secretAnnounced = false;
  /** Dostal hráč zásah během boje s bossem? (úspěch „Nedotknutelný“) */
  private bossHit = false;

  /** Ohnivé louže nepřátel s vlastností „hořící“. */
  private firePuddles: { x: number; y: number; until: number; img: Phaser.GameObjects.Image }[] =
    [];
  /** Ikonky stavů nad nepřáteli. */
  private statusG!: Phaser.GameObjects.Graphics;
  /** Úskok: zbývající cooldown (s). */
  private rollCooldown = 0;
  private wallet!: Wallet;
  private controls!: KeyboardMouseInput;
  private fixed!: FixedStep;
  private targetRing!: Phaser.GameObjects.Image;

  private combatRng!: Rng;
  private aiRng!: Rng;
  private spawnRng!: Rng;

  // Stav – resetuje se v init(), protože Phaser instanci scény znovu používá.
  private autoAim = true;
  private targetId: number | null = null;
  private retargetTimer = 0;
  private camTarget: Vec2 = { x: 0, y: 0 };
  private currentRoom: RoomRuntime | null = null;
  private pendingSpawns = 0;
  private dead = false;
  private leaving = false;
  private noEnergyCooldown = 0;

  constructor() {
    super('Run');
  }

  /** Bez dat (nebo z Game Over) začíná nový běh; s RunState pokračuje další úroveň. */
  /**
   * Bez RunState začíná nový běh (z lobby: postava, vykovaná zbraň, buffy ze zahrady);
   * s RunState pokračuje další úroveň nebo oživení.
   */
  init(incoming: Partial<RunState> & { forgedWeapon?: string | null; daily?: boolean }): void {
    this.reg = data();
    this.bal = this.reg.balance;
    if (incoming && typeof incoming.runSeed === 'number') {
      this.run = incoming as RunState;
      this.run.mode ??= 'endless';
      this.run.day ??= null;
    } else if (incoming?.daily) {
      // Denní výzva: seed a postava podle dne, bez kovárny.
      const day = dayKey(new Date());
      this.run = newRun(
        dailySeed(day),
        dailyCharacter(day, this.bal.run.characters),
        Date.now(),
        day,
      );
    } else {
      this.run = newRun(
        this.bal.run.seed ?? Date.now() >>> 0,
        incoming?.characterId ?? this.bal.run.character,
      );
      const start = this.reg.character(this.run.characterId).startWeapon;
      if (incoming?.forgedWeapon) this.run.weaponIds = [start, incoming.forgedWeapon];
    }

    const lv = this.bal.level;
    this.info = depthInfo(this.run.depth, lv.levelsPerWorld, lv.worlds);
    this.run.world = this.info.world;
    this.run.level = this.info.level;
    this.autoAim = meta().settings.autoAim;
    this.trauma = new Trauma();
    this.hitStop = 0;
    this.targetId = null;
    this.retargetTimer = 0;
    this.rooms = [];
    this.currentRoom = null;
    this.portal = null;
    this.pendingSpawns = 0;
    this.dead = false;
    this.leaving = false;
    this.noEnergyCooldown = 0;
    this.turrets = [];
    this.lastMove = { x: 0, y: 0 };
    this.rollCooldown = 0;
    this.fixed = new FixedStep(1 / this.bal.logicHz);
  }

  create(): void {
    const T = this.bal.tileSize;

    // --- Úroveň ze seedu ---
    this.level = generateLevel({
      runSeed: this.run.runSeed,
      world: this.info.tier, // šablony a obsah podle „tieru“
      level: this.info.level,
      depth: this.run.depth,
      templates: this.reg.allRooms(),
      config: this.bal.level,
    });
    this.combatRng = new Rng(hashSeed(this.level.seed, RNG_STREAM.combat));
    this.aiRng = new Rng(hashSeed(this.level.seed, RNG_STREAM.ai));
    this.spawnRng = new Rng(hashSeed(this.level.seed, RNG_STREAM.spawn));
    this.buildTilemap();
    this.buildRooms();

    // --- Hráč (stav se přenáší z předchozí úrovně) ---
    // Postava s vylepšeními z lobby (upravený skill, modifikátory, odemčený pasiv).
    // Denní výzva: bez vylepšení z lobby (stejné podmínky pro všechny).
    const upgraded = applyUpgrades(
      this.reg.character(this.run.characterId),
      this.run.mode === 'daily' ? [] : ownedUpgrades(meta(), this.run.characterId),
    );
    const char = upgraded.character;
    const weaponIds = this.run.weaponIds ?? [
      char.startWeapon,
      ...(this.bal.run.extraWeapon ? [this.bal.run.extraWeapon] : []),
    ];
    const spawn = this.level.playerSpawn;
    this.player = new Player(
      this,
      (spawn.x + 0.5) * T,
      (spawn.y + 0.5) * T,
      char,
      weaponIds.map((id) => this.reg.weapon(id)),
      this.bal,
      this.run.activeWeapon,
    );
    // Buffy: modifikátory do StatSystemu, pak přepočet maxim (HP, štít, energie).
    this.buffs = new BuffSystem(
      this.player.stats,
      new Rng(hashSeed(this.level.seed, RNG_STREAM.buffs)),
    );
    for (const m of upgraded.modifiers) this.player.stats.addModifier(m);
    // Pasiv postavy je v datech jako modifikátory statistik.
    if (upgraded.passiveActive && char.passive) {
      for (const m of char.passive.modifiers)
        this.player.stats.addModifier({ ...m, source: 'passive' });
    }
    for (const id of this.run.buffIds) this.buffs.add(this.reg.buff(id));
    // Doplňky (prsten, amulet) – staré savy běhu je nemusí mít.
    this.run.accessories ??= emptyLoadout();
    this.applyAccessoryStats();
    this.synergies = new Set();
    this.refreshSynergies(false);
    this.player.health.current = this.player.health.max = Math.round(this.player.stats.get('hp'));
    this.player.shield.current = this.player.shield.max = Math.round(
      this.player.stats.get('shield'),
    );
    this.player.energy.current = this.player.energy.max = Math.round(
      this.player.stats.get('energy'),
    );
    this.player.recalculateVitals();
    if (this.run.hp !== null)
      this.player.health.current = Math.min(this.run.hp, this.player.health.max);
    if (this.run.energy !== null)
      this.player.energy.current = Math.min(this.run.energy, this.player.energy.max);
    this.controls = new KeyboardMouseInput(this, () => this.player.center);
    // Jen při vývoji: F2 = zátěžový test (300 nepřátelských střel) pro měření výkonu.
    if (import.meta.env.DEV) this.input.keyboard?.on('keydown-F2', () => this.stressTest(300));

    // --- Loot: truhla v místnosti s truhlou, obchodník v obchodě ---
    this.wallet = new Wallet(this.run.gold);
    this.loot = new LootSystem(this, {
      reg: this.reg,
      world: this.info.tier, // rarity a ceny podle tieru
      player: this.player,
      wallet: this.wallet,
      rng: new Rng(hashSeed(this.level.seed, RNG_STREAM.loot)),
      shopRng: new Rng(hashSeed(this.level.seed, RNG_STREAM.shop)),
      walls: this.wallLayer,
      priceMul: () => this.player.stats.get('shopPrice'),
      onMaterial: (id) => this.run.materials[id]++,
      depth: this.run.depth,
      equippedAccessories: () => equippedIds(this.run.accessories),
      equipAccessory: (def) => {
        const r = equipAccessory(this.run.accessories, def, (id) => this.reg.accessory(id));
        this.run.accessories = r.loadout;
        this.applyAccessoryStats();
        // Nový prsten se zdravím/štítem rovnou doplní přidané body (jako buff).
        const hpAdd = def.modifiers.filter((m) => m.stat === 'hp' && m.op === 'add');
        for (const m of hpAdd) this.player.health.heal(m.value);
        this.emitHud();
        this.achievementSignal({
          kind: 'accessories',
          equipped: equippedIds(this.run.accessories).length,
        });
        return r.dropped ? this.reg.accessory(r.dropped) : null;
      },
    });
    for (const r of this.level.rooms) {
      const c = { x: (r.center.x + 0.5) * T, y: (r.center.y + 0.5) * T };
      if (r.type === 'chest') this.loot.spawnChest('weapon', c.x, c.y);
      if (r.type === 'shop') this.loot.setupShop(c);
    }
    this.curse = false;
    this.secretAnnounced = false;
    this.bossHit = false;
    this.run.combos ??= 0;

    // --- Skill postavy a sochy ---
    const st = this.player.stats;
    this.skills = createSkills(
      char,
      (base) => base * st.get('skillCooldown'),
      () => st.get('skillDurationMul'),
    );
    this.skillCtx = this.createSkillContext();
    const statues = this.reg.statues;
    this.statues = new StatueSystem(
      this,
      {
        player: this.player,
        tileSize: T,
        fireHomingVolley: (n, dmg, speed) => this.fireHomingVolley(n, dmg, speed),
        deployTurret: (o, fromStatue) => this.deployTurret(o, fromStatue),
      },
      this.loot,
      this.wallet,
      statues.statues.find((x) => x.id === this.run.statueId) ?? null,
    );
    const statueRng = new Rng(hashSeed(this.level.seed, RNG_STREAM.statue));
    for (const r of this.level.rooms.filter((x) => x.type === 'statue')) {
      const def = pickWeighted(
        statueRng,
        statues.statues.map((st) => ({ st, weight: 1 })),
      )!.st;
      const price = statuePrice(
        statues.basePrice,
        statues.pricePerLevel,
        1,
        this.run.depth,
        Number.MAX_SAFE_INTEGER, // cena roste s hloubkou
      );
      this.statues.placeStatue(
        def,
        { x: (r.center.x + 0.5) * T, y: (r.center.y + 0.5) * T - 6 },
        price,
      );
    }

    // --- Skupiny ---
    this.enemies = this.physics.add.group();
    this.minionGroup = this.physics.add.group();
    this.enemyBullets = this.physics.add.group({
      classType: EnemyProjectile,
      maxSize: this.bal.pools.enemyBullets,
      runChildUpdate: false,
    });
    this.bullets = this.physics.add.group({
      classType: Projectile,
      maxSize: this.bal.pools.playerBullets,
      runChildUpdate: false,
    });
    this.targetRing = this.add.image(0, 0, 'target_ring').setVisible(false);
    this.fx = new Fx(this);
    this.slashG = this.add.graphics().setDepth(90_000);
    this.whirl = null;
    this.props = this.physics.add.staticGroup();
    this.statusG = this.add.graphics().setDepth(95_000);
    bus.emit('hud:prompt', null); // výzva z minulé úrovně nesmí zůstat viset
    for (const r of this.rooms) if (r.layout.type === 'event') this.setupEvent(r);
    this.firePuddles = [];
    this.setupCollisions();
    this.decorate();
    this.physics.add.collider(this.minionGroup, this.wallLayer);
    this.physics.add.collider(this.minionGroup, this.doorGroup);
    // Stínová armáda nekromanta přechází s ním do další úrovně.
    this.minions = [];
    this.corpses = [];
    this.cultivating = null;
    this.run.shadowArmy.forEach((id, i) => {
      const a = (i / Math.max(1, this.run.shadowArmy.length)) * Math.PI * 2;
      this.spawnMinion(id, this.player.x + Math.cos(a) * 14, this.player.y + Math.sin(a) * 14);
    });

    // --- Kamera ---
    const cam = this.cameras.main;
    cam.setZoom(this.bal.camera.zoom).setRoundPixels(true).setBackgroundColor('#07070c');
    cam.setBounds(0, 0, this.level.grid.width * T, this.level.grid.height * T);
    this.camTarget = { x: this.player.x, y: this.player.y };
    cam.startFollow(this.camTarget, true, this.bal.camera.lerp, this.bal.camera.lerp);
    cam.fadeIn(250);

    // --- HUD (po startu nám pošle hud:ready a my mu pošleme počáteční stav) ---
    // Buffy jen poslouchají události (žádné přímé volání z ostatních systémů).
    const actions = this.buffActions();
    const onBuff = (ev: BuffEvent, at: Vec2 | null = null) => this.buffs.handle(ev, actions, at);
    const offs = [
      bus.on('hud:ready', () => this.sendHudInit()),
      bus.on('item:picked', () => this.refreshSynergies(true)),
      // Odchod do menu z pauzy: běh skončí jako po smrti (gemy, žebříček), jen bez oživení.
      bus.on('run:abandon', () => {
        if (this.dead) return;
        this.dead = true;
        this.scene.stop('Hud');
        this.scene.start('GameOver', { ...this.gameOverData(), reviveState: null });
      }),
      // Rozzuřený boss = rychlejší „climax“ verze bossovy skladby.
      bus.on('boss:phase', () => getMusic()?.play(this.reg.music.bossEnraged)),
      bus.on('settings:changed', () => (this.autoAim = meta().settings.autoAim)),
      bus.on('enemy:killed', (e) => {
        onBuff('enemy:killed', { x: e.x, y: e.y });
        if (!this.run.enemiesSeen.includes(e.defId)) this.run.enemiesSeen.push(e.defId);
      }),
      bus.on('item:picked', (p) => {
        if (p.kind === 'weapon' && !this.run.weaponsSeen.includes(p.id))
          this.run.weaponsSeen.push(p.id);
      }),
      bus.on('room:cleared', () => onBuff('room:cleared')),
      bus.on('shield:broken', () => onBuff('shield:broken')),
      bus.on('level:started', () => onBuff('level:started')),
    ];
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => offs.forEach((off) => off()));
    if (this.scene.isActive('Hud')) this.sendHudInit();
    else this.scene.launch('Hud');
    this.scene.bringToTop('Hud');

    getMusic()?.play(levelTrack(this.run.depth, this.reg.music.levels));
    bus.emit('level:started', {
      world: this.run.world,
      level: this.run.level,
      depth: this.run.depth,
    });
    this.achievementSignal({
      kind: 'depth',
      depth: this.run.depth,
      daily: this.run.mode === 'daily',
    });

    console.info(
      `[Crystal Crypt] run seed ${this.run.runSeed}, ${this.label}, level seed ${this.level.seed}`,
    );
  }

  private get label(): string {
    return (this.run.mode === 'daily' ? '☀ ' : '') + levelLabel(this.run.depth);
  }

  private sendHudInit(): void {
    bus.emit('run:info', { seed: this.run.runSeed, levelLabel: this.label });
    bus.emit('minimap:update', this.minimap.view());
    const world = this.reg.world(this.run.world);
    const text = this.info.isBoss
      ? t('run.bossAwaits', { level: this.label })
      : this.run.level === 1
        ? `${this.label}: ${world.name}${this.info.loop > 0 ? t('run.loop', { n: this.info.loop + 1 }) : ''}`
        : this.label;
    bus.emit('hud:toast', { text });
  }

  /** Akce, které smí spouštět triggery buffů. */
  private buffActions(): BuffActions {
    const p = () => this.player;
    return {
      spawnPickup: (type, amount, at) => {
        const pos = at ?? p();
        if (type === 'coin') {
          for (let i = 0; i < amount; i++) this.loot.spawnPickup('coin', 1, pos.x, pos.y);
        } else if (type === 'energy') {
          this.loot.spawnPickup('energy', amount, pos.x, pos.y);
        }
      },
      heal: (n) => {
        p().health.heal(n);
        spawnFloatingText(this, p().x, p().y - 14, t('run.hp', { n }), '#ff8a8a');
      },
      restoreEnergy: (f) => p().energy.restore(p().energy.max * f),
      restoreShield: (f) => {
        const sh = p().shield;
        sh.current = Math.max(sh.current, Math.min(sh.max, Math.round(sh.max * f)));
      },
    };
  }

  // ------------------------------------------------------------------ stavba úrovně

  private buildTilemap(): void {
    const T = this.bal.tileSize;
    // Index v tilesetu: 0 podlaha, 1 vršek zdi, 2 podlaha B, 3 líc zdi, 4 prasklá podlaha, -1 prázdno.
    // Zeď, pod kterou je podlaha, ukazuje líc s cihlami (3/4 pohled); ostatní zeď je vršek.
    const grid = this.level.grid;
    const rows = grid.toRows().map((row, y) =>
      row.map((t, x) => {
        if (t === Tile.Void) return -1;
        // Deterministický „hash“ pozice – stejná mapa vždy vypadá stejně.
        const h = ((x * 73856093) ^ (y * 19349663)) >>> 0;
        const r = (h % 1000) / 1000;
        const dc = this.bal.decor;
        const w1 = this.run.world === 1;
        if (t === Tile.Wall) {
          if (grid.get(x, y + 1) !== Tile.Floor) return r < 0.45 ? 11 : 1;
          return r < dc.mossChance ? 5 : r < dc.mossChance + dc.crackChance ? 6 : 3; // líc: mech, praskliny
        }
        // Skvrny (mech, krev) jsou v ruinách a krvavé kryptě častější.
        if (r >= 0.27)
          return r < 0.6 ? 8 : r < (w1 ? 0.612 : 0.635) ? 9 : r < (w1 ? 0.64 : 0.69) ? 10 : 0;
        return r < 0.012 ? 7 : r < 0.045 ? 4 : r < 0.27 ? 2 : 0; // podlaha: suť, prasklina, varianta
      }),
    );
    const map = this.make.tilemap({ data: rows, tileWidth: T, tileHeight: T });
    const tileset = map.addTilesetImage('tiles', `tiles_${this.reg.world(this.run.world).id}`);
    if (!tileset) throw new Error('Tileset se nepodařilo vytvořit');
    const layer = map.createLayer(0, tileset, 0, 0);
    if (!layer) throw new Error('Vrstvu mapy se nepodařilo vytvořit');
    layer.setCollision([1, 3, 5, 6, 11]); // vršek i všechny varianty líce zdi
    this.wallLayer = layer;
  }

  private buildRooms(): void {
    const T = this.bal.tileSize;
    this.doorGroup = this.physics.add.staticGroup();

    for (const layout of this.level.rooms) {
      // Dveře mají jen bojové místnosti – ostatní jsou rovnou „vyčištěné“.
      const doors: Door[] = [];
      // Dveře mají bojové místnosti a místnost s bossem.
      const fight = layout.type === 'combat' || layout.type === 'boss';
      const hasDoors = fight || layout.type === 'event'; // výzva místnost zamkne
      if (hasDoors) {
        for (const t of layout.doors.flatMap((d) => d.tiles)) {
          const door = new Door(this, (t.x + 0.5) * T, (t.y + 0.5) * T);
          this.doorGroup.add(door);
          doors.push(door);
        }
      }
      this.rooms.push({
        layout,
        state: fight ? 'idle' : 'cleared',
        waves: [],
        waveIndex: 0,
        doors,
      });

      if (layout.type === 'portal') {
        this.addPortalArch((layout.center.x + 0.5) * T, (layout.center.y + 0.5) * T);
        this.portal = this.add
          .image((layout.center.x + 0.5) * T, (layout.center.y + 0.5) * T, 'portal')
          .setDepth((layout.center.y + 0.5) * T - 8);
        this.tweens.add({ targets: this.portal, angle: 360, duration: 3000, repeat: -1 });
      }
    }

    this.minimap = new MinimapState(this.level.rooms, this.level.edges);
    for (const r of this.rooms) if (r.state === 'cleared') this.minimap.markCleared(r.layout.id);
  }

  private setupCollisions(): void {
    const { physics } = this;
    physics.add.collider(this.player, this.wallLayer);
    physics.add.collider(this.player, this.doorGroup);
    const solid = (e: unknown) => !(e instanceof Enemy && e.def.phasing); // duchové prolétají
    physics.add.collider(this.enemies, this.wallLayer, undefined, solid);
    physics.add.collider(this.enemies, this.doorGroup);
    physics.add.collider(this.enemies, this.enemies);
    // Bedny a sudy blokují pohyb; střely je rozbíjejí (hráčovy) nebo se o ně zastaví (nepřátel – kryt!).
    physics.add.collider(this.player, this.props);
    physics.add.collider(this.enemies, this.props, undefined, solid);
    physics.add.overlap(this.bullets, this.props, (a, b) => {
      const bullet = a instanceof Projectile ? a : b;
      const prop = a instanceof Prop ? a : b;
      if (
        bullet instanceof Projectile &&
        prop instanceof Prop &&
        bullet.active &&
        !bullet.boomerang &&
        !bullet.orbit &&
        !bullet.aura
      ) {
        this.spark(bullet.x, bullet.y);
        bullet.release();
        this.hitProp(prop, bullet.damage);
      }
    });
    physics.add.overlap(this.enemyBullets, this.props, (a, b) => {
      const bullet = a instanceof EnemyProjectile ? a : b;
      if (bullet instanceof EnemyProjectile && bullet.active) bullet.release();
    });

    // Střela narazí do zdi nebo dveří → jiskra a návrat do poolu.
    const hitWall = (b: unknown) => {
      if (b instanceof Projectile && b.active) {
        this.spark(b.x, b.y);
        if (b.orbit) return; // obíhající koule zdi ignorují
        if (b.zap || b.aura) {
          // Koule a černá díra se o zeď zastaví, ale dál působí.
          (b.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
          return;
        }
        if (b.bounceOffWall()) return;
        // Vrhací sekera se o zeď nezničí – otočí se a letí zpátky.
        if (b.boomerang) {
          b.boomerang.returning = true;
          b.hitIds.clear();
          return;
        }
        if (b.explosion)
          this.explodeAoe(b.x, b.y, b.explosion.radiusTiles, b.explosion.damage, b.crit);
        b.release();
      }
    };
    physics.add.collider(this.bullets, this.wallLayer, hitWall);
    physics.add.collider(this.bullets, this.doorGroup, hitWall);

    physics.add.overlap(this.bullets, this.enemies, (a, b) => {
      const bullet = a instanceof Projectile ? a : b;
      const enemy = a instanceof Enemy ? a : b;
      if (bullet instanceof Projectile && enemy instanceof Enemy)
        this.onBulletHitEnemy(bullet, enemy);
    });

    physics.add.overlap(this.player, this.enemies, (_p, e) => {
      if (e instanceof Enemy && e.dealsContactDamage) this.hurtPlayer(e.contactDamage);
    });

    // Nepřátelské střely: zeď/dveře je zastaví, hráče zraní.
    const enemyBulletWall = (b: unknown) => {
      if (b instanceof EnemyProjectile && b.active) b.release();
    };
    physics.add.collider(this.enemyBullets, this.wallLayer, enemyBulletWall);
    physics.add.collider(this.enemyBullets, this.doorGroup, enemyBulletWall);
    physics.add.overlap(this.player, this.enemyBullets, (_p, b) => {
      // Během kotoulu střely hráčem prolétají.
      if (b instanceof EnemyProjectile && b.active && this.player.holyShield) {
        // Svatý štít střely rozbije.
        this.fx.spark(b.x, b.y, 3);
        b.release();
        return;
      }
      if (b instanceof EnemyProjectile && b.active && !this.player.invulnerable) {
        const dmg = b.damage;
        b.release();
        this.hurtPlayer(dmg);
      }
    });
  }

  // ------------------------------------------------------------------ smyčka

  override update(_time: number, deltaMs: number): void {
    const dt = deltaMs / 1000;
    if (this.hitStop > 0)
      this.hitStop -= dt; // logika stojí, render běží
    else this.fixed.advance(dt, (step) => this.tick(step));
    this.fx.update(dt);
    // Trauma shake: síla = trauma²; vypínatelné v nastavení (přístupnost).
    this.trauma.update(dt);
    if (meta().settings.screenShake && this.trauma.shake > 0.001) {
      this.cameras.main.shake(60, this.trauma.shake * 0.02, true);
    }
    this.player.syncVisuals();
    this.updateCamera();
    this.updateTargetRing();
    this.emitHud();
  }

  private tick(dt: number): void {
    if (this.dead || this.leaving) return;
    const input = this.controls.read();
    this.lastMove = input.move;

    // 1) Input (jednorázové akce)
    if (input.toggleAutoAim) {
      this.autoAim = !this.autoAim;
      meta().settings.autoAim = this.autoAim;
      persistMeta();
      this.targetId = null;
      bus.emit('hud:toast', {
        text: t('run.aimToast', { mode: this.autoAim ? 'AUTO' : t('hud.aimMouse') }),
      });
    }
    if (input.swap && this.player.weapons.count > 1) {
      this.player.weapons.swap();
      this.player.refreshGun();
      spawnFloatingText(
        this,
        this.player.x,
        this.player.y - 14,
        this.player.weapons.active.name,
        '#ffffff',
      );
    }

    // 2) AI – nepřátelé existují jen v aktivní místnosti
    const alive = this.aliveEnemies();
    this.updateEnemies(dt, alive);

    // 3) Míření a zbraně
    this.updateAim(dt, input, alive);
    if (input.fire) this.tryFire();
    this.rollCooldown = Math.max(0, this.rollCooldown - dt);
    if (input.roll) this.tryRoll(input.move);
    if (input.skill) this.skills[0].tryActivate(this.skillCtx);
    if (input.skill2) this.skills[1].tryActivate(this.skillCtx);
    for (const sk of this.skills) sk.update(dt, this.skillCtx);
    this.updateMinions(dt);
    this.updateCultivation(dt);
    this.buffs.update(dt);

    // 4) Pohyb
    this.player.move(input.move);

    // 5) Časovače komponent a střely
    this.player.tick(dt);
    for (const b of this.bullets.getChildren() as Projectile[]) {
      b.tick(dt);
      if (b.active && b.boomerang) {
        // Sekera: točí se, po dosahu letí zpět k hráči a u něj zmizí.
        const bo = b.boomerang;
        const body = b.body as Phaser.Physics.Arcade.Body;
        b.rotation += dt * 18;
        bo.travelled += body.velocity.length() * dt;
        if (!bo.returning && bo.travelled >= bo.range) {
          bo.returning = true;
          b.hitIds.clear(); // na zpáteční cestě může zasáhnout znovu
        }
        if (bo.returning) {
          const to = normalize({ x: this.player.x - b.x, y: this.player.y - b.y });
          body.setVelocity(to.x * 220, to.y * 220);
          if (distance(b, this.player) < 10) b.release();
        }
      }
      if (b.active && b.homing > 0) {
        const target = this.nearestEnemy(b, Infinity);
        if (target) b.steerTowards(target, dt);
      }
      if (b.active) this.updateSpecialBullet(b, dt);
    }
    this.updateStatuses(dt);
    this.updateAffixes(dt);
    this.updateTurrets(dt);
    this.updateWhirlwind(dt);
    this.statues.update(dt);
    for (const b of this.enemyBullets.getChildren() as EnemyProjectile[]) {
      if (b.tick(dt) === 'split' && b.split) {
        const sp = b.split;
        for (const spec of ringPattern(sp.count, sp.speed))
          this.fireEnemyBullet(b.x, b.y, spec, b.damage, 'bullet_enemy');
        b.release();
      }
    }
    this.noEnergyCooldown -= dt;
    this.loot.update(dt, input.interact); // pickupy, magnet, interakce E

    // 6) Místnosti, vlny, portál
    this.updateRooms(alive.length);
    this.checkPortal();
  }

  // ------------------------------------------------------------------ místnosti a vlny

  private playerTile(): Vec2 {
    const T = this.bal.tileSize;
    const c = this.player.center;
    return { x: Math.floor(c.x / T), y: Math.floor(c.y / T) };
  }

  private updateRooms(aliveCount: number): void {
    const t = this.playerTile();

    // Ve které místnosti hráč je (včetně zdí/dveří) – pro minimapu.
    const inside = this.rooms.find((r) => isInsideRoom(r.layout, t.x, t.y, 0)) ?? null;
    if (inside && inside !== this.currentRoom) {
      this.currentRoom = inside;
      this.minimap.enter(inside.layout.id);
      bus.emit('room:entered', { roomId: inside.layout.id, type: inside.layout.type });
      bus.emit('minimap:update', this.minimap.view());
    }

    // Trigger zóna: aspoň 1 tile za linií dveří (inset 2), aby hráč nezůstal ve dveřích.
    const room = this.currentRoom;
    if (room?.state === 'idle' && isInsideRoom(room.layout, t.x, t.y, 2)) this.startCombat(room);

    if (room?.state === 'active' && this.pendingSpawns === 0 && aliveCount === 0) {
      if (room.waveIndex < room.waves.length) this.spawnWave(room);
      else this.clearRoom(room);
    }
  }

  private startCombat(room: RoomRuntime): void {
    room.state = 'active';
    room.doors.forEach((d) => d.close());
    // Stínoví vojáci venku by zůstali za zavřenými dveřmi – přenesou se k hráči.
    const T = this.bal.tileSize;
    this.minions.forEach((m, i) => {
      if (!isInsideRoom(room.layout, Math.floor(m.x / T), Math.floor(m.y / T), 1))
        this.recallMinion(m, i);
    });
    bus.emit('room:locked', { roomId: room.layout.id });
    if (room.layout.type === 'boss') {
      this.startBossFight(room);
      return;
    }
    const budgets = this.bal.combat.budgetByWorld;
    const budget = waveBudget(
      budgets[Math.min(this.info.tier, budgets.length) - 1]!,
      this.run.depth,
      this.bal.endless,
    );
    // Do vln jdou jen nepřátelé pro tento svět a ne ti, které jen vyvolává totem.
    const pool = this.bal.run.enemyPool
      .map((id) => this.reg.enemy(id))
      .filter((e) => e.minWorld <= this.info.tier && !e.summonOnly)
      .map((e) => ({ id: e.id, points: e.points }));
    room.waves = planWaves(
      this.spawnRng,
      {
        // Výzva: víc bodů a o vlnu víc.
        budget: room.challenge
          ? ([Math.round(budget[0] * 1.6), Math.round(budget[1] * 1.6)] as [number, number])
          : budget,
        waves: room.challenge
          ? ([this.bal.combat.waves[0] + 1, this.bal.combat.waves[1] + 1] as [number, number])
          : this.bal.combat.waves,
        eliteChance: this.curse ? 0.7 : eliteChance(this.run.depth, this.bal.endless),
        eliteCostMultiplier: this.curse ? 1 : this.bal.combat.eliteCostMultiplier,
      },
      pool,
    );
    if (this.curse) {
      this.curse = false;
      bus.emit('hud:toast', { text: t('event.curseActive') });
    }
    room.waveIndex = 0;
    this.spawnWave(room);
  }

  private clearRoom(room: RoomRuntime): void {
    room.state = 'cleared';
    room.doors.forEach((d) => d.open());
    this.minimap.markCleared(room.layout.id);
    bus.emit('room:cleared', { roomId: room.layout.id });
    bus.emit('minimap:update', this.minimap.view());

    // Odměnová truhla uprostřed (nebo na nejbližší volné podlaze) a magnet na všechny dropy.
    const T = this.bal.tileSize;
    const spot = this.nearestFloor(room.layout.center);
    if (room.layout.type === 'boss') this.bossReward(room);
    else if (room.challenge) {
      // Výzva splněna: legendární zbraň.
      room.challenge = false;
      this.loot.rewardWeapon((spot.x + 0.5) * T, (spot.y + 0.5) * T, 'orange');
      bus.emit('hud:toast', { text: t('event.challengeDone') });
      bus.emit('event:done', { kind: 'challenge' });
    } else if (
      !room.mimicDone &&
      this.run.depth >= 2 &&
      this.combatRng.chance(this.bal.decor.mimicChance)
    ) {
      this.spawnMimicChest(room, (spot.x + 0.5) * T, (spot.y + 0.5) * T);
    } else this.loot.spawnChest('reward', (spot.x + 0.5) * T, (spot.y + 0.5) * T);
    const l = room.layout;
    this.loot.attractAllIn(new Phaser.Geom.Rectangle(l.x0 * T, l.y0 * T, l.w * T, l.h * T));
  }

  /**
   * Mimik: vypadá jako odměnová truhla, jen se občas zachvěje. Při otevření ožije,
   * místnost se zamkne a po jeho porážce se objeví pravá truhla.
   */
  private spawnMimicChest(room: RoomRuntime, x: number, y: number): void {
    const chest = new Chest(this, x, y, 'reward');
    const twitch = this.time.addEvent({
      delay: 1800,
      loop: true,
      callback: () =>
        this.tweens.add({
          targets: chest,
          angle: { from: -4, to: 4 },
          duration: 60,
          yoyo: true,
          repeat: 2,
          onComplete: () => chest.setAngle(0),
        }),
    });
    let awake = false;
    this.loot.addInteractable({
      x,
      y,
      get available() {
        return !awake;
      },
      prompt: () => ({ text: t('loot.openChest'), color: '#ffe066' }),
      interact: () => {
        awake = true;
        twitch.remove();
        chest.destroy();
        room.mimicDone = true;
        room.state = 'active';
        room.waves = [];
        room.waveIndex = 0;
        room.doors.forEach((d) => d.close());
        this.spawnEnemyAt('mimic', false, { x, y }, room.layout, 0.05, -1);
        spawnFloatingText(this, x, y - 18, t('mimic.reveal'), '#ff6b8a');
        this.trauma.add(0.4);
        sfx('boss_roar');
      },
    });
  }

  // ------------------------------------------------------------------ boss

  /** Vstup do místnosti s bossem: krátký zoom kamery, jméno bosse, pak boss. */
  private startBossFight(room: RoomRuntime): void {
    const T = this.bal.tileSize;
    this.bossHit = false;
    // Boss světa; v dalších kolech má víc HP a dává víc poškození.
    const lv = this.bal.level;
    const base = this.reg.boss(
      pickBossId(
        this.reg.allBosses(),
        this.run.runSeed,
        this.run.depth,
        lv.levelsPerWorld,
        lv.worlds,
      ),
    );
    const def = {
      ...base,
      hp: Math.round(base.hp * bossHpMultiplier(this.info.loop, this.bal.endless)),
    };
    const bonus = enemyScaling(this.run.depth, this.bal.endless).damageBonus;
    const L = room.layout;
    room.waves = [];
    getMusic()?.play(this.reg.music.boss);
    bus.emit('hud:toast', { text: `${def.name} – ${def.title}` });
    const cam = this.cameras.main;
    const z = this.bal.camera.zoom;
    this.tweens.add({
      targets: cam,
      zoom: z * 1.15,
      duration: 450,
      yoyo: true,
      ease: 'Sine.easeInOut',
    });

    const pos = { x: (L.center.x + 0.5) * T, y: (L.center.y + 0.5) * T - 2 * T };
    this.pendingSpawns++;
    const ring = this.add
      .image(pos.x, pos.y + 8, 'spawn_ring')
      .setScale(1)
      .setDepth(pos.y - 1);
    this.tweens.add({ targets: ring, scale: 3, alpha: 0.3, duration: 900 });
    this.time.delayedCall(900, () => {
      ring.destroy();
      this.pendingSpawns--;
      if (this.dead) return;
      const boss = new Boss(this, pos.x, pos.y, def, this.bal, this.aiRng, {
        playerCenter: () => this.player.center,
        room: { x0: L.x0 + 1, y0: L.y0 + 1, x1: L.x0 + L.w - 2, y1: L.y0 + L.h - 2 },
        fireEnemyBullet: (x, y, spec, dmg, tex) =>
          this.fireEnemyBullet(x, y, spec, dmg + bonus, tex),
        hurtPlayer: (d) => this.hurtPlayer(d + bonus),
        summon: (id, at) => {
          const t = this.nearestFloor({ x: Math.floor(at.x / T), y: Math.floor(at.y / T) });
          this.spawnEnemyAt(id, false, { x: (t.x + 0.5) * T, y: (t.y + 0.5) * T }, L, 0.6);
        },
        shake: (_ms, i) => this.trauma.add(Math.min(1, i * 50)),
        toast: (text) => bus.emit('hud:toast', { text }),
      });
      boss.roomBounds = { x0: L.x0, y0: L.y0, x1: L.x0 + L.w - 1, y1: L.y0 + L.h - 1 };
      this.enemies.add(boss);
      boss.initBody();
      boss.activate();
    });
  }

  /** Po bossovi: velká truhla, hodně energie a mincí a portál do dalšího světa. */
  private bossReward(room: RoomRuntime): void {
    const T = this.bal.tileSize;
    const c = room.layout.center;
    const cx = (c.x + 0.5) * T;
    const cy = (c.y + 0.5) * T;
    const bc = this.reg.loot.bossChest;
    this.loot.spawnChest('boss', cx, cy - 2 * T);
    for (let i = 0; i < bc.energyOrbs; i++)
      this.loot.spawnPickup('energy', this.reg.loot.pickups.energyOrbAmount, cx, cy);
    for (let i = 0; i < bc.coins; i++) this.loot.spawnPickup('coin', 1, cx, cy);
    this.addPortalArch(cx, cy + 3 * T);
    this.portal = this.add
      .image(cx, cy + 3 * T, 'portal')
      .setDepth(cy + 3 * T - 8)
      .setScale(0);
    this.tweens.add({ targets: this.portal, scale: 1, duration: 600, ease: 'Back.easeOut' });
    this.tweens.add({ targets: this.portal, angle: 360, duration: 3000, repeat: -1 });
    bus.emit('hud:toast', { text: t('run.bossDefeated') });
    getMusic()?.play(levelTrack(this.run.depth, this.reg.music.levels));
  }

  private currentBoss(): Boss | null {
    return (
      (this.enemies.getChildren().find((e) => e instanceof Boss && e.alive) as Boss | undefined) ??
      null
    );
  }

  /** Nejbližší průchozí tile (střed místnosti může být sloup). */
  private nearestFloor(from: Vec2): Vec2 {
    const grid = this.level.grid;
    for (let r = 0; r < 6; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (!grid.isSolid(from.x + dx, from.y + dy)) return { x: from.x + dx, y: from.y + dy };
        }
      }
    }
    return from;
  }

  private spawnWave(room: RoomRuntime): void {
    const T = this.bal.tileSize;
    const wave = room.waves[room.waveIndex++] ?? [];
    const minDist = this.bal.spawning.minDistanceTiles * T;

    for (const entry of wave) {
      const pt = this.pickSpawnPoint(room.layout, minDist);
      this.spawnEnemyAt(entry.id, entry.elite, pt, room.layout, this.bal.spawning.telegraph);
    }
  }

  /** Spawn s telegrafem: kroužek na zemi `telegraph` s předem, pak nepřítel. */
  private spawnEnemyAt(
    enemyId: string,
    elite: boolean,
    pt: Vec2,
    room: RoomInstance,
    telegraph: number,
    summonerId: number | null = null,
  ): void {
    this.pendingSpawns++;
    // Telegraf spawnu: kroužek na zemi `telegraph` s předem.
    const ring = this.add
      .image(pt.x, pt.y + 3, 'spawn_ring')
      .setDepth(pt.y - 1)
      .setScale(0.4);
    this.tweens.add({
      targets: ring,
      scale: 1.2,
      alpha: 0.4,
      duration: telegraph * 1000,
    });
    this.time.delayedCall(telegraph * 1000, () => {
      ring.destroy();
      this.pendingSpawns--;
      if (this.dead) return;
      const e = new Enemy(
        this,
        pt.x,
        pt.y,
        this.reg.enemy(enemyId),
        this.bal,
        this.aiRng,
        elite,
        enemyScaling(this.run.depth, this.bal.endless),
      );
      e.summonerId = summonerId;
      // Vlastnosti z hloubky (ne pro vyvolané pomocníky bossů a totemů).
      if (summonerId === null)
        this.giveAffixes(e, [
          ...new Set([...(e.def.affixes ?? []), ...rollAffixes(this.aiRng, this.run.depth, elite)]),
        ]);
      e.roomBounds = {
        x0: room.x0,
        y0: room.y0,
        x1: room.x0 + room.w - 1,
        y1: room.y0 + room.h - 1,
      };
      this.enemies.add(e);
      e.initBody();
      e.activate();
    });
  }

  // ------------------------------------------------------------------ AI nepřátel

  /** Tick všech živých nepřátel a provedení rozhodnutí jejich mozků. */
  private updateEnemies(dt: number, alive: Enemy[]): void {
    const T = this.bal.tileSize;
    const target = this.player.center;
    const vel = (this.player.body as Phaser.Physics.Arcade.Body).velocity;
    for (const e of alive) {
      const out = e.tick(dt, {
        target,
        targetVel: { x: vel.x, y: vel.y },
        grid: this.level.grid,
        los: this.level.grid.hasLineOfSight(
          { x: e.x / T, y: e.y / T },
          { x: target.x / T, y: target.y / T },
        ),
        separation: this.separation(e, alive),
      });
      if (out) this.applyBrainOutput(e, out);
    }
  }

  private applyBrainOutput(e: Enemy, out: BrainOutput): void {
    if (out.volley) {
      const dmg = out.volley.attack.damage + e.damageBonus;
      const sprite = out.volley.attack.sprite;
      for (const spec of out.volley.specs) {
        const fire = () => {
          if (e.alive && !this.dead) this.fireEnemyBullet(e.x, e.y, spec, dmg, sprite);
        };
        // Dávky a spirály mají zpoždění; když nepřítel mezitím umře, střela nevyletí.
        if (spec.delay > 0) this.time.delayedCall(spec.delay * 1000, fire);
        else fire();
      }
    }
    if (out.explode) this.explode(e);
    if (out.summon) this.summon(e);
  }

  fireEnemyBullet(
    x: number,
    y: number,
    spec: BulletSpec,
    damage: number,
    texture: string,
  ): EnemyProjectile | null {
    const b = this.enemyBullets.get(x, y) as EnemyProjectile | null;
    if (!b) return null; // pool je plný
    b.fire({
      x,
      y,
      angle: spec.angle,
      speed: spec.speed * this.bal.tileSize,
      damage,
      texture,
      lifetime: 6,
      split: spec.split,
    });
    return b;
  }

  /** Zátěžový test: N pomalých střel ve třech kruzích kolem hráče (tečně, ať chvíli vydrží). */
  stressTest(n: number): void {
    const T = this.bal.tileSize;
    const p = this.player.center;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 * 3;
      const r = (5 + (i % 3)) * T;
      this.fireEnemyBullet(
        p.x + Math.cos(a) * r,
        p.y + Math.sin(a) * r,
        { angle: a + Math.PI / 2, speed: 1, delay: 0 },
        0,
        'bullet_enemy',
      );
    }
  }

  /** Výbuch kamikadze: zraní hráče v radiusu, nepřítel zmizí (bez dropů). */
  private explode(e: Enemy): void {
    const ex = e.def.explode;
    if (!ex) return;
    const r = ex.radiusTiles * this.bal.tileSize;
    const blast = this.add.circle(e.x, e.y, r, 0xff8a2b, 0.6).setDepth(100_000);
    this.tweens.add({
      targets: blast,
      alpha: 0,
      scale: 1.2,
      duration: 250,
      onComplete: () => blast.destroy(),
    });
    this.trauma.add(0.35); // střední otřes
    bus.emit('explosion', { x: e.x, y: e.y });
    if (distance(this.player.center, e) <= r) this.hurtPlayer(ex.damage + e.damageBonus);
    this.hitPropsInRadius(e.x, e.y, r, 5);
    e.die();
  }

  // ------------------------------------------------------------------ vzhled místností a rekvizity

  /**
   * Ozdoby místností (deterministicky ze seedu): pochodně na zdech, bedny a sudy
   * u stěn bojových místností, v místnosti s bossem ornament na zemi a svíčky.
   */
  private decorate(): void {
    const T = this.bal.tileSize;
    const dc = this.bal.decor;
    const rng = new Rng(hashSeed(this.level.seed, RNG_STREAM.decor));
    const grid = this.level.grid;

    // Pochodně na lících zdí (zeď s podlahou pod sebou), s blikající září.
    for (const room of this.level.rooms) {
      for (let x = room.x0 + 1; x < room.x0 + room.w - 1; x++) {
        const y = room.y0;
        // Pochodně pravidelně po 5 dlaždicích (souměrně), občas jedna chybí.
        if (
          (x - room.x0) % 5 === 2 &&
          grid.get(x, y + 1) === Tile.Floor &&
          !rng.chance(dc.torchChance)
        )
          this.addLight((x + 0.5) * T, (y + 0.6) * T, 'torch');
      }
    }

    for (const room of this.level.rooms) {
      if (room.type === 'boss') {
        const c = { x: (room.center.x + 0.5) * T, y: (room.center.y + 0.5) * T };
        this.add.image(c.x, c.y, 'boss_rune').setDepth(1).setAlpha(0.85);
        for (let i = 0; i < dc.bossCandles; i++) {
          const a = (i / dc.bossCandles) * Math.PI * 2;
          this.addLight(c.x + Math.cos(a) * 4.2 * T, c.y + Math.sin(a) * 4.2 * T, 'candle');
        }
        continue;
      }
      if (room.type !== 'combat') continue;
      // Rekvizity jen na podlaze u stěn, mimo dveře (ať neblokují průchod).
      const doorTiles = room.doors.flatMap((d) => d.tiles);
      const spots: Vec2[] = [];
      for (let y = room.y0 + 1; y < room.y0 + room.h - 1; y++) {
        for (let x = room.x0 + 1; x < room.x0 + room.w - 1; x++) {
          if (grid.isSolid(x, y)) continue;
          const nearWall =
            grid.isSolid(x - 1, y) ||
            grid.isSolid(x + 1, y) ||
            grid.isSolid(x, y - 1) ||
            grid.isSolid(x, y + 1);
          const nearDoor = doorTiles.some((d) => Math.abs(d.x - x) + Math.abs(d.y - y) < 4);
          if (nearWall && !nearDoor) spots.push({ x, y });
        }
      }
      {
        for (let i = rng.int(1, 2); i > 0 && spots.length > 0; i--) {
          const s = spots.splice(rng.int(0, spots.length - 1), 1)[0]!;
          const y = (s.y + 0.5) * T;
          this.add.image((s.x + 0.5) * T, y, 'skulls').setDepth(y);
        }
      }
      const n = rng.int(dc.propsPerRoom[0], dc.propsPerRoom[1]);
      for (let i = 0; i < n && spots.length > 0; i++) {
        const spot = spots.splice(rng.int(0, spots.length - 1), 1)[0]!;
        const kind = rng.chance(dc.barrelChance) ? 'barrel' : 'crate';
        this.props.add(
          new Prop(
            this,
            (spot.x + 0.5) * T,
            (spot.y + 0.5) * T,
            kind,
            kind === 'barrel' ? dc.barrelHp : dc.crateHp,
          ),
        );
      }
    }
  }

  /** Pochodeň/svíčka s teplou září, která jemně bliká. */
  /** Kamenný oblouk za vírem portálu (vír se točí, oblouk stojí). */
  private addPortalArch(x: number, y: number): void {
    this.add.image(x, y - 3, 'portal_arch').setDepth(y - 7);
  }

  private addLight(x: number, y: number, kind: 'torch' | 'candle'): void {
    const w = this.run.world;
    this.add.image(x, y, kind === 'torch' ? `torch_${w}` : kind).setDepth(y);
    const glow = this.add
      .image(x, y - 2, 'glow')
      .setTint(kind === 'candle' ? GLOW_COLORS[0] : GLOW_COLORS[(w - 1) % GLOW_COLORS.length]!)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(2)
      .setScale(kind === 'torch' ? 1.4 : 0.8);
    this.tweens.add({
      targets: glow,
      alpha: 0.6,
      duration: 160 + ((x * 7 + y) % 120),
      yoyo: true,
      repeat: -1,
    });
  }

  private hitPropsInRadius(x: number, y: number, r: number, dmg: number): void {
    for (const pr of [...(this.props.getChildren() as Prop[])])
      if (distance(pr, { x, y }) <= r + 6) this.hitProp(pr, dmg);
  }

  /** Zásah rekvizity: bedna může pustit manu/mince, sud vybuchne. */
  private hitProp(pr: Prop, dmg: number): void {
    if (!pr.hit(dmg)) return;
    const dc = this.bal.decor;
    const rng = this.combatRng;
    if (pr.kind === 'wall') {
      // Popraskaná zeď tajné místnosti.
      this.fx.dust(pr.x, pr.y);
      this.fx.death(pr.x, pr.y, 0x8a8070, 10);
      this.trauma.add(0.15);
      if (!this.secretAnnounced) {
        this.secretAnnounced = true;
        bus.emit('hud:toast', { text: t('event.secret') });
        bus.emit('event:done', { kind: 'secret' });
        meta().achievements.secretsFound++;
        persistMeta();
        this.achievementSignal({ kind: 'secrets', total: meta().achievements.secretsFound });
      }
      return;
    }
    if (pr.kind === 'crate') {
      this.fx.spark(pr.x, pr.y, 6);
      if (rng.chance(dc.crateEnergyChance))
        this.loot.spawnPickup('energy', this.reg.loot.pickups.energyOrbAmount, pr.x, pr.y);
      if (rng.chance(dc.crateCoinChance)) this.loot.spawnPickup('coin', 1, pr.x, pr.y);
      sfx('hit');
      return;
    }
    // Výbušný sud: zraní nepřátele i hráče a může odpálit další sudy (řetězová reakce).
    const r = dc.barrelRadiusTiles * this.bal.tileSize;
    const blast = this.add.circle(pr.x, pr.y, r, 0xff7a2b, 0.6).setDepth(100_000);
    this.tweens.add({
      targets: blast,
      alpha: 0,
      scale: 1.2,
      duration: 250,
      onComplete: () => blast.destroy(),
    });
    this.trauma.add(0.35);
    bus.emit('explosion', { x: pr.x, y: pr.y });
    for (const e of this.aliveEnemies()) {
      if (distance(e, pr) <= r)
        this.damageEnemy(e, dc.barrelDamage, false, normalize({ x: e.x - pr.x, y: e.y - pr.y }), 3);
    }
    if (distance(this.player.center, pr) <= r) this.hurtPlayer(dc.barrelPlayerDamage);
    this.time.delayedCall(120, () => this.hitPropsInRadius(pr.x, pr.y, r, 99));
  }

  /** Totem vyvolá pomocníky kolem sebe (s limitem živých vyvolaných). */
  private summon(e: Enemy): void {
    const s = e.def.summon;
    const room = this.currentRoom?.layout;
    if (!s || !room) return;
    const T = this.bal.tileSize;
    const mine = this.aliveEnemies().filter((x) => x.summonerId === e.uid).length;
    const n = Math.min(s.count, s.maxAlive - mine);
    for (let i = 0; i < n; i++) {
      const a = this.aiRng.range(0, Math.PI * 2);
      const tx = Math.floor((e.x + Math.cos(a) * 1.5 * T) / T);
      const ty = Math.floor((e.y + Math.sin(a) * 1.5 * T) / T);
      const spot = this.nearestFloor({ x: tx, y: ty });
      this.spawnEnemyAt(
        s.enemyId,
        false,
        { x: (spot.x + 0.5) * T, y: (spot.y + 0.5) * T },
        room,
        0.4,
        e.uid,
      );
    }
  }

  /** Náhodná podlaha uvnitř místnosti, aspoň `minDist` px od hráče. */
  private pickSpawnPoint(room: RoomInstance, minDist: number): Vec2 {
    const T = this.bal.tileSize;
    const grid = this.level.grid;
    let fallback: Vec2 | null = null;
    for (let attempt = 0; attempt < 40; attempt++) {
      const tx = this.spawnRng.int(room.x0 + 2, room.x0 + room.w - 3);
      const ty = this.spawnRng.int(room.y0 + 2, room.y0 + room.h - 3);
      if (grid.isSolid(tx, ty)) continue;
      const p = { x: (tx + 0.5) * T, y: (ty + 0.5) * T };
      fallback ??= p;
      if (distance(p, this.player) >= minDist) return p;
    }
    return fallback ?? { x: (room.center.x + 0.5) * T, y: (room.center.y + 0.5) * T };
  }

  // ------------------------------------------------------------------ portál a přechod úrovní

  private checkPortal(): void {
    if (!this.portal || this.leaving) return;
    if (distance(this.player.center, this.portal) > this.bal.tileSize * 0.9) return;

    this.leaving = true;
    this.player.setVelocity(0, 0);
    bus.emit('level:completed', { world: this.run.world, level: this.run.level });

    const carry: RunState = {
      ...this.run,
      hp: this.player.health.current,
      energy: this.player.energy.current,
      weaponIds: this.player.weapons.ids,
      activeWeapon: this.player.weapons.activeSlot,
      gold: this.wallet.gold,
      statueId: this.statues.blessing?.def.id ?? null,
      shadowArmy: this.minions.map((m) => m.defId),
    };

    const nextState: RunState = { ...carry, depth: this.run.depth + 1 };

    this.tweens.add({ targets: this.player, scale: 0, angle: 360, duration: 400 });
    this.cameras.main.fadeOut(450, 20, 0, 40);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      // Po každém bossovi si hráč vybere posílení.
      if (this.info.isBoss) this.offerBuff(nextState);
      else this.scene.restart(nextState);
    });
  }

  /** Výběr 1 ze 3 buffů (overlay). Po výběru začne další úroveň. */
  private offerBuff(nextState: RunState): void {
    const choices = rollBuffChoices(
      new Rng(hashSeed(this.level.seed, RNG_STREAM.buffChoice)),
      this.reg.allBuffs(),
      this.run.buffIds,
      this.run.characterId,
      this.bal.run.buffChoices,
      this.bal.run.buffRarityWeights,
    );
    if (choices.length === 0) {
      this.scene.restart(nextState);
      return;
    }
    this.scene.launch('BuffSelect', {
      choices: choices.map((b) => b.id),
      title: t('run.bossDefeatedTitle', { level: this.label }),
      onPick: (id: string) => {
        const buff = this.reg.buff(id);
        const st: RunState = { ...nextState, buffIds: [...nextState.buffIds, id] };
        // Jednorázový efekt výběru (např. doplnit nově přidané HP). Ořízne se na max. v další úrovni.
        if (buff.onPick?.heal && st.hp !== null) st.hp += buff.onPick.heal;
        if (buff.onPick?.energy && st.energy !== null) st.energy += buff.onPick.energy;
        this.scene.stop('BuffSelect');
        this.scene.restart(st);
      },
    });
    this.scene.bringToTop('BuffSelect');
  }

  // ------------------------------------------------------------------ míření a střelba

  private updateAim(dt: number, input: InputState, alive: Enemy[]): void {
    const T = this.bal.tileSize;
    const origin = this.player.center;

    // Výběr cíle jen každých 100 ms – šetří výkon a zaměřovač je klidnější.
    this.retargetTimer -= dt;
    if (this.retargetTimer <= 0) {
      this.retargetTimer = this.bal.autoAim.retargetInterval;
      if (this.autoAim) {
        const target = selectTarget(
          origin,
          alive.map((e) => ({ id: e.uid, x: e.x, y: e.y })),
          this.targetId,
          { range: this.bal.autoAim.rangeTiles * T, hysteresis: this.bal.autoAim.hysteresis },
          (a, b) =>
            this.level.grid.hasLineOfSight({ x: a.x / T, y: a.y / T }, { x: b.x / T, y: b.y / T }),
        );
        this.targetId = target?.id ?? null;
      } else {
        this.targetId = null;
      }
    }

    // Priorita míření: cíl auto-aimu → myš → směr posledního pohybu.
    const target = this.currentTarget(alive);
    if (target) this.player.aimAngle = angleTo(origin, target);
    else if (input.aim) this.player.aimAngle = Math.atan2(input.aim.y, input.aim.x);
    else this.player.aimAngle = Math.atan2(this.player.lastMoveDir.y, this.player.lastMoveDir.x);
  }

  private currentTarget(alive: Enemy[] = this.aliveEnemies()): Enemy | null {
    if (this.targetId === null) return null;
    return alive.find((e) => e.uid === this.targetId) ?? null;
  }

  private tryFire(): void {
    const p = this.player;
    const weapon = p.weapons.active;
    if (!p.weapons.ready || p.rooted) return; // při meditaci neútočí
    // Pasiv Mága: hole stojí o 1 energii méně.
    const cost = Math.max(
      0,
      weapon.energyCost -
        (['staff', 'wand', 'tome'].includes(weapon.category) ? p.stats.get('staffDiscount') : 0),
    );
    if (!p.energy.tryConsume(cost)) {
      if (this.noEnergyCooldown <= 0) {
        spawnFloatingText(this, p.x, p.y - 14, t('run.lowEnergy'), '#ff8a8a');
        this.noEnergyCooldown = 1;
      }
      return;
    }

    if (weapon.melee) {
      this.slash(weapon);
    } else {
      this.fireWeapon(weapon, p.muzzle);
      p.kick();
      this.fx.muzzleFlash(p.muzzle.x, p.muzzle.y, p.aimAngle);
    }
    p.weapons.markFired(p.stats.get('fireRate'));
    bus.emit('weapon:fired', { weaponId: weapon.id, category: weapon.category });
    // Malý otřes u těžkých zbraní (brokovnice, odstřelovačky).
    if (weapon.category === 'shotgun') this.trauma.add(0.12);
    if (weapon.category === 'sniper') this.trauma.add(0.18);
    if (weapon.category === 'greatsword' || weapon.category === 'blunt') this.trauma.add(0.15);
  }

  private fireWeapon(weapon: WeaponDef, muzzle: Vec2): void {
    const p = this.player;
    const proj = weapon.projectile;
    if (!proj) return;
    const st = p.stats;
    const mods = {
      critBonus: st.get('crit'),
      accuracy: st.get('accuracy'),
      extraPellets: st.get('extraPellets'),
      damageBonus: st.get('damageBonus') + this.berserkBonus(),
    };
    const T = this.bal.tileSize;
    // Tomy: koule obíhající kolem hráče (rovnoměrně rozložené).
    if (weapon.orbit) {
      const o = weapon.orbit;
      const shot = computeShots(weapon, p.aimAngle, mods, this.combatRng)[0];
      if (!shot) return;
      for (let i = 0; i < o.count; i++) {
        this.firePlayerBullet({
          x: p.x,
          y: p.y,
          angle: 0,
          speedTiles: 0.01,
          lifetime: o.duration,
          damage: shot.damage,
          crit: shot.crit,
          pierce: 999,
          bounce: 0,
          knockback: weapon.knockback,
          texture: proj.sprite,
          element: weapon.element,
          orbit: {
            angle: p.aimAngle + (i / o.count) * Math.PI * 2,
            radius: o.radiusTiles * T,
            speed: o.angularSpeed,
          },
        });
      }
      return;
    }
    for (const shot of computeShots(weapon, p.aimAngle, mods, this.combatRng)) {
      this.firePlayerBullet({
        x: muzzle.x,
        y: muzzle.y,
        angle: shot.angle,
        speedTiles: proj.speed,
        lifetime: proj.lifetime,
        damage: shot.damage,
        crit: shot.crit,
        pierce: proj.pierce,
        bounce: proj.bounce,
        knockback: weapon.knockback,
        texture: proj.sprite,
        explosion: weapon.explosion,
        chain: weapon.chain,
        homing: weapon.homing,
        element: weapon.element,
        boomerangRange: weapon.boomerangTiles ? weapon.boomerangTiles * T : undefined,
        zap: weapon.zap
          ? {
              range: weapon.zap.rangeTiles * T,
              damage: weapon.zap.damage,
              interval: weapon.zap.interval,
            }
          : undefined,
        aura: weapon.aura
          ? {
              radius: weapon.aura.radiusTiles * T,
              damage: weapon.aura.damage,
              interval: weapon.aura.interval,
              pull: weapon.aura.pull,
            }
          : undefined,
      });
    }
  }

  /** Jedna hráčova střela z poolu (zbraně, věžičky, socha). */
  private firePlayerBullet(o: {
    x: number;
    y: number;
    angle: number;
    speedTiles: number;
    lifetime: number;
    damage: number;
    crit: boolean;
    pierce: number;
    bounce: number;
    knockback: number;
    texture: string;
    homing?: number | undefined;
    explosion?: { radiusTiles: number; damage: number } | undefined;
    chain?: { jumps: number; rangeTiles: number; damage: number } | undefined;
    boomerangRange?: number | undefined;
    orbit?: { angle: number; radius: number; speed: number } | undefined;
    zap?: { range: number; damage: number; interval: number } | undefined;
    aura?: { radius: number; damage: number; interval: number; pull: number } | undefined;
    element?: { type: ElementType; chance: number } | undefined;
  }): void {
    const b = this.bullets.get(o.x, o.y) as Projectile | null;
    if (!b) return; // pool je plný
    // Buffy, které platí pro všechny hráčovy střely (i věžičky a sochu): odraz, průraz kritů.
    const st = this.player.stats;
    b.fire({
      ...o,
      bounce: o.bounce + st.get('bounceBonus'),
      pierce: o.pierce + (o.crit ? st.get('critPierce') : 0),
      speed: o.speedTiles * this.bal.tileSize,
    });
  }

  // ------------------------------------------------------------------ skill, věžičky, sochy

  /** Most mezi čistou logikou skillu a scénou. */
  private createSkillContext(): SkillContext {
    const T = this.bal.tileSize;
    const st = () => this.player.stats;
    const dmg = (base: number) => base * st().get('skillDamageMul');
    return {
      moveDir: () => this.lastMove,
      aimDir: () => ({ x: Math.cos(this.player.aimAngle), y: Math.sin(this.player.aimAngle) }),
      setInvulnerable: (on) => {
        this.player.invulnerable = on;
        if (on) this.fx.dust(this.player.x, this.player.y + 6);
      },
      dash: (dir, tiles, time) => this.player.dash(dir, tiles * T, time),
      emitUsed: (id) => bus.emit('skill:used', { skillId: id }),
      setWhirlwind: (o) => {
        this.whirl?.g.destroy();
        this.whirl = o
          ? {
              radius: o.radiusTiles * T,
              damage: o.damage,
              interval: o.interval,
              timer: 0,
              angle: 0,
              g: this.add.graphics().setDepth(90_000),
            }
          : null;
      },
      chainLightning: (o) => {
        const first = this.nearestEnemy(this.player.center, 8 * T, true);
        if (!first) return;
        this.chainFrom(
          first,
          o.targets,
          o.rangeTiles,
          dmg(o.damage),
          o.stunSeconds,
          new Set(),
          this.player.center,
        );
      },
      setHolyShield: (on) => {
        this.player.holyShield = on;
        this.player.invulnerable = on;
        if (on) this.fx.death(this.player.x, this.player.y, 0xffd24a, 16);
      },
      groundSlam: (o) => {
        // Boží trest: kladivo do země, zlatá vlna kolem hráče, střely v dosahu zmizí.
        const p = this.player;
        const R = o.radiusTiles * T;
        p.swing(Math.PI);
        this.slamAt(undefined, { x: p.x, y: p.y }, R, Math.round(dmg(o.damage)), o.stunSeconds);
        for (const [delay, width] of [
          [0, 5],
          [90, 3],
        ] as const) {
          const ring = this.add
            .circle(p.x, p.y, R, 0xffd24a, 0)
            .setStrokeStyle(width, 0xffd24a, 0.95)
            .setDepth(80_000)
            .setScale(0.15);
          this.tweens.add({
            targets: ring,
            scale: 1,
            alpha: 0,
            delay,
            duration: 380,
            ease: 'Cubic.easeOut',
            onComplete: () => ring.destroy(),
          });
        }
        for (const b of this.enemyBullets.getChildren() as EnemyProjectile[]) {
          if (!b.active || distance(b, p) > R) continue;
          this.fx.spark(b.x, b.y, 2);
          b.release();
        }
        sfx('magic_boom');
        this.trauma.add(0.25);
      },
      strikeAround: (o) =>
        this.strike({
          reach: o.radiusTiles * T,
          arc: Math.PI * 2,
          damage: dmg(o.damage),
          critChance: st().get('crit'),
          knockback: 2,
          color: 0xffffff,
        }),
      raiseDead: (count) => this.raiseDead(count),
      releaseSouls: (o) => this.releaseSouls(dmg(o.damage), o.radiusTiles * T),
      setCultivating: (mps) => {
        this.cultivating?.g.destroy();
        this.cultivating =
          mps === null
            ? null
            : { manaPerSecond: mps, shieldAcc: 0, g: this.add.graphics().setDepth(5) };
        this.player.rooted = mps !== null;
      },
      warCry: (o) => this.warCry(o.radiusTiles * T, o.stunSeconds),
      throwAxe: (o) =>
        this.firePlayerBullet({
          x: this.player.x,
          y: this.player.y,
          angle: this.player.aimAngle,
          speedTiles: 13,
          lifetime: 3,
          damage: Math.round(dmg(o.damage) + this.berserkBonus()),
          crit: false,
          pierce: 99,
          bounce: 0,
          knockback: 2,
          texture: 'axe_proj',
          boomerangRange: o.rangeTiles * T,
        }),
    };
  }

  // ------------------------------------------------------------------ skilly postav

  /** Duše padlého: fialový obláček, ze kterého nekromant může povolat vojáka. */
  private leaveSoul(e: Enemy): void {
    const wisp = this.add.image(e.x, e.y, 'soul').setDepth(e.y).setAlpha(0.9);
    this.tweens.add({ targets: wisp, y: e.y - 3, duration: 600, yoyo: true, repeat: -1 });
    this.corpses.push({ x: e.x, y: e.y, defId: e.def.id, wisp, until: this.time.now + 15_000 });
  }

  private spawnMinion(defId: string, x: number, y: number): void {
    const m = new ShadowSoldier(this, x, y, defId);
    this.minionGroup.add(m);
    this.minions.push(m);
  }

  /** Povstaňte: nejčerstvější duše se promění ve vojáky (do limitu). */
  private raiseDead(count: number): void {
    const free = Math.max(0, Math.round(this.player.stats.get('maxMinions')) - this.minions.length);
    const n = Math.min(count, free);
    const fresh = this.corpses.sort((a, b) => b.until - a.until).slice(0, n);
    if (fresh.length === 0) {
      spawnFloatingText(
        this,
        this.player.x,
        this.player.y - 16,
        free === 0 ? t('run.armyFull') : t('run.noSouls'),
        '#b9a3ff',
      );
      return;
    }
    for (const c of fresh) {
      c.wisp.destroy();
      this.spawnMinion(c.defId, c.x, c.y);
    }
    this.corpses = this.corpses.filter((c) => !fresh.includes(c));
    this.fx.death(this.player.x, this.player.y, 0x8a5cff, 14);
  }

  /** Přenese vojáka stínem k hráči (na volnou podlahu kousek od něj). */
  private recallMinion(m: ShadowSoldier, index = this.minions.indexOf(m)): void {
    const T = this.bal.tileSize;
    const p = this.player;
    const n = Math.max(1, this.minions.length);
    const grid = this.level.grid;
    let to = { x: p.x, y: p.y };
    for (const r of [1.2, 0.8, 0.4]) {
      const a = (index / n) * Math.PI * 2;
      const cand = { x: p.x + Math.cos(a) * r * T, y: p.y + Math.sin(a) * r * T };
      if (!grid.isSolid(Math.floor(cand.x / T), Math.floor(cand.y / T))) {
        to = cand;
        break;
      }
    }
    this.fx.death(m.x, m.y, 0x8a5cff, 6);
    (m.body as Phaser.Physics.Arcade.Body).reset(to.x, to.y);
    this.fx.death(to.x, to.y, 0x8a5cff, 6);
    m.stuck = 0;
  }

  /** Propuštění duší: všichni vojáci vybuchnou. */
  private releaseSouls(damage: number, radius: number): void {
    if (this.minions.length === 0) return;
    for (const m of this.minions) {
      const blast = this.add.circle(m.x, m.y, radius, 0x6a3fb0, 0.5).setDepth(80_000);
      this.tweens.add({
        targets: blast,
        alpha: 0,
        scale: 1.2,
        duration: 260,
        onComplete: () => blast.destroy(),
      });
      for (const e of this.aliveEnemies()) {
        if (distance(e, m) <= radius + 4)
          this.damageEnemy(
            e,
            Math.round(damage),
            false,
            normalize({ x: e.x - m.x, y: e.y - m.y }),
            2,
          );
      }
      this.fx.death(m.x, m.y, 0x8a5cff, 10);
      m.destroy();
    }
    this.minions = [];
    sfx('magic_boom');
    this.trauma.add(0.2);
  }

  private updateMinions(dt: number): void {
    const now = this.time.now;
    for (const c of this.corpses) if (c.until < now) c.wisp.destroy();
    this.corpses = this.corpses.filter((c) => c.until >= now);
    const T = this.bal.tileSize;
    const dmg = Math.max(1, Math.round(3 * this.player.stats.get('minionDamageMul')));
    for (const m of this.minions) {
      // Zaseknutý (o zeď/dveře) nebo daleko od hráče → stínem se přenese k němu.
      if (m.stuck > 0.6 || distance(m, this.player) > 9 * T) this.recallMinion(m);
      const target = this.nearestEnemy(m, 8 * T);
      if (m.tick(dt, target, this.player.center, 4 * T) && target) {
        this.damageEnemy(
          target,
          dmg,
          false,
          normalize({ x: target.x - m.x, y: target.y - m.y }),
          1,
        );
      }
    }
  }

  /** Kultivace: meditace na místě – mana a štít se doplňují, kolem je modrá aura. */
  private updateCultivation(dt: number): void {
    const c = this.cultivating;
    if (!c) return;
    const p = this.player;
    p.energy.restore(c.manaPerSecond * dt);
    c.shieldAcc += dt;
    while (c.shieldAcc >= 1) {
      c.shieldAcc -= 1;
      p.shield.current = Math.min(p.shield.max, p.shield.current + 1);
    }
    const pulse = 10 + Math.sin(this.time.now / 120) * 2;
    c.g
      .clear()
      .lineStyle(1, 0x9fd3ff, 0.8)
      .strokeCircle(p.x, p.y + 4, pulse)
      .fillStyle(0x3e8ef7, 0.15)
      .fillCircle(p.x, p.y + 4, pulse);
  }

  /** Válečný pokřik: odhodí a omráčí nepřátele kolem, doplní štít. */
  private warCry(radius: number, stun: number): void {
    const p = this.player;
    const ring = this.add
      .circle(p.x, p.y, radius, 0xffffff, 0)
      .setStrokeStyle(3, 0xffc94d, 0.9)
      .setDepth(80_000)
      .setScale(0.2);
    this.tweens.add({
      targets: ring,
      scale: 1,
      alpha: 0,
      duration: 350,
      onComplete: () => ring.destroy(),
    });
    for (const e of this.aliveEnemies()) {
      const d = distance(e, p);
      if (d > radius) continue;
      e.stun(stun);
      this.damageEnemy(
        e,
        Math.max(1, Math.round(2 * p.stats.get('skillDamageMul'))),
        false,
        normalize({ x: e.x - p.x, y: e.y - p.y }),
        5,
      );
    }
    p.shield.current = p.shield.max;
    this.trauma.add(0.35);
    sfx('boss_roar');
  }

  // ------------------------------------------------------------------ zbraně na blízko a plošné poškození

  /**
   * Seknutí zbraní na blízko: zasáhne nepřátele v oblouku před hráčem a zničí
   * (s pasivem Odrážeč vrátí) nepřátelské střely v tom samém oblouku.
   */
  /** Viking Berserk: pod polovinou zdraví poškození navíc. */
  private berserkBonus(): number {
    return this.player.wounded ? this.player.stats.get('berserk') : 0;
  }

  /** Seknutí zbraní na blízko (oblouk a dosah z dat zbraně). */
  private slash(weapon: WeaponDef): void {
    const m = weapon.melee;
    if (!m) return;
    if (m.windup && m.windup > 0) {
      // Nápřah: krátký telegraf (zbraň se rozzáří), pak teprve úder.
      const p = this.player;
      const glow = this.add.circle(p.x, p.y, 10, 0xffe9a0, 0.35).setDepth(p.y + 1);
      this.tweens.add({
        targets: glow,
        scale: 2.2,
        alpha: 0,
        duration: m.windup * 1000,
        onComplete: () => glow.destroy(),
      });
      this.time.delayedCall(m.windup * 1000, () => {
        if (!this.dead) this.swing(weapon);
      });
      return;
    }
    this.swing(weapon);
  }

  /** Samotný úder zbraně na blízko (+ tlaková vlna velkého meče, úder tupé zbraně do země). */
  private swing(weapon: WeaponDef): void {
    const m = weapon.melee;
    if (!m) return;
    const st = this.player.stats;
    const T = this.bal.tileSize;
    const p = this.player;
    const meleeMul = st.get('meleeDamageMul');
    const bonus = st.get('damageBonus') + this.berserkBonus();
    if (m.wave) {
      this.firePlayerBullet({
        x: p.x,
        y: p.y,
        angle: p.aimAngle,
        speedTiles: m.wave.speed,
        lifetime: m.wave.lifetime,
        damage: Math.round((m.wave.damage + bonus) * meleeMul),
        crit: false,
        pierce: 999,
        bounce: 0,
        knockback: weapon.knockback,
        texture: 'wave',
        element: weapon.element,
      });
    }
    if (m.slam) {
      const reach = m.rangeTiles * T * 0.75;
      const at = { x: p.x + Math.cos(p.aimAngle) * reach, y: p.y + Math.sin(p.aimAngle) * reach };
      this.slamAt(
        weapon.element,
        at,
        m.slam.radiusTiles * T,
        Math.round((m.slam.damage + bonus) * meleeMul),
        m.slam.stun,
      );
      if (weapon.chain) {
        const first = this.nearestEnemy(at, m.slam.radiusTiles * T * 1.5);
        if (first)
          this.chainFrom(
            first,
            weapon.chain.jumps + 1,
            weapon.chain.rangeTiles,
            weapon.chain.damage,
            0,
            new Set(),
            at,
          );
      }
    }
    this.strike({
      reach: m.rangeTiles * this.bal.tileSize * st.get('meleeReach'),
      arc: Math.min(Math.PI * 2, ((m.arcDeg * Math.PI) / 180) * st.get('meleeReach')),
      damage:
        (weapon.damage + st.get('damageBonus') + this.berserkBonus()) * st.get('meleeDamageMul'),
      critChance: weapon.critChance + st.get('crit'),
      knockback: weapon.knockback,
      color: 0xffffff,
      element: weapon.element,
    });
  }

  // ------------------------------------------------------------------ elementy

  /** Zásah zbraní: element zbraně (krit = jistě) a elementové doplňky. */
  private applyHitElements(
    e: Enemy,
    el: { type: ElementType; chance: number } | null | undefined,
    crit: boolean,
  ): void {
    if (!e.alive) return;
    if (el && (crit || this.combatRng.chance(el.chance))) this.applyElement(e, el.type);
    for (const id of equippedIds(this.run.accessories)) {
      const a = this.reg.accessory(id).element;
      if (a && e.alive && this.combatRng.chance(a.chance)) this.applyElement(e, a.type);
    }
  }

  private applyElement(e: Enemy, type: ElementType): void {
    if (!e.alive || e.isInvulnerable) return;
    const isBoss = e instanceof Boss;
    e.statuses.burnDamage = 1 + Math.floor(this.run.depth / 6);
    const events = e.statuses.apply(type, {
      synergies: this.synergies,
      durationMul: isBoss ? 0.5 : 1,
      canFreeze: !isBoss,
    });
    const T = this.bal.tileSize;
    for (const ev of events) {
      if (ev.kind === 'freeze') {
        e.stun(ev.seconds);
        spawnFloatingText(this, e.x, e.y - 18, t('combo.frozen'), '#bfe8ff');
      } else if (ev.kind === 'arc') {
        this.chainFrom(
          e,
          ev.jumps + 1,
          3.5,
          2 + Math.floor(this.run.depth / 8),
          0,
          new Set([e.uid]),
          e,
        );
      } else {
        const depthBonus = Math.floor(this.run.depth / 4);
        const combos: Record<ComboKind, { r: number; dmg: number; color: number; text: UiKey }> = {
          toxicBlast: {
            r: 2.2,
            dmg: 4 + ev.power * 3 + depthBonus,
            color: 0x7dff4d,
            text: 'combo.toxicBlast',
          },
          shatter: { r: 1.6, dmg: 14 + depthBonus * 2, color: 0xbfe8ff, text: 'combo.shatter' },
          steam: { r: 1.8, dmg: 5 + depthBonus, color: 0xe8e8e8, text: 'combo.steam' },
        };
        const combo = combos[ev.combo];
        const R = combo.r * T;
        const blast = this.add.circle(e.x, e.y, R, combo.color, 0.5).setDepth(90_000);
        this.tweens.add({
          targets: blast,
          alpha: 0,
          scale: 1.3,
          duration: 300,
          onComplete: () => blast.destroy(),
        });
        spawnFloatingText(
          this,
          e.x,
          e.y - 22,
          t(combo.text),
          '#' + combo.color.toString(16).padStart(6, '0'),
        );
        this.trauma.add(0.2);
        sfx('magic_boom');
        bus.emit('element:combo', { combo: ev.combo });
        this.run.combos++;
        this.achievementSignal({ kind: 'combos', inRun: this.run.combos });
        for (const n of this.aliveEnemies())
          if (distance(n, e) <= R + 4)
            this.damageEnemy(n, combo.dmg, false, normalize({ x: n.x - e.x, y: n.y - e.y }), 2);
      }
    }
  }

  /** Hoření a jed (poškození v čase) + barevné tečky stavů nad nepřáteli. */
  private updateStatuses(dt: number): void {
    const g = this.statusG;
    g.clear();
    const colors: Record<ElementType, number> = {
      fire: 0xff7a2b,
      poison: 0x7dff4d,
      ice: 0x9fdcff,
      shock: 0xffe066,
    };
    for (const e of this.aliveEnemies()) {
      const d = e.statuses.tick(dt);
      const total = d.burn + d.poison;
      if (total > 0) this.damageEnemy(e, total, false, { x: 0, y: 0 }, 0);
      if (!e.alive) continue;
      const act = e.statuses.active;
      act.forEach((el, i) => {
        const x = e.x - (act.length - 1) * 3 + i * 6;
        g.fillStyle(colors[el], 0.95).fillCircle(x, e.y - e.height / 2 - 5, 2);
      });
      if (e.def.frontShield) {
        // Oblouk ukazuje, kam štít právě míří.
        g.lineStyle(2, 0xc3cad8, 0.9)
          .beginPath()
          .arc(e.x, e.y + 2, 15, e.shieldAngle - 0.8, e.shieldAngle + 0.8)
          .strokePath();
      }
      if (e.affixShield > 0)
        g.lineStyle(1.5, 0x6fb8ff, 0.9).strokeCircle(e.x, e.y, Math.max(e.width, e.height) * 0.65);
      if (e.affixes.length > 0) {
        const ac: Record<Affix, number> = {
          shielded: 0x6fb8ff,
          splitting: 0xc07bff,
          teleporting: 0x8affef,
          burning: 0xff7a2b,
        };
        e.affixes.forEach((a, i) =>
          g.fillStyle(ac[a]).fillRect(e.x - 6 + i * 8, e.y + e.height / 2 + 2, 5, 2),
        );
      }
      if (e.statuses.frozen > 0)
        g.lineStyle(1, 0xbfe8ff, 0.9).strokeRect(
          e.x - e.width / 2,
          e.y - e.height / 2,
          e.width,
          e.height,
        );
    }
  }

  /** Synergie: 2+ věci stejného elementu (zbraně v obou slotech + doplňky). */
  private refreshSynergies(announce: boolean): void {
    const els = [
      ...this.player.weapons.ids.map((id) => this.reg.weapon(id).element?.type),
      ...equippedIds(this.run.accessories).map((id) => this.reg.accessory(id).element?.type),
    ];
    const next = synergiesFrom(els);
    if (announce)
      for (const el of next)
        if (!this.synergies.has(el)) bus.emit('hud:toast', { text: t(`synergy.${el}`) });
    this.synergies = next;
  }

  /** Aktivní synergie (pro pauzu). */
  get activeSynergies(): ElementType[] {
    return [...this.synergies];
  }

  // ------------------------------------------------------------------ úspěchy

  private achievementSignal(sig: AchievementSignal): void {
    const ach = meta().achievements;
    const earned = evaluate(
      sig,
      ach,
      this.reg.allBosses().map((b) => b.id),
    );
    if (earned.length === 0) return;
    for (const id of earned) {
      ach.unlocked.push(id);
      const reward = achievement(id).reward;
      if (reward.gems) meta().gems += reward.gems;
      bus.emit('hud:toast', { text: t('ach.toast', { name: t(`ach.${id}.name` as UiKey) }) });
      sfx('crit');
    }
    applyUnlocks([...this.reg.allWeapons(), ...this.reg.allAccessories()], ach.unlocked);
    persistMeta();
  }

  // ------------------------------------------------------------------ speciální místnosti

  /** Událostní místnost: varianta podle seedu úrovně. */
  private setupEvent(room: RoomRuntime): void {
    const T = this.bal.tileSize;
    const L = room.layout;
    const c = { x: (L.center.x + 0.5) * T, y: (L.center.y + 0.5) * T };
    const rng = new Rng(hashSeed(this.level.seed, 77, L.id));
    const kind = (['altar', 'cursed', 'challenge', 'secret'] as const)[rng.int(0, 3)]!;
    const p = this.player;
    if (kind === 'altar') {
      // Krvavý oltář: obětuj zdraví za vzácnou (epickou) věc.
      const altar = this.add.image(c.x, c.y, 'altar').setDepth(c.y);
      const cost = 2;
      let used = false;
      this.loot.addInteractable({
        x: c.x,
        y: c.y,
        get available() {
          return !used;
        },
        prompt: () => ({
          text: t('event.altar', { n: cost }),
          color: p.health.current > cost ? '#ff6b6b' : '#777788',
        }),
        interact: () => {
          if (p.health.current <= cost) {
            spawnFloatingText(this, p.x, p.y - 14, t('event.lowHp'), '#ff6b6b');
            return;
          }
          used = true;
          p.health.current -= cost;
          this.fx.death(c.x, c.y, 0xb8203a, 20);
          altar.setTint(0x555555);
          if (rng.chance(0.5)) this.loot.rewardWeapon(c.x, c.y + 18, 'purple');
          else this.loot.rewardAccessory(c.x, c.y + 18, 'purple');
          this.emitHud();
          bus.emit('event:done', { kind: 'altar' });
        },
      });
    } else if (kind === 'cursed') {
      // Prokletá truhla: zbraň + doplněk jako od bosse, ale další místnost bude plná elit.
      const chest = this.add.image(c.x, c.y, 'chest_boss').setDepth(c.y).setTint(0x9b5cff);
      const aura = this.add.circle(c.x, c.y, 14, 0x6a3fb0, 0.25).setDepth(c.y - 1);
      this.tweens.add({
        targets: aura,
        scale: 1.4,
        alpha: 0.05,
        duration: 900,
        yoyo: true,
        repeat: -1,
      });
      let opened = false;
      this.loot.addInteractable({
        x: c.x,
        y: c.y,
        get available() {
          return !opened;
        },
        prompt: () => ({ text: t('event.cursed'), color: '#c07bff' }),
        interact: () => {
          opened = true;
          chest.setTexture('chest_boss_open');
          aura.destroy();
          this.curse = true;
          this.loot.rewardWeapon(c.x - 10, c.y + 18, 'purple');
          this.loot.rewardAccessory(c.x + 10, c.y + 18, 'blue');
          bus.emit('hud:toast', { text: t('event.curseToast') });
          bus.emit('event:done', { kind: 'cursed' });
        },
      });
    } else if (kind === 'challenge') {
      // Výzva: silné vlny v zamčené místnosti → legendární zbraň.
      const stone = this.add.image(c.x, c.y, 'challenge_stone').setDepth(c.y);
      let started = false;
      this.loot.addInteractable({
        x: c.x,
        y: c.y,
        get available() {
          return !started;
        },
        prompt: () => ({ text: t('event.challenge'), color: '#ffb347' }),
        interact: () => {
          started = true;
          stone.setTint(0x555555);
          room.challenge = true;
          bus.emit('hud:toast', { text: t('event.challengeStart') });
          // Hráč stojí u kamene uprostřed – boj začne hned.
          this.startCombat(room);
        },
      });
    } else {
      // Tajná místnost: vchod zatarasí popraskaná zeď, uvnitř truhla se zbraní a zlato.
      for (const tile of L.doors.flatMap((d) => d.tiles)) {
        this.props.add(
          new Prop(this, (tile.x + 0.5) * T, (tile.y + 0.5) * T, 'wall', 6 + this.run.depth),
        );
      }
      this.loot.spawnChest('weapon', c.x, c.y);
      for (let i = 0; i < 8; i++) this.loot.spawnPickup('coin', 1, c.x, c.y + 10);
    }
  }

  // ------------------------------------------------------------------ vlastnosti nepřátel

  private giveAffixes(e: Enemy, affixes: Affix[]): void {
    e.affixes = affixes;
    if (affixes.includes('shielded')) e.affixShield = Math.round(e.health.max * 0.6);
    e.affixTimer = 2 + this.aiRng.range(0, 2);
    if (affixes.length > 0) {
      const names = affixes.map((a) => t(`affix.${a}`)).join(' · ');
      spawnFloatingText(this, e.x, e.y - 18, names, '#ffb0e0');
    }
  }

  /** Teleport a ohnivá stopa; ohnivé louže pálí hráče. */
  private updateAffixes(dt: number): void {
    const T = this.bal.tileSize;
    const p = this.player;
    for (const e of this.aliveEnemies()) {
      if (e.affixes.length === 0 || e.brain.fsm.state === 'stunned') continue;
      e.affixTimer -= dt;
      if (e.affixTimer > 0) continue;
      if (e.affixes.includes('teleporting')) {
        // Objeví se 3–5 tilů od hráče (na podlaze v místnosti), s fialovým zábleskem.
        e.affixTimer = 4;
        const a = this.aiRng.range(0, Math.PI * 2);
        const d = this.aiRng.range(3, 5) * T;
        const to = { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d };
        const tile = { x: Math.floor(to.x / T), y: Math.floor(to.y / T) };
        const b = e.roomBounds;
        if (
          !this.level.grid.isSolid(tile.x, tile.y) &&
          (!b || (tile.x > b.x0 && tile.x < b.x1 && tile.y > b.y0 && tile.y < b.y1))
        ) {
          this.fx.death(e.x, e.y, 0x8affef, 8);
          (e.body as Phaser.Physics.Arcade.Body).reset(to.x, to.y);
          this.fx.death(to.x, to.y, 0x8affef, 8);
        }
      } else if (e.affixes.includes('burning')) {
        e.affixTimer = 0.6;
        const puddle = this.add
          .image(e.x, e.y + 4, 'fire_puddle')
          .setDepth(3)
          .setAlpha(0.85);
        this.firePuddles.push({ x: e.x, y: e.y + 4, until: this.time.now + 3000, img: puddle });
      } else {
        e.affixTimer = 99;
      }
    }
    const now = this.time.now;
    for (const f of this.firePuddles) {
      if (f.until < now) f.img.destroy();
      else if (distance(p.center, f) < 7) this.hurtPlayer(1);
    }
    this.firePuddles = this.firePuddles.filter((f) => f.until >= now);
  }

  /** Úder do země: plošné poškození, omráčení, prach a otřes. */
  private slamAt(
    element: { type: ElementType; chance: number } | undefined,
    at: Vec2,
    radius: number,
    damage: number,
    stun: number,
  ): void {
    const ring = this.add.circle(at.x, at.y, radius, 0xd9c8a0, 0.35).setDepth(at.y + 2);
    this.tweens.add({
      targets: ring,
      alpha: 0,
      scale: 1.2,
      duration: 260,
      onComplete: () => ring.destroy(),
    });
    this.fx.dust(at.x, at.y);
    this.trauma.add(0.3);
    for (const e of this.aliveEnemies()) {
      if (distance(e, at) > radius + 4) continue;
      if (stun > 0) e.stun(stun);
      this.damageEnemy(e, damage, false, normalize({ x: e.x - at.x, y: e.y - at.y }), 3);
      this.applyHitElements(e, element, false);
    }
    this.hitPropsInRadius(at.x, at.y, radius, damage);
  }

  /**
   * Úder v oblouku před hráčem (meč, Boží trest, sek kolem sebe): zasáhne nepřátele
   * v oblouku a nepřátelské střely v něm zničí (s pasivem Odrážeč je vrátí zpět).
   */
  private strike(o: {
    element?: { type: ElementType; chance: number } | undefined;
    reach: number;
    arc: number;
    damage: number;
    critChance: number;
    knockback: number;
    stun?: number;
    color: number;
  }): void {
    const p = this.player;
    const st = p.stats;
    const c = p.center;
    const aim = p.aimAngle;
    const inArc = (x: number, y: number, extra = 0) =>
      distance(c, { x, y }) <= o.reach + extra &&
      (o.arc >= Math.PI * 2 ||
        Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(y - c.y, x - c.x) - aim)) <= o.arc / 2);

    for (const e of this.aliveEnemies()) {
      if (!inArc(e.x, e.y, 6)) continue;
      const crit = this.combatRng.chance(o.critChance / 100);
      const dmg = Math.max(1, Math.round(o.damage * (crit ? 2 : 1)));
      if (o.stun) e.stun(o.stun);
      this.damageEnemy(e, dmg, crit, normalize({ x: e.x - c.x, y: e.y - c.y }), o.knockback);
      this.applyHitElements(e, o.element, crit);
    }

    for (const pr of this.props.getChildren() as Prop[])
      if (inArc(pr.x, pr.y, 4)) this.hitProp(pr, o.damage);

    const reflect = st.get('meleeReflect') > 0;
    let deflected = 0;
    for (const b of this.enemyBullets.getChildren() as EnemyProjectile[]) {
      if (!b.active || !inArc(b.x, b.y)) continue;
      deflected++;
      if (reflect) {
        const v = (b.body as Phaser.Physics.Arcade.Body).velocity;
        this.firePlayerBullet({
          x: b.x,
          y: b.y,
          angle: Math.atan2(-v.y, -v.x),
          speedTiles: 12,
          lifetime: 1,
          damage: Math.max(2, b.damage * 2),
          crit: false,
          pierce: 0,
          bounce: 0,
          knockback: 1,
          texture: 'bullet_player',
        });
      }
      this.fx.spark(b.x, b.y, 3);
      b.release();
    }
    if (deflected > 0) sfx('deflect');
    p.swing(Math.min(o.arc, Math.PI * 2));
    this.drawSlash(c, aim, o.arc, o.reach, o.color);
  }

  private drawSlash(o: Vec2, aim: number, arc: number, reach: number, color = 0xffffff): void {
    const g = this.slashG;
    this.tweens.killTweensOf(g);
    g.clear().setAlpha(1);
    g.fillStyle(color, 0.22);
    g.slice(o.x, o.y, reach, aim - arc / 2, aim + arc / 2, false).fillPath();
    g.lineStyle(2, color, 0.85);
    g.beginPath()
      .arc(o.x, o.y, reach, aim - arc / 2, aim + arc / 2, false)
      .strokePath();
    this.tweens.add({ targets: g, alpha: 0, duration: 140 });
  }

  /** Výbuch (hole Mága): poškodí všechny nepřátele v poloměru. */
  private explodeAoe(
    x: number,
    y: number,
    radiusTiles: number,
    damage: number,
    crit: boolean,
  ): void {
    const st = this.player.stats;
    const r = radiusTiles * this.bal.tileSize * st.get('aoeRadiusMul');
    const dmg = Math.max(1, Math.round(damage * st.get('aoeDamageMul') * (crit ? 2 : 1)));
    this.hitPropsInRadius(x, y, r, dmg);
    const blast = this.add.circle(x, y, r, 0x9b6bff, 0.45).setDepth(80_000);
    this.tweens.add({
      targets: blast,
      alpha: 0,
      scale: 1.15,
      duration: 220,
      onComplete: () => blast.destroy(),
    });
    sfx('magic_boom');
    for (const e of this.aliveEnemies()) {
      if (distance(e, { x, y }) <= r + 4)
        this.damageEnemy(e, dmg, crit, normalize({ x: e.x - x, y: e.y - y }), 0.5);
    }
  }

  /** Řetězový blesk: zasáhne cíl a přeskočí na nejbližší dosud nezasažené nepřátele. */
  private chainFrom(
    start: Enemy,
    targets: number,
    rangeTiles: number,
    damage: number,
    stun: number,
    hit: Set<number>,
    from: Vec2,
  ): void {
    const range = rangeTiles * this.bal.tileSize;
    const dmg = Math.max(1, Math.round(damage * this.player.stats.get('aoeDamageMul')));
    let cur: Enemy | null = start;
    let prev = from;
    const g = this.add.graphics().setDepth(90_000);
    while (cur && hit.size < targets) {
      hit.add(cur.uid);
      this.drawBolt(g, prev, cur);
      if (stun > 0) cur.stun(stun);
      prev = { x: cur.x, y: cur.y };
      this.damageEnemy(cur, dmg, false, { x: 0, y: 0 }, 0);
      let next: Enemy | null = null;
      let best = range;
      for (const e of this.aliveEnemies()) {
        if (hit.has(e.uid)) continue;
        const d = distance(prev, e);
        if (d <= best) {
          best = d;
          next = e;
        }
      }
      cur = next;
    }
    sfx('zap');
    this.tweens.add({ targets: g, alpha: 0, duration: 260, onComplete: () => g.destroy() });
  }

  /** Obíhající koule tomů, blesková koule a černá díra. */
  private updateSpecialBullet(b: Projectile, dt: number): void {
    if (b.orbit) {
      const o = b.orbit;
      o.angle += o.speed * dt;
      (b.body as Phaser.Physics.Arcade.Body).reset(
        this.player.x + Math.cos(o.angle) * o.radius,
        this.player.y + Math.sin(o.angle) * o.radius,
      );
      b.setRotation(o.angle);
      // Stejného nepřítele smí zasáhnout znovu po 0,5 s.
      b.rehit -= dt;
      if (b.rehit <= 0) {
        b.hitIds.clear();
        b.rehit = 0.5;
      }
    }
    if (b.zap) {
      const z = b.zap;
      z.timer -= dt;
      if (z.timer <= 0) {
        z.timer = z.interval;
        const target = this.nearestEnemy(b, z.range);
        if (target) {
          const g = this.add.graphics().setDepth(90_000);
          this.drawBolt(g, { x: b.x, y: b.y }, target);
          this.tweens.add({ targets: g, alpha: 0, duration: 180, onComplete: () => g.destroy() });
          const dmg = Math.max(1, Math.round(z.damage * this.player.stats.get('aoeDamageMul')));
          this.damageEnemy(target, dmg, false, { x: 0, y: 0 }, 0);
          sfx('zap');
        }
      }
    }
    if (b.aura) {
      const a = b.aura;
      b.rotation += dt * 6;
      b.setScale(1 + Math.sin(this.time.now / 90) * 0.15);
      // Přitahování (bossové se nehnou).
      for (const e of this.aliveEnemies()) {
        if (e instanceof Boss) continue;
        const d = distance(e, b);
        if (d > a.radius || d < 4 || a.pull <= 0) continue;
        const body = e.body as Phaser.Physics.Arcade.Body;
        body.position.x += ((b.x - e.x) / d) * a.pull * dt;
        body.position.y += ((b.y - e.y) / d) * a.pull * dt;
      }
      a.timer -= dt;
      if (a.timer <= 0) {
        a.timer = a.interval;
        const dmg = Math.max(1, Math.round(a.damage * this.player.stats.get('aoeDamageMul')));
        for (const e of this.aliveEnemies())
          if (distance(e, b) <= a.radius) this.damageEnemy(e, dmg, false, { x: 0, y: 0 }, 0);
        const ring = this.add.circle(b.x, b.y, a.radius, 0x5a2a9a, 0.18).setDepth(2);
        this.tweens.add({
          targets: ring,
          alpha: 0,
          scale: 0.3,
          duration: 220,
          onComplete: () => ring.destroy(),
        });
      }
    }
  }

  /** Klikatá čára blesku mezi dvěma body. */
  private drawBolt(g: Phaser.GameObjects.Graphics, a: Vec2, b: Vec2): void {
    const steps = 6;
    g.lineStyle(3, 0x8a5cff, 0.5);
    const pts: Vec2[] = [a];
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      pts.push({
        x: a.x + (b.x - a.x) * t + this.combatRng.range(-4, 4),
        y: a.y + (b.y - a.y) * t + this.combatRng.range(-4, 4),
      });
    }
    pts.push(b);
    for (const [w, c] of [
      [3, 0x8a5cff],
      [1, 0xe2d4ff],
    ] as const) {
      g.lineStyle(w, c, 1);
      g.beginPath().moveTo(pts[0]!.x, pts[0]!.y);
      for (const p of pts.slice(1)) g.lineTo(p.x, p.y);
      g.strokePath();
    }
  }

  /** Vichřice: každých `interval` s zraní vše v kruhu a zničí střely v dosahu. */
  private updateWhirlwind(dt: number): void {
    const w = this.whirl;
    if (!w) return;
    const p = this.player.center;
    w.angle += dt * 18;
    w.timer -= dt;
    w.g.clear();
    w.g.lineStyle(2, 0xffffff, 0.7).strokeCircle(p.x, p.y, w.radius);
    for (let i = 0; i < 3; i++) {
      const a = w.angle + (i * Math.PI * 2) / 3;
      w.g
        .lineStyle(3, 0xd8dde6, 0.9)
        .lineBetween(p.x, p.y, p.x + Math.cos(a) * w.radius, p.y + Math.sin(a) * w.radius);
    }
    this.player.swing(Math.PI * 2);
    for (const b of this.enemyBullets.getChildren() as EnemyProjectile[]) {
      if (b.active && distance(b, p) <= w.radius) {
        this.fx.spark(b.x, b.y, 2);
        b.release();
      }
    }
    if (w.timer > 0) return;
    w.timer = w.interval;
    sfx('slash');
    const dmg = Math.max(1, Math.round(w.damage * this.player.stats.get('meleeDamageMul')));
    for (const e of this.aliveEnemies()) {
      if (distance(e, p) <= w.radius + 6)
        this.damageEnemy(e, dmg, false, normalize({ x: e.x - p.x, y: e.y - p.y }), 1.5);
    }
  }

  /**
   * Jediné místo, kde hráč zraňuje nepřítele (střely, meč, výbuchy, blesky):
   * čísla poškození, KRIT!, otřes, události a zabití.
   */
  private damageEnemy(e: Enemy, dmg: number, crit: boolean, dir: Vec2, knockback: number): void {
    if (!e.alive) return;
    if (e.isInvulnerable) {
      e.takeHit(0, { x: 0, y: 0 }, 0);
      return;
    }
    if (e.blocks(dir)) {
      dmg = Math.max(1, Math.round(dmg * 0.15));
      knockback = 0;
      crit = false;
      spawnFloatingText(this, e.x, e.y - 18, t('run.blocked'), '#c3cad8');
      this.fx.spark(e.x - dir.x * 10, e.y - dir.y * 10, 4);
      sfx('deflect');
    }
    const died = e.takeHit(dmg, dir, knockback);
    const mode = meta().settings.damageNumbers;
    if (mode !== 'off') {
      if (mode === 'cumulative') {
        const sum = this.cumulative.add(e.uid, dmg, crit, this.time.now / 1000);
        spawnDamageNumber(this, e.x, e.y, sum.total, sum.crit, e.uid);
      } else {
        spawnDamageNumber(this, e.x, e.y, dmg, crit);
      }
      if (crit) spawnFloatingText(this, e.x, e.y - 20, t('run.crit'), '#ffe14d');
    }
    if (crit) {
      this.trauma.add(0.08);
      if (dmg >= 10) this.hitStop = 0.04; // krit z těžké zbraně
    }
    bus.emit('damage:dealt', { targetId: e.uid, amount: dmg, crit, x: e.x, y: e.y });
    if (died) this.onEnemyKilled(e);
  }

  private deployTurret(o: AllyTurretOptions, fromStatue: boolean, max = Infinity): void {
    const p = this.player;
    // Limit platí jen pro Mechanikovy věžičky – nejstarší zmizí.
    const own = this.turrets.filter((t) => !t.fromStatue);
    if (!fromStatue && own.length >= max) {
      const oldest = own[0]!;
      oldest.destroy();
      this.turrets = this.turrets.filter((t) => t !== oldest);
    }
    const dir = Math.cos(p.aimAngle) >= 0 ? 1 : -1;
    this.turrets.push(new AllyTurret(this, p.x + dir * 12, p.y + 4, o, fromStatue));
  }

  private updateTurrets(dt: number): void {
    const T = this.bal.tileSize;
    this.turrets = this.turrets.filter((t) => {
      const alive = t.tick(
        dt,
        (from, range) => this.nearestEnemy(from, range, true),
        (x, y, angle, damage) =>
          this.firePlayerBullet({
            x,
            y,
            angle,
            speedTiles: 16,
            lifetime: 0.8,
            damage,
            crit: false,
            pierce: 0,
            bounce: 0,
            knockback: 0.5,
            texture: 'pellet',
          }),
        T,
      );
      if (!alive) t.destroy();
      return alive;
    });
  }

  /** Socha plamene: kruh samonaváděcích ohnivých střel kolem hráče. */
  private fireHomingVolley(count: number, damage: number, speedTiles: number): void {
    const p = this.player;
    for (let i = 0; i < count; i++) {
      this.firePlayerBullet({
        x: p.x,
        y: p.y,
        angle: (i / count) * Math.PI * 2,
        speedTiles,
        lifetime: 2,
        damage,
        crit: false,
        pierce: 0,
        bounce: 0,
        knockback: 1,
        texture: 'orb_fire',
        homing: 6,
      });
    }
  }

  /** Nejbližší živý nepřítel v dosahu (volitelně jen s výhledem). */
  private nearestEnemy(from: Vec2, range: number, needLos = false): Enemy | null {
    const T = this.bal.tileSize;
    let best: Enemy | null = null;
    let bestD = range;
    for (const e of this.aliveEnemies()) {
      const d = distance(from, e);
      if (d > bestD) continue;
      if (
        needLos &&
        !this.level.grid.hasLineOfSight(
          { x: from.x / T, y: from.y / T },
          { x: e.x / T, y: e.y / T },
        )
      )
        continue;
      best = e;
      bestD = d;
    }
    return best;
  }

  private onBulletHitEnemy(b: Projectile, e: Enemy): void {
    if (!b.active || !e.alive || b.hitIds.has(e.uid)) return;
    if (e.isInvulnerable) {
      // Nezranitelný boss: střela se jen rozbije (a boss ukáže „NEZRANITELNÝ“).
      e.takeHit(0, { x: 0, y: 0 }, 0);
      this.spark(b.x, b.y);
      b.release();
      return;
    }
    b.hitIds.add(e.uid);
    const body = b.body as Phaser.Physics.Arcade.Body;
    const dir = normalize({ x: body.velocity.x, y: body.velocity.y });
    const { x, y } = b;
    this.damageEnemy(e, b.damage, b.crit, dir, b.knockback);
    this.applyHitElements(e, b.element, b.crit);
    // Plošné efekty hole: výbuch v místě zásahu, nebo řetězový blesk dál.
    if (b.explosion) this.explodeAoe(x, y, b.explosion.radiusTiles, b.explosion.damage, b.crit);
    if (b.chain)
      this.chainFrom(
        e,
        b.chain.jumps + 1,
        b.chain.rangeTiles,
        b.chain.damage,
        0,
        new Set([e.uid]),
        { x, y },
      );

    if (b.pierceLeft > 0) b.pierceLeft--;
    else b.release();
  }

  private onEnemyKilled(e: Enemy): void {
    this.run.kills++;
    this.fx.death(
      e.x,
      e.y,
      Phaser.Display.Color.HexStringToColor(e.def.placeholderColor).color,
      e instanceof Boss ? 40 : 12,
    );
    if (e.elite || e instanceof Boss) this.hitStop = 0.05; // hit-stop jen u elit a bosse
    this.dropMaterials(e);
    bus.emit('enemy:killed', { enemyId: e.uid, defId: e.def.id, x: e.x, y: e.y });
    this.loot.dropFromEnemy(e);
    for (const sk of this.skills) sk.onKill();
    if (e instanceof Boss) {
      const ach = meta().achievements;
      if (!ach.bossesDefeated.includes(e.bossDef.id)) ach.bossesDefeated.push(e.bossDef.id);
      persistMeta();
      this.achievementSignal({ kind: 'bossKilled', bossId: e.bossDef.id, hitless: !this.bossHit });
    }
    this.achievementSignal({ kind: 'kills', total: meta().stats.kills + this.run.kills });
    // Krvavý prsten: 8% šance vyléčit 1 zdraví za zabití.
    if (this.accessoryEffect('vampire') && this.combatRng.chance(0.08)) {
      this.player.health.heal(1);
      spawnFloatingText(this, this.player.x, this.player.y - 14, t('run.hp', { n: 1 }), '#ff8a8a');
    }
    // Pasiv nekromanta / buffy: mana za zabití.
    const mana = this.player.stats.get('manaOnKill');
    if (mana > 0) this.player.energy.restore(mana);
    // Dělící se nepřítel: po smrti z něj vylezou dva roztoči.
    if (e.affixes.includes('splitting')) {
      const room = this.rooms.find((r) => r.state === 'active')?.layout;
      if (room)
        for (let i = 0; i < 2; i++)
          this.spawnEnemyAt(
            'crypt_mite',
            false,
            { x: e.x + (i ? 8 : -8), y: e.y },
            room,
            0.3,
            e.uid,
          );
    }
    // Synergie ohně: hořící nepřítel při smrti zapálí sousedy.
    if (this.synergies.has('fire') && e.statuses.burn > 0) {
      const R = 2 * this.bal.tileSize;
      for (const n of this.aliveEnemies()) if (distance(n, e) <= R) this.applyElement(n, 'fire');
    }
    // Duše padlého (ne bosse) chvíli zůstane – nekromant ji může povolat.
    if (!(e instanceof Boss) && this.player.stats.get('maxMinions') > 0) this.leaveSoul(e);
    if (this.targetId === e.uid) this.retargetTimer = 0; // hned najdi nový cíl
  }

  /** Vzácné materiály pro kovárnu; boss dá jistou dávku a gemy. */
  private dropMaterials(e: Enemy): void {
    const m = this.bal.meta;
    const rng = this.combatRng;
    if (e instanceof Boss) {
      this.run.bossesKilled++;
      for (const id of ['iron', 'wood', 'shard'] as const) {
        for (let i = 0; i < m.bossMaterials[id]; i++)
          this.loot.spawnPickup('material', 1, e.x, e.y, null, id);
      }
      spawnFloatingText(this, e.x, e.y - 24, t('run.gems', { n: m.gemsPerBoss }), '#9fe3ff');
      return;
    }
    for (const id of ['iron', 'wood', 'shard'] as const) {
      if (rng.chance(m.materialDropChance[id]))
        this.loot.spawnPickup('material', 1, e.x, e.y, null, id);
    }
  }

  // ------------------------------------------------------------------ poškození hráče

  private hurtPlayer(damage: number): void {
    const hadShield = this.player.shield.current > 0;
    const r = applyHitToPlayer(this.player, damage, this.bal.player.iFrames);
    if (hadShield && this.player.shield.current === 0) bus.emit('shield:broken', {});
    if (r.ignored) return;
    this.bossHit = true;
    bus.emit('player:hit', { damage, shieldAbsorbed: r.shieldAbsorbed, hpLost: r.hpLost });
    // Trny (prsten/amulet): zásah poraní nepřátele kolem hráče.
    if (this.accessoryEffect('thorns')) {
      const p = this.player;
      const R = 2.5 * this.bal.tileSize;
      const ring = this.add
        .circle(p.x, p.y, R, 0x7dff9a, 0)
        .setStrokeStyle(2, 0x7dff9a, 0.8)
        .setDepth(80_000);
      this.tweens.add({
        targets: ring,
        alpha: 0,
        scale: 1.2,
        duration: 250,
        onComplete: () => ring.destroy(),
      });
      for (const e of this.aliveEnemies())
        if (distance(e, p) <= R)
          this.damageEnemy(
            e,
            Math.round(4 + this.run.depth / 5),
            false,
            normalize({ x: e.x - p.x, y: e.y - p.y }),
            2,
          );
    }
    this.trauma.add(0.5); // velký otřes při zásahu hráče
    if (r.died) this.onPlayerDeath();
  }

  /**
   * Úskok (Shift): krátký rychlý přesun ve směru pohybu (bez pohybu ve směru
   * míření) s chvilkou nezranitelnosti. Funguje pro všechny postavy.
   */
  private tryRoll(move: Vec2): void {
    const p = this.player;
    if (this.rollCooldown > 0 || p.rooted || p.dashing || this.dead) return;
    const cfg = this.bal.player;
    const dir =
      move.x !== 0 || move.y !== 0
        ? normalize(move)
        : { x: Math.cos(p.aimAngle), y: Math.sin(p.aimAngle) };
    p.dash(dir, cfg.rollDistanceTiles * this.bal.tileSize, cfg.rollTime);
    p.iFrames = Math.max(p.iFrames, cfg.rollIFrames);
    this.rollCooldown = cfg.rollCooldown;
    this.fx.dust(p.x, p.y + 6);
    this.tweens.add({
      targets: p,
      angle: dir.x < 0 ? -360 : 360,
      duration: cfg.rollTime * 1000,
      onComplete: () => p.setAngle(0),
    });
    bus.emit('player:rolled', {});
  }

  /** Statistiky z doplňků: smaž staré a přidej podle aktuálně nasazených. */
  private applyAccessoryStats(): void {
    const st = this.player.stats;
    for (const id of this.reg.allAccessories().map((a) => a.id)) st.removeBySource(`acc:${id}`);
    for (const id of equippedIds(this.run.accessories)) {
      for (const m of this.reg.accessory(id).modifiers)
        st.addModifier({ ...m, source: `acc:${id}` });
    }
    this.player.recalculateVitals();
  }

  private accessoryEffect(effect: 'thorns' | 'phoenix' | 'vampire') {
    return hasEffect(this.run.accessories, effect, (id) => this.reg.accessory(id));
  }

  private onPlayerDeath(): void {
    // Fénixův amulet: jednou za běh vrátí hráče do boje s polovinou zdraví (a shoří).
    const phoenix = this.accessoryEffect('phoenix');
    if (phoenix) {
      this.run.accessories = removeAccessory(this.run.accessories, phoenix.id);
      this.applyAccessoryStats();
      const p = this.player;
      p.health.current = Math.max(1, Math.ceil(p.health.max / 2));
      p.iFrames = 2;
      this.fx.death(p.x, p.y, 0xff9b3d, 30);
      this.explodeAoe(p.x, p.y, 2.5, 6, false);
      bus.emit('hud:toast', { text: t('run.phoenix') });
      this.emitHud();
      return;
    }
    this.dead = true;
    this.player.setVelocity(0, 0).setTint(0x555555).setAlpha(1);
    this.physics.pause();
    bus.emit('player:died', { kills: this.run.kills, levelLabel: this.label });
    this.time.delayedCall(800, () => {
      this.scene.stop('Hud');
      this.scene.start('GameOver', this.gameOverData());
    });
  }

  /** Stav běhu „teď“ – pro další úroveň i pro oživení za gemy. */
  private snapshot(): RunState {
    return {
      ...this.run,
      hp: this.player.health.current,
      energy: this.player.energy.current,
      weaponIds: this.player.weapons.ids,
      activeWeapon: this.player.weapons.activeSlot,
      gold: this.wallet.gold,
      statueId: this.statues.blessing?.def.id ?? null,
      shadowArmy: this.minions.map((m) => m.defId),
    };
  }

  private gameOverData(): {
    result: RunResult;
    levelLabel: string;
    characterId: string;
    durationSec: number;
    reviveState: RunState | null;
    mode: 'endless' | 'daily';
    day: string | null;
  } {
    const r = this.run;
    return {
      levelLabel: this.label,
      characterId: r.characterId,
      durationSec: Math.round((Date.now() - r.startedAt) / 1000),
      result: {
        depth: r.depth,
        bossesKilled: r.bossesKilled,
        kills: r.kills,
        materials: { ...r.materials },
        weaponsSeen: [...r.weaponsSeen, ...this.player.weapons.ids],
        enemiesSeen: [...r.enemiesSeen],
      },
      mode: r.mode,
      day: r.day,
      // Oživení začne znovu tuto úroveň (stejný seed = stejná mapa) s plným zdravím.
      // V denní výzvě oživení není (férový žebříček).
      reviveState:
        r.revived || r.mode === 'daily'
          ? null
          : { ...this.snapshot(), hp: null, energy: null, revived: true },
    };
  }

  // ------------------------------------------------------------------ nepřátelé

  private aliveEnemies(): Enemy[] {
    return (this.enemies.getChildren() as Enemy[]).filter((e) => e.alive);
  }

  /** Odpudivá síla od blízkých nepřátel, aby se neslepili do jednoho bodu. */
  private separation(self: Enemy, all: Enemy[]): Vec2 {
    const r = this.bal.enemyAI.separationRadiusTiles * this.bal.tileSize;
    let x = 0;
    let y = 0;
    for (const o of all) {
      if (o === self) continue;
      const d = distance(self, o);
      if (d === 0 || d > r) continue;
      const w = 1 - d / r; // čím blíž, tím silněji
      x += ((self.x - o.x) / d) * w;
      y += ((self.y - o.y) / d) * w;
    }
    return { x, y };
  }

  // ------------------------------------------------------------------ kamera a efekty

  private updateCamera(): void {
    // Kamera míří kus před hráče ve směru míření (lookAhead = podíl poloviny výhledu).
    const cam = this.cameras.main;
    const ahead = this.bal.camera.lookAhead;
    this.camTarget.x =
      this.player.x + Math.cos(this.player.aimAngle) * (cam.width / cam.zoom / 2) * ahead;
    this.camTarget.y =
      this.player.y + Math.sin(this.player.aimAngle) * (cam.height / cam.zoom / 2) * ahead;
  }

  private updateTargetRing(): void {
    const t = this.autoAim ? this.currentTarget() : null;
    this.targetRing.setVisible(!!t);
    if (t) this.targetRing.setPosition(t.x, t.y + t.height / 2).setDepth(t.y - 1);
  }

  private spark(x: number, y: number): void {
    this.fx.spark(x, y);
  }

  private skillHud(sk: Skill): VitalsSnapshot['skill'] {
    return {
      name: sk.def.name,
      readiness: sk.readiness,
      active: sk.active,
      activeLeft: sk.activeRemaining,
      charges: sk.charges,
      maxCharges: sk.maxCharges,
    };
  }

  private emitHud(): void {
    const p = this.player;
    const w = p.weapons.active;
    bus.emit('hud:vitals', {
      hp: p.health.current,
      maxHp: p.health.max,
      shield: p.shield.current,
      maxShield: p.shield.max,
      energy: p.energy.current,
      maxEnergy: p.energy.max,
      weaponId: w.id,
      secondaryWeaponId: p.weapons.secondary?.id ?? null,
      // Doplňky pro HUD: [amulet, prsten, prsten] (null = prázdný slot).
      accessories: [this.run.accessories.amulet, ...this.run.accessories.rings].map((id) => {
        if (!id) return null;
        const d = this.reg.accessory(id);
        return { id, slot: d.slot, name: d.name, color: this.reg.loot.rarityColors[d.rarity] };
      }),
      gold: this.wallet.gold,
      autoAim: this.autoAim,
      enemiesAlive: this.aliveEnemies().length,
      debug: {
        playerBullets: this.bullets.countActive(true),
        enemyBullets: this.enemyBullets.countActive(true),
        enemies: this.aliveEnemies().length,
        pickups: this.loot.pickups.getLength(),
      },
      boss: (() => {
        const bo = this.currentBoss();
        return bo
          ? {
              name: bo.bossDef.name,
              hp: bo.health.current,
              max: bo.health.max,
              phase: bo.boss.phase,
              threshold: bo.bossDef.phaseThreshold,
              invulnerable: bo.isInvulnerable,
            }
          : null;
      })(),
      levelLabel: this.label,
      skill: this.skillHud(this.skills[0]),
      skill2: this.skillHud(this.skills[1]),
      roll: 1 - this.rollCooldown / this.bal.player.rollCooldown,

      buffs: this.buffs.buffs.map((b) => b.name),
      statue: this.statues.blessing
        ? {
            name: this.statues.blessing.def.name,
            color: this.statues.blessing.def.color,
            readiness: this.statues.blessing.readiness,
          }
        : null,
    });
  }
}
