import { appendControls, flagState, renderCard } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { SYSTEM_ID } from "../system-id.js";

/**
 * The GC's notice of an agent a player built (module/apps/agent-builder/finish.js). A player's Finish writes the agent
 * at once, with no approval to wait for; the GC is told in a whisper, with a button to open the agent's sheet, and
 * looks it over whenever they like.
 */

/** The chat message flag on a notice: `{actor}`, the agent's UUID. */
export const BUILD_NOTICE_FLAG = "buildNotice";

/**
 * Whisper every GM that this player built an agent. A GM's own build says nothing.
 * @param {Actor} actor The agent written.
 * @returns {Promise<ChatMessage|null>}
 */
export async function noticeBuild(actor) {
	if (game.user.isGM) return null;
	const ids = game.users.filter((user) => user.isGM).map((user) => user.id);
	if (!ids.length) return null;
	return ChatMessage.implementation.create({
		speaker: { alias: game.user.name },
		content: await renderCard("build-notice", { text: t("spycraft.builder.notice.card", { user: game.user.name, name: actor.name }) }),
		whisper: ids,
		flags: { [SYSTEM_ID]: { [BUILD_NOTICE_FLAG]: { actor: actor.uuid } } }
	});
}

/**
 * The notice's button, for whoever may open the agent.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateNotice(message, html) {
	const notice = flagState(message, BUILD_NOTICE_FLAG);
	if (!notice || !fromUuidSync(notice.actor)?.isOwner) return;
	const controls = [{ action: "sheet", label: t("spycraft.builder.notice.open"), icon: "fa-solid fa-id-card" }];
	appendControls(html, controls, "buildNotice", async () => {
		const actor = fromUuidSync(notice.actor);
		// Deleted since the card was drawn.
		if (!actor) return warn("spycraft.builder.notice.gone");
		return actor.sheet.render(true);
	});
}

/** Called during init. */
export function registerBuildNotice() {
	Hooks.on("renderChatMessageHTML", activateNotice);
}
