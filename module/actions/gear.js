import { postCard, renderCard } from "../chat/cards.js";
import { CATEGORY_LETTERS } from "../config.js";
import { signed, t, warn } from "../i18n.js";
import { requestDc } from "../rules/core-tables.js";
import {
	DELIVERY_TIMES,
	GEAR_CHECK_TARGET,
	REQUEST_CASH_PER_POINT,
	deliveryTime,
	requestCalibers
} from "../rules/gear.js";
import { caliberNumeral } from "../rules/wealth.js";
import { SETTINGS, getSetting } from "../settings.js";
import { categoryLabel } from "../sheets/gear-labels.js";
import { agentDice, spendAgentDice } from "./action-dice.js";
import { formDialog } from "./check.js";

/**
 * The gear system in play (p221–222): Request checks and Gear checks in the
 * field.
 */

/** The gear dialogs' window icon. */
const ICON = "fa-solid fa-briefcase";

/**
 * Whether this user controls an agent, warning if not: checks spend from the agent's Reserve.
 * @param {Actor} actor
 * @returns {boolean}
 */
function controls(actor) {
	if (actor.isOwner) return true;
	warn("spycraft.dice.notOwner", { name: actor.name });
	return false;
}

/**
 * Roll a delivery time from Table 4.5 and apply any divisor (p221–222).
 * @param {string} location A key of DELIVERY_TIMES.
 * @param {"standard"|"delayedDetails"|"electronicFunds"} kind
 * @returns {Promise<{roll: Roll, text: string}>}
 */
async function rollDelivery(location, kind) {
	const { formula, unit } = DELIVERY_TIMES[location] ?? DELIVERY_TIMES.city;
	const roll = await new Roll(formula).evaluate();
	const time = deliveryTime(roll.total, kind);
	return { roll, text: t(`spycraft.request.${unit}`, { count: time }) };
}

/**
 * Make a Request check (p221): spend a Reserve pick and action dice equal to
 * the Caliber asked for, then roll d20 + the Request bonus against 10 ×
 * Caliber. No threat or error. Asking for money instead brings the result ×
 * $200 (p222).
 * @param {Actor} actor An agent.
 * @returns {Promise<ChatMessage|null>}
 */
export async function requestCheck(actor) {
	if (!controls(actor)) return null;
	const system = actor.system;
	const reserve = system.gear.reserve;
	const missionCaliber = getSetting(SETTINGS.missionCaliber);
	const calibers = requestCalibers(missionCaliber);
	if (!calibers.length) {
		warn("spycraft.request.noCaliber");
		return null;
	}
	const dice = agentDice(actor);
	const form = await formDialog("request", {
		categoryOptions: CATEGORY_LETTERS.map((letter) => ({ value: letter, label: `${categoryLabel(letter)} (${reserve.picks[letter]})` })),
		category: CATEGORY_LETTERS.find((letter) => reserve.picks[letter] > 0) ?? "E",
		bonusPicks: reserve.bonusPicks,
		caliberOptions: calibers.map((caliber) => ({ value: caliber, label: `${caliberNumeral(caliber)} (${t("spycraft.request.dc", { dc: requestDc(caliber) })})` })),
		caliber: calibers.at(-1),
		locationOptions: Object.keys(DELIVERY_TIMES).map((key) => ({ value: key, label: t(`spycraft.deliveryLocations.${key}`) })),
		bonus: signed(system.request),
		dice: t("spycraft.check.diceLeft", { value: dice.value, die: dice.die })
	}, t("spycraft.request.title"), { label: t("spycraft.request.roll"), icon: ICON });
	if (!form) return null;

	// A pick from the category's Reserve, or else one of the extras a Caliber rise gave.
	const category = String(form.category);
	const fromCategory = reserve.picks[category] > 0;
	if (!fromCategory && reserve.bonusPicks <= 0) {
		warn("spycraft.request.noReserve");
		return null;
	}
	const cash = Boolean(form.cash);
	const caliber = Math.clamp(Number(form.caliber) || 1, 1, calibers.at(-1));
	const paid = Math.clamp(Math.trunc(Number(form.diceSpent) || 0), 0, caliber);
	if (!cash && !(await spendAgentDice(actor, paid))) return null;
	await actor.update(fromCategory
		? { [`system.gear.reserve.picks.${category}`]: reserve.picks[category] - 1 }
		: { "system.gear.reserve.bonusPicks": reserve.bonusPicks - 1 });

	const roll = await new Roll(`1d20 + ${system.request}`).evaluate();
	const dc = cash ? null : requestDc(caliber);
	const success = cash || roll.total >= dc;
	let delivery = null;
	if (success) {
		const kind = cash && form.electronic ? "electronicFunds" : form.delayed ? "delayedDetails" : "standard";
		delivery = await rollDelivery(String(form.location), kind);
	}
	const outcome = !success ? t("spycraft.request.denied")
		: cash ? t("spycraft.request.cashGranted", { amount: (roll.total * REQUEST_CASH_PER_POINT).toLocaleString(game.i18n.lang), time: delivery.text })
			: t("spycraft.request.granted", { time: delivery.text });
	const content = await renderCard("gear-card", {
		title: cash ? t("spycraft.request.cashCard", { name: actor.name }) : t("spycraft.request.card", {
			name: actor.name,
			caliber: caliberNumeral(caliber),
			category: categoryLabel(category)
		}),
		result: dc === null ? String(roll.total) : t("spycraft.request.result", { total: roll.total, dc }),
		outcome,
		success
	});
	return postCard(actor, content, { rolls: [roll, ...(delivery ? [delivery.roll] : [])] });
}

/**
 * Make a Gear check (p222): spend a Reserve Common Item and roll d20 + the
 * Gear check bonus. Over 20, the agent brought the item after all.
 * @param {Actor} actor An agent.
 * @returns {Promise<ChatMessage|null>}
 */
export async function gearCheck(actor) {
	if (!controls(actor)) return null;
	const reserve = actor.system.gear.reserve;
	if (reserve.items + reserve.bonusItems <= 0) {
		warn("spycraft.gearCheck.noItems");
		return null;
	}
	const form = await formDialog("gear-check", { bonus: signed(actor.system.gearCheck) }, t("spycraft.gearCheck.title"), {
		label: t("spycraft.gearCheck.roll"), icon: ICON
	});
	if (!form) return null;
	await actor.update(reserve.items > 0
		? { "system.gear.reserve.items": reserve.items - 1 }
		: { "system.gear.reserve.bonusItems": reserve.bonusItems - 1 });
	const roll = await new Roll(`1d20 + ${actor.system.gearCheck}`).evaluate();
	const success = roll.total >= GEAR_CHECK_TARGET;
	const item = String(form.item ?? "").trim();
	const content = await renderCard("gear-card", {
		title: item ? t("spycraft.gearCheck.card", { name: actor.name, item }) : t("spycraft.gearCheck.cardUnnamed", { name: actor.name }),
		result: "",
		outcome: t(success ? "spycraft.gearCheck.found" : "spycraft.gearCheck.notFound", { total: roll.total }),
		success
	});
	return postCard(actor, content, { rolls: [roll] });
}
