/** Zlato v běhu. Po smrti propadá (meta-měna gemy přijde v M8). */
export class Wallet {
  constructor(public gold = 0) {}

  add(amount: number): void {
    this.gold += Math.max(0, amount);
  }

  /** Zaplatí, pokud je dost zlata. */
  trySpend(amount: number): boolean {
    if (amount > this.gold) return false;
    this.gold -= amount;
    return true;
  }
}
