import { postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { GC_GAINS, actionDiceFormula, defaultThreatLevel, gcSessionDice, sessionDice } from "../rules/action-dice.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";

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
	return { value: dice.value, die: dice.die, bonus: dice.insight };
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
	if (count > 0) await adjustAgentDice(actor, -count);
	return true;
}

/**
 * Change an agent's pool by an amount, never below 0.
 * @param {Actor} actor
 * @param {number} change
 */
export async function adjustAgentDice(actor, change) {
	await actor.update({ "system.actionDice.value": Math.max(0, agentDice(actor).value + change) });
}

/**
 * Give dice back, as when a card refuses a change they were spent on.
 * @param {Actor} actor
 * @param {number} count
 */
export async function refundAgentDice(actor, count) {
	if (count > 0) await adjustAgentDice(actor, count);
}

/**
 * Ask how many action dice to spend.
 * @param {object} options
 * @param {string} options.title
 * @param {number} [options.min=1]
 * @param {string} [options.hint]    A line of explanation above the input.
 * @param {{label: string, icon: string}} [options.ok]
 * @returns {Promise<number|null>} Null if cancelled or not a whole number of at least `min`.
 */
export async function askDice({ title, min = 1, hint, ok = { label: t("spycraft.check.spend"), icon: "fa-solid fa-dice" } }) {
	const data = await foundry.applications.api.DialogV2.input({
		window: { title },
		content: `${hint ? `<p class="hint">${hint}</p>` : ""}<div class="form-group"><label>${t("spycraft.check.diceToSpend")}</label>`
			+ `<div class="form-fields"><input type="number" name="dice" value="${min}" min="${min}" step="1" autofocus></div></div>`,
		ok,
		rejectClose: false
	});
	const dice = Number(data?.dice);
	return Number.isInteger(dice) && dice >= min ? dice : null;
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
 * @returns {Promise<Roll>}
 */
export function rollActionDice({ count, die, bonus = 0, perDie = 1, dramatic = false }) {
	return new Roll(actionDiceFormula({ count, die, bonus, perDie, dramatic })).evaluate();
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

/** @returns {Actor[]} The agents owned by players who are logged in. */
export function activeAgents() {
	return game.actors.filter((actor) => actor.type === "agent"
		&& game.users.some((user) => user.active && !user.isGM && actor.testUserPermission(user, "OWNER")));
}

/**
 * Start a session (p63, p399): every agent in play gets their Career Level's
 * dice, plus 1 per 2 points the Threat Level is above the team's average
 * level; unspent dice from last time are gone; and the GC gets 1 per agent
 * plus 2 per point of Caliber. GM only.
 * @param {Actor[]} agents
 */
export async function startSession(agents) {
	if (!game.user.isGM) return;
	const threatLevel = missionThreatLevel(agents).value;
	const teamLevels = agents.map((actor) => actor.system.careerLevel);
	await Actor.implementation.updateDocuments(agents.map((actor) => ({
		_id: actor.id,
		"system.actionDice.value": sessionDice({ count: actor.system.actionDice.count, threatLevel, teamLevels })
	})));
	await setSetting(SETTINGS.gcActionDice, gcSessionDice({ characters: agents.length, caliber: getSetting(SETTINGS.missionCaliber) }));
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
 * Spend dice on healing outside combat (p64): each heals vitality equal to its
 * roll. Rolled and posted; the vitality is added straight away.
 * @param {Actor} actor
 * @param {number} count
 */
export async function healWithDice(actor, count) {
	if (!canSpendAgentDice(actor, count)) return;
	const { value: dice, die, bonus } = agentDice(actor);
	const roll = await rollActionDice({ count, die, bonus });
	await actor.update({
		"system.actionDice.value": dice - count,
		...actor.system.healthUpdate("vitality", actor.system.vitality.value + roll.total)
	});
	await postNote(actor, t("spycraft.dice.healed", { name: actor.name, count, total: roll.total }), { rolls: [roll] });
}
