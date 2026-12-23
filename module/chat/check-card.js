import {
	askDice,
	choosePayment,
	gcRuns,
	refundRollerDice,
	rollActionDice,
	rollBoost,
	rollerDice,
	spendGcDice,
	spendRollerDice,
	surchargedCost
} from "../actions/action-dice.js";
import { missionEpoch, sceneEpoch } from "../actions/check-results.js";
import { dramaticScene } from "../actions/dramatic.js";
import { fluidCostLine, shotClock } from "../actions/initiative.js";
import { inSight, readsMap } from "../actions/map-reading.js";
import { actorToken } from "../actions/scene.js";
import { showsDefense } from "../actions/targeting.js";
import { boostBonus, cardGoalUse, goalPayments, refundGoalDice, spendGoalDice } from "../actions/membership.js";
import { checkTitle, damageWords, parseDc, saveTitle, signed, t, warn } from "../i18n.js";
import {
	allowedActions, boostedCap, cardFluid, cardModifiers, cardOutcome, changeCard, errorDiceLeft, errorDiscount, isPlayerChange, threatCutsLeft,
	typedDc
} from "../rules/check-card.js";
import { countedValue, synergyRanges, wholeNumber } from "../rules/modifiers.js";
import { GC_DICE, dcBoostLimit } from "../rules/action-dice.js";
import { formatRanges } from "../rules/checks.js";
import { longCheckDays, wholeTime } from "../rules/check-time.js";
import { criticalMissOptions, hitsFor, resolveAttack, strafeHits } from "../rules/combat.js";
import { askActiveGm } from "../queries.js";
import { veiledOutcome } from "../rules/bookends.js";
import { SYSTEM_ID } from "../system-id.js";
import { appendControls, flagState, postCard, renderCard, showDice } from "./cards.js";
import { spycraftDialog } from "../dialogs.js";

/**
 * The check card (p63–64, p98–99): the roll, its modifiers and cap, and
 * buttons to boost it, activate a threat, or activate an error. The state
 * lives in the message's `check` flag, so every client draws the same card and
 * each works out which buttons its user may press.
 *
 * Saves, Initiative checks and attacks (M5) are check cards too, with a
 * `save`, `initiative` or `attack` part in their state. Other modules add the
 * buttons those need (roll damage, apply a failed save) with
 * `registerCardAction`, which keeps this module free of their imports.
 */

/** Flag holding the card's state. */
export const CHECK_FLAG = "check";

/** GM query that records a change a user can't make to the message themself. */
const CHANGE_QUERY = `${SYSTEM_ID}.changeCheck`;

/**
 * Buttons other modules add, by action name: the icon, a label and what to do, and whether the roller's state today
 * leaves anything to press (`shown`, such as a re-roll with a use left, F-185).
 * @type {Map<string, {icon: string, label: (state: object, actor?: Actor) => string, shown?: (state: object, actor: Actor) => boolean,
 *   run: (message: ChatMessage, state: object) => Promise<unknown>}>}
 */
const EXTRA_ACTIONS = new Map();

/**
 * Add a card button. `allowedActions` in module/rules/check-card.js decides
 * who sees it: for a feature's change, its registration's `allowed` (module/rules/card-changes.js).
 * @param {string} action
 * @param {{icon: string, label: (state: object, actor?: Actor) => string, shown?: (state: object, actor: Actor) => boolean,
 *   run: (message: ChatMessage, state: object) => Promise<unknown>}} control
 */
export function registerCardAction(action, control) {
	EXTRA_ACTIONS.set(action, control);
}

/**
 * Providers of more buttons on a card, each given the message and its state, returning
 * {action, icon, label, run} entries (a feat's reaction to an attack, module/actions/feat-rules.js). A provider whose
 * button makes a registered change asks `cardAllows` first, so the button shows where the GM would record it.
 * @type {Set<(message: ChatMessage, state: object) => object[]>}
 */
const CONTROL_PROVIDERS = new Set();

/**
 * Add a provider of card buttons.
 * @param {(message: ChatMessage, state: object) => object[]} provider
 */
export function registerCardControls(provider) {
	CONTROL_PROVIDERS.add(provider);
}

/**
 * Providers of characters other than an opponent who may activate a card's error with their own dice, even when they
 * aren't there (M117): a saboteur, on a check or attack made with the item they sabotaged (p130, p143), and a code's
 * maker, on a Decipher check cracking it (p156). Each is given the card's state and roller, and returns
 * {actor, label, min?, max?} entries.
 * @type {Set<(state: object, roller: Actor) => {actor: Actor|null, label: string, min?: number, max?: number}[]>}
 */
const ERROR_ACTIVATORS = new Set();

/**
 * Add a provider of those who may activate a card's error.
 * @param {(state: object, roller: Actor) => object[]} provider
 */
export function registerErrorActivators(provider) {
	ERROR_ACTIVATORS.add(provider);
}

/**
 * Who besides an opponent may activate a card's error, other than its roller.
 * @param {object} state
 * @param {Actor} roller
 * @returns {{actor: Actor, label: string, min?: number, max?: number}[]}
 */
export function errorActivatorsOf(state, roller) {
	const entries = [...ERROR_ACTIVATORS].flatMap((provider) => {
		try {
			return provider(state, roller) ?? [];
		} catch (error) {
			console.error(error);
			return [];
		}
	});
	return entries.filter((entry, index) => entry.actor && entry.actor !== roller && entries.findIndex((other) => other.actor === entry.actor) === index);
}

/**
 * @typedef {object} CardFieldContext What a skill check's roll tells the providers of its card's fields; `{}` for any
 *   other card (an attack, a save, a Knowledge check).
 * @property {object} [featRules] The roller's rules as they apply to the check (rollRules: `effects`, `applied`).
 * @property {object[]} [rules] Every rule the roll could offer, a teammate's Assistance among them.
 * @property {object|null} [ruleContext] The rules' context with the check and the tags it keeps (null on a quick check).
 * @property {Set<string>} [ticked] The dialog's boxes ticked.
 * @property {boolean} [quick] A check rolled without a dialog (rollQuickCheck).
 * @property {(rule: object) => number} [usesLeft] The roller's uses left, a Complex Task's among them (Long Con, p70).
 */

/**
 * Providers of fields a new card holds, each given the roller, the state rolled and, for a skill check, what its roll
 * knows (CardFieldContext), returning fields to add: Cheat Death's use (module/actions/sure-success.js; M106), the
 * re-rolls (module/actions/rerolls.js), the whack (module/actions/workshop.js), and the rest each feature registers. The
 * state rolled wins over a field of the same name.
 * @type {Set<(actor: Actor, state: object, context: CardFieldContext) => object>}
 */
const CARD_FIELDS = new Set();

/**
 * Whether a card's fields are a skill check's rolled from its dialog (rollSkillCheck), which is what most features'
 * fields are offered on: the quick checks a contest rolls for its sides are settled by the contest's card.
 * @param {CardFieldContext} context
 * @returns {boolean}
 */
export const rolledFromDialog = (context) => Boolean(context?.featRules) && !context.quick;

/**
 * Add a provider of a new card's fields.
 * @param {(actor: Actor, state: object, context: CardFieldContext) => object} provider
 */
