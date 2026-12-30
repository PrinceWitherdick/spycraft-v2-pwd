import { postCard, postNote, renderCard } from "../chat/cards.js";
import { CALIBERS, CATEGORY_LETTERS } from "../config.js";
import { AgentModel } from "../data-models/agent.js";
import { money, signed, t, warn } from "../i18n.js";
import { requestDc } from "../rules/core-tables.js";
import { matchWhen } from "../rules/feat-conditions.js";
import { appliedNames, ruleEffects } from "../rules/feat-rules.js";
import { REQUEST_POWERS, REQUEST_POWER_CATEGORIES, autoSuccessPrice, codeRequestCaliber, powerCutFor, requestFeatures } from "../rules/gear-feats.js";
import {
	DELIVERY_TIMES,
	GEAR_CHECK_TARGET,
	MISSION_SOURCES,
	isKeptSource,
	REQUEST_CASH_PER_POINT,
	caliberRiseReserve,
	deliveryTime,
	mayDelayDetails,
	requestCalibers
} from "../rules/gear.js";
import { KEPT_SOURCE, atMissionEnd, carriedCash, longTermGearApplies } from "../rules/long-term-gear.js";
import { liquidationTarget, standingKey, standingValue } from "../rules/mission.js";
import { activeCampaign, inIntelPhase } from "./campaign.js";
import { SITE_REQUEST_BONUS, siteDeliveryTime, toolLimit } from "../rules/organizations.js";
import { siteCategories } from "../rules/site-requests.js";
import { caliberNumeral, withBonus } from "../rules/wealth.js";
import { freeRequestCalibers, freeRequestReaches, freeRequestSure, grantChoices } from "../rules/sure-success.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { onceAtATime } from "../queries.js";
import { categoryLabel } from "../sheets/gear-labels.js";
import { SYSTEM_ID } from "../system-id.js";
import { agentDice, playerAgents, rollRollerDice, spendRollerDice } from "./action-dice.js";
import { refillUpdates } from "./ammo.js";
import { healedAttributes } from "./attribute-damage.js";
import { doomHeldDamage } from "./hazards.js";
import { recordCash } from "./cash.js";
import { pickItemFlag } from "./pick-items.js";
import { refundTeammates, teammatesPay } from "./request-dice.js";
import { chooseMany, confirm, formDialog } from "./check.js";
import { organizationOf } from "./membership.js";
import { MISSION_END_ORDER, MISSION_START_ORDER, registerMissionEnd, registerMissionStart, runMissionSteps } from "./mission-steps.js";
import { actorsInPlay, endScene } from "./scene.js";
import { spycraftDialog } from "../dialogs.js";

/**
 * The gear system in play (p221–224): Request checks and Gear checks in the
 * field, extra Reserve when the Caliber rises, and returning mission gear
 * when the mission ends.
 */

/**
 * An agent's Reputation or Net Worth as text, e.g. "4 Reputation" or "$150,000 Net Worth".
 * @param {"reputation"|"netWorth"} key
 * @param {number} value
 * @returns {string}
 */
export function formatStanding(key, value) {
	return t(`spycraft.standing.${key}`, { value: key === "netWorth" ? money(value) : value.toLocaleString(game.i18n.lang) });
}

/**
 * A Reputation or Net Worth amount alone, e.g. "4" or "$150,000".
 * @param {"reputation"|"netWorth"} key
 * @param {number} value
 * @returns {string}
 */
export function standingAmount(key, value) {
	return key === "netWorth" ? money(value) : String(value);
}

/**
 * Charge or pay an agent in whichever of Reputation or Net Worth they keep, Net Worth scaled by the campaign's money
 * (p409).
 * @param {Actor} actor
 * @param {{reputation: number, netWorth: number}} amounts Before the money's scale.
 * @param {1|-1} sign 1 to pay, −1 to charge.
 * @returns {Promise<{key: "reputation"|"netWorth", amount: number}>} The amount moved, scaled.
 */
export async function changeStanding(actor, amounts, sign) {
	const key = standingKey(actor.system.allegiance);
	const amount = standingValue(key, amounts, activeCampaign().money);
	await actor.update({ [`system.${key}`]: (actor.system[key] ?? 0) + sign * amount });
	return { key, amount };
}

/** The gear dialogs' window icon. */
const ICON = "fa-solid fa-briefcase";

/**
 * Whether this user controls an agent, warning if not: checks spend from the agent's Reserve.
 * @param {Actor} actor
 * @returns {boolean}
 */
export function controls(actor) {
	if (actor.isOwner) return true;
	warn("spycraft.dice.notOwner", { name: actor.name });
	return false;
}

/**
 * Whether an agent may draw on mission gear and resources, warning if not: a
 * burned agent, or one targeted for liquidation, has no access to them (p442).
 * @param {Actor} actor
 * @returns {boolean}
 */
export function hasMissionAccess(actor) {
	if (!actor.system.burned) return true;
	warn("spycraft.mission.burnedNoGear", { name: actor.name });
	return false;
}

/** @type {((actor: Actor) => Record<string, number>[])[]} Where Tools a character may borrow come from. */
const TOOL_SOURCES = [];

/**
 * Register a source of Tools a character may Request with beside their own organization's, such as an organization an
 * infiltrator stays inside (module/actions/conflict/actions-endings.js). The best of them counts (withinTools).
 * @param {(actor: Actor) => Record<string, number>[]} source The Tools the character may borrow, by category.
 */
export function registerToolSource(source) {
	TOOL_SOURCES.push(source);
}

/**
 * Whether a pick's Caliber is within the agent's organization's Tools for its category (p396), warning if not.
 * @param {Actor} actor
 * @param {string} category A gear category letter.
 * @param {number} caliber
 * @returns {boolean}
 */
export function withinTools(actor, category, caliber) {
	// Borrowed Tools, such as those of an organization an infiltrator stays inside (p381; M123), count where better.
	const borrowed = TOOL_SOURCES.flatMap((source) => source(actor));
	const limit = Math.max(toolLimit(actor.system.toolLimits, category), ...borrowed.map((tools) => toolLimit(tools, category)));
	if (caliber <= limit) return true;
	warn("spycraft.request.outsideTools", { name: organizationOf(actor)?.name ?? "", category: categoryLabel(category), caliber: caliberNumeral(limit) });
	return false;
}

/**
 * Roll a delivery time from Table 4.5 and apply any divisor (p221–222). An
 * organization's Site halves it again (p396), and so does Procure (p40), each
 * rounded up.
 * @param {string} location A key of DELIVERY_TIMES.
 * @param {"standard"|"delayedDetails"|"electronicFunds"} kind
 * @param {number} [halvings=0] How many times it's halved: once for a Site, once for Procure's Reserve picks.
 * @returns {Promise<{roll: Roll, text: string}>}
 */
export async function rollDelivery(location, kind, halvings = 0) {
	const { formula, unit } = DELIVERY_TIMES[location] ?? DELIVERY_TIMES.city;
	const roll = await new Roll(formula).evaluate();
	let time = deliveryTime(roll.total, kind);
	for (let i = 0; i < halvings; i++) time = siteDeliveryTime(time);
	return { roll, text: t(`spycraft.request.${unit}`, { count: time }) };
}

/** @returns {{value: string, label: string}[]} Table 4.5's locations (p221), for a dialog's delivery select. */
export const deliveryLocationOptions = () => Object.keys(DELIVERY_TIMES).map((key) => ({ value: key, label: t(`spycraft.deliveryLocations.${key}`) }));

