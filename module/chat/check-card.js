import {
	askDice,
	refundRollerDice,
	rollActionDice,
	rollerDice,
	spendGcDice,
	spendRollerDice
} from "../actions/action-dice.js";
import { boostBonus } from "../actions/membership.js";
import { checkTitle, parseDc, signed, t, warn } from "../i18n.js";
import { PLAYER_CHANGES, allowedActions, cardModifiers, cardOutcome, changeCard, errorDiceLeft } from "../rules/check-card.js";
import { formatRanges } from "../rules/checks.js";
import { criticalMissOptions, hitsFor, resolveAttack, strafeHits } from "../rules/combat.js";
import { askActiveGm } from "../queries.js";
import { SYSTEM_ID } from "../system-id.js";
import { appendControls, flagState, postCard, renderCard, showDice } from "./cards.js";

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
const FLAG = "check";

/** GM query that records a change a user can't make to the message themself. */
const CHANGE_QUERY = `${SYSTEM_ID}.changeCheck`;

/**
 * Buttons other modules add, by action name: the icon, a label and what to do.
 * @type {Map<string, {icon: string, label: (state: object) => string, run: (message: ChatMessage, state: object) => Promise<unknown>}>}
 */
const EXTRA_ACTIONS = new Map();

/**
 * Add a card button. `allowedActions` in module/rules/check-card.js decides
 * who sees it.
 * @param {string} action
 * @param {{icon: string, label: (state: object) => string, run: (message: ChatMessage, state: object) => Promise<unknown>}} control
 */
export function registerCardAction(action, control) {
	EXTRA_ACTIONS.set(action, control);
}

/**
 * @param {ChatMessage|undefined} message
 * @returns {object|null}
 */
export const cardState = (message) => flagState(message, FLAG);

/**
 * The card's heading: the skill and check, a Knowledge check, a save, an
 * Initiative check, or an attack.
 * @param {object} state
 * @returns {string}
 */
function titleOf(state) {
	if (state.knowledge) return t("spycraft.check.knowledge");
	if (state.save) return state.save.key === "damage" ? t("spycraft.save.damage") : t("spycraft.save.title", { save: t(`spycraft.saves.${state.save.key}`) });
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
		? strafeHits(outcome.result, attack.targets).map((entry, index) => ({
			hit: entry.hit,
			line: t(entry.hit ? "spycraft.attack.strafeHit" : "spycraft.attack.strafeMiss", { name: attack.targets[index].name, square: entry.square, dc: entry.dc })
		}))
		: null;
	const hits = strafed ? strafed.filter((entry) => entry.hit).length : outcome.success ? hitsFor({ margin: result.margin, ...attack }) : 0;
	const damage = attack.damage;
	return {
		action: t(`spycraft.attack.actions.${attack.action}`),
		trick: attack.trick && attack.trick !== "none" ? t(`spycraft.attack.tricks.${attack.trick}`) : "",
		volleys: attack.action === "autofire" ? t("spycraft.attack.volleysTag", { count: attack.volleys })
			: attack.action === "strafe" ? t("spycraft.attack.squaresTag", { count: attack.volleys }) : "",
		final: attack.finalFrom ? t(`spycraft.attack.finalFrom.${attack.finalFrom}`) : "",
		ammo: attack.ammoName ?? "",
		target: attack.target?.name ?? "",
		defense,
		cover: cover ? signed(cover) : "",
		strafed,
		hits: hits > 1 || strafed || attack.action === "autofire" || attack.trick === "burst" ? t("spycraft.attack.hits", { count: hits }) : "",
		reminders: (attack.reminders ?? []).map((key) => t(`spycraft.ammo.reminders.${key}`)),
		coverHit: result.coverHit,
		damage: damage?.formula ? t("spycraft.attack.damageLine", {
			formula: damage.formula,
			types: damage.types.map((type) => t(`spycraft.damageTypes.${type}`)).join(", "),
			ap: damage.ap ? ` (AP ${damage.ap})` : ""
		}) : "",
		misses: outcome.criticalFailure
			? criticalMissOptions(attack.kind, state.errorDice, state.error, state.errorCost ?? 1)
				.map((row) => t(`spycraft.attack.criticalMisses.${row.key}`))
			: [],
		shots: !attack.shots ? ""
			: attack.ammo ? t("spycraft.attack.shotsLeft", { count: attack.shots, left: attack.ammo.left, capacity: attack.ammo.capacity })
				: t("spycraft.attack.shots", { count: attack.shots })
	};
}

/**
 * The card's HTML for a state.
 * @param {object} state
 * @returns {Promise<string>}
 */
