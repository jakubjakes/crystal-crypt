/**
 * Kumulativní režim čísel poškození: zásahy do stejného cíle v krátkém okně
 * se sčítají do jednoho čísla (místo spousty malých čísel).
 */
export class CumulativeNumbers {
  private entries = new Map<number, { total: number; until: number; crit: boolean }>();

  constructor(private readonly windowSeconds = 0.6) {}

  /** Přičte zásah; vrátí aktuální součet a jestli jde o nové číslo. */
  add(
    targetId: number,
    amount: number,
    crit: boolean,
    now: number,
  ): { total: number; isNew: boolean; crit: boolean } {
    const e = this.entries.get(targetId);
    if (e && e.until >= now) {
      e.total += amount;
      e.until = now + this.windowSeconds;
      e.crit ||= crit;
      return { total: e.total, isNew: false, crit: e.crit };
    }
    this.entries.set(targetId, { total: amount, until: now + this.windowSeconds, crit });
    return { total: amount, isNew: true, crit };
  }

  /** Úklid starých záznamů (volat občas). */
  prune(now: number): void {
    for (const [k, e] of this.entries) if (e.until < now) this.entries.delete(k);
  }
}
