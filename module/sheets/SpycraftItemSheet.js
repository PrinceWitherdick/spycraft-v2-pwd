import { CLASS_TIERS, FEAT_TREES, GRANT_TYPES, ORIGIN_TYPES, SKILLS, VITALITY_DICE } from "../config.js";
import { t } from "../i18n.js";
import { CLASS_TABLE_NUMBERS, abilityKey, abilityLevels, blankClassRow, maxClassLevel } from "../rules/classes.js";
import { OPEN_KEYS } from "../rules/grants.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { describeGrant, grantChoiceOptions, grantKeyOptions } from "./grant-labels.js";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ItemSheetV2 } = foundry.applications.sheets;

/** What the add buttons put in each editable list. */
const NEW_ENTRIES = {
	grants: () => ({ type: "note" }),
	abilities: () => ({ name: t("spycraft.class.newAbility"), description: "" })
};

/**
 * The sheet for every item type: name, picture, source and description,
 * plus a class's table and details, or a Talent's or Specialty's grants.
 */
export class SpycraftItemSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
	static DEFAULT_OPTIONS = {
		classes: [SYSTEM_ID, "spycraft", "spycraft-item-window"],
		position: { width: 520, height: 620 },
		window: { resizable: true },
		form: { submitOnChange: true },
		actions: {
			addEntry: SpycraftItemSheet.#onAddEntry,
			removeEntry: SpycraftItemSheet.#onRemoveEntry
		}
	};

	// The window scrolls as a whole; see .spycraft-item-window in the stylesheet.
	static PARTS = {
		header: { template: templatePath("item/header.hbs") },
		class: { template: templatePath("item/class.hbs") },
		feat: { template: templatePath("item/feat.hbs") },
		grants: { template: templatePath("item/grants.hbs") },
		description: { template: templatePath("item/description.hbs") },
		abilities: { template: templatePath("item/abilities.hbs") }
	};

	/** @override */
	_initializeApplicationOptions(options) {
		options = super._initializeApplicationOptions(options);
		// A class table has nine columns.
		if (options.document?.type === "class") options.position.width = 820;
		return options;
	}

	/** @override */
	_configureRenderParts(options) {
		const parts = super._configureRenderParts(options);
		if (this.item.type !== "class") {
			delete parts.class;
			delete parts.abilities;
		}
		if (this.item.type !== "feat") delete parts.feat;
		if (!ORIGIN_TYPES.includes(this.item.type)) delete parts.grants;
		return parts;
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const item = this.item;

		Object.assign(context, {
			item,
			system: item.system,
			typeLabel: t(`TYPES.Item.${item.type}`),
			enrichedDescription: await foundry.applications.ux.TextEditor.implementation.enrichHTML(item.system.description, {
				secrets: item.isOwner,
				relativeTo: item
			})
		});
		if (item.type === "class") Object.assign(context, this.#classContext(), { abilities: await this.#abilitiesContext() });
		if (item.type === "feat") Object.assign(context, this.#featContext());
		if (ORIGIN_TYPES.includes(item.type)) context.grants = this.#grantsContext();
		return context;
	}

	/**
	 * The feat's tree and its prerequisites, each marked met or unmet when the
	 * feat belongs to an agent.
	 */
	#featContext() {
		const system = this.item.system;
		const check = this.item.parent?.system.featChecks?.[this.item.id];
		const terms = check?.terms ?? system.requirements.map(({ text }) => ({ text, status: "neutral" }));
		return {
			treeOptions: FEAT_TREES.map((tree) => ({ value: tree, label: t(`spycraft.featTrees.${tree}`) })),
			chain: system.chain,
			owned: Boolean(this.item.parent),
			requirements: terms.map(({ text, status }) => ({ text, status, tooltip: t(`spycraft.feat.status.${status}`) }))
		};
	}

	/** Each ability's description, with the class levels whose table entries name it. */
	async #abilitiesContext() {
		const system = this.item.system;
		const levelsOf = new Map(abilityLevels(system.rows).map(({ key, levels }) => [key, levels]));
		const core = abilityKey(system.coreAbility);
		const { enrichHTML } = foundry.applications.ux.TextEditor.implementation;
		return Promise.all(system.abilities.map(async (ability, index) => {
			const key = abilityKey(ability.name);
			const levels = levelsOf.get(key) ?? [];
			return {
				...ability,
				index,
				levels: levels.join(", "),
				unused: !levels.length && key !== core,
				open: !ability.description,
				enriched: await enrichHTML(ability.description, { secrets: this.item.isOwner, relativeTo: this.item })
			};
		}));
	}

	/** The class's details and its table, padded out to the tier's number of levels. */
	#classContext() {
		const system = this.item.system;
		const columns = CLASS_TABLE_NUMBERS.map((key) => ({ key, label: t(`spycraft.classTable.${key}`) }));
		return {
			tierOptions: CLASS_TIERS.map((tier) => ({ value: tier, label: t(`spycraft.tiers.${tier}`) })),
			dieOptions: VITALITY_DICE.map((die) => ({ value: die, label: `d${die}` })),
			skillOptions: Object.keys(SKILLS).map((key) => ({
				value: key,
				label: t(`spycraft.skills.${key}`),
				selected: system.classSkills.has(key)
			})),
			columns,
			rows: Array.from({ length: maxClassLevel(system.tier) }, (_, index) => {
				const row = { ...blankClassRow(), ...system.table[index] };
				return {
					index,
					level: index + 1,
					numbers: columns.map(({ key, label }) => ({ key, label, value: row[key] })),
					gear: row.gear,
					abilities: row.abilities
				};
			})
		};
	}

	/**
	 * The form holds only the tier's rows of a class table, so merge them into
	 * the stored table: an expert's 10 rows mustn't drop a base class's 11–20
	 * when the tier is changed by mistake.
	 * @override
	 */
	_processFormData(event, form, formData) {
		const data = super._processFormData(event, form, formData);
		const rows = data.system?.table;
		if (this.item.type !== "class" || !rows) return data;
		const table = foundry.utils.deepClone(this.item.system._source.table);
		for (const [index, row] of Object.entries(rows)) table[Number(index)] = { ...blankClassRow(), ...table[index], ...row };
		data.system.table = Array.from(table, (row) => row ?? blankClassRow());
		return data;
	}

	/** One editable row per grant, with only the inputs its type uses showing. */
	#grantsContext() {
		const typeOptions = Object.keys(GRANT_TYPES).map((type) => ({ value: type, label: t(`spycraft.grants.types.${type}`) }));
		const careerLevel = this.item.parent?.system.careerLevel ?? 1;
		return this.item.system.grants.map((grant, index) => {
			const config = GRANT_TYPES[grant.type] ?? {};
			return {
				...grant,
				index,
				typeOptions,
				config,
				keyOptions: grantKeyOptions(grant.type),
				open: config.keys && OPEN_KEYS.includes(grant.key),
				choiceOptions: grantChoiceOptions(grant.type),
				summary: describeGrant(grant, careerLevel)
			};
		});
	}

	/** Add an entry to the list the button's `data-list` names. */
	static async #onAddEntry(_event, target) {
		const { list } = target.dataset;
		if (!(list in NEW_ENTRIES)) return;
		const entries = foundry.utils.deepClone(this.item.system._source[list]);
		entries.push(NEW_ENTRIES[list]());
		await this.item.update({ [`system.${list}`]: entries });
	}

	/** Remove the entry at `data-index` from the list `data-list` names. */
	static async #onRemoveEntry(_event, target) {
		const { list, index } = target.dataset;
		if (!(list in NEW_ENTRIES)) return;
		const entries = foundry.utils.deepClone(this.item.system._source[list]);
		entries.splice(Number(index), 1);
		await this.item.update({ [`system.${list}`]: entries });
	}
}
