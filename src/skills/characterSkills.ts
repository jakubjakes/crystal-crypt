import { normalize } from '../core/math';
import { Skill, type SkillContext } from './Skill';

/*
 * Skilly postav. Každý jen řekne scéně, co má udělat (SkillContext) – časování
 * (cooldown, trvání, náboje) řeší společná třída Skill.
 */

/** Paladin – Svatý štít: zlatá bariéra, po dobu trvání nezranitelný. */
export class HolyShield extends Skill {
  protected activate(ctx: SkillContext): void {
    ctx.setHolyShield(true);
  }
  protected override end(ctx: SkillContext): void {
    ctx.setHolyShield(false);
  }
}

/** Paladin – Boží trest: široký zlatý sek s velkým dosahem. */
export class DivineSmite extends Skill {
  protected activate(ctx: SkillContext): void {
    const d = this.def;
    ctx.groundSlam({
      damage: d.damage ?? 10,
      radiusTiles: d.radiusTiles ?? 3.5,
      stunSeconds: d.stunSeconds ?? 0,
    });
  }
}

/** Nekromant – Povstaňte: padlí nepřátelé vstanou jako stínoví vojáci. */
export class RaiseDead extends Skill {
  protected activate(ctx: SkillContext): void {
    ctx.raiseDead(this.def.count ?? 3);
  }
}

/** Nekromant – Propuštění duší: vojáci vybuchnou. */
export class ReleaseSouls extends Skill {
  protected activate(ctx: SkillContext): void {
    ctx.releaseSouls({ damage: this.def.damage ?? 8, radiusTiles: this.def.radiusTiles ?? 2 });
  }
}

/** Mág – Kultivace: meditace na místě, doplňuje manu a štít. */
export class Cultivation extends Skill {
  protected activate(ctx: SkillContext): void {
    ctx.setCultivating(this.def.manaPerSecond ?? 40);
  }
  protected override end(ctx: SkillContext): void {
    ctx.setCultivating(null);
  }
}

/** Viking – Válečný pokřik: odhodí a omráčí nepřátele kolem, doplní štít. */
export class WarCry extends Skill {
  protected activate(ctx: SkillContext): void {
    ctx.warCry({ radiusTiles: this.def.radiusTiles ?? 3, stunSeconds: this.def.stunSeconds ?? 1 });
  }
}

/** Viking – Hod sekerou: proletí nepřáteli a vrátí se. */
export class AxeThrow extends Skill {
  protected activate(ctx: SkillContext): void {
    ctx.throwAxe({ damage: this.def.damage ?? 7, rangeTiles: this.def.rangeTiles ?? 6 });
  }
}

/** Šermíř – Výpad: nezranitelný dash, na konci sek kolem sebe. */
export class Lunge extends Skill {
  protected activate(ctx: SkillContext): void {
    const m = ctx.moveDir();
    const dir = m.x !== 0 || m.y !== 0 ? normalize(m) : ctx.aimDir();
    ctx.setInvulnerable(true);
    ctx.dash(dir, this.def.dashTiles ?? 4, this.def.dashTime ?? 0.2);
  }
  protected override end(ctx: SkillContext): void {
    ctx.setInvulnerable(false);
    ctx.strikeAround({ damage: this.def.damage ?? 5, radiusTiles: this.def.radiusTiles ?? 1.8 });
  }
}