export function registerCardFields(provider) {
	CARD_FIELDS.add(provider);
}

/**
 * Providers of lines the card shows under its result, each given the state and outcome, returning strings
 * (a Jump's distance, an Escape's time, module/actions/check-results.js).
 * @type {Set<(state: object, outcome: object) => string[]>}
 */
const NOTE_PROVIDERS = new Set();

/**
 * Add a provider of card lines.
 * @param {(state: object, outcome: object) => string[]} provider
 */
export function registerCardNotes(provider) {
	NOTE_PROVIDERS.add(provider);
}

/**
 * Dice set aside for some checks only, such as a manhunt's Chase dice (p387), or held apart from the roller's pool
 * (M85, module/actions/bonus-dice.js), by name. `available` gives the dice the card may use: a count, or entries of
 * their own (each with a `key` naming it, a `count`, and a `die` when it isn't the pool's size). Each entry offers its
 * own boost button wherever the roller may boost, and `spend` and `refund` are given the entry. A reserve with
 * `payLabel` may also pay for a critical success, offered beside the pool when the threat button asks.
 * `threatOnly` entries pay for a critical success but don't boost. A reserve with `gcErrors` is the GC's own, and may
 * also pay when the GC activates an error (Fortunate's d4, p191, p400).
 * @typedef {{key: string, count: number, die?: number, threatOnly?: boolean}} ReserveEntry
 * @type {Map<string, {available: (state: object, actor: Actor) => number|ReserveEntry[],
 *   label: (state: object, count: number, entry: ReserveEntry) => string,
 *   payLabel?: (state: object, count: number, entry: ReserveEntry) => string, gcErrors?: boolean,
 *   spend: (state: object, count: number, entry: ReserveEntry) => Promise<boolean>,
 *   refund: (state: object, count: number, entry: ReserveEntry) => Promise<unknown>}>}
 */
const RESERVES = new Map();

/**
 * Add a reserve of dice that boost only the cards it says.
 * @param {string} name
 * @param {object} reserve See RESERVES.
 */
export function registerDiceReserve(name, reserve) {
	RESERVES.set(name, reserve);
}

/**
 * A card's dice in each reserve, by the action naming them: `reserve.<name>`, or `reserve.<name>.<key>` for an entry
 * with a key.
 * @param {object} state
 * @param {Actor} actor The roller.
 * @returns {{action: string, name: string, reserve: object, entry: ReserveEntry}[]}
 */
function reserveEntries(state, actor) {
	return [...RESERVES].flatMap(([name, reserve]) => {
		const found = reserve.available(state, actor);
		const entries = typeof found === "number" ? [{ key: "", count: found }] : found ?? [];
		return entries.filter((entry) => entry.count > 0)
			.map((entry) => ({ action: entry.key ? `reserve.${name}.${entry.key}` : `reserve.${name}`, name, reserve, entry }));
	});
}

/**
 * How spendOn and boost pay from a reserve's entry: its die, and how it's paid and handed back.
 * @param {object} state
 * @param {{reserve: object, entry: ReserveEntry}} held
 * @returns {{die: number|undefined, spend: (count: number) => Promise<boolean>, refund: (count: number) => Promise<unknown>}}
 */
const reservePayment = (state, { reserve, entry }) => ({
	die: entry.die,
	spend: (count) => reserve.spend(state, count, entry),
	refund: (count) => reserve.refund(state, count, entry)
});

/**
 * @param {ChatMessage|undefined} message
 * @returns {object|null}
 */
export const cardState = (message) => flagState(message, CHECK_FLAG);

/**
 * Whether a check card went out for some users only (a GM roll, blind or
 * self), so a card everyone sees mustn't repeat its result.
 * @param {ChatMessage} message
 * @returns {boolean}
 */
export const privateCard = (message) => Boolean(message.blind || message.whisper?.length);

/**
 * The check cards rolled for another card, such as a group check, a GC's roll
 * request or a Complex Task, newest first. They all come after that card, so
 * the search walks back from the newest message and stops there.
 * @param {string} cardId
 * @param {"group"|"rollRequest"|"complexTask"} link The part of a check card's state that names the card.
 * @returns {ChatMessage[]}
 */
export function cardsLinkedTo(cardId, link) {
	const cards = [];
	const messages = game.messages.contents;
	for (let index = messages.length - 1; index >= 0 && messages[index].id !== cardId; index--) {
		if (cardState(messages[index])?.[link]?.message === cardId) cards.push(messages[index]);
	}
	return cards;
}

/**
 * The check cards rolled for another card, the latest per actor.
 * @param {string} cardId
 * @param {string} link The part of a check card's state that names the card ("group", "rollRequest", "fall").
 * @returns {Map<string, ChatMessage>} By actor UUID.
 */
export function linkedCheckCards(cardId, link) {
	const cards = new Map();
	for (const card of cardsLinkedTo(cardId, link)) {
		const actor = cardState(card).actor;
		if (!cards.has(actor)) cards.set(actor, card);
	}
	return cards;
}

/**
 * Keep a card up to date with the check cards rolled for it: whenever one is
 * posted, changed or deleted, sync that card soon, once for a burst, on the
 * active GC's client only.
 * @param {"group"|"rollRequest"} link The part of a check card's state that names the card.
 * @param {(message: ChatMessage) => unknown} sync
 */
export function watchLinkedChecks(link, sync) {
	const pending = new Map();
	const schedule = (message) => {
		const cardId = cardState(message)?.[link]?.message;
		if (!cardId || game.user !== game.users.activeGM) return;
		clearTimeout(pending.get(cardId));
		pending.set(cardId, setTimeout(() => {
			pending.delete(cardId);
			const card = game.messages.get(cardId);
			if (card) sync(card);
		}, 100));
	};
	Hooks.on("createChatMessage", schedule);
	Hooks.on("updateChatMessage", schedule);
	Hooks.on("deleteChatMessage", schedule);
}

/**
 * Settle a check card once, on the active GC's client, as its outcome becomes known: posted with one, or changed into
 * one later (a boost can make a failure a success). The card's settled flag goes on before anything is done.
 * @param {string} key The part of a check card's state that marks it for this.
 * @param {string} settledFlag The message flag that marks it settled.
 * @param {(message: ChatMessage, state: object, outcome: ReturnType<typeof cardOutcome>) => Promise<unknown>} settle
 * @param {object} [options]
 * @param {boolean} [options.successOnly=false] Only a success settles it; a failure waits, as a boost may change it.
 */
export function settleCheckOnce(key, settledFlag, settle, { successOnly = false } = {}) {
	// Cards being settled on this client, so a create and an update arriving together settle one only once.
	const settling = new Set();
	const run = async (message) => {
		if (!game.user.isActiveGM || settling.has(message.id) || message.getFlag(SYSTEM_ID, settledFlag)) return;
		const state = cardState(message);
		if (!state?.[key]) return;
		const outcome = cardOutcome(state);
		if (successOnly ? outcome.success !== true : outcome.success == null) return;
		settling.add(message.id);
		try {
			await message.setFlag(SYSTEM_ID, settledFlag, true);
			await settle(message, state, outcome);
		} finally {
			settling.delete(message.id);
		}
	};
	const hook = (message) => run(message).catch((error) => console.error(error));
	Hooks.on("createChatMessage", hook);
	Hooks.on("updateChatMessage", hook);
}

