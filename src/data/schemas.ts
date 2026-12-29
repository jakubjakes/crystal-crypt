import { z } from 'zod';
import { STAT_IDS } from '../core/StatSystem';

/**
 * Zod schémata všech herních dat. Data se validují hned při startu (PreloadScene),
 * takže překlep v JSONu shodí hru okamžitě s jasnou chybou, ne uprostřed běhu.
 * TypeScript typy se odvozují ze schémat (z.infer), takže se nemohou rozejít.
 */

export const RaritySchema = z.enum(['white', 'green', 'blue', 'purple', 'orange', 'red']);
export const ElementSchema = z.enum(['none', 'fire', 'poison', 'ice', 'shock']);
const ElementProc = z.object({
  type: z.enum(['fire', 'poison', 'ice', 'shock']),
  chance: z.number().min(0).max(1),
});

export const WeaponSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    category: z.enum([
      'pistol',
      'smg',
      'shotgun',
      'sniper',
      'laser',
      'bow',
      'melee',
      'staff',
      'thrown',
      'special',
      'tome',
      'wand',
      'dagger',
      'greatsword',
      'blunt',
    ]),
    /** Vlastní ikona (textura) místo výchozí podle kategorie. */
    sprite: z.string().optional(),
    rarity: RaritySchema,
    damage: z.number().int().min(0),
    energyCost: z.number().int().min(0).max(10),
    fireRate: z.number().positive(),
    inaccuracy: z.number().min(0),
    critChance: z.number().min(0).max(100),
    projectile: z
      .object({
        sprite: z.string(),
        speed: z.number().positive(), // tily za sekundu
        count: z.number().int().min(1),
        pierce: z.number().int().min(0),
        bounce: z.number().int().min(0),
        lifetime: z.number().positive(),
      })
      .optional(),
    /** Zbraň na blízko: sekne v oblouku `arcDeg` do vzdálenosti `rangeTiles` (místo střely). */
    melee: z
      .object({
        rangeTiles: z.number().positive(),
        arcDeg: z.number().positive().max(360),
        /** Nápřah (s) před sekem – těžké meče a kladiva (telegraf + větší rána). */
        windup: z.number().min(0).optional(),
        /** Velký meč: sek vyšle tlakovou vlnu (projektil, který prorazí všechny). */
        wave: z
          .object({
            speed: z.number().positive(),
            damage: z.number().int().min(1),
            lifetime: z.number().positive(),
          })
          .optional(),
        /** Tupá zbraň: úder do země v místě dopadu – plošné poškození a omráčení. */
        slam: z
          .object({
            radiusTiles: z.number().positive(),
            damage: z.number().int().min(1),
            stun: z.number().min(0),
          })
          .optional(),
      })
      .optional(),
    /** Samonavádění střel (rad/s). */
    homing: z.number().positive().optional(),
    /** Bumerang (čakra): doletí na dosah a vrátí se, cestou zasahuje vše. */
    boomerangTiles: z.number().positive().optional(),
    /** Tomy: střely obíhají kolem hráče (místo letu rovně). */
    orbit: z
      .object({
        count: z.number().int().min(1),
        radiusTiles: z.number().positive(),
        duration: z.number().positive(),
        angularSpeed: z.number(),
      })
      .optional(),
    /** Koule, která během letu bije bleskem nejbližšího nepřítele v dosahu. */
    zap: z
      .object({
        rangeTiles: z.number().positive(),
        damage: z.number().int().min(1),
        interval: z.number().positive(),
      })
      .optional(),
    /** Aura kolem střely (černá díra): pravidelné poškození v kruhu + přitahování. */
    aura: z
      .object({
        radiusTiles: z.number().positive(),
        damage: z.number().int().min(1),
        interval: z.number().positive(),
        /** Síla přitahování nepřátel (px/s), 0 = jen poškození. */
        pull: z.number().min(0),
      })
      .optional(),
    /** Plošné poškození: střela při zásahu vybuchne. */
    explosion: z
      .object({ radiusTiles: z.number().positive(), damage: z.number().int().min(1) })
      .optional(),
    /** Řetězový blesk: ze zasaženého nepřítele přeskočí na další. */
    chain: z
      .object({
        jumps: z.number().int().min(1),
        rangeTiles: z.number().positive(),
        damage: z.number().int().min(1),
      })
      .optional(),
    knockback: z.number().min(0),
    /** Element zbraně: šance (0–1), že zásah aplikuje stav. Krit ho aplikuje vždy. */
    element: ElementProc.optional(),
    tags: z.array(z.string()),
    weight: z.number().min(0),
  })
  .refine((w) => !!w.projectile !== !!w.melee, {
    message: 'Zbraň musí mít buď projectile (střelná), nebo melee (na blízko)',
  });

