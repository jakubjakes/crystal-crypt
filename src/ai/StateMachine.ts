/**
 * Minimalistický stavový automat: aktuální stav, jak dlouho v něm jsme
 * a jak dlouho v něm máme zůstat (u časovaných stavů jako Telegraph nebo Cooldown).
 */
export class StateMachine<S extends string> {
  private current: S;
  /** Čas strávený v aktuálním stavu (s). */
  time = 0;
  /** Plánovaná délka stavu (s); Infinity = dokud ho logika sama nezmění. */
  duration = Infinity;

  constructor(initial: S) {
    this.current = initial;
  }

  get state(): S {
    return this.current;
  }

  /** Přejde do stavu (i do stejného – časovač se vynuluje). */
  enter(state: S, duration = Infinity): void {
    this.current = state;
    this.time = 0;
    this.duration = duration;
  }

  tick(dt: number): void {
    this.time += dt;
  }

  /** Uplynula plánovaná délka stavu? */
  get expired(): boolean {
    return this.time >= this.duration;
  }

  is(...states: S[]): boolean {
    return states.includes(this.current);
  }
}
