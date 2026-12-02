import { conditionAddsOf } from "../actions/conditions.js";
import { isImprovised } from "../actions/feat-rules.js";
import { drivingOf } from "../actions/vehicle-feats.js";
import { actorWind } from "../actions/weather.js";
import { exertionBonuses } from "../rules/athletics.js";
import { windSlows } from "../rules/events.js";
import { markValues, marksInForce } from "../rules/feat-uses.js";
import { CALTROPS_SPEED_FLAG, caltropsSpeed } from "../rules/weapon-handling.js";
import { SYSTEM_ID } from "../system-id.js";

/**
 * What an agent and an NPC both give their derivation (module/rules/agent.js deriveAgent, module/rules/npc.js deriveNpc):
 * the state they're in and what they hold.
 * @param {foundry.abstract.TypeDataModel} system The agent's or NPC's data.
 * @param {object} now The running scene, combat, session and mission (module/actions/feat-rules.js epochs).
 * @param {Item[]} items What the character owns.
 * @returns {object}
 */
export function characterInputs(system, now, items) {
	const { parent } = system;
	const flags = parent.flags?.[SYSTEM_ID];
	return {
		// Statuses are gathered from Active Effects before this runs (Actor#prepareEmbeddedDocuments).
		conditions: [...(parent.statuses ?? [])],
		// The numbers some held statuses add to their own, from each effect's `adds` flag (a doubled Cheap Shot's, an
		// Atemi's, Undermine's; M65, module/actions/conditions.js statusAdds).
		conditionAdds: conditionAddsOf(parent),
		// Feats' marks in force, such as a rage's (module/actions/feat-rules.js).
		marks: marksInForce(system.marks, now),
		markValues: markValues(system.marks, now),
		// The weapons carried, which the derivation narrows to those held ready, for feats that ask what the character
		// holds (module/rules/feat-rules.js armedWith).
		weapons: items.filter((item) => item.type === "weapon")
			.map((item) => ({ id: item.id, name: item.name, system: item.system, improvised: isImprovised(item) })),
		// The vehicle or mount it drives (module/actions/vehicle-feats.js).
		driving: drivingOf(parent),
		stance: system.stance,
		// Speed Push and Power Lifting in force (p118–119).
		exertion: exertionBonuses(flags?.exertion, game.time?.worldTime ?? 0),
		// Caltrops slow whoever failed their save to the end of the scene (p307).
		// The wind where they stand slows them too (Table 7.3, p404; M144): a tornado to the 5-ft. step alone.
		hampered: caltropsSpeed(flags?.[CALTROPS_SPEED_FLAG], now.scene) + windSlows(actorWind(parent)),
		stress: system.stress,
		subdual: system.subdual,
		injuries: system.injuries,
		attributeDamage: system.attributeDamage
	};
}