const Range = z.tuple([z.number(), z.number()]);
const IntRange = z.tuple([z.number().int(), z.number().int()]);
const HexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/** Jeden útok nepřítele: vzor střel + časování (telegraf, cooldown). */
export const AttackSchema = z.object({
  pattern: z.enum(['single', 'fan', 'ring', 'spiral', 'burst', 'split']),
  count: z.number().int().min(1),
  bulletSpeed: z.number().positive(), // tily/s – nepřátelské střely 3–6
  damage: z.number().int().min(1).max(5),
  /** Varování před útokem (s) – hráč musí mít čas uhnout. */
  telegraph: z.number().min(0),
  cooldown: z.number().positive(),
  spreadDeg: z.number().min(0).optional(),
  interval: z.number().positive().optional(),
  volleys: z.number().int().min(1).optional(),
  rotationDeg: z.number().optional(),
  /** Mířit s předsazením na pohyb hráče (pro pozdější světy). */
  lead: z.boolean().default(false),
  split: z
    .object({
      after: z.number().positive(),
      count: z.number().int().min(1),
      speed: z.number().positive(),
    })
    .optional(),
  sprite: z.enum(['bullet_enemy', 'bullet_enemy_big']).default('bullet_enemy'),
});

export const EnemySchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    hp: z.number().int().positive(),
    contactDamage: z.number().int().min(0).max(5),
    speed: z.number().min(0), // tily za sekundu, 0 = stojí na místě
    behavior: z.enum(['chaser', 'ranged_kiter', 'kamikaze', 'spawner', 'turret']),
    preferredRange: Range.optional(),
    attacks: z.array(AttackSchema).default([]),
    explode: z
      .object({
        radiusTiles: z.number().positive(),
        damage: z.number().int().min(1),
        fuse: z.number().positive(),
        triggerTiles: z.number().positive(),
      })
      .optional(),
    summon: z
      .object({
        enemyId: z.string(),
        count: z.number().int().min(1),
        interval: z.number().positive(),
        maxAlive: z.number().int().min(1),
      })
      .optional(),
    elite: z.object({
      hpMultiplier: z.number().positive(),
      damageBonus: z.number().int().min(0),
      extraDrops: z.number().int().min(0),
    }),
    points: z.number().int().positive(),
    /** Od kterého světa se nepřítel objevuje. */
    minWorld: z.number().int().min(1).default(1),
    /** Jen vyvolávaný (totemem), nikdy ve vlnách. */
    summonOnly: z.boolean().default(false),
    /** Duch: prolétá zdmi i rekvizitami. */
    phasing: z.boolean().optional(),
    /** Štít zepředu pohltí většinu poškození – nepřítele je třeba obejít nebo omráčit. */
    frontShield: z.boolean().optional(),
    /** Vrozené vlastnosti (vždy, bez ohledu na hloubku). */
    affixes: z.array(z.enum(['shielded', 'splitting', 'teleporting', 'burning'])).optional(),
    drops: z.object({ coins: Range, energyOrbChance: z.number().min(0).max(1) }),
    biomes: z.array(z.string()),
    placeholderColor: HexColor,
  })
  // Každé chování potřebuje svoje data – chyba se ukáže hned při startu.
  .superRefine((e, ctx) => {
    const need = (ok: boolean, msg: string) =>
      ok || ctx.addIssue({ code: 'custom', message: `${e.id}: ${msg}` });
    if (e.behavior === 'ranged_kiter')
      need(
        e.attacks.length > 0 && !!e.preferredRange,
        'střelec potřebuje attacks a preferredRange',
      );
    if (e.behavior === 'turret') need(e.attacks.length > 0, 'věž potřebuje attacks');
    if (e.behavior === 'kamikaze') need(!!e.explode, 'kamikadze potřebuje explode');
    if (e.behavior === 'spawner') need(!!e.summon, 'totem potřebuje summon');
  });

