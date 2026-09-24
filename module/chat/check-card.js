import {
	adjustGcDice,
	agentDice,
	askDice,
	refundAgentDice,
	rollActionDice,
	spendAgentDice,
	spendGcDice
} from "../actions/action-dice.js";
import { checkTitle, parseDc, signed, t, warn } from "../i18n.js";
import { PLAYER_CHANGES, allowedActions, cardModifiers, cardOutcome, changeCard } from "../rules/check-card.js";
import { formatRanges } from "../rules/checks.js";
import { SYSTEM_ID } from "../system-id.js";
import { appendControls, flagState, postCard, renderCard, showDice } from "./cards.js";

/**
 * The check card (p63–64, p98–99): the roll, its modifiers and cap, and
 * buttons to boost it, activate a threat, or activate an error. The state
 * lives in the message's `check` flag, so every client draws the same card and
 * each works out which buttons its user may press.
 */

/** Flag holding the card's state. */
const FLAG = "check";

/** GM query that records a change a user can't make to the message themself. */
const CHANGE_QUERY = `${SYSTEM_ID}.changeCheck`;

/**
 * @param {ChatMessage|undefined} message
 * @returns {object|null}
 */
export const cardState = (message) => flagState(message, FLAG);

/**
 * The card's heading: the skill and check, or a Knowledge check.
 * @param {object} state
 * @returns {string}
 */
function titleOf(state) {
	return state.knowledge ? t("spycraft.check.knowledge") : checkTitle(state.skill, state.check);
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
		dc: state.dc,
		success: outcome.success,
		threatRange: ranges.threat,
		errorRange: ranges.error,
		hailMary: state.hailMaryCost ? t("spycraft.check.hailMarySpent", { count: state.hailMaryCost }) : "",
		threat: outcome.threat && !outcome.critical,
		critical: outcome.critical,
		criticalDice: state.threatDice,
		error: outcome.error && !outcome.criticalFailure,
		criticalFailure: outcome.criticalFailure,
		errorDice: state.errorDice,
		errorBy: state.errorBy,
		triumph: outcome.triumph,
		untrained: state.untrained,
		pending: outcome.success === null
	});
}

/**
 * Post a new check card.
 * @param {Actor} actor
 * @param {object} state  See CardState in module/rules/check-card.js, plus labels.
 * @param {Roll|null} roll The d20, or null when taking 10 or 20.
 * @returns {Promise<ChatMessage>}
 */
export async function postCheckCard(actor, state, roll) {
	const hidden = state.mode !== "active";
	return postCard(actor, await renderCheckCard(state), {
		rolls: roll ? [roll] : [],
		mode: hidden ? "blind" : undefined,
		flags: { [FLAG]: state }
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
async function commit(message, change) {
	const update = await checkCardUpdate(message, change);
	if (!update) return false;
	await message.update(update);
	return true;
}

/**
 * Record a change, asking the active GM when this user doesn't own the message.
 * @param {ChatMessage} message
 * @param {object} change
 * @returns {Promise<boolean>}
 */
async function save(message, change) {
	if (message.isOwner) return commit(message, change);
	const gm = game.users.activeGM;
	if (!gm) {
		warn("spycraft.check.needsGM");
		return false;
	}
	return Boolean(await gm.query(CHANGE_QUERY, { messageId: message.id, change }));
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
	const actions = allowedActions(cardOutcome(state), {
		isGM: user.isGM,
		ownsRoller: actor.testUserPermission(user, "OWNER"),
		hasOpponent: Boolean(opponent),
		seesCard: !message.blind
	});
	if (!actions.includes(change.type)) return false;
	// Name whoever activated an error from the GM's side, not from what the player sent.
	return commit(message, change.type === "error" ? { ...change, by: opponent?.name ?? t("spycraft.dice.gc") } : change);
}

/**
 * Spend dice on a change and record it, handing the dice back if the card
 * refuses it (someone else got there first, say) or it can't be saved.
 * @param {ChatMessage} message
 * @param {object} options
 * @param {Actor|null} options.actor  Whose dice; null for the GC's.
 * @param {number} options.count
 * @param {object|(() => Promise<object>)} options.change The change, or a function making it once the dice are spent.
 * @returns {Promise<boolean>}
 */
async function spendOn(message, { actor, count, change }) {
	const spent = actor ? await spendAgentDice(actor, count) : await spendGcDice(count);
	if (!spent) return false;
	let saved = false;
	try {
		saved = await save(message, typeof change === "function" ? await change() : change);
	} catch (error) {
		console.error(error);
	}
	if (saved) return true;
	warn("spycraft.check.changeRefused");
	if (actor) await refundAgentDice(actor, count);
	else await adjustGcDice(count);
	return false;
}

/**
 * Boost the roll with one of the roller's dice, which explodes (p63), or two
 * when an ability doubles them (p65).
 * @param {ChatMessage} message
 * @param {Actor} actor
 */
async function boost(message, actor) {
	const { die, bonus } = agentDice(actor);
	await spendOn(message, {
		actor,
		count: 1,
		change: async () => {
			const roll = await rollActionDice({ count: 1, die, bonus, perDie: cardState(message)?.perDie ?? 1 });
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
	switch (button.dataset.checkAction) {
		case "boost":
			return boost(message, actor);
		case "threat": {
			const dice = await askDice({ title: t("spycraft.check.activateThreat"), min: state.threatDice ? 1 : state.threatCost });
			if (dice) await spendOn(message, { actor, count: dice, change: { type: "threat", dice } });
			return;
		}
		case "error": {
			const opponent = game.user.isGM ? null : opposingAgent(actor);
			if (!game.user.isGM && !opponent) return warn("spycraft.check.noOpponent");
			const dice = await askDice({ title: t("spycraft.check.activateError") });
			if (dice) await spendOn(message, { actor: opponent, count: dice, change: { type: "error", dice, by: opponent?.name ?? t("spycraft.dice.gc") } });
			return;
		}
		case "dc": {
			const dc = await askDc(state.dc);
			if (dc !== undefined && !(await commit(message, { type: "dc", dc }))) warn("spycraft.check.changeRefused");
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
	const actions = allowedActions(cardOutcome(state), {
		isGM: game.user.isGM,
		ownsRoller: actor.isOwner,
		hasOpponent: Boolean(opposingAgent(actor)),
		seesCard
	});
	const controls = {
		boost: { icon: "fa-solid fa-dice", label: () => t("spycraft.check.boost", { die: agentDice(actor).die }) },
		threat: {
			icon: "fa-solid fa-star",
			label: () => (state.threatDice ? t("spycraft.check.moreCritical") : t("spycraft.check.activateThreat"))
		},
		error: {
			icon: "fa-solid fa-skull",
			label: () => (state.errorDice ? t("spycraft.check.moreCriticalFailure") : t("spycraft.check.activateError"))
		},
		dc: { icon: "fa-solid fa-bullseye", label: () => t("spycraft.check.setDc") }
	};
	return actions.map((action) => ({ action, icon: controls[action].icon, label: controls[action].label() }));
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
