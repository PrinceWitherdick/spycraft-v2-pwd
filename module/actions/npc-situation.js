import { npcCheckEffects } from "../rules/npc-qualities.js";
import { combatantOf } from "./initiative.js";
import { actorToken, actorsInPlay, targetedActor } from "./scene.js";

/**
 * What an NPC's qualities do to its rolls in the situation at hand (p447–452):
 * whether it moved this round (clumsy), the light (diurnal and nocturnal), its
 * terrain (camouflaged), surprise (improved hearing), a seduction (seductive)
 * and its rider (a trained animal's Morale). module/rules/npc-qualities.js
 * works out the numbers; this reads the world for them. An agent riding a
 * wild animal is handled here too.
 */

/** A scene at least this dark counts as night or darkness; anything lighter as day (p449–450). */
export const NIGHT_DARKNESS = 0.5;

/** Survival/Maneuver checks made with a wild animal take −8 (p447). */
export const WILD_MOUNT_PENALTY = -8;

/** @typedef {{bonus: number, errorIncrease: number, capBonus: number}} QualityEffect */

/** @type {QualityEffect} */
const NOTHING = Object.freeze({ bonus: 0, errorIncrease: 0, capBonus: 0 });

/**
 * The scene an actor stands in: its token's, or the one on the canvas.
 * @param {Actor} actor
 * @returns {Scene|null}
 */
function sceneOf(actor) {
	const token = actorToken(actor);
	return token?.parent ?? canvas?.scene ?? null;
}

/**
 * @param {Scene|null} scene
 * @returns {boolean} Whether the scene is dark enough to count as night (NIGHT_DARKNESS).
 */
export function isDark(scene) {
	const level = scene?.environment?.darknessLevel ?? 0;
	return level >= NIGHT_DARKNESS;
}

/**
 * Whether an NPC has moved in the current round of a combat under way, by its
 * combatant's squares moved (module/actions/exertion.js), which clear each round.
 * @param {Actor} actor
 * @returns {boolean}
 */
export function movedThisRound(actor) {
	const combatant = combatantOf(actor);
	return Boolean(combatant?.combat?.started && combatant.system.moved > 0);
}

/**
 * @param {Actor} actor An NPC.
 * @param {object} [options]
 * @param {string|null} [options.conflict] The Dramatic Conflict's type, if the roll belongs to one.
 * @returns {import("../rules/npc-qualities.js").NpcSituation}
 */
export function npcSituation(actor, { conflict = null } = {}) {
	const system = actor.system;
	// The first of its riders (p447; M144).
	const rider = system.rider[0] ? game.actors.get(system.rider[0]) : null;
	return {
		moved: movedThisRound(actor),
		dark: isDark(sceneOf(actor)),
		inTerrain: Boolean(system.inTerrain) && (system.terrains?.length ?? 0) > 0,
		// Surprise is settled as a fight begins (p325), so an Awareness or Perception check outside one counts.
		surprise: !combatantOf(actor)?.combat?.started,
		deafened: actor.statuses?.has("deafened") ?? false,
		conflict,
		trained: system.trained ?? 0,
		riderChaMod: rider?.system.attributes?.cha?.mod ?? 0
	};
}

/**
 * The mount a character rides: the NPC in play whose riders name them (p450; M144).
 * @param {Actor} actor
 * @returns {Actor|null}
 */
export const mountRiddenBy = (actor) => actorsInPlay({ type: "npc" }).find((npc) => npc.system.rider.includes(actor.id)) ?? null;

/**
 * The animal an agent rides, or failing that the one they target.
 * @param {Actor} agent
 * @returns {Actor|null}
 */
function mountOf(agent) {
	const animal = (actor) => actor?.type === "npc" && actor.system.animal;
	const ridden = mountRiddenBy(agent);
	if (animal(ridden)) return ridden;
	const targeted = targetedActor();
	return animal(targeted) ? targeted : null;
}

/**
 * What qualities do to a skill check (p447–452): an NPC's situational
 * bonuses, error range and cap changes; an agent handling a wild animal's −8.
 * @param {Actor} actor
 * @param {object|null} row The check's row in Table 2.9, or null for an untyped check.
 * @param {object} [options]
 * @param {string|null} [options.conflict] The Dramatic Conflict's type.
 * @returns {QualityEffect}
 */
export function checkQualityEffects(actor, row, { conflict = null } = {}) {
	if (actor?.type === "npc") {
		return npcCheckEffects({
			traits: actor.system.traits, check: row?.key ?? null, tags: row?.tags ?? [], situation: npcSituation(actor, { conflict })
		});
	}
	if (actor?.type === "agent" && row?.key === "maneuverAnimal") {
		const mount = mountOf(actor);
		if (mount && !mount.system.trained) return { ...NOTHING, bonus: WILD_MOUNT_PENALTY };
	}
	return NOTHING;
}

/**
 * What an NPC's qualities do to its attacks now (p448–450): clumsy after
 * moving, and diurnal or nocturnal in the wrong light.
 * @param {Actor} actor
 * @returns {QualityEffect}
 */
export function attackQualityEffects(actor) {
	if (actor?.type !== "npc") return NOTHING;
	return npcCheckEffects({ traits: actor.system.traits, attack: true, situation: npcSituation(actor) });
}