/** Skill postavy. kind: instant (hned), duration (trvá), charges (náboje). */
export const SkillSchema = z.object({
  id: z.enum([
    'holy_shield',
    'divine_smite',
    'raise_dead',
    'release_souls',
    'storm',
    'cultivation',
    'war_cry',
    'axe_throw',
    'whirlwind',
    'lunge',
  ]),
  name: z.string(),
  description: z.string(),
  kind: z.enum(['instant', 'duration', 'charges']),
  /** Cooldown (s) – běží až po skončení skillu. */
  cooldown: z.number().positive(),
  duration: z.number().positive().optional(),
  charges: z.number().int().min(1).optional(),
  onKillExtend: z.number().min(0).optional(),
  dashTiles: z.number().positive().optional(),
  dashTime: z.number().positive().optional(),
  maxTurrets: z.number().int().min(1).optional(),
  turretLifetime: z.number().positive().optional(),
  turretDamage: z.number().int().min(1).optional(),
  turretFireRate: z.number().positive().optional(),
  turretRangeTiles: z.number().positive().optional(),
  whirlRadiusTiles: z.number().positive().optional(),
  whirlDamage: z.number().int().min(1).optional(),
  whirlInterval: z.number().positive().optional(),
  chainTargets: z.number().int().min(1).optional(),
  chainDamage: z.number().int().min(1).optional(),
  chainRangeTiles: z.number().positive().optional(),
  stunSeconds: z.number().min(0).optional(),
  /** Obecné parametry skillů (poškození, dosah, oblouk, poloměr, počet, mana za sekundu). */
  damage: z.number().min(0).optional(),
  rangeTiles: z.number().positive().optional(),
  arcDeg: z.number().positive().max(360).optional(),
  radiusTiles: z.number().positive().optional(),
  count: z.number().int().min(1).optional(),
  manaPerSecond: z.number().positive().optional(),
});

export const CharacterSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  stats: z.object({
    hp: z.number().int().positive(),
    shield: z.number().int().min(0),
    energy: z.number().int().min(0),
    crit: z.number().min(0).max(100),
    speed: z.number().positive(),
    meleeDamage: z.number().int().min(0),
  }),
  startWeapon: z.string(),
  /** Hlavní skill (Mezerník / pravé tlačítko) a druhý skill (F). */
  skill: SkillSchema,
  skill2: SkillSchema,
  passive: z
    .object({
      id: z.string(),
      name: z.string(),
      description: z.string(),
      /** Pasiv platí až po koupi vylepšení (unlocksPassive). */
      requiresUpgrade: z.boolean().default(false),
      /** Účinek pasivu jako modifikátory statistik (žádný kód navíc). */
      modifiers: z
        .array(z.object({ stat: z.enum(STAT_IDS), op: z.enum(['add', 'mul']), value: z.number() }))
        .default([]),
    })
    .nullable(),
  upgrades: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      description: z.string().optional(),
      cost: z.number().int().positive(),
      modifiers: z
        .array(z.object({ stat: z.enum(STAT_IDS), op: z.enum(['add', 'mul']), value: z.number() }))
        .default([]),
      /** Úprava dat skillu (např. delší trvání). */
      skillPatch: SkillSchema.partial().omit({ id: true, kind: true }).optional(),
      skill2Patch: SkillSchema.partial().omit({ id: true, kind: true }).optional(),
      /** Odemkne pasiv, který má requiresUpgrade. */
      unlocksPassive: z.boolean().default(false),
    }),
  ),
  placeholderColor: HexColor,
});

export const StatueSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  description: z.string(),
  effect: z.enum(['homing_volley', 'regen_zone', 'bubble', 'summon_turret']),
  /** Vlastní cooldown efektu (s) – spec 4–12 s. */
  cooldown: z.number().min(0),
  color: HexColor,
  params: z.record(z.string(), z.number()),
});

export const StatuesFileSchema = z.object({
  basePrice: z.number().int().min(0),
  /** O kolik zlata socha zdraží s každou další úrovní. */
  pricePerLevel: z.number().int().min(0),
  statues: z.array(StatueSchema).min(1),
});