/**
 * Post a pick that comes without a Request check, as a gear swap's or a Reputation pick's does (p223–224): roll its
 * delivery time from Table 4.5 and post its gear card, a success.
 * @param {Actor} actor
 * @param {string} location A key of DELIVERY_TIMES.
 * @param {(time: string) => {title: string, result: string, outcome: string}} card The card's text, given the time.
 * @param {object} [options] postCard's, and `kind`: what the delivery is divided by (rollDelivery's), "standard" if
 *   left out.
 * @returns {Promise<ChatMessage>}
 */
export async function postDelivery(actor, location, card, { kind = "standard", ...options } = {}) {
	const delivery = await rollDelivery(String(location), kind);
	const content = await renderCard("gear-card", { ...card(delivery.text), success: true });
	return postCard(actor, content, { ...options, rolls: [delivery.roll] });
}

/**
 * Leave a piece of mission gear's details to be set later, or take that back (the sidebar on p222). It's declared when
 * the gear is chosen, so only in the Intel Phase; gear held that way isn't carried into the field.
 * @param {Item} item An agent's mission gear.
 * @param {boolean} on
 * @returns {Promise<boolean>} Whether it changed.
 */
export async function delayGearDetails(item, on) {
	const actor = item?.parent;
	if (!actor?.isOwner) return false;
	if (on && !mayDelayDetails({ inPhase: inIntelPhase(), source: item.system.pick?.source ?? "" })) {
		warn("spycraft.delayedDetails.onlyInPhase");
		return false;
	}
	if (Boolean(item.system.pick?.delayed) === Boolean(on)) return false;
	await item.update({ "system.pick.delayed": Boolean(on), "system.carried": !on });
	return true;
}

/**
 * Send to have delayed gear finalized (p222): it comes in half Table 4.5's delivery time, rounded up, with no Request
 * check, and is carried from then on.
 * @param {Item} item An agent's gear whose details were delayed.
 * @returns {Promise<ChatMessage|null>} Its delivery card, or null if it wasn't sent for.
 */
export async function finalizeDelayedGear(item) {
	const actor = item?.parent;
	if (!actor?.isOwner || !item.system.pick?.delayed) return null;
	const { chooseOption } = await import("./check.js");
	const location = await chooseOption({
		title: t("spycraft.delayedDetails.finalizeTitle", { name: item.name }),
		label: t("spycraft.request.location"),
		options: deliveryLocationOptions(),
		hint: t("spycraft.delayedDetails.finalizeHint"),
		ok: t("spycraft.delayedDetails.finalize")
	});
	if (!location) return null;
	const message = await postDelivery(actor, location, (time) => ({
		title: t("spycraft.delayedDetails.card", { name: actor.name, item: item.name }),
		result: "",
		outcome: t("spycraft.delayedDetails.outcome", { time })
	}), { kind: "delayedDetails" });
	await item.update({ "system.pick.delayed": false, "system.carried": true });
	return message;
}

/**
 * The effect scopes a Request check reads (module/rules/gear-feats.js requestFeatures): its own "request" effects and
 * the "fieldGear" ones it shares with Gear checks (Technophile, p77).
 */
export const REQUEST_SCOPES = Object.freeze(["request", "fieldGear"]);

/**
 * The Calibers a Request may ask for (p221): the mission's, 1 higher with Procure (p40), and Caliber V with Total
 * Control (p211).
 * @param {object} effects The Request rules' effects before the category's known.
 * @returns {number[]}
 */
export function requestCaliberList(effects) {
	const missionCaliber = getSetting(SETTINGS.missionCaliber) + (Number(effects.requestCaliberUp) || 0);
	return requestCalibers(missionCaliber, { caliberV: requestFeatures(effects).caliberV });
}

/**
 * A Request dialog's Caliber options, each with its DC.
 * @param {number[]} calibers
 * @returns {{value: number, label: string}[]}
 */
export const requestCaliberOptions = (calibers) => calibers.map((caliber) => ({
	value: caliber, label: `${caliberNumeral(caliber)} (${t("spycraft.request.dc", { dc: requestDc(caliber) })})`
}));

/**
 * @param {Actor} actor
 * @returns {number} The agent's Reserve Common Items, the Caliber rises' with them (p222–223).
 */
export const reserveItemCount = (actor) => (actor.system.gear?.reserve?.items ?? 0) + (actor.system.gear?.reserve?.bonusItems ?? 0);

/**
 * Spending Reserve Common Items (p222–223): the Wisdom limit's own go first, then the Caliber rises'. As many as
 * there are, `count` at most.
 * @param {Actor} actor
 * @param {number} count
 * @returns {{paid: {items: number, bonusItems: number}, update: object}} What came from each, and the actor update.
 */
export function spendReserveItems(actor, count) {
	const reserve = actor.system.gear.reserve;
	const items = Math.min(Math.max(0, count), reserve.items);
	const bonusItems = Math.min(Math.max(0, count) - items, reserve.bonusItems);
	return {
		paid: { items, bonusItems },
		update: { "system.gear.reserve.items": reserve.items - items, "system.gear.reserve.bonusItems": reserve.bonusItems - bonusItems }
	};
}

/**
 * The actor update that gives back what spendReserveItems paid.
 * @param {Actor} actor
 * @param {{items: number, bonusItems: number}} paid
 * @returns {object}
 */
export function refundReserveItems(actor, paid) {
	const reserve = actor.system.gear.reserve;
	return { "system.gear.reserve.items": reserve.items + paid.items, "system.gear.reserve.bonusItems": reserve.bonusItems + paid.bonusItems };
}

/**
 * Which Reserve pick a Request in a category spends (p223): the category's own, else one a Caliber rise gave, else none.
 * @param {Actor} actor
 * @param {string} category
 * @returns {"category"|"bonus"|null}
 */
export function reservePick(actor, category) {
	const reserve = actor.system.gear?.reserve;
	if ((reserve?.picks?.[category] ?? 0) > 0) return "category";
	return (reserve?.bonusPicks ?? 0) > 0 ? "bonus" : null;
}

/**
 * Spend a Reserve pick (−1), or give it back (+1).
 * @param {Actor} actor
 * @param {string} category
 * @param {"category"|"bonus"} pick reservePick's.
 * @param {number} change
 * @returns {Promise<Actor>}
 */
export function moveReservePick(actor, category, pick, change) {
	const reserve = actor.system.gear.reserve;
	return actor.update(pick === "category"
		? { [`system.gear.reserve.picks.${category}`]: reserve.picks[category] + change }
		: { "system.gear.reserve.bonusPicks": reserve.bonusPicks + change });
}

/**
 * Whether a rule holds only in a city (`when: {terrain: "urban"}`, p30): Procure's (p40). A Request reads the city from
 * its "Where the agent is" where the map doesn't say (F-211).
 * @param {object} rule
 * @returns {boolean}
 */
const cityRule = (rule) => [rule?.when?.terrain ?? []].flat().includes("urban");

