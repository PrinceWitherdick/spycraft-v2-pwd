import { loadedAmmoName, reloadSources, reloadWeapon, shotsLabel } from "../actions/ammo.js";
import { attackLabel, weaponsOf } from "../actions/attack.js";
import { isPending } from "../actions/build-review.js";
import { activeCampaign, activeQualityKeys } from "../actions/campaign.js";
import { buyFeat, mayGainLevel, rollVitality } from "../actions/campaign-play.js";
import { AgentBuilder } from "../apps/AgentBuilder.js";
import { campaignRecordContext } from "./campaign-context.js";
import { featStatus, featTreeLabel } from "./feat-labels.js";
import { gearCheck, requestCheck } from "../actions/gear.js";
import { callContact, directPerson } from "../actions/contacts.js";
import { rollSubplot, setSubplotRaise, toggleSubplot } from "../actions/dossier.js";
import { AGENT_DETAILS, ATTRIBUTES, FOCUS_OPTIONS, GEAR_TYPES, PROFICIENCIES, SAVES, SKILLS } from "../config.js";
import { qualityName, signed, t, warn } from "../i18n.js";
import { canGainLevel } from "../rules/classes.js";
import { pointBuyCost } from "../rules/core-tables.js";
import { SIZE_ORDER } from "../rules/gear-codes.js";
import { distributeRanks, setRanksAt } from "../rules/skills.js";
import { LOADS, UPGRADE_CATEGORIES, liftLimits } from "../rules/gear.js";
import { CROSSROADS_ORDER, crossroadsBenefits } from "../rules/mission.js";
import { MAX_RAISE } from "../rules/subplots.js";
import { WEALTH_STATS, caliberNumeral } from "../rules/wealth.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { actorSheetActions, enrichNotes, healthFormData } from "./actor-sheets.js";
import { combatActions, statusContext, weaponRow } from "./combat-context.js";
import { armorInfo, categoryLabel, categoryOptions, isWearable, kitSummary, pickSourceOptions } from "./gear-labels.js";
import { dossierLists } from "./dossier-context.js";
import { describeGrant } from "./grant-labels.js";
import { membershipContext } from "./membership-context.js";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/** What a weapon's reloads are, by the kind of feed (p225). */
const RELOAD_LABELS = Object.freeze({
	magazine: "spycraft.ammo.reloadsOf.magazine",
	supply: "spycraft.ammo.reloadsOf.supply",
	belt: "spycraft.ammo.reloadsOf.belt",
	drum: "spycraft.ammo.reloadsOf.drum"
});

/** Pick sources that make an item part of the agent's own Wealth rather than the mission's (p217–219). */
const WEALTH_SOURCES = ["possession", "lifestyle"];

/**
 * A weight in pounds for a table cell, or a dash for none.
 * @param {number} weight
 * @returns {string}
 */
const pounds = (weight) => (weight ? t("spycraft.agent.pounds", { weight }) : "—");

/**
 * A weapon that belongs on a vehicle: a vehicle weapon, or one installed in a vehicle (p248, p299).
 * @param {Item} item
 * @returns {boolean}
 */