export const RoomTypeSchema = z.enum([
  'entrance',
  'combat',
  'chest',
  'shop',
  'statue',
  'portal',
  'boss',
  /** Speciální místnost: krvavý oltář, prokletá truhla, výzva nebo tajná místnost. */
  'event',
]);

export const RoomTemplateSchema = z
  .object({
    id: z.string().min(1),
    type: RoomTypeSchema,
    size: z.tuple([z.number().int().positive(), z.number().int().positive()]),
    /** ASCII mřížka: '#' zeď, 'o' sloup, '.' podlaha, 'P' hráč, 'E' spawn nepřítele. */
    grid: z.array(z.string()),
    decorTags: z.array(z.string()),
    minWorld: z.number().int().min(1),
    weight: z.number().min(0),
  })
  .refine((r) => r.grid.length === r.size[1] && r.grid.every((row) => row.length === r.size[0]), {
    message: 'Rozměry pole grid neodpovídají size [šířka, výška]',
  })
  // Liché rozměry => místnost má prostřední řádek/sloupec, na který míří chodby a dveře.
  .refine((r) => r.size[0] % 2 === 1 && r.size[1] % 2 === 1, {
    message: 'Rozměry místnosti musí být liché',
  });

export const BalanceSchema = z.object({
  tileSize: z.number().int().positive(),
  logicHz: z.number().int().positive(),
  player: z.object({
    iFrames: z.number().min(0),
    blinkInterval: z.number().positive(),
    hitboxScale: z.number().min(0.1).max(1),
    /** Úskok (Shift): vzdálenost, délka, nezranitelnost a cooldown (s). */
    rollDistanceTiles: z.number().positive(),
    rollTime: z.number().positive(),
    rollIFrames: z.number().min(0),
    rollCooldown: z.number().positive(),
  }),
  shield: z.object({ regenDelay: z.number().min(0), regenPerSecond: z.number().positive() }),
  autoAim: z.object({
    retargetInterval: z.number().positive(),
    rangeTiles: z.number().positive(),
    hysteresis: z.number().min(0).max(1),
    enabledByDefault: z.boolean(),
  }),
  camera: z.object({
    zoom: z.number().int().positive(),
    lerp: z.number().min(0).max(1),
    lookAhead: z.number().min(0).max(1),
  }),
  enemyAI: z.object({
    alertDelay: Range,
    /** Jak často (s) si nepřítel přepočítá cestu A*. Ticky jsou rozložené náhodně. */
    repathInterval: z.number().positive(),
    separationRadiusTiles: z.number().min(0),
    separationStrength: z.number().min(0),
    hitFlash: z.number().min(0),
  }),
  spawning: z.object({
    telegraph: z.number().min(0),
    minDistanceTiles: z.number().min(0),
  }),
  pools: z.object({
    playerBullets: z.number().int().positive(),
    enemyBullets: z.number().int().positive(),
  }),
  level: z.object({
    gridSize: z.number().int().min(3),
    /** Vzdálenost středů sousedních místností v tilech. */
    cellSpacing: z.number().int().positive(),
    corridorWidth: z.number().int().positive(),
    mainPathSteps: z.number().int().min(2),
    bossLevelMainPathSteps: z.number().int().min(2),
    branches: IntRange,
    /** Místnosti, které musí být v každé úrovni jako větve (truhla, obchod). */
    guaranteedRooms: z.array(RoomTypeSchema),
    /** Z těchto se náhodně doplní zbytek větví (každý typ max. jednou). */
    optionalRooms: z.array(RoomTypeSchema),
    maxAttempts: z.number().int().positive(),
    worlds: z.number().int().positive(),
    levelsPerWorld: z.number().int().positive(),
  }),
  combat: z.object({
    /** Rozpočet bodů bojové místnosti pro každý svět [min, max]. */
    budgetByWorld: z.array(IntRange).min(1),
    waves: IntRange,
    eliteCostMultiplier: z.number().int().min(1),
  }),
  /** Nekonečný sestup: jak rychle roste obtížnost s hloubkou. */
  endless: z.object({
    hpPerDepth: z.number().min(0),
    damageEveryDepths: z.number().int().positive(),
    bossHpPerLoop: z.number().min(0),
    budgetPerDepth: z.number().min(0),
    eliteChanceBase: z.number().min(0).max(1),
    eliteChancePerDepth: z.number().min(0),
    eliteChanceMax: z.number().min(0).max(1),
  }),
  /** Vzhled a rekvizity místností: bedny, sudy, pochodně, mech, ornament v boss místnosti. */
  decor: z.object({
    propsPerRoom: IntRange,
    barrelChance: z.number().min(0).max(1),
    crateHp: z.number().int().positive(),
    barrelHp: z.number().int().positive(),
    crateEnergyChance: z.number().min(0).max(1),
    crateCoinChance: z.number().min(0).max(1),
    barrelDamage: z.number().int().min(0),
    barrelPlayerDamage: z.number().int().min(0),
    barrelRadiusTiles: z.number().positive(),
    torchChance: z.number().min(0).max(1),
    mossChance: z.number().min(0).max(1),
    crackChance: z.number().min(0).max(1),
    bossCandles: z.number().int().min(0),
    /** Šance, že odměnová truhla je mimik (od hloubky 2). */
    mimicChance: z.number().min(0).max(1),
  }),
  /** Meta-progrese: gemy, materiály, oživení, zahrada. */
  meta: z.object({
    gemsPerLevel: z.number().int().min(0),
    gemsPerBoss: z.number().int().min(0),
    killsPerGem: z.number().int().positive(),
    reviveCost: z.number().int().min(0),
    materialDropChance: z.object({ iron: z.number(), wood: z.number(), shard: z.number() }),
    bossMaterials: z.object({
      iron: z.number().int(),
      wood: z.number().int(),
      shard: z.number().int(),
    }),
  }),
  run: z.object({
    /** Výchozí postava (předvybraná na výběrové obrazovce). */
    character: z.string(),
    /** Postavy, které jdou vybrat. */
    characters: z.array(z.string()).min(1),
    extraWeapon: z.string().nullable(),
    enemyPool: z.array(z.string()).min(1),
    seed: z.number().int().nullable(),
    buffChoices: z.number().int().min(1),
    buffRarityWeights: z.object({ common: z.number(), rare: z.number(), epic: z.number() }),
  }),
});