/**
 * Make a Request check (p221): spend a Reserve pick and action dice equal to
 * the Caliber asked for, then roll d20 + the Request bonus against 10 ×
 * Caliber. No threat or error. Asking for money instead brings the result ×
 * $200 (p222). One of the agent's organization's Sites adds +4 and halves the
 * time; a Faction agent can't ask for more than its Tools allow (p221, p396). Teammates may pay some of the
 * dice, each asked through their own player (p221); the dice paid must come to the Caliber. Feats and abilities'
 * "request" effects add bonuses, roll the dice spent, open Caliber V, lower a code's DC or buy the success
 * (module/rules/gear-feats.js requestFeatures).
 * @param {Actor} actor An agent.
 * @returns {Promise<ChatMessage|null>}
 */
export async function requestCheck(actor) {
	if (!controls(actor) || !hasMissionAccess(actor)) return null;
	const system = actor.system;
	const reserve = system.gear.reserve;
	const { actorRules, rollerContext, ruleToggles, spendRuleUses, tickedRules, usesLeftFor } = await import("./feat-rules.js");
	const rules = actorRules(actor);
	// What the character and the map say: a mark such as Local Hero's home turf, and the terrain a city's abilities need
	// (Behind the Scenes, Procure, p32, p40; M111). Where the map doesn't say, those are boxes.
	const roller = rollerContext(actor, { rules });
	// Origins' Requests that cost no action dice, with uses left (Veteran, Contract Professional, Geek, p23–25), and not
	// known to be out of place (a city's, p30).
	const left = usesLeftFor(actor);
	const freeRules = rules.filter((rule) => rule.kind === "effect" && rule.key === "freeRequest" && left(rule) > 0 && matchWhen(rule.when, roller) !== false);
	const gearRules = (context, ticked) => ruleEffects(rules, REQUEST_SCOPES, { ...roller, ...context }, { ticked, usesLeft: left });
	// What feats and abilities do to it before the category's known (module/rules/gear-feats.js requestFeatures): Total
	// Control's Caliber V (p211) and a code's or software's lower Power Rating (p38, p210). A box not yet ticked counts
	// here, so the dialog offers what it would open (Procure's Caliber, in a city the map doesn't show; p40), and the
	// Request is held to what the ticked ones open once it's made.
	const unasked = new Set(gearRules({}).offered.filter((entry) => entry.rule.key !== "freeRequest").map((entry) => entry.ref));
	const before = gearRules({}, unasked).effects;
	const known = requestFeatures(before);
	// The boxes: the rules still undecided once the category's known, whichever it is (Local Hero's home turf, p209;
	// Technophile's bought success, p77). The free Requests are chosen on their own, one at most.
	// A city's box isn't one: the dialog's "Where the agent is" says whether they're in a city (Procure, p40; F-211).
	const offered = new Map();
	for (const gearCategory of ["", ...CATEGORY_LETTERS]) {
		for (const entry of gearRules({ gearCategory }).offered) if (entry.rule.key !== "freeRequest" && !cityRule(entry.rule)) offered.set(entry.ref, entry);
	}
	const featToggles = ruleToggles(actor, [...offered.values()]);
	// Procure treats the mission's Caliber as 1 higher, still at most IV (p40). A free Request that ignores the mission's
	// Caliber may ask for any a Request can reach (Executive Decision, p79; M106), checked once it's chosen.
	const missionCalibers = requestCaliberList(before);
	const everyCaliber = requestCalibers(Infinity, { caliberV: known.caliberV });
	const calibers = freeRequestCalibers(missionCalibers, everyCaliber, freeRules.some((rule) => rule.ignoreCaliber));
	if (!calibers.length) {
		warn("spycraft.request.noCaliber");
		return null;
	}
	const dice = agentDice(actor);
	// Teammates who could pay some of the dice (p221).
	const teammates = playerAgents().filter((agent) => agent !== actor && !agent.system.burned && agentDice(agent).value > 0);
	const organization = organizationOf(actor);
	const sites = organization?.system.active.sites ?? [];
	const codeCuts = Object.keys(REQUEST_POWERS).map((kind) => [kind, powerCutFor(known, kind)]).filter(([, cut]) => cut);
	// A Request to collect information about a covered-up event is harder by the Advocate's class level (Cover-Up, p32; F-260).
	const { coverUpChosen, coverUpOptions } = await import("./gc-asked-abilities.js");
	const form = await formDialog("request", {
		featToggles,
		coverUpOptions: coverUpOptions(),
		take10: known.take10,
		// Only the kinds a feat or ability counts lower: Cryptographer's codes, Master Key's codes and software (p38, p210).
		codeOptions: codeCuts.length ? [
			{ value: "", label: t("spycraft.request.codeNone") },
			...codeCuts.map(([kind, cut]) => ({ value: kind, label: t(`spycraft.request.codeKinds.${kind}`, { cut }) }))
		] : null,
		freeOptions: freeRules.length ? [
			{ value: "", label: t("spycraft.request.freeNone") },
			...freeRules.map((rule) => ({
				value: rule.ref,
				label: t("spycraft.request.freeOption", { name: rule.name, text: rule.text, left: left(rule), max: rule.uses?.max ?? "" })
			}))
		] : null,
		siteOptions: sites.length ? [
			{ value: "", label: t("spycraft.request.noSite") },
			...sites.map((site, index) => ({
				value: String(index),
				label: `${site.name || t(`spycraft.organization.sites.${site.key}`)} (${t(`spycraft.organization.siteRequests.${site.key}`)})`
			}))
		] : null,
		categoryOptions: CATEGORY_LETTERS.map((letter) => ({ value: letter, label: `${categoryLabel(letter)} (${reserve.picks[letter]})` })),
		category: CATEGORY_LETTERS.find((letter) => reserve.picks[letter] > 0) ?? "E",
		bonusPicks: reserve.bonusPicks,
		// Through t(), whose "(s)" plurals agree with the count (F-046).
		bonusPicksLine: reserve.bonusPicks ? t("spycraft.request.bonusPicks", { count: reserve.bonusPicks }) : "",
		caliberOptions: requestCaliberOptions(calibers),
		caliber: missionCalibers.at(-1) ?? calibers.at(-1),
		locationOptions: deliveryLocationOptions(),
		bonus: signed(system.request),
		dice: t("spycraft.check.diceLeft", { value: dice.value, die: dice.die }),
		teammates: teammates.map((agent) => ({ field: `team-${agent.id}`, name: agent.name, max: agentDice(agent).value }))
	}, t("spycraft.request.title"), { label: t("spycraft.request.roll"), icon: ICON });
	if (!form) return null;
	// A free Request that names its item brings it with no check, dice or Reserve pick (the Political feats, p206; F-183).
	const granting = form.cash ? null : freeRules.find((rule) => rule.ref === form.free && rule.grant) ?? null;
	if (granting) return grantFreeRequest(actor, granting, spendRuleUses);

	// A pick from the category's Reserve, or else one of the extras a Caliber rise gave.
	const category = String(form.category);
	const pick = reservePick(actor, category);
	if (!pick) {
		warn("spycraft.request.noReserve");
		return null;
	}
	const cash = Boolean(form.cash);
	const caliber = Math.clamp(Number(form.caliber) || 1, 1, calibers.at(-1));
	// A free Request costs no action dice, in the categories its origin names (any when it names none). Money costs none
	// anyway, so it spends no use.
	const free = cash ? null : freeRules.find((rule) => rule.ref === form.free) ?? null;
	// A city's free Request where the map doesn't say goes by "Where the agent is" (Behind the Scenes, p30, p32; F-261).
	if (free && cityRule(free) && roller.terrain === undefined && form.location !== "city") {
		warn("spycraft.request.freeCity", { name: free.name });
		return null;
	}
	const freeCategories = [free?.value ?? []].flat().filter((letter) => typeof letter === "string" && letter);
	if (free && freeCategories.length && !freeCategories.includes(category)) {
		warn("spycraft.request.freeCategory", { name: free.name, categories: freeCategories.map(categoryLabel).join(", ") });
		return null;
	}
	// Above the mission's Caliber only with a free Request that ignores it (Executive Decision, p79; M106).
	if (caliber > (missionCalibers.at(-1) ?? 0) && !free?.ignoreCaliber) {
		warn("spycraft.request.aboveCaliber", { caliber: caliberNumeral(caliber) });
		return null;
	}
	const paid = free || cash ? 0 : Math.clamp(Math.trunc(Number(form.diceSpent) || 0), 0, caliber);
	// What each teammate offered to pay, and the dice in all: the Caliber's worth (p221).
	const pledges = free || cash ? [] : teammates.map((agent) => ({ actor: agent, count: Math.clamp(Math.trunc(Number(form[`team-${agent.id}`]) || 0), 0, caliber) }))
		.filter((pledge) => pledge.count > 0);
	const pledged = pledges.reduce((sum, pledge) => sum + pledge.count, 0);
	if (!free && !cash && paid + pledged !== caliber) {
		warn("spycraft.request.diceShort", { dice: paid + pledged, caliber });
		return null;
	}
	if (!cash && !withinTools(actor, category, caliber)) return null;
	// A Site helps only its own kind of Request (Table 6.21, p396; M143): one of another category is no help, and the
	// item a granted pick brings must be one the Site serves (module/actions/pick-items.js).
	let site = cash || !form.site ? null : (sites[Number(form.site)] ?? null);
	if (site && !siteCategories(site.key).includes(category)) {
		warn("spycraft.request.siteCategory", { category: categoryLabel(category) });
		site = null;
	}
	// The feats' and abilities' part, now the category's known: money comes from no gear table, so a category's bonus
	// doesn't count for it (p68, p72).
	const ticked = tickedRules(form, featToggles);
	// Where the map doesn't say, the agent is in a city when the dialog's "Where the agent is" says so (p30, p40; F-211).
	const place = roller.terrain === undefined ? { terrain: form.location === "city" ? "urban" : "none" } : {};
	const after = gearRules({ gearCategory: cash ? "" : category, ...place }, ticked);
	const features = requestFeatures(after.effects);
	// A Caliber only a city opens (Procure's, p40; M111), when the agent isn't in one: the refusal says so.
	if (caliber > (requestCaliberList(after.effects).at(-1) ?? 0) && !free?.ignoreCaliber) {
		const city = appliedNames(gearRules({ gearCategory: category, terrain: "urban" }, ticked).applied.filter(cityRule), "requestCaliberUp");
		if (city) warn("spycraft.request.aboveCaliberCity", { caliber: caliberNumeral(caliber), names: city });
		else warn("spycraft.request.aboveCaliber", { caliber: caliberNumeral(caliber) });
		return null;
	}
	const codeKind = !cash && REQUEST_POWERS[form.codeKind] && powerCutFor(known, form.codeKind) ? String(form.codeKind) : "";
	if (codeKind && REQUEST_POWER_CATEGORIES[codeKind] !== category) {
		// Each kind says where it's found: a code among Tradecraft gear, software among Electronic (F-285).
		warn(codeKind === "software" ? "spycraft.request.softwareCategory" : "spycraft.request.codeCategory", { category: categoryLabel(REQUEST_POWER_CATEGORIES[codeKind]) });
		return null;
	}
	// Technophile's die buys an Electronic or Gadget Request's success (p77): its box ticked for another category, or
	// for money, stops the Request.
	const bought = features.autoSuccess;
	if (!bought && requestFeatures(gearRules({}, ticked).effects).autoSuccess) {
		warn("spycraft.request.buyCategory");
		return null;
	}
	// A code or software counts its Power Rating lower for the DC: a lower Caliber's (Master Key, p38; Cryptographer, p210).
	const dcCaliber = codeKind ? codeRequestCaliber(codeKind, caliber, powerCutFor(features, codeKind)) : caliber;
	const coverUp = cash ? null : coverUpChosen(form.coverUp);
	const caliberDc = requestDc(dcCaliber) + (coverUp?.dc ?? 0);
	// A free Request that succeeds by itself reaches only so high a DC: Behind the Scenes' 20, 30 or 40 (p32).
	// Executive Decision's and the Political feats' succeed at any DC (p79, p206; M106).
	const sure = freeRequestSure(free);
	if (sure && !free.always && !freeRequestReaches(caliberDc, free.max)) {
		warn("spycraft.sureSuccess.freeRequestTooHigh", { name: free.name, dc: caliberDc, most: free.max });
		return null;
	}
	// Teammates pay first, as one may refuse; then the agent's own. Dice spent on a Request pay any shaken surcharge
	// too (p344).
	const teamPaid = pledges.length
		? await teammatesPay(actor, pledges, { caliber: caliberNumeral(caliber), category: categoryLabel(category) }) : [];
	if (!teamPaid) return null;
	if (paid + bought && (await spendRollerDice(actor, paid + bought)) === false) {
		await refundTeammates(teamPaid);
		return null;
	}
	await moveReservePick(actor, category, pick, -1);
	await spendRuleUses(actor, free ? [...after.applied, free] : after.applied);
	// A free Request that takes time first, Behind the Scenes' hour with the supporters, moves the game clock (p32; F-156).
	const freeHours = Math.max(0, Number(free?.hours) || 0);
	const freeClock = freeHours ? await (await import("./own-gear.js")).clockHoursLine(actor, freeHours) : "";

	// Priority Request's and Local Hero's bonuses (p68, p72, p209). Office Gossip may take 10 in place of the d20 (p211).
	const featBonus = features.bonus ? ` + ${features.bonus}` : "";
	const took10 = known.take10 && Boolean(form.take10);
	const roll = await new Roll(`${took10 ? "10" : "1d20"} + ${system.request}${site ? ` + ${SITE_REQUEST_BONUS}` : ""}${featBonus}`).evaluate();
	const rolls = [roll];
	let total = roll.total;
	// Halls of Power: the dice the requester spent are rolled and added too (p78).
	if (features.rollDice && paid) {
		const extra = await rollRollerDice(actor, paid);
		rolls.push(extra);
		total += extra.total;
	}
	const dc = cash ? null : caliberDc;
	const success = cash || Boolean(bought) || sure || total >= dc;
	let delivery = null;
	if (success) {
		// Gear whose details were delayed isn't asked for here: it's finalized from the gear itself (finalizeDelayedGear, p222).
		const kind = cash && form.electronic ? "electronicFunds" : "standard";
		// Procure's Reserve picks arrive in half the time; money isn't a pick (p40). The Political feats' are there at once
		// (p206; M106).
		delivery = free?.noDelay ? { roll: null, text: t("spycraft.request.atOnce") }
			: await rollDelivery(String(form.location), kind, Number(Boolean(site)) + Number(!cash && Boolean(after.effects.requestDeliveryHalf)));
	}
	// Money asked for joins the agent's cash on hand (p222), a Financier's 20% more (p25).
	const cashAmount = cash ? withBonus(total * REQUEST_CASH_PER_POINT, Number(system.featEffects?.cashInBonus) || 0) : 0;
	if (cash && success) await recordCash(actor, cashAmount, t("spycraft.cash.reasons.request"));
	const granted = !success ? t("spycraft.request.denied")
		: cash ? t("spycraft.request.cashGranted", { amount: cashAmount.toLocaleString(game.i18n.lang), time: delivery.text })
			: t("spycraft.request.granted", { time: delivery.text });
	const lines = [granted];
	if (free) lines.push(t("spycraft.request.freeLine", { name: free.name }));
	if (freeClock) lines.push(freeClock);
	if (sure) lines.push(free.always ? t("spycraft.sureSuccess.freeRequestAlways", { name: free.name })
		: t("spycraft.sureSuccess.freeRequestSure", { name: free.name, most: free.max }));
	const named = (key) => appliedNames(after.applied, key);
	if (took10) lines.push(t("spycraft.request.took10", { names: named("requestTake10") }));
	if (features.bonus) lines.push(t("spycraft.request.featBonus", { names: named("categoryRequestBonus"), bonus: signed(features.bonus) }));
	if (rolls.length > 1) lines.push(t("spycraft.request.diceRolled", { names: named("requestDiceRolled"), total: rolls[1].total }));
	if (dcCaliber !== caliber) lines.push(t("spycraft.request.codeLine", { names: named(codeKind === "software" ? "softwareRequestCut" : "codeRequestCut"), caliber: caliberNumeral(dcCaliber) }));
	if (bought) lines.push(t("spycraft.request.boughtLine", { names: named("gearAutoSuccess"), dice: bought }));
	if (coverUp) lines.push(t("spycraft.askedAbilities.coverUp.reason", { event: coverUp.event, dc: coverUp.dc, by: coverUp.by }));
	if (success && !cash && after.effects.requestDeliveryHalf) lines.push(t("spycraft.request.halfDelivery", { names: named("requestDeliveryHalf") }));
	if (site) {
		lines.push(t("spycraft.request.siteLine", {
			site: site.name || t(`spycraft.organization.sites.${site.key}`), requests: t(`spycraft.organization.siteRequests.${site.key}`), bonus: SITE_REQUEST_BONUS
		}));
	}
	if (teamPaid.length) {
		lines.push(t("spycraft.request.teammatesPaid", { names: teamPaid.map((entry) => `${entry.actor.name} (${entry.count})`).join(", ") }));
	}
	const outcome = lines.join(" ");
	const content = await renderCard("gear-card", {
		title: cash ? t("spycraft.request.cashCard", { name: actor.name }) : t("spycraft.request.card", {
			name: actor.name,
			caliber: caliberNumeral(caliber),
			category: categoryLabel(category)
		}),
		result: dc === null ? String(total) : t("spycraft.request.result", { total, dc }),
		outcome,
		success
	});
	// A granted pick's item is added from its card (module/actions/pick-items.js).
	const flags = success && !cash ? pickItemFlag(actor, { category, caliber, source: "request", site: site?.key ?? "" }) : undefined;
	return postCard(actor, content, { rolls: [...rolls, ...(delivery?.roll ? [delivery.roll] : [])], flags });
}

