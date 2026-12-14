import { appendControls, flagState, postCard, renderCard } from "../chat/cards.js";
import { cardState, linkedCheckCards, watchLinkedChecks } from "../chat/check-card.js";
import { postDamageCard } from "../chat/damage-card.js";
import { t, warn } from "../i18n.js";
import { cardOutcome, resultTier } from "../rules/check-card.js";
import { leapClears, leapCollision } from "../rules/conflict-endings.js";
import { askActiveGm } from "../queries.js";
import { SYSTEM_ID } from "../system-id.js";
import { rollSkillCheck } from "./check.js";
import { crashOnFoot, crashVehicle } from "./vehicles.js";

/**
 * Checks a chase calls for outside its rounds (M60), on a card of their own: each one named rolls from it, and the GC
 * settles it once they have.
 * - "crash": a Maneuver check against a Crisis DC that crashes whoever fails it: the Prey's parting Crisis on the
 *   Predator (p369), and a vehicle defense system's obstacle (p283). A Crisis may be skipped, slowing to recover
 *   (p369), which costs Lead only while the chase runs.
 * - "leap": the Acrobatics/Jump checks of those leaping onto the vehicle an Impact struck (p369), which must clear
 *   5 ft.; whoever falls short falls between the vehicles.
 */

/** Chat flag on the card, and the part of a check card's state that names it. */
const FLAG = "chaseChecks";

/**
 * @typedef {object} ChaseCheckTarget
 * @property {string} key
 * @property {string} actor   Who rolls, by UUID; empty for a vehicle with no one driving it.
 * @property {string} name
 * @property {string} [vehicle] The vehicle that crashes with them, by UUID.
 * @property {number} [mph] How fast that vehicle goes, when not the card's speed.
 * @property {string} skill
 * @property {string} check
 * @property {number} [modifier] The fastest vehicle's bonus, when it's this pilot's (Table 6.1 **; M158).
 * @property {""|"skip"|"pass"|"fail"} status Set when skipped, or by the GC.
 */

/**
 * The fastest vehicle's bonus as a check's modifier (Table 6.1 **; M158).
 * @param {number} value
 * @returns {{label: string, name: string, value: number}}
 */
export const topSpeedPart = (value) => ({ label: "topSpeed", name: t("spycraft.conflict.modifiers.topSpeed"), value });

/**
 * @typedef {object} ChaseChecksState
 * @property {"crash"|"leap"} kind
 * @property {string} title
 * @property {string} [reason] A line saying why.
 * @property {number} dc
 * @property {number} mph     How fast the vehicles go: a crash's speed, or a fall's collision damage.
 * @property {boolean} [skip] The check may be skipped (a Crisis).
 * @property {ChaseCheckTarget[]} targets
 * @property {Record<string, string>} [outcome] Each target's final status, once settled.
 */

/**
 * Whether the GC has settled the card.
 * @param {ChaseChecksState} state
 * @returns {boolean}
 */
const settled = (state) => Boolean(state.outcome);

/**
 * Post a card of checks.
 * @param {ChaseChecksState} state
 * @returns {Promise<ChatMessage|null>}
 */
export async function postChaseChecks(state) {
	const full = { ...state, targets: state.targets.map((target, index) => ({ status: "", key: String(index), ...target })) };
	if (!full.targets.length) return null;
	return postCard(null, await renderChaseChecks(null, full), { mode: "public", flags: { [FLAG]: full } });
}

/**
 * Each target's status now: skipped or set by the GC, else what their check card says, or "" while it's still to roll.
 * A leap passes only if it carries 5 ft.
 * @param {ChatMessage|null} message
 * @param {ChaseChecksState} state
 * @returns {Map<string, {status: string, result: number|null}>}
 */
