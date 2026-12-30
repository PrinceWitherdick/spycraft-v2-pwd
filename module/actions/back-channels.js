import { postCard, postNote, renderCard } from "../chat/cards.js";
import { MAX_CALIBER } from "../config.js";
import { signed, t, warn } from "../i18n.js";
import { ANSWER_TIMEOUT, answerBy, askOrRun, askAnswerer } from "../queries.js";
import {
	PLEDGE_FLAG, SOURCES_CATEGORIES, SOURCES_HOURS, TOTAL_CONTROL, afterDiscard, discardCount, sourcesBonus, sourcesKinds, totalControlRefusal
} from "../rules/back-channels.js";
import { requestDc } from "../rules/core-tables.js";
import { markedIn } from "../rules/epochs.js";
import { appliedNames, ruleEffects } from "../rules/feat-rules.js";
import { caliberNumeral } from "../rules/wealth.js";
import { SETTINGS, getSetting } from "../settings.js";
import { categoryLabel } from "../sheets/gear-labels.js";
import { SYSTEM_ID } from "../system-id.js";
import { adjustAgentDice, agentDice, playerAgents, registerSessionStart } from "./action-dice.js";
import { inIntelPhase } from "./campaign.js";
import { askFields, chooseOption, confirm } from "./check.js";
import { refuse } from "./check-results.js";
import { actorRules, epochs, registerActionPart, rollerContext, usesLeftFor } from "./feat-rules.js";
import {
	REQUEST_SCOPES, controls, deliveryLocationOptions, hasMissionAccess, moveReservePick, requestCaliberList,
	plainRequestRoll, requestCaliberOptions, reservePick, rollDelivery
} from "./gear.js";
import { pickItemFlag } from "./pick-items.js";

/**
 * M91: back channels, the Foundry side (module/rules/back-channels.js).
 * - Sources (Sleuth, p47), an action rule's `sources` ({stage, level}): the player picks what to ask the informants for
 *   (by the stage), its Caliber and where it's delivered. The Request check spends a Reserve pick of the item's
 *   category (or one a Caliber rise gave) and no action dice, and rolls d20 + the Request bonus with the class level in
 *   place of the career level, plus the feats' and abilities' Request bonus for that category. Faction Tools and Sites
 *   don't count. A granted card adds only an item of the kind asked for, and skill training at any time.
 * - Total Control (p211), an action rule's `caliberRise`: in the Intel Phase, once a mission for the team, the player
 *   picks the member who pays. That member's player is asked, discards 2 action dice, and is marked (the `totalControl`
 *   flag, {mission}); the GC's client raises the Caliber by 1, with its Reserve picks and Common Items (p223) but no GC
 *   dice, which are only for the GC's own rises (p400). As each later session of the mission starts, the marked
 *   member starts with 2 dice fewer (a session-start part, module/actions/action-dice.js registerSessionStart).
 */

/** The queries: the paying member's player is asked, and the GC's client raises the Caliber. */
const PLEDGE_QUERY = `${SYSTEM_ID}.totalControlPledge`;
const RAISE_QUERY = `${SYSTEM_ID}.totalControlRaise`;

/* -------------------------------------------- */
/*  Sources                                      */
/* -------------------------------------------- */

/**
 * What the feats' and abilities' Request rules give with a category asked for (module/rules/gear-feats.js).
 * @param {Actor} actor
 * @param {string} category "" for none.
 */
function requestEffects(actor, category) {
	// With what the character and the map say, as the Request dialog reads them: a city's terrain (Procure, p40; M111).
	const rules = actorRules(actor);
	return ruleEffects(rules, REQUEST_SCOPES, { ...rollerContext(actor, { rules }), gearCategory: category }, { usesLeft: usesLeftFor(actor) });
}

/**
 * Ask what to ask the sources for (p47). Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<object|false>}
 */
async function prepareSources(actor, rule) {
	if (!controls(actor) || !hasMissionAccess(actor)) return false;
	const kinds = sourcesKinds(rule.sources?.stage).filter((kind) => reservePick(actor, SOURCES_CATEGORIES[kind]));
	if (!kinds.length) return refuse("spycraft.backChannels.noReserve", { name: actor.name });
	// Procure's higher Caliber and Total Control's Caliber V count as for any Request (p40, p211).
	const calibers = requestCaliberList(requestEffects(actor, "").effects);
	if (!calibers.length) return refuse("spycraft.request.noCaliber");
	const bonus = sourcesBonus({ request: actor.system.request, careerLevel: actor.system.careerLevel, classLevel: rule.sources?.level });
	const form = await askFields({
		title: t("spycraft.backChannels.sourcesTitle", { name: actor.name }),
		icon: "fa-solid fa-user-secret",
		hint: t("spycraft.backChannels.sourcesHint", { bonus: signed(bonus), hours: SOURCES_HOURS }),
		fields: [
			{
				name: "kind", label: t("spycraft.backChannels.kind"), value: kinds[0],
				options: kinds.map((kind) => ({
					value: kind, label: t(`spycraft.backChannels.kinds.${kind}`, { category: categoryLabel(SOURCES_CATEGORIES[kind]) })
				}))
			},
			{
				name: "caliber", label: t("spycraft.request.caliber"), value: calibers.at(-1),
				options: requestCaliberOptions(calibers)
			},
			{ name: "location", label: t("spycraft.request.location"), options: deliveryLocationOptions(), value: "city" }
		],
		ok: t("spycraft.backChannels.ask")
	});
	if (!form) return false;
	const kind = kinds.includes(form.kind) ? String(form.kind) : kinds[0];
	const caliber = Math.clamp(Number(form.caliber) || 1, 1, calibers.at(-1));
	return { kind, category: SOURCES_CATEGORIES[kind], caliber, location: String(form.location || "city"), bonus };
}

