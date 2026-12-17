import { t } from "../i18n.js";
import { dyingHealedOut, healthConditions } from "../rules/damage.js";
import { REST_RECOVERY, effectSeconds, downtimeIncrements, healInjuries, recoveryLocks, restRecovery } from "../rules/healing.js";
import { SYSTEM_ID } from "../system-id.js";
import { postNote } from "../chat/cards.js";
import { postResult } from "./check-results.js";
import { addStatus, removeStatuses } from "./conditions.js";
import { effectDuration } from "../foundry-compat.js";
import { targetKind } from "./damage.js";
import { inExposure } from "./environment.js";
import { cureInjuries } from "./medicine.js";
import { needsHold } from "./needs.js";
import { registerRestPart } from "./rest.js";

/**
 * Time healing what the Rest dialog's healing doesn't (M142):
 * - critical injuries heal 1 increment before each mission starts (New Mission's step, module/actions/mission.js) and
 *   1 for each full month of downtime (a rest a month or longer), and heal at 0 by Surgery's cure path, so the
 *   condition, limb or −2 they brought goes with them (Table 5.5, p334; Q9);
 * - a rest ends fatigued (8 hours of inactive rest), exhausted (an hour's sleep; Q10 clears it outright), drunk (4 hours'
 *   sleep) and unconscious (2d4 hours, rolled once for a knockout with no time of its own and kept on its effect), unless
 *   a cause still holds them (p333, p336, p340, p343–344, p351).
 *
 * The rules are in module/rules/healing.js. Flag: an unconscious effect's `wakeAfter`, the seconds of its knockout still
 * to sleep off.
 */

/** Effect flag: seconds an untimed knockout still has to run before rest wakes the character. */
const WAKE_FLAG = "wakeAfter";

/**
 * Heal a character's critical injuries by some increments, curing those that reach 0 (Table 5.5, p334).
 * @param {Actor} actor
 * @param {number} increments
 * @returns {Promise<string[]>} Lines naming what healed and what's left.
 */
async function healInjuriesOn(actor, increments) {
	const injuries = actor?.system?.injuries ?? [];
	const result = healInjuries(injuries, increments);
	if (!result.changed || !actor.isOwner) return [];
	const name = actor.name;
	const lines = result.injuries.flatMap((injury, index) => {
		if (result.healed.includes(index)) return [t("spycraft.recovery.injuryHealed", { name, injury: t(`spycraft.injuries.${injury.key}`) })];
		if (injury.missions === injuries[index].missions) return [];
		return [t("spycraft.recovery.injuryLeft", { name, injury: t(`spycraft.injuries.${injury.key}`), count: injury.missions })];
	});
	if (result.healed.length) await cureInjuries(actor, result.healed, result.injuries);
	else await actor.update({ "system.injuries": result.injuries });
	return lines;
}

/**
 * Whether a character heals critical injuries with time (Table 5.5, p334): an agent or special NPC, alive, and not a
 * construct, which only repairs heal (p449).
 * @param {Actor} actor
 * @returns {boolean}
 */
const healsWithTime = (actor) => targetKind(actor) === "special" && !actor.system.construct && !actor.statuses?.has("dead");

/**
 * New Mission's step: every agent and special NPC heals 1 increment of each critical injury (Table 5.5, p334), and one
 * card says what healed. On the client of the GC who starts the mission, where its steps run (any GM, not only the
 * active one).
 * @returns {Promise<void>}
 */
export async function healMissionInjuries() {
	if (!game.user.isGM) return;
	const lines = [];
	for (const actor of game.actors.filter(healsWithTime)) lines.push(...(await healInjuriesOn(actor, 1)));
	if (!lines.length) return;
	await postResult(null, t("spycraft.recovery.missionTitle"), lines, [], { mode: "gm" });
}

/**
 * How long an unconscious character's knockout still has to run (p344): what its effect has kept, else the time it was
 * given in any unit, else 2d4 hours rolled now. Null when nothing ends it with time.
 * @param {ActiveEffect} effect
 * @returns {Promise<number>}
 */
async function knockoutLeft(effect) {
	const kept = Number(effect.getFlag(SYSTEM_ID, WAKE_FLAG));
	if (Number.isFinite(kept)) return kept;
	// An effect with no time of its own reads as an endless duration.
	const { value, units } = effectDuration(effect);
	const given = effectSeconds(value, units);
	if (given !== null) return given;
	const { knockout, unit } = REST_RECOVERY.unconscious;
	return (await new Roll(knockout).evaluate()).total * unit;
}

