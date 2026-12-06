import { SYSTEM_ID } from "../system-id.js";
import { AgentBuilder, DRAFT_FLAG, newWindowId } from "./AgentBuilder.js";

/**
 * Keeping an open builder in step with its draft when another user changes it: the GC finishing a build for a
 * player, say, or making the agent a player built (module/apps/agent-builder/finish.js). Players start a new agent
 * from their New Agent macro (module/apps/new-agent-macro.js); the GC's notice of one a player built is in
 * module/actions/build-notice.js.
 */

/**
 * Another user changed a build: an open window reads it again, or closes once the build is written.
 * @param {Actor|User} holder
 * @param {object} change
 * @param {object} _options
 * @param {string} userId
 */
function onHolderChanged(holder, change, _options, userId) {
	const flags = change.flags?.[SYSTEM_ID];
	if (!flags || !(DRAFT_FLAG in flags) || userId === game.user.id) return;
	const app = AgentBuilder.windowFor(holder);
	if (!app) return;
	// Only writing the build clears the draft.
	if (AgentBuilder.hasDraft(holder)) app.reload();
	else app.close();
}

/** Called during init. */
export function registerBuilderLaunch() {
	Hooks.on("updateUser", onHolderChanged);
	Hooks.on("updateActor", (actor, ...rest) => {
		if (actor.type === "agent") onHolderChanged(actor, ...rest);
	});
	Hooks.on("deleteUser", (user) => foundry.applications.instances.get(newWindowId(user))?.close());
}
