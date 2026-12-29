import { EnemyBrain, type BrainInput, type BrainOutput } from '../EnemyBrain';

const SUMMON_TELEGRAPH = 0.5;

/** Totem: stojí na místě a každých `interval` s vyvolá slabé jednotky. */
export class SpawnerBrain extends EnemyBrain {
  protected override onReady(): void {
    // První vyvolání až po polovině intervalu – hráč má chvíli na reakci.
    this.fsm.enter('cooldown', this.def.summon!.interval / 2);
  }

  protected think(_input: BrainInput, out: BrainOutput): BrainOutput {
    const fsm = this.fsm;
    if (fsm.is('cooldown') && fsm.expired) fsm.enter('telegraph', SUMMON_TELEGRAPH);
    if (fsm.is('chase')) fsm.enter('telegraph', SUMMON_TELEGRAPH);
    if (fsm.is('telegraph')) {
      out.telegraph = true;
      if (fsm.expired) {
        out.summon = true;
        fsm.enter('cooldown', this.def.summon!.interval);
      }
    }
    return out;
  }
}
