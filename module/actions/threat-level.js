import { SETTINGS, getSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { activeAgents, missionThreatLevel } from "./action-dice.js";
import { actorsInPlay } from "./scene.js";

/**
 * The Threat Level NPCs are built at (p425, p454): the GC's setting, or the
 * team's default from the agents in play. Working that out means reading
 * other actors, which aren't all ready while the world loads, so NPCs read a
 * copy kept here, and every NPC is worked out again when it changes.
 */

let current = null;

/**
 * The mission's Threat Level as NPCs use it. Before the world is ready it's
 * the GC's setting, or 1.
 * @returns {number}
 */
export function currentThreatLevel() {
	if (current !== null) return current;
	try {
		return getSetting(SETTINGS.threatLevel) || 1;
	} catch {
		return 1;
	}
}

/** Work the Threat Level out again, and every NPC with it if it moved. */
export function refreshThreatLevel() {
	if (!game.ready) return;
	const value = missionThreatLevel(activeAgents()).value;
	// Compared with what NPCs were last worked out at, the setting's value while the world loaded.
	const previous = currentThreatLevel();
	current = value;
	if (value === previous) return;
	for (const actor of actorsInPlay({ allScenes: true }).filter((entry) => entry.type === "npc")) {
		actor.reset();
		// Re-render only sheets already open; reading `actor.sheet` would build one for every NPC.
		actor.render();
	}
}

/**
 * The events that can move it: the GC's setting (which fires the panel's
 * hook), players joining or leaving, and agents gaining or losing levels.
 */
export function registerThreatLevel() {
	Hooks.once("ready", refreshThreatLevel);
	Hooks.on(`${SYSTEM_ID}.gcActionDice`, refreshThreatLevel);
	Hooks.on("userConnected", refreshThreatLevel);
	const agentChanged = (actor) => {
		if (actor.type === "agent") refreshThreatLevel();
	};
	Hooks.on("createActor", agentChanged);
	Hooks.on("deleteActor", agentChanged);
	Hooks.on("updateActor", (actor, change) => {
		if (actor.type === "agent" && (foundry.utils.hasProperty(change, "system.advancement") || "ownership" in change)) refreshThreatLevel();
	});
}
