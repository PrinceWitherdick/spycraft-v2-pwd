import { CLASS_TIERS, FEAT_TREES, GRANT_TYPES, SKILLS, VITALITY_DICE } from "../config.js";
import { CLASS_TABLE_NUMBERS, abilityKey, blankClassRow, maxClassLevel } from "../rules/classes.js";
import { featChain, parsePrerequisites } from "../rules/prerequisites.js";
import { countField, htmlField, signedField, textField } from "./fields.js";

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

/** One row of a class table (p31). Every number is the running total at that class level. */
function classLevelField() {
	return new fields.SchemaField({
		...Object.fromEntries(CLASS_TABLE_NUMBERS.map((key) => [key, countField()])),
		// Gear picks as the book writes them, e.g. "2G, 1E".
		gear: textField(),
		abilities: textField()
	});
}

/**
 * A base, expert or master class (p28–31). Its levels live on the item as a
 * table; which of them an agent has comes from the agent's own record of
 * Career Levels, so the same item works in a compendium and on a sheet.
 */
export class ClassModel extends DescribedModel {
	static defineSchema() {
		return {
			...super.defineSchema(),
			tier: new fields.StringField({ required: true, initial: "base", choices: CLASS_TIERS }),
			abbreviation: textField(),
			vitalityDie: new fields.NumberField({ required: true, nullable: false, integer: true, initial: 10, choices: VITALITY_DICE }),
			// Skill points per level before the Int modifier; four times as many at Career Level 1.
			skillPoints: countField({ initial: 6 }),
			// Weapon proficiencies, gained only if this is the character's first class (p30).
			proficiencies: countField({ initial: 4 }),
			classSkills: new fields.SetField(new fields.StringField({ choices: Object.keys(SKILLS) })),
			// The core ability's name; its description is in `abilities` with the rest.
			coreAbility: textField(),
			// Expert classes list what a character needs to enter them (p66), in the
			// shorthand module/rules/prerequisites.js reads, e.g. "BAB +3, Intimidate 6".
			prerequisites: textField(),
			table: new fields.ArrayField(classLevelField(), {
				initial: () => Array.from({ length: maxClassLevel("base") }, blankClassRow)
			}),
			// What each ability named in the table does. The table's entries find
			// theirs by name, ignoring numerals, uses and notes (abilityKey).
			abilities: new fields.ArrayField(new fields.SchemaField({
				name: textField(),
				description: htmlField()
			}))
		};
	}

	/** The rows this tier of class uses. */
	get rows() {
		return this.table.slice(0, maxClassLevel(this.tier));
	}

	/**
	 * A class taken off an agent takes its Career Levels with it.
	 * @override
	 */
	_onDelete(options, userId) {
		super._onDelete(options, userId);
		const actor = this.parent.actor;
		if (!actor || userId !== game.user.id) return;
		const levels = actor.system._source.advancement;
		const advancement = levels.filter((entry) => entry.class !== this.parent.id);
		if (advancement.length !== levels.length) actor.update({ "system.advancement": advancement });
	}

	/** @override */
	prepareDerivedData() {
		this.requirements = parsePrerequisites(this.prerequisites);
	}

	/**
	 * The description of the ability a table entry names.
	 * @param {string} entry e.g. "Fortunes of war II"
	 * @returns {{name: string, description: string}|undefined}
	 */
	ability(entry) {
		const key = abilityKey(entry);
		return this.abilities.find((ability) => abilityKey(ability.name) === key);
	}
}

/**
 * The benefits a Talent or Specialty grants, as data (Table 1.2, p21). See
 * GRANT_TYPES in module/config.js for what each field means per type.
 */
function grantsField() {
	return new fields.ArrayField(new fields.SchemaField({
		type: new fields.StringField({ required: true, initial: "note", choices: Object.keys(GRANT_TYPES) }),
		key: textField(),
		// The player's pick when `key` is "any", "lowest" or "highest".
		choice: textField(),
		value: signedField(1),
		// Career Levels at which the bonus rises by 1, e.g. "4/8/12/16/20", or "each".
		levels: textField(),
		text: textField()
	}));
}

/**
 * Either half of an Origin (p19): a Talent, the adjective such as Adaptable,
 * or a Specialty, the noun such as Hot Rodder. Both are a list of grants.
 */
export class OriginModel extends DescribedModel {
	static defineSchema() {
		return { ...super.defineSchema(), grants: grantsField() };
	}

	/**
	 * An agent has one of each half (p19), so a new one replaces the old. That
	 * happens once the new one exists, so a vetoed or failed create keeps the
	 * old one; of several created together, the last is kept.
	 * @override
	 */
	_onCreate(data, options, userId) {
		super._onCreate(data, options, userId);
		const actor = this.parent.actor;
		if (!actor || userId !== game.user.id) return;
		const same = actor.items.filter((item) => item.type === this.parent.type);
		if (same.at(-1)?.id !== this.parent.id) return;
		const old = same.filter((item) => item.id !== this.parent.id).map((item) => item.id);
		if (old.length) actor.deleteEmbeddedDocuments("Item", old);
	}
}

/** A feat and the tree it belongs to (Chapter 3, p172–211). */
export class FeatModel extends DescribedModel {
	static defineSchema() {
		return {
			...super.defineSchema(),
			tree: new fields.StringField({ required: true, blank: true, initial: "", choices: FEAT_TREES }),
			// In the shorthand module/rules/prerequisites.js reads, e.g. "BAB +6, Cleave Basics".
			prerequisites: textField(),
			// On an agent: a class ability or Specialty granted this feat by name, which waives its prerequisites (p173).
			waived: new fields.BooleanField({ required: true, initial: false })
		};
	}

	/** @override */
	static migrateData(source) {
		// The scaffold stored the tree as free text, such as "Basic Combat".
		if (typeof source.tree === "string" && source.tree && !FEAT_TREES.includes(source.tree)) {
			const key = source.tree.replace(/\s+feats?$/i, "").toLowerCase().replace(/\s+(\w)/g, (_, letter) => letter.toUpperCase());
			source.tree = FEAT_TREES.includes(key) ? key : "";
		}
		return super.migrateData(source);
	}

	/** @override */
	prepareDerivedData() {
		this.requirements = parsePrerequisites(this.prerequisites);
		this.chain = featChain(this.parent?.name);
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
