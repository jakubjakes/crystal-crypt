/**
 * Typovaný event bus. Systémy (HUD, buffy, zvuky…) spolu mluví jen přes události,
 * takže žádný systém nemusí mít přímou referenci na jiný.
 */
type Handler<T> = (payload: T) => void;

export class EventBus<Events extends object> {
  private handlers = new Map<keyof Events, Set<Handler<never>>>();

  /** Přihlásí posluchače. Vrací funkci, která ho zase odhlásí. */
  on<K extends keyof Events>(event: K, handler: Handler<Events[K]>): () => void {
    let set = this.handlers.get(event);
    if (!set) {
      set = new Set();
      this.handlers.set(event, set);
    }
    set.add(handler as Handler<never>);
    return () => this.off(event, handler);
  }

  off<K extends keyof Events>(event: K, handler: Handler<Events[K]>): void {
    this.handlers.get(event)?.delete(handler as Handler<never>);
  }

  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    // Kopie množiny: posluchač se může během volání odhlásit.
    for (const h of [...(this.handlers.get(event) ?? [])]) {
      (h as Handler<Events[K]>)(payload);
    }
  }

  clear(): void {
    this.handlers.clear();
  }
}

/** Snímek stavu hráče pro HUD. */
export interface VitalsSnapshot {
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  energy: number;
  maxEnergy: number;
  weaponId: string;
  secondaryWeaponId: string | null;
  /** [amulet, prsten, prsten] – null = prázdný slot. */
  accessories: ({ id: string; slot: 'amulet' | 'ring'; name: string; color: string } | null)[];
  gold: number;
  autoAim: boolean;
  enemiesAlive: number;
  /** Např. "1-3". */
  levelLabel: string;
  skill: {
    name: string;
    readiness: number;
    active: boolean;
    activeLeft: number;
    charges: number;
    maxCharges: number;
  };
  /** Připravenost úskoku 0–1 (1 = připraven). */
  roll: number;
  /** Druhý skill postavy (klávesa F). */
  skill2: {
    name: string;
    readiness: number;
    active: boolean;
    activeLeft: number;
    charges: number;
    maxCharges: number;
  };
  statue: { name: string; color: string; readiness: number } | null;
  /** Jména získaných buffů (pro pauzu). */
  buffs: string[];
  /** Ladicí údaje pro panel F1. */
  debug: { playerBullets: number; enemyBullets: number; enemies: number; pickups: number };
  /** HP lišta bosse (null = žádný boss). */
  boss: {
    name: string;
    hp: number;
    max: number;
    phase: number;
    threshold: number;
    invulnerable: boolean;
  } | null;
}

import type { MinimapView } from '../gen/Minimap';

/** Seznam všech událostí hry a jejich dat. */
export interface GameEvents {
  'damage:dealt': { targetId: number; amount: number; crit: boolean; x: number; y: number };
  'enemy:killed': { enemyId: number; defId: string; x: number; y: number };
  'player:hit': { damage: number; shieldAbsorbed: number; hpLost: number };
  'player:died': { kills: number; levelLabel: string };
  'room:entered': { roomId: number; type: string };
  'room:cleared': { roomId: number };
  'level:completed': { world: number; level: number };
  'hud:vitals': VitalsSnapshot;
  'hud:toast': { text: string };
  /** HUD je připravený poslouchat – scéna běhu mu pošle počáteční stav. */
  'hud:ready': Record<string, never>;
  'run:info': { seed: number; levelLabel: string };
  /** Hráč ukončil běh z pauzy (odchod do menu) – vyhodnotí se jako konec běhu. */
  'run:abandon': Record<string, never>;
  'minimap:update': MinimapView;
  /** Výzva k interakci (null = nic v dosahu). */
  'hud:prompt': { text: string; color: string } | null;
  'item:picked': { kind: string; id: string };
  'skill:used': { skillId: string };
  'weapon:fired': { weaponId: string; category: string };
  explosion: { x: number; y: number };
  'room:locked': { roomId: number };
  'boss:phase': { bossId: string; phase: number };
  'ui:click': Record<string, never>;
  'player:rolled': Record<string, never>;
  'element:combo': { combo: string };
  /** Splněná speciální místnost (oltář, prokletá truhla, výzva, tajná místnost). */
  'event:done': { kind: string };
  'settings:changed': Record<string, never>;
  'shield:broken': Record<string, never>;
  'level:started': { world: number; level: number; depth: number };
}

/** Jediná sdílená instance pro celou hru. */
export const bus = new EventBus<GameEvents>();