function renderCheckCard(state) {
	const outcome = cardOutcome(state);
	const ranges = formatRanges(state);
	const modifiers = cardModifiers(state).modifiers.map((modifier) => ({
		label: modifier.skill
			? t("spycraft.check.modifiers.synergyFrom", { skill: t(`spycraft.skills.${modifier.skill}`) })
			: t(`spycraft.check.modifiers.${modifier.label}`),
		value: signed(modifier.value),
		type: modifier.type ? t(`spycraft.check.types.${modifier.type}`) : "",
		applied: modifier.applied
	}));
	return renderCard("check-card", {
		title: titleOf(state),
		attribute: state.attribute ? t(`spycraft.attributesAbbr.${state.attribute}`) : "",
		mode: state.mode === "active" ? "" : t(`spycraft.check.modes.${state.mode}`),
		focus: state.focus,
		role: state.group ? t(`spycraft.group.roles.${state.group.role}`) : "",
		doubled: (state.perDie ?? 1) > 1,
		ruined: outcome.ruined,
		natural: state.take ? t("spycraft.check.took", { take: state.take }) : state.natural,
		bonus: signed(outcome.bonus),
		modifiers,
		boosts: state.boosts.map((value) => signed(value)),
		cap: state.cap,
		capped: outcome.capped,
		result: outcome.result,
		// A Strafe shows each target's Defense instead of one (p363).
		dc: state.attack?.targets?.length ? null : state.dc,
		dcLabel: state.attack ? "spycraft.attack.defenseOutcome" : "spycraft.check.success",
		failLabel: state.attack ? "spycraft.attack.missOutcome" : "spycraft.check.failure",
		success: outcome.success,
		// Saves and Initiative checks have no ranges to show.
		showRanges: !state.noCriticals,
		threatRange: ranges.threat,
		errorRange: ranges.error,
		hailMary: state.hailMaryCost ? t("spycraft.check.hailMarySpent", { count: state.hailMaryCost }) : "",
		threat: outcome.threat && !outcome.critical,
		critical: outcome.critical,
		criticalDice: outcome.criticalDice,
		error: outcome.error && !outcome.criticalFailure,
		criticalFailure: outcome.criticalFailure,
		errorDice: state.errorDice,
		errorBy: state.errorBy,
		triumph: outcome.triumph,
		untrained: state.untrained,
		pending: outcome.success === null,
		reason: state.save?.reason ?? "",
		consequence: state.save?.consequence ? t(`spycraft.save.consequences.${state.save.consequence.type}`) : "",
		applied: Boolean(state.save?.applied),
		attack: attackContext(state, outcome)
	});
}

/**
 * Post a new check card.
 * @param {Actor} actor
 * @param {object} state  See CardState in module/rules/check-card.js, plus labels. A new card has no
 *   boosts or dice spent yet, so those are filled in here.
 * @param {Roll|null} roll The d20, or null when taking 10 or 20.
 * @param {object} [options]
 * @param {string} [options.messageMode] A message mode to use instead of the check's own.
 * @returns {Promise<ChatMessage>}
 */
export async function postCheckCard(actor, state, roll, { messageMode } = {}) {
	const card = { ...state, boosts: [], threatDice: 0, errorDice: 0 };
	const hidden = card.mode !== "active";
	return postCard(actor, await renderCheckCard(card), {
		rolls: roll ? [roll] : [],
		mode: messageMode ?? (hidden ? "blind" : undefined),
		flags: { [FLAG]: card }
	});
}

/**
 * The update that applies a change to a card, for batching with others.
 * @param {ChatMessage} message
 * @param {object} change
 * @returns {Promise<object|null>} Null if the card no longer allows it.
 */
export async function checkCardUpdate(message, change) {
	const state = changeCard(cardState(message), change);
	if (!state) return null;
	return { _id: message.id, content: await renderCheckCard(state), [`flags.${SYSTEM_ID}.${FLAG}`]: state };
}

/**
 * Apply a change to the message this user may update.
 * @param {ChatMessage} message
 * @param {object} change
 * @returns {Promise<boolean>} False if the card no longer allows it.
 */
