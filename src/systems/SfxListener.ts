import { bus } from '../core/EventBus';
import { sfx } from './AudioSystem';

/**
 * Zvuky jen poslouchají události (event bus) – žádný herní systém o zvuku neví.
 * Přihlašuje se jednou za běh aplikace.
 */
let wired = false;

export function wireSfx(): void {
  if (wired) return;
  wired = true;
  // Zbraně na blízko mají zvuk seku, magie (hole, hůlky, tomy) zvuk hole.
  const MELEE = ['melee', 'dagger', 'greatsword', 'blunt'];
  const MAGIC = ['staff', 'wand', 'tome'];
  bus.on('weapon:fired', (e) => {
    if (MELEE.includes(e.category)) return sfx('slash');
    const kind = MAGIC.includes(e.category)
      ? 'staff'
      : ['pistol', 'smg', 'shotgun', 'sniper'].includes(e.category)
        ? e.category
        : 'pistol';
    sfx(`shoot_${kind}`);
  });
  bus.on('damage:dealt', (e) => sfx(e.crit ? 'crit' : 'hit'));
  bus.on('enemy:killed', () => sfx('enemy_death'));
  bus.on('player:hit', () => sfx('player_hit'));
  bus.on('shield:broken', () => sfx('shield_break'));
  bus.on('player:rolled', () => sfx('ui'));
  bus.on('item:picked', (e) =>
    sfx(e.kind === 'coin' ? 'coin' : e.kind === 'energy' ? 'energy' : 'pickup'),
  );
  bus.on('skill:used', () => sfx('skill'));
  bus.on('explosion', () => sfx('explosion'));
  bus.on('room:locked', () => sfx('door'));
  bus.on('room:cleared', () => sfx('room_clear'));
  bus.on('level:completed', () => sfx('portal'));
  bus.on('boss:phase', () => sfx('boss_roar'));
  bus.on('ui:click', () => sfx('ui'));
}
