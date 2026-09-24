import { askDice, healWithDice } from "../actions/action-dice.js";
import { rollKnowledgeCheck, rollSkillCheck } from "../actions/check.js";
import { gearCheck, requestCheck } from "../actions/gear.js";
import { ATTRIBUTES, FOCUS_OPTIONS, GEAR_TYPES, PROFICIENCIES, SAVES, SKILLS } from "../config.js";
import { HEALTH_TRACKS } from "../data-models/agent.js";
import { signed, t, warn } from "../i18n.js";
import { canGainLevel } from "../rules/classes.js";
import { pointBuyCost } from "../rules/core-tables.js";
import { UPGRADE_CATEGORIES } from "../rules/gear.js";
import { attackBasics } from "../rules/weapons.js";
import { WEALTH_STATS, caliberNumeral } from "../rules/wealth.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { armorInfo, categoryLabel, categoryOptions, isWearable, kitSummary, pickSourceOptions } from "./gear-labels.js";
import { describeGrant } from "./grant-labels.js";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/**
 * The agent's character sheet (milestone M1): attributes with the point-buy
 * check, derived combat values, skills, the Career Level record with classes
 * and origin, and Wealth. Every number it shows but doesn't let the player
 * type comes from `deriveAgent` via the AgentModel.
 */
