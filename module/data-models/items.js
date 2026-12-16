import { CLASS_TIERS, FEAT_HOLDS, FEAT_TREES, GRANT_TYPES, ORIGIN_CATEGORIES, SKILLS, VITALITY_DICE } from "../config.js";
import { CLASS_TABLE_NUMBERS, abilityKey, blankClassRow, maxClassLevel } from "../rules/classes.js";
import { linkGrantChoices, upgradeOriginGrants } from "../rules/grants.js";
import { featChain, parsePrerequisites, sameOption } from "../rules/prerequisites.js";
import { possessionPick } from "../rules/own-gear.js";
import { countField, htmlField, rulesField, signedField, textField } from "./fields.js";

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
				description: htmlField(),
				// What the ability does, as data (module/rules/feat-rules.js).
				grants: grantsField(),
				rules: rulesField(),
				options: optionsField(),
				// How options are picked: one each time it's gained (""), the same again if wanted; likewise but each only
				// once ("distinct": Mad Skillz, p38); as many as the table entry's parentheses say, all different ("cell":
				// Versatility (4 skills), p41); or one for good ("once": Field of Expertise, p86).
				slots: textField(),
				// The ability's own picks beside its options: `count` of a `kind`, and 1 more each time the option `more`
				// is chosen (Weapon Specialist's proficiencies, p51; M80). Its rules name them as "@abilityPicks". Left out
				// of an ability that asks for none, so the other abilities' data stays as it was.
				picks: new fields.SchemaField({ count: countField(), kind: textField(), more: textField() }, { required: false, nullable: true }),
				// The Cross-Class Ability's picks, each another class's ability with its data (module/rules/cross-class.js, p42).
				crossClass: new fields.ArrayField(new fields.ObjectField())
			})),
			// On an agent: the option chosen each time an ability with options was gained, by ability key.
			picks: new fields.ArrayField(new fields.SchemaField({ ability: textField(), option: textField() })),
			// Raised whenever the abilities' data changes, so owned copies take the compendium's again (syncRules).
			rulesVersion: countField()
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
		text: textField(),
		// A feat's or class ability's: a formula for the value (module/rules/feat-rules.js resolveValue), and the
		// option it belongs to, "" for always.
		formula: textField(),
		option: textField(),
		// A class ability's: the class level it comes at (Glib Explanation's later masteries, p68), and for a feat it
		// names, the option that feat must take (CSI's Examiner, p72). An origin's: the Career Level it comes at (a
		// Talent's first wound point at Level 1, p20–22).
		minLevel: countField(),
		// An attribute grant's ceiling: it never raises the score past this (Test Subject's 20, p27); 0 for none.
		max: countField(),
		// An origin's: the grant, counted from 1, whose choice this one takes, so one skill is chosen for both (Gifted's
		// class skill and result cap, p22; F-302); 0 for none.
		sameAs: countField(),
		// A note's: it asks the player to name something, which `choice` holds (Clergyman's religion, p23; F-333).
		asks: new fields.BooleanField({ required: true, initial: false }),
		featOption: textField(),
		// One copy for each option chosen, its key in place of "@option" (Field of Expertise's key skill, p86).
		eachOption: new fields.BooleanField({ required: true, initial: false }),
		// A class ability's class skill that prices every class's levels from when it came, not only its own class's
		// (the Virtuoso's "class skills for you", p87; module/rules/ability-class-skills.js).
		everyClass: new fields.BooleanField({ required: true, initial: false })
	}));
}

/**
 * The options a feat or class ability offers, such as Armor Basics' armor types: a key and a label. A class ability's
 * option may ask for picks of its own once chosen (Hard-Wired's 3 Hacker class skills, p39): how many, and of what,
 * "classSkill" or "skill" (module/rules/feat-rules.js optionPickKey).
 */
function optionsField() {
	return new fields.ArrayField(new fields.SchemaField({
		key: textField(), label: textField(),
		picks: new fields.SchemaField({ count: countField(), kind: textField() })
	}));
}

/**
 * Either half of an Origin (p19): a Talent, the adjective such as Adaptable,
 * or a Specialty, the noun such as Hot Rodder. Both are a list of grants, and
 * rules for what depends on the moment, as a feat's (module/rules/feat-rules.js):
 * a once-a-session disposition shift, a free hint, a bonus with one action.
 */
export class OriginModel extends DescribedModel {
	static defineSchema() {
		return {
			...super.defineSchema(),
			// The kind the builder's Origin step filters by (ORIGIN_CATEGORIES), "" for none. Either half's kinds are
			// valid, since one model serves both.
			category: new fields.StringField({
				required: true, blank: true, initial: "", choices: ["", ...Object.values(ORIGIN_CATEGORIES).flat()]
			}),
			grants: grantsField(),
			rules: rulesField(),
			// Options the player picks from, each with rules of its own (`option`), and how many: Test Subject's 2 NPC
			// qualities (p27; M112). An option may ask a pick of its own (camouflaged's terrain): `picks.kind` names
			// which (module/rules/origin-options.js ORIGIN_PICK_KINDS).
			options: optionsField(),
			optionCount: countField(),
			// The player's: each option picked, and its own pick where it asks for one.
			picks: new fields.ArrayField(new fields.SchemaField({ option: textField(), pick: textField() })),
			// Raised whenever the rules or grants change, so owned copies take the compendium's again (syncRules).
			rulesVersion: countField()
		};
	}