/**
 * The card's heading: the skill and check, a Knowledge check, a save, an
 * Initiative check, or an attack.
 * @param {object} state
 * @returns {string}
 */
function titleOf(state) {
	if (state.knowledge) return t("spycraft.check.knowledge");
	if (state.save) return state.save.key === "damage" ? t("spycraft.save.damage") : saveTitle(state.save.key);
	if (state.initiative) return t("spycraft.combat.initiativeCheck");
	if (state.attack) return state.attack.weapon?.name || t("spycraft.attack.unarmed");
	return checkTitle(state.skill, state.check);
}

/**
 * What the card says about an attack beyond the roll: the target, hits, cover,
 * a critical miss's options and the damage to roll (p329–357).
 * @param {object} state
 * @param {ReturnType<typeof cardOutcome>} outcome
 * @returns {object|null}
 */
function attackContext(state, outcome) {
	const attack = state.attack;
	if (!attack) return null;
	const cover = attack.target?.cover ?? 0;
	const defense = state.dc == null ? null : state.dc - cover;
	const result = resolveAttack({ ...state, bonus: outcome.bonus, defense, cover, boost: outcome.boost });
	// A Strafe's one result against each target in its chain (p363).
	const strafed = attack.targets?.length
		? strafeHits(outcome.result, attack.targets, { gatling: attack.gatling, step: attack.strafeStep ?? undefined }).map((entry, index) => ({
			hit: entry.hit,
			hits: entry.hits,
			line: t(entry.hit ? "spycraft.attack.strafeHit" : "spycraft.attack.strafeMiss", { name: attack.targets[index].name, square: entry.square, dc: entry.dc }),
			// Without the Defense, for players when the world hides it (M156).
			veiled: t(entry.hit ? "spycraft.bookends.veiled.strafeHit" : "spycraft.bookends.veiled.strafeMiss", { name: attack.targets[index].name, square: entry.square })
		}))
		: null;
	const hits = strafed ? strafed.reduce((sum, entry) => sum + (entry.hits ?? (entry.hit ? 1 : 0)), 0) : outcome.success ? hitsFor({ margin: result.margin, ...attack }) : 0;
	const damage = attack.damage;
	return {
		action: t(`spycraft.attack.actions.${attack.action}`),
		trick: attack.trick && attack.trick !== "none" ? attack.trickName ?? t(`spycraft.attack.tricks.${attack.trick}`) : "",
		volleys: attack.action === "autofire" ? t("spycraft.attack.volleysTag", { count: attack.volleys })
			: attack.action === "strafe" ? t("spycraft.attack.squaresTag", { count: attack.volleys }) : "",
		final: attack.finalFrom ? t(`spycraft.attack.finalFrom.${attack.finalFrom}`) : "",
		ammo: attack.ammoName ?? "",
		// Melee, CQB or beyond, where the campaign may have moved CQB's edge (p329, p409).
		band: attack.band ? t(`spycraft.attack.bands.${attack.band}`) : "",
		target: attack.target?.name ?? "",
		defense,
		cover: cover ? signed(cover) : "",
		strafed,
		hits: hits > 1 || strafed || attack.action === "autofire" || attack.trick === "burst" ? t("spycraft.attack.hits", { count: hits }) : "",
		reminders: [...(attack.reminders ?? []).map((key) => t(`spycraft.ammo.reminders.${key}`)), ...(attack.notes ?? [])],
		coverHit: result.coverHit,
		// Behind total cover even an attack that beat Defense, cover and all, must get through the cover first (p347): not
		// a miss "only because of cover" (F-029).
		coverLine: result.coverHit ? t(result.hit === true ? "spycraft.attack.coverTotalHit" : "spycraft.attack.coverHit") : "",
		damage: damage?.formula ? t("spycraft.attack.damageLine", {
			formula: damageWords(damage.formula),
			types: damage.types.map((type) => t(`spycraft.damageTypes.${type}`)).join(", "),
			ap: damage.ap ? ` (AP ${damage.ap})` : ""
		}) : "",
		// The feats and abilities in it, by name (Mark of Conflict's +1, p192; F-135).
		damageFrom: damage?.formula && damage.sources?.length
			? t("spycraft.attack.damageFrom", { list: damage.sources.map((source) => `${source.name} ${typeof source.value === "number" ? signed(source.value) : `+ ${source.value}`}`).join(", ") }) : "",
		misses: outcome.criticalFailure
			? criticalMissOptions(attack.kind, state.errorDice, state.error, state.errorCost ?? 1, state.strayCost ?? 0, { safe: Boolean(attack.safeAction) })
				.map((row) => t(`spycraft.attack.criticalMisses.${row.key}`))
			: [],
		// A weapon that fires says what it fired. One with no ammunition says so only past a single shot: a punch or a
		// knife's one "shot" is no news.
		shots: !attack.shots ? ""
			: attack.ammo ? t("spycraft.attack.shotsLeft", { count: attack.shots, left: attack.ammo.left, capacity: attack.ammo.capacity })
				: attack.shots > 1 ? t("spycraft.attack.shots", { count: attack.shots }) : ""
	};
}

/**
 * What the card says about the campaign's rules and dispositions: the DC's
 * campaign shift, the check's time, bloodbath's critical, a catch phrase,
 * an honorable target (p99, p123, p408–410, p460), and whether the GC asked
 * for the roll.
 * @param {object} state
 * @param {ReturnType<typeof cardOutcome>} outcome
 * @returns {string[]}
 */
function campaignNotes(state, outcome) {
	const notes = [];
	if (state.dcShift?.change && state.dc != null) {
		notes.push(t("spycraft.campaign.cardDcShift", { change: signed(state.dcShift.change), typed: state.dcTyped ?? "—" }));
	}
	if (state.time) {
		// One of a unit is said as one ("Takes 1 minute"), not "1 minutes" (F-025).
		const unitWord = (count, key) => t(`spycraft.check.${count === 1 && game.i18n.has(`spycraft.check.timeUnitsOne.${key}`) ? "timeUnitsOne" : "timeUnits"}.${key}`);
		const unit = unitWord(state.time.count, state.time.unit);
		// A cut time that varies keeps the shortest a rule lets it become (Bookworm's 5 minutes, p35).
		const atLeast = state.time.atLeast ? wholeTime(state.time.atLeast) : null;
		// A check made as a free action (Quick Change, p36; M106).
		if (state.time.free) notes.push(t("spycraft.check.timeFree"));
		else notes.push(state.time.count == null
			? (atLeast
				? t("spycraft.check.timeVariesMin", { multiplier: state.time.multiplier, count: atLeast.count, unit: unitWord(atLeast.count, atLeast.unit) })
				: t("spycraft.check.timeVaries", { multiplier: state.time.multiplier }))
			: t("spycraft.check.timeLine", { count: state.time.count, unit }));
		// Over 8 hours: one 8-hour increment a day, more in a day costing sleep (p104; M126).
		const long = state.time.free ? null : longCheckDays(state.time);
		if (long) notes.push(t("spycraft.check.longDays", { days: long.days }));
	}
	if (outcome.autoCritical) notes.push(t("spycraft.campaign.bloodbathCritical"));
	else if (state.criticalDeclined) notes.push(t("spycraft.campaign.criticalDeclined"));
	if (state.catchPhrase?.used) notes.push(t("spycraft.campaign.catchPhraseUsedCard", { bonus: signed(state.catchPhrase.bonus), rounds: state.catchPhrase.rounds }));
	if (state.honorable?.waived) notes.push(t("spycraft.dealings.favorWaived"));
	else if (state.honorable?.applied) notes.push(t("spycraft.campaign.honorableApplied"));
	if (state.complexShift) notes.push(t("spycraft.campaign.complexShift", { change: signed(state.complexShift) }));
	if (state.complexRuleShift?.change) notes.push(t("spycraft.campaign.complexRuleShift", { names: state.complexRuleShift.names, change: signed(state.complexRuleShift.change) }));
	if (state.target?.name) notes.push(t("spycraft.disposition.cardTarget", { name: state.target.name }));
	if (state.rollRequest) notes.push(t("spycraft.rollRequest.cardNote"));
	// The GC's dice on the DC, or on an NPC's Defense against this attack (p399, p426).
	if (state.dcBoosts?.length) {
		notes.push(t(state.attack ? "spycraft.dice.defenseBoosted" : "spycraft.dice.dcBoosted", { boosts: state.dcBoosts.map((value) => signed(value)).join(", ") }));
	}
	return notes;
}