/**
 * Spend the Reserve pick, whatever the check's result (p221).
 * @param {Actor} actor
 * @param {object} _rule
 * @param {object} state prepareSources's.
 * @returns {Promise<boolean>}
 */
async function paySources(actor, _rule, state) {
	state.pick = reservePick(actor, state.category);
	if (!state.pick) return refuse("spycraft.backChannels.noReserve", { name: actor.name });
	await moveReservePick(actor, state.category, state.pick, -1);
	return true;
}

/**
 * Give back the Reserve pick, as when a later payment fails.
 * @param {Actor} actor
 * @param {object} _rule
 * @param {object} state
 */
async function refundSources(actor, _rule, state) {
	if (state.pick) await moveReservePick(actor, state.category, state.pick, 1);
}

/**
 * Roll the Request check and post its card; a granted one adds an item of the kind asked for (p47, p221).
 * @param {Actor} actor
 * @param {object} rule
 * @param {object} state
 * @returns {Promise<ChatMessage>}
 */
async function runSources(actor, rule, { kind, category, caliber, location, bonus }) {
	// The same Request check as any made outside the dialog, at Sources' own bonus (p47).
	const { roll, lines: changes, effects, applied } = await plainRequestRoll(actor, { category, bonus });
	const dc = requestDc(caliber);
	const success = roll.total >= dc;
	const rolls = [roll];
	const what = t(`spycraft.backChannels.kinds.${kind}`, { category: categoryLabel(category) });
	const lines = [];
	if (success) {
		const delivery = await rollDelivery(location, "standard", Number(Boolean(effects.requestDeliveryHalf)));
		rolls.push(delivery.roll);
		lines.push(t("spycraft.request.granted", { time: delivery.text }));
		if (effects.requestDeliveryHalf) lines.push(t("spycraft.request.halfDelivery", { names: appliedNames(applied, "requestDeliveryHalf") }));
	} else lines.push(t("spycraft.request.denied"));
	// The hour with the informants passes on the game clock (F-156).
	const { clockHoursLine } = await import("./own-gear.js");
	lines.push(t("spycraft.backChannels.sourcesLine", { name: rule.name, hours: SOURCES_HOURS }), await clockHoursLine(actor, SOURCES_HOURS), ...changes);
	const content = await renderCard("gear-card", {
		title: t("spycraft.backChannels.sourcesCard", { name: actor.name, caliber: caliberNumeral(caliber), what }),
		result: t("spycraft.request.result", { total: roll.total, dc }),
		outcome: lines.join(" "),
		success
	});
	// Skill training comes at any time this way (Sources II, p47).
	const flags = success ? pickItemFlag(actor, { category, caliber, source: "request", kinds: [kind], anyTime: true }) : undefined;
	return postCard(actor, content, { rolls, flags });
}

/* -------------------------------------------- */
/*  Total Control                                */
/* -------------------------------------------- */

/**
 * @returns {Actor[]} The agents whose Total Control pledge holds this mission.
 */
function pledgedAgents() {
	const mission = epochs().mission;
	return game.actors.filter((agent) => agent.type === "agent" && markedIn(agent.getFlag(SYSTEM_ID, PLEDGE_FLAG), mission));
}

/**
 * Whether the team may take the rise, and who pays for it (p211). Spends nothing.
 * @param {Actor} actor
 * @returns {Promise<{member: Actor}|false>}
 */
async function prepareRise(actor) {
	const refusal = totalControlRefusal({
		intelPhase: inIntelPhase(), taken: pledgedAgents().length > 0, caliber: getSetting(SETTINGS.missionCaliber), maxCaliber: MAX_CALIBER
	});
	if (refusal) return refuse(`spycraft.backChannels.rise.${refusal}`);
	const team = playerAgents().filter((agent) => !agent.system.burned);
	if (!team.includes(actor) && actor.type === "agent") team.unshift(actor);
	const able = team.filter((agent) => agentDice(agent).value >= discardCount(agent.system.actionDice.perGain));
	if (!able.length) return refuse("spycraft.backChannels.rise.noDice", { count: TOTAL_CONTROL.discard });
	const id = able.length === 1 ? able[0].id : await chooseOption({
		title: t("spycraft.backChannels.rise.title"),
		label: t("spycraft.backChannels.rise.who", { count: TOTAL_CONTROL.discard }),
		options: able.map((agent) => ({ value: agent.id, label: t("spycraft.backChannels.rise.member", { name: agent.name, dice: agentDice(agent).value }) }))
	});
	const member = able.find((agent) => agent.id === id);
	return member ? { member } : false;
}

