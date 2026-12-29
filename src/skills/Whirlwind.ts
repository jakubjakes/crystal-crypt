import { Skill, type SkillContext } from './Skill';

/** Šermíř – Vichřice: na chvíli se točí, zraňuje vše kolem a ničí střely v dosahu. */
export class Whirlwind extends Skill {
  protected activate(ctx: SkillContext): void {
    const d = this.def;
    ctx.setWhirlwind({
      radiusTiles: d.whirlRadiusTiles ?? 2.2,
      damage: d.whirlDamage ?? 4,
      interval: d.whirlInterval ?? 0.2,
    });
  }

  protected override end(ctx: SkillContext): void {
    ctx.setWhirlwind(null);
  }
}