/**
 * An attack card draws its outcome both ways, with the Defense and without (M156); each viewer keeps the one for them.
 * The card's state still holds the number, so this hides it from view rather than from a determined player.
 * @param {HTMLElement} html
 */
function veilDefense(html) {
	const marked = html.querySelectorAll("[data-spycraft-defense]");
	if (!marked.length) return;
	const shown = showsDefense();
	for (const element of marked) {
		if ((element.dataset.spycraftDefense === "shown") === shown) element.hidden = false;
		else element.remove();
	}
}

/**
 * An attack's outcome without the Defense (veiledOutcome), or "" for a card that isn't an attack or can't tell yet.
 * @param {object} state
 * @param {ReturnType<typeof cardOutcome>} outcome
 * @returns {string}
 */
function veiledLine(state, outcome) {
	if (!state.attack || state.dc == null) return "";
	const key = veiledOutcome({ success: outcome.success, margin: outcome.result - state.dc, criticalFailure: Boolean(outcome.criticalFailure) });
	return key ? t(`spycraft.bookends.veiled.${key}`) : "";
}

/**
 * A check modifier's name as the card shows it, and the roll dialog's read-out (M184).
 * @param {{label: string, name?: string, skill?: string}} modifier One of an assembled check's modifiers.
 * @returns {string}
 */
export const modifierLabel = (modifier) => (modifier.skill
	? t("spycraft.check.modifiers.synergyFrom", { skill: t(`spycraft.skills.${modifier.skill}`) })
	: modifier.name ?? t(`spycraft.check.modifiers.${modifier.label}`));

/**
 * The card's HTML for a state.
 * @param {object} state
 * @returns {Promise<string>}
 */
function renderCheckCard(state) {
	const outcome = cardOutcome(state);
	const ranges = formatRanges(state);
	// A dropped one says so in words, and one held to its type's range shows what counts (p94, p98; F-123).
	const typeRanges = synergyRanges(state.synergyMax);
	const modifiers = cardModifiers(state).modifiers.map((modifier) => {
		const counted = countedValue(modifier, typeRanges);
		return {
			label: modifierLabel(modifier),
			value: modifier.applied && counted !== modifier.value
				? t("spycraft.check.countedOf", { counted: signed(counted), value: signed(modifier.value) }) : signed(modifier.value),
			type: modifier.type ? t(`spycraft.check.types.${modifier.type}`) : "",
			applied: modifier.applied
		};
	});
	return renderCard("check-card", {
		title: titleOf(state),
		attribute: state.attribute ? t(`spycraft.attributesAbbr.${state.attribute}`) : "",
		mode: state.mode === "active" ? "" : t(`spycraft.check.modes.${state.mode}`),
		focus: state.focus,
		role: state.group ? t(`spycraft.group.roles.${state.group.role}`) : "",
		doubled: (state.perDie ?? 1) > 1,
		interests: state.interestBoost ? t("spycraft.check.interestBoostTag", { bonus: signed(state.interestBoost) }) : "",
		ruined: outcome.ruined,
		// A skipped check rolled no die (M108), nor a kept one (M116).
		natural: state.skipped || state.kept ? "—" : state.take ? t("spycraft.check.took", { take: state.take }) : state.natural,
		bonus: signed(outcome.bonus),
		modifiers,
		boosts: state.boosts.map((value) => signed(value)),
		// Well-Rounded's boosts lift it (p203).
		cap: boostedCap(state),
		capped: outcome.capped,
		result: outcome.result,
		// A Strafe shows each target's Defense instead of one (p363).
		dc: state.attack?.targets?.length ? null : state.dc,
		dcLabel: state.attack ? "spycraft.attack.defenseOutcome" : "spycraft.check.success",
		failLabel: state.attack ? "spycraft.attack.missOutcome" : "spycraft.check.failure",
		// The same outcome with no Defense in it, for players when the world hides it (M156).
		veiled: veiledLine(state, outcome),
		success: outcome.success,
		// Saves and Initiative checks have no ranges to show.
		showRanges: !state.noCriticals,
		threatRange: ranges.threat,
		errorRange: ranges.error,
		// What moved them, by name (F-135).
		rangeNotes: (state.rangeNotes ?? []).map((note) => t(`spycraft.check.rangeNotes.${note.part}`, { name: note.name, value: signed(note.value), floor: note.value })),
		hailMary: state.hailMaryCost ? t("spycraft.check.hailMarySpent", { count: state.hailMaryCost }) : "",
		threat: outcome.threat && !outcome.critical,
		critical: outcome.critical,
		criticalDice: outcome.criticalDice,
		error: outcome.error && !outcome.criticalFailure,
		criticalFailure: outcome.criticalFailure,
		errorDice: state.errorDice,
		errorBy: state.errorBy,
		triumph: outcome.triumph,
		// What the card costs or earns the roller's count at the round's end (Table 5.2), while they're in a fight.
		initiative: fluidCostLine(fromUuidSync(state.actor), cardFluid(state, outcome)),
		// Campaign qualities and dispositions the card applied (p99, p123, p408–410, p460).
		campaignNotes: [...campaignNotes(state, outcome), ...[...NOTE_PROVIDERS].flatMap((provider) => provider(state, outcome) ?? [])],
		untrained: state.untrained,
		pending: outcome.success === null,
		reason: state.save?.reason ?? state.reason ?? "",
		consequence: consequenceLabel(state.save?.consequence),
		applied: Boolean(state.save?.applied),
		attack: attackContext(state, outcome)
	});
}

/**
 * What failing a save brings, in words: a condition by its name and rounds (F-149), anything else by its type's label.
 * @param {{type: string, condition?: string, rounds?: string|number}} consequence
 * @returns {string}
 */
