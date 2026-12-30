import { actorRules, ruleButtons, usesLeftFor } from "../actions/feat-rules.js";
import { regionOptions } from "./region-options.js";
import { loadedAmmoName, reloadSources, reloadWeapon, shotsLabel } from "../actions/ammo.js";
import { attackLabel, isVehicleWeapon, weaponSlots, weaponsOf } from "../actions/attack.js";
import { missionKitAction } from "../actions/archetypes.js";
import { askText, confirm, knowledgeCheck, sheetSkillTotals } from "../actions/check.js";
import { initiativeBonus } from "../actions/initiative.js";
import { activeCampaign, activeQualityKeys, inIntelPhase } from "../actions/campaign.js";
import { buyFeat, mayGainLevel, rollVitality } from "../actions/campaign-play.js";
import { liquidateAgentWealth, moveWealth, sellAsset } from "../actions/wealth.js";
import { buyPickWithStanding } from "../actions/field-picks.js";
import { openLedger } from "../actions/cash.js";
import { resetAgent } from "../actions/agent-reset.js";
import { AgentBuilder, BY_HAND_FLAG } from "../apps/AgentBuilder.js";
import { CatalogBrowser } from "../apps/CatalogBrowser.js";
import { openMissionPicker } from "../apps/intel-phase/mission-gear-host.js";
import { GearPicksApp } from "../apps/GearPicksApp.js";
import { FeatTreeApp } from "../apps/FeatTreeApp.js";
import { RespecApp } from "../apps/RespecApp.js";
import { campaignRecordContext } from "./campaign-context.js";
import { featHoldLabel, featStatus, featTreeLabel } from "./feat-labels.js";
import { chosenLabel } from "./ability-pick-labels.js";
import { featChosenLabel } from "./feat-pick-options.js";
import { heldPowerOf } from "./item-facts.js";
import { gearCheck, requestCheck } from "../actions/gear.js";
import { callContact, directPerson } from "../actions/contacts.js";
import { rollSubplot, setSubplotRaise, toggleSubplot } from "../actions/dossier.js";
import { giveUpInterest } from "../actions/interests.js";
import { revealSubplot } from "../actions/subplot-play.js";
import { AGENT_LOOKS, ATTRIBUTES, FOCUS_KINDS, FOCUS_NOTES, FOCUS_OPTIONS, GEAR_TYPES, PROFICIENCIES, SAVES, SKILLS } from "../config.js";
import { money, qualityName, signed, t, warn } from "../i18n.js";
import { LimitedViewMixin, dropUnusedParts } from "./limited-view.js";
import { attackConditionPenalty } from "../rules/combat.js";
import { focusKindOrder } from "../rules/focus-kinds.js";
import { postNote } from "../chat/cards.js";
import { extraDice, extraLabel, spendExtraDice } from "../actions/bonus-dice.js";
import { bookTable, bookTextFor } from "../importer/book-text.js";
import { abilityLayout } from "../rules/book-text.js";
import { abilityTitle, canGainLevel } from "../rules/classes.js";
import { abilityPickParts, classPickInput, picksAtLevel } from "../rules/ability-picks.js";
import { formatRanges } from "../rules/checks.js";
import { pointBuyCost } from "../rules/core-tables.js";
import { distributeRanks } from "../rules/skills.js";
import { LOADS, MISSION_SOURCES, liftLimits } from "../rules/gear.js";
import { MAX_RAISE } from "../rules/subplots.js";
import { standingKey } from "../rules/mission.js";
import { HOME_SLOTS, WEALTH_STATS, caliberNumeral, lifestyleBenefits } from "../rules/wealth.js";
import { SETTINGS, getSetting } from "../settings.js";
import { featRefusal } from "../rules/agent.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { RailSheetMixin, actorSheetActions, enrichNotes, healthFormData, interestsFormData, languagesContext, typedDeltaFormData, typedHurt } from "./actor-sheets.js";
import { typedHealthConditions } from "../actions/damage.js";
import { agentTools, bindConditionSearch, combatActions, readyControl, statusContext, weaponRow } from "./combat-context.js";
import { armorInfo, carryControl, categoryLabel, isWearable, kitSummary, pickSourceOptions, speedLabel } from "./gear-labels.js";
import { gearPicksContext } from "./gear-picks-context.js";
import { VEHICLE_RECORD_HEADS } from "./gear-columns.js";
import { dossierLists } from "./dossier-context.js";
import { attributeTiesOn, describeGrant, describeRule, originChosenLabel } from "./grant-labels.js";
import { membershipContext, organizationFormData } from "./membership-context.js";
import { EditModeMixin } from "./edit-mode.js";
import { KeepTypingMixin } from "../apps/keep-typing.js";
import { keepDetailsOpen } from "./file-parts.js";
import { qualityTags } from "./quality-tags.js";
import { dialogClasses, spycraftDialog } from "../dialogs.js";
import { featEntry } from "../data-models/agent.js";
import { featsInForce } from "../actions/lent-feats.js";
import { suggestCommonItems } from "../apps/common-item-suggestions.js";

/**
 * The button that buys a pick with Reputation or Net Worth (p223), whichever the agent has.
 * @param {object} system
 * @returns {string}
 */
const standingPickLabel = (system) => t(`spycraft.standingPick.button.${standingKey(system.allegiance)}`);

/**
 * Where a class ability's rules are on the agent: under its own key, and the Cross-Class Ability's also under each
 * ability it may pick, which is a rule source of its own (module/rules/feat-rules.js heldAbilities; p42, p81; F-277).
 * @param {string} classId
 * @param {string} key The ability's abilityKey.
 * @param {{crossClass?: {key: string}[]}|undefined} definition The ability as the class item holds it.
 * @returns {string[]} Ref prefixes.
 */
const ownRefs = (classId, key, definition) => [key, ...(definition?.crossClass ?? []).map((entry) => entry.key)].map((each) => `ability:${classId}:${each}/`);

/**
 * The homes a Lifestyle 5 or 10 agent keeps from lower Lifestyles in place of its own (Table 4.1 *, p218; M120): what's
 * taken, in words, and a select for each of the "any two" or "any three".
 * @param {object} wealth The agent's derived Wealth.
 * @returns {{summary: string, selects: object[]}|null} Null for a Lifestyle with no such choice.
 */
function homesContext(wealth) {
	if (!wealth.alternatives) return null;
	const option = (level) => t("spycraft.agent.homeOption", { lifestyle: level, count: lifestyleBenefits(level).housing });
	const taken = wealth.homesTaken ?? [];
	const offered = wealth.homeOptions ?? [];
	return {
		summary: taken.length ? taken.map((home) => option(home.lifestyle)).join("; ") : t("spycraft.agent.homesOwn"),
		selects: HOME_SLOTS.slice(0, wealth.alternatives).map((slot, index) => {
			const value = wealth.homes?.[slot] ?? 0;
			return {
				name: `system.wealth.homes.${slot}`,
				label: t("spycraft.agent.homeChoice", { number: index + 1 }),
				value,
				// A home chosen at a higher Lifestyle is no longer on offer: it stays listed, so the select shows what the
				// warning is about and it can be changed.
				options: [{ value: 0, label: t("spycraft.agent.homeNone") },
					...[...offered, ...(value && !offered.includes(value) ? [value] : [])].map((level) => ({ value: level, label: option(level) }))]
			};
		})
	};
}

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
 * A feat's, Talent's or Specialty's own words from the GC's import of the book, laid out as a class ability's are
 * (abilityLayout): its opening flavor apart, then its paragraphs. Null until the book is imported, or when the import
 * didn't find the entry. The system has no text of its own to stand in, so the agent file's Actions open on nothing.
 * @param {Item|undefined} item The owned item itself, not the context's copy of it: the text is found by the entry it
 *   came from (bookKey), which the copy leaves out.
 * @returns {Promise<{flavor: string, paragraphs: {label: string, text: string}[]}|null>}
 */
async function bookLayout(item) {
	const text = item && (await bookTextFor(item))?.text;
	return text ? abilityLayout([{ name: "", text }]) : null;
}

/**
 * A weight in pounds for a table cell, or a dash for none.
 * @param {number} weight
 * @returns {string}
 */
const pounds = (weight) => (weight ? t("spycraft.agent.pounds", { weight }) : "—");

/**
 * A weapon's Size/Hands cell, with its code spelled out as the tooltip: "S/2h" is "Small, 2-handed" (p227).
 * A dash on either side has nothing to spell out.
 * @param {object} weapon A weapon's system data, its code parsed (module/data-models/gear.js).
 * @returns {{value: string, hint: string}}
 */
function sizeHandsCell({ sizeHands, sizeCategory, hands }) {
	const parts = [sizeCategory ? t(`spycraft.sizes.${sizeCategory}`) : "", hands ? t("spycraft.agent.record.handed", { hands }) : ""];
	return { value: sizeHands, hint: parts.filter(Boolean).join(", ") };
}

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
const part = (label, value, op) => ({ label: t(label), value: plain(value), op });

/**
 * A "total = parts" row written out on one line, for the Modern sheet's tooltips: "Base save 2 + Con mod 1 + Misc mod 0".
 * @param {{label: string, value: string, op?: string}[]} parts
 * @param {number} [base] What the parts are added to, such as Defense's 10.
 * @returns {string}
 */
function sumLine(parts, base) {
	const terms = parts.map(({ label, value, op }) => ({ text: `${label} ${value}`, op: op ?? "+" }));
	const first = base === undefined ? (terms.shift()?.text ?? "") : String(base);
	return terms.reduce((line, { text, op }) => `${line} ${op} ${text}`, first);
}

