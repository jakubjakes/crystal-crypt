import { EnemyBrain, type BrainInput, type BrainOutput } from '../EnemyBrain';

/** Honič: jde po cestě A* k hráči a zraňuje dotykem. */
export class ChaserBrain extends EnemyBrain {
  protected think(input: BrainInput, out: BrainOutput): BrainOutput {
    out.move = this.towards(input);
    return out;
  }
}