export function consequenceLabel(consequence) {
	if (!consequence?.type) return "";
	if (["condition", "featCondition"].includes(consequence.type) && consequence.condition) {
		const condition = t(`spycraft.conditions.${consequence.condition}`);
		const rounds = String(consequence.rounds ?? "").trim();
		if (!rounds) return condition;
		return /^\d+$/.test(rounds)
			? t("spycraft.save.consequences.conditionRounds", { condition, rounds: Number(rounds) })
			: t("spycraft.save.consequences.conditionRolled", { condition, rounds });
	}
	return t(`spycraft.save.consequences.${consequence.type}`);
}

/**
 * Post a new check card.
 * @param {Actor} actor
 * @param {object} state  See CardState in module/rules/check-card.js, plus labels. A new card has no
 *   boosts or dice spent yet, so those are filled in here.
 * @param {Roll|null} roll The d20, or null when taking 10 or 20.
 * @param {object} [options]
 * @param {string} [options.messageMode] A message mode to use instead of the check's own.
 * @param {CardFieldContext} [options.context] What a skill check's roll tells the card's field providers.
 * @param {(card: object) => boolean} [options.fold] Given the card as it would post: true keeps it off the chat, its state
 *   returned for the caller to show as a line of its own card instead (an area's passed saves, M152).
 * @returns {Promise<ChatMessage|{folded: object}>}
 */
export async function postCheckCard(actor, state, roll, { messageMode, context = {}, fold = null } = {}) {
	// The numbers of the story's scene and mission it was rolled in, which a retry's count and a lingering threat or
	// error read back (module/actions/check-fields.js), and the features' fields (registerCardFields).
	const fields = Object.assign({}, ...[...CARD_FIELDS].map((provider) => provider(actor, state, context) ?? {}));
	// The fight and round it was rolled in, so a change in a later round doesn't file its Initiative cost again (M149).
	const { combat, round } = shotClock(actor);
	const card = { sceneCount: sceneEpoch(), missionCount: missionEpoch(), ...fields, ...state, fight: { combat, round }, boosts: [], threatDice: 0, errorDice: 0 };
	if (fold?.(card)) return { folded: card };
	const hidden = card.mode !== "active";
	return postCard(actor, await renderCheckCard(card), {
		rolls: roll ? [roll] : [],
		mode: messageMode ?? (hidden ? "blind" : undefined),
		flags: { [CHECK_FLAG]: card }
	});
}

/**
 * The update that applies a change, or several in order, to a card, for batching with others.
 * @param {ChatMessage} message
 * @param {object|object[]} change
 * @returns {Promise<object|null>} Null if the card no longer allows it (any of them).
 */
export async function checkCardUpdate(message, change) {
	let state = cardState(message);
	for (const each of [change].flat()) {
		state = changeCard(state, each);
		if (!state) return null;
	}
	return { _id: message.id, content: await renderCheckCard(state), [`flags.${SYSTEM_ID}.${CHECK_FLAG}`]: state };
}

/**
 * Apply a change, or several in one update, to the message this user may update.
 * @param {ChatMessage} message
 * @param {object|object[]} change
 * @returns {Promise<boolean>} False if the card no longer allows it (any of them).
 */
export async function commitCheckChange(message, change) {
	const update = await checkCardUpdate(message, change);
	if (!update) return false;
	await message.update(update);
	return true;
}

/**
 * Replace a card's state outright and draw it again, as a user who may update the message (the GC turning an attack on
 * another target, M152). For a change a card's own rules check, use commitCheckChange.
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {Promise<boolean>} Whether it was saved.
 */
export async function rewriteCheckCard(message, state) {
	if (!message?.isOwner || !state) return false;
	await message.update({ content: await renderCheckCard(state), [`flags.${SYSTEM_ID}.${CHECK_FLAG}`]: state });
	return true;
}

/**
 * The character an attack card's attack is at.
 * @param {object} state
 * @returns {Actor|null}
 */
const attackTarget = (state) => fromUuidSync(state.attack?.target?.uuid ?? "");

/**
 * How many of the GC's dice a card's DC may take (p399, p426): a d12 on a
 * player character's skill check, or 3 in a dramatic scene; in a dramatic
 * scene, any number on an NPC's Defense against an attack that hit it.
 * @param {object} state
 * @param {Actor} roller
 * @returns {number}
 */
function gcDcLimit(state, roller) {
	const dramatic = dramaticScene();
	if (state.attack) return dramatic && gcRuns(attackTarget(state)) ? Infinity : 0;
	return gcRuns(roller) ? 0 : dcBoostLimit(dramatic);
}

/**
 * Spend a GC die on a card's DC (p399): a d12 added to a skill check's DC, or
 * in a dramatic scene the NPC's own die added to its Defense against an
 * attack that hit it, which may make it a miss (p426). GM only.
 * @param {ChatMessage} message
 * @param {Actor} roller
 */
async function boostDc(message, roller) {
	const state = cardState(message);
	const target = state.attack ? attackTarget(state) : null;
	// The GC's dice, so they explode on a 1 too in a dramatic scene (p426), even for a 'full' special NPC's own die.
	const die = target ? rollerDice(target).die : GC_DICE.dc;
	const dramatic = dramaticScene();
	const limit = gcDcLimit(state, roller);
	await spendOn(message, {
		payer: null,
		count: 1,
		change: async () => {
			const roll = await rollActionDice({ count: 1, die, dramatic });
			await showDice(roll, message);
			return { type: "dcBoost", total: roll.total, limit };
		}
	});
}

/**
 * Whether an Initiative check's round has passed, after which it can't be boosted (p325).
 * @param {object} state
 * @returns {boolean}
 */
export function staleInitiative(state) {
	return Boolean(state.initiative) && game.combats.get(state.initiative.combat)?.round !== (state.initiative.round ?? 0);
}

/**
 * The buttons a user may press on a card: allowedActions, less a boost for
 * an Initiative check whose round has passed.
 * @param {object} state
 * @param {object} user As for allowedActions.
 * @returns {string[]}
 */
function cardActions(state, user) {
	const actions = allowedActions(cardOutcome(state), user, state);
	return staleInitiative(state) ? actions.filter((action) => action !== "boost") : actions;
}

/**
 * The actions this user may take on a card, as its buttons are worked out.
 * @param {object} state
 * @param {Actor} actor The roller.
 * @param {boolean} seesCard Whether this user sees the card, rather than a blind roll's "???".
 * @returns {string[]}
 */
function userActions(state, actor, seesCard) {
	return cardActions(state, {
		isGM: game.user.isGM,
		ownsRoller: actor.isOwner,
		hasOpponent: Boolean(opposingAgent(actor)),
		seesCard,
		dcBoostLimit: game.user.isGM ? gcDcLimit(state, actor) : 0
	});
}

/**
 * Whether this user may make a change on a card (allowedActions), for a button a control provider adds: Convincing's
 * forced re-roll and "Abort!" ask it before looking for whoever holds the ability, so the same predicate decides the
 * button and the GM's check of the change (onChangeQuery).
 * @param {ChatMessage} message
 * @param {object|null} state
 * @param {string} type The change's type.
 * @returns {boolean}
 */