/**
 * The rest part: which conditions this rest ends (p343–344), once its healing is written, so the fatigue lost vitality
 * or wounds still give is read from after it.
 * @param {Actor} actor
 * @param {import("./rest.js").RestDone} rest
 * @returns {{after: () => Promise<string[]>}|null}
 */
function restedConditions(actor, { seconds, slept, resting }) {
	if (!["fatigued", "exhausted", "drunk", "unconscious"].some((id) => actor.statuses.has(id))) return null;
	return {
		after: async () => {
			const system = actor.system;
			const health = healthConditions({ vitality: system.vitality?.value ?? 0, wounds: system.wounds?.value ?? 0, woundsMax: system.wounds?.max ?? 0, size: system.size ?? "M" });
			const hold = needsHold(actor);
			const locks = recoveryLocks({ health, needs: hold.fatigue, exposed: inExposure(actor), sleepKnockout: hold.knockout });
			// The effect that holds unconscious, which may hold what it implies (helpless) beside it.
			const knockout = actor.statuses.has("unconscious") ? actor.effects.find((effect) => effect.statuses.has("unconscious")) ?? null : null;
			const left = knockout && !locks.includes("unconscious") ? await knockoutLeft(knockout) : null;
			// "Slept" means the rest was spent asleep (the box's hint says so), as the shots' and needs' parts read it.
			const result = restRecovery({ seconds, sleptSeconds: slept ? seconds : 0, resting, statuses: actor.statuses, locks, knockoutLeft: left });
			if (knockout && Number.isFinite(result.knockoutLeft) && result.knockoutLeft > 0) await knockout.setFlag(SYSTEM_ID, WAKE_FLAG, result.knockoutLeft);
			if (!result.lift.length) return [];
			await removeStatuses(actor, result.lift);
			const lines = result.lift.map((id) => t("spycraft.recovery.lifted", { name: actor.name, condition: t(`spycraft.conditions.${id}`) }));
			// Exhaustion clears outright (Q10), but a cause that fatigues them still does.
			if (result.lift.includes("exhausted") && locks.includes("fatigued") && await addStatus(actor, "fatigued")) {
				lines.push(t("spycraft.recovery.stillFatigued", { name: actor.name }));
			}
			return lines;
		}
	};
}

/**
 * The rest part: a month or more of downtime heals critical injuries 1 increment a full month (Table 5.5, p334).
 * @param {Actor} actor
 * @param {import("./rest.js").RestDone} rest
 * @returns {{after: () => Promise<string[]>}|null}
 */
function restedInjuries(actor, { seconds }) {
	const increments = downtimeIncrements(seconds);
	if (!increments || !healsWithTime(actor) || !(actor.system.injuries ?? []).some((injury) => injury.missions > 0)) return null;
	return { after: () => healInjuriesOn(actor, increments) };
}

/**
 * Healing that brings a dying character's wounds back to 0 or more ends dying, as stabilizing does (p343; F-021): a
 * gadget, action dice, a rest or wounds typed on the sheet. They stay unconscious, which only sleep ends (p344), unless
 * Must Complete the Mission keeps them up at 0 (p69); the fatigue lost wounds bring stays as well (p343). Stabilizing
 * ends dying itself, and healing doesn't bring back the dead. The active GM's client.
 * @param {Actor} actor
 * @param {object} changes
 * @param {object} options
 */
async function healedOutOfDying(actor, changes, options) {
	if (!game.user.isActiveGM || !(actor instanceof Actor) || options?.[SYSTEM_ID]?.stabilizing) return;
	if (!foundry.utils.hasProperty(changes, "system.wounds") || actor.system.damageKind !== "special") return;
	if (["dead", "destroyed"].some((id) => actor.statuses.has(id))) return;
	if (!dyingHealedOut(actor.system.wounds?.value, actor.statuses)) return;
	const awake = Boolean(actor.system.featEffects?.consciousAtZero);
	if (!awake) await addStatus(actor, "unconscious");
	await removeStatuses(actor, ["dying"]);
	await postNote(actor, t(awake ? "spycraft.recovery.outOfDyingAwake" : "spycraft.recovery.outOfDying", { name: actor.name, wounds: actor.system.wounds.value }), { mode: "gm" });
}

/** Called during init. */
export function registerRecovery() {
	registerRestPart({ rested: restedInjuries });
	registerRestPart({ rested: restedConditions });
	Hooks.on("updateActor", (actor, changes, options) => healedOutOfDying(actor, changes, options).catch((error) => console.error(error)));
}
