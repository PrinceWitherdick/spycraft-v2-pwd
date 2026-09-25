import { attackLabel, weaponsOf } from "../actions/attack.js";
import { gearCheck, requestCheck } from "../actions/gear.js";
import { AGENT_DETAILS, ATTRIBUTES, CONTACT_GRADES, FOCUS_OPTIONS, GEAR_TYPES, PROFICIENCIES, SAVES, SKILLS } from "../config.js";
import { signed, t, warn } from "../i18n.js";
import { canGainLevel } from "../rules/classes.js";
import { pointBuyCost } from "../rules/core-tables.js";
import { LOADS, UPGRADE_CATEGORIES, liftLimits } from "../rules/gear.js";
import { WEALTH_STATS, caliberNumeral } from "../rules/wealth.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { actorSheetActions, enrichNotes, healthFormData } from "./actor-sheets.js";
import { combatActions, statusContext, weaponRow } from "./combat-context.js";
import { armorInfo, categoryLabel, categoryOptions, isWearable, kitSummary, pickSourceOptions } from "./gear-labels.js";
import { describeGrant } from "./grant-labels.js";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/** The lists of rows the Dossier tab adds to and deletes from. */
const ROW_LISTS = ["subplots", "contacts"];

/**
 * A number for one of the sheet's boxes, with a true minus sign.
 * @param {number} value
 * @returns {string}
 */
const plain = (value) => (value < 0 ? `−${Math.abs(value)}` : `${value}`);

/**
 * One box of a "total = parts" row.
 * @param {string} label  Localization key.
 * @param {number} value
 */
const part = (label, value) => ({ label: t(label), value: plain(value) });

/**
 * The agent's character sheet (milestone M1). It follows the order of the
 * book's record sheet (p501–502) in the system's own style: the statistics
 * block with each derived value written out as "total = parts", then skills
 * and focuses, career, gear, Wealth and the dossier. Every number it shows but
 * doesn't let the player type comes from `deriveAgent` via the AgentModel.
 */