/**
 * A row's Misc part, with what of it conditions make (M155): the Classic box's tooltip says so, and the Modern
 * sheet's line shows conditions as a part of their own.
 * @param {string} label
 * @param {number} value The whole Misc.
 * @param {number} conditions What conditions make of it.
 * @returns {{label: string, value: string, misc: number, conditions: number, tip?: string}}
 */
function miscPart(label, value, conditions) {
	const own = part(label, value);
	if (!conditions) return { ...own, misc: value, conditions: 0 };
	return { ...own, misc: value, conditions, tip: t("spycraft.conditionTips.miscTip", { misc: plain(value), conditions: signed(conditions), other: signed(value - conditions) }) };
}

/**
 * A row's parts for its one-line breakdown: a Misc part that conditions make some of is split in two (M155).
 * @param {object[]} parts
 * @returns {object[]}
 */
const splitConditions = (parts) => parts.flatMap((entry) => (entry.conditions
	? [{ ...entry, value: plain(entry.misc - entry.conditions) }, part("spycraft.conditionTips.numbers.conditions", entry.conditions)]
	: [entry]));

/**
 * The caption for naming a focus the book doesn't list: "Add a profession" under Profession (p99).
 * @param {string} skill
 * @returns {string}
 */
const addFocusLabel = (skill) => t(skill === "profession" ? "spycraft.agent.addProfession" : "spycraft.agent.addFocus");

/**
 * What every agent sheet shares (milestone M1): the context its templates
 * draw from, its actions, the edit switch and the form handling, the size and
 * the `spycraft-agent` class that what they share is styled under. It isn't
 * registered itself; each layout is a subclass that sets its own PARTS and
 * TABS and a class of its own, such as ModernAgentSheet. Every number a sheet
 * shows but doesn't let the player type comes from `deriveAgent` via the
 * AgentModel.
 */
export class AgentSheet extends LimitedViewMixin(RailSheetMixin(EditModeMixin(KeepTypingMixin(HandlebarsApplicationMixin(ActorSheetV2))))) {
	/** The edit switch shows the point buy and the skill-point spending, by CSS (`.spycraft-edit-only`). */
	static EDIT_MODE_HINT = "spycraft.sheet.editMode";
	static EDIT_MODE_REDRAWS = false;

	static DEFAULT_OPTIONS = {
		classes: [SYSTEM_ID, "spycraft", "spycraft-actor-window", "spycraft-agent"],
		// Wide enough for the Classic sheet's Front: its three columns and two columns of skills, each of the record sheet's eleven (p501).
		position: { width: 1240, height: 880 },
		window: { resizable: true },
		form: { submitOnChange: true },
		actions: {
			gainLevel: AgentSheet.#onGainLevel,
			strategies: AgentSheet.#onStrategies,
			dropBonusDie: AgentSheet.#onDropBonusDie,
			buyFeat: AgentSheet.#onBuyFeat,
			loseLevel: AgentSheet.#onLoseLevel,
			rollVitality: AgentSheet.#onRollVitality,
			createItem: AgentSheet.#onCreateItem,
			openFeatTree: AgentSheet.#onOpenFeatTree,
			browseGear: AgentSheet.#onBrowseGear,
			requestCheck: AgentSheet.#onRequestCheck,
			gearCheck: AgentSheet.#onGearCheck,
			callContact: AgentSheet.#onCallContact,
			directContact: AgentSheet.#onDirectContact,
			toggleSubplot: AgentSheet.#onToggleSubplot,
			revealSubplot: AgentSheet.#onRevealSubplot,
			giveUpInterest: AgentSheet.#onGiveUpInterest,
			toggleClassAbilities: AgentSheet.#onToggleClassAbilities,
			raiseSubplot: AgentSheet.#onRaiseSubplot,
			rollSubplot: AgentSheet.#onRollSubplot,
			reloadWeapon: AgentSheet.#onReloadWeapon,
			rollInitiative: AgentSheet.#onRollInitiative,
			addForte: AgentSheet.#onAddForte,
			deleteForte: AgentSheet.#onDeleteForte,
			addFocus: AgentSheet.#onAddFocus,
			deleteFocus: AgentSheet.#onDeleteFocus,
			respreadRanks: AgentSheet.#onRespreadRanks,
			openBuilder: AgentSheet.#onOpenBuilder,
			fillByHand: AgentSheet.#onFillByHand,
			resetAgent: AgentSheet.#onResetAgent,
			levelUp: AgentSheet.#onLevelUp,
			liquidateWealth: AgentSheet.#onLiquidateWealth,
			moveWealth: AgentSheet.#onMoveWealth,
			sellAsset: AgentSheet.#onSellAsset,
			standingPick: AgentSheet.#onStandingPick,
			openCashLedger: AgentSheet.#onOpenCashLedger,
			respecRanks: AgentSheet.#onRespecRanks,
			openGearPicks: AgentSheet.#onOpenGearPicks,
			missionKit: missionKitAction,
			...actorSheetActions,
			...combatActions
		}
	};

	/** The Career Level the skills spend points from, by index, and the levels there were when it was chosen; null for the latest. */
	#skillLevel = null;

	/** Whether each `<details data-keep-open>` was left open, by its key, so a redraw keeps it that way. */
	#openDetails = new Map();

	/** Enriched descriptions by key, with the text and secrets they came from, so a redraw enriches only what changed. */
	#enriched = new Map();

	/** Whether the last drawing was a new agent's first page (#startContext). */
	#onStartPage = false;