/**
 * A free Request that names its item (the Political feats, p206; F-183): Political Clout's invitation, Political Favors'
 * extradition and Political Immunity's legal immunity, each at Power Rating 6 where it has one. No Request check is
 * made, so no action dice or Reserve pick are spent (p221), the mission's Caliber doesn't hold it, and it's there at
 * once. Its card brings the item named (pick-items.js choicesFor, grantChoices), or makes the extradition no table lists.
 * @param {Actor} actor
 * @param {object} rule The feat's freeRequest rule, with its `grant`.
 * @param {(actor: Actor, rules: object[]) => Promise<void>} spendRuleUses
 * @returns {Promise<ChatMessage|null>}
 */
async function grantFreeRequest(actor, rule, spendRuleUses) {
	const grant = { ...rule.grant, label: rule.name };
	let uuid = "";
	if (!grant.make) {
		const { pickCatalog } = await import("../apps/pack-entries.js");
		const choices = grantChoices(await pickCatalog({ world: true, fields: ["system.powerRating"] }), grant);
		if (!choices.length) {
			warn("spycraft.request.grantNone", { feat: rule.name });
			return null;
		}
		if (choices.length === 1) uuid = choices[0].uuid;
	}
	await spendRuleUses(actor, [rule]);
	const content = await renderCard("gear-card", {
		title: t("spycraft.request.grantCard", { name: actor.name, feat: rule.name }),
		result: "",
		outcome: t("spycraft.request.grantLine", { feat: rule.name, text: rule.text }),
		success: true
	});
	return postCard(actor, content, { flags: pickItemFlag(actor, { category: "", caliber: 5, source: "request", uuid, grant }) });
}

