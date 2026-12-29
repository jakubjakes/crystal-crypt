/** Energie (mana) – každý výstřel stojí `energyCost` zbraně. */
export class Energy {
  current: number;

  constructor(public max: number) {
    this.current = max;
  }

  /** Zbraně s cenou 0 vystřelí vždy. Jinak jen pokud je dost energie. */
  tryConsume(cost: number): boolean {
    if (cost <= 0) return true;
    if (this.current < cost) return false;
    this.current -= cost;
    return true;
  }

  restore(amount: number): void {
    this.current = Math.min(this.max, this.current + amount);
  }
}