const isVehicleWeapon = (item) => (item.system.category === "vehicle") || Boolean(item.system.installedIn);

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
			buyFeat: AgentSheet.#onBuyFeat,
			loseLevel: AgentSheet.#onLoseLevel,
			rollVitality: AgentSheet.#onRollVitality,
			createItem: AgentSheet.#onCreateItem,
			requestCheck: AgentSheet.#onRequestCheck,
			gearCheck: AgentSheet.#onGearCheck,
			callContact: AgentSheet.#onCallContact,
			directContact: AgentSheet.#onDirectContact,
			toggleSubplot: AgentSheet.#onToggleSubplot,
			raiseSubplot: AgentSheet.#onRaiseSubplot,
			rollSubplot: AgentSheet.#onRollSubplot,
			reloadWeapon: AgentSheet.#onReloadWeapon,
			rollInitiative: AgentSheet.#onRollInitiative,
			addForte: AgentSheet.#onAddForte,
			deleteForte: AgentSheet.#onDeleteForte,
			respreadRanks: AgentSheet.#onRespreadRanks,
			openBuilder: AgentSheet.#onOpenBuilder,
			levelUp: AgentSheet.#onLevelUp,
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

	/** The Career Level the Skills tab spends points from, by index, and the levels there were when it was chosen; null for the latest. */
	#skillLevel = null;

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
				permanentModLabel: signed(system.attributes[key].permanentMod),
				// The record sheet's Temp Score and Temp Mod, while a condition or injury changes the score (p501).
				tempValue: system.attributes[key].conditions ? system.attributes[key].value : "—",
				tempModLabel: system.attributes[key].conditions ? signed(system.attributes[key].mod) : "—",
				talentLabel: system.attributes[key].talent ? signed(system.attributes[key].talent) : "",
				agingLabel: system.attributes[key].aging ? signed(system.attributes[key].aging) : "",
				cost: pointBuyCost(system.attributes[key].base) ?? "—"
			})),
			...this.#mainContext(),
			skills: this.#skillsContext(),
			skillSpending: this.#skillSpendingContext(),
			focusGroups: this.#focusContext(),
			classes,
			hasAbilities: classes.some((cls) => cls.abilities.length),
			levels: this.#levelsContext(),
			levelUp: this.#levelUpContext(),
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
			possessionItems: actor.items.filter((item) => WEALTH_SOURCES.includes(item.system.pick?.source))
				.sort((a, b) => a.sort - b.sort)
				.map((item) => ({ id: item.id, name: item.name, img: item.img, caliber: item.system.caliber ? caliberNumeral(item.system.caliber) : "—" })),
			isFaction: system.allegiance === "faction",
			allegianceOptions: { faction: "spycraft.allegiance.faction", freelance: "spycraft.allegiance.freelance" },
			dossier: this.#dossierContext(),
			membership: membershipContext(actor),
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
				// 10 + class + Dex + Size + misc − armor, as the record sheet sets it out (p501).
				row("spycraft.agent.defense", defense.total, [
					part("spycraft.agent.class", defense.class),
					part(abbr("dex"), defense.mod),
					part("spycraft.agent.size", defense.size),
					part("spycraft.agent.misc", defense.origin + defense.conditions),
					part("spycraft.agent.armor", defense.armor)
				], { base: defense.base, tooltip: t("spycraft.agent.defenseHint", {
					class: defense.class, mod: defense.mod, size: signed(defense.size), origin: defense.origin, armor: signed(defense.armor)
				}) }),
				row("spycraft.agent.initiative", signed(initiative.total), [
					part("spycraft.agent.class", initiative.base),
					part(abbr("dex"), initiative.mod),
					part("spycraft.agent.misc", initiative.insight + initiative.conditions)
				], { action: "rollInitiative", tooltip: t("spycraft.agent.rollInitiative") })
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
				], {
					action: "rollSave",
					data: { save: key },
					// Reflex carries the armor check penalty (p225).
					tooltip: save.armor ? `${t("spycraft.save.roll")}. ${t("spycraft.agent.reflexArmorHint", { acp: signed(save.armor) })}` : t("spycraft.save.roll")
				});
			}),
			attacks: [["unarmed", "str"], ["melee", "str"], ["ranged", "dex"]].map(([key, attribute]) => row(
				`spycraft.agent.${key}`, signed(system.attack[key]), [
					part("spycraft.agent.bab", system.bab),
					part(abbr(attribute), mod(attribute)),
					part("spycraft.agent.misc", system.attack[key] - system.bab - mod(attribute))
				],
				// Unarmed is the one attack with no weapon to pick; only the agent's owners make it.
				key === "unarmed" && actor.isOwner ? { action: "rollAttack", tooltip: `${t("spycraft.attack.roll")}: ${attackLabel(actor, null).label}` } : {}
			)),
			actionDice: {
				start: system.actionDice.count,
				die: `d${system.actionDice.die}`,
				insight: system.actionDice.insight ? signed(system.actionDice.insight) : "",
				hint: [
					t("spycraft.agent.actionDiceHint", { start: system.actionDice.count }),
					system.actionDice.awarded ? t("spycraft.agent.actionDiceAwarded", { count: system.actionDice.awarded }) : ""
				].filter(Boolean).join(" ")
			},
			speed: t("spycraft.agent.feet", { value: system.speed }),
			surprise: system.surprise ? signed(system.surprise) : "",
			combat,
			// The record sheet's weapon columns in its order (p501); vehicle weapons go with their vehicle.
			weapons: weaponsOf(actor).filter((item) => !isVehicleWeapon(item)).map((item) => {
				const weapon = item.system;
				return {
					...weaponRow(actor, item),
					columns: [weapon.recoil, weapon.damage, weapon.errorThreat, weapon.range, weapon.sizeHands, pounds(weapon.weight), weapon.qualities],
					ammo: this.#ammoContext(item)
				};
			}),
			armor: this.#itemsOf("armor").filter((item) => item.system.worn).map((item) => {
				const armor = item.system;
				// Special: the upgrades built into it (Table 4.14).
				const special = actor.items.filter((other) => other.type === "upgrade" && other.system.installedIn === item.id)
					.map((other) => other.name).join(", ");
				return {
					id: item.id,
					name: item.name,
					columns: [armor.damageReduction, armor.resistances, armor.defensePenalty, armor.armorCheckPenalty, armor.speed, armor.noticeDc,
						pounds(armor.weight), special]
				};
			}),
			dr: `${system.loadout.protection.dr.melee}/${system.loadout.protection.dr.ranged}`,
			...this.#vehiclesContext()
		};
	}

	/**
	 * A weapon's ammunition cell: its code and what's loaded, the shots in it,
	 * and the reloads left across the stockpiles it can load from (p225, p322).
	 * @param {Item} item
	 * @returns {object|null} Null for a weapon with no ammo code.
	 */
	#ammoContext(item) {
		const state = item.system.ammoState;
		if (!state?.tracked) return null;
		const sources = reloadSources(this.actor, item);
		const reloads = sources.reduce((sum, entry) => sum + entry.source.reloads, 0);
		// Partly used magazines set aside count separately (p361).
		const partials = sources.reduce((sum, entry) => sum + entry.source.partials.length, 0);
		const reloadsLabel = t(RELOAD_LABELS[state.feed] ?? RELOAD_LABELS.magazine, { count: reloads });
		return {
			code: state.code,
			special: loadedAmmoName(this.actor, item),
			loaded: state.loaded,
			capacity: state.capacity,
			empty: state.loaded === 0,
			reloadsLabel: partials ? `${reloadsLabel} + ${t("spycraft.ammo.partUsed", { count: partials })}` : reloadsLabel,
			noReloads: sources.every((entry) => entry.shots === 0),
			sourcesHint: sources.map(({ name, shots }) => t("spycraft.ammo.source", { name, shots })).join("; ")
		};
	}

	/**
	 * The record sheet's Vehicle and Vehicle Weapon boxes (p502): each vehicle
	 * the agent has, with the weapons installed in it, and any vehicle weapon
	 * not installed yet.
	 */
	#vehiclesContext() {
		const actor = this.actor;
		const vehicleWeapons = weaponsOf(actor).filter(isVehicleWeapon);
		const weaponContext = (item) => {
			const weapon = item.system;
			const blast = weapon.qualityList.find((quality) => quality.code === "BLS");
			return {
				...weaponRow(actor, item),
				columns: [weapon.damage, weapon.errorThreat, weapon.range, weapon.sizeHands, blast ? (blast.param || "✓") : "—"],
				ammo: this.#ammoContext(item)
			};
		};
		const vehicles = this.#itemsOf("vehicle").map((item) => {
			const vehicle = item.system;
			return {
				id: item.id,
				name: item.name,
				columns: [vehicle.size, vehicle.occupancy, vehicle.accelerationTurning, vehicle.mph, vehicle.defenseSave, vehicle.cargo,
					vehicle.rangeFuel, vehicle.qualities],
				weapons: vehicleWeapons.filter((weapon) => weapon.system.installedIn === item.id).map(weaponContext)
			};
		});
		const mounted = new Set(vehicles.map((vehicle) => vehicle.id));
		const uninstalled = vehicleWeapons.filter((weapon) => !mounted.has(weapon.system.installedIn)).map(weaponContext);
		return { vehicles, uninstalledWeapons: uninstalled, hasVehicles: vehicles.length > 0 || uninstalled.length > 0 };
	}

	/**
	 * The focus skills' focuses and fortes (p99–100), as the record sheet
	 * sets them out: Known and Forte boxes beside each focus the book lists,
	 * plus any others taken. Profession lists none, so its focuses are typed
	 * in. A forte is one part of a focus, such as one country, which is typed
	 * beside its box; a focus may have more than one. Fortes from before they
	 * belonged to a focus wait below for one to be chosen.
	 */
	#focusContext() {
		const skills = this.actor.system.skills;
		return Object.entries(FOCUS_OPTIONS).map(([key, options]) => {
			const skill = skills[key];
			const fortes = skill.fortes.map((forte, index) => ({ focus: forte.focus, detail: forte.detail, index }));
			const names = [...new Set([...options, ...skill.focuses])];
			return {
				key,
				label: t(`spycraft.skills.${key}`),
				count: `${skill.focusesUsed}/${skill.focusesEarned}`,
				typed: options.length === 0,
				rows: names.map((name) => {
					const own = fortes.filter((forte) => forte.focus === name);
					return { name, known: skill.focuses.has(name), forte: own.length > 0, fortes: own };
				}),
				loose: fortes.filter((forte) => !names.includes(forte.focus)),
				focusChoices: [{ value: "", label: t("spycraft.agent.chooseFocus") }, ...[...skill.focuses].map((name) => ({ value: name, label: name }))],
				focuses: [...skill.focuses].join(",")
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

	/**
	 * The Crossroads Title's tooltip, with what the title held gives (Table 1.16, p56).
	 * @returns {string}
	 */
	#crossroadsHint() {
		const hint = t("spycraft.crossroads.hint");
		if (!this.actor.system.crossroads) return hint;
		const { xp, dice } = crossroadsBenefits(this.actor.system.crossroads);
		return `${hint} ${t("spycraft.crossroads.current", { xp: Math.round(xp * 100), dice })}`;
	}

	/**
	 * The Dossier tab: the description, Interests, Subplots against the active
	 * limit, and contacts with the people they know (module/sheets/dossier-context.js).
	 */
	#dossierContext() {
		const system = this.actor.system;
		const active = system.subplotsOpen;
		const limit = system.allowances.subplots;
		return {
			...dossierLists(this.actor, this.#itemsOf("subplot"), this.#itemsOf("contact")),
			isGM: game.user.isGM,
			details: AGENT_DETAILS.filter((key) => key !== "codeName").map((key) => ({
				key,
				label: t(`spycraft.agent.details.${key}`),
				value: system.details[key],
				wide: key === "campaign"
			})),
			subplotLine: t("spycraft.agent.subplotsLine", { active, limit, completed: system.subplotsCompleted }),
			subplotsOver: active > limit,
			// Crossroads Titles (Table 1.16, p56), and where Reputation or Net Worth leaves the agent (p442).
			crossroadsOptions: Object.fromEntries(["", ...CROSSROADS_ORDER].map((key) => [key, key ? `spycraft.crossroads.${key}` : "spycraft.crossroads.none"])),
			crossroadsHint: this.#crossroadsHint(),
			standing: [
				system.standing === "good" ? "" : t(`spycraft.mission.standing.${system.standing}`),
				system.liquidationMissions ? t("spycraft.agent.liquidationMissions", { count: system.liquidationMissions }) : ""
			].filter(Boolean).join(" "),
			// The record sheet's Campaign Qualities line (p502): the season's and this mission's, set by the GC.
			campaignQualities: activeQualityKeys().map(qualityName).join(", "),
			campaign: campaignRecordContext(this.actor)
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
			// Ammunition bought with Common Items takes some of this mission's (p322).
			ammoItemsLine: loadout.commonItems.ammunition ? t("spycraft.loadout.ammoItems", { count: loadout.commonItems.ammunition }) : "",
			// Gadgets housed in Common Items, against Table 4.66 (p280).
			commonHousings: Object.entries(loadout.housings).filter(([, entry]) => entry.commonItem)
				.map(([name, entry]) => t("spycraft.loadout.commonHousing", { name, count: entry.count, max: entry.max ?? "?" })).join(" · "),
			personalOver: taken.creation > allowed.creation,
			missionOver: taken.mission > allowed.mission,
			possessions: loadout.possessions.slots.map((slot) => t("spycraft.loadout.possessionSlot", {
				count: slot.count, caliber: caliberNumeral(slot.caliber), used: slot.used
			})).join(" · "),
			possessionsOver: loadout.possessions.unplaced > 0,
			load: t(`spycraft.loads.${carrying.load}`),
			weight: t("spycraft.loadout.weight", { weight: carrying.weight }),
			// Table 4.3 is for a Medium character; other Sizes scale it (p219).
			sizeLine: carrying.size && carrying.size !== "M" ? t("spycraft.loadout.capacitySize", { size: t(`spycraft.sizes.${carrying.size}`) }) : "",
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
		const { housings, itemUpgrades } = this.actor.system.loadout;
		const housing = housings[item.id];
		// Upgrades go only on the item they came with (p214); a split or traded-down pick says so (p214, p228).
		const upgrades = itemUpgrades?.[item.id];
		const mode = system.pick?.source === "mission" && system.pick.mode;
		const parts = (...values) => [...values,
			mode && t(`spycraft.pickModes.${mode}`),
			upgrades && t("spycraft.gear.upgradesSummary", upgrades),
			housing && t("spycraft.gear.housingSummary", { count: housing.count, max: housing.max ?? "?" })
		].filter(Boolean).join(" · ");
		switch (item.type) {
			case "weapon": return parts(system.damage, system.errorThreat, this.#attackLine(item), system.qualities,
				shotsLabel(item) && t("spycraft.ammo.shotsLine", { shots: shotsLabel(item) }));
			case "armor": return parts(...armorInfo(system));
			case "kit": return parts(kitSummary(system.grade));
			case "mechanism": return parts(system.powerRating && `PR ${system.powerRating}`, this.#ownedName(system.housing));
			case "upgrade": return parts(`${t("spycraft.gearColumns.cost")} ${system.cost}`, ...(system.target === "armor" ? armorInfo(system) : []),
				this.#ownedName(system.installedIn));
			case "ammunition": return parts(system.damage, `${t("spycraft.gearColumns.stockpiles")} ${system.stockpiles}`,
				system.cost && t(`spycraft.gear.paidIn.${system.paidWith}`, { cost: system.cost }), this.#ownedName(system.weapon));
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
		return { ...feat, treeLabel: featTreeLabel(feat.system.tree), ...featStatus(this.actor.system.featChecks[feat.id]) };
	}

	/** The record sheet's top lines: classes, Career Level, XP, Speed, and anything the rules want looked at. */
	#headerContext() {
		const system = this.actor.system;
		const classLine = system.classes.filter((cls) => cls.level > 0).map((cls) => `${cls.name} ${cls.level}`).join(" / ");
		// A new agent, or one part-built, is offered the builder (module/apps/AgentBuilder.js).
		const drafted = AgentBuilder.hasDraft(this.actor);
		return {
			classLine,
			build: this.isEditable && (drafted || AgentBuilder.isBlank(this.actor)) ? this.#buildLabel(drafted) : "",
			// The record sheet's Player Name: whoever owns the agent, the GM aside.
			players: game.users.filter((user) => !user.isGM && this.actor.testUserPermission(user, "OWNER")).map((user) => user.name).join(", "),
			speed: t("spycraft.agent.feet", { value: system.speed }),
			// Medium unless the GC says otherwise (p219, p351).
			sizeOptions: SIZE_ORDER.map((size) => ({ value: size, label: t(`spycraft.sizes.${size}`) })),
			careerLevel: system.careerLevel,
			nextXp: system.nextLevel.xp?.toLocaleString(game.i18n.lang) ?? "—",
			levelEarned: system.nextLevel.earned,
			warnings: system.warnings.map(({ key, data }) => t(key, data))
		};
	}

	/**
	 * The Build button's label: to start, to carry on, or for a build waiting
	 * for the GM's approval (module/actions/build-review.js), to review it.
	 * @param {boolean} drafted Whether a draft is kept on the agent.
	 * @returns {string}
	 */
	#buildLabel(drafted) {
		if (isPending(this.actor)) return t(game.user.isGM ? "spycraft.builder.review.open" : "spycraft.builder.review.waitingButton");
		return t(drafted ? "spycraft.builder.continueBuild" : "spycraft.builder.build");
	}

	/**
	 * The Career tab's Level up (module/apps/AgentBuilder.js, level mode): once
	 * the XP is there and the levels allowed between missions aren't used up
	 * (p29, p409). The GM may level an agent up regardless.
	 * @returns {{label: string, hint: string, disabled: boolean}|null}
	 */
	#levelUpContext() {
		const actor = this.actor;
		if (!this.isEditable || !AgentBuilder.offersLevelUp(actor)) return null;
		const next = actor.system.careerLevel + 1;
		if (AgentBuilder.hasDraft(actor, "level")) return { label: t("spycraft.builder.continueLevelUp", { level: next }), hint: "", disabled: false };
		const refusal = AgentBuilder.levelRefusal(actor);
		const hint = refusal ? this.#levelRefusalText(refusal) : t("spycraft.builder.levelUpHint");
		return { label: t("spycraft.builder.levelUp", { level: next }), hint, disabled: Boolean(refusal) && !game.user.isGM };
	}

	/**
	 * Why the agent can't level up yet (AgentBuilder.levelRefusal), in words.
	 * @param {string} refusal
	 * @returns {string}
	 */
	#levelRefusalText(refusal) {
		return t(`spycraft.builder.levelRefusals.${refusal}`, {
			xp: this.actor.system.nextLevel.xp?.toLocaleString(game.i18n.lang) ?? "—",
			count: activeCampaign().levelsBetweenMissions
		});
	}

	/**
	 * The Career Level the Skills tab buys ranks at: the one chosen, or the latest.
	 * @returns {number} Its index, or −1 before Career Level 1.
	 */
	#spendingIndex() {
		const count = this.actor.system.levels.length;
		if (!count) return -1;
		// A level gained or lost since the choice goes back to the latest.
		if (this.#skillLevel?.count !== count) return count - 1;
		return Math.clamp(this.#skillLevel.index, 0, count - 1);
	}

	/**
	 * The Skills tab's spending line (p66): the Career Level whose points are
	 * being spent, with its class, and what it has left.
	 */
	#skillSpendingContext() {
		const system = this.actor.system;
		const index = this.#spendingIndex();
		const row = system.levels[index];
		const label = (level) => t("spycraft.agent.spendLevelOption", { level: level.careerLevel, name: level.className ?? t("spycraft.agent.missingClass") });
		return {
			hasLevels: index >= 0,
			index,
			careerLevel: row?.careerLevel ?? 0,
			options: system.levels.map((level, other) => ({ value: other, label: label(level) })),
			line: row ? t("spycraft.agent.levelSkillPoints", { spent: row.skillSpent, budget: row.skillPoints }) : "",
			over: Boolean(row && row.skillRemaining < 0),
			// Offered when some level overspends or buys past its rank limit.
			canRespread: system.levels.some((level) => level.skillRemaining < 0) || Object.values(system.skills).some((skill) => skill.overMax)
		};
	}

	/** One row per skill, with its bonus per key attribute written the book's way, e.g. "+4/+3" (p89). */
	#skillsContext() {
		const system = this.actor.system;
		const index = this.#spendingIndex();
		// Class skills, and so prices, are those of the level being spent (p66).
		const level = system.levels[index];
		const classSkills = new Set(level?.classSkills ?? []);
		return Object.entries(SKILLS).map(([key, config]) => {
			const skill = system.skills[key];
			return {
				key,
				label: t(`spycraft.skills.${key}`),
				attributes: config.attributes.map((attribute) => t(`spycraft.attributesAbbr.${attribute}`)).join("/"),
				focus: config.focus,
				ranks: skill.ranks,
				boughtHere: index >= 0 ? (skill.bought[index] ?? 0) : 0,
				misc: skill.misc,
				classSkill: level ? classSkills.has(key) : skill.classSkill,
				bonus: skill.bonuses.map(({ total }) => signed(total)).join("/"),
				resultCap: skill.resultCap,
				threatRange: skill.threatRange,
				errorRange: skill.errorRange,
				untrained: skill.untrained,
				overMax: skill.overMax,
				focuses: config.focus ? [...skill.focuses].join(",") : "",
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
		// A focus's Forte box, what part of the focus it is, and which focus an older forte belongs to.
		for (const input of this.element.querySelectorAll("[data-forte-toggle], [data-forte-detail], [data-forte-focus]")) {
			input.addEventListener("change", (event) => this.#onForteChange(event));
		}
		// Ranks are bought at a Career Level, which the Skills tab chooses (p66).
		for (const input of this.element.querySelectorAll("[data-skill-bought]")) {
			input.addEventListener("change", (event) => this.#onBoughtChange(event));
		}
		this.element.querySelector("[data-skill-level]")?.addEventListener("change", (event) => {
			event.stopPropagation();
			this.#skillLevel = { index: Number(event.currentTarget.value), count: this.actor.system.levels.length };
			this.render();
		});
	}

	/**
	 * Ranks bought at the Career Level the Skills tab is spending, which the
	 * form can't save itself.
	 * @param {Event} event
	 */
	async #onBoughtChange(event) {
		event.stopPropagation();
		const input = event.currentTarget;
		const key = input.dataset.skillBought;
		const index = this.#spendingIndex();
		const stored = this.actor.system._source.skills[key]?.bought;
		if (!stored || index < 0) return;
		await this.actor.update({ [`system.skills.${key}.bought`]: setRanksAt(stored, index, Number(input.value)) });
	}

	/**
	 * Change one focus skill's fortes, which the form can't save itself.
	 * @param {string} skill
	 * @param {(fortes: {focus: string, detail: string}[]) => {focus: string, detail: string}[]} change
	 */
	async #changeFortes(skill, change) {
		const stored = this.actor.system._source.skills[skill]?.fortes;
		if (!stored) return;
		await this.actor.update({ [`system.skills.${skill}.fortes`]: change(stored.map((forte) => ({ ...forte }))) });
	}

	/**
	 * A Forte box ticked or cleared, a forte's part typed, or an older forte given its focus.
	 * @param {Event} event
	 */
	async #onForteChange(event) {
		event.stopPropagation();
		const input = event.currentTarget;
		const { forteToggle, forteDetail, forteFocus, index } = input.dataset;
		if (forteToggle) {
			const focus = input.value;
			return this.#changeFortes(forteToggle, (fortes) => (input.checked
				? [...fortes, { focus, detail: "" }]
				: fortes.filter((forte) => forte.focus !== focus)));
		}
		const skill = forteDetail ?? forteFocus;
		const key = forteDetail ? "detail" : "focus";
		return this.#changeFortes(skill, (fortes) => fortes.map((forte, other) => (other === Number(index) ? { ...forte, [key]: input.value } : forte)));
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
		let value = input.value;
		if (input.type === "checkbox") value = input.checked;
		else if (input.type === "number") value = input.value === "" ? null : Number(input.value);
		await item.update({ [input.dataset.itemField]: value });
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
		const update = { [path]: [...entries] };
		// A proficiency's forte is +1 with it held, so it goes with the proficiency.
		if (path === "system.proficiencies" && !input.checked) {
			update["system.proficiencyFortes"] = this.actor._source.system.proficiencyFortes.filter((key) => key !== input.value);
		}
		await this.actor.update(update);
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

	/** Take a level in a class, rolling its vitality unless it's Career Level 1. */
	static async #onGainLevel(_event, target) {
		const item = this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId);
		if (!item) return;
		const advancement = foundry.utils.deepClone(this.actor.system._source.advancement);
		const { allowed, reason, max } = canGainLevel(advancement, item.id, item.system.tier);
		if (!allowed) return warn(reason === "careerLevel" ? "spycraft.agent.maxCareerLevel" : "spycraft.agent.maxClassLevel", { name: item.name, max });
		// Levels come between missions: 1, or 2 under fast growth (p29, p409).
		if (!mayGainLevel(this.actor)) return;
		const vitality = advancement.length ? await rollVitality(this.actor, item, advancement.length + 1) : 0;
		advancement.push({ class: item.id, vitality, attribute: "" });
		await this.#setAdvancement(advancement);
	}

	/** Feat purchase: trade XP for a feat at a mission's end (p409). */
	static async #onBuyFeat() {
		await buyFeat(this.actor);
	}

	/** Undo the most recent Career Level, with the ranks it bought. */
	static async #onLoseLevel() {
		const advancement = foundry.utils.deepClone(this.actor.system._source.advancement);
		advancement.pop();
		const ranks = Object.entries(this.actor.system._source.skills)
			.filter(([, skill]) => skill.bought.length > advancement.length)
			.map(([key, skill]) => [`system.skills.${key}.bought`, skill.bought.slice(0, advancement.length)]);
		await this.actor.update({ "system.advancement": advancement, ...Object.fromEntries(ranks) });
	}

	/**
	 * Buy every skill's ranks again, level by level, as cheaply as each level's
	 * class allows (p66), after asking: older agents' ranks were spread over
	 * the levels without knowing the classes.
	 */
	static async #onRespreadRanks() {
		const system = this.actor.system;
		const confirmed = await foundry.applications.api.DialogV2.confirm({
			window: { title: t("spycraft.agent.respreadRanks") },
			content: `<p>${t("spycraft.agent.respreadRanksConfirm")}</p>`
		});
		if (!confirmed) return;
		const bought = distributeRanks({
			totals: Object.fromEntries(Object.keys(SKILLS).map((key) => [key, system.skills[key].ranks])),
			levels: system.levels.map((row) => ({ budget: row.skillPoints, classSkills: row.classSkills, maxBonus: row.maxBonus }))
		});
		await this.actor.update(Object.fromEntries(Object.entries(bought).map(([key, perLevel]) => [`system.skills.${key}.bought`, perLevel])));
	}

	/** Roll (or re-roll) one level's vitality die. */
	static async #onRollVitality(_event, target) {
		const index = Number(target.dataset.index);
		const advancement = foundry.utils.deepClone(this.actor.system._source.advancement);
		const item = this.actor.items.get(advancement[index]?.class);
		if (!item) return;
		advancement[index].vitality = await rollVitality(this.actor, item, index + 1);
		await this.#setAdvancement(advancement);
	}

	static async #onRequestCheck() {
		await requestCheck(this.actor);
	}

	static async #onGearCheck() {
		await gearCheck(this.actor);
	}

	/** Add another forte to a focus: a second country of the same region, say (p100). */
	static async #onAddForte(_event, target) {
		const { skill, focus } = target.dataset;
		await this.#changeFortes(skill, (fortes) => [...fortes, { focus, detail: "" }]);
	}

	/** Remove one forte. */
	static async #onDeleteForte(_event, target) {
		const { skill, index } = target.dataset;
		await this.#changeFortes(skill, (fortes) => fortes.filter((_, other) => other !== Number(index)));
	}

	/** Take the Reload action with a weapon (p361). */
	static async #onReloadWeapon(_event, target) {
		const weapon = this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId);
		if (weapon) await reloadWeapon(this.actor, weapon);
	}

	/**
	 * Roll Initiative in the current combat, joining it if need be; the combat
	 * decides between Fluid and static Initiative (module/documents/combat.js).
	 * Foundry itself says so when there's no combat to join.
	 */
	static async #onRollInitiative() {
		await this.actor.rollInitiative({ createCombatants: true });
	}

	/**
	 * The Dossier item a button sits in: a Subplot or contact.
	 * @param {HTMLElement} target
	 * @returns {Item|undefined}
	 */
	#dossierItem(target) {
		return this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId);
	}

	/** Call on one of a contact's consultants or specialists with a Networking/Contact check (p146). */
	static async #onCallContact(_event, target) {
		const contact = this.#dossierItem(target);
		if (contact) await callContact(this.actor, contact, Number(target.dataset.index));
	}

	/** Have a summoned consultant make his check, or a specialist use his ability (p461). */
	static async #onDirectContact(_event, target) {
		const contact = this.#dossierItem(target);
		if (contact) await directPerson(contact, Number(target.dataset.index));
	}

	/** The GC activates a Subplot for this mission, or takes it back (p55). */
	static async #onToggleSubplot(_event, target) {
		const item = this.#dossierItem(target);
		if (item) await toggleSubplot(item);
	}

	/** The GC raises an active Subplot's Threat Level by 1 more, up to 2, then back to 0 (p55). */
	static async #onRaiseSubplot(_event, target) {
		const item = this.#dossierItem(target);
		if (item) await setSubplotRaise(item, (item.system.raise + 1) % (MAX_RAISE + 1));
	}

	/** Roll a Subplot's Challenge, Will save or climax (p56–61). */
	static async #onRollSubplot(_event, target) {
		const item = this.#dossierItem(target);
		if (item) await rollSubplot(item);
	}

	/** Open the character builder (p13–63). */
	static #onOpenBuilder() {
		AgentBuilder.open(this.actor);
	}

	/**
	 * Gain a Career Level in the builder's level mode (p15, p29). A level
	 * already begun carries on; otherwise the XP and the levels allowed
	 * between missions must allow it, which the GM may go past.
	 */
	static async #onLevelUp() {
		const actor = this.actor;
		const refusal = AgentBuilder.hasDraft(actor, "level") ? null : AgentBuilder.levelRefusal(actor);
		if (refusal === "maxLevel") return;
		if (refusal) {
			const text = this.#levelRefusalText(refusal);
			if (!game.user.isGM) return ui.notifications.warn(text);
			const override = await foundry.applications.api.DialogV2.confirm({
				window: { title: t("spycraft.builder.levelUp", { level: actor.system.careerLevel + 1 }) },
				content: `<p>${text}</p><p>${t("spycraft.builder.levelOverride")}</p>`
			});
			if (!override) return;
		}
		AgentBuilder.open(actor, { mode: "level" });
	}

	static async #onCreateItem(_event, target) {
		const type = target.dataset.type;
		await this.actor.createEmbeddedDocuments("Item", [{
			type,
			name: t("DOCUMENT.New", { type: t(`TYPES.Item.${type}`) })
		}], { renderSheet: true });
	}
}