const RarityRecord = <T extends z.ZodType>(v: T) =>
  z.object({ white: v, green: v, blue: v, purple: v, orange: v, red: v });

export const PotionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  hp: z.number().int().min(0),
  energy: z.number().int().min(0),
  price: z.number().int().min(0),
});

export const LootTablesSchema = z.object({
  rarityColors: RarityRecord(HexColor),
  rarityNames: RarityRecord(z.string()),
  /** Váhy rarit zbraní pro každý svět (index 0 = svět 1). */
  rarityWeightsByWorld: z.array(RarityRecord(z.number().min(0))).min(1),
  enemyDrops: z.object({
    coinChance: z.number().min(0).max(1),
    hpOrbChance: z.number().min(0).max(1),
  }),
  pickups: z.object({
    energyOrbAmount: z.number().int().positive(),
    hpOrbAmount: z.number().int().positive(),
    magnetRadiusTiles: z.number().min(0),
    magnetAccel: z.number().positive(),
    collectRadiusTiles: z.number().positive(),
    interactRadiusTiles: z.number().positive(),
  }),
  clearChest: z.object({
    weights: z.object({
      energy: z.number().min(0),
      coins: z.number().min(0),
      potion: z.number().min(0),
      weapon: z.number().min(0),
      accessory: z.number().min(0),
    }),
    energyOrbs: IntRange,
    coins: IntRange,
    /** Mana navíc v KAŽDÉ odměnové truhle (k hlavnímu obsahu), ať hráči nedochází. */
    bonusEnergyOrbs: IntRange,
  }),
  potions: z.array(PotionSchema).min(1),
  /** Velká truhla po bossovi: vyšší šance na lepší raritu, hodně energie a mincí. */
  bossChest: z.object({
    rarityWeights: RarityRecord(z.number().min(0)),
    /** Mýtické (červené) věci padají z bossů až od této hloubky. */
    mythicMinDepth: z.number().int().min(1),
    /** Kolik doplňků (prsten/amulet) dá bossova truhla navíc ke zbrani. */
    accessories: z.number().int().min(0),
    energyOrbs: z.number().int().min(0),
    coins: z.number().int().min(0),
  }),
  shop: z.object({
    weaponSlots: z.number().int().min(0),
    accessorySlots: z.number().int().min(0),
    potionIds: z.array(z.string()),
    rarityPrices: RarityRecord(z.number().int().min(0)),
    worldMultiplier: z.array(z.number().positive()).min(1),
  }),
});

