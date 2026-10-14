import { postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { DEFENSE_BOOST, GC_DICE, GC_GAINS, actionDiceFormula, defaultThreatLevel, gcSessionDice, sessionDice } from "../rules/action-dice.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { askNumber } from "./check.js";
import { addStatus } from "./conditions.js";
import { inCombat } from "./initiative.js";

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
 * Whether this user may spend dice from an agent's pool, warning if not.
 * @param {Actor} actor
 * @param {number} count
 * @returns {boolean}
 */
function canSpendAgentDice(actor, count) {
	if (count <= 0) return true;
	if (!actor.isOwner) {
		warn("spycraft.dice.notOwner", { name: actor.name });
		return false;
	}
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
	if (!canSpendAgentDice(actor, count)) return false;
	if (count > 0) await actor.update(payAgentDice(actor, count));
	return true;
}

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
 * The dice a roller spends on their own rolls: an agent's pool, or the GC's
 * for an NPC, rolled as its type and qualities decide (p453–454). GC dice explode on a 1
 * too in a dramatic scene (p426).
 * @param {Actor} actor
 * @returns {{value: number, die: number, bonus: number, gc: boolean, dramatic: boolean, explode: string}}
 */
export function rollerDice(actor) {
	if (actor?.type === "agent") return { ...agentDice(actor), gc: false, dramatic: false };
	const die = actor?.system?.gcDie ?? GC_DICE.standard;
	return { value: gcDice(), die, bonus: 0, gc: true, dramatic: Boolean(getSetting(SETTINGS.dramaticScene)), explode: "max" };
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
	const total = surchargedCost(actor, count);
	if (total === null) return false;
	const spent = actor?.type === "agent" ? await spendAgentDice(actor, total) : await spendGcDice(total);
	return spent ? total : false;
}

/**
 * Add dice to a roller's pool: an agent's own, or the GC's for an NPC or no one.
 * @param {Actor|null} actor
 * @param {number} count
 */
export async function giveRollerDice(actor, count) {
	if (actor?.type === "agent") await adjustAgentDice(actor, count);
	else await adjustGcDice(count);
}

/**
 * Hand back dice spent with spendRollerDice.
 * @param {Actor|null} actor
 * @param {number} count
 */
export async function refundRollerDice(actor, count) {
	if (count <= 0) return;
	if (actor?.type === "agent") await actor.update(payAgentDice(actor, -count));
	else await adjustGcDice(count);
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
	return Number.isInteger(dice) && dice >= min && dice <= max ? dice : null;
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
 * The mission's Threat Level: the GC's setting, or the team's default (p425).
 * @param {Actor[]} agents The team.
 * @returns {{value: number, default: number, set: boolean}}
 */
export function missionThreatLevel(agents) {
	const fallback = defaultThreatLevel(agents.map((actor) => actor.system.careerLevel));
	const set = getSetting(SETTINGS.threatLevel);
	return { value: set || fallback, default: fallback, set: Boolean(set) };
}

/** @returns {Actor[]} Every agent a player owns, logged in or not: the team. */
export const playerAgents = () => game.actors.filter((actor) => actor.type === "agent" && actor.hasPlayerOwner);

/** @returns {Actor[]} The agents owned by players who are logged in. */
export function activeAgents() {
	return game.actors.filter((actor) => actor.type === "agent"
		&& game.users.some((user) => user.active && !user.isGM && actor.testUserPermission(user, "OWNER")));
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
	const teamLevels = agents.map((actor) => actor.system.careerLevel);
	await Actor.implementation.updateDocuments(agents.map((actor) => ({
		_id: actor.id,
		"system.actionDice.value": sessionDice({ count: actor.system.actionDice.count, threatLevel, teamLevels }),
		"system.actionDice.spent": 0,
		// Interest bonuses are counted per session (p55).
		"system.interestUses": 0
	})));
	await setSetting(SETTINGS.gcActionDice, gcSessionDice({ characters: agents.length, caliber: getSetting(SETTINGS.missionCaliber) }));
	// A new session: what's allowed once a session may happen again (p99, p408).
	await setSetting(SETTINGS.session, (getSetting(SETTINGS.session) ?? 1) + 1);
	// Each organization's leaders may grant their goal dice again (p391).
	const granted = game.actors.filter((actor) => actor.type === "organization" && actor.system.goalDiceGranted);
	if (granted.length) await Actor.implementation.updateDocuments(granted.map((actor) => ({ _id: actor.id, "system.goalDiceGranted": false })));
	// Goal dice are action dice, so last session's unspent ones are gone too.
	const holding = game.actors.filter((actor) => actor.system.organization?.goalDice?.length);
	if (holding.length) await Actor.implementation.updateDocuments(holding.map((actor) => ({ _id: actor.id, "system.organization.goalDice": [] })));
	ui.notifications.info(t("spycraft.dice.sessionStarted", { count: agents.length, gc: gcDice() }));
}

/**
 * Award an agent a die (p65, p400): it goes in their pool, counts toward
 * their serial's XP, and earns the GC a die too. GM only.
 * @param {Actor} actor
 */
export async function awardDie(actor) {
	if (!game.user.isGM) return;
	const { value, awarded } = actor.system.actionDice;
	await actor.update({ "system.actionDice.value": value + 1, "system.actionDice.awarded": awarded + 1 });
	await Promise.all([
		adjustGcDice(GC_GAINS.award),
		postNote(actor, t("spycraft.dice.awarded", { name: actor.name }), { mode: "public" })
	]);
}

/**
 * Black and white's die for an exemplary act in keeping with the agent's
 * nature (p408): the agent gains a die, but it isn't an award, so it earns
 * no XP and gives the GC nothing. GM only.
 * @param {Actor} actor
 */
export async function grantExemplaryDie(actor) {
	if (!game.user.isGM) return;
	await actor.update({ "system.actionDice.value": actor.system.actionDice.value + 1 });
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
	const { die, bonus, dramatic, explode } = rollerDice(actor);
	const roll = await rollActionDice({ count, die, bonus, dramatic, explode });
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
	const { die, bonus, dramatic, explode } = rollerDice(actor);
	const roll = await rollActionDice({ count: 1, die, bonus, dramatic, explode });
	await addStatus(actor, "defenseBoost", { rounds: roll.total });
	await postNote(actor, t("spycraft.dice.defenseBoostNote", { name: actor.name, bonus: DEFENSE_BOOST, rounds: roll.total }), {
		rolls: [roll], mode: actor.type === "agent" ? undefined : "gm"
	});
	return true;
}
