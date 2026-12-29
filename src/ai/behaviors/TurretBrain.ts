import { EnemyBrain, type BrainInput, type BrainOutput } from '../EnemyBrain';

/** Rotující věž: stojí, střídá své útoky (kruh, spirála, rozpad) dokola. */
export class TurretBrain extends EnemyBrain {
  protected think(_input: BrainInput, out: BrainOutput): BrainOutput {
    // Kruhy a spirály míří všemi směry, takže výhled není potřeba.
    this.runAttackCycle(_input, out, true);
    return out;
  }
}
