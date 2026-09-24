import { countField, htmlField, textField } from "./fields.js";

const fields = foundry.data.fields;

/**
 * Fields every item type shares. `source` names the book and page an entry
 * comes from; docs/LEGAL.md explains why every compendium entry carries it.
 */
class DescribedModel extends foundry.abstract.TypeDataModel {
	static defineSchema() {
		return {
			description: htmlField(),
			source: textField()
		};
	}
}

/**
 * A base, expert or master class. Its table (BAB, saves, Defense, Initiative,
 * Wealth, gear picks and abilities per level) arrives with milestone M3.
 */
export class ClassModel extends DescribedModel {
	static defineSchema() {
		return {
			...super.defineSchema(),
			tier: new fields.StringField({ required: true, initial: "base", choices: ["base", "expert", "master"] }),
			levels: countField({ initial: 1, max: 20 })
		};
	}
}

/** The adjective half of an Origin, such as Adaptable (p19). */
export class TalentModel extends DescribedModel {}

/** The noun half of an Origin, such as Hot Rodder (p19). */
export class SpecialtyModel extends DescribedModel {}

/** A feat and the tree it belongs to (Chapter 3). */
export class FeatModel extends DescribedModel {
	static defineSchema() {
		return {
			...super.defineSchema(),
			tree: textField(),
			prerequisites: textField()
		};
	}
}

/** A weapon. The full column set from the gear tables arrives with milestone M4. */
export class WeaponModel extends DescribedModel {
	static defineSchema() {
		return {
			...super.defineSchema(),
			damage: textField(),
			caliber: countField({ initial: 1, max: 5 })
		};
	}
}

/** Armor, rated by damage reduction. */
export class ArmorModel extends DescribedModel {
	static defineSchema() {
		return {
			...super.defineSchema(),
			damageReduction: countField(),
			caliber: countField({ initial: 1, max: 5 })
		};
	}
}

/** Anything else picked for a mission: electronics, gadgets, tradecraft and so on. */
export class GearModel extends DescribedModel {
	static defineSchema() {
		return {
			...super.defineSchema(),
			caliber: countField({ initial: 1, max: 5 })
		};
	}
}