/**
 * A Request check made outside the Request dialog (Security Detail's new detail, p79; Sources, p47): d20 + the Request
 * bonus + the feats' and abilities' bonus that counts with the category (requestCheck's, for money). Office Gossip may
 * take 10 in place of the d20 (p211), and the player is asked. A bought success (Technophile, p77) is never offered here.
 * @param {Actor} actor An agent.
 * @param {object} [options]
 * @param {string} [options.category=""] The gear category asked for, "" for none.
 * @param {number} [options.bonus] The check's own bonus, in place of the agent's Request bonus (Sources', p47).
 * @returns {Promise<{roll: Roll, lines: string[], effects: object, applied: object[]}>} The roll, the card's lines
 *   naming what changed it, and the rules' effects and those applied (ruleEffects').
 */
export async function plainRequestRoll(actor, { category = "", bonus = Number(actor.system.request) || 0 } = {}) {
	const { actorRules, rollerContext, spendRuleUses, usesLeftFor } = await import("./feat-rules.js");
	// Only what certainly applies, with what the character and the map say (Local Hero's home turf, p209; M111).
	const rules = actorRules(actor);
	const after = ruleEffects(rules, REQUEST_SCOPES, { ...rollerContext(actor, { rules }), gearCategory: category }, { usesLeft: usesLeftFor(actor) });
	const features = requestFeatures(after.effects);
	const named = (key) => appliedNames(after.applied, key);
	const took10 = features.take10 && (await confirm(t("spycraft.request.take10"), t("spycraft.request.take10Ask", { names: named("requestTake10") })));
	await spendRuleUses(actor, after.applied);
	const featBonus = features.bonus ? ` + ${features.bonus}` : "";
	const roll = await new Roll(`${took10 ? "10" : "1d20"} + ${bonus}${featBonus}`).evaluate();
	const lines = [];
	if (took10) lines.push(t("spycraft.request.took10", { names: named("requestTake10") }));
	if (features.bonus) lines.push(t("spycraft.request.featBonus", { names: named("categoryRequestBonus"), bonus: signed(features.bonus) }));
	return { roll, lines, effects: after.effects, applied: after.applied };
}

/**
 * The effect scopes a Gear check reads: the "fieldGear" effects it shares with Request checks, and its own "gearCheck"
 * ones (Personal Stash's bonus and free check at home, p199).
 */
const GEAR_CHECK_SCOPES = Object.freeze(["fieldGear", "gearCheck"]);

/**
 * Make a Gear check (p222): spend a Reserve Common Item and roll d20 + the
 * Gear check bonus. Over 20, the agent brought the item after all. Personal
 * Stash adds the Gear feats at home, and once a session spends no Common Item
 * there (p199).
 * @param {Actor} actor An agent.
 * @returns {Promise<ChatMessage|null>}
 */
