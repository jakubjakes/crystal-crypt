import { z } from 'zod';
import balanceJson from './balance.json';
import charactersJson from './characters.json';
import enemiesJson from './enemies.json';
import weaponsJson from './weapons.json';
import lootTablesJson from './lootTables.json';
import statuesJson from './statues.json';
import buffsJson from './buffs.json';
import worldsJson from './worlds.json';
import bossesJson from './bosses.json';
import recipesJson from './recipes.json';
import sfxJson from './sfx.json';
import musicJson from './music.json';
import accessoriesJson from './accessories.json';
import {
  AccessorySchema,
  BalanceSchema,
  CharacterSchema,
  EnemySchema,
  LootTablesSchema,
  StatuesFileSchema,
  BuffSchema,
  WorldSchema,
  BossSchema,
  RecipeSchema,
  SfxSchema,
  MusicSchema,
  RoomTemplateSchema,
  WeaponSchema,
  type AccessoryDef,
  type Balance,
  type CharacterDef,
  type EnemyDef,
  type LootTables,
  type PotionDef,
  type StatuesFile,
  type BuffDef,
  type WorldDef,
  type BossDef,
  type RecipeDef,
  type SfxDef,
  type MusicDef,
  type RoomTemplate,
  type WeaponDef,
} from './schemas';

/** Surová (nevalidovaná) data – umožňuje testům podstrčit vadný vstup. */
export interface RawData {
  balance: unknown;
  characters: unknown;
  enemies: unknown;
  weapons: unknown;
  lootTables: unknown;
  statues: unknown;
  buffs: unknown;
  worlds: unknown;
  bosses: unknown;
  recipes: unknown;
  sfx: unknown;
  music: unknown;
  accessories: unknown;
  rooms: unknown[];
}

// Vite načte všechny šablony místností ze složky rooms/ – nový soubor stačí jen přidat.
const roomModules = import.meta.glob<unknown>('./rooms/*.json', { eager: true, import: 'default' });

export const defaultRawData: RawData = {
  balance: balanceJson,
  characters: charactersJson,
  enemies: enemiesJson,
  weapons: weaponsJson,
  lootTables: lootTablesJson,
  statues: statuesJson,
  buffs: buffsJson,
  worlds: worldsJson,
  bosses: bossesJson,
  recipes: recipesJson,
  sfx: sfxJson,
  music: musicJson,
  accessories: accessoriesJson,
  rooms: Object.values(roomModules),
};

/** Všechna validovaná data, dostupná podle id. */
export class DataRegistry {
  private constructor(
    readonly balance: Balance,
    readonly loot: LootTables,
    readonly statues: StatuesFile,
    private readonly buffs: Map<string, BuffDef>,
    readonly worlds: WorldDef[],
    private readonly bosses: Map<string, BossDef>,
    readonly recipes: RecipeDef[],
    readonly sfx: Record<string, SfxDef>,
    readonly music: MusicDef,
    private readonly weapons: Map<string, WeaponDef>,
    private readonly enemies: Map<string, EnemyDef>,
    private readonly characters: Map<string, CharacterDef>,
    private readonly rooms: Map<string, RoomTemplate>,
    private readonly accessories: Map<string, AccessoryDef>,
  ) {}

  /** Zvaliduje data. Při chybě vyhodí výjimku s čitelným popisem. */
  static load(raw: RawData = defaultRawData): DataRegistry {
    const balance = parse('balance.json', BalanceSchema, raw.balance);
    const weapons = byId(parse('weapons.json', z.array(WeaponSchema), raw.weapons));
    const enemies = byId(parse('enemies.json', z.array(EnemySchema), raw.enemies));
    const characters = byId(parse('characters.json', z.array(CharacterSchema), raw.characters));
    const loot = parse('lootTables.json', LootTablesSchema, raw.lootTables);
    const statues = parse('statues.json', StatuesFileSchema, raw.statues);
    const buffs = byId(parse('buffs.json', z.array(BuffSchema), raw.buffs));
    const worlds = parse('worlds.json', z.array(WorldSchema).min(1), raw.worlds);
    const bosses = byId(parse('bosses.json', z.array(BossSchema), raw.bosses));
    const recipes = [...byId(parse('recipes.json', z.array(RecipeSchema), raw.recipes)).values()];
    const sfx = parse('sfx.json', z.record(z.string(), SfxSchema), raw.sfx);
    const music = parse('music.json', MusicSchema, raw.music);
    const accessories = byId(parse('accessories.json', z.array(AccessorySchema), raw.accessories));
    const rooms = byId(raw.rooms.map((r, i) => parse(`rooms[${i}]`, RoomTemplateSchema, r)));

    const reg = new DataRegistry(
      balance,
      loot,
      statues,
      buffs,
      worlds,
      bosses,
      recipes,
      sfx,
      music,
      weapons,
      enemies,
      characters,
      rooms,
      accessories,
    );
    reg.checkReferences();
    return reg;
  }