export const BuffSchema = z
  .object({
    id: z.string().min(1),
    name: z.string(),
    category: z.enum(['stat', 'weapon', 'defense', 'economy', 'sustain']),
    rarity: z.enum(['common', 'rare', 'epic']),
    description: z.string(),
    /** Trvalé úpravy statistik (StatSystem je vždy přepočítá z báze). */
    modifiers: z
      .array(z.object({ stat: z.enum(STAT_IDS), op: z.enum(['add', 'mul']), value: z.number() }))
      .default([]),
    /** Reakce na události: „když se stane X, s pravděpodobností p udělej Y“. */
    triggers: z
      .array(
        z.object({
          event: z.enum(['enemy:killed', 'room:cleared', 'level:started', 'shield:broken']),
          chance: z.number().min(0).max(1),
          cooldown: z.number().min(0).default(0),
          action: z.enum(['spawnPickup', 'heal', 'restoreEnergy', 'restoreShield']),
          params: z.record(z.string(), z.union([z.number(), z.string()])),
        }),
      )
      .default([]),
    /** Jednorázový efekt v okamžiku výběru (např. doplní nově přidané HP). */
    onPick: z.object({ heal: z.number().optional(), energy: z.number().optional() }).optional(),
    /** Buff jen pro tyto postavy (prázdné = obecný buff pro všechny). */
    forCharacters: z.array(z.string()).default([]),
    /** Jde vzít opakovaně (nekonečný sestup – nabídka nikdy nedojde). */
    stackable: z.boolean().default(false),
    /** Postavy, kterým se buff nenabízí (např. pasiv už mají). */
    excludeForCharacters: z.array(z.string()).default([]),
    /** S čím buff synergizuje (zobrazí se na kartě). */
    synergy: z.string(),
  })
  .refine((b) => b.modifiers.length + b.triggers.length > 0, {
    message: 'Buff musí mít aspoň jeden modifikátor nebo trigger',
  });

export const WorldSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  floor: HexColor,
  floorAlt: HexColor,
  wall: HexColor,
  wallTop: HexColor,
});

/** Textury střel bossů. */
const BossBulletSprite = z.enum([
  'bullet_enemy',
  'bullet_enemy_big',
  'bullet_fire',
  'bullet_seed',
  'bullet_arcane',
]);