export async function gearCheck(actor) {
	if (!controls(actor) || !hasMissionAccess(actor)) return null;
	// Under Long-Term Gear, Gear checks aren't used: every Common Item is gained in the Intel Phase (p224).
	if (keepsGear(actor)) {
		warn("spycraft.longTerm.noGearChecks");
		return null;
	}
	// The "fieldGear" rules it shares with Request checks, asked about as boxes: Technophile's die buys the success (p77).
	// A Gear check names no category, so theirs never rules one out.
	const { actorRules, ruleToggles, spendRuleUses, tickedRules, usesLeftFor } = await import("./feat-rules.js");
	const rules = actorRules(actor);
	const usesLeft = usesLeftFor(actor);
	const offered = ruleEffects(rules, GEAR_CHECK_SCOPES, {}, { usesLeft }).offered;
	const hasItem = reserveItemCount(actor) > 0;
	// With no Common Item left, only a check that spends none may be made.
	if (!hasItem && !offered.some((entry) => entry.rule.key === "gearCheckFree" || entry.rule.key === "gearCheckSure")) {
		warn("spycraft.gearCheck.noItems");
		return null;
	}
	const featToggles = ruleToggles(actor, offered);
	const form = await formDialog("gear-check", { bonus: signed(actor.system.gearCheck), featToggles }, t("spycraft.gearCheck.title"), {
		label: t("spycraft.gearCheck.roll"), icon: ICON
	});
	if (!form) return null;
	const after = ruleEffects(rules, GEAR_CHECK_SCOPES, {}, { usesLeft, ticked: tickedRules(form, featToggles) });
	// Improvisation: the item's made out of what's at hand, with no roll and no Reserve item, as a full action (p40, p44;
	// M106).
	if (after.effects.gearCheckSure) {
		const sureRules = after.applied.filter((rule) => rule.key === "gearCheckSure");
		await spendRuleUses(actor, sureRules);
		const { takeAction } = await import("./combat-actions.js");
		await takeAction(actor, "full");
		const content = await renderCard("gear-card", {
			title: t("spycraft.gearCheck.cardUnnamed", { name: actor.name }),
			result: "",
			outcome: t("spycraft.gearCheck.improvised", { names: appliedNames(sureRules) }),
			success: true
		});
		return postCard(actor, content);
	}
	const free = Boolean(after.effects.gearCheckFree);
	if (!free && !hasItem) {
		warn("spycraft.gearCheck.noItems");
		return null;
	}
	const bought = autoSuccessPrice(after.effects);
	if (bought && (await spendRollerDice(actor, bought)) === false) return null;
	if (!free) await actor.update(spendReserveItems(actor, 1).update);
	await spendRuleUses(actor, after.applied);
	const { roll, success: rolled, lines } = await rollGearCheck(actor, { rules: after });
	const success = Boolean(bought) || rolled;
	const outcome = [t(success ? "spycraft.gearCheck.found" : free ? "spycraft.gearCheck.notFoundFree" : "spycraft.gearCheck.notFound", { total: roll.total }), ...lines];
	const named = (key) => appliedNames(after.applied, key);
	if (free) outcome.push(t("spycraft.gearCheck.free", { names: named("gearCheckFree") }));
	if (bought) outcome.push(t("spycraft.gearCheck.bought", { dice: bought }));
	const content = await renderCard("gear-card", {
		title: t("spycraft.gearCheck.cardUnnamed", { name: actor.name }),
		result: "",
		outcome: outcome.join(" "),
		success
	});
	return postCard(actor, content, { rolls: [roll] });
}

/**
 * Roll a Gear check (p222): d20 + the character's Gear check bonus + what their "gearCheck" rules add (Personal Stash's
 * Gear feats at home, p199) + any bonus of the caller's own (an improvised weapon search's, p181). It succeeds on
 * GEAR_CHECK_TARGET or more. A check with a dialog of its own (gearCheck) brings the rules its boxes gave, their uses
 * spent; any other check (Forage, p75; the improvised search, p349) works out the bonus rules here (gearCheckBonuses).
 * @param {Actor} actor
 * @param {object} [options]
 * @param {{effects: object, applied: object[]}|null} [options.rules] The check's rules, as ruleEffects gave them.
 * @param {number} [options.bonus=0] The caller's own bonus, which its card names.
 * @param {string} [options.title] The title of the question about the rules' bonuses, when one is asked.
 * @returns {Promise<{roll: Roll, success: boolean, lines: string[]}>} `lines` names the rules' bonus, if any, for the card.
 */
export async function rollGearCheck(actor, { rules = null, bonus = 0, title = t("spycraft.gearCheck.title") } = {}) {
	const { effects, applied } = rules ?? await gearCheckBonuses(actor, title);
	const featBonus = Math.trunc(Number(effects.gearCheckBonus) || 0);
	const own = Math.trunc(Number(bonus) || 0);
	const roll = await new Roll(["1d20", actor.system.gearCheck ?? 0, ...[featBonus, own].filter(Boolean)].join(" + ")).evaluate();
	const lines = featBonus ? [t("spycraft.gearCheck.featBonus", { names: appliedNames(applied, "gearCheckBonus"), bonus: signed(featBonus) })] : [];
	return { roll, success: roll.total >= GEAR_CHECK_TARGET, lines };
}

/**
 * A Gear check's bonus rules when it has no dialog of its own: those whose circumstances hold, and those the player
 * ticks of the ones that can't be told (Personal Stash's at home, p199), their uses spent. Closing the question ticks
 * none, since the check's cost is already paid.
 * @param {Actor} actor
 * @param {string} title
 * @returns {Promise<{effects: object, applied: object[]}>}
 */
async function gearCheckBonuses(actor, title) {
	const { actorRules, ruleToggles, spendRuleUses, usesLeftFor } = await import("./feat-rules.js");
	const rules = actorRules(actor);
	const usesLeft = usesLeftFor(actor);
	const offered = ruleEffects(rules, "gearCheck", {}, { usesLeft }).offered.filter((entry) => entry.rule.key === "gearCheckBonus");
	const toggles = ruleToggles(actor, offered);
	const picked = toggles.length ? await chooseMany({
		title, icon: ICON, hint: t("spycraft.gearCheck.bonusHint"), ok: t("spycraft.gearCheck.roll"),
		entries: toggles.map((toggle) => ({
			id: `rule${toggle.index}`, checked: toggle.likely,
			label: `${[toggle.name, toggle.text].filter(Boolean).join(": ")}${toggle.value ? ` (${toggle.value})` : ""}`
		}))
	}) : null;
	const ticked = new Set(toggles.filter((toggle) => picked?.has(`rule${toggle.index}`)).map((toggle) => toggle.ref));
	const after = ruleEffects(rules, "gearCheck", {}, { usesLeft, ticked });
	const applied = after.applied.filter((rule) => rule.key === "gearCheckBonus");
	await spendRuleUses(actor, applied);
	return { effects: { gearCheckBonus: after.effects.gearCheckBonus }, applied };
}

/**
 * The Caliber rose by some steps: each player's agent gains 1 Reserve pick
 * and 3 Reserve Common Items per step (p223), logged in or not.
 * @param {number} steps
 */
