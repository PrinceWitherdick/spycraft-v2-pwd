import {
	ARMOR_SLOTS,
	ATTRIBUTES,
	CALIBERS,
	CATEGORY_LETTERS,
	CLASS_TIERS,
	FEAT_HOLDS,
	FEAT_TREES,
	GEAR_TYPES,
	GRANT_TYPES,
	ORIGIN_CATEGORIES,
	ORIGIN_TYPES,
	PROFICIENCIES,
	SKILLS,
	UPGRADE_TARGETS,
	VEHICLE_TYPES,
	VITALITY_DICE
} from "../config.js";
import { activeCampaign } from "../actions/campaign.js";
import { setDoomDeadline } from "../actions/impending-doom.js";
import { postItemCard } from "../actions/item-card.js";
import { signed, t } from "../i18n.js";
import { bookTable, bookTextFor } from "../importer/book-text.js";
import { weaponKindArt } from "../importer/book-art.js";
import { AMMO_KINDS, AMMO_LOADS, chosenAmmo, stockpileReloads } from "../rules/ammo.js";
import { CLASS_TABLE_NUMBERS, abilityKey, abilityLevels, blankClassRow, countPicks, maxClassLevel, optionSlots, optionsForSlot } from "../rules/classes.js";
import { AMMO_PAYMENTS, ARMOR_TYPES, PICK_MODES, VEHICLE_RELOAD, vehicleReloadValue } from "../rules/gear.js";
import { SIZE_ORDER } from "../rules/gear-codes.js";
import { extremeChoices, isOpenGrant, tieTarget } from "../rules/grants.js";
import { crossClassSlots } from "../rules/cross-class.js";
import { FIELD_SLOTS } from "../rules/expertise.js";
import { OWN_PICKS, optionPickKey, ownPickCount } from "../rules/feat-rules.js";
import { VEHICLE_WEAPON_TYPES, WEAPON_CATEGORIES } from "../rules/weapons.js";
import { weaponKind } from "../rules/animation-preset.js";
import { EFFECT_KINDS } from "../rules/effect-catalogue.js";
import { caliberNumeral } from "../rules/wealth.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { GEAR_COLUMNS, GEAR_FLAGS, GEAR_LINKS, GEAR_TAIL, UPGRADE_COLUMNS } from "./gear-columns.js";
import { categoryLabel, categoryOptions, isWearable, kitSummary, pickSourceOptions } from "./gear-labels.js";
import { describeGrant, describeRule, grantChoiceOptions, grantKeyOptions, originPickContext } from "./grant-labels.js";
import { contactContext, subplotContext } from "./dossier-context.js";
import { EditModeMixin } from "./edit-mode.js";
import { featTreeLabel } from "./feat-labels.js";
import { chosenLabel, classFacts, contactFacts, featFacts, fittedTo, gearFacts, ownedFacts, subplotFacts } from "./item-facts.js";
import { strategyCardContext, strategyTexts } from "../apps/strategy-card.js";
import { FeatTreeApp } from "../apps/FeatTreeApp.js";
import { strategiesFor } from "../rules/conflict-strategies.js";
import { CONFLICT_KEYS } from "../rules/conflicts.js";
import { qualityTags } from "./quality-tags.js";
import { listFormData } from "./actor-sheets.js";
import { gearPlayContext, runGearPlay } from "./gear-play.js";
import { GEAR_KIND_CHOICES, kindFromName } from "../rules/gear-kinds.js";
import { mechanismChoices } from "../actions/gadgets.js";
import { COVER_LAYERS, GOGGLE_OPTICS } from "../rules/field-gear.js";
import { SCALED_CATEGORIES, WEAPON_SCALES, underbarrelFit } from "../rules/gear-fit.js";
import { FLAMETHROWER_FUELS } from "../rules/gear-rules.js";
import { TRAILER_KINDS, TRAILER_SLOTS } from "../rules/vehicle-upgrades.js";
import { bookBlocks } from "../rules/book-tables.js";

const { HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * An entry's text from the GC's import with its paragraphs and tables apart, for the book-text part to draw.
 * @param {{page: number, text: string, art?: string}|null} entry bookTextFor's.
 * @returns {object|null}
 */
const withBlocks = (entry) => entry && { ...entry, blocks: bookBlocks(entry.text) };
const { ItemSheetV2 } = foundry.applications.sheets;

/** What the add buttons put in each editable list. */
const NEW_ENTRIES = {
	grants: () => ({ type: "note" }),
	abilities: () => ({ name: t("spycraft.class.newAbility"), description: "" }),
	// A contact's new consultant or specialist, at the contact's grade now (p460).
	people: (item) => ({ kind: "consultant", grade: item.system.grade })
};

/**
 * The sheet for every item type. It opens to read (M194): the item's numbers, rules and description, with fields only
 * for what changes in play or is chosen on an agent. The title bar's switch turns it into the form that edits the
 * rest: name, picture, source and description, plus a class's table and details, or a Talent's or Specialty's grants.
 */
export class SpycraftItemSheet extends EditModeMixin(HandlebarsApplicationMixin(ItemSheetV2)) {
	static EDIT_MODE_HINT = "spycraft.item.editMode";

	/** They work on a sheet that can't be edited too, such as a locked compendium's feat. */
	static LOOK_ONLY = [...super.LOOK_ONLY, "showInTree", "showInChat", "viewLinked"];

	static DEFAULT_OPTIONS = {
		classes: [SYSTEM_ID, "spycraft", "spycraft-item-window"],
		position: { width: 520, height: 620 },
		window: { resizable: true },
		form: { submitOnChange: true },
		actions: {
			addEntry: SpycraftItemSheet.#onAddEntry,
			removeEntry: SpycraftItemSheet.#onRemoveEntry,
			gearPlay: SpycraftItemSheet.#onGearPlay,
			subplotPlay: SpycraftItemSheet.#onSubplotPlay,
			showInTree: SpycraftItemSheet.#onShowInTree,
			showInChat: SpycraftItemSheet.#onShowInChat,
			viewLinked: SpycraftItemSheet.#onViewLinked
		}
	};

	/** A feat in the feat tree window (M165): on its agent when it has one. */
	static #onShowInTree() {
		return FeatTreeApp.open({ feat: this.item });
	}

	/** Show the item in chat: its name, what it is and its description. */
	static #onShowInChat() {
		const tree = this.item.type === "feat" ? featTreeLabel(this.item.system.tree) : "";
		return postItemCard(this.item, [tree || t(`TYPES.Item.${this.item.type}`)]);
	}

	/** Open the owned item a button names: what this one is fitted to, or what's fitted to it. */
	static #onViewLinked(_event, target) {
		return this.item.parent?.items?.get(target.dataset.linked)?.sheet.render(true);
	}

	// The window scrolls as a whole; see .spycraft-item-window in the stylesheet.
	static PARTS = {
		// The whole sheet, to read. The rest are the form's.
		read: { template: templatePath("item/read.hbs") },
		header: { template: templatePath("item/header.hbs") },
		// A Dramatic Conflict Strategy drawn as its card (templates/apps/conflict/strategy-card.hbs).
		strategy: { template: templatePath("item/strategy.hbs") },
		class: { template: templatePath("item/class.hbs") },
		feat: { template: templatePath("item/feat.hbs") },
		grants: { template: templatePath("item/grants.hbs") },
		gear: { template: templatePath("item/gear.hbs") },
		description: { template: templatePath("item/description.hbs") },
		abilities: { template: templatePath("item/abilities.hbs") },
		subplot: { template: templatePath("item/subplot.hbs") },
		contact: { template: templatePath("item/contact.hbs") }
	};

	/** @override */
	_initializeApplicationOptions(options) {
		options = super._initializeApplicationOptions(options);
		// A class table has nine columns.
		if (options.document?.type === "class") options.position.width = 820;
		if (options.document?.type === "strategy") Object.assign(options.position, { width: 440, height: 680 });
		return options;
	}

	/**
	 * An agent's class has nothing more to edit than the ability picks its read sheet already offers (#classLocked).
	 * @override
	 */
	get _hasEditMode() {
		return this.isEditable && !this.#classLocked;
	}

	/**
	 * An item made from a button or the Items directory opens to be filled in, as there's nothing to read yet. One
	 * brought in from a compendium opens to read.
	 * @override
	 */
	_configureRenderOptions(options) {
		if (options.isFirstRender && options.renderContext === "createItem" && !this.item.system.description) this._presetEditMode(true);
		super._configureRenderOptions(options);
	}

	/** Closed, the sheet goes back to opening to read. @override */
	_onClose(options) {
		super._onClose(options);
		this._presetEditMode(false);
	}

	/** Core replaces parts one by one and leaves the others, so the switch's other look is taken out first. @override */
	_replaceHTML(result, content, options) {
		const parts = [...content.querySelectorAll(":scope > [data-application-part]")];
		if (parts.some((part) => (part.dataset.applicationPart === "read") !== ("read" in result))) for (const part of parts) part.remove();
		super._replaceHTML(result, content, options);
	}

	/** @override */
	_configureRenderParts(options) {
		const parts = super._configureRenderParts(options);
		if (!this.editMode) return { read: parts.read };
		delete parts.read;
		if (this.item.type !== "class") {
			delete parts.class;
			delete parts.abilities;
		}
		if (this.item.type !== "feat") delete parts.feat;
		if (!ORIGIN_TYPES.includes(this.item.type)) delete parts.grants;
		if (!GEAR_TYPES.includes(this.item.type)) delete parts.gear;
		if (this.item.type !== "subplot") delete parts.subplot;
		if (this.item.type !== "contact") delete parts.contact;
		if (this.item.type !== "strategy") delete parts.strategy;
		return parts;
	}

	/**
	 * A class on an agent is that agent's own copy, but its tier, table and abilities are the class's: they're
	 * changed on the class in the Items directory or a compendium, never from an agent. Only the ability picks,
	 * which are the agent's own, can be made here: the sheet only reads, and _processFormData keeps only the picks.
	 */
	get #classLocked() {
		return this.item.type === "class" && this.item.parent instanceof Actor;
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
			}),
			// The book's own words, if the GM read them in from their copy (module/importer/).
			bookText: withBlocks(await bookTextFor(item))
		});
		// A weapon with no picture of its own shows the book's picture of its kind, captioned as that (module/rules/book-art.js).
		if (item.type === "weapon" && !context.bookText?.art) context.kindArt = await weaponKindArt(item.system.category);
		if (item.type === "class") Object.assign(context, this.#classContext(), { abilities: await this.#abilitiesContext() });
		context.classLocked = this.#classLocked;
		if (item.type === "feat") Object.assign(context, this.#featContext());
		if (ORIGIN_TYPES.includes(item.type)) {
			context.grants = this.#grantsContext();
			// Its kind, which the builder's Origin step filters by.
			context.originCategories = ORIGIN_CATEGORIES[item.type].map((key) => ({ value: key, label: t(`spycraft.origin.categories.${key}`) }));
			// Test Subject's NPC qualities to pick (p27; M112), and the rules of those picked with the rest.
			context.originPicks = originPickContext(item.system);
			const picked = new Set(item.system.picks.map((entry) => entry.option));
			// What depends on the moment, as a feat's rules (module/rules/feat-rules.js), written by hand.
			context.originRules = (item.system.rules ?? []).filter((rule) => !rule.option || picked.has(rule.option)).map(describeRule);
		}
		if (GEAR_TYPES.includes(item.type)) context.gear = this.#gearContext(await bookTable("gearQualities"));
		if (item.type === "subplot") context.subplot = subplotContext(item);
		if (item.type === "contact") context.contact = contactContext(item);
		if (item.type === "strategy") Object.assign(context, this.#strategyContext(await strategyTexts()));
		if (!this.editMode) context.read = this.#readContext(context);
		return context;
	}

	/**
	 * What the sheet shows to read beyond the form's context: the item's filled-in fields as facts, and which kind's
	 * template draws it.
	 * @param {object} context
	 */
	#readContext(context) {
		const item = this.item;
		const system = item.system;
		const gear = context.gear;
		const read = {
			gear: Boolean(gear), origin: ORIGIN_TYPES.includes(item.type),
			...Object.fromEntries(["feat", "class", "contact", "subplot", "strategy"].map((type) => [type, item.type === type])),
			subtitle: [context.typeLabel, system.source].filter(Boolean).join(" · "),
			facts: []
		};
		if (gear) {
			read.facts = gearFacts(item, gear);
			read.flags = gear.flags.filter((flag) => flag.value).map((flag) => t(flag.label)).join(" · ");
			read.owned = ownedFacts(item, gear);
			read.fitted = fittedTo(item);
			read.liveSelects = gear.ownedSelects.filter((select) => select.live);
			read.variants = (gear.variants ?? []).filter((row) => row.streetValue || row.time || row.complexity);
		}
		else if (read.feat) {
			read.facts = featFacts(item);
			read.choice = chosenLabel(context.choiceOptions, system.choice);
			read.pick = context.pickOptions ? chosenLabel(context.pickOptions, system.pick) : system.pick;
		}
		else if (read.class) {
			read.facts = classFacts(item);
			read.classSkills = context.skillOptions.filter((skill) => skill.selected).map((skill) => skill.label).join(", ");
			read.hasTable = context.rows.some((row) => row.abilities || row.gear || row.numbers.some(({ value }) => value));
		}
		else if (read.origin) {
			if (system.category) read.facts = [{ label: t("spycraft.origin.category"), value: chosenLabel(context.originCategories, system.category) }];
			// What a benefit leaves open is the agent's to choose.
			const chooses = this.isEditable && item.parent instanceof Actor;
			context.grants = context.grants.map((grant) => ({ ...grant, choosable: chooses && grant.open && grant.choiceOptions.length > 0 }));
		}
		else if (read.contact) read.facts = contactFacts(item, context.contact);
		else if (read.subplot) read.facts = subplotFacts(item, context.subplot);
		read.blank = this._hasEditMode && !system.description && !context.bookText && !context.kindArt && !read.facts.length
			&& !context.grants?.length && !context.card;
		return read;
	}

	/**
	 * A gear item's play button: switch it on, spend a use, run software, re-seal a suit and so on (gear-play.js).
	 * An action that changes the item redraws the sheet as the change comes back; one that changes only something else
	 * (another item, a chat card) is redrawn here.
	 * @this {SpycraftItemSheet}
	 * @param {PointerEvent} _event
	 * @param {HTMLElement} target
	 */
	static async #onGearPlay(_event, target) {
		const before = this.item._stats?.modifiedTime;
		await runGearPlay(this.item, target.dataset.play, target.dataset.value ?? "");
		if (this.item._stats?.modifiedTime === before) this.render();
	}

	/**
	 * A Subplot's button: set or clear an Impending Doom's time limit (p57; M139).
	 * @this {SpycraftItemSheet}
	 * @param {PointerEvent} _event
	 * @param {HTMLElement} target
	 */
	static async #onSubplotPlay(_event, target) {
		const play = target.dataset.play;
		if (play === "setDeadline" || play === "clearDeadline") await setDoomDeadline(this.item, play === "clearDeadline");
	}

	/**
	 * A Strategy's card, read from the rules row it names, and the choices that link it to one.
	 * @param {Map<string, object>} texts The cards' words from the GC's import.
	 */
	#strategyContext(texts) {
		const system = this.item.system;
		return {
			card: system.rules ? strategyCardContext(system.rules, { texts }) : null,
			// The compendium's summary says what the card shows; a copy that can be edited keeps its notes in view.
			summaryOnCard: Boolean(system.rules) && !this.isEditable,
			// The card carries the book's own words once they're imported, so "From the book" would say them twice.
			...(system.rules && texts.has(`${system.rules.conflict}.${system.rules.key}`) ? { bookText: null } : {}),
			strategyRules: {
				conflicts: CONFLICT_KEYS.map((key) => ({ value: key, label: t(`spycraft.conflict.types.${key}`) })),
				keys: strategiesFor(system.conflict).map((row) => ({ value: row.key, label: t(`spycraft.conflict.strategies.${row.key}`) }))
			}
		};
	}

	/**
	 * A gear item's columns as the tables print them, the numbers the rules
	 * read from them, its qualities with their rules as tooltips, and on an
	 * agent, where it came from and what it's attached to.
	 * @param {import("./quality-tags.js").GearQualityText|null} book The qualities' descriptions from the GC's import.
	 */
	#gearContext(book) {
		const item = this.item;
		const system = item.system;
		const options = (values, label) => values.map((value) => ({ value, label: label(value) }));
		const select = (key, label, values, optionLabel, number = false) => ({
			name: `system.${key}`, label: `spycraft.gearColumns.${label}`, value: system[key], number, options: options(values, optionLabel)
		});
		const selects = [select("caliber", "caliber", [0, ...CALIBERS], (caliber) => (caliber ? caliberNumeral(caliber) : "—"), true)];
		if (item.type === "gear") {
			selects.push(select("category", "category", CATEGORY_LETTERS, categoryLabel));
			selects.push(this.#gearKindSelect());
		}
		if (item.type === "weapon") selects.push(select("category", "weaponCategory", Object.keys(WEAPON_CATEGORIES), (key) => t(`spycraft.weaponCategories.${key}`)));
		// What its attack looks like on the map, where its category picks wrong (M163): the one change a GC can make without
		// Automated Animations' menus.
		if (item.type === "weapon") {
			const byCategory = weaponKind({ category: system.category, subCategory: system.subCategory, damage: system.damage, qualities: system.qualities });
			const kindLabel = (kind) => t(`spycraft.gear.animationKinds.${kind}`);
			selects.push({
				...select("animation", "animation", ["", ...EFFECT_KINDS], (kind) => (kind ? kindLabel(kind)
					: byCategory ? t("spycraft.gear.animationFrom", { kind: kindLabel(byCategory) }) : t("spycraft.gear.animationNone"))),
				hint: "spycraft.gear.animationHint", setup: true
			});
		}
		// A melee weapon may be scaled for a Small or Large character (p302).
		if (item.type === "weapon" && SCALED_CATEGORIES.includes(system.category)) {
			selects.push({ ...select("scale", "scale", WEAPON_SCALES, (scale) => t(`spycraft.gear.scales.${scale || "none"}`)), hint: "spycraft.gear.scaleHint" });
		}
		// A flamethrower's fuel: napalm, or gasoline or another field fuel (p315; M119).
		if (item.type === "weapon" && system.category === "flamethrower") {
			selects.push({ ...select("fuel", "fuel", FLAMETHROWER_FUELS, (fuel) => t(`spycraft.gear.fuels.${fuel || "napalm"}`)), hint: "spycraft.gear.fuelHint" });
		}
		if (item.type === "armor") {
			selects.push(select("slot", "slot", ARMOR_SLOTS, (slot) => t(`spycraft.armorSlots.${slot}`)));
			selects.push(select("armorType", "armorType", ["", ...Object.keys(ARMOR_TYPES)], (type) => (type ? t(`spycraft.armorTypes.${type}`) : "—")));
		}
		if (item.type === "kit") selects.push(select("grade", "grade", [1, 2, 3], (grade) => caliberNumeral(grade), true));
		if (item.type === "upgrade") selects.push(select("target", "target", UPGRADE_TARGETS, (target) => t(`spycraft.upgradeTargets.${target}`)));
		if (item.type === "upgrade" && system.target === "armor") {
			selects.push(select("slot", "slot", ["", ...ARMOR_SLOTS], (slot) => t(slot ? `spycraft.armorSlots.${slot}` : "spycraft.gear.installedSlot")));
		}
		if (item.type === "vehicle") selects.push(select("vehicleType", "vehicleType", VEHICLE_TYPES, (type) => t(`spycraft.vehicleTypes.${type}`)));
		if (item.type === "ammunition") {
			// Blank reads the kind from the name, which the select shows in its first option (p322–323).
			const kindLabel = (kind) => t(`spycraft.ammo.kinds.${kind}`);
			selects.push({
				...select("kind", "ammoKind", ["", ...Object.keys(AMMO_KINDS)], (kind) => (kind ? kindLabel(kind) : t("spycraft.ammo.fromName", { kind: kindLabel(system.ammoKind) }))),
				fact: kindLabel(system.ammoKind)
			});
			selects.push(select("load", "ammoLoad", AMMO_LOADS, (load) => t(`spycraft.ammo.loads.${load || "none"}`)));
		}

		const column = (entry) => {
			const { key, number = false, step = 1, label = key } = typeof entry === "string" ? { key: entry } : entry;
			return { key, number, step, label: `spycraft.gearColumns.${label}`, value: system[key] };
		};
		const columns = [...(item.type === "upgrade" ? UPGRADE_COLUMNS[system.target] : GEAR_COLUMNS[item.type]), ...GEAR_TAIL].map(column);

		const qualities = qualityTags(item, book);

		const actor = item.parent;
		return {
			selects,
			columns,
			flags: (GEAR_FLAGS[item.type] ?? []).map((key) => ({ key, label: `spycraft.gear.${key}`, value: system[key] })),
			variants: item.type === "upgrade" && system.target === "vehicle"
				? ["ground", "air", "water"].map((key) => ({ key, label: `spycraft.gearColumns.${key}`, ...system[key] }))
				: null,
			summary: this.#gearSummary(),
			restricted: system.restricted,
			qualities,
			// What the item does as data (module/rules/gear-rules.js), and a weapon's qualities as its upgrades leave them.
			rules: (system.rules ?? []).map(describeRule),
			upgradedQualities: system.qualitiesChanged ? system.upgradedQualities || t("spycraft.gear.noQualities") : "",
			includes: system.includes.join(", "),
			owned: Boolean(actor),
			wearable: isWearable(item),
			// An underbarrel launcher with a detachable stock may fire alone with it fitted (p316; M119).
			launcherStock: Boolean(actor && system.launcher?.stock),
			// A tractor-trailer may be taken with a sleeper cab, for 1 of its upgrades (Table 4.19 *, p240; M120).
			sleeperCab: Boolean(actor && item.type === "vehicle" && system.optionRows?.some((row) => row.key === "sleeperCab")),
			// The critical hits an ornamented weapon has suffered, which cost it its ornament until it's repaired (p304; M121).
			criticals: item.type === "weapon" && (system.criticalsTaken > 0 || Boolean(system.qualityList?.some((quality) => quality.code === "ORN"))
				|| Boolean(system.lostQualities?.includes("ORN"))),
			// Broken or destroyed by failed Damage saves (p226).
			condition: system.condition && system.condition !== "intact" ? t(`spycraft.gear.conditions.${system.condition}`) : "",
			stockpiles: item.type === "ammunition",
			ammo: actor ? this.#ammoContext() : null,
			sourceOptions: pickSourceOptions(),
			categoryOptions: [
				{
					value: "",
					label: system.defaultCategory
						? t("spycraft.gear.ownCategory", { category: categoryLabel(system.defaultCategory) })
						: t("spycraft.gear.chooseCategory")
				},
				...categoryOptions()
			],
			links: actor ? (GEAR_LINKS[item.type] ?? []).map((link) => this.#linkContext(link)) : [],
			ownedSelects: actor ? this.#ownedSelects() : [],
			// Batteries, software, sealed suits, sabotage and resource picks in play (module/sheets/gear-play.js).
			play: gearPlayContext(item),
			// Gear's count goes down as it's used, so the read sheet has a field for it (M194).
			countsQuantity: Boolean(actor) && item.type === "gear",
			// A computer's Power Rating lost to viruses (p279).
			computer: Boolean(system.computer),
			// Goggles' optics, each a standalone sight (p279), and what's worn over armor to hide it (p227).
			optics: actor && item.type === "gear" && system.itemKind === "goggles"
				? GOGGLE_OPTICS.map((value) => ({ value, label: t(`spycraft.fieldGear.optic.${value}`), selected: system.optics?.has(value) }))
				: null,
			under: actor && (item.type === "armor" || ["hidden", "seen"].includes(system.concealment?.state))
				? COVER_LAYERS.map((value) => ({ value, label: t(`spycraft.fieldGear.layers.${value || "none"}`) }))
				: null
		};
	}

	/**
	 * What a gear pick works as (module/rules/gear-kinds.js): blank reads it from the name, which its option shows.
	 * @returns {object} A select for the Statistics grid.
	 */
	#gearKindSelect() {
		const system = this.item.system;
		const named = kindFromName(this.item.name);
		// Each gear kind's label (module/rules/gear-kinds.js GEAR_KINDS); "none" is none of them.
		const label = (kind) => t(`spycraft.gearKinds.${kind}`);
		return {
			name: "system.gearKind", label: "spycraft.gear.gearKind", hint: "spycraft.gear.gearKindHint", value: system.gearKind, setup: true,
			options: GEAR_KIND_CHOICES.map((kind) => ({
				value: kind, label: kind ? label(kind) : t("spycraft.gear.gearKindFromName", { kind: label(named ?? "none") })
			}))
		};
	}

	/**
	 * The owned item's selects beyond its source and category: how its pick was
	 * made (p214, p228), a Mechanism's housing Size (Table 4.66) and what
	 * ammunition was paid with (p322).
	 */
	#ownedSelects() {
		const item = this.item;
		const system = item.system;
		const entry = (name, label, value, values, optionLabel, hint) => ({
			name, label, hint, value, options: values.map((option) => ({ value: option, label: optionLabel(option) }))
		});
		const selects = [entry("system.pick.mode", "spycraft.gear.pickMode", system.pick.mode, PICK_MODES,
			(mode) => t(`spycraft.pickModes.${mode || "whole"}`), "spycraft.gear.pickModeHint")];
		if (item.type === "mechanism") {
			selects.push(entry("system.housingSize", "spycraft.gear.housingSize", system.housingSize, ["", ...SIZE_ORDER],
				(size) => (size ? t(`spycraft.sizes.${size}`) : t("spycraft.gear.housingSizeOwn")), "spycraft.gear.housingSizeHint"));
			// What was chosen when it was requested: an attribute, a skill, a damage type, a check, an item (p281–283).
			// They may still be to choose, so the read sheet has them too (`live`; M194), as it does Mount on.
			selects.push(...mechanismChoices(item).map((select) => ({ ...select, live: true })));
		}
		// A towable or tripod-mountable vehicle weapon may come towed or on a tripod (p304).
		if (item.type === "weapon" && system.mounts?.length) {
			selects.push(entry("system.mount", "spycraft.gear.mount", system.mount, ["", ...system.mounts],
				(mount) => t(`spycraft.gear.mounts.${mount || "none"}`), "spycraft.gear.mountHint"));
		}
		// The full reloads installed with a hardpoint-mounted weapon, 1 hardpoint each (p303).
		if (item.type === "weapon" && system.hardpoints != null && system.fullReloads > 0) {
			selects.push(entry("system.hardpointReloads", "spycraft.gear.hardpointReloads", String(system.hardpointReloads),
				Array.from({ length: system.fullReloads + 1 }, (_, count) => String(count)),
				(count) => t("spycraft.gear.hardpointReloadsOption", { count, hardpoints: Number(count) + 1 }), "spycraft.gear.hardpointReloadsHint"));
		}
		// An underbarrel launcher's rifle: the owner's weapons it fits, and the one it's on (p272, p312, p316; M119).
		if (item.type === "weapon" && system.launcher) {
			const hosts = item.parent.items.filter((other) => other.type === "weapon" && other.id !== item.id
				&& (other.id === system.mountedOn || underbarrelFit({ name: item.name }, { name: other.name, ...other.system }).fits));
			selects.push({
				...entry("system.mountedOn", "spycraft.gear.mountedOn", system.mountedOn, ["", ...hosts.map((host) => host.id)],
					(id) => (id ? item.parent.items.get(id)?.name ?? id : t("spycraft.gear.notMounted")), "spycraft.gear.mountedOnHint"),
				live: true
			});
		}
		// A custom grip or stock helps the one it was fitted to; anyone else takes a penalty with it (p318).
		// Armor made for one wearer, and personal tailoring, serve only the one they were fitted to (p286–287; M146).
		const grip = item.type === "upgrade" && (system.rules ?? []).some((rule) => rule.fitted);
		if (grip || (["armor", "upgrade"].includes(item.type) && system.fitsOne)) {
			const holder = item.parent;
			const values = [...new Set(["", holder.id, system.fittedTo])];
			selects.push(entry("system.fittedTo", "spycraft.gear.fittedTo", system.fittedTo, values, (id) => (!id ? t("spycraft.gear.fittedNobody")
				: id === holder.id ? holder.name : t("spycraft.gear.fittedOther", { name: game.actors.get(id)?.name ?? "?" })),
			grip ? "spycraft.gear.fittedToHint" : "spycraft.gear.fittedWearerHint"));
		}
		// A tractor-trailer's sleeper cab and the trailers it tows, each for 1 of its upgrades (Table 4.19 *, p240; M120).
		if (item.type === "vehicle" && system.optionRows?.length) {
			for (const slot of TRAILER_SLOTS.slice(0, system.trailerLimit)) {
				selects.push(entry(`system.trailers.${slot}`, `spycraft.gear.trailerSlots.${slot}`, system.trailers[slot], ["", ...TRAILER_KINDS],
					(kind) => t(`spycraft.gear.trailers.${kind || "none"}`), "spycraft.gear.trailerHint"));
			}
		}
		if (item.type === "ammunition") {
			selects.push({
				...entry("system.paidWith", "spycraft.gear.paidWith", system.paidWith, AMMO_PAYMENTS,
					(payment) => t(`spycraft.gear.payments.${payment}`), "spycraft.gear.paidWithHint"),
				always: true
			});
		}
		return selects;
	}

	/**
	 * A select for an owned item this one points at: the vehicle a weapon is
	 * mounted on, an upgrade's item, ammunition's weapon, a Mechanism's
	 * housing (which may be one of the agent's Common Items instead).
	 * @param {{key: string, types: string[], label?: string, commonItems?: boolean, hint?: string, none?: string}} link
	 */
	#linkContext({ key, types, label = key, commonItems = false, hint, none = "spycraft.gear.notInstalled" }) {
		const actor = this.item.parent;
		const value = this.item.system[key];
		const owned = actor.items.filter((other) => other.id !== this.item.id && types.includes(other.type))
			.map((other) => ({ value: other.id, label: other.name }));
		const common = commonItems ? (actor.system.gear?.carriedCommonItems ?? []).map((name) => ({ value: name, label: name })) : [];
		const choices = [{ value: "", label: t(none) }, ...owned, ...common];
		// Keep a value that no longer matches anything, so it isn't lost silently.
		if (value && !choices.some((choice) => choice.value === value)) choices.push({ value, label: value });
		return { key, label: `spycraft.gear.${label}`, hint, value, options: choices };
	}

	/**
	 * An owned weapon's ammo code and what's left of it, or owned ammunition's
	 * reloads left (module/rules/ammo.js). A blank count means full, so each
	 * input shows the full count as its placeholder.
	 */
	#ammoContext() {
		const item = this.item;
		const system = item.system;
		if (item.type === "ammunition") {
			const weapon = item.parent.items.get(system.weapon);
			const option = weapon?.type === "weapon" ? chosenAmmo(weapon.system.ammoOptions, weapon.system.ammoChoice) : null;
			return { reloads: system.reloads, fullReloads: stockpileReloads(option, system.stockpiles), partials: system.partials.join(", ") };
		}
		if ((item.type !== "weapon") || !system.ammoOptions.length) return null;
		const option = chosenAmmo(system.ammoOptions, system.ammoChoice);
		return {
			choices: system.ammoOptions.length > 1 ? system.ammoOptions.map(({ code }, index) => ({ value: index, label: code })) : null,
			weapon: true,
			shots: system.shots,
			capacity: option.shots,
			reloads: system.reloads,
			fullReloads: option.reloads,
			partials: system.partials.join(", ")
		};
	}

	/** Lines the rules derive from a gear item's columns. */
	#gearSummary() {
		const item = this.item;
		const system = item.system;
		switch (item.type) {
			case "weapon": {
				const category = WEAPON_CATEGORIES[system.category];
				// A vehicle weapon's type sets its proficiency and untrained penalty (p299–300).
				const attack = (system.category === "vehicle" && VEHICLE_WEAPON_TYPES[system.subCategory]) || category;
				const lines = [t("spycraft.gear.weaponSummary", {
					// A gadget's attack names no proficiency (p281).
					proficiency: attack.proficiency ? t(`spycraft.proficiencies.${attack.proficiency}`) : "—",
					attribute: t(`spycraft.attributesAbbr.${attack.attribute}`),
					penalty: attack.untrained === null ? "—" : signed(attack.untrained),
					save: category.save === null ? "—" : signed(category.save)
				})];
				if (system.fireModes.length) {
					lines.push(t("spycraft.gear.fireModes", { modes: system.fireModes.map((mode) => t(`spycraft.fireModes.${mode}`)).join(", ") }));
				}
				if (system.locations) lines.push(t("spycraft.gear.locations", system.locations));
				// Scaled for a Small or Large character (p302).
				if (system.weaponScale) {
					lines.push(t(`spycraft.gear.scaled.${system.weaponScale}`, {
						size: system.sizeCategory ? t(`spycraft.sizes.${system.sizeCategory}`) : "—",
						threat: system.threatRange == null ? "—" : system.threatRange >= 20 ? "20" : `${system.threatRange}–20`,
						damage: system.damageText || "—"
					}));
				}
				// What a towed or tripod-mounted weapon costs (p304).
				if (system.mount && system.mounts?.includes(system.mount)) {
					lines.push(t("spycraft.gear.mounted", {
						mount: t(`spycraft.gear.mounts.${system.mount}`), cost: system.mountedCost ?? "—", value: system.mountedStreetValue || "—"
					}));
				}
				// A launcher's missiles, rockets or grenades weigh apart from it (p272–273; M119).
				if (system.roundWeight > 0) lines.push(t("spycraft.gear.roundWeight", { weight: system.roundWeight }));
				return lines;
			}
			case "ammunition": {
				// A vehicle weapon's reloads with no listed price: 1 upgrade and 10% of its street value (p251; M119).
				const weapon = item.parent?.items?.get(system.weapon);
				if (weapon?.system.category !== "vehicle" || system.costParts?.upgrades !== null) return [];
				return [t("spycraft.gear.vehicleReload", { upgrades: VEHICLE_RELOAD.upgrades, value: vehicleReloadValue(weapon.system.price)?.toLocaleString("en-US") ?? "—" })];
			}
			case "armor": return [t("spycraft.gear.armorSummary", system.dr)];
			case "kit": return [kitSummary(system.grade)];
			case "vehicle": {
				const lines = system.cruise === null && system.defense === null ? [] : [t("spycraft.gear.vehicleSummary", {
					cruise: system.cruise ?? "—", top: system.top ?? "—", defense: system.defense ?? "—", save: system.save === null ? "—" : signed(system.save)
				})];
				// A tractor-trailer as taken: its columns with the sleeper cab and trailers, and what they cost (p240; M120).
				if (system.equipped) {
					lines.push(t("spycraft.gear.equipped", {
						size: system.equipped.size || "—", occupancy: system.equipped.occupancy || "—", handling: system.equipped.accelerationTurning || "—",
						mph: system.equipped.mph || "—", defense: system.equipped.defenseSave || "—", range: system.equipped.rangeFuel || "—",
						qualities: system.equipped.qualities || "—", upgrades: system.optionUpgrades
					}));
				}
				return lines;
			}
			default: return [];
		}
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
			holdOptions: FEAT_HOLDS.map((held) => ({ value: held, label: t(`spycraft.feat.holds.${held}`) })),
			chain: system.chain,
			owned: Boolean(this.item.parent),
			// Trees campaign qualities open to every feat choice (p408–410).
			openTrees: activeCampaign().featTrees.map((tree) => t(`spycraft.featTrees.${tree}`)).join(", "),
			requirements: terms.map(({ text, status }) => ({ text, status, tooltip: t(`spycraft.feat.status.${status}`) })),
			// What the feat does as data (module/rules/feat-rules.js), and on an agent, its choice and what it names.
			featRules: [
				...system.grants.map((grant) => describeGrant(grant, this.item.parent?.system.careerLevel ?? 1)),
				...system.rules.map(describeRule)
			],
			choiceOptions: system.options.map((option) => ({ value: option.key, label: option.label || option.key })),
			pickOptions: this.#pickOptions(system.pickKind),
			pickLabel: system.pickKind ? t(`spycraft.featRules.pick.${system.pickKind}`) : "",
			tiePicks: this.#tiePicks()
		};
	}

	/**
	 * On an agent, the attributes each of the feat's "lowest" and "highest" grants may land on (grants.js extremeChoices),
	 * from the scores before Talents and feats; none elsewhere.
	 * @returns {Map<number, string[]>}
	 */
	#attributeTies() {
		const actor = this.item.parent;
		if (actor?.type !== "agent") return new Map();
		const scores = Object.fromEntries(ATTRIBUTES.map((key) => [key, actor.system.attributes[key]?.base ?? 10]));
		return extremeChoices(this.item.system.grants, scores);
	}

	/**
	 * On an agent, which of the attributes tied for the lowest (or highest) score each of the feat's grants raises
	 * (Candidate, p210): a select for each grant with a tie to break.
	 * @returns {{index: number, label: string, options: {value: string, label: string}[], selected: string}[]}
	 */
	#tiePicks() {
		const grants = this.item.system.grants;
		return [...this.#attributeTies()].filter(([, ties]) => ties.length > 1).map(([index, ties]) => ({
			index,
			label: t(`spycraft.grants.tiePick.${grants[index].key}`),
			options: ties.map((key) => ({ value: key, label: t(`spycraft.attributes.${key}`) })),
			selected: tieTarget(ties, grants[index].choice)
		}));
	}

	/**
	 * What a feat's pick may name, as choices for a select; null for free text.
	 * @param {string} kind
	 * @returns {{value: string, label: string}[]|null}
	 */
	#pickOptions(kind) {
		if (kind === "skill") return Object.keys(SKILLS).map((key) => ({ value: key, label: t(`spycraft.skills.${key}`) }));
		if (kind === "proficiency") return PROFICIENCIES.map((key) => ({ value: key, label: t(`spycraft.proficiencies.${key}`) }));
		// On an agent, one of their Possessions (Favored, Signature and Trademark Gear, p199), and the pick as it stands
		// though it names none of them now; elsewhere, typed.
		if (kind === "possession" && this.item.parent?.type === "agent") {
			const names = [...new Set(this.item.parent.items.filter((item) => item.system.pick?.source === "possession").map((item) => item.name))];
			const pick = this.item.system.pick;
			if (pick && !names.includes(pick)) names.push(pick);
			return names.sort((a, b) => a.localeCompare(b)).map((name) => ({ value: name, label: name }));
		}
		return null;
	}

	/** Each ability's description, with the class levels whose table entries name it. */
	async #abilitiesContext() {
		const system = this.item.system;
		const levelsOf = new Map(abilityLevels(system.rows).map(({ key, levels }) => [key, levels]));
		const core = abilityKey(system.coreAbility);
		const { enrichHTML } = foundry.applications.ux.TextEditor.implementation;
		// On an agent, an ability with options asks for one each time it was gained.
		const classLevel = this.item.parent?.system.classes?.find((entry) => entry.id === this.item.id)?.level ?? 0;
		const careerLevel = this.item.parent?.system.careerLevel ?? 1;
		// Each ability's latest table entry so far, for the picks its parentheses allow.
		const latestText = new Map(abilityLevels(system.rows.slice(0, classLevel)).map((entry) => [entry.key, entry.text]));
		return Promise.all(system.abilities.map(async (ability, index) => {
			const key = abilityKey(ability.name);
			const levels = levelsOf.get(key) ?? [];
			const asChoice = (option) => ({ value: option.key, label: option.label || option.key });
			const chosen = system.picks.filter((pick) => pick.ability === key).map((pick) => pick.option);
			const gainedTimes = levels.filter((level) => level <= classLevel).length;
			const slots = optionSlots(ability, gainedTimes, latestText.get(key));
			// A cross-class pick with options of its own asks for them too (By Any Means' skill, Ph.D.'s, p42).
			const times = countPicks(chosen);
			const crossPicks = (ability.crossClass ?? []).flatMap((entry, crossIndex) => {
				const count = crossClassSlots(entry, times[entry.key] ?? 0);
				if (!count) return [];
				const own = system.picks.filter((pick) => pick.ability === entry.key).map((pick) => pick.option);
				return [{ label: entry.label, crossIndex, picks: Array.from({ length: count }, (_, slot) => ({ slot, options: optionsForSlot(entry, own, slot).map(asChoice), selected: own[slot] ?? "" })) }];
			});
			// A chosen option's own picks (Hard-Wired's 3 Hacker class skills, p39).
			const pickChoices = (kind) => (kind === "classSkill" ? [...(system.classSkills ?? [])] : Object.keys(SKILLS))
				.map((skill) => ({ value: skill, label: t(`spycraft.skills.${skill}`) }));
			const optionPicks = (ability.options ?? []).filter((option) => option.picks?.count > 0 && chosen.includes(option.key)).map((option) => {
				const own = system.picks.filter((pick) => pick.ability === optionPickKey(key, option.key)).map((pick) => pick.option);
				const choices = pickChoices(option.picks.kind);
				return {
					label: option.label || option.key, optionKey: option.key,
					picks: Array.from({ length: option.picks.count }, (_, slot) => ({ slot, options: choices, selected: own[slot] ?? "" }))
				};
			});
			// The ability's own picks beside its options (Weapon Specialist's proficiencies, p51; M80): proficiencies the
			// character holds, or any on a class sheet of its own. Only once the ability is gained, as its options are, since
			// the form keeps picks only beside those.
			const ownCount = gainedTimes > 0 ? ownPickCount(ability, chosen) : 0;
			const held = this.item.parent?.system.proficiencies;
			const ownChoices = ownCount && ability.picks.kind === "proficiency"
				? (held?.size ? [...held] : PROFICIENCIES).map((value) => ({ value, label: t(`spycraft.proficiencies.${value}`) }))
				: ownCount ? pickChoices(ability.picks.kind) : [];
			const ownChosen = system.picks.filter((pick) => pick.ability === optionPickKey(key, OWN_PICKS)).map((pick) => pick.option);
			// Focuses are typed, each slot with a label of its own (Field of Expertise's key skill focus and Profession
			// focus, p86; M98).
			const typed = ability.picks?.kind === "focus";
			const ownPicks = Array.from({ length: ownCount }, (_, slot) => ({
				slot, options: ownChoices, selected: ownChosen[slot] ?? "",
				...(typed ? { typed: true, label: t(`spycraft.expertise.picks.${FIELD_SLOTS[slot] ?? "keyFocus"}`) } : {})
			}));
			return {
				...ability,
				index,
				crossPicks,
				optionPicks,
				ownPicks,
				ruleLines: [
					...(ability.grants ?? []).map((grant) => describeGrant(grant, careerLevel)),
					...(ability.rules ?? []).map(describeRule)
				],
				picks: Array.from({ length: slots }, (_, slot) => ({ slot, options: optionsForSlot(ability, chosen, slot).map(asChoice), selected: chosen[slot] ?? "" })),
				levels: levels.join(", "),
				unused: !levels.length && key !== core,
				open: !ability.description,
				enriched: await enrichHTML(ability.description, { secrets: this.item.isOwner, relativeTo: this.item })
			};
		}));
	}

	/**
	 * A class's form: each ability's name and description go over what it already holds, so its rules stay;
	 * and the options picked for its abilities, by ability and slot, become `picks`.
	 * @param {object} data The form's data, changed in place.
	 */
	#classFormData(data) {
		listFormData(this.item, data, ["abilities"]);
		if (data.abilityPicks) {
			const stored = this.item.system._source.abilities;
			data.system ??= {};
			data.system.picks = Object.entries(data.abilityPicks).flatMap(([index, slots]) => {
				const ability = abilityKey(stored[Number(index)]?.name ?? "");
				return Object.values(slots).filter(Boolean).map((option) => ({ ability, option }));
			});
			// A cross-class pick's own options, under its key (p42).
			const entries = stored.flatMap((ability) => ability.crossClass ?? []);
			for (const [crossIndex, slots] of Object.entries(data.crossPicks ?? {})) {
				const entry = entries[Number(crossIndex)];
				if (entry) data.system.picks.push(...Object.values(slots).filter(Boolean).map((option) => ({ ability: entry.key, option })));
			}
			// An option's own picks, under the ability's and option's keys (Hard-Wired's skills, p39).
			for (const [index, byOption] of Object.entries(data.optionPicks ?? {})) {
				const ability = abilityKey(stored[Number(index)]?.name ?? "");
				for (const [option, slots] of Object.entries(byOption ?? {})) {
					data.system.picks.push(...[...new Set(Object.values(slots).filter(Boolean))].map((skill) => ({ ability: optionPickKey(ability, option), option: skill })));
				}
			}
			// The ability's own picks, under its key and OWN_PICKS (Weapon Specialist's proficiencies, p51; M80).
			for (const [index, slots] of Object.entries(data.ownPicks ?? {})) {
				const definition = stored[Number(index)];
				const ability = abilityKey(definition?.name ?? "");
				// Typed focuses keep their slots, an empty one too, since each slot means its own thing (p86; M98).
				const values = definition?.picks?.kind === "focus"
					? Object.entries(slots).sort(([a], [b]) => Number(a) - Number(b)).map(([, value]) => String(value ?? "").trim())
					: [...new Set(Object.values(slots).filter(Boolean))];
				data.system.picks.push(...values.map((value) => ({ ability: optionPickKey(ability, OWN_PICKS), option: value })));
			}
			delete data.abilityPicks;
		}
		delete data.crossPicks;
		delete data.optionPicks;
		delete data.ownPicks;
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
		if (this.item.type === "class") this.#classFormData(data);
		if (this.#classLocked) return data.system?.picks ? { system: { picks: data.system.picks } } : {};
		// Read, an origin's form holds only a grant's choice, so each row goes over the grant it already is (M194).
		if (ORIGIN_TYPES.includes(this.item.type)) listFormData(this.item, data, ["grants"]);
		// An origin's pick: a new option clears its own pick, a terrain or damage type for the old one (M112).
		if (ORIGIN_TYPES.includes(this.item.type) && data.system?.picks) {
			const stored = this.item.system._source.picks ?? [];
			data.system.picks = Object.values(data.system.picks).map((entry, index) => ({
				option: entry?.option ?? "",
				pick: entry?.option && entry.option === stored[index]?.option ? entry.pick ?? "" : ""
			}));
		}
		// A feat's tie picks become its grants' choices, the rest of each grant kept (Candidate, p210). The grant
		// editor's fields in the same submit are kept too; where it changed a grant's type or choice, that wins.
		if (this.item.type === "feat" && data.tiePicks) {
			const stored = this.item.system._source.grants;
			const grants = foundry.utils.deepClone(stored);
			for (const [index, edited] of Object.entries(data.system?.grants ?? {})) {
				if (grants[Number(index)] && edited) Object.assign(grants[Number(index)], edited);
			}
			for (const [index, choice] of Object.entries(data.tiePicks)) {
				const grant = grants[Number(index)];
				const was = stored[Number(index)];
				if (grant && grant.type === was?.type && grant.choice === was?.choice) grant.choice = choice;
			}
			data.system ??= {};
			data.system.grants = grants;
			delete data.tiePicks;
		}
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
		// On an agent, a "lowest" or "highest" attribute may only pick among those tied for it (Candidate, p210).
		const ties = this.#attributeTies();
		return this.item.system.grants.map((grant, index) => {
			const config = GRANT_TYPES[grant.type] ?? {};
			const tied = ties.get(index);
			return {
				...grant,
				index,
				typeOptions,
				config,
				// A feat's name or a note, or which part of a skill the grant must go in.
				textLabel: config.limit ? "spycraft.grants.limit" : config.text ? "spycraft.grants.text" : "",
				keyOptions: grantKeyOptions(grant.type),
				open: isOpenGrant(grant),
				choiceOptions: tied ? grantChoiceOptions(grant.type).filter(({ value }) => tied.includes(value)) : grantChoiceOptions(grant.type),
				summary: describeGrant(grant, careerLevel)
			};
		});
	}

	/** Add an entry to the list the button's `data-list` names. */
	static async #onAddEntry(_event, target) {
		const { list } = target.dataset;
		if (!(list in NEW_ENTRIES)) return;
		const entries = foundry.utils.deepClone(this.item.system._source[list]);
		entries.push(NEW_ENTRIES[list](this.item));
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