export async function commitCheckChange(message, change) {
	const update = await checkCardUpdate(message, change);
	if (!update) return false;
	await message.update(update);
	return true;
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
	if (!PLAYER_CHANGES.includes(change?.type)) return false;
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
	if (!actions.includes(change.type)) return false;
	// Name whoever activated an error from the GM's side, not from what the player sent.
	return commitCheckChange(message, change.type === "error" ? { ...change, by: opponent?.name ?? t("spycraft.dice.gc") } : change);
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
 * @returns {Promise<boolean>}
 */
async function spendOn(message, { payer, count, change }) {
	const spent = payer ? await spendRollerDice(payer, count) : (await spendGcDice(count)) && count;
	if (spent === false) return false;
	let saved = false;
	try {
		saved = await recordCheckChange(message, typeof change === "function" ? await change() : change);
	} catch (error) {
		console.error(error);
	}
	if (saved) return true;
	warn("spycraft.check.changeRefused");
	await refundRollerDice(payer, spent);
	return false;
}

/**
 * Boost the roll with one of the roller's dice, which explodes (p63), or two
 * when an ability doubles them (p65). An NPC's boost comes from the GC's pool.
 * A check one of the roller's organization's turning points supports adds +2
 * to each die (p392).
 * @param {ChatMessage} message
 * @param {Actor} actor
 */
async function boost(message, actor) {
	const { die, bonus, dramatic, explode } = rollerDice(actor);
	const state = cardState(message);
	await spendOn(message, {
		payer: actor,
		count: 1,
		change: async () => {
			const roll = await rollActionDice({
				count: 1, die, bonus: bonus + boostBonus(actor, state), dramatic, explode, perDie: state?.perDie ?? 1
			});
			await showDice(roll, message);
			return { type: "boost", total: roll.total };
		}
	});
}

/**
 * The agent a player would spend their own dice from to activate someone
 * else's error: their assigned character, if it isn't the roller (p64).
 * @param {Actor} roller
 * @param {User} [user=game.user]
 * @returns {Actor|null}
 */
function opposingAgent(roller, user = game.user) {
	const character = user.character;
	return character?.type === "agent" && character !== roller && character.testUserPermission(user, "OWNER") ? character : null;
}

/**
 * Ask the GM for the check's DC.
 * @param {number|null} current
 * @returns {Promise<number|null|undefined>} Undefined if cancelled; null clears it.
 */
async function askDc(current) {
	const data = await foundry.applications.api.DialogV2.input({
		window: { title: t("spycraft.check.setDc") },
		content: `<div class="form-group"><label>${t("spycraft.check.dc")}</label>`
			+ `<div class="form-fields"><input type="number" name="dc" value="${current ?? ""}" step="1" autofocus></div></div>`,
		ok: { label: t("spycraft.check.setDc"), icon: "fa-solid fa-bullseye" },
		rejectClose: false
	});
	return data ? parseDc(data.dc) : undefined;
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
			const dice = await askDice({ title: t("spycraft.check.activateThreat"), min: outcome.critical ? 1 : state.threatCost });
			if (dice !== null) await spendOn(message, { payer: actor, count: dice, change: { type: "threat", dice } });
			return;
		}
		case "error": {
			const opponent = game.user.isGM ? null : opposingAgent(actor);
			if (!game.user.isGM && !opponent) return warn("spycraft.check.noOpponent");
			const outcome = cardOutcome(state);
			const dice = await askDice({ title: t("spycraft.check.activateError"), min: outcome.criticalFailure ? 1 : state.errorCost ?? 1, max: errorDiceLeft(state) });
			if (dice !== null) await spendOn(message, { payer: opponent, count: dice, change: { type: "error", dice, by: opponent?.name ?? t("spycraft.dice.gc") } });
			return;
		}
		case "dc": {
			const dc = await askDc(state.dc);
			if (dc !== undefined && !(await commitCheckChange(message, { type: "dc", dc }))) warn("spycraft.check.changeRefused");
			return;
		}
		default:
			return EXTRA_ACTIONS.get(action)?.run(message, state);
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
	const actions = cardActions(state, {
		isGM: game.user.isGM,
		ownsRoller: actor.isOwner,
		hasOpponent: Boolean(opposingAgent(actor)),
		seesCard
	});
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
		dc: { icon: "fa-solid fa-bullseye", label: () => (state.attack ? t("spycraft.attack.setDefense") : t("spycraft.check.setDc")) }
	};
	return actions.flatMap((action) => {
		const control = controls[action] ?? EXTRA_ACTIONS.get(action);
		return control ? [{ action, icon: control.icon, label: control.label(state) }] : [];
	});
}

/**
 * Add this user's buttons to a rendered card.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateCheckCard(message, html) {
	const state = cardState(message);
	if (!state) return;
	const actor = fromUuidSync(state.actor);
	if (!actor) return;
	const controls = controlsFor(state, actor, message.isContentVisible);
	if (controls.length) appendControls(html, controls, "checkAction", (button) => onAction(message, button));
}

/** Called during init. */
export function registerCheckCard() {
	CONFIG.queries[CHANGE_QUERY] = onChangeQuery;
	Hooks.on("renderChatMessageHTML", activateCheckCard);
}
