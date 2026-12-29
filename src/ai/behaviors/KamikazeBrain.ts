import { EnemyBrain, type BrainInput, type BrainOutput } from '../EnemyBrain';

/** Kamikadze: rozběhne se k hráči, zabliká (pojistka) a vybuchne. */
export class KamikazeBrain extends EnemyBrain {
  protected think(input: BrainInput, out: BrainOutput): BrainOutput {
    const ex = this.def.explode!;
    const fsm = this.fsm;

    if (fsm.is('chase')) {
      out.move = this.towards(input);
      if (this.dist(input) <= ex.triggerTiles) fsm.enter('telegraph', ex.fuse);
    }
    if (fsm.is('telegraph')) {
      out.telegraph = true;
      out.move = this.towards(input);
      out.speedScale = 0.3; // pomalu se doplazí – dá se mu utéct
      if (fsm.expired) {
        out.explode = true;
        fsm.enter('dead');
      }
    }
    return out;
  }
}