	/**
	 * Benefits that were notes before their grant types existed become typed
	 * grants, on owned copies as well as the compendium's.
	 * @override
	 */
	static migrateData(source) {
		if (Array.isArray(source.grants)) source.grants = upgradeOriginGrants(source.grants);
		return super.migrateData(source);
	}

	/** A grant that shares another's choice takes it (Gifted's one skill, p22; F-302). */
	prepareDerivedData() {
		super.prepareDerivedData?.();
		linkGrantChoices(this.grants);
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
			waived: new fields.BooleanField({ required: true, initial: false }),
			// On an agent: held for good, or as a temporary or virtual feat, which meet fewer prerequisites (p173).
			held: new fields.StringField({ required: true, blank: false, initial: "permanent", choices: FEAT_HOLDS }),
			// On an agent: the tree the feat choice it fills is limited to, such as a Specialty's "any Style feat";
			// "" for a free choice. Some campaign qualities open other trees to such choices (p408–410).
			choiceTree: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...FEAT_TREES] }),
			// What the feat does, as data (module/rules/feat-rules.js): grants as an origin's, and rules.
			grants: grantsField(),
			rules: rulesField(),
			// Choices the feat offers ("Pick 1 armor type"), and what kind of thing it names, such as a proficiency.
			options: optionsField(),
			pickKind: textField(),
			// Picks the feat may not name, such as Weapon Focus's Unarmed (p178).
			pickExclude: new fields.ArrayField(new fields.StringField({ required: true, blank: false })),
			// May be taken more than once ("Special: You may take this feat…").
			repeatable: new fields.BooleanField({ required: true, initial: false }),
			// The most copies a repeatable feat may be held in ("up to 3 times"); null for no limit (p178, p193; M138).
			maxTimes: new fields.NumberField({ required: false, nullable: true, integer: true, min: 1, initial: null }),
			// Each copy of a repeatable feat needs another option or pick ("each time choosing 1 new gear category").
			repeatsDiffer: new fields.BooleanField({ required: true, initial: false }),
			// On an agent: the option chosen, and the thing it names.
			choice: textField(),
			pick: textField(),
			// A Possession pick's one item, by id, beside its name in `pick` (Favored, Signature and Trademark Gear each
			// choose 1 item, p199; F-153). "" for a pick typed, or made before.
			pickItem: textField(),
			// Raised whenever the feat's data changes, so owned copies take the compendium's again (syncRules).
			rulesVersion: countField()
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

	/**
	 * A feat an agent's class ability names for one of its options takes that option, its prerequisites waived
	 * (CSI's skill masteries for Examiner, p72; module/rules/agent.js unmetFeatOptions).
	 * @override
	 */
	async _preCreate(data, options, user) {
		if ((await super._preCreate(data, options, user)) === false) return false;
		const actor = this.parent?.actor;
		if (actor?.type !== "agent" || this.choice) return;
		const name = String(this.parent.name ?? "").toLowerCase();
		const named = (actor.system.allowances?.feats?.options ?? []).find((entry) => entry.name.toLowerCase() === name);
		if (named && this.options.some((option) => option.key === named.option)) {
			this.parent.updateSource({ "system.choice": named.option, "system.waived": true });
			return;
		}
		// One whose "(same)" prerequisite's feat chose already takes that option (Master's Art, p189; F-180).
		const held = actor.items.filter((item) => item.type === "feat").map((item) => ({ name: item.name, choice: item.system.choice }));
		const same = sameOption({ requirements: parsePrerequisites(this.prerequisites), choice: "" }, held);
		if (same && this.options.some((option) => option.key === same)) this.parent.updateSource({ "system.choice": same });
	}

	/**
	 * A Possession pick made from its select names one item by id (F-153, p199): the feat keeps the item's name as its
	 * pick and its id as `pickItem`. A typed name names none.
	 * @override
	 */
	async _preUpdate(changes, options, user) {
		if ((await super._preUpdate(changes, options, user)) === false) return false;
		const value = changes.system?.pick;
		if (value === undefined || this.pickKind !== "possession") return;
		const actor = this.parent?.actor;
		const possessions = (actor?.items ?? []).filter((item) => item.system?.pick?.source === "possession").map((item) => ({ id: item.id, name: item.name }));
		Object.assign(changes.system, possessionPick(value, possessions));
	}

	/** Whether the feat's option or pick is still to be made; until then it does only what needs neither. */
	get unchosen() {
		return (this.options.length > 0 && !this.choice) || (Boolean(this.pickKind) && !this.pick);
	}
}
