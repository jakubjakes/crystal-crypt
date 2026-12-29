import type { Rng } from '../core/rng';
import type { EnemyDef } from '../data/schemas';
import { ChaserBrain } from './behaviors/ChaserBrain';
import { KamikazeBrain } from './behaviors/KamikazeBrain';
import { KiterBrain } from './behaviors/KiterBrain';
import { SpawnerBrain } from './behaviors/SpawnerBrain';
import { TurretBrain } from './behaviors/TurretBrain';
import type { EnemyBrain } from './EnemyBrain';

/** Továrna: podle `behavior` z JSON vytvoří správný mozek. */
export function createBrain(def: EnemyDef, rng: Rng): EnemyBrain {
  switch (def.behavior) {
    case 'chaser':
      return new ChaserBrain(def, rng);
    case 'ranged_kiter':
      return new KiterBrain(def, rng);
    case 'kamikaze':
      return new KamikazeBrain(def, rng);
    case 'spawner':
      return new SpawnerBrain(def, rng);
    case 'turret':
      return new TurretBrain(def, rng);
  }
}