function statusesOf(message, state) {
	const cards = message ? linkedCheckCards(message.id, FLAG) : new Map();
	return new Map(state.targets.map((target) => {
		if (state.outcome?.[target.key]) return [target.key, { status: state.outcome[target.key], result: null }];
		const card = target.actor ? cards.get(target.actor) : null;
		const outcome = card ? cardOutcome(cardState(card)) : null;
		if (target.status) return [target.key, { status: target.status, result: outcome?.result ?? null }];
		// No one drives the vehicle: it crashes (p293).
		if (!target.actor) return [target.key, { status: "fail", result: null, noDriver: true }];
		if (!outcome || outcome.success === null || outcome.success === undefined) return [target.key, { status: "", result: outcome?.result ?? null }];
		if (state.kind === "leap") {
			const actor = fromUuidSync(target.actor);
			const tier = resultTier(outcome);
			return [target.key, { status: leapClears({ result: outcome.result, speed: actor?.system?.speed ?? 30, tier }) ? "pass" : "fail", result: outcome.result }];
		}
		return [target.key, { status: outcome.success ? "pass" : "fail", result: outcome.result }];
	}));
}

/**
 * @param {ChatMessage|null} message
 * @param {ChaseChecksState} state
 * @returns {Promise<string>}
 */
function renderChaseChecks(message, state) {
	const statuses = statusesOf(message, state);
	const lines = [
		...(state.reason ? [state.reason] : []),
		t(`spycraft.chaseChecks.${state.kind}.rule`, { dc: state.dc, mph: state.mph })
	];
	for (const target of state.targets) {
		const { status, result, noDriver } = statuses.get(target.key);
		// A line reads as words, with no "—" for a result not rolled (F-046): waiting on the roll, a vehicle no one
		// drives, or a status the GC set.
		if (noDriver) lines.push(t("spycraft.chaseChecks.lineNoDriver", { name: target.name }));
		else if (!status) lines.push(t("spycraft.chaseChecks.lineWaiting", { name: target.name }));
		else if (result == null) lines.push(t("spycraft.chaseChecks.lineStatus", { name: target.name, status: t(`spycraft.chaseChecks.status.${status}`) }));
		else lines.push(t("spycraft.chaseChecks.line", { name: target.name, result, status: t(`spycraft.chaseChecks.status.${status}`) }));
	}
	if (settled(state)) lines.push(t("spycraft.chaseChecks.settled"));
	return renderCard("round-summary", { title: state.title, lines });
}

/**
 * Bring the card up to date with its checks. Active GC only.
 * @param {ChatMessage} message
 */
async function syncChaseChecks(message) {
	const state = flagState(message, FLAG);
	if (!state) return;
	const content = await renderChaseChecks(message, state);
	if (content !== message.content) await message.update({ content });
}

/**
 * Save a changed state on the card, with the card redrawn for it.
 * @param {ChatMessage} message
 * @param {ChaseChecksState} state
 */
async function saveState(message, state) {
	await message.update({ content: await renderChaseChecks(message, state), [`flags.${SYSTEM_ID}.${FLAG}`]: state });
}

/**
 * Settle the card (GC only): whoever failed a crash check crashes, at the chase's speed, or on foot for 1d4 lethal
 * collision damage (p367); whoever fell short of a leap falls between the vehicles, taking the fall the GC sets up
 * and 1d6 collision damage for each 10 MPH (p369).
 * @param {ChatMessage} message
 */
async function settleChaseChecks(message) {
	const state = foundry.utils.deepClone(flagState(message, FLAG));
	if (!state || settled(state) || !game.user.isGM) return;
	const statuses = statusesOf(message, state);
	const waiting = state.targets.find((target) => !statuses.get(target.key).status);
	if (waiting) return warn("spycraft.chaseChecks.waiting", { name: waiting.name });
	state.outcome = Object.fromEntries(state.targets.map((target) => [target.key, statuses.get(target.key).status]));
	await saveState(message, state);
	const failed = state.targets.filter((target) => state.outcome[target.key] === "fail");
	if (state.kind === "crash") {
		const reason = state.title;
		for (const target of failed) {
			const vehicle = target.vehicle ? fromUuidSync(target.vehicle) : null;
			const actor = target.actor ? fromUuidSync(target.actor) : null;
			if (vehicle) await crashVehicle(vehicle, { mph: target.mph ?? state.mph, reason });
			else if (actor) await crashOnFoot(actor, reason);
		}
		return;
	}
	const fallers = failed.map((target) => fromUuidSync(target.actor)).filter(Boolean);
	const formula = leapCollision(state.mph);
	for (const actor of fallers) {
		if (!formula) continue;
		const roll = await new Roll(formula).evaluate();
		await postDamageCard(null, {
			target: actor.uuid, targetName: actor.name, weapon: t("spycraft.chaseChecks.leap.between"), formula,
			hits: [{ total: roll.total, boosted: true }], types: ["collision"]
		}, [roll]);
	}
	if (fallers.length) {
		const { openFall } = await import("./falling.js");
		await openFall(fallers);
	}
}

