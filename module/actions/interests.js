import { t, warn } from "../i18n.js";
import { INTEREST_CHECK_LIMIT, applyInterests, interestsLeft, sharedClaim } from "../rules/interests.js";

/**
 * Interests in the roll dialogs (p55): the player claims how many of their
 * Interests relate, and whether they help the check itself (a Knowledge
 * check, or one to win over an NPC who shares them) or the action dice
 * boosting it. Each claimed Interest is one of the session's bonuses, which
 * the agent keeps in `system.interestUses` until the next session.
 */

/**
 * The dialog's Interest choices, or null for a roller without Interests.
 * @param {Actor} actor
 * @param {object} [options]
 * @param {boolean} [options.knowledge=false] A Knowledge check, where they only add to the check.
 * @param {string[]} [options.shared=[]] Interests the targeted NPC shares; only then may they help the check (p55).
 * @returns {{countOptions: object[], useOptions: object[]|null, hint: string}|null}
 */
export function interestDialog(actor, { knowledge = false, shared = [] } = {}) {
	// An alternate identity's Interests count while the agent is in it (Flawless Identity, p211; M86).
	const interests = actor.type === "agent" ? (actor.system.interestsInPlay ?? []) : [];
	if (!interests.length) return null;
	const left = interestsLeft(actor.system.interestUses, actor.system.interestLimit);
	const most = Math.min(INTEREST_CHECK_LIMIT, interests.length, left);
	return {
		countOptions: Array.from({ length: most + 1 }, (_, count) => ({ value: count, label: String(count) })),
		useOptions: knowledge ? null : ["boost", ...(shared.length ? ["shared"] : [])].map((use) => ({ value: use, label: t(`spycraft.interests.uses.${use}`) })),
		hint: [
			t("spycraft.interests.dialogHint", { interests: interests.join(", "), left, limit: actor.system.interestLimit }),
			...(!knowledge && shared.length ? [t("spycraft.interests.sharedHint", { interests: shared.join(", ") })] : [])
		].join(" ")
	};
}

/**
 * What the Interests claimed in a dialog add, before the check is put together.
 * @param {Actor} actor
 * @param {object} form The dialog's values.
 * @param {object} [options]
 * @param {boolean} [options.knowledge=false]
 * @param {number} [options.shared=0] Interests the targeted NPC shares.
 * @param {string[]} [options.tags] The check's tags: shared Interests help only Disposition checks.
 * @param {boolean} [options.quiet=false] Warn of nothing, for a roll dialog's read-out (module/actions/check.js).
 * @returns {{count: number, check: number, boost: number, used: number}}
 */
export function interestPlan(actor, form, { knowledge = false, shared = 0, tags = [], quiet = false } = {}) {
	if (actor.type !== "agent") return { count: 0, check: 0, boost: 0, used: 0 };
	const boosting = !knowledge && form.interestUse !== "shared";
	let count = Number(form.interests) || 0;
	if (!knowledge && !boosting) {
		const allowed = sharedClaim({ count, shared, tags });
		if (allowed < count && !quiet) warn(tags.includes("DSP") ? "spycraft.interests.notShared" : "spycraft.interests.notDisposition");
		count = allowed;
	}
	const claim = applyInterests({ count, used: actor.system.interestUses, limit: actor.system.interestLimit });
	if (claim.short && !quiet) warn("spycraft.interests.limited", { count: claim.count });
	return { count: claim.count, check: boosting ? 0 : claim.bonus, boost: boosting ? claim.bonus : 0, used: claim.used };
}

/**
 * Count the session's Interest bonuses the roll took. Interests claimed for
 * boosting a check that can't be boosted aren't taken.
 * @param {Actor} actor
 * @param {ReturnType<typeof interestPlan>} plan
 * @param {boolean} [boostable=true]
 * @returns {Promise<number>} The bonus each boosting die gets.
 */
export async function takeInterests(actor, plan, boostable = true) {
	const { update, boost } = interestsTaken(plan, boostable);
	if (Object.keys(update).length) await actor.update(update);
	return boost;
}

/**
 * What takeInterests would count, without counting it: the update to the agent, for a caller to send with its other
 * changes to them in one update (module/actions/check.js), and the bonus each boosting die gets.
 * @param {ReturnType<typeof interestPlan>} plan
 * @param {boolean} [boostable=true]
 * @returns {{update: object, boost: number}} An empty update when none are taken.
 */
export function interestsTaken(plan, boostable = true) {
	if (!plan.count || (plan.boost && !boostable)) return { update: {}, boost: 0 };
	return { update: { "system.interestUses": plan.used }, boost: plan.boost };
}

/**
 * Give up one of an agent's Interests in play (p55; M139): it's gone, and so is its slot, for good. The same Interest
 * may be chosen again in a new slot later. The builder's Interests step only removes one; a slot is lost only here.
 * @param {Actor} actor
 * @returns {Promise<string|null>} The Interest given up, or null if called off.
 */
export async function giveUpInterest(actor) {
	if (actor?.type !== "agent" || !actor.isOwner) return null;
	const interests = [...actor.system.interests];
	if (!interests.length) {
		warn("spycraft.interests.noneToGiveUp", { name: actor.name });
		return null;
	}
	const { chooseOption, confirm } = await import("./check.js");
	const title = t("spycraft.interests.giveUpTitle");
	const choice = interests.length === 1 ? interests[0] : await chooseOption({
		title, label: t("spycraft.interests.giveUpWhich"), options: interests.map((value) => ({ value, label: value })), ok: t("spycraft.interests.giveUp")
	});
	if (!interests.includes(choice)) return null;
	if (!(await confirm(title, t("spycraft.interests.giveUpConfirm", { interest: choice })))) return null;
	await actor.update({
		"system.interests": interests.filter((value) => value !== choice),
		"system.interestsGivenUp": actor.system.interestsGivenUp + 1
	});
	const { postNote } = await import("../chat/cards.js");
	await postNote(actor, t("spycraft.interests.givenUp", { name: actor.name, interest: choice }));
	return choice;
}
