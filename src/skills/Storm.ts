import { Skill, type SkillContext } from './Skill';

/** Mág – Bouře: řetězový blesk přes víc nepřátel + omráčení. Silné na skupiny, slabé na jeden cíl. */
export class Storm extends Skill {
  protected activate(ctx: SkillContext): void {
    const d = this.def;
    ctx.chainLightning({
      targets: d.chainTargets ?? 6,
      damage: d.chainDamage ?? 6,
      rangeTiles: d.chainRangeTiles ?? 4,
      stunSeconds: d.stunSeconds ?? 1,
    });
  }
}