/**
 * On the paying member's player's client (or the GC's): ask, then discard the dice and mark the pledge, or undo it.
 * @param {{mode: "pledge"|"undo", actor: string, requester: string, caliber: string}} data
 * @returns {Promise<boolean>}
 */
async function answerPledge({ mode, actor: uuid, requester, caliber, ...data }) {
	const closeAt = answerBy(data);
	const actor = fromUuidSync(uuid);
	if (!actor?.isOwner) return false;
	if (mode === "undo") {
		await adjustAgentDice(actor, discardCount(actor.system.actionDice.perGain));
		await actor.unsetFlag(SYSTEM_ID, PLEDGE_FLAG);
		return false;
	}
	const yes = await confirm(t("spycraft.backChannels.rise.title"), t("spycraft.backChannels.rise.ask", {
		name: requester, member: actor.name, count: TOTAL_CONTROL.discard, caliber
	}), { closeAt });
	const discard = discardCount(actor.system.actionDice.perGain);
	if (!yes || agentDice(actor).value < discard) return false;
	await adjustAgentDice(actor, -discard);
	await actor.setFlag(SYSTEM_ID, PLEDGE_FLAG, { mission: epochs().mission });
	return true;
}

/**
 * Ask the paying member's player, here or on their client.
 * @param {Actor} member
 * @param {object} data
 * @returns {Promise<boolean>}
 */
async function askPledge(member, data) {
	return Boolean(await askAnswerer(member, PLEDGE_QUERY, answerPledge, { ...data, actor: member.uuid }, {
		timeout: ANSWER_TIMEOUT,
		waiting: data.mode === "pledge" ? t("spycraft.backChannels.rise.waiting", { name: member.name }) : "",
		away: t("spycraft.request.teammateAway", { name: member.name }),
		fallback: false
	}));
}

/**
 * The paying member agrees and discards the dice (p211).
 * @param {Actor} actor
 * @param {object} _rule
 * @param {{member: Actor}} state
 * @returns {Promise<boolean>}
 */
async function payRise(actor, _rule, { member }) {
	const caliber = caliberNumeral(getSetting(SETTINGS.missionCaliber) + TOTAL_CONTROL.rise);
	if (await askPledge(member, { mode: "pledge", requester: actor.name, caliber })) return true;
	warn("spycraft.backChannels.rise.declined", { name: member.name });
	return false;
}

/**
 * Give the member's dice back and lift the pledge.
 * @param {Actor} _actor
 * @param {object} _rule
 * @param {{member: Actor}} state
 */
async function refundRise(_actor, _rule, { member }) {
	await askPledge(member, { mode: "undo" });
}

/**
 * On the GC's client: raise the Caliber by 1, with the Reserve each agent gains for it, but no GC dice: the team pays
 * for it (p211, p223).
 * @param {{actor: string, member: string}} data
 * @returns {Promise<boolean>}
 */
async function answerRaise({ actor: uuid, member: memberUuid }) {
	const { raiseCaliber } = await import("./field-picks.js");
	const caliber = await raiseCaliber({ gcDice: false, note: false });
	if (!caliber) return false;
	const actor = fromUuidSync(uuid);
	const member = fromUuidSync(memberUuid);
	await postNote(actor ?? null, t("spycraft.backChannels.rise.done", {
		name: actor?.name ?? "", member: member?.name ?? "", caliber: caliberNumeral(caliber), count: TOTAL_CONTROL.discard
	}));
	return true;
}

/**
 * Raise the Caliber through the GC's client; with no GC there, the member's dice go back.
 * @param {Actor} actor
 * @param {object} rule
 * @param {{member: Actor}} state
 * @returns {Promise<boolean>}
 */
async function runRise(actor, rule, state) {
	const raised = await askOrRun(RAISE_QUERY, answerRaise, { actor: actor.uuid, member: state.member.uuid });
	if (raised) return true;
	await refundRise(actor, rule, state);
	return false;
}

/* -------------------------------------------- */
/*  Registration                                 */
/* -------------------------------------------- */

/** Hook up Sources' and Total Control's actions. Called during init. */
export function registerBackChannels() {
	CONFIG.queries[PLEDGE_QUERY] = answerPledge;
	CONFIG.queries[RAISE_QUERY] = answerRaise;
	registerActionPart({ field: "sources", posts: true, prepare: prepareSources, pay: paySources, refund: refundSources, run: runSources });
	registerActionPart({ field: "caliberRise", posts: true, prepare: prepareRise, pay: payRise, refund: refundRise, run: runRise });
	// The member who paid for the rise discards 2 dice as each later session of the mission starts (p211).
	registerSessionStart({
		prepare: () => new Set(pledgedAgents()),
		starting: (actor, dice, pledged) => (pledged.has(actor) ? afterDiscard(dice, actor.system.actionDice.perGain) : dice)
	});
}
