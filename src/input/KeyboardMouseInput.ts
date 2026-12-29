import Phaser from 'phaser';
import { normalize, type Vec2 } from '../core/math';
import type { InputState } from './InputState';

type Key = Phaser.Input.Keyboard.Key;

/**
 * Klávesnice + myš → InputState.
 * WASD/šipky pohyb, myš míří, LMB útok, RMB/mezerník skill, Shift úskok, Q výměna, E interakce, T auto-aim.
 */
export class KeyboardMouseInput {
  private readonly keys: Record<
    'up' | 'down' | 'left' | 'right' | 'up2' | 'down2' | 'left2' | 'right2',
    Key
  > &
    Record<'skill' | 'skill2', Key>;

  /**
   * Jednorázové akce zachycené z událostí keydown. Phaser.JustDown by krátký stisk
   * (klávesa dolů i nahoru mezi dvěma snímky) ztratil, protože keyup příznak smaže.
   * Událost se ztratit nemůže – read() ji vyzvedne v nejbližším ticku.
   */
  private pending = { swap: false, interact: false, toggleAutoAim: false, roll: false };

  constructor(
    private readonly scene: Phaser.Scene,
    /** Odkud se počítá směr k myši (pozice hráče ve světě). */
    private readonly getAimOrigin: () => Vec2,
  ) {
    const kb = scene.input.keyboard;
    if (!kb) throw new Error('Klávesnice není k dispozici');
    this.keys = kb.addKeys({
      up: 'W',
      down: 'S',
      left: 'A',
      right: 'D',
      up2: 'UP',
      down2: 'DOWN',
      left2: 'LEFT',
      right2: 'RIGHT',
      skill: 'SPACE',
      skill2: 'F',
    }) as KeyboardMouseInput['keys'];
    const handlers: [string, () => void][] = [
      ['keydown-Q', () => (this.pending.swap = true)],
      ['keydown-E', () => (this.pending.interact = true)],
      ['keydown-T', () => (this.pending.toggleAutoAim = true)],
      ['keydown-SHIFT', () => (this.pending.roll = true)],
    ];
    handlers.forEach(([ev, fn]) => kb.on(ev, fn));
    // Při restartu scény posluchače odebereme, ať se nehromadí.
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      handlers.forEach(([ev, fn]) => kb.off(ev, fn)),
    );
    scene.input.mouse?.disableContextMenu(); // pravé tlačítko = skill, ne menu
  }

  read(): InputState {
    const k = this.keys;
    const pointer = this.scene.input.activePointer;

    const mx =
      (k.right.isDown || k.right2.isDown ? 1 : 0) - (k.left.isDown || k.left2.isDown ? 1 : 0);
    const my = (k.down.isDown || k.down2.isDown ? 1 : 0) - (k.up.isDown || k.up2.isDown ? 1 : 0);

    // Pozice myši ve světě (kamera se hýbe, proto přepočet).
    pointer.updateWorldPoint(this.scene.cameras.main);
    const origin = this.getAimOrigin();
    const toMouse = { x: pointer.worldX - origin.x, y: pointer.worldY - origin.y };

    const once = this.pending;
    this.pending = { swap: false, interact: false, toggleAutoAim: false, roll: false };

    return {
      move: normalize({ x: mx, y: my }), // diagonála není rychlejší
      aim: toMouse.x === 0 && toMouse.y === 0 ? null : normalize(toMouse),
      fire: pointer.leftButtonDown(),
      skill: pointer.rightButtonDown() || k.skill.isDown,
      skill2: k.skill2.isDown,
      ...once,
    };
  }
}
