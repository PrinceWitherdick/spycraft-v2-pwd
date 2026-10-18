import { postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { LIQUIDATION, liquidateWealth } from "../rules/gear.js";
import { WEALTH_STATS, WEALTH_STAT_MIN } from "../rules/wealth.js";
import { cashUpdate } from "./cash.js";
import { formDialog } from "./check.js";

/**
 * Liquidating Wealth in the field (p222): an agent gives up points of one
 * Wealth statistic for money, one point at a time. The points are recorded
 * as liquidated, so they don't show as Wealth to spend again; gaining levels
 * earns Wealth back (p224).
 */

/**
 * Ask which statistic and how many points, then lower it, record the points
 * and say in chat what they raised.
 * @param {Actor} actor An agent.
 * @returns {Promise<ChatMessage|null>}
 */
export async function liquidateAgentWealth(actor) {
	if (!actor.isOwner) {
		warn("spycraft.dice.notOwner", { name: actor.name });
		return null;
	}
	const wealth = actor.system._source.wealth;
	const statOptions = WEALTH_STATS.filter((key) => wealth[key] > WEALTH_STAT_MIN).map((key) => ({
		value: key,
		label: t("spycraft.liquidate.statOption", {
			stat: t(`spycraft.wealth.${key}`),
			score: wealth[key],
			cash: LIQUIDATION.wealthPoint(wealth[key]).toLocaleString(game.i18n.lang)
		})
	}));
	if (!statOptions.length) {
		warn("spycraft.liquidate.nothing");
		return null;
	}
	const form = await formDialog("liquidate", { statOptions, stat: statOptions[0].value, liquidated: wealth.liquidated },
		t("spycraft.liquidate.title", { name: actor.name }), { label: t("spycraft.liquidate.confirm"), icon: "fa-solid fa-sack-dollar", okIcon: "fa-solid fa-sack-dollar" });
	if (!form) return null;
	const key = String(form.stat);
	if (!WEALTH_STATS.includes(key)) return null;
	const before = actor.system._source.wealth[key];
	const result = liquidateWealth(before, Number(form.points));
	if (!result.points) return null;
	await actor.update({
		[`system.wealth.${key}`]: result.score,
		"system.wealth.liquidated": actor.system._source.wealth.liquidated + result.points,
		...cashUpdate(actor, result.cash, t("spycraft.cash.reasons.liquidated", { stat: t(`spycraft.wealth.${key}`) }))
	});
	return postNote(actor, t("spycraft.liquidate.card", {
		name: actor.name,
		count: result.points,
		stat: t(`spycraft.wealth.${key}`),
		cash: result.cash.toLocaleString(game.i18n.lang),
		before,
		after: result.score
	}));
}
