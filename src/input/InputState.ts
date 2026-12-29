import type { Vec2 } from '../core/math';

/**
 * Abstraktní vstup. Herní logika čte JEN tento objekt, nikdy přímo klávesy.
 * Díky tomu půjde později přidat gamepad, dotyk nebo síťového hráče (co-op)
 * bez změny herní logiky.
 */
export interface InputState {
  /** Směr pohybu, délka 0–1. */
  move: Vec2;
  /** Směr ručního míření (jednotkový vektor), nebo null = žádné ruční míření. */
  aim: Vec2 | null;
  fire: boolean;
  skill: boolean;
  /** Druhý skill postavy (klávesa F). */
  skill2: boolean;
  /** Jednorázové akce (true jen v ticku, kdy byla klávesa stisknuta). */
  swap: boolean;
  interact: boolean;
  /** Přepnutí auto-aim / ruční míření (jen PC). */
  toggleAutoAim: boolean;
  /** Úskok (Shift) – jednorázová akce. */
  roll: boolean;
}

export const emptyInput = (): InputState => ({
  move: { x: 0, y: 0 },
  aim: null,
  fire: false,
  skill: false,
  skill2: false,
  swap: false,
  interact: false,
  toggleAutoAim: false,
  roll: false,
});
