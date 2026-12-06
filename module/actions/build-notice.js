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
 * The notice's button, for a GM. The player who built the agent sees their own whisper too, with no button.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateNotice(message, html) {
	const notice = flagState(message, BUILD_NOTICE_FLAG);
	if (!notice || !game.user.isGM || !fromUuidSync(notice.actor)?.isOwner) return;
	const controls = [{ action: "sheet", label: t("spycraft.builder.notice.open"), icon: "fa-solid fa-id-card" }];
	appendControls(html, controls, "buildNotice", async () => {
		const actor = fromUuidSync(notice.actor);
		// Deleted since the card was drawn.
		if (!actor) return warn("spycraft.builder.notice.gone");
		return actor.sheet.render(true);
	});
}

/** The flag a build waiting for the GC's approval was marked with, before M208. */
const OLD_REVIEW_FLAG = "review";

/**
 * Builds sent for the GC's approval before M208 are builds like any other now: the active GM's client clears the
 * approval flag from users and agents when the world loads. The whispers about them stay, as text with no buttons.
 */
export async function clearOldReviews() {
	if (game.user !== game.users.activeGM) return;
	const holders = [...game.users, ...game.actors.filter((actor) => actor.type === "agent")]
		.filter((holder) => holder.getFlag(SYSTEM_ID, OLD_REVIEW_FLAG) !== undefined);
	for (const holder of holders) {
		try {
			await holder.unsetFlag(SYSTEM_ID, OLD_REVIEW_FLAG);
		} catch (error) {
			console.error(error);
		}
	}
}

/** Called during init. */
export function registerBuildNotice() {
	Hooks.on("renderChatMessageHTML", activateNotice);
	Hooks.once("ready", () => clearOldReviews());
}
