import { normalize } from '../../core/math';
import { EnemyBrain, type BrainInput, type BrainOutput } from '../EnemyBrain';

/**
 * Střelec: drží si odstup `preferredRange` (např. 4–7 tilů). Moc blízko → couvá,
 * moc daleko nebo bez výhledu → přibližuje se, jinak krouží bokem. Střílí jen s výhledem.
 */
export class KiterBrain extends EnemyBrain {
  private strafeSign = 1;

  protected override onReady(): void {
    super.onReady();
    this.strafeSign = this.rng.chance(0.5) ? 1 : -1;
  }

  protected think(input: BrainInput, out: BrainOutput): BrainOutput {
    const [min, max] = this.def.preferredRange ?? [4, 7];
    const d = this.dist(input);

    this.runAttackCycle(input, out, input.los && d <= max + 1);

    // Při telegrafu a útoku stojí (hráč vidí, že se něco chystá).
    if (this.fsm.is('telegraph', 'attack')) return out;

    const to = normalize({ x: input.target.x - input.self.x, y: input.target.y - input.self.y });
    if (!input.los || d > max) out.move = this.towards(input);
    else if (d < min) out.move = { x: -to.x, y: -to.y };
    else {
      out.move = { x: -to.y * this.strafeSign, y: to.x * this.strafeSign };
      out.speedScale = 0.5;
    }
    return out;
  }
}
