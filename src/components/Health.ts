/** Zdraví. Samo se neobnovuje – léčí jen lektvary a efekty. */
export class Health {
  current: number;

  constructor(public max: number) {
    this.current = max;
  }

  get isDead(): boolean {
    return this.current <= 0;
  }

  /** Odečte poškození a vrátí, kolik se skutečně odečetlo. */
  damage(amount: number): number {
    const lost = Math.min(this.current, Math.max(0, amount));
    this.current -= lost;
    return lost;
  }

  heal(amount: number): void {
    this.current = Math.min(this.max, this.current + Math.max(0, amount));
  }
}
