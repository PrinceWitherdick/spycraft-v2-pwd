import { t, warn } from "../i18n.js";
import { INTEREST_CHECK_LIMIT, applyInterests, interestsLeft } from "../rules/interests.js";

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
 * @returns {{countOptions: object[], useOptions: object[]|null, hint: string}|null}
 */
export function interestDialog(actor, { knowledge = false } = {}) {
	if (actor.type !== "agent" || !actor.system.interests?.size) return null;
	const left = interestsLeft(actor.system.interestUses, actor.system.interestLimit);
	const most = Math.min(INTEREST_CHECK_LIMIT, actor.system.interests.size, left);
	return {
		countOptions: Array.from({ length: most + 1 }, (_, count) => ({ value: count, label: String(count) })),
		useOptions: knowledge ? null : ["boost", "shared"].map((use) => ({ value: use, label: t(`spycraft.interests.uses.${use}`) })),
		hint: t("spycraft.interests.dialogHint", { interests: [...actor.system.interests].join(", "), left, limit: actor.system.interestLimit })
	};
}

/**
 * What the Interests claimed in a dialog add, before the check is put together.
 * @param {Actor} actor
 * @param {object} form The dialog's values.
 * @param {object} [options]
 * @param {boolean} [options.knowledge=false]
 * @returns {{count: number, check: number, boost: number, used: number}}
 */
export function interestPlan(actor, form, { knowledge = false } = {}) {
	if (actor.type !== "agent") return { count: 0, check: 0, boost: 0, used: 0 };
	const claim = applyInterests({ count: Number(form.interests) || 0, used: actor.system.interestUses, limit: actor.system.interestLimit });
	if (claim.short) warn("spycraft.interests.limited", { count: claim.count });
	const boosting = !knowledge && form.interestUse !== "shared";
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
	if (!plan.count || (plan.boost && !boostable)) return 0;
	await actor.update({ "system.interestUses": plan.used });
	return plan.boost;
}