  weapon(id: string): WeaponDef {
    return need(this.weapons, id, 'zbraň');
  }
  enemy(id: string): EnemyDef {
    return need(this.enemies, id, 'nepřítel');
  }
  character(id: string): CharacterDef {
    return need(this.characters, id, 'postava');
  }
  room(id: string): RoomTemplate {
    return need(this.rooms, id, 'místnost');
  }
  allEnemies(): EnemyDef[] {
    return [...this.enemies.values()];
  }
  buff(id: string): BuffDef {
    return need(this.buffs, id, 'buff');
  }
  allBuffs(): BuffDef[] {
    return [...this.buffs.values()];
  }
  /** Svět podle čísla; za posledním (závěrečná úroveň) vrací poslední. */
  world(n: number): WorldDef {
    return this.worlds[Math.min(n, this.worlds.length) - 1]!;
  }
  boss(id: string): BossDef {
    return need(this.bosses, id, 'boss');
  }
  allBosses(): BossDef[] {
    return [...this.bosses.values()];
  }
  /** Boss daného světa (každý svět má jednoho). */
  bossForWorld(world: number): BossDef {
    const b = [...this.bosses.values()].find((x) => x.world === world);
    if (!b) throw new Error(`Svět ${world} nemá bosse`);
    return b;
  }
  allCharacters(): CharacterDef[] {
    return [...this.characters.values()];
  }
  accessory(id: string): AccessoryDef {
    return need(this.accessories, id, 'accessory');
  }
  allAccessories(): AccessoryDef[] {
    return [...this.accessories.values()];
  }
  allWeapons(): WeaponDef[] {
    return [...this.weapons.values()];
  }
  potion(id: string): PotionDef {
    const p = this.loot.potions.find((x) => x.id === id);
    if (!p) throw new Error(`Neznámý lektvar: '${id}'`);
    return p;
  }
  allRooms(): RoomTemplate[] {
    return [...this.rooms.values()];
  }

  /** Kontrola odkazů mezi soubory (např. startovní zbraň postavy musí existovat). */
  private checkReferences(): void {
    for (const c of this.characters.values()) {
      const w = this.weapon(c.startWeapon);
      // Startovní zbraň musí být zdarma – hráč nesmí zůstat bez možnosti útoku.
      if (w.energyCost !== 0)
        throw new Error(`Startovní zbraň ${w.id} postavy ${c.id} musí stát 0 energie`);
    }
    const r = this.balance.run;
    this.character(r.character);
    r.characters.forEach((id) => this.character(id));
    r.enemyPool.forEach((id) => this.enemy(id));
    for (const e of this.enemies.values()) if (e.summon) this.enemy(e.summon.enemyId);
    if (r.extraWeapon) this.weapon(r.extraWeapon);
    // Generátor potřebuje aspoň jednu šablonu od každého typu, který umí rozmístit.
    this.loot.shop.potionIds.forEach((id) => this.potion(id));
    if (this.worlds.length < this.balance.level.worlds) {
      throw new Error(
        `worlds.json má ${this.worlds.length} světů, balance chce ${this.balance.level.worlds}`,
      );
    }
    for (let w = 1; w <= this.balance.level.worlds; w++) this.bossForWorld(w);
    for (const b of this.bosses.values()) {
      for (const ph of b.phases) {
        for (const a of ph.attacks)
          if (a.type === 'summon') a.enemyIds.forEach((id) => this.enemy(id));
      }
    }
    this.recipes.forEach((r) => this.weapon(r.weaponId));
    if (![...this.rooms.values()].some((t) => t.type === 'boss'))
      throw new Error('Chybí šablona místnosti bosse');
    const lvl = this.balance.level;
    const types = new Set([
      'entrance',
      'combat',
      'portal',
      ...lvl.guaranteedRooms,
      ...lvl.optionalRooms,
    ]);
    for (const type of types) {
      if (![...this.rooms.values()].some((t) => t.type === type)) {
        throw new Error(`Chybí šablona místnosti typu '${type}'`);
      }
    }
  }
}

function parse<T>(file: string, schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new Error(`Neplatná data v ${file}:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

function byId<T extends { id: string }>(items: T[]): Map<string, T> {
  const map = new Map<string, T>();
  for (const item of items) {
    if (map.has(item.id)) throw new Error(`Duplicitní id '${item.id}'`);
    map.set(item.id, item);
  }
  return map;
}

function need<T>(map: Map<string, T>, id: string, what: string): T {
  const v = map.get(id);
  if (!v) throw new Error(`Neznámá ${what}: '${id}'`);
  return v;
}

/** Globální instance, naplní ji PreloadScene. */
let registry: DataRegistry | null = null;
export function setRegistry(r: DataRegistry): void {
  registry = r;
}
export function data(): DataRegistry {
  if (!registry) throw new Error('DataRegistry ještě není načtený');
  return registry;
}
