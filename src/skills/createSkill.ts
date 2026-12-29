import type { CharacterDef, SkillDef } from '../data/schemas';
import {
  AxeThrow,
  Cultivation,
  DivineSmite,
  HolyShield,
  Lunge,
  RaiseDead,
  ReleaseSouls,
  WarCry,
} from './characterSkills';
import type { Skill } from './Skill';
import { Storm } from './Storm';
import { Whirlwind } from './Whirlwind';

/** Vytvoří skill podle dat. Cooldown a trvání čte z funkcí (StatSystem: báze + vylepšení + buffy). */
export function createSkillFromDef(
  def: SkillDef,
  cooldownOf: () => number,
  durationMul: () => number = () => 1,
): Skill {
  switch (def.id) {
    case 'holy_shield':
      return new HolyShield(def, cooldownOf, durationMul);
    case 'divine_smite':
      return new DivineSmite(def, cooldownOf, durationMul);
    case 'raise_dead':
      return new RaiseDead(def, cooldownOf, durationMul);
    case 'release_souls':
      return new ReleaseSouls(def, cooldownOf, durationMul);
    case 'storm':
      return new Storm(def, cooldownOf, durationMul);
    case 'cultivation':
      return new Cultivation(def, cooldownOf, durationMul);
    case 'war_cry':
      return new WarCry(def, cooldownOf, durationMul);
    case 'axe_throw':
      return new AxeThrow(def, cooldownOf, durationMul);
    case 'whirlwind':
      return new Whirlwind(def, cooldownOf, durationMul);
    case 'lunge':
      return new Lunge(def, cooldownOf, durationMul);
  }
}

/** Oba skilly postavy: [hlavní (Mezerník/PTM), druhý (F)]. */
export function createSkills(
  character: CharacterDef,
  cooldownOf: (base: number) => number,
  durationMul: () => number = () => 1,
): [Skill, Skill] {
  return [
    createSkillFromDef(character.skill, () => cooldownOf(character.skill.cooldown), durationMul),
    createSkillFromDef(character.skill2, () => cooldownOf(character.skill2.cooldown), durationMul),
  ];
}
