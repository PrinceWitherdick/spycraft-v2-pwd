import { postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import {
	DEFENSE_BOOST, GC_DICE, GC_GAINS, actionDiceFormula, adjustedThreatLevel, defaultThreatLevel, gcSessionDice, sessionDice
} from "../rules/action-dice.js";
import { calculatedGain, dieTotals } from "../rules/check-feats.js";
import { addExtra, fleetingTaken, fortuneDice, gainedDice, refundFleeting } from "../rules/bonus-dice.js";
import { actionDice as careerDice } from "../rules/core-tables.js";
import { DOPPELGANGER_FLAG, isDoppelgangerCopy } from "../rules/doppelganger.js";
import { isTutorialMade, playsTutorialAgent } from "../rules/tutorial-run.js";
import { onceAtATime } from "../queries.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { dramaticScene } from "./dramatic.js";
import { gainPoolDice } from "./bonus-dice.js";
import { askNumber } from "./check.js";
import { addStatus } from "./conditions.js";
import { addFluid, inCombat } from "./initiative.js";
import { holdersOf } from "./team-rules.js";
import { spycraftDialog } from "../dialogs.js";

/**
 * Spending, refunding and handing out action dice (p63–65, p399–400). An
 * agent's pool is `system.actionDice.value`; the GC's is a world setting.
 */

/**
 * @param {Actor} actor
 * @returns {{value: number, die: number, bonus: number}} Dice left, their size, and the bonus to each.
 */
export function agentDice(actor) {
	const dice = actor.system.actionDice;
	return { value: dice.value, die: dice.die, bonus: dice.insight, explode: dice.explode ?? "max" };
}

/**
 * Whether this user may change an agent's dice, warning if not.
 * @param {Actor} actor
 * @returns {boolean}
 */
export function ownsDice(actor) {
	if (actor?.isOwner) return true;
	warn("spycraft.dice.notOwner", { name: actor?.name ?? "" });
	return false;
}

/**
 * Whether this user may spend dice from an agent's pool, warning if not.
 * @param {Actor} actor
 * @param {number} count
 * @returns {boolean}
 */
export function canSpendAgentDice(actor, count) {
	if (count <= 0) return true;
	if (!ownsDice(actor)) return false;
	const { value } = agentDice(actor);
	if (value < count) {
		warn("spycraft.dice.notEnough", { name: actor.name, count, value });
		return false;
	}
	return true;
}

/**
 * Take dice from an agent's pool, warning if there aren't enough.
 * @param {Actor} actor
 * @param {number} count
 * @returns {Promise<boolean>} Whether they were spent.
 */
export async function spendAgentDice(actor, count) {
	const update = agentDiceUpdate(actor, count);
	if (update === false) return false;
	if (Object.keys(update).length) await actor.update(update);
	return true;
}

/**
 * The update that takes dice from an agent's pool, warning and giving false if there aren't enough. It counts as the
 * agent's latest spend, for a refund, so the caller sends it.
 * @param {Actor} actor
 * @param {number} count
 * @returns {object|false} Empty when nothing is spent.
 */
function agentDiceUpdate(actor, count) {
	if (!canSpendAgentDice(actor, count)) return false;
	if (count <= 0) return {};
	const update = payAgentDice(actor, count);
	lastSpends.set(actor.uuid, {
		spent: count, taken: fleetingTaken(storedFleeting(actor), count), after: update["system.actionDice.value"]
	});
	return update;
}

/**
 * Each agent's latest spend on this client, by uuid: how many dice it took, which of them were fleeting
 * (module/rules/bonus-dice.js), and the pool it left, so a refund hands a fight's or a scene's dice back as they were.
 * @type {Map<string, {spent: number, taken: object[], after: number}>}
 */
const lastSpends = new Map();

/**
 * @param {Actor} actor An agent.
 * @returns {object[]} Their pool's fleeting dice, as stored.
 */
const storedFleeting = (actor) => actor._source?.system?.actionDice?.fleeting ?? actor.system.actionDice.fleeting ?? [];

/**
 * The update that takes dice from an agent's pool and adds them to the dice
 * spent this session, which the record sheet tallies (p501). A negative count
 * hands spent dice back.
 * @param {Actor} actor
 * @param {number} count
 * @returns {object}
 */
function payAgentDice(actor, count) {
	const { value, spent } = actor.system.actionDice;
	return { "system.actionDice.value": Math.max(0, value - count), "system.actionDice.spent": Math.max(0, spent + count) };
}

/**
 * Change an agent's pool by an amount, never below 0. Neither a gain nor a GC's
 * correction counts as spending.
 * @param {Actor} actor
 * @param {number} change
 */
export async function adjustAgentDice(actor, change) {
	await actor.update({ "system.actionDice.value": Math.max(0, agentDice(actor).value + change) });
}

/**
 * Whose dice a roller spends: an animal partner has none of its own, and spends its holder's (p203; M96); a
 * Doppelganger's copy of an NPC is the Faceman playing a persona, so it spends the Faceman's, not the GC's (p37; M147).
 * An agent's copy shares the Faceman's pool already (module/actions/doppelganger.js mirrorDice). Anyone else spends
 * their own, or the GC's.
 * @param {Actor|null|undefined} actor
 * @returns {Actor|null|undefined}
 */
export function diceHolder(actor) {
	const copyOf = actor?.type === "agent" ? "" : actor?.getFlag?.(SYSTEM_ID, DOPPELGANGER_FLAG)?.of;
	if (copyOf) {
		const faceman = fromUuidSync(copyOf);
		if (faceman?.type === "agent") return faceman;
	}
	const id = actor?.type === "npc" ? actor.system?.partner : "";
	const holder = id ? game.actors?.get(id) : null;
	return holder?.type === "agent" ? holder : actor;
}

/**
 * Whether a character is played as a player's: one a player owns, or the tutorial's agent, whom the reader plays from the
 * GC's seat with no player in the world (M214).
 * @param {Actor|null|undefined} actor
 * @returns {boolean}
 */
export const playedByPlayer = (actor) => Boolean(actor?.hasPlayerOwner) || playsTutorialAgent(actor?.flags?.[SYSTEM_ID]);

/**
 * Whether the GC runs a character, so that what the rules have the GC spend for them comes from the GC's pool: an NPC,
 * or a 'full' special NPC built as an agent no player owns (p454). An animal partner goes with its holder (p203; M96;
 * diceHolder). A roller's own benefits still pay through spendRollerDice, which spends such an agent's own pool.
 * @param {Actor|null|undefined} actor
 * @returns {boolean}
 */
export function gcRuns(actor) {
	const holder = diceHolder(actor);
	return holder?.type === "npc" || (holder?.type === "agent" && !playedByPlayer(holder));
}

/**
 * The dice a roller spends on their own rolls: an agent's pool, or the GC's
 * for an NPC, rolled as its type and qualities decide (p453–454). GC dice explode on a 1
 * too in a dramatic scene (p426).
 * @param {Actor} actor
 * @returns {{value: number, die: number, bonus: number, gc: boolean, dramatic: boolean, explode: string}}
 */
export function rollerDice(actor) {
	const holder = diceHolder(actor);
	if (holder?.type === "agent") return { ...agentDice(holder), gc: false, dramatic: false };
	const die = actor?.system?.gcDie ?? GC_DICE.standard;
	// The round a Tactician made their critical moment counts the other way (Seize the Moment, p84; M107).
	return { value: gcDice(), die, bonus: 0, gc: true, dramatic: dramaticScene(), explode: "max" };
}

/**
 * Roll a roller's own action dice (rollerDice): their size, their action die bonus to each (Daring's insight, p21), how
 * they explode, and the GC's lowest face too in a dramatic scene (p426).
 * @param {Actor} actor
 * @param {number} count
 * @param {object} [options]
 * @param {number} [options.bonus=0]  More to add to each die besides the roller's own bonus, such as an Interest's (p55).
 * @param {number} [options.perDie=1] 2 when an ability doubles the dice (p65).
 * @param {number} [options.die]      A die held apart from the pool, of its own size (module/actions/bonus-dice.js).
 * @returns {Promise<Roll>}
 */
export function rollRollerDice(actor, count, { bonus = 0, perDie = 1, die } = {}) {
	const own = rollerDice(actor);
	return rollActionDice({ count, die: die ?? own.die, bonus: own.bonus + bonus, perDie, dramatic: own.dramatic, explode: own.explode });
}

/**
 * Roll a roller's own action dice to boost a check or save result or a damage roll (p63), with the lowest die counted
 * as Calculating's Intelligence modifier when that's more (p80). Calculating names only those three boosts, so other
 * rolls of the dice (Defense, healing, a Refresh) roll with rollRollerDice.
 * @param {Actor} actor
 * @param {number} count
 * @param {object} [options] As for rollRollerDice.
 * @param {number[]} [before=[]] The dice already boosting the same roll, of which with these only the lowest counts as
 *   Calculating's value (F-291).
 * @returns {Promise<{roll: Roll, total: number, dice: number[]}>} The roll, what it adds, and each die it shows.
 */
export async function rollBoost(actor, count, options, before = []) {
	const roll = await rollRollerDice(actor, count, options);
	const results = roll.dice[0]?.results;
	return { roll, total: roll.total + calculatedGain(results, actor.system?.featEffects?.lowDieValue, before), dice: dieTotals(results) };
}

/**
 * Extra dice shaken II and III add to any action die benefit; shaken IV
 * allows none (p344).
 * @param {Actor} actor
 * @returns {number} Infinity when no dice may be spent.
 */
export function diceSurcharge(actor) {
	return actor?.system?.conditionEffects?.diceSurcharge ?? 0;
}

/**
 * What a benefit costs a roller in dice once shaken has its say, warning if
 * shaken IV forbids it.
 * @param {Actor} actor
 * @param {number} count Dice the benefit needs.
 * @returns {number|null} Null when no dice may be spent.
 */
export function surchargedCost(actor, count) {
	// Undermine strips a Taunt's loser of action dice for a while (p207).
	if (count > 0 && actor?.system?.conditionEffects?.noDice) {
		warn("spycraft.dice.underminedNoDice", { name: actor.name });
		return null;
	}
	const surcharge = count > 0 ? diceSurcharge(actor) : 0;
	if (surcharge === Infinity) {
		warn("spycraft.dice.shakenNoDice", { name: actor.name });
		return null;
	}
	return count + surcharge;
}

/**
 * Spend dice for a roller's benefit (a boost, a critical, a Hail Mary), from
 * their own pool or the GC's, with any shaken surcharge.
 * @param {Actor} actor
 * @param {number} count Dice the benefit needs.
 * @returns {Promise<number|false>} Dice actually spent, or false.
 */
export async function spendRollerDice(actor, count) {
	const spent = await spendRollerDiceWith(actor, count);
	if (!spent) return false;
	if (Object.keys(spent.update).length) await actor.update(spent.update);
	return spent.total;
}

/**
 * Spend dice as spendRollerDice does, except that dice from the roller's own pool are left for the caller to take, in
 * the update it gives back, with the roll's other changes to the roller (module/actions/check.js). Anyone else's pool,
 * an animal partner's holder's or the GC's, is spent now.
 * @param {Actor} actor
 * @param {number} count Dice the benefit needs.
 * @returns {Promise<{total: number, update: object}|false>} The dice spent with any surcharge, and the update still to
 *   send to the roller (empty when there's none); false when none may be spent.
 */
export async function spendRollerDiceWith(actor, count) {
	const total = surchargedCost(actor, count);
	if (total === null) return false;
	const holder = diceHolder(actor);
	if (holder?.type !== "agent") return (await spendGcDice(total)) ? { total, update: {} } : false;
	if (holder !== actor) return (await spendAgentDice(holder, total)) ? { total, update: {} } : false;
	const update = agentDiceUpdate(holder, total);
	return update === false ? false : { total, update };
}

/**
 * Add dice to a roller's pool: an agent's own, or the GC's for an NPC or no one. An agent's gain is 2 d6 for each die
 * past a d12 (Fortune Favors the Bold, p191), and may go at a fight's or a scene's end (module/actions/bonus-dice.js).
 * @param {Actor|null} actor
 * @param {number} count
 * @param {object} [options]
 * @param {"combat"|"scene"|"session"} [options.lasts="session"] When an agent's gained dice go.
 * @param {string} [options.source=""] The ability that gave them, which the agent's sheet names.
 */
export async function giveRollerDice(actor, count, { lasts = "session", source = "" } = {}) {
	const holder = diceHolder(actor);
	if (holder?.type === "agent") await gainPoolDice(holder, count, { lasts, source });
	else await adjustGcDice(count);
}

/**
 * Hand back dice spent with spendRollerDice.
 * @param {Actor|null} actor
 * @param {number} count
 */
export async function refundRollerDice(actor, count) {
	if (count <= 0) return;
	actor = diceHolder(actor);
	if (actor?.type !== "agent") return adjustGcDice(count);
	const spend = lastSpends.get(actor.uuid);
	lastSpends.delete(actor.uuid);
	const update = payAgentDice(actor, -count);
	// Only the latest spend, while the pool is as it left it, is known to be the one refunded.
	if (spend?.taken.length && spend.after === actor.system.actionDice.value) update["system.actionDice.fleeting"] = refundFleeting(storedFleeting(actor), spend, count);
	await actor.update(update);
}

/**
 * Ask how many action dice to spend.
 * @param {object} options
 * @param {string} options.title
 * @param {number} [options.min=1]
 * @param {number} [options.max]    The most that may be spent, if there's a limit.
 * @param {string} [options.hint]    A line of explanation above the input.
 * @param {{label: string, icon: string}} [options.ok]
 * @returns {Promise<number|null>} Null if cancelled or not a whole number from `min` to `max`.
 */
export async function askDice({ title, min = 1, max = Infinity, hint, ok = { label: t("spycraft.check.spend"), icon: "fa-solid fa-dice" } }) {
	const dice = await askNumber({ title, label: t("spycraft.check.diceToSpend"), hint, value: min, min, max, ok });
	// Too few or too many is said, not passed over (F-145): an error's price, a pool's limit.
	if (Number.isInteger(dice) && dice < min) warn("spycraft.check.diceTooFew", { min });
	else if (Number.isInteger(dice) && dice > max) warn("spycraft.check.diceTooMany", { max });
	return Number.isInteger(dice) && dice >= min && dice <= max ? dice : null;
}

/** The payment choice for the roller's own pool. */
const POOL = "pool";

/**
 * Ask what pays for a benefit when the roller has more than their pool to pay with: goal dice (p391;
 * module/actions/membership.js goalPayments), or dice held apart for some checks (module/chat/check-card.js's reserves,
 * such as M85's dice of another size). Every way to pay is offered at once.
 * @template {{action: string, label: string, icon: string}} T
 * @param {Actor} actor
 * @param {T[]} options The ways to pay besides the pool, each with an action unlike "pool" and anything its caller needs.
 * @returns {Promise<T|null|undefined>} The option chosen, null for the pool, undefined if cancelled.
 */
export async function choosePayment(actor, options) {
	if (!options.length) return null;
	const choice = await spycraftDialog.wait({
		window: { title: t("spycraft.dice.payTitle"), icon: "fa-solid fa-dice" },
		content: `<p>${t("spycraft.dice.payHint")}</p>`,
		buttons: [
			{ action: POOL, label: t("spycraft.dice.payPool", { die: rollerDice(actor).die }), icon: "fa-solid fa-dice", default: true },
			...options.map(({ action, label, icon }) => ({ action, label, icon }))
		],
		rejectClose: false
	});
	if (!choice) return undefined;
	return choice === POOL ? null : options.find((option) => option.action === choice) ?? undefined;
}

/** @returns {number} The GC's dice left this session. */
export const gcDice = () => getSetting(SETTINGS.gcActionDice);

/**
 * Take dice from the GC's pool. GM only.
 * @param {number} count
 * @returns {Promise<boolean>}
 */
export async function spendGcDice(count) {
	if (!game.user.isGM) return false;
	const value = gcDice();
	if (value < count) {
		warn("spycraft.dice.gcNotEnough", { count, value });
		return false;
	}
	await setSetting(SETTINGS.gcActionDice, value - count);
	return true;
}

/**
 * Change the GC's pool by an amount. GM only.
 * @param {number} change
 */
export async function adjustGcDice(change) {
	if (game.user.isGM) await setSetting(SETTINGS.gcActionDice, Math.max(0, gcDice() + change));
}

/**
 * Roll spent action dice, exploding (p63).
 * @param {object} options
 * @param {number} options.count
 * @param {number} options.die
 * @param {number} [options.bonus=0]
 * @param {number} [options.perDie=1]       2 when an ability doubles the dice (p65).
 * @param {boolean} [options.dramatic=false] GC dice in a dramatic scene (p426).
 * @param {string} [options.explode="max"] An agent's dice under bleak or spirited (p408, p410).
 * @returns {Promise<Roll>}
 */
export function rollActionDice({ count, die, bonus = 0, perDie = 1, dramatic = false, explode = "max" }) {
	return new Roll(actionDiceFormula({ count, die, bonus, perDie, dramatic, explode })).evaluate();
}

/**
 * The mission's Threat Level (p425): the team's default moved by the GC's adjustment (Table 7.5), unless a test or
 * macro has fixed it.
 * @param {Actor[]} agents The team.
 * @returns {{value: number, default: number, adjustment: number, fixed: boolean}} The adjustment is the value less the
 *   default, a fixed level's included.
 */
export function missionThreatLevel(agents) {
	const fallback = defaultThreatLevel(teamLevels(agents));
	const fixed = getSetting(SETTINGS.threatLevel);
	const value = fixed || adjustedThreatLevel(fallback, getSetting(SETTINGS.threatAdjustment));
	return { value, default: fallback, adjustment: value - fallback, fixed: Boolean(fixed) };
}

/**
 * Whether an agent is one of the player characters the team's numbers count: the default Threat Level, the session's
 * dice and the GC's dice for each character (p63, p399, p425). A personal lieutenant is a special character, not one of
 * them (p206; M96).
 * @param {Actor} actor An agent.
 * @returns {boolean}
 */
export const countsAsPlayerCharacter = (actor) => !actor.system.lieutenant;

/**
 * The Career Levels of the agents among these that count as the team's player characters (countsAsPlayerCharacter).
 * @param {Actor[]} agents
 * @returns {number[]}
 */
export const teamLevels = (agents) => agents.filter(countsAsPlayerCharacter).map((actor) => actor.system.careerLevel);

/**
 * The dice an agent's pool starts a session with, before Improved Fortune and other rules' changes (p63): a pool with a
 * ceiling its fixed count (a personal lieutenant's 1 die, p206; M96), otherwise their Career Level's, 2 d6 each past a
 * d12 (Fortune Favors the Bold, p191).
 * @param {{count: number, max?: number, perGain?: number}} own The agent's `system.actionDice`.
 * @param {number} threatLevel
 * @param {number[]} teamLevels The Career Levels of the agents countsAsPlayerCharacter counts.
 * @returns {number}
 */
export function startingDice(own, threatLevel, teamLevels) {
	if (Number.isFinite(own.max)) return own.count;
	return sessionDice({ count: own.count, threatLevel, teamLevels }) * (own.perGain ?? 1);
}

/**
 * Whether an actor is an agent a player plays in the campaign, as the tutorial's never is (M214). A Doppelganger copy is
 * one: the Faceman replaces their own sheet with it while the portrayal lasts (p37), and is on the team still. For
 * counting the team, where that would be the Faceman twice, there's playerAgents.
 * @param {Actor|null|undefined} actor
 * @returns {boolean}
 */
export const playedInCampaign = (actor) => actor?.type === "agent" && actor.hasPlayerOwner && !isTutorialMade(actor.flags?.[SYSTEM_ID]);

/**
 * Whether an actor is an agent of the team, which a Doppelganger copy is not: it's the Faceman's portrayal (p37; M147).
 * Nor is the tutorial's, which never moves a campaign's Threat Level or takes a share of its dice (M214).
 * @param {Actor} actor
 * @returns {boolean}
 */
const teamAgent = (actor) => actor.type === "agent" && !isDoppelgangerCopy(actor.flags?.[SYSTEM_ID]) && !isTutorialMade(actor.flags?.[SYSTEM_ID]);

/** @returns {Actor[]} Every agent a player owns, logged in or not: the team. */
export const playerAgents = () => game.actors.filter((actor) => teamAgent(actor) && actor.hasPlayerOwner);

/** @returns {Actor[]} The agents owned by players who are logged in. */
export function activeAgents() {
	return game.actors.filter((actor) => teamAgent(actor)
		&& game.users.some((user) => user.active && !user.isGM && actor.testUserPermission(user, "OWNER")));
}

/**
 * The team at the table: the agents of the players logged in, or every player's agent when no player is (the GC
 * setting up alone). The Intel Phase counts its ready agents and its bundle's votes among these, so an absent
 * player's agent holds nothing up.
 * @returns {Actor[]}
 */
export function teamInPlay() {
	const present = activeAgents();
	return present.length ? present : playerAgents();
}

/**
 * Start a session (p63, p399): every agent in play gets their Career Level's
 * dice, plus 1 per 2 points the Threat Level is above the team's average
 * level; unspent dice from last time are gone; and the GC gets 1 per agent
 * plus 2 per point of Caliber. Organizations may grant goal dice again
 * (p391). GM only.
 * @param {Actor[]} agents
 */
export async function startSession(agents) {
	if (!game.user.isGM) return;
	const threatLevel = missionThreatLevel(agents).value;
	const levels = teamLevels(agents);
	// Each Pointman's Improved Fortune adds to every teammate's dice, of the die the Pointman's career level sets, 3 at
	// most in all (p43). A die the teammate's pool is gains as one of it; another size is held apart for the session.
	const fortune = fortuneDice(holdersOf(agents, "teamStartingDice").map(({ actor, value }) => ({
		count: Number(value) || 0, die: careerDice(actor.system.careerLevel).die
	})));
	const fortuneSource = t("spycraft.bonusDice.fortuneSource");
	const caliber = getSetting(SETTINGS.missionCaliber);
	// What other rules do as the session starts (registerSessionStart), each read once for every agent.
	const parts = SESSION_PARTS.map((part) => ({ part, state: part.prepare?.(agents, { caliber }) }));
	const fortuneCount = fortune.reduce((sum, gain) => sum + gain.count, 0);
	await Actor.implementation.updateDocuments(agents.map((actor) => {
		const own = actor.system.actionDice;
		const fresh = {
			_id: actor.id,
			"system.actionDice.spent": 0,
			// Last session's dice are gone, and with them any that would have gone sooner (module/actions/bonus-dice.js).
			"system.actionDice.fleeting": [],
			// Interest bonuses are counted per session (p55).
			"system.interestUses": 0
		};
		// A pool with a ceiling starts at its fixed count, and nothing else: a personal lieutenant's 1 die (p206; M96).
		if (Number.isFinite(own.max)) {
			return { ...fresh, "system.actionDice.value": own.count, "system.actionDice.fortune": 0, "system.actionDice.extra": [] };
		}
		const gains = fortune.map((gain) => gainedDice({ ...gain, pool: own }));
		const pooled = gains.filter((gain) => gain.pool).reduce((sum, gain) => sum + gain.count, 0);
		return {
			...fresh,
			// Their starting dice (startingDice), and the Improved Fortune dice that join the pool.
			"system.actionDice.value": parts.reduce((dice, { part, state }) => (part.starting ? part.starting(actor, dice, state) : dice),
				startingDice(own, threatLevel, levels) + pooled),
			// Its class abilities count them as starting action dice, whatever their size (p43; M94).
			"system.actionDice.fortune": fortuneCount,
			"system.actionDice.extra": [
				...gains.filter((gain) => !gain.pool).map((gain) => ({ id: foundry.utils.randomID(), die: gain.die, count: gain.count, lasts: "session", source: fortuneSource })),
				...parts.flatMap(({ part, state }) => part.extra?.(actor, state) ?? [])
			].reduce((extra, gain) => addExtra(extra, gain), [])
		};
	}));
	await setSetting(SETTINGS.gcActionDice, gcSessionDice({ characters: levels.length, caliber }));
	// The GC's dice held apart go with the old session's too (Fortunate's d4, p191; F-131).
	await setSetting(SETTINGS.gcHeldDice, { entries: [] });
	// A new session: what's allowed once a session may happen again (p99, p408).
	await setSetting(SETTINGS.session, (getSetting(SETTINGS.session) ?? 1) + 1);
	// Each organization's leaders may grant their goal dice again (p391).
	const granted = game.actors.filter((actor) => actor.type === "organization" && actor.system.goalDiceGranted);
	if (granted.length) await Actor.implementation.updateDocuments(granted.map((actor) => ({ _id: actor.id, "system.goalDiceGranted": false })));
	// Goal dice are action dice, so last session's unspent ones are gone too.
	const holding = game.actors.filter((actor) => actor.system.organization?.goalDice?.length);
	if (holding.length) await Actor.implementation.updateDocuments(holding.map((actor) => ({ _id: actor.id, "system.organization.goalDice": [] })));
	ui.notifications.info(t("spycraft.dice.sessionStarted", { count: agents.length, gc: gcDice() }));
	for (const { part, state } of parts) if (part.after) await part.after(state, { caliber });
}

/**
 * What other rules do as each session starts (startSession), in the order registered.
 * @type {SessionStartPart[]}
 */
const SESSION_PARTS = [];

/**
 * @typedef {object} SessionStartPart
 * @property {(agents: Actor[], context: {caliber: number}) => unknown} [prepare] Read once, before any agent's dice;
 *   what it returns is the part's state.
 * @property {(actor: Actor, dice: number, state: unknown) => number} [starting] The agent's starting dice after it.
 * @property {(actor: Actor, state: unknown) => object[]} [extra] Dice held apart it adds (module/rules/bonus-dice.js
 *   addExtra's entries).
 * @property {(state: unknown, context: {caliber: number}) => Promise<void>} [after] Once the session has started.
 */

/**
 * Add a rule's part to every session's start: Total Control's discarded dice (p211; module/actions/back-channels.js),
 * Favored Gear's dice and costs (p199; module/actions/own-gear.js). Called during init.
 * @param {SessionStartPart} part
 */
export function registerSessionStart(part) {
	SESSION_PARTS.push(part);
}

/** One award or its return at a time for each agent, so a double click counts once. */
const oneAward = onceAtATime();

/**
 * Award an agent a die (p65, p400): it goes in their pool, counts toward
 * their serial's XP, and earns the GC a die too. GM only.
 * @param {Actor} actor
 */
export async function awardDie(actor) {
	return oneAward(actor.id, async () => {
		if (!game.user.isGM) return;
		// A pool with a ceiling earns no awards, nor their XP or the GC's die: a personal lieutenant's 1 die (p206; M96).
		if (Number.isFinite(actor.system.actionDice.max)) return warn("spycraft.partners.lieutenantNoDice", { name: actor.name });
		const { value, awarded, perGain } = actor.system.actionDice;
		// Past a d12, the die is 2 d6 (Fortune Favors the Bold, p191); the award is still one die's XP.
		await actor.update({ "system.actionDice.value": value + perGain,"system.actionDice.awarded": awarded + 1 });
		await Promise.all([
			adjustGcDice(GC_GAINS.award),
			postNote(actor, t("spycraft.dice.awarded", { name: actor.name }), { mode: "public" })
		]);
	});
}

/**
 * Take back an award made by mistake (M217): the die, its XP, and the GC's own die for it. GM only.
 * @param {Actor} actor
 */
export async function takeBackAward(actor) {
	return oneAward(actor.id, async () => {
		const { value, awarded, perGain } = actor.system.actionDice;
		if (!game.user.isGM || !(awarded > 0)) return;
		await actor.update({ "system.actionDice.value": Math.max(0, value - perGain), "system.actionDice.awarded": awarded - 1 });
		await Promise.all([
			adjustGcDice(-GC_GAINS.award),
			postNote(actor, t("spycraft.dice.awardUndone", { name: actor.name }), { mode: "public" })
		]);
	});
}

/**
 * Black and white's die for an exemplary act in keeping with the agent's
 * nature (p408): the agent gains a die, but it isn't an award, so it earns
 * no XP and gives the GC nothing. GM only.
 * @param {Actor} actor
 */
export async function grantExemplaryDie(actor) {
	if (!game.user.isGM) return;
	await gainPoolDice(actor, 1);
	await postNote(actor, t("spycraft.dice.exemplaryGranted", { name: actor.name }), { mode: "public" });
}

/** Each action die spent on healing restores 2 wound points instead of its roll in vitality (p335). */
export const WOUNDS_PER_DIE = 2;

/**
 * Spend dice on healing outside combat (p64, p335): each heals vitality equal
 * to its roll, or 2 wound points, neither above its maximum. The GC heals an
 * NPC the same way with dice of its type (p399); a standard NPC's damage this
 * scene drops by the roll instead. In combat the character must Refresh first,
 * which offers its own die (p361). Shaken raises the price as for any other
 * benefit (p344).
 * @param {Actor} actor
 * @param {number} count
 * @param {"vitality"|"wounds"} [track="vitality"]
 */
export async function healWithDice(actor, count, track = "vitality") {
	if (inCombat(actor)) return warn("spycraft.dice.healInCombat", { name: actor.name });
	const cost = surchargedCost(actor, count);
	if (cost === null) return;
	const agent = actor.type === "agent";
	if (agent ? !canSpendAgentDice(actor, cost) : !game.user.isGM) return;
	if (!agent && !(await spendGcDice(cost))) return;
	const pay = agent ? payAgentDice(actor, cost) : {};
	const standard = actor.system.damageKind === "standard";
	if (track === "wounds" && !standard) {
		const wounds = Math.min(actor.system.wounds.max, actor.system.wounds.value + WOUNDS_PER_DIE * count);
		await actor.update({ ...pay, ...actor.system.healthUpdate("wounds", wounds) });
		await postNote(actor, t("spycraft.dice.healedWounds", { name: actor.name, count, total: WOUNDS_PER_DIE * count }), { mode: agent ? undefined : "gm" });
		return;
	}
	const roll = await rollRollerDice(actor, count);
	await actor.update({
		...pay,
		...(standard
			? { "system.sceneDamage": Math.max(0, (actor.system.sceneDamage ?? 0) - roll.total) }
			: actor.system.healthUpdate("vitality", actor.system.vitality.value + roll.total))
	});
	await postNote(actor, t("spycraft.dice.healed", { name: actor.name, count, total: roll.total }), { rolls: [roll], mode: agent ? undefined : "gm" });
}

/**
 * Spend a die boosting Defense (p64): +2 for as many rounds as it rolls, the
 * book's free action at the start of a round. Only one die may boost a
 * character's Defense at a time. The GC boosts an NPC's with a die of its
 * type (p399).
 * @param {Actor} actor
 * @returns {Promise<boolean>} Whether it was boosted.
 */
export async function boostDefenseWithDice(actor) {
	if (actor.statuses.has("defenseBoost")) {
		warn("spycraft.dice.defenseBoostHeld", { name: actor.name });
		return false;
	}
	if (actor.type !== "agent" && !game.user.isGM) return false;
	const spent = await spendRollerDice(actor, 1);
	if (spent === false) return false;
	const roll = await rollRollerDice(actor, 1);
	await addStatus(actor, "defenseBoost", { rounds: roll.total, prompter: actor });
	await postNote(actor, t("spycraft.dice.defenseBoostNote", { name: actor.name, bonus: DEFENSE_BOOST, rounds: roll.total }), {
		rolls: [roll], mode: actor.type === "agent" ? undefined : "gm"
	});
	// Watchful adds the die's roll to the Initiative Count (p85).
	if (actor.system.featEffects?.watchful && (await addFluid(actor, "other", roll.total, t("spycraft.featRules.watchful")))) {
		await postNote(actor, t("spycraft.featRules.watchfulNote", { name: actor.name, value: roll.total }), { mode: actor.type === "agent" ? undefined : "gm" });
	}
	return true;
}
