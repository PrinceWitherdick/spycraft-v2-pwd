import { t, warn } from "../i18n.js";
import { SYSTEM_ID } from "../system-id.js";
import { refundRollerDice, spendRollerDice } from "./action-dice.js";
import { confirm } from "./check.js";
import { askAnswerer } from "../queries.js";

/**
 * Teammates paying a Request check's action dice (p221): each one's player is asked, and spends from their own
 * agent. Only the agent making the Request rolls.
 */

/** Query that asks a teammate's player to pay, or hands back what they paid. */
const QUERY = `${SYSTEM_ID}.requestDice`;

/** How long the asker waits for a teammate's answer, in ms. */
const TIMEOUT = 5 * 60_000;

/**
 * @typedef {object} DicePledge
 * @property {Actor} actor  The teammate.
 * @property {number} count Dice they're asked to pay.
 */

/**
 * On the teammate's player's client (or the GC's, when no player of theirs is on): ask, then spend the dice, or hand
 * back dice paid before.
 * @param {{mode: "pay"|"refund", actor: string, count: number, requester: string, caliber: string, category: string}} data
 * @returns {Promise<{accepted: boolean, spent: number}>}
 */
async function answer({ mode, actor: uuid, count, requester, caliber, category }) {
	const actor = fromUuidSync(uuid);
	const no = { accepted: false, spent: 0 };
	if (!actor?.isOwner) return no;
	if (mode === "refund") {
		await refundRollerDice(actor, count);
		return no;
	}
	const accepted = await confirm(t("spycraft.request.teammateTitle"),
		t("spycraft.request.teammateAsk", { name: requester, teammate: actor.name, count, caliber, category }));
	if (!accepted) return no;
	// Dice spent on a Request pay any shaken surcharge too (p344).
	const spent = await spendRollerDice(actor, count);
	return spent === false ? no : { accepted: true, spent };
}

/**
 * Ask a teammate's player, here or on their client.
 * @param {Actor} actor
 * @param {object} data
 * @returns {Promise<{accepted: boolean, spent: number}|null>} Null when no one could be asked.
 */
function ask(actor, data) {
	return askAnswerer(actor, QUERY, answer, { ...data, actor: actor.uuid }, {
		timeout: TIMEOUT,
		waiting: data.mode === "pay" ? t("spycraft.request.teammateWaiting", { name: actor.name }) : "",
		away: t("spycraft.request.teammateAway", { name: actor.name })
	});
}

/**
 * Hand back the dice teammates paid, as when the Request doesn't go ahead after all.
 * @param {{actor: Actor, spent: number}[]} paid
 */
export async function refundTeammates(paid) {
	for (const { actor, spent } of paid) await ask(actor, { mode: "refund", count: spent });
}

/**
 * Ask each teammate in turn to pay their share. One who refuses, or can't be asked, calls it off, and those who paid
 * get their dice back.
 * @param {Actor} requester
 * @param {DicePledge[]} pledges
 * @param {{caliber: string, category: string}} details For the question.
 * @returns {Promise<{actor: Actor, count: number, spent: number}[]|null>} What each paid, or null when it was called off.
 */
export async function teammatesPay(requester, pledges, details) {
	const paid = [];
	for (const { actor, count } of pledges) {
		const reply = await ask(actor, { mode: "pay", count, requester: requester.name, ...details });
		if (!reply?.accepted) {
			await refundTeammates(paid);
			if (reply) warn("spycraft.request.teammateDeclined", { name: actor.name });
			return null;
		}
		paid.push({ actor, count, spent: reply.spent });
	}
	return paid;
}

/** Called during init. */
export function registerRequestDice() {
	CONFIG.queries[QUERY] = answer;
}
