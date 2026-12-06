import { SYSTEM_ID } from "../system-id.js";
import { AgentBuilder, DRAFT_FLAG, newWindowId } from "./AgentBuilder.js";
import { internals } from "./agent-builder/internals.js";

/**
 * Keeping an open builder in step with its draft when another user changes it: the GC finishing a build for a
 * player, say, or making the agent a player built (module/apps/agent-builder/finish.js). Players start a new agent
 * from their New Agent macro (module/apps/new-agent-macro.js); the GC's notice of one a player built is in
 * module/actions/build-notice.js.
 */

/**
 * A build's draft changed: a window open on it reads it again when another user changed it, or closes once the build
 * is written. Whoever wrote it, this user included (the active GM's client answering a player's createAgent query
 * writes the player's agent while the GM may have the same build open), a window that isn't itself finishing closes
 * without saving, so the build it holds can't be kept again and finished twice.
 * @param {Actor|User} holder
 * @param {object} change
 * @param {object} _options
 * @param {string} userId
 */
function onHolderChanged(holder, change, _options, userId) {
	const flags = change.flags?.[SYSTEM_ID];
	if (!flags || !(DRAFT_FLAG in flags || `-=${DRAFT_FLAG}` in flags)) return;
	const app = AgentBuilder.windowFor(holder);
	if (!app) return;
	// Only writing the build clears the draft.
	if (!AgentBuilder.hasDraft(holder)) {
		if (!internals(app)?.finished) app.close({ discard: true });
		return;
	}
	if (userId !== game.user.id) app.reload();
}

/** Called during init. */
export function registerBuilderLaunch() {
	Hooks.on("updateUser", onHolderChanged);
	Hooks.on("updateActor", (actor, ...rest) => {
		if (actor.type === "agent") onHolderChanged(actor, ...rest);
	});
	Hooks.on("deleteUser", (user) => foundry.applications.instances.get(newWindowId(user))?.close());
}