/**
 * Mark a target's check skipped (a Crisis, p369), by its roller's owner or the GC.
 * @param {ChatMessage} message
 * @param {string} key
 */
async function skipCheck(message, key) {
	const state = foundry.utils.deepClone(flagState(message, FLAG));
	const target = state?.targets.find((entry) => entry.key === key);
	if (!target || !state.skip || settled(state)) return;
	if (!game.user.isGM) return askActiveGm(QUERY, { message: message.id, key });
	target.status = "skip";
	await saveState(message, state);
}

/** A player skips through the active GC, who owns the card. */
const QUERY = `${SYSTEM_ID}.chaseChecks`;

/**
 * Roll a target's check from the card, as its owner.
 * @param {ChatMessage} message
 * @param {ChaseCheckTarget} target
 * @param {ChaseChecksState} state
 */
async function rollTarget(message, target, state) {
	const actor = fromUuidSync(target.actor);
	if (!actor?.isOwner) return warn("spycraft.check.gone");
	const link = { [FLAG]: { message: message.id } };
	// A leap is Jump's DC 10, judged by the distance it carries, and falling short is the fall between the vehicles, not
	// a skid (p109–110).
	const extra = state.kind === "leap" ? { ...link, apply: null } : link;
	// The fastest vehicle's pilot keeps its bonus on these Maneuver checks too (Table 6.1 **; M158).
	const parts = state.kind === "crash" && target.modifier ? [{ modifiers: [topSpeedPart(target.modifier)] }] : [];
	return rollSkillCheck(actor, target.skill, { check: target.check, dc: state.dc, cardExtra: extra, fresh: true, parts });
}

/**
 * The card's buttons: each target's owner rolls or skips; the GC settles.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateChaseChecks(message, html) {
	const state = flagState(message, FLAG);
	if (!state || settled(state)) return;
	let rolled = null;
	const controls = [];
	for (const target of state.targets) {
		const actor = target.actor ? fromUuidSync(target.actor) : null;
		if (!actor?.isOwner || target.status) continue;
		rolled ??= linkedCheckCards(message.id, FLAG);
		if (rolled.has(target.actor)) continue;
		controls.push({ action: "roll", icon: "fa-solid fa-dice-d20", label: t(`spycraft.chaseChecks.${state.kind}.roll`, { name: target.name, dc: state.dc }), data: { target: target.key } });
		if (state.skip) controls.push({ action: "skip", icon: "fa-solid fa-person-walking-arrow-loop-left", label: t("spycraft.chaseChecks.skip", { name: target.name }), data: { target: target.key } });
	}
	if (game.user.isGM) controls.push({ action: "settle", icon: "fa-solid fa-gavel", label: t("spycraft.chaseChecks.settle") });
	if (!controls.length) return;
	appendControls(html, controls, "chaseAction", async (button) => {
		const current = flagState(game.messages.get(message.id), FLAG);
		const target = current?.targets.find((entry) => entry.key === button.dataset.target);
		switch (button.dataset.chaseAction) {
			case "settle": return settleChaseChecks(message);
			case "skip": return target ? skipCheck(message, target.key) : null;
			case "roll": return target ? rollTarget(message, target, current) : null;
		}
	});
}

/** Called during init. */
export function registerChaseChecks() {
	CONFIG.queries[QUERY] = async ({ message: id, key }, { user }) => {
		const message = game.messages.get(id);
		const target = flagState(message, FLAG)?.targets.find((entry) => entry.key === key);
		const actor = target?.actor ? fromUuidSync(target.actor) : null;
		if (!actor?.testUserPermission(user, "OWNER")) return false;
		await skipCheck(message, key);
		return true;
	};
	watchLinkedChecks(FLAG, syncChaseChecks);
	Hooks.on("renderChatMessageHTML", activateChaseChecks);
}