export async function grantCaliberRise(steps) {
	const { picks, items } = caliberRiseReserve(steps);
	if (!picks && !items) return;
	await Actor.implementation.updateDocuments(playerAgents().map((actor) => ({
		_id: actor.id,
		"system.gear.reserve.bonusPicks": actor.system.gear.reserve.bonusPicks + picks,
		"system.gear.reserve.bonusItems": actor.system.gear.reserve.bonusItems + items
	})));
}

/** The fields an owned item points with at the item it's installed in, loaded into or housed in. */
const ATTACHMENT_FIELDS = ["installedIn", "weapon", "housing", "includedWith"];

/**
 * An agent's mission gear (p224): what came from mission, team, Request,
 * Reputation and bundle picks, and what's installed in, loaded into or housed
 * in it, since upgrades stay with their item (p214). Personal gear attached
 * to it stays, and is detached.
 * @param {Actor} actor
 * @returns {{ids: string[], detach: object[]}} Items to delete, and updates for the ones to detach.
 */
function missionGearOf(actor) {
	// Under Long-Term Gear a Freelance agent keeps what they chose, were sent or built (p224): only the bundle's and
	// an origin's gear goes back.
	const returned = (source) => (keepsGear(actor) ? atMissionEnd(source) === "return" : MISSION_SOURCES.includes(source));
	// 1,000 Faces' personas last until the mission ends (p36; M109).
	const forMission = (item) => returned(item.system.pick?.source ?? "") || Boolean(item.flags?.[SYSTEM_ID]?.persona?.untilMission);
	return withAttachments(actor, actor.items.filter(forMission));
}

/**
 * Whether Long-Term Gear holds for an agent (p224): the world's optional rule is on, and they're Freelance.
 * @param {Actor} actor
 * @returns {boolean}
 */
export const keepsGear = (actor) => actor?.type === "agent"
	&& longTermGearApplies({ setting: getSetting(SETTINGS.longTermGear), allegiance: actor.system.allegiance });

/**
 * At a mission's end under Long-Term Gear (p224): the gear an agent chose, was sent or built is theirs from now on,
 * left behind until they bring it on a mission again.
 * @param {Actor} actor
 * @returns {Promise<number>} The items kept.
 */
async function keepMissionGear(actor) {
	if (!keepsGear(actor)) return 0;
	const updates = actor.items.filter((item) => atMissionEnd(item.system.pick?.source ?? "") === "keep")
		.map((item) => ({ _id: item.id, "system.pick.source": KEPT_SOURCE, "system.pick.delayed": false, "system.carried": false }));
	if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
	return updates.length;
}

/**
 * Bring a piece of kept gear on the mission, as one of the agent's picks, or leave it behind again (p224). The picks
 * brought are held to the class and Charisma picks in all, which the loadout warns of.
 * @param {Item} item An agent's gear.
 * @param {boolean} bring
 * @returns {Promise<boolean>} Whether it changed.
 */
export async function bringKeptGear(item, bring) {
	const actor = item?.parent;
	if (!actor?.isOwner || !keepsGear(actor)) return false;
	const source = item.system.pick?.source ?? "";
	if (bring ? source !== KEPT_SOURCE : atMissionEnd(source) !== "keep") return false;
	await item.update({ "system.pick.source": bring ? "mission" : KEPT_SOURCE, "system.carried": bring });
	return true;
}

/**
 * Items and what's installed in, loaded into or housed in them, which go with them (p214). Personal gear attached to
 * them stays, and is detached.
 * @param {Actor} actor
 * @param {Item[]} items
 * @returns {{ids: string[], detach: object[]}} Items to delete, and updates for the ones to detach.
 */
function withAttachments(actor, items) {
	const ids = new Set(items.map((item) => item.id));
	const attachedTo = (item) => ATTACHMENT_FIELDS.filter((field) => ids.has(item.system[field]));
	// Follow the attachments down: a face shield in a helmet that came with a returned vest goes too.
	let more;
	do {
		more = actor.items.filter((item) => !ids.has(item.id) && !isKeptSource(item.system.pick?.source) && attachedTo(item).length);
		for (const item of more) ids.add(item.id);
	} while (more.length);
	const detach = actor.items.filter((item) => !ids.has(item.id) && attachedTo(item).length)
		.map((item) => ({ _id: item.id, ...Object.fromEntries(attachedTo(item).map((field) => [`system.${field}`, ""])) }));
	return { ids: [...ids], detach };
}

/**
 * Hand items back, with what goes with them, as a gear swap or sale does (p222–224). Weapons kept start loaded.
 * @param {Actor} actor
 * @param {Item[]} items
 * @returns {Promise<number>} Items removed.
 */
export async function removeGear(actor, items) {
	const { ids, detach } = withAttachments(actor, items);
	return removeItems(actor, ids, detach);
}

/**
 * Delete items and detach what was attached to them, and load the weapons kept.
 * @param {Actor} actor
 * @param {string[]} ids
 * @param {object[]} detach
 * @returns {Promise<number>}
 */
async function removeItems(actor, ids, detach) {
	if (ids.length) await actor.deleteEmbeddedDocuments("Item", ids);
	const updates = new Map();
	for (const update of [...detach, ...refillUpdates(actor, new Set(ids))]) updates.set(update._id, { ...updates.get(update._id), ...update });
	if (updates.size) await actor.updateEmbeddedDocuments("Item", [...updates.values()]);
	return ids.length;
}

/**
 * Take an agent's mission gear back (p224), as the end of a mission does, or
 * when the agent is burned and loses all access to it (p442). Their Possessions
 * stay, and weapons kept start loaded. GM only.
 * @param {Actor} actor
 * @returns {Promise<number>} Items removed.
 */
export async function returnMissionGear(actor) {
	if (!game.user.isGM || actor?.type !== "agent") return 0;
	const { ids, detach } = missionGearOf(actor);
	return removeItems(actor, ids, detach);
}

/** The Intel Phase leftovers an agent records, reset to their defaults at the end of a mission. */
const MISSION_GEAR_FIELDS = ["reserve", "teamPick", "upgradeTrades", "missionItems", "bundleItems", "sold"];

/**
 * What selling mission gear and Common Items costs an agent at the mission's end (p224): Reputation or Net Worth
 * for each, whatever they hold. The update lowers it.
 * @param {Actor} actor
 * @returns {object} An empty update when nothing was sold.
 */
function soldGearUpdate(actor) {
	const sold = actor.system.gear.sold ?? [];
	if (!sold.length) return {};
	const key = standingKey(actor.system.allegiance);
	const loss = sold.reduce((sum, entry) => sum + (entry[key] ?? 0), 0);
	return loss ? { [`system.${key}`]: actor.system[key] - loss } : {};
}

/** @returns {object} The update that resets MISSION_GEAR_FIELDS. */
function clearedGear() {
	const gear = AgentModel.schema.getField("gear");
	return Object.fromEntries(MISSION_GEAR_FIELDS.map((key) => [`system.gear.${key}`, gear.getField(key).getInitialValue({})]));
}

/** End Mission and New Mission, one at a time: each changes every agent, so a second press meanwhile is turned away (M217). */
const turning = onceAtATime();

/**
 * End the mission (p224): every agent loses their mission gear and this
 * mission's Common Items, Reserve, team pick and upgrade trades. Possessions
 * and personal Common Items stay. Mission gear sold costs Reputation or Net
 * Worth now (p224). Agents and NPCs heal temporary attribute damage and
 * exposure. The GM confirms first.
 * @returns {Promise<number|null>} Items removed, or null if cancelled.
 */
