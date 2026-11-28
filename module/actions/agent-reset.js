import { closeBuilders } from "../apps/agent-builder/shared.js";
import { agentSetupUpdate } from "./campaign-setup.js";
import { startingNetWorth } from "../rules/wealth.js";
import { SETTINGS, safeSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";

const { ForcedDeletion, ForcedReplacement } = foundry.data.operators;

/**
 * Start an agent over, as if just created: every item and effect gone, the system's data back to a new agent's and
 * the system's flags cleared, so the sheet opens again on its first page (the builder or by hand). The actor itself
 * stays, with its name, portrait, token, folder and owners, so the player keeps the agent they were given and the
 * scenes, combats and campaign that name it still do.
 * @param {Actor} actor An agent.
 */
export async function resetAgent(actor) {
	// An open builder would write its draft back on closing, so it's closed, its draft thrown away, before the flags go.
	await closeBuilders(actor);
	// Only the update below redraws the sheet.
	const effects = actor.effects.map((effect) => effect.id);
	const items = actor.items.map((item) => item.id);
	await Promise.all([
		effects.length && actor.deleteEmbeddedDocuments("ActiveEffect", effects, { render: false }),
		items.length && actor.deleteEmbeddedDocuments("Item", items, { render: false })
	]);
	const system = actor.system.constructor.cleanData();
	// A new agent's Net Worth falls with the GC's scale, as AgentModel#_preCreate has it (p442; M125).
	system.netWorth = startingNetWorth(safeSetting(SETTINGS.netWorthScale, 1));
	// And it takes the campaign setup's Organization and campaign, as SpycraftActor#_preCreate gives a new agent.
	const fresh = { system };
	for (const [path, value] of Object.entries(agentSetupUpdate(system))) foundry.utils.setProperty(fresh, path, value);
	await actor.update({
		system: ForcedReplacement.create(system),
		[`flags.${SYSTEM_ID}`]: new ForcedDeletion()
	});
}
