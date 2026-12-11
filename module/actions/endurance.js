import { postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { SYSTEM_ID } from "../system-id.js";
import {
	GUTS_RETURN, aftermathRounds, deathRideToll, returnTime, roundsHeld, validAftermath
} from "../rules/endurance.js";
import { playerAgents } from "./action-dice.js";
import { activeCampaign } from "./campaign.js";
import { reviveAgent } from "./campaign-play.js";
import { addStatusWithAdds, addStatuses, gainConditionOn, heldSince, removeStatuses } from "./conditions.js";
import { diedInDramaticScene, dramaticScene, onDramaticSceneStart } from "./dramatic.js";
import { actorRules, registerActionPart, roundSeconds } from "./feat-rules.js";
import { onClockTick } from "./scene.js";
import { documentOf } from "./vehicle-feats.js";

/**
 * M73: rage, fatigue and pushing through (module/rules/endurance.js).
 * - A status an action sets may name what follows it in its effect's `after` flag: when it ends, however it ends (it
 *   runs out, is ended early, ends with the scene or is taken off by hand), the character gains that condition for
 *   the rounds it was held times the aftermath's `per`. A berserker rage's exhaustion, or fatigue with Berserker
 *   Supremacy (p185–186), and Mental Leap's exhaustion (p81).
 * - An action's `ends` field ends a status early (calming down from a rage, ending a Mental Leap); with `ownCount`,
 *   only on the character's own Initiative Count in a fight.
 * - An action's `boost` raises a score for a while (Mental Leap): the score is picked from its list, and the status
 *   holds the raise in its `adds` (module/actions/conditions.js addStatusWithAdds).
 * - Guts under revolving door: a dead agent returns 2d10 rounds into the next dramatic scene (p176).
 * - Death Ride's toll: once what the character drives stops, their wounds take them down as usual (p194).
 */

/** Flag on a dead agent with Guts: the clock time they return at (p176). */
export const GUTS_RETURN_FLAG = "gutsReturn";

/* -------------------------------------------- */
/*  Aftermath                                    */
/* -------------------------------------------- */

/**
 * The rounds an effect was held, by its combat's rounds or the clock, from when it began (before any lengthening).
 * @param {ActiveEffect} effect
 * @returns {number}
 */
function heldFor(effect) {
	const start = heldSince(effect);
	const combat = start?.combat ? game.combats.get(start.combat) : null;
	return roundsHeld({
		start, combat: combat?.started ? { id: combat.id, round: combat.round } : null,
		worldTime: game.time.worldTime, roundTime: roundSeconds()
	});
}

/**
 * What follows a status that ended: its `after` flag's condition for the rounds it was held times `per`. Runs on the
 * client that took it off. A duplicate effect taken away while the status stays held (REPLACED_OPTIONS) isn't an end.
 * @param {ActiveEffect} effect
 * @param {object} options
 * @param {string} userId
 */
async function onStatusEnded(effect, options, userId) {
	const actor = effect.parent;
	if (userId !== game.user.id || !(actor instanceof Actor) || options?.[SYSTEM_ID]?.replaced) return;
	const after = effect.flags?.[SYSTEM_ID]?.after;
	if (!validAftermath(after) || actor.statuses.has("dead")) return;
	const held = heldFor(effect);
	const rounds = aftermathRounds(after, held);
	// What follows a character's own status (a rage's exhaustion) is theirs: it runs to their own count (p348).
	await gainConditionOn(actor, after.status, { rounds, prompter: actor });
	const ended = [...effect.statuses][0];
	await postNote(actor, t("spycraft.endurance.aftermath", {
		name: actor.name, ended: t(`spycraft.conditions.${ended}`), held, status: t(`spycraft.conditions.${after.status}`), rounds
	}));
}

/* -------------------------------------------- */
/*  Ending a status early, and Mental Leap        */
/* -------------------------------------------- */

/**
 * Whether an action that ends a status may be taken now: the status is held, and with `ownCount` it's the
 * character's own Initiative Count in a running fight.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<boolean>}
 */
async function prepareEnd(actor, rule) {
	if (!actor.statuses.has(rule.ends)) {
		warn("spycraft.endurance.notHeld", { name: actor.name, status: t(`spycraft.conditions.${rule.ends}`) });
		return false;
	}
	if (rule.ownCount) {
		const { combatantOf } = await import("./initiative.js");
		const { ownTurn } = await import("./combat-actions.js");
		const combatant = combatantOf(actor);
		if (combatant && !ownTurn(combatant)) return false;
	}
	return true;
}

/**
 * Mental Leap's score (p80): the player picks one of the boost's attributes.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<string|false>}
 */
async function prepareBoost(actor, rule) {
	const keys = rule.boost.attributes.filter((key) => key in (actor.system.attributes ?? {}));
	const { chooseOption } = await import("./check.js");
	const picked = await chooseOption({
		title: rule.text,
		label: t("spycraft.endurance.boostPick", { value: rule.value }),
		options: keys.map((key) => ({ value: key, label: t(`spycraft.attributes.${key}`) }))
	});
	return picked || false;
}

/**
 * Raise the picked score by the rule's value for the boost's rounds, the status holding the raise and what follows it.
 * @param {Actor} actor
 * @param {object} rule
 * @param {string} attribute
 */
async function runBoost(actor, rule, attribute) {
	const value = Math.max(0, Number(rule.value) || 0);
	await addStatusWithAdds(actor, rule.boost.status, { attributes: { [attribute]: value } }, {
		rounds: rule.boost.rounds, prompter: actor, flags: validAftermath(rule.after) ? { after: rule.after } : null
	});
	await postNote(actor, t("spycraft.endurance.boosted", {
		name: actor.name, action: rule.text, attribute: t(`spycraft.attributes.${attribute}`), value, rounds: rule.boost.rounds
	}));
}

/* -------------------------------------------- */
/*  Guts' return (p176)                          */
/* -------------------------------------------- */

/**
 * As a dramatic scene starts, each dead agent with Guts who may come back under revolving door (not one who died in
 * a dramatic scene, p426) is set to return 2d10 rounds into it. One still waiting from a scene that ended first is
 * set again for this one. GM only; called by startDramaticScene.
 */
export async function scheduleGutsReturns() {
	if (!game.user.isGM || !activeCampaign().revival) return;
	const waiting = playerAgents().filter((actor) => actor.statuses.has("dead") && actor.system.featEffects?.gutsReturn
		&& !diedInDramaticScene(actor));
	for (const actor of waiting) {
		const roll = await new Roll(GUTS_RETURN).evaluate();
		await actor.setFlag(SYSTEM_ID, GUTS_RETURN_FLAG, { at: returnTime(game.time.worldTime, roll.total, roundSeconds()), rounds: roll.total });
		await postNote(actor, t("spycraft.endurance.gutsScheduled", { name: actor.name, rounds: roll.total }), { mode: "gm" });
	}
}

/**
 * The clock reaching a Guts return: the GC confirms the price, as at a mission's start (p410). Declined, the agent
 * waits for the next mission as usual. The confirms aren't waited for, so the clock's other listeners don't wait on
 * the GC's answer.
 */
async function gutsReturns() {
	const due = playerAgents().filter((actor) => (actor.getFlag(SYSTEM_ID, GUTS_RETURN_FLAG)?.at ?? Infinity) <= game.time.worldTime);
	const returning = [];
	for (const actor of due) {
		await actor.unsetFlag(SYSTEM_ID, GUTS_RETURN_FLAG);
		if (actor.statuses.has("dead") && dramaticScene()) returning.push(actor);
	}
	if (!returning.length) return;
	(async () => {
		for (const actor of returning) await reviveAgent(actor);
	})().catch((error) => console.error(error));
}

/* -------------------------------------------- */
/*  Death Ride's toll (p194)                     */
/* -------------------------------------------- */

/**
 * Once a vehicle or mount stops (or crashes, is destroyed or killed, which stop it), a driver on Death Ride takes the
 * conditions their wounds bring as usual. The active GM's client.
 * @param {Actor} vehicle
 * @param {object} changed
 */
async function deathRideEnds(vehicle, changed) {
	if (vehicle.type !== "vehicle" || changed.system?.moving !== false || !game.user.isActiveGM) return;
	const driver = documentOf(vehicle.system.driver);
	if (!(driver instanceof Actor) || !actorRules(driver).some((rule) => rule.kind === "effect" && rule.key === "rideOn")) return;
	const system = driver.system;
	if (!system.wounds) return;
	const toll = deathRideToll({ vitality: system.vitality?.value ?? 0, wounds: system.wounds.value, woundsMax: system.wounds.max, size: system.sizeCategory || system.size || "M" }, [...driver.statuses], {
		consciousAtZero: Boolean(system.featEffects?.consciousAtZero)
	});
	if (!toll.length) return;
	await addStatuses(driver, toll);
	await postNote(driver, t("spycraft.endurance.deathRideToll", {
		name: driver.name, vehicle: vehicle.name, conditions: toll.map((id) => t(`spycraft.conditions.${id}`)).join(", ")
	}));
}

/* -------------------------------------------- */
/*  Registration                                 */
/* -------------------------------------------- */

/** Called during init. */
export function registerEndurance() {
	Hooks.on("deleteActiveEffect", (effect, options, userId) => onStatusEnded(effect, options, userId).catch((error) => console.error(error)));
	registerActionPart({ field: "ends", prepare: prepareEnd, run: (actor, rule) => removeStatuses(actor, [rule.ends]) });
	registerActionPart({ field: "boost", prepare: prepareBoost, run: runBoost, posts: true });
	Hooks.on("updateActor", (actor, changed) => deathRideEnds(actor, changed).catch((error) => console.error(error)));
	onClockTick(gutsReturns);
	// The dead with Guts come back 2d10 rounds into a dramatic scene (p176).
	onDramaticSceneStart(scheduleGutsReturns);
}