export const endMission = () => turning("mission", runMissionEnd, null);

/** endMission, asked once at a time. */
async function runMissionEnd() {
	const gear = game.actors.filter((actor) => actor.type === "agent").map((actor) => ({ actor, ...missionGearOf(actor) }));
	const count = gear.reduce((sum, { ids }) => sum + ids.length, 0);
	const confirmed = await spycraftDialog.confirm({
		window: { title: t("spycraft.dice.endMission") },
		content: `<p>${t("spycraft.dice.endMissionConfirm", { count })}</p>`
	});
	if (!confirmed) return null;
	// Each feature's own step (module/actions/mission-steps.js MISSION_END_ORDER).
	await runMissionSteps("end", { agents: gear.map(({ actor }) => actor) });
	ui.notifications.info(t("spycraft.dice.endMissionDone", { count }));
	return count;
}

/**
 * End Mission's reset (p19, p224): the Intel Phase leftovers go back to their defaults, mission gear sold costs
 * Reputation or Net Worth, and temporary attribute damage heals, an NPC's as much as an agent's.
 * @param {{agents: Actor[]}} context
 */
async function resetAtMissionEnd({ agents }) {
	const healed = healedAttributes();
	const cleared = { ...clearedGear(), ...healed };
	// Sales show the GC's note on whoever they burn (module/actions/mission.js), as any fall in standing does.
	const charges = agents.map((actor) => ({ actor, items: actor.system.gear.sold?.length ?? 0, update: soldGearUpdate(actor) }));
	// An open Impending Doom's contagion keeps what it did (p57; M139).
	const kept = (actor) => {
		const held = doomHeldDamage(actor);
		return Object.keys(held).length ? healedAttributes(held) : {};
	};
	await Actor.implementation.updateDocuments(charges.map(({ actor, update }) => ({ _id: actor.id, ...cleared, ...kept(actor), ...update })));
	await Promise.all(charges.filter(({ items }) => items).map(({ actor, items }) => {
		const key = standingKey(actor.system.allegiance);
		return postNote(actor, t("spycraft.sell.charged", { name: actor.name, items, now: formatStanding(key, actor.system[key]) }), { mode: "gm" });
	}));
	await Promise.all(actorsInPlay({ allScenes: true, type: "npc" })
		.filter((actor) => Object.entries(healed).some(([path, value]) => (foundry.utils.getProperty(actor._source, path) ?? value) !== value))
		.map((actor) => actor.update(healed)));
}

/** End Mission refills every NPC's weapons, world actors and each scene's unlinked tokens alike (p447; M125). */
async function refillNpcs() {
	const npcs = new Set([...game.actors.filter((actor) => actor.type === "npc"), ...actorsInPlay({ allScenes: true, type: "npc" })]);
	await Promise.all([...npcs].map((npc) => {
		const updates = refillUpdates(npc);
		return updates.length ? npc.updateEmbeddedDocuments("Item", updates) : null;
	}));
}

/**
 * Start a new mission at a Caliber the GM chooses (p429).
 * @returns {Promise<number|null>} The Caliber set, or null if cancelled.
 */
export const newMission = () => turning("mission", runMissionStart, null);

/** newMission, asked once at a time. */
async function runMissionStart() {
	const current = getSetting(SETTINGS.missionCaliber);
	const label = t("spycraft.dice.newMission");
	const form = await formDialog("new-mission", {
		caliberOptions: CALIBERS.map((caliber) => ({ value: caliber, label: caliberNumeral(caliber) })),
		caliber: current
	}, label, { label, icon: "fa-solid fa-flag", okIcon: "fa-solid fa-flag" });
	if (!form) return null;
	// The Intel Phase is a scene of its own, so the last scene ends first, unless the GC has just ended it, as End Scene
	// isn't safe twice (a Debt's collectors). First, too, since End Scene closes an Intel Phase (F-079).
	if (form.endScene) await endScene();
	// A conflict left running would keep its floor under stress, its ranges and its drivers' actions into the new
	// mission: the GC may end each with no winner first (M157).
	const { clearEndedConflicts, endRunningConflicts } = await import("./conflict.js");
	await endRunningConflicts();
	// The ended ones leave the window, unless a change still waits on them (M161 item 5).
	await clearEndedConflicts();
	const caliber = Math.clamp(Number(form.caliber) || current, Math.min(...CALIBERS), Math.max(...CALIBERS));
	// Under Long-Term Gear a Freelance agent's cash on hand is kept (p224): what's left now is carried into the mission.
	const carried = game.actors.filter(keepsGear).map((actor) => ({ actor, amount: carriedCash(actor.system.cashOnHand) }));
	await setSetting(SETTINGS.missionCaliber, caliber);
	// A new mission: what feats and abilities allow once a mission may happen again.
	await setSetting(SETTINGS.missionCount, (getSetting(SETTINGS.missionCount) ?? 1) + 1);
	// Each feature's own step (module/actions/mission-steps.js MISSION_START_ORDER).
	await runMissionSteps("start", { caliber, carried });
	return caliber;
}

/** Called during init: End Mission's and New Mission's steps that are the gear system's own, or have no home of their own. */
export function registerMissionGear() {
	// Weapons kept for the next mission, such as Possessions, start it loaded (module/actions/ammo.js).
	registerMissionEnd(({ agents }) => Promise.all(agents.map(returnMissionGear)), { order: MISSION_END_ORDER.returnGear });
	// So do NPCs' weapons, each NPC or token its own (p447; M125).
	registerMissionEnd(refillNpcs, { order: MISSION_END_ORDER.refillNpcs });
	// Under Long-Term Gear, a Freelance agent keeps the rest (p224).
	registerMissionEnd(({ agents }) => Promise.all(agents.map(keepMissionGear)), { order: MISSION_END_ORDER.keepGear });
	registerMissionEnd(resetAtMissionEnd, { order: MISSION_END_ORDER.reset });
	// The new mission's Spending Cash comes on top of what was carried (p224).
	registerMissionStart(async ({ carried }) => {
		for (const { actor, amount } of carried) if (amount) await recordCash(actor, amount, t("spycraft.cash.reasons.carried"));
	}, { order: MISSION_START_ORDER.carriedCash });
	// A targeted agent risks a Marked for Death event (p442), as the other features' resets run (MISSION_START_ORDER).
	registerMissionStart(() => rollLiquidations(), { order: MISSION_START_ORDER.resets });
}

/**
 * An agent targeted for liquidation risks a Marked for Death event at the
 * start of each mission (p442): 1d20 of 4 + 1 per consecutive mission
 * targeted, or less. The rolls go to the GM.
 */
async function rollLiquidations() {
	for (const actor of playerAgents().filter((agent) => agent.system.standing === "targeted")) {
		const target = liquidationTarget(actor.system.liquidationMissions);
		const roll = await new Roll("1d20").evaluate();
		const marked = roll.total <= target;
		const text = t(marked ? "spycraft.mission.markedForDeath" : "spycraft.mission.notMarked", { name: actor.name, roll: roll.total, target });
		// The event comes free, prompted by the rule, with their own Faction or network the aggressors (p399, p442).
		if (marked) {
			const { postMarkedPrompt } = await import("./events.js");
			await postMarkedPrompt(actor, text, roll);
		} else {
			await postNote(actor, text, { rolls: [roll], mode: "gm" });
		}
	}
}