export function cardAllows(message, state, type) {
	const actor = state && fromUuidSync(state.actor ?? "");
	return Boolean(actor) && userActions(state, actor, message.isContentVisible).includes(type);
}

/**
 * Record a change, asking the active GM when this user doesn't own the message.
 * @param {ChatMessage} message
 * @param {object} change
 * @returns {Promise<boolean>}
 */
export async function recordCheckChange(message, change) {
	if (message.isOwner) return commitCheckChange(message, change);
	return Boolean(await askActiveGm(CHANGE_QUERY, { messageId: message.id, change }));
}

/**
 * The GM's side of the change query, for the changes players may ask for.
 * The asking user must be allowed that button on the card: the roller's
 * owner boosts and activates threats, another agent's owner activates errors.
 * Players own their agents' dice pools, so the dice spent are on trust.
 * @param {{messageId: string, change: object}} data
 * @param {{user: User}} context
 * @returns {Promise<boolean>}
 */
async function onChangeQuery({ messageId, change }, { user }) {
	if (!isPlayerChange(change?.type)) return false;
	const message = game.messages.get(messageId);
	const state = cardState(message);
	const actor = state && fromUuidSync(state.actor);
	if (!actor || !user) return false;
	const opponent = opposingAgent(actor, user);
	const actions = cardActions(state, {
		isGM: user.isGM,
		ownsRoller: actor.testUserPermission(user, "OWNER"),
		hasOpponent: Boolean(opponent),
		seesCard: !message.blind
	});
	// A teammate boosting with their own die: the asking user's agent, holding Generous (p41), as the button asks it
	// (module/actions/check-feats.js generousHelper), on a roll they can see.
	const { generousHelper } = await import("../actions/check-feats.js");
	const helping = change.type === "boost" && Boolean(change.helper) && !message.blind && generousHelper(actor, user)?.uuid === change.helper;
	// A saboteur or a code's maker the user owns, activating the error with their own dice (M117).
	const activator = change.type === "error" && change.activator && cardOutcome(state).canActivateError
		? errorActivatorsOf(state, actor).find((entry) => entry.actor.uuid === change.from && entry.actor.testUserPermission(user, "OWNER")) : null;
	const { actorRules } = await import("../actions/feat-rules.js");
	// A reaction marked used by the player whose character on the card holds it, the attacker or the target: Glint of
	// Madness' free Threaten from an attack someone else posted is spent once (p205; F-095).
	const reacting = change.type === "featReaction" && [state.actor, state.attack?.target?.uuid].filter(Boolean).map((uuid) => fromUuidSync(uuid))
		.some((holder) => holder?.testUserPermission(user, "OWNER") && actorRules(holder).some((rule) => rule.kind === "reaction" && rule.ref === change.ref));
	if (!actions.includes(change.type) && !helping && !activator && !reacting) return false;
	// Name whoever activated an error from the GM's side, not from what the player sent.
	const by = activator?.actor ?? opponent;
	// Dice off the activation are kept only up to what an agent's rules give (Jinx, p192; M126); the use was spent on
	// their client.
	const discount = by?.type === "agent" ? errorDiscount(change.discount, discountRules(actorRules(by)).map((rule) => rule.errorDiscount)) : 0;
	const { discount: _discount, ...plain } = change;
	return commitCheckChange(message, change.type === "error"
		? { ...plain, ...(discount ? { discount } : {}), by: by?.name ?? t("spycraft.dice.gc"), from: by?.uuid ?? "" } : change);
}

/**
 * Spend dice on a change and record it, handing the dice back if the card
 * refuses it (someone else got there first, say) or it can't be saved.
 * @param {ChatMessage} message
 * @param {object} options
 * @param {Actor|null} options.payer  Whose benefit it is: the roller, or an agent activating an error; null for the GC.
 *   An NPC pays from the GC's pool (module/actions/action-dice.js).
 * @param {number} options.count
 * @param {object|(() => Promise<object>)} options.change The change, or a function making it once the dice are spent.
 * @param {string|null} [options.goal] Pay with the payer's goal dice from this goal instead (p391).
 * @param {{spend: (count: number) => Promise<boolean>, refund: (count: number) => Promise<unknown>}|null} [options.reserve]
 *   Pay from a reserve of dice set aside for this card instead (registerDiceReserve), shaken's surcharge included (p344).
 * @returns {Promise<boolean>}
 */
async function spendOn(message, { payer, count, change, goal = null, reserve = null }) {
	const reserved = reserve ? (payer ? surchargedCost(payer, count) : count) : null;
	if (reserve && reserved === null) return false;
	const spent = reserve ? (await reserve.spend(reserved)) && reserved
		: goal ? await spendGoalDice(payer, goal, count)
			: payer ? await spendRollerDice(payer, count) : (await spendGcDice(count)) && count;
	if (spent === false) return false;
	let saved = false;
	try {
		saved = await recordCheckChange(message, typeof change === "function" ? await change() : change);
	} catch (error) {
		console.error(error);
	}
	if (saved) return true;
	warn("spycraft.check.changeRefused");
	if (reserve) await reserve.refund(spent);
	else if (goal) await refundGoalDice(payer, goal, spent);
	else await refundRollerDice(payer, spent);
	return false;
}

/**
 * Boost the roll with one of the roller's dice, which explodes (p63), or two
 * when an ability doubles them (p65). An NPC's boost comes from the GC's pool.
 * A check one of the roller's organization's turning points supports adds +2
 * to each die (p392). Goal dice may pay for a check their goal supports (p391).
 * @param {ChatMessage} message
 * @param {Actor} actor
 * @param {object|null} [reserve] Dice set aside for this card to pay with instead, as for spendOn.
 */
export async function boost(message, actor, reserve = null) {
	const state = cardState(message);
	const pick = reserve ? null : await choosePayment(actor, goalPayments(actor, cardGoalUse(state, "boost")));
	if (pick === undefined) return;
	const goal = pick?.goal ?? null;
	await spendOn(message, {
		payer: actor,
		count: 1,
		goal,
		reserve,
		change: async () => {
			// Related Interests add to each die boosting the check (p55); Calculating counts in rollBoost (p80).
			// The dice already on the card: only the lowest of them all counts as Calculating's value (F-291).
			const { roll, total, dice } = await rollBoost(actor, 1, {
				bonus: boostBonus(actor, state) + (state?.interestBoost ?? 0), perDie: state?.perDie ?? 1, die: reserve?.die
			}, state?.boostDice ?? []);
			await showDice(roll, message);
			if (!goal && !reserve && !state?.attack && roll.dice[0]?.results[0]?.result === 1
				&& actor.system.featEffects?.refundOnOne) {
				await refundRollerDice(actor, 1);
				ui.notifications.info(t("spycraft.featRules.dieBack", { name: actor.name }));
			}
			return { type: "boost", total, dice };
		}
	});
}

/**
 * The agent a player would spend their own dice from to activate someone
 * else's error: their assigned character, if it isn't the roller (p64). With walls read for sight, only an opponent
 * within that character's line of sight; either without a token on the same scene is left to the table (M138). Red
 * Herrings and a saboteur activate from anywhere, through errorActivatorsOf.
 * @param {Actor} roller
 * @param {User} [user=game.user]
 * @returns {Actor|null}
 */
