import { postCard, renderCard } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { DOUBLED, HEALING_SECONDS, STRESS_CONDITIONS, passTime, stressConditionRow, stressStatuses } from "../rules/healing.js";
import { formDialog, num } from "./check.js";
import { addStatuses, removeStatuses } from "./conditions.js";
import { durationLabel } from "./conflict.js";
import { targetKind } from "./damage.js";
import { inCombat } from "./initiative.js";
import { sleptUpdate, unsleptSubdual } from "./body-checks.js";
import { heldStress } from "./social.js";
import { treatmentRate } from "./medicine.js";

/**
 * Time passing for a special character (p335, p341–342): the vitality and
 * wounds they regain resting, and the stress and subdual that wear off, from a
 * Rest button on the agent's and special NPC's sheets. The GM may move the
 * game clock on by the same time. Standard characters lose their damage at
 * the end of each scene instead (the GC's panel).
 */

/** The units a rest is measured in. */
const UNITS = Object.freeze(["minute", "hour", "day"]);

/**
 * Whether the character has the fast healing quality (p449).
 * @param {Actor} actor
 * @returns {boolean}
 */
function hasFastHealing(actor) {
	return Boolean(actor.system.traits?.includes("fastHealing"));
}

/**
 * Ask how long passes and how it's spent, then heal the character.
 * @param {Actor} actor An agent or special NPC.
 * @returns {Promise<ChatMessage|null>}
 */
export async function rest(actor) {
	if (!actor?.isOwner) return warn("spycraft.dice.notOwner", { name: actor?.name ?? "" });
	if (targetKind(actor) !== "special") return warn("spycraft.rest.standard", { name: actor.name });
	// Nothing wears off, and nobody rests, during combat (p335, p341–342).
	if (inCombat(actor)) return warn("spycraft.rest.inCombat", { name: actor.name });
	// A Treatment check today sets the day's healing rate itself (p145).
	const rate = treatmentRate(actor);
	const form = await formDialog("rest", {
		unitOptions: UNITS.map((value) => ({ value, label: t(`spycraft.rest.units.${value}`) })),
		agent: actor.type === "agent",
		treatedToday: rate === null ? "" : t(rate ? "spycraft.rest.treatedToday" : "spycraft.rest.untreatableToday", { rate }),
		unslept: unsleptSubdual(actor),
		fastHealing: hasFastHealing(actor),
		gm: game.user.isGM
	}, t("spycraft.rest.title", { name: actor.name }), { label: t("spycraft.rest.ok"), icon: "fa-solid fa-bed", okIcon: "fa-solid fa-bed", width: 420 });
	if (!form) return null;
	const unit = UNITS.includes(form.unit) ? form.unit : "hour";
	const seconds = Math.max(0, num(form.amount)) * HEALING_SECONDS[unit];
	if (!seconds) return null;
	const message = await passTimeFor(actor, {
		seconds, resting: Boolean(form.resting), treated: Boolean(form.treated), interest: Boolean(form.interest), slept: Boolean(form.slept)
	});
	if (form.advance && game.user.isGM) await game.time.advance(seconds);
	return message;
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
 * @returns {Promise<ChatMessage>}
 */
export async function passTimeFor(actor, { seconds, resting, treated = false, interest = false, slept = false }) {
	const system = actor.system;
	const unslept = unsleptSubdual(actor);
	const result = passTime({
		seconds, resting, interest, fastHealing: hasFastHealing(actor),
		// The day's Treatment rate, if a check gave one (p145).
		treatment: treatmentRate(actor) ?? (treated ? DOUBLED : 1),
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
	await actor.update({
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
	if (lines.length === 1) lines.push(t("spycraft.rest.nothing"));
	return postCard(actor, await renderCard("round-summary", { title: t("spycraft.rest.cardTitle", { name: actor.name }), lines }));
}
