import { postCard, renderCard } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { DOUBLED, HEALING_SECONDS, STRESS_CONDITIONS, passTime, stressConditionRow, stressStatuses } from "../rules/healing.js";
import { formDialog, num } from "./check.js";
import { addStatuses, removeStatuses } from "./conditions.js";
import { durationLabel } from "./conflict.js";
import { targetKind } from "./damage.js";
import { inCombat } from "./initiative.js";
import { RESTED_OPTION } from "./scene.js";
import { sleptUpdate, unsleptSubdual } from "./body-checks.js";
import { heldStress } from "./social.js";
import { treatmentRate } from "./medicine.js";
import { forageRateOf } from "./foraging.js";
import { hospitalRate } from "../rules/resource-picks.js";
import { hospitalStay } from "./resource-picks.js";

/**
 * Time passing for a special character (p335, p341–342): the vitality and
 * wounds they regain resting, and the stress and subdual that wear off, from a
 * Rest button on the agent's and special NPC's sheets. The GM may move the
 * game clock on by the same time. Standard characters lose their damage at
 * the end of each scene instead (the GC's panel).
 */

/** The units a rest is measured in: a month of downtime heals critical injuries too (Table 5.5, p334; M142). */
const UNITS = Object.freeze(["minute", "hour", "day", "month"]);

/**
 * @typedef {object} RestDone A rest as it ends, for the parts that look after more than healing.
 * @property {number} seconds
 * @property {boolean} slept   An hour or more of it was sleep.
 * @property {boolean} resting Light activity only, with no combat (p335).
 * @property {Record<string, boolean>} choices The parts' boxes in the Rest dialog, by name.
 * @property {number} endsAt  The world time the rest ends.
 */

/**
 * @typedef {object} RestPart Something resting looks after besides healing, such as sleep, food and water
 *   (module/actions/needs.js).
 * @property {(actor: Actor) => {boxes?: {name: string, label: string, hint?: string}[], hint?: string}|null} [dialog]
 *   The boxes and the hint line it adds to the Rest dialog, or null (or none given) for none.
 * @property {(actor: Actor, rest: RestDone) => {update?: object, after?: () => Promise<string[]>}|null} rested
 *   What the rest does: changes written with the healing, in the same update, then anything after, which gives
 *   lines for the card.
 */

/** @type {RestPart[]} */
const REST_PARTS = [];

/**
 * Add something resting looks after.
 * @param {RestPart} part
 */
export function registerRestPart(part) {
	REST_PARTS.push(part);
}

/**
 * Whether the character has the fast healing quality (p449).
 * @param {Actor} actor
 * @returns {boolean}
 */
function hasFastHealing(actor) {
	return Boolean(actor.system.traits?.includes("fastHealing"));
}

/**
 * Whether a character may rest now (p335, p341–342, p449): one this user owns, special, not a construct, not fighting.
 * rest() says which of these stops it; restTeam and the wrap-up card's Rest leave such characters out.
 * @param {Actor} actor
 * @returns {boolean}
 */
export const restable = (actor) => Boolean(actor?.isOwner) && targetKind(actor) === "special" && !actor.system.construct && !inCombat(actor);

/** The Rest dialog's units. */
const unitOptions = () => UNITS.map((value) => ({ value, label: t(`spycraft.rest.units.${value}`) }));

/** The Rest dialog's buttons and width. */
const restButtons = () => ({ label: t("spycraft.rest.ok"), icon: "fa-solid fa-bed", okIcon: "fa-solid fa-bed", width: 420 });

/**
 * The time a Rest dialog's answer passes, whether the GM moves the clock on for it, and when it ends: when the clock
 * does, if it's moved on.
 * @param {object} form
 * @returns {{seconds: number, advance: boolean, endsAt: number}}
 */
function restTime(form) {
	const unit = UNITS.includes(form.unit) ? form.unit : "hour";
	const seconds = Math.max(0, num(form.amount)) * HEALING_SECONDS[unit];
	const advance = Boolean(form.advance && game.user.isGM);
	return { seconds, advance, endsAt: game.time.worldTime + (advance ? seconds : 0) };
}

/**
 * Ask how long passes and how it's spent, then heal the character.
 * @param {Actor} actor An agent or special NPC.
 * @returns {Promise<ChatMessage|null>}
 */
export async function rest(actor) {
	if (!actor?.isOwner) return warn("spycraft.dice.notOwner", { name: actor?.name ?? "" });
	if (targetKind(actor) !== "special") return warn("spycraft.rest.standard", { name: actor.name });
	// A construct heals only by a Mechanics (Int) check, never by rest (p449; M115).
	if (actor.system.construct) return warn("spycraft.rest.construct", { name: actor.name });
	// Nothing wears off, and nobody rests, during combat (p335, p341–342).
	if (inCombat(actor)) return warn("spycraft.rest.inCombat", { name: actor.name });
	// A Treatment check today sets the day's healing rate itself (p145).
	const rate = treatmentRate(actor);
	const parts = REST_PARTS.map((part) => part.dialog?.(actor)).filter(Boolean);
	const boxes = parts.flatMap((part) => part.boxes ?? []);
	const form = await formDialog("rest", {
		unitOptions: unitOptions(),
		agent: actor.type === "agent",
		treatedToday: rate === null ? "" : t(rate ? "spycraft.rest.treatedToday" : "spycraft.rest.untreatableToday", { rate }),
		unslept: unsleptSubdual(actor),
		fastHealing: hasFastHealing(actor),
		boxes,
		hints: parts.map((part) => part.hint).filter(Boolean),
		gm: game.user.isGM
	}, t("spycraft.rest.title", { name: actor.name }), restButtons());
	if (!form) return null;
	const { seconds, advance, endsAt } = restTime(form);
	if (!seconds) return null;
	const message = await passTimeFor(actor, {
		seconds, resting: Boolean(form.resting), treated: Boolean(form.treated), interest: Boolean(form.interest), slept: Boolean(form.slept),
		choices: Object.fromEntries(boxes.map((box) => [box.name, Boolean(form[box.name])])),
		endsAt
	});
	// The rest healed them for the time, so a comfortable vehicle they ride doesn't heal them for it again (p294, p335).
	if (advance) await game.time.advance(seconds, { [RESTED_OPTION]: [actor.uuid] });
	return message;
}