export class AgentSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
	static DEFAULT_OPTIONS = {
		classes: [SYSTEM_ID, "spycraft", "spycraft-actor-window", "spycraft-agent"],
		position: { width: 820, height: 880 },
		window: { resizable: true },
		form: { submitOnChange: true },
		actions: {
			gainLevel: AgentSheet.#onGainLevel,
			loseLevel: AgentSheet.#onLoseLevel,
			rollVitality: AgentSheet.#onRollVitality,
			createItem: AgentSheet.#onCreateItem,
			requestCheck: AgentSheet.#onRequestCheck,
			gearCheck: AgentSheet.#onGearCheck,
			addRow: AgentSheet.#onAddRow,
			deleteRow: AgentSheet.#onDeleteRow,
			...actorSheetActions,
			...combatActions
		}
	};

	static PARTS = {
		header: { template: templatePath("actor/agent/header.hbs") },
		tabs: { template: templatePath("actor/tab-rail.hbs") },
		main: { template: templatePath("actor/agent/main.hbs"), scrollable: [""] },
		skills: { template: templatePath("actor/agent/skills.hbs"), scrollable: [""] },
		career: { template: templatePath("actor/agent/career.hbs"), scrollable: [""] },
		gear: { template: templatePath("actor/agent/gear.hbs"), scrollable: [""] },
		wealth: { template: templatePath("actor/agent/wealth.hbs"), scrollable: [""] },
		dossier: { template: templatePath("actor/agent/dossier.hbs"), scrollable: [""] },
		notes: { template: templatePath("actor/notes.hbs"), scrollable: [""] }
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
				{ id: "dossier", icon: "fa-solid fa-address-card" },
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
		const classes = await this.#classesContext();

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
			...this.#mainContext(),
			skills: this.#skillsContext(),
			focusGroups: this.#focusContext(),
			classes,
			hasAbilities: classes.some((cls) => cls.abilities.length),
			levels: this.#levelsContext(),
			talent,
			specialty,
			origins: [
				{ item: originOf(talent), dropHint: "spycraft.agent.dropTalent" },
				{ item: originOf(specialty), dropHint: "spycraft.agent.dropSpecialty" }
			],
			originFeats: system.origin.feats.join("; "),
			feats: itemsOf("feat").map((feat) => this.#featContext(feat)),
			...this.#proficiencyContext(),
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
			dossier: this.#dossierContext(),
			enrichedNotes: await enrichNotes(actor)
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

	/**
	 * The Agent tab: the record sheet's statistics block (p501). Each derived
	 * value is a "total = parts" row as p61–62 builds it, with whatever the
	 * book's columns don't name (origin, insight, conditions) under Misc. Then
	 * the weapons, the armor worn, conditions and critical injuries.
	 */
	#mainContext() {
		const actor = this.actor;
		const system = actor.system;
		const combat = statusContext(actor);
		const careerLevel = system.careerLevel;
		const mod = (key) => system.attributes[key].mod;
		const abbr = (key) => `spycraft.attributesAbbr.${key}`;
		const row = (label, total, parts, extra = {}) => ({ label: t(label), total, parts, ...extra });
		const { defense, initiative } = system;
		/** A check bonus of Career Level + an attribute (p62). */
		const check = (label, attribute, total, action, tooltip) => row(label, signed(total), [
			part("spycraft.agent.careerLevelShort", careerLevel),
			part(abbr(attribute), mod(attribute)),
			part("spycraft.agent.misc", total - careerLevel - mod(attribute))
		], { action, tooltip: t(tooltip) });
		const buildUp = (label, track, threshold) => ({
			label: t(label),
			totalLabel: t("spycraft.agent.threshold"),
			total: threshold,
			name: `system.${track}`,
			value: system[track],
			min: 0,
			tooltip: combat[track].label
		});
		const health = (track) => ({
			label: t(`spycraft.agent.${track}`),
			totalLabel: t("spycraft.agent.total"),
			total: system[track].max,
			name: `system.${track}.value`,
			value: system[track].value
		});

		return {
			health: [
				health("vitality"),
				buildUp("spycraft.combat.subdual", "subdual", system.subdualThreshold),
				health("wounds"),
				buildUp("spycraft.combat.stress", "stress", system.stressThreshold)
			],
			defenses: [
				row("spycraft.agent.defense", defense.total, [
					part("spycraft.agent.class", defense.class),
					part(abbr("dex"), defense.mod),
					part("spycraft.agent.misc", defense.origin + defense.size + defense.conditions),
					part("spycraft.agent.armor", defense.armor)
				], { base: defense.base, tooltip: t("spycraft.agent.defenseHint", {
					class: defense.class, mod: defense.mod, origin: defense.origin, armor: signed(defense.armor)
				}) }),
				row("spycraft.agent.initiative", signed(initiative.total), [
					part("spycraft.agent.class", initiative.base),
					part(abbr("dex"), initiative.mod),
					part("spycraft.agent.misc", initiative.insight + initiative.conditions)
				])
			],
			checks: [
				check("spycraft.agent.knowledge", "int", system.knowledge, "rollKnowledge", "spycraft.check.rollKnowledge"),
				check("spycraft.agent.request", "cha", system.request, "requestCheck", "spycraft.loadout.requestCheck"),
				check("spycraft.agent.gearCheck", "wis", system.gearCheck, "gearCheck", "spycraft.loadout.gearCheck")
			],
			saves: Object.entries(SAVES).map(([key, attribute]) => {
				const save = system.saves[key];
				return row(`spycraft.saves.${key}`, signed(save.total), [
					part("spycraft.agent.base", save.base),
					part(abbr(attribute), save.mod),
					part("spycraft.agent.misc", save.total - save.base - save.mod)
				], { action: "rollSave", data: { save: key }, tooltip: t("spycraft.save.roll") });
			}),
			attacks: [["unarmed", "str"], ["melee", "str"], ["ranged", "dex"]].map(([key, attribute]) => row(
				`spycraft.agent.${key}`, signed(system.attack[key]), [
					part("spycraft.agent.bab", system.bab),
					part(abbr(attribute), mod(attribute)),
					part("spycraft.agent.misc", system.attack[key] - system.bab - mod(attribute))
				],
				// Unarmed is the one attack with no weapon to pick.
				key === "unarmed" ? { action: "rollAttack", tooltip: `${t("spycraft.attack.roll")}: ${attackLabel(actor, null).label}` } : {}
			)),
			actionDice: {
				start: system.actionDice.count,
				die: `d${system.actionDice.die}`,
				insight: system.actionDice.insight ? signed(system.actionDice.insight) : ""
			},
			speed: t("spycraft.agent.feet", { value: system.speed }),
			surprise: system.surprise ? signed(system.surprise) : "",
			combat,
			weapons: weaponsOf(actor).map((item) => {
				const weapon = item.system;
				return {
					...weaponRow(actor, item),
					columns: [weapon.damage, weapon.errorThreat, weapon.range, weapon.recoil, weapon.sizeHands, weapon.qualities]
				};
			}),
			armor: this.#itemsOf("armor").filter((item) => item.system.worn).map((item) => {
				const armor = item.system;
				return {
					id: item.id,
					name: item.name,
					columns: [armor.damageReduction, armor.resistances, armor.defensePenalty, armor.armorCheckPenalty, armor.speed, armor.noticeDc]
				};
			}),
			dr: `${system.loadout.protection.dr.melee}/${system.loadout.protection.dr.ranged}`
		};
	}

	/**
	 * The focus skills' focuses (p99–100): a box for each one the book lists,
	 * plus any others taken. Profession lists none, so it's typed in. Fortes
	 * are one part of a focus, such as one country, so they're always typed.
	 */
	#focusContext() {
		const skills = this.actor.system.skills;
		return Object.entries(FOCUS_OPTIONS).map(([key, options]) => {
			const skill = skills[key];
			return {
				key,
				label: t(`spycraft.skills.${key}`),
				count: `${skill.focusesUsed}/${skill.focusesEarned}`,
				typed: options.length === 0,
				rows: [...new Set([...options, ...skill.focuses])].map((name) => ({ name, known: skill.focuses.has(name) })),
				focuses: [...skill.focuses].join(","),
				fortes: [...skill.fortes].join(",")
			};
		});
	}

	/**
	 * The weapon proficiencies (p30) as the record sheet sets them out: two
	 * columns of Proficient and Forte boxes, the list running down the left first.
	 */
	#proficiencyContext() {
		const system = this.actor.system;
		const options = PROFICIENCIES.map((key) => ({
			key,
			label: t(`spycraft.proficiencies.${key}`),
			taken: system.proficiencies.has(key),
			forte: system.proficiencyFortes.has(key)
		}));
		const half = Math.ceil(options.length / 2);
		return {
			proficiencyColumns: [0, 1],
			proficiencyRows: options.slice(0, half).map((left, index) => [left, options[half + index]].filter(Boolean))
		};
	}

	/** The Dossier tab: the description, Subplots against the active limit, and contacts. */
	#dossierContext() {
		const system = this.actor.system;
		const active = system.subplots.filter((subplot) => subplot.name && !subplot.completed).length;
		const limit = system.allowances.subplots;
		return {
			details: AGENT_DETAILS.filter((key) => key !== "codeName").map((key) => ({
				key,
				label: t(`spycraft.agent.details.${key}`),
				value: system.details[key],
				wide: key === "campaign"
			})),
			subplots: system.subplots.map((subplot, index) => ({ ...subplot, index })),
			subplotLine: t("spycraft.agent.subplotsLine", {
				active, limit, completed: system.subplots.filter((subplot) => subplot.completed).length
			}),
			subplotsOver: active > limit,
			contacts: system.contacts.map((contact, index) => ({
				index,
				title: t("spycraft.agent.contactNumber", { number: index + 1 }),
				name: contact.name,
				grades: CONTACT_GRADES.map((grade) => ({ key: grade, label: t(`spycraft.agent.contactGrades.${grade}`), value: contact[grade] }))
			}))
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
			// Table 4.3's row for this Strength, with the load carried now marked (p220).
			loads: LOADS.map((load) => ({
				label: t(`spycraft.loads.${load}`),
				limit: load === "overloaded" ? `${carrying.capacity.extreme}+` : carrying.capacity[load],
				current: load === carrying.load
			})),
			lift: liftLimits(carrying.capacity.heavy),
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
			case "weapon": return parts(system.damage, system.errorThreat, this.#attackLine(item), system.qualities);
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
	 * A weapon's attack bonus as a line of its gear row (Table 4.77, p301).
	 * @param {Item} weapon
	 * @returns {string}
	 */
	#attackLine(weapon) {
		const attack = attackLabel(this.actor, weapon);
		if (!attack.allowed) return t("spycraft.loadout.cannotAttack");
		return attack.trained ? `${t("spycraft.loadout.attack")} ${attack.label}` : t("spycraft.loadout.attackUntrained", { bonus: attack.label });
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

	/** The record sheet's top lines: classes, Career Level, XP, Speed, and anything the rules want looked at. */
	#headerContext() {
		const system = this.actor.system;
		const classLine = system.classes.filter((cls) => cls.level > 0).map((cls) => `${cls.name} ${cls.level}`).join(" / ");
		return {
			classLine,
			speed: t("spycraft.agent.feet", { value: system.speed }),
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
		// Focus and proficiency boxes each add or remove one entry of a set.
		for (const input of this.element.querySelectorAll("input[data-toggle-set]")) {
			input.addEventListener("change", (event) => this.#onToggleSet(event));
		}
		// Inventory rows edit their own item rather than the actor.
		for (const input of this.element.querySelectorAll("[data-item-field]")) {
			input.addEventListener("change", (event) => this.#onItemFieldChange(event));
		}
	}

	/**
	 * The tab rail hangs outside the window's right edge, so keep the window far
	 * enough from the screen's right side, when dragged or resized, that the rail
	 * stays in reach. The same clamp dnd5e uses for its rail.
	 * @override
	 */
	_updatePosition(position) {
		const pos = super._updatePosition(position);
		const rail = this.element?.querySelector("nav.spycraft-tab-rail")?.offsetWidth ?? 0;
		if (!rail) return pos;
		const { clientWidth } = this.element.ownerDocument.documentElement;
		const width = typeof pos.width === "number" ? pos.width : this.element.offsetWidth;
		pos.left = Math.clamp(pos.left, 0, Math.max(clientWidth - width - rail, 0));
		if (typeof pos.width === "number") pos.width = Math.min(pos.width, Math.max(clientWidth - pos.left - rail, 0));
		return pos;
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
	 * Add or remove one entry of a set, such as a focus or a proficiency, and
	 * keep the change from submitting the actor's form. Several boxes share a
	 * set, so they can't each be a named form field.
	 * @param {Event} event
	 */
	async #onToggleSet(event) {
		event.stopPropagation();
		const input = event.currentTarget;
		const path = input.dataset.toggleSet;
		const entries = new Set(foundry.utils.getProperty(this.actor._source, path) ?? []);
		if (input.checked) entries.add(input.value);
		else entries.delete(input.value);
		await this.actor.update({ [path]: [...entries] });
	}

	/**
	 * The current vitality and wounds are derived, so store what's typed as damage taken.
	 * @override
	 */
	_processFormData(event, form, formData) {
		return healthFormData(this.actor, super._processFormData(event, form, formData));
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

	static async #onRequestCheck() {
		await requestCheck(this.actor);
	}

	static async #onGearCheck() {
		await gearCheck(this.actor);
	}

	/** Add a blank Subplot or contact. */
	static async #onAddRow(_event, target) {
		const list = target.dataset.list;
		if (!ROW_LISTS.includes(list)) return;
		await this.actor.update({ [`system.${list}`]: [...this.actor.system._source[list], {}] });
	}

	/** Delete a Subplot or contact. */
	static async #onDeleteRow(_event, target) {
		const list = target.dataset.list;
		if (!ROW_LISTS.includes(list)) return;
		const index = Number(target.dataset.index);
		await this.actor.update({ [`system.${list}`]: this.actor.system._source[list].filter((_, other) => other !== index) });
	}

	static async #onCreateItem(_event, target) {
		const type = target.dataset.type;
		await this.actor.createEmbeddedDocuments("Item", [{
			type,
			name: t("DOCUMENT.New", { type: t(`TYPES.Item.${type}`) })
		}], { renderSheet: true });
	}
}