function opposingAgent(roller, user = game.user) {
	const character = user.character;
	if (!(character?.type === "agent" && character !== roller && character.testUserPermission(user, "OWNER"))) return null;
	return seesToActivate(character, roller) ? character : null;
}

/**
 * Whether a character may activate an opponent's error from where they stand (p64; M138).
 * @param {Actor} activator
 * @param {Actor} roller
 * @returns {boolean}
 */
export function seesToActivate(activator, roller) {
	if (!readsMap("sight")) return true;
	const [from, to] = [actorToken(activator), actorToken(roller)];
	// Walls are read on the scene being viewed; tokens elsewhere are the table's call.
	if (!from || !to || from.parent !== to.parent || from.parent !== canvas?.scene) return true;
	return inSight(from, to);
}

/**
 * Ask the GM for the check's DC, or an attack's Defense (F-147).
 * @param {number|null} current
 * @param {{attack?: boolean}} [options]
 * @returns {Promise<number|null|undefined>} Undefined if cancelled; null clears it.
 */
async function askDc(current, { attack = false } = {}) {
	const title = t(attack ? "spycraft.attack.setDefense" : "spycraft.check.setDc");
	const data = await spycraftDialog.input({
		window: { title },
		content: `<div class="form-group"><label>${t(attack ? "spycraft.agent.defense" : "spycraft.check.dc")}</label>`
			+ `<div class="form-fields"><input type="number" name="dc" value="${current ?? ""}" step="1" autofocus></div></div>`,
		ok: { label: title, icon: "fa-solid fa-bullseye" },
		rejectClose: false
	});
	return data ? parseDc(data.dc) : undefined;
}

/**
 * Ask whether to take a cheaper critical success (Shill, p70; M106).
 * @param {string} title
 * @param {string} text
 * @returns {Promise<boolean>}
 */
const confirmCut = async (title, text) => Boolean(await spycraftDialog.confirm({
	window: { title }, content: `<p>${foundry.utils.escapeHTML(text)}</p>`, rejectClose: false
}));

/**
 * Activate a threat at a cheaper price (Shill, p70; M106): its use is spent first, and comes back if the card refuses.
 * @param {ChatMessage} message
 * @param {Actor} actor
 * @param {{ref: string}} cut
 * @param {number} dice
 * @returns {Promise<boolean>}
 */
async function spendThreatCut(message, actor, cut, dice) {
	const { actorRules, refundRuleUses, spendRuleUses } = await import("../actions/feat-rules.js");
	const rule = actorRules(actor).find((entry) => entry.ref === cut.ref);
	const spent = rule ? await spendRuleUses(actor, [rule]) : [];
	if (await spendOn(message, { payer: actor, count: dice, change: { type: "threat", dice, cut: cut.ref } })) return true;
	await refundRuleUses(actor, spent);
	return false;
}

/**
 * The action rules that take dice off activating an opponent's error (their `errorDiscount`: Jinx's 1, p192).
 * @param {object[]} rules An actor's rules (actorRules).
 * @returns {object[]}
 */
const discountRules = (rules) => rules.filter((rule) => rule.kind === "action" && wholeNumber(rule.errorDiscount) > 0);

/**
 * A rule that takes dice off activating an opponent's error when it isn't a critical failure, to no less than 0 (Jinx,
 * p192; M126: 1 die, a use a session for each Chance feat). Asked only when an agent holds a use, and spent before the
 * dice.
 * @param {Actor|null} payer The agent activating it.
 * @param {object} outcome The card's.
 * @returns {Promise<{discount: number, refund: () => Promise<void>}|null>}
 */
async function offerErrorDiscount(payer, outcome) {
	if (payer?.type !== "agent" || outcome.criticalFailure) return null;
	const { actorRules, refundRuleUses, spendRuleUses, usesLeftFor } = await import("../actions/feat-rules.js");
	const left = usesLeftFor(payer);
	const rule = discountRules(actorRules(payer)).find((entry) => !entry.uses || left(entry) > 0);
	if (!rule || !(await confirmCut(rule.name, t("spycraft.check.jinxAsk", { name: payer.name })))) return null;
	const spent = await spendRuleUses(payer, [rule]);
	if (rule.uses && !spent.length) return null;
	return { discount: wholeNumber(rule.errorDiscount), refund: () => refundRuleUses(payer, spent) };
}

/**
 * Activate a card's error with an agent's own dice, a rule's dice off offered (Jinx, p192): the dice asked from the
 * cost the discount leaves, and the use given back if the card refuses.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {Actor|null} payer
 * @param {{min?: number, max?: number, by: string, from: string, activator?: boolean}} options
 */
async function activateErrorWith(message, state, payer, { min: least = 0, max: most = Infinity, by, from, activator = false }) {
	const outcome = cardOutcome(state);
	const cut = await offerErrorDiscount(payer, outcome);
	const cost = outcome.criticalFailure ? 1 : Math.max(0, (state.errorCost ?? 1) - (cut?.discount ?? 0));
	const min = Math.max(least, cost);
	const max = Math.min(most, errorDiceLeft(state));
	// The price is said, as what raises it can't be seen on the card, naming the rules that raised it where the card keeps
	// them (Clean and Polished with a Possession, p199; F-145).
	const raisedBy = (state.errorCostBy ?? []).join(", ");
	const hint = outcome.criticalFailure ? undefined : t(raisedBy ? "spycraft.check.errorCostHintBy" : "spycraft.check.errorCostHint", { cost, names: raisedBy });
	const dice = min >= max ? max : await askDice({ title: t("spycraft.check.activateError"), min, max, hint });
	if (dice === null) {
		await cut?.refund();
		return;
	}
	// The GC's dice held apart are GC action dice, which may activate an NPC's opponent's error (p191, p400): offered
	// beside the pool when an entry holds them all.
	const gcHeld = payer ? [] : [...RESERVES].filter(([, reserve]) => reserve.gcErrors && reserve.payLabel).flatMap(([name, reserve]) => (reserve.available(state, null) ?? [])
		.filter((entry) => entry.count >= dice).map((entry) => ({
			action: `reserve.${name}.${entry.key}`, icon: "fa-solid fa-dice-d6", label: reserve.payLabel(state, entry.count, entry), reserve: reservePayment(state, { reserve, entry })
		})));
	const pick = gcHeld.length ? await choosePayment(null, gcHeld) : null;
	if (pick === undefined) {
		await cut?.refund();
		return;
	}
	const change = { type: "error", dice, by, from, ...(activator ? { activator: true } : {}), ...(cut ? { discount: cut.discount } : {}) };
	if (!(await spendOn(message, { payer, count: dice, reserve: pick?.reserve ?? null, change }))) await cut?.refund();
}

/**
 * Activate a card's error with the dice of a saboteur or code maker this user owns (M117): they pay, even away.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {Actor} roller
 * @param {string} uuid The activator's UUID.
 */