	/** @returns {boolean} Whether a new agent's first page stands in for the sheet. */
	get #offersStart() {
		return this.isEditable && AgentBuilder.offersStart(this.actor);
	}

	/**
	 * Put the reset button in the title bar, before core's menu: a `.spycraft-edit-only`, so it shows only in edit
	 * mode, as the edit switch shows and hides the rest.
	 * @override
	 */
	async _renderFrame(options) {
		const frame = await super._renderFrame(options);
		if (!this.isEditable) return frame;
		const label = t("spycraft.agent.reset.button");
		const button = document.createElement("button");
		button.type = "button";
		button.className = "header-control icon fa-solid fa-rotate-left spycraft-edit-only spycraft-reset-agent";
		button.dataset.action = "resetAgent";
		button.dataset.tooltip = label;
		button.setAttribute("aria-label", label);
		(this.window.controls ?? this.window.close).before(button);
		return frame;
	}

	/**
	 * The layout's parts, or alone in their place a new agent's choice between
	 * the builder and the sheet (#startContext).
	 * @override
	 */
	_configureRenderParts(options) {
		// A player with Limited ownership sees the Limited view alone (LimitedViewMixin; F-023).
		const parts = super._configureRenderParts(options);
		this.#onStartPage = !this.limitedView && this.#offersStart;
		return this.#onStartPage ? { start: { template: templatePath("actor/agent/start.hbs") } } : parts;
	}

	/**
	 * Foundry only replaces the parts it draws, so whichever of the first page and the sheet went out of use is taken away.
	 * @override
	 */
	_replaceHTML(result, content, options) {
		super._replaceHTML(result, content, options);
		dropUnusedParts(content, "start", this.#onStartPage);
	}

	/**
	 * A feat may not be gained twice unless it repeats, nor more often than it may (p173; Q2, M147): such a drop is
	 * refused. One that only repeats another's option is kept and left idle until changed (repeatedFeats).
	 * @override
	 */
	async _onDropItem(event, item) {
		if (item?.type === "feat" && item.parent !== this.actor) {
			// A feat lent for a session or combat that's over is held no longer (module/rules/lent-feats.js).
			const reason = featRefusal(featsInForce(this.actor).map(featEntry), featEntry(item));
			if (reason) {
				warn(`spycraft.warnings.featRefused.${reason}`, { name: item.name });
				return null;
			}
		}
		return super._onDropItem(event, item);
	}

	/** The Strategies hand only shows, so anyone who sees the sheet keeps it (M190). */
	static LOOK_ONLY = [...super.LOOK_ONLY, "strategies"];

	/** The weapon and vehicle qualities' descriptions from the GC's import, read at each render; null without one. */
	#gearBook = null;

	/** Each weapon's attack as the sheet shows it (attackLabel), by id ("" unarmed), worked out once a render, and the
	 * actor's rules, read once for them all. */
	#attacks = { rules: null, byId: new Map() };

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const actor = this.actor;
		this.#gearBook = await bookTable("gearQualities");
		this.#attacks = { rules: null, byId: new Map() };
		// The first page reads only the agent's name and picture, and so does a Limited view.
		if (context.limited) return context;
		if (this.#onStartPage) return Object.assign(context, { actor, start: this.#startContext() });
		const system = actor.system;
		const itemsOf = (type) => this.#itemsOf(type).map((item) => ({ id: item.id, name: item.name, img: item.img, type: item.type, system: item.system }));
		const [talent] = itemsOf("talent");
		const [specialty] = itemsOf("specialty");
		const originOf = (item) => {
			if (!item) return item;
			// A "lowest" or "highest" names the attribute it lands on, not a stored pick outside the tie (p19).
			const ties = attributeTiesOn(actor, item.type, item.system.grants);
			return {
				...item,
				grants: item.system.grants.map((grant, index) => describeGrant(grant, system.careerLevel, { ties: ties.get(index) })),
				// Its options picked, named on its row (Test Subject's NPC qualities, p27; F-155).
				chosen: originChosenLabel(item.system)
			};
		};
		const classes = await this.#classesContext();
		const levels = this.#levelsContext();
		const levelUp = this.#levelUpContext();

		return Object.assign(context, {
			actor,
			system,
			header: this.#headerContext(),
			// Once the header menu's entries (M190): all of them under the Classic record's Action Dice, and all but the
			// dice spends (in the rail's tray) atop the agent file's Field tab.
			tools: { record: agentTools(actor), field: agentTools(actor, { dice: false }) },
			vehicleHeads: VEHICLE_RECORD_HEADS,
			attributes: ATTRIBUTES.map((key) => ({
				key,
				label: t(`spycraft.attributes.${key}`),
				abbr: t(`spycraft.attributesAbbr.${key}`),
				...system.attributes[key],
				permanentModLabel: signed(system.attributes[key].permanentMod),
				// The record sheet's Temp Score and Temp Mod, while a condition or injury changes the score (p501).
				tempValue: system.attributes[key].conditions ? system.attributes[key].value : "",
				tempModLabel: system.attributes[key].conditions ? signed(system.attributes[key].mod) : "",
				talentLabel: system.attributes[key].talent ? signed(system.attributes[key].talent) : "",
				agingLabel: system.attributes[key].aging ? signed(system.attributes[key].aging) : "",
				cost: pointBuyCost(system.attributes[key].base) ?? "—"
			})),
			// Open until the point buy is spent, then as the user left it.
			pointBuyOpen: this.#openDetails.get("pointBuy") ?? !system.pointBuy.valid,
			...this.#mainContext(),
			skillColumns: this.#skillColumns(),
			skillPointsHint: this.#skillPointsHint(),
			skillSpending: this.#skillSpendingContext(),
			focusColumns: this.#focusContext(),
			classes,
			hasAbilities: classes.some((cls) => cls.abilities.length),
			levels,
			levelUp,
			// One way to gain a level: the builder's Level up, Level 0's first Career Level included (F-011), or,
			// when the builder can't offer one, each class's own Gain a level.
			gainLevel: !levelUp,
			talent,
			specialty,
			origins: [
				{ item: originOf(talent), dropHint: "spycraft.agent.dropTalent" },
				{ item: originOf(specialty), dropHint: "spycraft.agent.dropSpecialty" }
			],
			originFeats: system.origin.feats.join("; "),
			originRows: await this.#originRows([talent, specialty]),
			feats: await Promise.all(itemsOf("feat").map((feat) => this.#featContext(feat))),
			...this.#proficiencyContext(),
			interests: [...system.interests].join(", "),
			// Interests given up in play, each slot lost for good (p55; M139).
			interestGiveUp: system.interests.size || system.interestsGivenUp
				? { count: system.interestsGivenUp, can: system.interests.size > 0 && this.isEditable } : null,
			languages: languagesContext(this.actor),
			gear: this.#gearContext(),
			wealthStats: WEALTH_STATS.map((key) => {
				// What origin and feat bonuses add to the rank bought, which is what the row buys (p20–28, p199).
				const total = system.wealth.statTotals?.[key] ?? system.wealth[key];
				const bonus = total - system.wealth[key];
				return {
					key,
					label: t(`spycraft.wealth.${key}`),
					value: system.wealth[key],
					bonusLabel: bonus ? signed(bonus) : "",
					bonusHint: bonus ? t("spycraft.agent.wealthBonusHint", { total }) : ""
				};
			}),
			appearanceLabel: signed(system.wealth.appearance),
			// Whether the agent's rules ask how they're dressed (Bloodstain Resistant, p203; F-091): the tick shows only then.
			readsDressed: (system.rules ?? []).some((rule) => rule.when?.dressed !== undefined),
			vehicleLabel: caliberNumeral(system.wealth.vehicle),
			// At Lifestyle 5 or 10: the vehicles taken in place of its own, each a Caliber of its own, and the homes kept
			// from lower Lifestyles (Table 4.1 *, p218; M120).
			vehicleOptionsLabel: (system.wealth.vehicleCalibers?.length ?? 0) > 1 ? system.wealth.vehicleCalibers.map((caliber) => caliberNumeral(caliber)).join(", ") : "",
			homes: homesContext(system.wealth),
			cashLabel: system.wealth.cash.toLocaleString(game.i18n.lang),
			// A pick bought with Reputation or Net Worth (p223), whichever the agent has.
			standingPickLabel: standingPickLabel(system),
			// Cash on hand this mission, after the ledger's entries (p219–222), as the agent worked it out.
			onHandLabel: money(system.cashOnHand ?? 0),
			possessionItems: actor.items.filter((item) => WEALTH_SOURCES.includes(item.system.pick?.source))
				.sort((a, b) => a.sort - b.sort)
				.map((item) => ({
					id: item.id, name: item.name, img: item.img, caliber: item.system.caliber ? caliberNumeral(item.system.caliber) : "—",
					// A weapon held in the hands is drawn and holstered here, as Mission Gear's are (p358).
					ready: readyControl(actor, item)
				})),
			isFaction: system.allegiance === "faction",
			allegianceOptions: { faction: "spycraft.allegiance.faction", freelance: "spycraft.allegiance.freelance" },
			// The homeland, Table 2.27's listener region (p100, p125; M126).
			regionOptions: regionOptions(),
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
	 * @returns {string} The rail's DR, melee/ranged, or a dash with no armor worn and no DR from feats or abilities.
	 */
	#drReadout() {
		const { melee = 0, ranged = 0 } = this.actor.system.combat?.dr ?? {};
		const worn = this.actor.items.some((item) => item.type === "armor" && item.system.worn);
		return (worn || melee || ranged) ? `${melee}/${ranged}` : "—";
	}

	/**
	 * Each class with its abilities so far, listed once each in the order
	 * gained: the latest stage's name, the levels it came at, a legacy stage
	 * where two classes share it (p31), and its description from the class.
	 * Where the book's text has been imported, the ability's own words are
	 * shown instead, its opening flavor apart (abilityLayout).
	 */
	async #classesContext() {
		const actor = this.actor;
		const system = actor.system;
		const shared = Object.fromEntries(Object.entries(system.legacy).filter(([, entry]) => entry.classes.length > 1));
		return Promise.all(system.classes.map(async (cls) => {
			const item = actor.items.get(cls.id);
			const book = item ? await bookTextFor(item) : null;
			// What's chosen for each ability, named on its row as a feat's option is (F-155, F-277).
			const parts = item ? new Map(abilityPickParts(classPickInput(item.system, cls.level, system.proficiencies)).map((part) => [part.key, part])) : new Map();
			const abilities = await Promise.all(cls.abilities.map(async (ability) => {
				const own = item?.system.ability(ability.text);
				const description = own?.description ?? "";
				const stages = own ? book?.abilities?.[own.name] : null;
				const layout = stages?.length ? abilityLayout(stages) : null;
				return {
					...ability,
					text: abilityTitle(ability.text),
					hasText: Boolean(layout || description),
					book: layout && {
						flavor: layout.flavor,
						paragraphs: layout.paragraphs.map((paragraph) => ({ ...paragraph, label: abilityTitle(paragraph.label) }))
					},
					levels: ability.levels.join(", "),
					chosen: chosenLabel(parts.get(ability.key)),
					legacy: shared[ability.key] ? t("spycraft.agent.legacyStage", { stage: shared[ability.key].stage }) : "",
					// Its stances and actions, as a feat's (Battle Cry, p37), and the Cross-Class Ability's those of the
					// abilities picked with it, whose rules are each under its own key (p42, p81; F-277).
					buttons: ruleButtons(actor, (system.rules ?? []).filter((rule) => ownRefs(cls.id, ability.key, own).some((prefix) => rule.ref.startsWith(prefix)))),
					// The book's text shows in place of a description, so only enrich one that shows.
					description: !layout && description && await this.#enrich(item, description, `${cls.id}.${ability.key}`)
				};
			}));
			return {
				...cls,
				img: item?.img,
				tierLabel: t(`spycraft.tiers.${cls.tier}`),
				coreAbility: item?.system.coreAbility,
				full: !canGainLevel(system.advancement, cls.id, cls.tier).allowed,
				// Before the class is entered, what's missing; once in it, that its abilities have lapsed (p67).
				requirementsUnmet: cls.requirements && !cls.requirements.met
					? t(cls.lapsed ? "spycraft.agent.classLapsed" : "spycraft.agent.requirementsUnmet", { list: cls.requirements.unmet.join(", ") })
					: "",
				abilities
			};
		}));
	}

	/**
	 * The Agent tab: the record sheet's statistics block (p501). Each derived
	 * value is a "total = parts" row as p61–62 builds it, with whatever the
	 * book's columns don't name (origin, insight, conditions) under Misc; the
	 * Classic sheet draws the parts, the Modern sheet their `breakdown` line.
	 * Then the weapons, the armor worn, conditions and critical injuries.
	 */
	#mainContext() {
		const actor = this.actor;
		const system = actor.system;
		const combat = statusContext(actor);
		const careerLevel = system.careerLevel;
		const mod = (key) => system.attributes[key].mod;
		const abbr = (key) => `spycraft.attributesAbbr.${key}`;
		// The record sheet's captions: "Int mod" and the like (p501).
		const modPart = (key, value) => ({ label: t("spycraft.agent.record.attributeMod", { attribute: t(abbr(key)) }), value: plain(value) });
		// A Misc part that conditions make some of shows them as a part of their own in the breakdown (M155); an attack's
		// conditions come at the roll, so its line names them after the sum.
		const row = (label, total, parts, extra = {}) => {
			const line = sumLine(splitConditions(parts), extra.base);
			const breakdown = extra.atRoll ? `${line}. ${t("spycraft.conditionTips.atRoll", { value: signed(extra.atRoll) })}` : line;
			return { label: t(label), total, parts, breakdown, ...extra };
		};
		// A column of rows captioned once at the top: the total, the base, the attribute and misc (p501).
		const columns = (base) => [t("spycraft.agent.record.totalBonus"), t(base), t("spycraft.agent.record.attrMod"), t("spycraft.agent.record.miscMod")];
		const { defense, initiative } = system;
		/**
		 * A check bonus of Career Level + an attribute (p62), with a short label for the Modern sheet's tiles. Its parts'
		 * captions are a word each ("Level", "Int"), so one line clears the check row above at the type floor; the
		 * whole caption is their tooltip.
		 */
		const check = ({ area, label, short, attribute, total, action, tooltip, quick = false }) => row(label, signed(total), [
			{ ...part("spycraft.agent.careerLevel", careerLevel), caption: t("spycraft.agent.record.level") },
			{ ...modPart(attribute, mod(attribute)), caption: t(abbr(attribute)) },
			part("spycraft.agent.misc", total - careerLevel - mod(attribute))
		], { area, short: t(short), action, tooltip: quick ? `${t(tooltip)}. ${t("spycraft.check.shiftHint")}` : t(tooltip), long: true });
		// 10 + class + Dex + Size + misc − armor, as the record sheet sets it out (p501).
		const defenseRow = row("spycraft.agent.defense", defense.total, [
			part("spycraft.agent.class", defense.class),
			part(abbr("dex"), defense.mod),
			part("spycraft.agent.size", defense.size),
			miscPart("spycraft.agent.misc", defense.origin + defense.conditions, defense.conditions),
			part("spycraft.agent.armor", -defense.armor, "−")
		], { area: "defense", base: defense.base, tooltip: t("spycraft.agent.defenseHint", {
			class: defense.class, mod: defense.mod, size: signed(defense.size), origin: defense.origin, armor: signed(defense.armor)
		}) });
		// The roll's own bonus, so the feats' modifiers it adds show here too (Brawling Basics' +2, p187; F-162).
		const rolledInitiative = initiativeBonus(actor).total;
		const initiativeRow = row("spycraft.agent.initiative", signed(rolledInitiative), [
			part("spycraft.agent.class", initiative.base),
			part(abbr("dex"), initiative.mod),
			miscPart("spycraft.agent.misc", rolledInitiative - initiative.base - initiative.mod, initiative.conditions)
		], { area: "initiative", action: "rollInitiative", tooltip: t("spycraft.agent.rollInitiative") });
		const buildUp = (label, track, threshold) => ({
			label: t(label),
			totalLabel: t("spycraft.agent.threshold"),
			total: threshold,
			name: `system.${track}`,
			value: system[track],
			min: 0,
			tooltip: combat[track].label
		});
		const health = (track) => {
			// Blood of Heroes' temporary vitality shows on the Vitality chip while it lasts (p84; M94). The chip is one line
			// wide, so it says only "+4"; its tooltip says what the 4 is.
			const temp = track === "vitality" ? Math.max(0, system.vitality.temp ?? 0) : 0;
			return {
				label: temp ? `${t(`spycraft.agent.${track}`)} ${t("spycraft.agent.tempVitalityShort", { value: temp })}` : t(`spycraft.agent.${track}`),
				...(temp ? { tooltip: t("spycraft.agent.tempVitalityHint") } : {}),
				totalLabel: t("spycraft.agent.total"),
				total: system[track].max,
				name: `system.${track}.value`,
				value: system[track].value
			};
		};

		return {
			// Vitality over Wounds beside Subdual over Stress, captioned once over the top (p501).
			health: [
				[health("vitality"), buildUp("spycraft.agent.record.subdualDamage", "subdual", system.subdualThreshold)],
				[health("wounds"), buildUp("spycraft.agent.record.stressDamage", "stress", system.stressThreshold)]
			],
			defenses: [defenseRow, initiativeRow],
			// The Modern sheet draws Defense and Initiative on its rail (modern/rail.hbs).
			defense: defenseRow,
			initiative: initiativeRow,
			checks: [
				check({
					area: "knowledge", label: "spycraft.agent.record.knowledgeCheck", short: "spycraft.agent.knowledge", attribute: "int",
					// As the roll puts it together, the feats' modifiers that certainly apply with it (Photographic Memory, p202; F-193).
					total: knowledgeCheck(actor).assembled.bonus, action: "rollKnowledge", tooltip: "spycraft.check.rollKnowledge", quick: true
				}),
				check({
					area: "request", label: "spycraft.agent.record.requestCheck", short: "spycraft.agent.request", attribute: "cha",
					total: system.request, action: "requestCheck", tooltip: "spycraft.loadout.requestCheck"
				}),
				check({
					area: "gear", label: "spycraft.agent.record.gearCheck", short: "spycraft.agent.gearCheck", attribute: "wis",
					total: system.gearCheck, action: "gearCheck", tooltip: "spycraft.loadout.gearCheck"
				})
			],
			// Saves and attacks caption their columns once, over the top, as the record sheet does (p501).
			saves: { columns: columns("spycraft.agent.record.baseSave"), rows: Object.entries(SAVES).map(([key, attribute]) => {
				const save = system.saves[key];
				return row(`spycraft.saves.${key}`, signed(save.total), [
					part("spycraft.agent.record.baseSave", save.base),
					modPart(attribute, save.mod),
					miscPart("spycraft.agent.record.miscMod", save.total - save.base - save.mod, save.conditions ?? 0)
				], {
					action: "rollSave",
					data: { save: key },
					// Reflex carries the armor check penalty (p225).
					tooltip: [
						t("spycraft.save.roll"), save.armor ? t("spycraft.agent.reflexArmorHint", { acp: signed(save.armor) }) : "", t("spycraft.check.shiftHint")
					].filter(Boolean).join(". ")
				});
			}) },
			attacks: { columns: columns("spycraft.agent.bab"), rows: [["unarmed", "str"], ["melee", "str"], ["ranged", "dex"]].map(([key, attribute]) => row(
				`spycraft.agent.${key}`, signed(system.attack[key]), [
					part("spycraft.agent.bab", system.bab),
					modPart(attribute, mod(attribute)),
					part("spycraft.agent.record.miscMod", system.attack[key] - system.bab - mod(attribute))
				], {
					// Unarmed is the one attack with no weapon to pick; only the agent's owners make it.
					...key === "unarmed" && actor.isOwner ? { action: "rollAttack", tooltip: `${t("spycraft.attack.roll")}: ${this.#attackOf(null).label}` } : {},
					// What conditions add at the roll (M155; module/rules/combat.js attackConditionPenalty).
					atRoll: attackConditionPenalty(system.conditionEffects, { ranged: key === "ranged", attribute, kind: key === "ranged" ? "firearm" : key })
				}
			)) },
			actionDice: {
				// Past a d12, each starting die is 2 d6 (Fortune Favors the Bold, p191), as startSession fills the pool.
				start: system.actionDice.count * (system.actionDice.perGain || 1),
				die: `d${system.actionDice.die}`,
				insight: system.actionDice.insight ? signed(system.actionDice.insight) : "",
				// The Spent box's tooltip keeps the pool in sight; the Modern sheet's rail edits it.
				left: t("spycraft.agent.actionDiceLeft", { count: system.actionDice.value }),
				hint: [
					t("spycraft.agent.actionDiceHint", { start: system.actionDice.count * (system.actionDice.perGain || 1) }),
					system.actionDice.awarded ? t("spycraft.agent.actionDiceAwarded", { count: system.actionDice.awarded }) : "",
					// Dice that go at a fight's or a scene's end (M85).
					...(system.actionDice.fleeting ?? []).filter((entry) => entry.count > 0).map((entry) => t("spycraft.bonusDice.fleeting", {
						count: entry.count, lasts: t(`spycraft.bonusDice.lasts.${entry.lasts}`)
					}))
				].filter(Boolean).join(" "),
				// Dice held apart from the pool, each of its own size (M85).
				held: extraDice(actor).map((entry) => ({ id: entry.id, label: extraLabel(entry) }))
			},
			speed: t("spycraft.agent.feet", { value: system.speed }),
			surprise: system.surprise ? signed(system.surprise) : "",
			combat,
			...this.#weaponSlots(),
			armor: this.#itemsOf("armor").filter((item) => item.system.worn).map((item) => {
				const armor = item.system;
				// Special: the upgrades built into it (Table 4.14).
				const special = actor.items.filter((other) => other.type === "upgrade" && other.system.installedIn === item.id)
					.map((other) => other.name).join(", ");
				const facts = {
					dr: armor.damageReduction, resistances: armor.resistances, defense: armor.defensePenalty,
					acp: armor.armorCheckPenalty, speed: armor.speed, notice: armor.spotColumn
				};
				// The Classic sheet's columns, in the record sheet's order; the agent file names each fact.
				const columns = [facts.dr, facts.resistances, facts.defense, facts.acp, facts.speed, facts.notice, pounds(armor.weight), special];
				return { id: item.id, name: item.name, columns, facts, special };
			}),
			// The DR a hit meets: worn armor's and what feats and abilities add (system.combat, rules/agent.js). A dash with
			// no armor worn and no DR from anything else.
			dr: this.#drReadout(),
			...this.#vehiclesContext()
		};
	}

	/**
	 * The record sheet's Primary and Secondary Weapon boxes (p501): the weapons
	 * the agent chose for them, or else the first in sheet order. Any others
	 * stay off the Front until they're picked for a box. The Modern sheet lists
	 * them all, in sheet order, as `weapons`. Vehicle weapons go with their vehicle.
	 */
	#weaponSlots() {
		const { weapons, primary, secondary } = weaponSlots(this.actor);
		// The record sheet's weapon columns in its order (p501).
		const lines = new Map(weapons.map((item) => {
			const weapon = item.system;
			return [item, this.#weaponLine(item, [weapon.recoil, weapon.damage, this.#attackOf(item).errorThreat, weapon.range, sizeHandsCell(weapon), pounds(weapon.weight)])];
		}));
		const options = weapons.map((item) => ({ value: item.id, label: item.name }));
		const slot = (key, item) => ({
			key,
			label: `spycraft.agent.record.${key}Weapon`,
			field: `system.gear.${key}Weapon`,
			empty: key === "primary" ? "spycraft.agent.noWeapons" : "spycraft.agent.noSecondWeapon",
			weapon: item ? lines.get(item) : null,
			options,
			// A choice of weapon for the slot, for someone who can change it.
			choosable: weapons.length > 1 && this.isEditable
		});
		return {
			weaponSlots: [slot("primary", primary), slot("secondary", secondary)],
			weapons: [...lines.values()]
		};
	}

	/**
	 * A weapon's row and the ammunition line under it, which spans the name, the attack and the columns.
	 * The damage, error and threat and range are also given by name, for the Modern sheet's columns. The error and
	 * threat are as every attack with it starts (attackLabel, M209).
	 * @param {Item} item
	 * @param {Array<string|number|{value: string, hint: string}>} columns A cell with a hint has it as its tooltip.
	 */
	#weaponLine(item, columns) {
		const weapon = item.system;
		return {
			...weaponRow(this.actor, item, this.#attackOf(item)),
			columns: columns.map((column) => ((column !== null) && (typeof column === "object") ? column : { value: column })),
			qualities: qualityTags(item, this.#gearBook),
			span: columns.length + 2,
			ammo: this.#ammoContext(item),
			damage: weapon.damage,
			range: weapon.range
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
		// The record sheet's second ammo slot (p501) holds the spares: any special rounds among them by name.
		const included = this.actor.items.get(item.system.stockpileAmmo)?.name ?? "";
		const spares = new Set(sources.filter((entry) => entry.shots > 0).map((entry) => (entry.id ? entry.name : included)).filter(Boolean));
		return {
			code: state.code,
			special: loadedAmmoName(this.actor, item),
			loaded: state.loaded,
			capacity: state.capacity,
			// The shots field is as wide as the capacity after its slash, since it never holds more.
			digits: String(state.capacity).length,
			empty: state.loaded === 0,
			reloadsLabel: partials ? `${reloadsLabel} + ${t("spycraft.ammo.partUsed", { count: partials })}` : reloadsLabel,
			noReloads: sources.every((entry) => entry.shots === 0),
			spareSpecial: [...spares].join(", "),
			sourcesHint: sources.map(({ name, shots }) => t("spycraft.ammo.source", { name, shots })).join("; ")
		};
	}

	/**
	 * The record sheet's Vehicle and Vehicle Weapon boxes (p502): each vehicle
	 * the agent has, with the weapons installed in it, and any vehicle weapon
	 * not installed yet. A vehicle's row runs to its speed and the rest goes in
	 * the band under it, as a weapon's ammo slots do.
	 */
	#vehiclesContext() {
		const actor = this.actor;
		const vehicleWeapons = weaponsOf(actor).filter(isVehicleWeapon);
		const weaponContext = (item) => {
			const weapon = item.system;
			const blast = weapon.qualityList.find((quality) => quality.code === "BLS");
			return this.#weaponLine(item, [weapon.damage, this.#attackOf(item).errorThreat, weapon.range, sizeHandsCell(weapon), blast ?(blast.param || "✓") : "—"]);
		};
		const vehicles = this.#itemsOf("vehicle").map((item) => {
			const vehicle = item.system;
			return {
				id: item.id,
				name: item.name,
				// In the order of the heads the templates print over them. A tractor-trailer's are the rig's, with its sleeper
				// cab and trailers (Table 4.19, p240; M120).
				columns: VEHICLE_RECORD_HEADS.head.map(({ key }) => vehicle.equipped?.[key] ?? vehicle[key]),
				band: VEHICLE_RECORD_HEADS.band.map(({ key }) => vehicle.equipped?.[key] ?? vehicle[key]),
				qualities: qualityTags(item, this.#gearBook),
				weapons: vehicleWeapons.filter((weapon) => weapon.system.installedIn === item.id).map(weaponContext)
			};
		});
		const mounted = new Set(vehicles.map((vehicle) => vehicle.id));
		const uninstalled = vehicleWeapons.filter((weapon) => !mounted.has(weapon.system.installedIn)).map(weaponContext);
		// The Classic sheet's Back has one Vehicle Weapon box, so each weapon there names what it's mounted on.
		const notInstalled = t("spycraft.agent.notInstalled");
		const allWeapons = [
			...vehicles.flatMap((vehicle) => vehicle.weapons.map((weapon) => ({ ...weapon, mount: vehicles.length > 1 ? vehicle.name : "" }))),
			...uninstalled.map((weapon) => ({ ...weapon, mount: notInstalled }))
		];
		return { vehicles, vehicleWeapons: allWeapons, hasVehicles: vehicles.length > 0 || uninstalled.length > 0 };
	}

	/**
	 * The focus skills' focuses and fortes (p99–100), as the record sheet
	 * sets them out: Known and Forte boxes beside each focus the book lists,
	 * plus any others taken. Profession lists none, so its focuses are typed
	 * in. A forte is one part of a focus, such as one country, which is typed
	 * beside its box; a focus may have more than one. Fortes from before they
	 * belonged to a focus wait below for one to be chosen. Science sits
	 * under Profession, making three columns as on the record sheet (p501).
	 */
	#focusContext() {
		const skills = this.actor.system.skills;
		const groups = Object.fromEntries(Object.entries(FOCUS_OPTIONS).map(([key, options]) => {
			const skill = skills[key];
			const fortes = skill.fortes.map((forte, index) => ({ focus: forte.focus, detail: forte.detail, index }));
			const names = [...new Set([...options, ...skill.focuses])];
			return [key, {
				key,
				label: t(`spycraft.skills.${key}`),
				count: `${skill.focusesUsed}/${skill.focusesEarned}`,
				typed: options.length === 0,
				addLabel: addFocusLabel(key),
				// Drive's set out under Ground, Air and Water, each kind's rows indented under its caption (p126).
				rows: focusKindOrder(names, FOCUS_KINDS[key]).map(({ name, kind, first }) => {
					const own = fortes.filter((forte) => forte.focus === name);
					const note = FOCUS_NOTES[key]?.[name];
					return {
						name,
						kindLabel: first ? t(`spycraft.agent.focusKinds.${kind}`) : "",
						indented: Boolean(kind),
						label: note ? t("spycraft.agent.focusWithNote", { name, note: t(note) }) : name,
						known: skill.focuses.has(name),
						forte: own.length > 0,
						fortes: own
					};
				}),
				loose: fortes.filter((forte) => !names.includes(forte.focus)),
				focusChoices: [{ value: "", label: t("spycraft.agent.chooseFocus") }, ...[...skill.focuses].map((name) => ({ value: name, label: name }))],
				focuses: [...skill.focuses].join(",")
			}];
		}));
		return [["cultures"], ["drive"], ["profession", "science"]].map((keys) => keys.map((key) => groups[key]));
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
			forte: system.proficiencyFortes.has(key),
			// Held from the origin (p20; M112), so not the player's to untick.
			granted: system.proficiencyGrants?.held.includes(key) ?? false,
			forteGranted: system.proficiencyGrants?.fortes.includes(key) ?? false
		}));
		const half = Math.ceil(options.length / 2);
		return {
			// In the book's order; the Classic sheet lays them out in two columns, down the left first.
			proficiencies: options,
			proficiencyColumns: [0, 1],
			proficiencyRows: options.slice(0, half).map((left, index) => [left, options[half + index]].filter(Boolean))
		};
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
			// Gender, age, height, weight, eyes and hair; the code name is in the header and the campaign has a line of its own.
			looks: AGENT_LOOKS.map((key) => ({
				key,
				label: t(`spycraft.agent.details.${key}`),
				value: system.details[key]
			})),
			subplotLine: t("spycraft.agent.subplotsLine", { active, limit, completed: system.subplotsCompleted }),
			subplotsOver: active > limit,
			// Where Reputation or Net Worth leaves the agent (p442).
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
		const { carrying, protection } = loadout;
		const sourceOptions = pickSourceOptions();
		const tooHigh = new Set(loadout.tooHigh);
		const groups = GEAR_TYPES.map((type) => {
			const items = this.#itemsOf(type).map((item) => this.#inventoryRow(item, sourceOptions, tooHigh.has(item.id)));
			// An editable sheet shows every group, so each has its create button.
			return { type, label: t(`spycraft.loadout.groups.${type}`), items, shown: items.length > 0 || this.isEditable };
		});
		const { encumbrance } = carrying;
		const { allowed, taken } = loadout.commonItems;
		const missionGear = this.#missionGearRows(groups);
		return {
			...gearPicksContext(this.actor),
			missionGear,
			missionUnassigned: missionGear.some((row) => row.unassigned),
			// Utility Belt's Common Items held beyond the limit (p77).
			reserveLine: [
				t(loadout.reserve.extraItems ? "spycraft.loadout.reserveLimitExtra" : "spycraft.loadout.reserveLimit", loadout.reserve),
				// Procure's picks or Common Items held past the Wisdom modifier (p40; F-201).
				loadout.reserve.extraHeld ? t("spycraft.loadout.reserveHeldMore", loadout.reserve) : ""
			].filter(Boolean).join(" "),
			reserveOver: loadout.reserve.held > loadout.reserve.limit,
			reservePicks: Object.values(system.gear.reserve.picks).reduce((sum, count) => sum + count, 0),
			requestBonus: signed(system.request),
			gearCheckBonus: signed(system.gearCheck),
			// A pick bought with Reputation or Net Worth (p223), whichever the agent has.
			standingPickLabel: standingPickLabel(system),
			personalItems: [...system.gear.commonItems].join(","),
			missionItems: [...system.gear.missionItems].join(","),
			// The mission bundle's Common Items this agent carries for the team (p431), handed out by the GC (M127).
			bundleItems: [...system.gear.bundleItems].join(", "),
			personalLabel: t("spycraft.loadout.personalItems", { count: taken.creation, allowed: allowed.creation }),
			missionLabel: t("spycraft.loadout.missionItems", { count: taken.mission, allowed: allowed.mission }),
			// Ammunition bought with Common Items takes some of this mission's (p322).
			ammoItemsLine: loadout.commonItems.ammunition ? t("spycraft.loadout.ammoItems", { count: loadout.commonItems.ammunition }) : "",
			// Gadgets housed in Common Items, against Table 4.66 (p280).
			commonHousings: Object.entries(loadout.housings).filter(([, entry]) => entry.commonItem)
				.map(([name, entry]) => t("spycraft.loadout.commonHousing", { name, count: entry.count, max: entry.max ?? "?" })).join(" · "),
			personalOver: taken.creation > allowed.creation,
			missionOver: taken.mission > allowed.mission,
			// A feat Possession of one kind takes only that kind (Bug Basics, Poison Basics, Superior Documentation, p210–211).
			possessions: loadout.possessions.slots.map((slot) => t(slot.kind ? "spycraft.loadout.possessionKindSlot" : "spycraft.loadout.possessionSlot", {
				count: slot.count, caliber: caliberNumeral(slot.caliber), used: slot.used, kind: slot.kind ? t(`spycraft.loadout.possessionKinds.${slot.kind}`) : ""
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
			browseLabel: inIntelPhase() ? "spycraft.loadout.choose" : "spycraft.loadout.browse",
			groups
		};
	}

	/**
	 * The record sheet's Mission Gear lines (p502): the gear this mission gave the
	 * agent, which goes back at its end (p224), and any gear with no source yet,
	 * which counts against nothing until it's given one. A piece installed in
	 * another item is left to its host. A weapon held in the hands is drawn,
	 * holstered and picked up here (p358).
	 * @param {{items: object[]}[]} groups The inventory's groups, from #gearContext.
	 */
	#missionGearRows(groups) {
		return groups.flatMap((group) => group.items)
			.map((row) => ({ row, item: this.actor.items.get(row.id) }))
			.filter(({ row, item }) => MISSION_SOURCES.includes(row.source) || (!row.source && !item.system.installedIn))
			.map(({ row, item }) => ({
				...row,
				category: item.system.pickCategory ? categoryLabel(item.system.pickCategory) : "",
				unassigned: !row.source,
				// Its details left for later (p222): it's finalized from the Intel Phase window.
				delayed: Boolean(item.system.pick?.delayed),
				ready: readyControl(this.actor, item)
			}));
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
		const facts = this.#itemFacts(item);
		return {
			id: item.id,
			name: item.name,
			img: item.img,
			caliber: system.caliber ? caliberNumeral(system.caliber) : "—",
			quantity: system.quantity > 1 ? system.quantity : 0,
			info: facts.map((fact) => fact.value).join(" · "),
			facts,
			qualities: ["weapon", "vehicle"].includes(item.type) ? qualityTags(item, this.#gearBook) : [],
			overCaliber,
			sourceOptions,
			source: system.pick.source,
			carried: system.carried,
			wearable: isWearable(item),
			worn: system.worn,
			// A favored item set aside for the mission is neither carried nor worn, whatever its box says (p199; F-154).
			aside: Boolean(system.setAside),
			carry: system.setAside ? null : carryControl(item)
		};
	}

	/**
	 * An owned item's most used numbers, each a fact of its own. Those that say how this agent came by it (a pick's mode,
	 * its upgrades, a housing's room) are marked `extra`: the agent file's stat tables put them on the note line under
	 * the numbers. The Classic sheet's line is them all, joined.
	 * @param {Item} item
	 * @returns {{value: string, extra?: boolean}[]}
	 */
	#itemFacts(item) {
		const system = item.system;
		const { housings, itemUpgrades } = this.actor.system.loadout;
		const housing = housings[item.id];
		// Upgrades go only on the item they came with (p214); a split or traded-down pick says so (p214, p228).
		const upgrades = itemUpgrades?.[item.id];
		const mode = system.pick?.source === "mission" && system.pick.mode;
		const extras = [
			mode && t(`spycraft.pickModes.${mode}`),
			upgrades && t("spycraft.gear.upgradesSummary", upgrades),
			housing && t("spycraft.gear.housingSummary", { count: housing.count, max: housing.max ?? "?" })
		].filter(Boolean).map((value) => ({ value, extra: true }));
		const parts = (...values) => [...values.filter(Boolean).map((value) => ({ value })), ...extras];
		switch (item.type) {
			// Weapon and vehicle qualities follow as tags (#inventoryRow).
			case "weapon": {
				return parts(system.damageText ?? system.damage, this.#attackOf(item).errorThreat, this.#attackLine(item),
					shotsLabel(item) && t("spycraft.ammo.shotsLine", { shots: shotsLabel(item) }));
			}
			case "armor": return parts(...armorInfo(system));
			case "kit": return parts(kitSummary(system.grade));
			case "mechanism": return parts(system.powerRating && `PR ${heldPowerOf(item) ?? system.powerRating}`, this.#ownedName(system.housing));
			case "upgrade": return parts(`${t("spycraft.gearColumns.cost")} ${system.cost}`, ...(system.target === "armor" ? armorInfo(system) : []),
				this.#ownedName(system.installedIn));
			case "ammunition": return parts(system.damage, `${t("spycraft.gearColumns.stockpiles")} ${system.stockpiles}`,
				system.cost && t(`spycraft.gear.paidIn.${system.paidWith}`, { cost: system.cost }), this.#ownedName(system.weapon));
			// A tractor-trailer's are the rig's, with its sleeper cab and trailers (Table 4.19, p240; M120).
			case "vehicle": {
				const columns = system.equipped ?? system;
				return parts(columns.size, columns.mph && speedLabel(columns.mph), columns.defenseSave);
			}
			// The Power Rating as it counts now: a scene's Perfect Cover, a dossier's Permanent Record (F-231).
			default: return parts(categoryLabel(system.category), system.powerRating && `PR ${heldPowerOf(item) ?? system.powerRating}`, system.cap);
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
	 * A weapon's attack, as every attack with it starts (attackLabel, M209), worked out once a render.
	 * @param {Item|null} weapon Null unarmed.
	 * @returns {{label: string, allowed: boolean, trained: boolean, errorThreat: string}}
	 */
	#attackOf(weapon) {
		const attacks = this.#attacks;
		const key = weapon?.id ?? "";
		if (!attacks.byId.has(key)) {
			attacks.rules ??= actorRules(this.actor);
			attacks.byId.set(key, attackLabel(this.actor, weapon, attacks.rules));
		}
		return attacks.byId.get(key);
	}

	/**
	 * A weapon's attack bonus as a line of its gear row (Table 4.77, p301).
	 * @param {Item} weapon
	 * @returns {string}
	 */
	#attackLine(weapon) {
		const attack = this.#attackOf(weapon);
		if (!attack.allowed) return t("spycraft.loadout.cannotAttack");
		return attack.trained ? `${t("spycraft.loadout.attack")} ${attack.label}` : t("spycraft.loadout.attackUntrained", { bonus: attack.label });
	}

	/**
	 * The Talent and Specialty as rows above the feats, for what they do in play (p19–28): their actions as buttons
	 * (a disposition shift, a free hint) and their reminders, from their note rules and notes, and the book's text
	 * (bookLayout) for the agent file's Actions to open under an action it gives. One with neither buttons nor reminders
	 * isn't listed.
	 * @param {(object|undefined)[]} origins The Talent and Specialty, as itemsOf gives them.
	 * @returns {Promise<object[]>}
	 */
	async #originRows(origins) {
		const rules = this.actor.system.rules ?? [];
		const rows = await Promise.all(origins.filter(Boolean).map(async (origin) => {
			// A picked option's rules are a source of their own (Test Subject's NPC qualities, p27; F-327).
			const own = rules.filter((rule) => rule.ref.startsWith(`origin:${origin.id}/`) || rule.ref.startsWith(`origin:${origin.id}:`));
			const reminders = [
				...own.filter((rule) => rule.kind === "note").map((rule) => rule.text),
				// A note asking for an answer is the grant's row, with the answer (Clergyman's religion; F-333).
				...origin.system.grants.filter((grant) => grant.type === "note" && grant.text && !grant.asks).map((grant) => grant.text)
			];
			const buttons = ruleButtons(this.actor, own);
			// What it gives without a button, which the rolls and loadout count where they apply, with any uses left: Caustic's
			// free Cheap Shot, Persistent's retries, Veteran's free Request, the Specialties' bonuses (F-307).
			const pressed = new Set(buttons.map((button) => button.ref));
			const left = usesLeftFor(this.actor);
			const gives = own.filter((rule) => !["note", "action", "stance"].includes(rule.kind) && !pressed.has(rule.ref)).map((rule) => [
				describeRule({ ...rule, uses: null }),
				rule.uses ? t("spycraft.featRules.usesLeft", { left: left(rule), max: rule.uses.max, per: t(`spycraft.featRules.per.${rule.uses.per}`) }) : ""
			].filter(Boolean).join(" · ")).filter(Boolean);
			const description = buttons.length && origin.system.description;
			return {
				id: origin.id, name: origin.name, img: origin.img, label: t(`TYPES.Item.${origin.type}`),
				// Its options picked, which the Field tab names its actions' group by (F-155).
				chosen: originChosenLabel(origin.system),
				buttons, reminders, gives,
				description: description ? await this.#enrich(origin, description) : "",
				book: buttons.length ? await bookLayout(this.actor.items.get(origin.id)) : null
			};
		}));
		return rows.filter((row) => row.buttons.length || row.reminders.length || row.gives.length);
	}

	/**
	 * A feat row: its tree, whether its prerequisites are met (p173), its description shown beneath it, and, for one
	 * that gives an action, the book's text (bookLayout) for the agent file's Actions.
	 */
	async #featContext(feat) {
		const description = feat.system.description;
		// What the feat leaves to the player and GC: its notes (module/rules/feat-rules.js).
		const own = (this.actor.system.rules ?? []).filter((rule) => rule.ref.startsWith(`feat:${feat.id}/`));
		const reminders = own.filter((rule) => rule.kind === "note").map((rule) => rule.text);
		// Its stances and actions, as buttons (module/actions/feat-rules.js).
		const buttons = ruleButtons(this.actor, own);
		return {
			...feat,
			// Its option and pick, so two copies read apart (F-155).
			chosen: featChosenLabel(this.actor.items.get(feat.id) ?? feat),
			reminders,
			buttons,
			unchosen: feat.system.unchosen,
			treeLabel: featTreeLabel(feat.system.tree),
			holdLabel: featHoldLabel(feat.system.held),
			...featStatus(this.actor.system.featChecks[feat.id]),
			description: description && await this.#enrich(feat, description),
			book: buttons.length ? await bookLayout(this.actor.items.get(feat.id)) : null
		};
	}

	/**
	 * An item's description enriched, from the last redraw if its text hasn't changed since.
	 * @param {Item} item
	 * @param {string} text
	 * @param {string} [key=item.id]
	 * @returns {Promise<string>}
	 */
	async #enrich(item, text, key = item.id) {
		const secrets = this.actor.isOwner;
		const kept = this.#enriched.get(key);
		if (kept?.text === text && kept.secrets === secrets) return kept.html;
		const html = await foundry.applications.ux.TextEditor.implementation.enrichHTML(text, { secrets, relativeTo: item });
		this.#enriched.set(key, { text, secrets, html });
		return html;
	}

	/** The header: classes, Career Level, XP, Speed, and anything the rules want looked at. The Classic sheet draws them as the record sheet's top lines. */
	#headerContext() {
		const system = this.actor.system;
		const classes = system.classes.filter((cls) => cls.level > 0).map((cls) => `${cls.name} ${cls.level}`);
		// A new agent, or one part-built, is offered the builder (module/apps/AgentBuilder.js).
		const drafted = AgentBuilder.hasDraft(this.actor);
		return {
			// The record sheet's First, Second and Third Class/Level; any more share the third line.
			classLines: [classes[0], classes[1], classes.slice(2).join(" / ")],
			// The Modern sheet's one line of them.
			classLine: classes.join(" / "),
			build: this.isEditable && (drafted || AgentBuilder.isBlank(this.actor)) ? this.#buildLabel(drafted) : "",
			// The record sheet's Player Name: whoever owns the agent, the GM aside.
			players: game.users.filter((user) => !user.isGM && this.actor.testUserPermission(user, "OWNER")).map((user) => user.name).join(", "),
			speed: t("spycraft.agent.feet", { value: system.speed }),
			// The record sheet's logo, where the importer drew it from the GC's own book (module/importer/).
			logo: getSetting(SETTINGS.recordLogo),
			nextXp: system.nextLevel.xp?.toLocaleString(game.i18n.lang) ?? "—",
			levelEarned: system.nextLevel.earned,
			warnings: system.warnings.map(({ key, data }) => t(key, data))
		};
	}

	/**
	 * A new agent's first page, as Stonetop's sheet greets a new character:
	 * make the agent in the builder's Create an Agent steps (p13–63), or go
	 * straight to the sheet and fill it in by hand. Choosing the sheet is kept
	 * on the agent (BY_HAND_FLAG), and the header's Build button stays for later.
	 * @returns {{build: string}}
	 */
	#startContext() {
		const drafted = AgentBuilder.hasDraft(this.actor);
		return { build: drafted ? this.#buildLabel(drafted) : t("spycraft.agent.start.build") };
	}

	/**
	 * The Build button's label: to start, or to carry on.
	 * @param {boolean} drafted Whether a draft is kept on the agent.
	 * @returns {string}
	 */
	#buildLabel(drafted) {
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
	 * The Career Level the skills buy ranks at: the one chosen, or the latest.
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
	 * The skills' spending line (p66): the Career Level whose points are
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

	/**
	 * What the skill points line's tooltip adds: points for one skill each (Field of Expertise, Plausible Deniability,
	 * p76, p86), and I Can Swim's banked points (p202). Empty when there's neither.
	 * @returns {string}
	 */
	#skillPointsHint() {
		const points = this.actor.system.skillPoints ?? {};
		const lines = (points.earmarked ?? []).map(({ skill, total, used }) => t("spycraft.agent.skillPointsFor", { skill: t(`spycraft.skills.${skill}`), used, total }));
		if (points.banked != null) lines.push(t("spycraft.agent.skillPointsBanked", { count: points.banked }));
		return lines.join(" ");
	}

	/** The skill rows split into two equal columns, down then across, as the record sheet lays them out (p501). */
	#skillColumns() {
		const rows = this.#skillsContext();
		const half = Math.ceil(rows.length / 2);
		return [rows.slice(0, half), rows.slice(half)];
	}

	/** One row per skill, with its bonus per key attribute written the book's way, e.g. "+4/+3" (p89). */
	#skillsContext() {
		const system = this.actor.system;
		const index = this.#spendingIndex();
		// Class skills, and so prices, are those of the level being spent (p66).
		const level = system.levels[index];
		const classSkills = new Set(level?.classSkills ?? []);
		// Each skill's bonus and cap as the roll dialog first reads them, the rules that certainly apply among them (F-206).
		const totals = sheetSkillTotals(this.actor);
		return Object.entries(SKILLS).map(([key, config]) => {
			const skill = { ...system.skills[key], ...(totals[key] ?? {}) };
			// What the row's Ranks, Attribute mod and Misc don't add up to, one per key attribute.
			const other = skill.bonuses.map(({ attribute, total }) => total - skill.ranks - system.attributes[attribute].mod - skill.misc);
			return {
				key,
				label: t(`spycraft.skills.${key}`),
				hint: t(`spycraft.skillHints.${key}`),
				attributes: config.attributes.map((attribute) => t(`spycraft.attributesAbbr.${attribute}`)).join("/"),
				focus: config.focus,
				ranks: skill.ranks,
				misc: skill.misc,
				classSkill: level ? classSkills.has(key) : skill.classSkill,
				bonus: skill.bonuses.map(({ total }) => signed(total)).join("/"),
				// For the Modern sheet's roll pills (file-parts.js skillPills).
				bonuses: skill.bonuses,
				bonusHint: other.some(Boolean) ? t("spycraft.agent.bonusOtherHint", { other: other.map((value) => signed(value)).join("/") }) : "",
				// The record sheet's Attribute Mod column, one per key attribute like the bonus (p501).
				attributeMods: config.attributes.map((attribute) => signed(system.attributes[attribute].mod)).join("/"),
				resultCap: skill.resultCap,
				// The ranges as the roll reads them, a rule's among them (Field of Expertise's threat range, p86; F-244).
				threatRange: totals[key] ? formatRanges(totals[key]).threat : skill.threatRange,
				errorRange: totals[key] ? formatRanges(totals[key]).error : skill.errorRange,
				untrained: skill.untrained,
				overMax: skill.overMax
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
			// Each level's vitality is rolled once, as it's gained (p61): a player rolls a level not rolled yet, and only
			// the GC rolls again or types a number (F-019).
			canRoll: !row.first && !row.missing && (game.user.isGM || !row.roll),
			canType: game.user.isGM
		}));
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		// The book's sample Common Items, as suggestions where they're typed (p215).
		suggestCommonItems(this.element);
		// One the user opened or closed stays that way (module/sheets/file-parts.js).
		keepDetailsOpen(this.element, this.#openDetails);
		// A class's arrow follows its abilities as they're opened and closed one by one.
		for (const toggle of this.element.querySelectorAll(".spycraft-abilities-toggle")) {
			const list = toggle.closest("h3")?.nextElementSibling;
			list?.addEventListener("toggle", () => AgentSheet.#syncAbilitiesToggle(toggle), true);
		}
		// A control in a <summary> does its own thing without also opening or closing the <details>.
		for (const action of this.element.querySelectorAll("summary [data-action]")) {
			action.addEventListener("click", (event) => event.preventDefault());
		}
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
		bindConditionSearch(this);
		this.element.querySelector("[data-skill-level]")?.addEventListener("change", (event) => {
			event.stopPropagation();
			this.#skillLevel = { index: Number(event.currentTarget.value), count: this.actor.system.levels.length };
			this.render();
		});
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
	 * The current vitality and wounds are derived, so store what's typed as damage taken; a `data-delta` field takes
	 * "+5" and "-7" first. Interests are typed on one line, separated by commas.
	 * @override
	 */
	_processFormData(event, form, formData) {
		typedDeltaFormData(this.actor, form, formData);
		return organizationFormData(this.actor, interestsFormData(healthFormData(this.actor, super._processFormData(event, form, formData))));
	}

	/**
	 * A spent count the pool can't cover is cut back (module/data-models/agent.js),
	 * which may leave nothing to save and so nothing redrawn: redraw to show what was kept.
	 * @override
	 */
	async _processSubmitData(event, form, submitData, options) {
		const typed = foundry.utils.getProperty(submitData, "system.actionDice.spent");
		const hurt = typedHurt(this.actor, submitData);
		await super._processSubmitData(event, form, submitData, options);
		if (Number.isFinite(typed) && typed !== this.actor.system.actionDice.spent) this.render();
		// Vitality or wounds typed down bring their conditions, as a hit's do (p333; F-021).
		if (hurt) await typedHealthConditions(this.actor);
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
	/**
	 * Spend one die held apart from the pool on something its card doesn't offer (M85).
	 * @this {AgentSheet}
	 * @param {PointerEvent} _event
	 * @param {HTMLElement} target
	 */
	static async #onDropBonusDie(_event, target) {
		const entry = extraDice(this.actor).find((held) => held.id === target.dataset.id);
		if (!entry || !(await spendExtraDice(this.actor, entry.id, 1))) return;
		await postNote(this.actor, t("spycraft.bonusDice.dropped", { name: this.actor.name, die: entry.die, source: entry.source || t("spycraft.bonusDice.noSource") }));
	}

	/**
	 * The agent's hand of Strategies for a conflict type and role, outside a conflict (M162 item 5).
	 * @this {AgentSheet}
	 */
	static async #onStrategies() {
		const { StrategyHand } = await import("../apps/StrategyHand.js");
		await StrategyHand.show(this.actor);
	}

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
		// The sheet doesn't record which level gave each feat, focus, proficiency or Interest, so those stay; ask first,
		// saying so (M209).
		if (!await confirm(t("spycraft.agent.loseLevel"), t("spycraft.agent.loseLevelConfirm", { level: advancement.length }), { app: this })) return;
		const undone = advancement.pop();
		const ranks = Object.entries(this.actor.system._source.skills)
			.filter(([, skill]) => skill.bought.length > advancement.length)
			.map(([key, skill]) => [`system.skills.${key}.bought`, skill.bought.slice(0, advancement.length)]);
		await this.actor.update({ "system.advancement": advancement, ...Object.fromEntries(ranks) });
		// The choices the level's class abilities made go with it (F-017): the level below asks again for any it lacks.
		const cls = this.actor.items.get(undone?.class ?? "");
		if (cls?.type === "class") {
			const classLevel = advancement.filter((entry) => entry.class === cls.id).length;
			const picks = cls.system._source.picks ?? [];
			const { abilities, rows, classSkills } = cls.system;
			const kept = picksAtLevel(classPickInput({ abilities, rows, classSkills, picks }, classLevel + 1), classLevel);
			if (kept.length !== picks.length) await cls.update({ "system.picks": kept });
		}
	}

	/**
	 * Buy every skill's ranks again, level by level, as cheaply as each level's
	 * class allows (p66), after asking: older agents' ranks were spread over
	 * the levels without knowing the classes.
	 */
	static async #onRespreadRanks() {
		const system = this.actor.system;
		if (!await confirm(t("spycraft.agent.respreadRanks"), t("spycraft.agent.respreadRanksConfirm"), { app: this })) return;
		const bought = distributeRanks({
			// Ranks Talented's pair gives aren't bought (p203), nor those Skill training lends for the mission (p284).
			totals: Object.fromEntries(Object.keys(SKILLS).map((key) => {
				const skill = system.skills[key];
				return [key, skill.ranks - (skill.paired ?? 0) - (skill.trained ?? 0)];
			})),
			levels: system.levels.map((row) => ({ budget: row.skillPoints, classSkills: row.classSkills, maxBonus: row.maxBonus })),
			cheapRanks: system.skillPoints?.cheapRanks ?? 0
		});
		await this.actor.update(Object.fromEntries(Object.entries(bought).map(([key, perLevel]) => [`system.skills.${key}.bought`, perLevel])));
	}

	/** Roll one level's vitality die; rolling it again is the GC's (p61; F-019). */
	static async #onRollVitality(_event, target) {
		const index = Number(target.dataset.index);
		const advancement = foundry.utils.deepClone(this.actor.system._source.advancement);
		const item = this.actor.items.get(advancement[index]?.class);
		if (!item) return;
		if (advancement[index].vitality && !game.user.isGM) return warn("spycraft.agent.vitalityRolledOnce");
		advancement[index].vitality = await rollVitality(this.actor, item, index + 1);
		await this.#setAdvancement(advancement);
	}

	/**
	 * Walk through the Career Levels buying each one's ranks again (module/apps/RespecApp.js),
	 * starting at the level the skills are spending.
	 */
	static #onRespecRanks() {
		RespecApp.openFor(this.actor, { level: Math.max(0, this.#spendingIndex()) });
	}

	/** The feat trees in their own window, marked for this agent (M165). */
	static #onOpenFeatTree() {
		return FeatTreeApp.open({ actor: this.actor });
	}

	/**
	 * Gear to choose from (M217): the agent's mission gear during the Intel Phase, and every list of gear to drag from
	 * at any other time.
	 */
	static #onBrowseGear() {
		return inIntelPhase() ? openMissionPicker(this.actor) : CatalogBrowser.open({ source: "gear" });
	}

	/** The picks by category, in their own window (module/apps/GearPicksApp.js), for the Classic sheet's Mission Gear. */
	static #onOpenGearPicks() {
		GearPicksApp.openFor(this.actor);
	}

	/** This mission's cash on hand and its ledger (p219–222). */
	static async #onOpenCashLedger() {
		await openLedger(this.actor);
	}

	/** Cash in Wealth points, Reputation, Net Worth or Reserve Common Items in the field (p222). */
	static async #onLiquidateWealth() {
		await liquidateAgentWealth(this.actor);
	}

	/** Move Wealth between statistics between missions, 2 points for 1 (p217). */
	static async #onMoveWealth() {
		await moveWealth(this.actor);
	}

	/** Sell the home, the vehicle, Possessions, Common Items or mission gear with a Haggle check (p222–224). */
	static async #onSellAsset() {
		await sellAsset(this.actor);
	}

	/** Buy a gear pick with Reputation or Net Worth (Table 4.6, p223). */
	static async #onStandingPick() {
		await buyPickWithStanding(this.actor);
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

	/** Name a focus the book doesn't list, such as a Profession (p99), and add it under the others. */
	static async #onAddFocus(_event, target) {
		const { skill } = target.dataset;
		const label = addFocusLabel(skill);
		const name = await askText({
			title: label,
			label: t(`spycraft.skills.${skill}`),
			icon: "fa-solid fa-plus",
			ok: { label, icon: "fa-solid fa-plus" },
			classes: dialogClasses(this)
		});
		if (!name) return;
		const focuses = this.actor.system._source.skills[skill]?.focuses ?? [];
		await this.actor.update({ [`system.skills.${skill}.focuses`]: [...new Set([...focuses, name])] });
	}

	/** Remove a typed focus, and any fortes taken in it. */
	static async #onDeleteFocus(_event, target) {
		const { skill, focus } = target.dataset;
		const stored = this.actor.system._source.skills[skill];
		if (!stored) return;
		await this.actor.update({
			[`system.skills.${skill}.focuses`]: stored.focuses.filter((name) => name !== focus),
			[`system.skills.${skill}.fortes`]: stored.fortes.filter((forte) => forte.focus !== focus)
		});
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
		// One in the fight already rolls for its combatants; only one not in it joins. Core would add a tokenless second
		// combatant whenever the scene this client views holds none of the agent's tokens (F-026).
		const joined = (game.combat?.getCombatantsByActor(this.actor).length ?? 0) > 0;
		await this.actor.rollInitiative({ createCombatants: !joined });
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

	/** Opens every ability under a class's name, or closes them all once they're all open. */
	static #onToggleClassAbilities(_event, target) {
		const abilities = AgentSheet.#abilitiesOf(target);
		const open = abilities.some((details) => !details.open);
		// Each one's toggle event brings the arrow round (_onRender).
		for (const details of abilities) details.open = open;
	}

	/** @param {HTMLElement} toggle A class's arrow. @returns {HTMLDetailsElement[]} The abilities under its class. */
	static #abilitiesOf(toggle) {
		return [...(toggle.closest("h3")?.nextElementSibling?.querySelectorAll("details.spycraft-ability") ?? [])];
	}

	/** Points a class's arrow down while all its abilities are open, and right otherwise. */
	static #syncAbilitiesToggle(toggle) {
		const abilities = AgentSheet.#abilitiesOf(toggle);
		const allOpen = abilities.length > 0 && abilities.every((details) => details.open);
		toggle.classList.toggle("spycraft-abilities-toggle--open", allOpen);
		toggle.setAttribute("aria-expanded", String(allOpen));
	}

	/** The GC activates a Subplot for this mission, or takes it back (p55). */
	static async #onToggleSubplot(_event, target) {
		const item = this.#dossierItem(target);
		if (item) await toggleSubplot(item);
	}

	/** The GC introduces a Subplot an Amnesia hid and kept for later (p56; M139). */
	static async #onRevealSubplot(_event, target) {
		const item = this.#dossierItem(target);
		if (item) await revealSubplot(item);
	}

	/** Give up an Interest, and its slot with it (p55; M139). */
	static async #onGiveUpInterest() {
		await giveUpInterest(this.actor);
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

	/** Leave a new agent's first page for the sheet, to fill it in by hand (#startContext). */
	static async #onFillByHand() {
		await this.actor.setFlag(SYSTEM_ID, BY_HAND_FLAG, true);
	}

	/** Start the agent over on the same actor, once its owner is sure (module/actions/agent-reset.js). */
	static async #onResetAgent() {
		const name = this.actor.name;
		if (!await confirm(t("spycraft.agent.reset.title", { name }), t("spycraft.agent.reset.confirm", { name }), { app: this })) return;
		await resetAgent(this.actor);
		ui.notifications.info(t("spycraft.agent.reset.done", { name: this.actor.name }));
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
			const override = await spycraftDialog.confirm({
				window: { title: t("spycraft.builder.levelUp", { level: actor.system.careerLevel + 1 }) },
				content: `<p>${text}</p><p>${t("spycraft.builder.levelOverride")}</p>`
			}, this);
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