export class AgentSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
	static DEFAULT_OPTIONS = {
		classes: [SYSTEM_ID, "spycraft", "spycraft-actor-window", "spycraft-agent"],
		position: { width: 780, height: 840 },
		window: { resizable: true },
		form: { submitOnChange: true },
		actions: {
			gainLevel: AgentSheet.#onGainLevel,
			loseLevel: AgentSheet.#onLoseLevel,
			rollVitality: AgentSheet.#onRollVitality,
			createItem: AgentSheet.#onCreateItem,
			editItem: AgentSheet.#onEditItem,
			deleteItem: AgentSheet.#onDeleteItem,
			rollSkill: AgentSheet.#onRollSkill,
			rollKnowledge: AgentSheet.#onRollKnowledge,
			healWithDice: AgentSheet.#onHealWithDice,
			requestCheck: AgentSheet.#onRequestCheck,
			gearCheck: AgentSheet.#onGearCheck
		}
	};

	static PARTS = {
		header: { template: templatePath("actor/agent/header.hbs") },
		tabs: { template: "templates/generic/tab-navigation.hbs" },
		main: { template: templatePath("actor/agent/main.hbs"), scrollable: [""] },
		skills: { template: templatePath("actor/agent/skills.hbs"), scrollable: [""] },
		career: { template: templatePath("actor/agent/career.hbs"), scrollable: [""] },
		gear: { template: templatePath("actor/agent/gear.hbs"), scrollable: [""] },
		wealth: { template: templatePath("actor/agent/wealth.hbs"), scrollable: [""] },
		notes: { template: templatePath("actor/agent/notes.hbs"), scrollable: [""] }
	};

	static TABS = {
		primary: {
			initial: "main",
			labelPrefix: "spycraft.agent.tabs",
			tabs: [
				{ id: "main", icon: "fa-solid fa-user-secret" },
				{ id: "skills", icon: "fa-solid fa-list-check" },
				{ id: "career", icon: "fa-solid fa-stairs" },
				{ id: "gear", icon: "fa-solid fa-toolbox" },
				{ id: "wealth", icon: "fa-solid fa-briefcase" },
				{ id: "notes", icon: "fa-solid fa-book-open" }
			]
		}
	};

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const actor = this.actor;
		const system = actor.system;
		const itemsOf = (type) => this.#itemsOf(type).map((item) => ({ id: item.id, name: item.name, img: item.img, system: item.system }));
		const [talent] = itemsOf("talent");
		const [specialty] = itemsOf("specialty");
		const originOf = (item) => item && {
			...item,
			grants: item.system.grants.map((grant) => describeGrant(grant, system.careerLevel))
		};

		return Object.assign(context, {
			actor,
			system,
			header: this.#headerContext(),
			attributes: ATTRIBUTES.map((key) => ({
				key,
				label: t(`spycraft.attributes.${key}`),
				abbr: t(`spycraft.attributesAbbr.${key}`),
				...system.attributes[key],
				modLabel: signed(system.attributes[key].mod),
				talentLabel: system.attributes[key].talent ? signed(system.attributes[key].talent) : "",
				cost: pointBuyCost(system.attributes[key].base) ?? "—"
			})),
			saves: Object.keys(SAVES).map((key) => ({
				key,
				label: t(`spycraft.saves.${key}`),
				...system.saves[key],
				totalLabel: signed(system.saves[key].total)
			})),
			...this.#statsContext(),
			skills: this.#skillsContext(),
			focusOptions: Object.entries(FOCUS_OPTIONS).map(([key, options]) => ({ key, options })),
			classes: await this.#classesContext(),
			levels: this.#levelsContext(),
			talent,
			specialty,
			origins: [
				{ item: originOf(talent), dropHint: "spycraft.agent.dropTalent" },
				{ item: originOf(specialty), dropHint: "spycraft.agent.dropSpecialty" }
			],
			originFeats: system.origin.feats.join("; "),
			feats: itemsOf("feat").map((feat) => this.#featContext(feat)),
			proficiencyOptions: PROFICIENCIES.map((key) => ({
				key,
				label: t(`spycraft.proficiencies.${key}`),
				taken: system.proficiencies.has(key),
				forte: system.proficiencyFortes.has(key)
			})),
			interests: [...system.interests].join(","),
			gear: this.#gearContext(),
			wealthStats: WEALTH_STATS.map((key) => ({
				key,
				label: t(`spycraft.wealth.${key}`),
				value: system.wealth[key]
			})),
			appearanceLabel: signed(system.wealth.appearance),
			vehicleLabel: caliberNumeral(system.wealth.vehicle),
			cashLabel: system.wealth.cash.toLocaleString(game.i18n.lang),
			isFaction: system.allegiance === "faction",
			allegianceOptions: { faction: "spycraft.allegiance.faction", freelance: "spycraft.allegiance.freelance" },
			enrichedNotes: await foundry.applications.ux.TextEditor.implementation.enrichHTML(system.notes, {
				secrets: actor.isOwner,
				relativeTo: actor
			})
		});
	}

	/**
	 * @param {string} type
	 * @returns {Item[]} The agent's items of a type, in their sheet order.
	 */
	#itemsOf(type) {
		return this.actor.items.filter((item) => item.type === type).sort((a, b) => a.sort - b.sort);
	}

	/**
	 * Each class with its abilities so far, listed once each in the order
	 * gained: the latest stage's name, the levels it came at, a legacy stage
	 * where two classes share it (p31), and its description from the class.
	 */
	async #classesContext() {
		const actor = this.actor;
		const system = actor.system;
		const { enrichHTML } = foundry.applications.ux.TextEditor.implementation;
		const shared = Object.fromEntries(Object.entries(system.legacy).filter(([, entry]) => entry.classes.length > 1));
		return Promise.all(system.classes.map(async (cls) => {
			const item = actor.items.get(cls.id);
			const abilities = await Promise.all(cls.abilities.map(async (ability) => {
				const description = item?.system.ability(ability.text)?.description ?? "";
				return {
					...ability,
					levels: ability.levels.join(", "),
					legacy: shared[ability.key] ? t("spycraft.agent.legacyStage", { stage: shared[ability.key].stage }) : "",
					description: description && await enrichHTML(description, { secrets: actor.isOwner, relativeTo: item })
				};
			}));
			return {
				...cls,
				img: item?.img,
				tierLabel: t(`spycraft.tiers.${cls.tier}`),
				coreAbility: item?.system.coreAbility,
				full: !canGainLevel(system.advancement, cls.id, cls.tier).allowed,
				requirementsUnmet: cls.requirements && !cls.requirements.met
					? t("spycraft.agent.requirementsUnmet", { list: cls.requirements.unmet.join(", ") })
					: "",
				abilities
			};
		}));
	}

	/** The derived numbers the Main tab shows, most as a label, value and optional tooltip. */
	#statsContext() {
		const system = this.actor.system;
		const stat = (label, value, tooltip = "") => ({ label: t(label), value, tooltip });
		return {
			combatStats: [
				stat("spycraft.agent.defense", system.defense.total, t("spycraft.agent.defenseHint", {
					class: system.defense.class, mod: system.defense.mod, origin: system.defense.origin, armor: signed(system.defense.armor)
				})),
				stat("spycraft.agent.dr", `${system.loadout.protection.dr.melee}/${system.loadout.protection.dr.ranged}`, t("spycraft.agent.drHint")),
				stat("spycraft.agent.initiative", signed(system.initiative.total)),
				stat("spycraft.agent.bab", signed(system.bab)),
				stat("spycraft.agent.melee", signed(system.attack.melee)),
				stat("spycraft.agent.unarmed", signed(system.attack.unarmed)),
				stat("spycraft.agent.ranged", signed(system.attack.ranged)),
				stat("spycraft.agent.speed", t("spycraft.agent.feet", { value: system.speed }))
			],
			checkStats: [
				stat("spycraft.agent.request", signed(system.request)),
				stat("spycraft.agent.gearCheck", signed(system.gearCheck)),
				...(system.surprise ? [stat("spycraft.agent.surprise", signed(system.surprise))] : []),
				stat("spycraft.agent.stressThreshold", system.stressThreshold),
				stat("spycraft.agent.subdualThreshold", system.subdualThreshold)
			],
			actionDice: {
				start: `${system.actionDice.count}d${system.actionDice.die}`,
				insight: system.actionDice.insight ? signed(system.actionDice.insight) : ""
			},
			knowledge: signed(system.knowledge)
		};
	}

	/**
	 * The Gear tab (Chapter 4): mission picks against the class codes and
	 * Charisma, the Reserve, Common Items, Possessions, weight and armor, and
	 * the inventory grouped by item type. The numbers come from deriveLoadout.
	 */
	#gearContext() {
		const system = this.actor.system;
		const loadout = system.loadout;
		const { picks, carrying, protection } = loadout;
		const charisma = picks.charisma;
		const sourceOptions = pickSourceOptions();
		const tooHigh = new Set(loadout.tooHigh);
		const groups = GEAR_TYPES.map((type) => {
			const items = this.#itemsOf(type).map((item) => this.#inventoryRow(item, sourceOptions, tooHigh.has(item.id)));
			// An editable sheet shows every group, so each has its create button.
			return { type, label: t(`spycraft.loadout.groups.${type}`), items, shown: items.length > 0 || this.isEditable };
		});
		const { encumbrance } = carrying;
		const { allowed, taken } = loadout.commonItems;
		return {
			picks,
			categories: picks.categories.map((entry) => ({
				...entry,
				label: categoryLabel(entry.key),
				reserve: system.gear.reserve.picks[entry.key],
				trades: system.gear.upgradeTrades[entry.key],
				tradable: UPGRADE_CATEGORIES.includes(entry.key),
				bad: entry.over > 0
			})),
			totalLine: t("spycraft.loadout.total", picks.total),
			caliberLine: t("spycraft.loadout.caliberLine", {
				caliber: caliberNumeral(loadout.missionCaliber),
				team: caliberNumeral(loadout.teamCaliber)
			}),
			classPicksLine: system.gearPicks ? t("spycraft.loadout.classPicks", { picks: system.gearPicks }) : t("spycraft.loadout.noClassPicks"),
			charismaLine: charisma.bonus
				? t("spycraft.loadout.charismaBonus", { count: charisma.bonus, categories: charisma.categories.map(categoryLabel).join(", "), used: charisma.used })
				: charisma.penalty ? t("spycraft.loadout.charismaPenalty", { count: charisma.penalty }) : "",
			teamPickOptions: [{ value: "", label: t("spycraft.loadout.none") }, ...categoryOptions()],
			upgrades: Object.entries(loadout.upgrades).filter(([, entry]) => entry.allowed || entry.used)
				.map(([letter, entry]) => t("spycraft.loadout.upgradesLine", { category: categoryLabel(letter), ...entry })).join(" · "),
			reserveLine: t("spycraft.loadout.reserveLimit", loadout.reserve),
			reserveOver: loadout.reserve.held > loadout.reserve.limit,
			requestBonus: signed(system.request),
			gearCheckBonus: signed(system.gearCheck),
			personalItems: [...system.gear.commonItems].join(","),
			missionItems: [...system.gear.missionItems].join(","),
			personalLabel: t("spycraft.loadout.personalItems", { count: taken.creation, allowed: allowed.creation }),
			missionLabel: t("spycraft.loadout.missionItems", { count: taken.mission, allowed: allowed.mission }),
			personalOver: taken.creation > allowed.creation,
			missionOver: taken.mission > allowed.mission,
			possessions: loadout.possessions.slots.map((slot) => t("spycraft.loadout.possessionSlot", {
				count: slot.count, caliber: caliberNumeral(slot.caliber), used: slot.used
			})).join(" · "),
			possessionsOver: loadout.possessions.unplaced > 0,
			load: t(`spycraft.loads.${carrying.load}`),
			weight: t("spycraft.loadout.weight", { weight: carrying.weight }),
			capacity: t("spycraft.loadout.capacity", carrying.capacity),
			encumbered: carrying.load !== "light",
			encumbrance: encumbrance.speed === null
				? t("spycraft.loadout.immobile")
				: t("spycraft.loadout.encumbrance", { defense: signed(encumbrance.defense), acp: signed(encumbrance.acp), speed: signed(encumbrance.speed) }),
			dr: `${protection.dr.melee}/${protection.dr.ranged}`,
			resistances: Object.entries(protection.resistances).map(([type, value]) => `${type} ${value}`).join(", "),
			acp: signed(protection.acp),
			hasItems: groups.some((group) => group.items.length),
			groups
		};
	}

	/**
	 * One inventory row: the item, its Caliber, a line of its key numbers, and
	 * the controls for where it came from, whether it's carried or worn.
	 * @param {Item} item
	 * @param {{value: string, label: string}[]} sourceOptions
	 * @param {boolean} overCaliber
	 */
	#inventoryRow(item, sourceOptions, overCaliber) {
		const system = item.system;
		return {
			id: item.id,
			name: item.name,
			img: item.img,
			caliber: system.caliber ? caliberNumeral(system.caliber) : "—",
			quantity: system.quantity > 1 ? system.quantity : 0,
			info: this.#itemInfo(item),
			overCaliber,
			sourceOptions,
			source: system.pick.source,
			carried: system.carried,
			wearable: isWearable(item),
			worn: system.worn
		};
	}

	/**
	 * A short line of an owned item's most used numbers.
	 * @param {Item} item
	 * @returns {string}
	 */
	#itemInfo(item) {
		const system = item.system;
		const housing = this.actor.system.loadout.housings[item.id];
		const parts = (...values) => [...values, housing && t("spycraft.gear.housingSummary", {
			count: housing.count, max: housing.max ?? "?"
		})].filter(Boolean).join(" · ");
		switch (item.type) {
			case "weapon": return parts(system.damage, system.errorThreat, this.#attackLabel(system), system.qualities);
			case "armor": return parts(...armorInfo(system));
			case "kit": return parts(kitSummary(system.grade));
			case "mechanism": return parts(system.powerRating && `PR ${system.powerRating}`, this.#ownedName(system.housing));
			case "upgrade": return parts(`${t("spycraft.gearColumns.cost")} ${system.cost}`, ...(system.target === "armor" ? armorInfo(system) : []),
				this.#ownedName(system.installedIn));
			case "ammunition": return parts(system.damage, `${t("spycraft.gearColumns.stockpiles")} ${system.stockpiles}`, this.#ownedName(system.weapon));
			case "vehicle": return parts(system.size, system.mph && `${system.mph} MPH`, system.defenseSave, system.qualities);
			default: return parts(categoryLabel(system.category), system.powerRating && `PR ${system.powerRating}`, system.cap);
		}
	}

	/**
	 * The name of an owned item an upgrade, Mechanism or ammunition points to,
	 * or the text itself (a Mechanism's Common Item housing).
	 * @param {string} id
	 * @returns {string}
	 */
	#ownedName(id) {
		return id ? (this.actor.items.get(id)?.name ?? id) : "";
	}

	/**
	 * A weapon's attack bonus: BAB, the category's key attribute and, without
	 * the proficiency, its untrained penalty (Table 4.77, p301).
	 * @param {object} weapon The weapon's system data.
	 * @returns {string}
	 */
	#attackLabel(weapon) {
		const system = this.actor.system;
		const basics = attackBasics(weapon.category, {
			proficiencies: [...system.proficiencies], qualities: weapon.qualityList, subCategory: weapon.subCategory
		});
		if (!basics.allowed) return t("spycraft.loadout.cannotAttack");
		const bonus = signed(system.bab + system.attributes[basics.attribute].mod + basics.penalty);
		return basics.trained ? `${t("spycraft.loadout.attack")} ${bonus}` : t("spycraft.loadout.attackUntrained", { bonus });
	}

	/** A feat row: its tree, and whether its prerequisites are met (p173). */
	#featContext(feat) {
		const check = this.actor.system.featChecks[feat.id];
		let status = "";
		if (check?.waived) status = t("spycraft.feat.waivedShort");
		else if (check && !check.met) status = t("spycraft.agent.requirementsUnmet", { list: check.unmet.join(", ") });
		return {
			...feat,
			treeLabel: feat.system.tree ? t(`spycraft.featTrees.${feat.system.tree}`) : "",
			unmet: Boolean(check && !check.met && !check.waived),
			status
		};
	}

	/** Name line, Career Level, XP, the health tracks and anything the rules want looked at. */
	#headerContext() {
		const system = this.actor.system;
		const classLine = system.classes.filter((cls) => cls.level > 0).map((cls) => `${cls.name} ${cls.level}`).join(" / ");
		return {
			classLine,
			careerLevel: system.careerLevel,
			nextXp: system.nextLevel.xp?.toLocaleString(game.i18n.lang) ?? "—",
			levelEarned: system.nextLevel.earned,
			warnings: system.warnings.map(({ key, data }) => t(key, data))
		};
	}

	/** One row per skill, with its bonus per key attribute written the book's way, e.g. "+4/+3" (p89). */
	#skillsContext() {
		const system = this.actor.system;
		return Object.entries(SKILLS).map(([key, config]) => {
			const skill = system.skills[key];
			return {
				key,
				label: t(`spycraft.skills.${key}`),
				attributes: config.attributes.map((attribute) => t(`spycraft.attributesAbbr.${attribute}`)).join("/"),
				focus: config.focus,
				ranks: skill.ranks,
				misc: skill.misc,
				classSkill: skill.classSkill,
				bonus: skill.bonuses.map(({ total }) => signed(total)).join("/"),
				resultCap: skill.resultCap,
				threatRange: skill.threatRange,
				errorRange: skill.errorRange,
				untrained: skill.untrained,
				overMax: skill.overMax,
				focuses: config.focus ? [...skill.focuses].join(",") : "",
				fortes: config.focus ? [...skill.fortes].join(",") : "",
				focusCount: config.focus ? `${skill.focusesUsed}/${skill.focusesEarned}` : ""
			};
		});
	}

	/** The Career Level record, newest last, with the controls each row needs. */
	#levelsContext() {
		const system = this.actor.system;
		const classOptions = this.actor.items.filter((item) => item.type === "class")
			.map((item) => ({ value: item.id, label: item.name }));
		const attributeOptions = ATTRIBUTES.map((key) => ({ value: key, label: t(`spycraft.attributes.${key}`) }));
		return system.levels.map((row, index) => ({
			...row,
			index,
			last: index === system.levels.length - 1,
			classOptions: row.missing ? [{ value: row.classId, label: t("spycraft.agent.missingClass") }, ...classOptions] : classOptions,
			attributeOptions,
			vitalityLabel: row.vitality === null ? "—" : `+${row.vitality}`,
			canRoll: !row.first && !row.missing
		}));
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		// `<string-tags>` builds its own text input; point it at the book's focus list for suggestions.
		for (const tags of this.element.querySelectorAll("string-tags[data-suggest]")) {
			tags.querySelector("input")?.setAttribute("list", `${context.rootId}-focus-${tags.dataset.suggest}`);
		}
		// Inventory rows edit their own item rather than the actor.
		for (const input of this.element.querySelectorAll("[data-item-field]")) {
			input.addEventListener("change", (event) => this.#onItemFieldChange(event));
		}
	}

	/**
	 * Save an inventory row's control to its item, and keep the change from
	 * submitting the actor's form.
	 * @param {Event} event
	 */
	async #onItemFieldChange(event) {
		event.stopPropagation();
		const input = event.currentTarget;
		const item = this.actor.items.get(input.closest("[data-item-id]")?.dataset.itemId);
		if (!item) return;
		await item.update({ [input.dataset.itemField]: input.type === "checkbox" ? input.checked : input.value });
	}

	/**
	 * The header's current vitality and wounds are derived, so store what's typed as damage taken.
	 * @override
	 */
	_processFormData(event, form, formData) {
		const data = super._processFormData(event, form, formData);
		for (const track of HEALTH_TRACKS) {
			const value = data.system?.[track]?.value;
			if (value === undefined) continue;
			delete data.system[track].value;
			if (Number.isFinite(value)) foundry.utils.mergeObject(data, this.actor.system.healthUpdate(track, value));
		}
		return data;
	}

	/**
	 * Change the Career Level record. Current vitality follows the maximum on
	 * its own, since the model stores damage taken.
	 * @param {object[]} advancement
	 */
	async #setAdvancement(advancement) {
		await this.actor.update({ "system.advancement": advancement });
	}

	/** Roll a class's vitality die for a level, into the chat log. */
	async #rollVitality(item, careerLevel) {
		const roll = await new Roll(`1d${item.system.vitalityDie}`).evaluate();
		await roll.toMessage({
			speaker: ChatMessage.getSpeaker({ actor: this.actor }),
			flavor: t("spycraft.agent.vitalityRoll", { name: item.name, level: careerLevel })
		});
		return roll.total;
	}

	/** Take a level in a class, rolling its vitality unless it's Career Level 1. */
	static async #onGainLevel(_event, target) {
		const item = this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId);
		if (!item) return;
		const advancement = foundry.utils.deepClone(this.actor.system._source.advancement);
		const { allowed, reason, max } = canGainLevel(advancement, item.id, item.system.tier);
		if (!allowed) return warn(reason === "careerLevel" ? "spycraft.agent.maxCareerLevel" : "spycraft.agent.maxClassLevel", { name: item.name, max });
		const vitality = advancement.length ? await this.#rollVitality(item, advancement.length + 1) : 0;
		advancement.push({ class: item.id, vitality, attribute: "" });
		await this.#setAdvancement(advancement);
	}

	/** Undo the most recent Career Level. */
	static async #onLoseLevel() {
		const advancement = foundry.utils.deepClone(this.actor.system._source.advancement);
		advancement.pop();
		await this.#setAdvancement(advancement);
	}

	/** Roll (or re-roll) one level's vitality die. */
	static async #onRollVitality(_event, target) {
		const index = Number(target.dataset.index);
		const advancement = foundry.utils.deepClone(this.actor.system._source.advancement);
		const item = this.actor.items.get(advancement[index]?.class);
		if (!item) return;
		advancement[index].vitality = await this.#rollVitality(item, index + 1);
		await this.#setAdvancement(advancement);
	}

	static async #onRollSkill(_event, target) {
		await rollSkillCheck(this.actor, target.dataset.skill);
	}

	static async #onRollKnowledge() {
		await rollKnowledgeCheck(this.actor);
	}

	/** Spend action dice on vitality, outside combat (p64). */
	static async #onHealWithDice() {
		const count = await askDice({
			title: t("spycraft.dice.heal"),
			hint: t("spycraft.dice.healHint"),
			ok: { label: t("spycraft.dice.heal"), icon: "fa-solid fa-heart-pulse" }
		});
		if (count) await healWithDice(this.actor, count);
	}

	static async #onRequestCheck() {
		await requestCheck(this.actor);
	}

	static async #onGearCheck() {
		await gearCheck(this.actor);
	}

	static async #onCreateItem(_event, target) {
		const type = target.dataset.type;
		await this.actor.createEmbeddedDocuments("Item", [{
			type,
			name: t("DOCUMENT.New", { type: t(`TYPES.Item.${type}`) })
		}], { renderSheet: true });
	}

	static #onEditItem(_event, target) {
		this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId)?.sheet.render(true);
	}

	/** Delete an owned item; a class takes its Career Levels with it (ClassModel). */
	static async #onDeleteItem(_event, target) {
		await this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId)?.deleteDialog();
	}
}