/** Útoky bossů – každý typ má vlastní parametry (discriminated union podle `type`). */
const BossAttackBase = {
  id: z.string(),
  weight: z.number().positive(),
  damage: z.number().int().min(0),
};
export const BossAttackSchema = z.discriminatedUnion('type', [
  z.object({
    ...BossAttackBase,
    type: z.literal('meteors'),
    count: z.number().int().min(1),
    /** Stín na místě dopadu se ukáže tolik sekund předem (spec: 1,0 s). */
    telegraph: z.number().positive(),
    radiusTiles: z.number().positive(),
    stagger: z.number().min(0),
    spreadTiles: z.number().min(0),
  }),
  z.object({
    ...BossAttackBase,
    type: z.literal('orbit'),
    count: z.number().int().min(1),
    radiusTiles: z.number().positive(),
    angularSpeed: z.number(),
    duration: z.number().positive(),
    releaseSpeed: z.number().positive(),
  }),
  z.object({
    ...BossAttackBase,
    type: z.literal('volley'),
    telegraph: z.number().min(0),
    repeats: z.number().int().min(1),
    repeatInterval: z.number().min(0),
    sprite: BossBulletSprite,
    pattern: AttackSchema.pick({
      pattern: true,
      count: true,
      bulletSpeed: true,
      spreadDeg: true,
      interval: true,
      volleys: true,
      rotationDeg: true,
      split: true,
    }),
  }),
  z.object({
    ...BossAttackBase,
    type: z.literal('dash'),
    /** Červená šipka na zemi tolik sekund před výpadem. */
    telegraph: z.number().positive(),
    speed: z.number().positive(),
    distanceTiles: z.number().positive(),
    chain: z.number().int().min(1),
  }),
  z.object({
    ...BossAttackBase,
    type: z.literal('laser'),
    beams: z.number().int().min(1),
    /** Tenká varovná čára před laserem. */
    telegraph: z.number().positive(),
    duration: z.number().positive(),
    angularSpeed: z.number(),
    widthTiles: z.number().positive(),
    lengthTiles: z.number().positive(),
  }),
  z.object({
    ...BossAttackBase,
    type: z.literal('explosionGrid'),
    spacingTiles: z.number().positive(),
    telegraph: z.number().positive(),
    radiusTiles: z.number().positive(),
    waves: z.number().int().min(1),
    waveInterval: z.number().min(0),
  }),
  // Celá místnost exploduje kromě několika bezpečných kruhů (mág).
  z.object({
    ...BossAttackBase,
    type: z.literal('safeZones'),
    telegraph: z.number().positive(),
    safeCount: z.number().int().min(1),
    safeRadiusTiles: z.number().positive(),
    waves: z.number().int().min(1).default(1),
  }),
  // Skok na hráče: kruh na místě dopadu, dopad = výbuch + kruh střel (rytíř).
  z.object({
    ...BossAttackBase,
    type: z.literal('leap'),
    telegraph: z.number().positive(),
    radiusTiles: z.number().positive(),
    ringCount: z.number().int().min(0),
    ringSpeed: z.number().positive(),
    chain: z.number().int().min(1).default(1),
  }),
  // Kořeny ze země: řada výbuchů od bosse k hráči ('line'), nebo honička za hráčem ('chase').
  z.object({
    ...BossAttackBase,
    type: z.literal('roots'),
    mode: z.enum(['line', 'chase']),
    count: z.number().int().min(1),
    interval: z.number().min(0),
    telegraph: z.number().positive(),
    radiusTiles: z.number().positive(),
    spacingTiles: z.number().positive().default(1.5),
    lines: z.number().int().min(1).default(1),
  }),
  // Ohnivý dech: kužel, který se otáčí (drak).
  z.object({
    ...BossAttackBase,
    type: z.literal('breath'),
    telegraph: z.number().positive(),
    duration: z.number().positive(),
    rangeTiles: z.number().positive(),
    arcDeg: z.number().positive(),
    sweepDeg: z.number().min(0),
  }),
  // Kruhy ohně s mezerou, kterou je potřeba proběhnout.
  z.object({
    ...BossAttackBase,
    type: z.literal('gapRing'),
    telegraph: z.number().min(0),
    rings: z.number().int().min(1),
    interval: z.number().min(0),
    bulletCount: z.number().int().min(4),
    gapDeg: z.number().positive(),
    bulletSpeed: z.number().positive(),
    sprite: BossBulletSprite,
  }),
  z.object({
    ...BossAttackBase,
    type: z.literal('summon'),
    telegraph: z.number().min(0),
    enemyIds: z.array(z.string()).min(1),
  }),
]);

export const BossSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  title: z.string(),
  world: z.number().int().positive(),
  hp: z.number().int().positive(),
  contactDamage: z.number().int().min(0),
  speed: z.number().min(0),
  /** Při kolika % HP přejde do fáze 2 (0,5 = 50 %). */
  phaseThreshold: z.number().gt(0).lt(1),
  /** Nezranitelný přechod mezi fázemi (s). */
  transitionTime: z.number().positive(),
  introTime: z.number().min(0),
  /** Status efekty trvají na bossech kratší dobu (×0,5). */
  statusDurationMultiplier: z.number().positive(),
  placeholderColor: HexColor,
  phases: z.tuple([
    z.object({ pause: Range, attacks: z.array(BossAttackSchema).min(2) }),
    z.object({ pause: Range, attacks: z.array(BossAttackSchema).min(2) }),
  ]),
});

const Materials = z.object({
  iron: z.number().int().min(0),
  wood: z.number().int().min(0),
  shard: z.number().int().min(0),
});

export const RecipeSchema = z.object({
  id: z.string(),
  weaponId: z.string(),
  materials: Materials,
  gems: z.number().int().min(0),
});