/**
 * Rest several characters for the same time with one question (F-073): the fight's wrap-up card's Rest. Each heals as
 * their own Rest would for the time, resting and sleep the team shares; a Treatment check, an Interest and the rest
 * parts' boxes are each one's own, from their own Rest. The clock moves on once.
 * @param {Actor[]} actors Agents and special NPCs.
 * @returns {Promise<ChatMessage[]>}
 */
export async function restTeam(actors) {
	const team = actors.filter(restable);
	if (team.length < 2) return team.length ? [await rest(team[0])].filter(Boolean) : [];
	const names = team.map((actor) => actor.name).join(", ");
	const form = await formDialog("rest", {
		unitOptions: unitOptions(),
		agent: false, treatedToday: "", unslept: 0, fastHealing: false, boxes: [], hints: [], gm: game.user.isGM,
		team: t("spycraft.rest.teamHint", { names })
	}, t("spycraft.rest.teamTitle"), restButtons());
	if (!form) return [];
	const { seconds, advance, endsAt } = restTime(form);
	if (!seconds) return [];
	const messages = [];
	for (const actor of team) messages.push(await passTimeFor(actor, { seconds, resting: Boolean(form.resting), slept: Boolean(form.slept), endsAt }));
	if (advance) await game.time.advance(seconds, { [RESTED_OPTION]: team.map((actor) => actor.uuid) });
	return messages;
}

/**
 * Heal a character for some time passed, and report it.
 * @param {Actor} actor
 * @param {object} input
 * @param {number} input.seconds
 * @param {boolean} input.resting   Light activity only, with no combat (p335).
 * @param {boolean} [input.treated] A successful Medicine/Treatment check today (p143).
 * @param {boolean} [input.interest] Indulging an Interest for an hour or more (p55).
 * @param {boolean} [input.slept] An hour or more of the time was sleep, which heals the subdual pushing the body cost (p116–119).
 * @param {Record<string, boolean>} [input.choices] The rest parts' boxes, by name (registerRestPart).
 * @param {number} [input.endsAt] The world time the rest ends; now by default.
 * @returns {Promise<ChatMessage>}
 */
export async function passTimeFor(actor, { seconds, resting, treated = false, interest = false, slept = false, choices = {}, endsAt = game.time.worldTime }) {
	const system = actor.system;
	const unslept = unsleptSubdual(actor);
	const result = passTime({
		seconds, resting, interest, fastHealing: hasFastHealing(actor), healingRate: actor.system.featEffects?.healingRate ?? 1,
		// The day's Treatment rate, if a check gave one (p145), at least doubled in hospital (p284), and halved on a day the
		// party's foraging left them hungry (p168).
		treatment: hospitalRate(treatmentRate(actor) ?? (treated ? DOUBLED : 1), Boolean(hospitalStay(actor))) * forageRateOf(actor),
		unslept, slept,
		// Harassment's stress stays until 3 days pass without another Harassment check (p140).
		stressFloor: heldStress(actor),
		careerLevel: system.careerLevel ?? 1,
		health: { vitality: system.vitality, wounds: system.wounds },
		stress: system.stress, subdual: system.subdual,
		wis: system.stressThreshold ?? system.attributes.wis.value,
		con: system.subdualThreshold ?? system.attributes.con.value,
		held: stressConditionRow(actor.statuses)
	});
	const plans = REST_PARTS.map((part) => part.rested(actor, { seconds, slept, resting, choices, endsAt })).filter(Boolean);
	await actor.update({
		...Object.assign({}, ...plans.map((plan) => plan.update ?? {})),
		...system.healthUpdate("vitality", result.vitality),
		...system.healthUpdate("wounds", result.wounds),
		"system.stress": result.stress,
		"system.subdual": result.subdual,
		...(slept && seconds >= HEALING_SECONDS.hour ? sleptUpdate(actor) : {})
	});
	// Stress falling back below a threshold takes away the condition it brought (p341).
	const keep = stressStatuses(result.held);
	const drop = STRESS_CONDITIONS.filter((id) => actor.statuses.has(id) && !keep.includes(id));
	if (drop.length) {
		await removeStatuses(actor, drop);
		await addStatuses(actor, keep);
	}
	const { healed } = result;
	const lines = [
		t("spycraft.rest.time", { time: durationLabel(seconds), activity: t(resting ? "spycraft.rest.resting" : "spycraft.rest.active") }),
		...(["vitality", "wounds", "stress", "subdual"].filter((key) => healed[key])
			.map((key) => t(`spycraft.rest.healed.${key}`, { amount: healed[key] }))),
		...(drop.length ? [t("spycraft.rest.calmer", { conditions: [...drop].map((id) => t(`spycraft.conditions.${id}`)).join(", ") })] : [])
	];
	for (const plan of plans) if (plan.after) lines.push(...await plan.after());
	if (lines.length === 1) lines.push(t("spycraft.rest.nothing"));
	return postCard(actor, await renderCard("round-summary", { title: t("spycraft.rest.cardTitle", { name: actor.name }), lines }));
}