async function activateErrorAs(message, state, roller, uuid) {
	const entry = errorActivatorsOf(state, roller).find((each) => each.actor.uuid === uuid && each.actor.isOwner);
	const outcome = cardOutcome(state);
	if (!entry || !outcome.canActivateError) return warn("spycraft.check.changeRefused");
	return activateErrorWith(message, state, entry.actor, { min: entry.min, max: entry.max, by: entry.actor.name, from: entry.actor.uuid, activator: true });
}

/**
 * Handle one of the card's buttons.
 * @param {ChatMessage} message
 * @param {HTMLElement} button
 */
async function onAction(message, button) {
	const state = cardState(message);
	const actor = fromUuidSync(state?.actor);
	if (!state || !actor) return warn("spycraft.check.gone");
	const action = button.dataset.checkAction;
	switch (action) {
		case "boost":
			return boost(message, actor);
		case "threat": {
			const outcome = cardOutcome(state);
			// Shill: a successful cooperative Cha-based check's critical success may cost 1 die fewer, a use spent only
			// when it's taken (p70; M106).
			const offer = outcome.critical ? null : threatCutsLeft(state, outcome)[0] ?? null;
			const cut = offer && await confirmCut(offer.name, t("spycraft.check.threatCutAsk", { name: offer.name, cost: Math.max(0, state.threatCost - offer.value) })) ? offer : null;
			const dice = await askDice({ title: t("spycraft.check.activateThreat"), min: outcome.critical ? 1 : Math.max(0, state.threatCost - (cut?.value ?? 0)) });
			if (dice === null) return;
			if (cut) return spendThreatCut(message, actor, cut, dice);
			// Goal dice may pay for a critical success (p391), and so may a reserve that says so, such as dice held apart
			// from the pool (M85), when it holds them all.
			const reserved = reserveEntries(state, actor).filter((held) => held.reserve.payLabel && held.entry.count >= dice).map((held) => ({
				action: held.action, icon: "fa-solid fa-dice-d6", label: held.reserve.payLabel(state, held.entry.count, held.entry), reserve: reservePayment(state, held)
			}));
			const pick = await choosePayment(actor, [...goalPayments(actor, cardGoalUse(state, "threat")), ...reserved]);
			if (pick === undefined) return;
			await spendOn(message, { payer: actor, count: dice, goal: pick?.goal ?? null, reserve: pick?.reserve ?? null, change: { type: "threat", dice } });
			return;
		}
		case "error": {
			const opponent = game.user.isGM ? null : opposingAgent(actor);
			if (!game.user.isGM && !opponent) return warn("spycraft.check.noOpponent");
			return activateErrorWith(message, state, opponent, { by: opponent?.name ?? t("spycraft.dice.gc"), from: opponent?.uuid ?? "" });
		}
		case "dcBoost":
			return boostDc(message, actor);
		case "dc": {
			// The GC types the DC before an organization's Image, which the card adds (Table 6.20).
			// The campaign's shift goes on after, as in the roll dialog (p408–409), so the GC sees the DC as typed.
			const dc = await askDc(typedDc(state), { attack: Boolean(state.attack) });
			if (dc !== undefined && !(await commitCheckChange(message, { type: "dc", dc }))) warn("spycraft.check.changeRefused");
			return;
		}
		default: {
			// A saboteur or a code's maker activating the error with their own dice (M117).
			if (action?.startsWith("errorBy.")) return activateErrorAs(message, state, actor, action.slice("errorBy.".length));
			// A boost paid from dice set aside for this card, or held apart from the pool, with their own size.
			const held = action?.startsWith("reserve.") ? reserveEntries(state, actor).find((each) => each.action === action) : null;
			if (held) return boost(message, actor, reservePayment(state, held));
			return EXTRA_ACTIONS.get(action)?.run(message, state);
		}
	}
}

/**
 * The buttons this user may press on a card.
 * @param {object} state
 * @param {Actor} actor
 * @param {boolean} seesCard Whether this user sees the card, rather than a blind roll's "???".
 * @returns {{action: string, label: string, icon: string}[]}
 */
function controlsFor(state, actor, seesCard) {
	const actions = userActions(state, actor, seesCard);
	const controls = {
		boost: { icon: "fa-solid fa-dice", label: () => t("spycraft.check.boost", { die: rollerDice(actor).die }) },
		threat: {
			icon: "fa-solid fa-star",
			label: () => (cardOutcome(state).critical ? t("spycraft.check.moreCritical") : t("spycraft.check.activateThreat"))
		},
		error: {
			icon: "fa-solid fa-skull",
			label: () => (cardOutcome(state).criticalFailure ? t("spycraft.check.moreCriticalFailure") : t("spycraft.check.activateError"))
		},
		dc: { icon: "fa-solid fa-bullseye", label: () => (state.attack ? t("spycraft.attack.setDefense") : t("spycraft.check.setDc")) },
		dcBoost: {
			icon: "fa-solid fa-dice-d20",
			label: () => (state.attack
				? t("spycraft.dice.boostDefense", { die: rollerDice(attackTarget(state)).die })
				: t("spycraft.dice.boostDc", { die: GC_DICE.dc }))
		}
	};
	// Dice that only activate threats on this card (a favored weapon's, p199) offer no boost.
	const reserved = actions.includes("boost") ? reserveEntries(state, actor).filter(({ entry }) => !entry.threatOnly).map(({ action, reserve, entry }) => ({
		action, icon: "fa-solid fa-dice-d6", label: reserve.label(state, entry.count, entry)
	})) : [];
	// A saboteur's or code maker's own dice on the error, for whoever owns them (M117): an agent's, as their pool isn't the
	// GC's; an NPC's dice are the GC's, whose error button already spends them.
	const opponent = opposingAgent(actor);
	const activators = seesCard && cardOutcome(state).canActivateError
		? errorActivatorsOf(state, actor).filter((entry) => entry.actor.isOwner && entry.actor.type === "agent" && !(entry.actor === opponent && actions.includes("error")))
			.map((entry) => ({ action: `errorBy.${entry.actor.uuid}`, icon: "fa-solid fa-skull", label: entry.label })) : [];
	return [...actions.flatMap((action) => {
		const control = controls[action] ?? EXTRA_ACTIONS.get(action);
		if (control?.shown && !control.shown(state, actor)) return [];
		return control ? [{ action, icon: control.icon, label: control.label(state, actor) }] : [];
	}), ...activators, ...reserved];
}

/**
 * Add this user's buttons to a rendered card.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateCheckCard(message, html) {
	const state = cardState(message);
	if (!state) return;
	veilDefense(html);
	const actor = fromUuidSync(state.actor);
	if (!actor) return;
	const controls = controlsFor(state, actor, message.isContentVisible);
	if (controls.length) appendControls(html, controls, "checkAction", (button) => onAction(message, button));
	const extra = [...CONTROL_PROVIDERS].flatMap((provider) => provider(message, state) ?? []);
	if (extra.length) {
		appendControls(html, extra.map(({ action, icon, label }) => ({ action, icon, label })), "cardExtra",
			(button) => extra.find((entry) => entry.action === button.dataset.cardExtra)?.run());
	}
}

/** Called during init. */
export function registerCheckCard() {
	CONFIG.queries[CHANGE_QUERY] = onChangeQuery;
	Hooks.on("renderChatMessageHTML", activateCheckCard);
}