/** Syntetizovaný zvukový efekt (bez souborů – WebAudio oscilátor nebo šum). */
export const SfxSchema = z.object({
  wave: z.enum(['sine', 'square', 'sawtooth', 'triangle', 'noise']),
  /** Frekvence na začátku a na konci (Hz) – sweep dělá „pew“ nebo „boom“. */
  freq: z.tuple([z.number().positive(), z.number().positive()]),
  duration: z.number().positive(),
  volume: z.number().min(0).max(1),
  /** Náhodná výška ±x (0,1 = ±10 %), ať opakované zvuky nejsou monotónní. */
  pitchJitter: z.number().min(0).max(0.5),
  /** Stejný zvuk nejvýš jednou za tolik sekund (brokovnice má 7 broků…). */
  minInterval: z.number().min(0),
});
export type SfxDef = z.infer<typeof SfxSchema>;

/** Hudba: skladby (soubory v public/music) a co hraje kdy. */
export const MusicSchema = z
  .object({
    tracks: z
      .array(
        z.object({
          id: z.string(),
          file: z.string().regex(/^music\/[\w.-]+\.(ogg|mp3)$/),
          volume: z.number().min(0).max(1),
          /** Autor a licence – zobrazí se v titulcích (CC0 to nevyžaduje, ale je to slušnost). */
          credit: z.object({
            title: z.string(),
            author: z.string(),
            url: z.string().url(),
            license: z.string(),
          }),
        }),
      )
      .min(1),
    menu: z.string(),
    /** Úrovně se střídají podle hloubky. */
    levels: z.array(z.string()).min(1),
    boss: z.string(),
    bossEnraged: z.string(),
    fadeMs: z.number().int().min(0),
  })
  .refine(
    (m) =>
      [m.menu, m.boss, m.bossEnraged, ...m.levels].every((id) => m.tracks.some((t) => t.id === id)),
    {
      message: 'Hudba odkazuje na neexistující skladbu',
    },
  );
export type MusicDef = z.infer<typeof MusicSchema>;

export type BossDef = z.infer<typeof BossSchema>;
export type RecipeDef = z.infer<typeof RecipeSchema>;
export type MaterialId = keyof z.infer<typeof Materials>;
export type UpgradeDef = CharacterDef['upgrades'][number];
export type BossAttackDef = z.infer<typeof BossAttackSchema>;
export type BuffDef = z.infer<typeof BuffSchema>;
export type WorldDef = z.infer<typeof WorldSchema>;
export type WeaponDef = z.infer<typeof WeaponSchema>;

/**
 * Doplněk: amulet (1 slot) nebo prsten (2 sloty). Přidává statistiky,
 * vzácnější mají i zvláštní efekt. Platí jen pro běh (jako zbraně).
 */
export const AccessorySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  slot: z.enum(['amulet', 'ring']),
  rarity: RaritySchema,
  modifiers: z.array(
    z.object({ stat: z.enum(STAT_IDS), op: z.enum(['add', 'mul']), value: z.number() }),
  ),
  /** Zvláštní efekt: trny (odráží poškození), fénix (jednou oživí), upír (léčení za zabití). */
  effect: z.enum(['thorns', 'phoenix', 'vampire']).optional(),
  /** Elementový doplněk: šance, že každý tvůj zásah aplikuje element (a počítá se do synergie). */
  element: ElementProc.optional(),
  weight: z.number().min(0),
});
export type AccessoryDef = z.infer<typeof AccessorySchema>;
export type Rarity = z.infer<typeof RaritySchema>;
export type LootTables = z.infer<typeof LootTablesSchema>;
export type PotionDef = z.infer<typeof PotionSchema>;
export type EnemyDef = z.infer<typeof EnemySchema>;
export type AttackDef = z.infer<typeof AttackSchema>;
export type CharacterDef = z.infer<typeof CharacterSchema>;
export type SkillDef = z.infer<typeof SkillSchema>;
export type StatueDef = z.infer<typeof StatueSchema>;
export type StatuesFile = z.infer<typeof StatuesFileSchema>;
export type RoomTemplate = z.infer<typeof RoomTemplateSchema>;
export type Balance = z.infer<typeof BalanceSchema>;
