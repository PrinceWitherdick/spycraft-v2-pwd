import { REVIEW_CARD_FLAG, REVIEW_FLAG, isPending, pendingReviews } from "../actions/build-review.js";
import { appendControls, flagState } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { SYSTEM_ID } from "../system-id.js";
import { AgentBuilder, DRAFT_FLAG, newWindowId } from "./AgentBuilder.js";

/**
 * Where the builder opens from beyond the agent sheet: the Actors
 * directory's New agent button and, for the GM, the builds waiting for
 * approval; and the buttons on the whispers about a build
 * (module/actions/build-review.js).
 */

/**
 * @param {Actor|User} holder
 * @returns {boolean} Whether the current user may carry on with the build kept there.
 */
const ownsBuild = (holder) => (holder.documentName === "User" ? holder === game.user : holder.isOwner);

/** Whether the directory's New agent button last drew with a draft to carry on. */
let drawnWithDraft = null;

/**
 * A button for the directory's header.
 * @param {{icon: string, label: string, tooltip?: string, onClick: () => unknown}} button
 * @returns {HTMLButtonElement}
 */
function headerButton({ icon, label, tooltip, onClick }) {
	const element = document.createElement("button");
	element.type = "button";
	element.innerHTML = `<i class="fa-solid ${icon}" inert></i> `;
	element.append(label);
	if (tooltip) element.dataset.tooltip = tooltip;
	element.addEventListener("click", onClick);
	return element;
}

/**
 * New agent (or carrying on with one) under the directory's own buttons, so
 * players need no permission to create actors; the GM also sees each build
 * waiting for approval.
 * @param {ApplicationV2} _app
 * @param {HTMLElement} html
 */
function onRenderDirectory(_app, html) {
	html.querySelector(".spycraft-directory-builds")?.remove();
	const actions = html.querySelector(".directory-header .header-actions");
	if (!actions) return;
	const box = document.createElement("div");
	box.className = "spycraft-directory-builds";
	const user = game.user;
	drawnWithDraft = AgentBuilder.hasDraft(user);
	const label = isPending(user) ? t("spycraft.builder.review.waitingButton")
		: drawnWithDraft ? t("spycraft.builder.continueNew") : t("spycraft.builder.newAgent");
	box.append(headerButton({ icon: "fa-user-plus", label, tooltip: t("spycraft.builder.newAgentHint"), onClick: () => AgentBuilder.openNew() }));
	if (user.isGM) {
		for (const { holder, name, user: player } of pendingReviews()) {
			box.append(headerButton({
				icon: "fa-stamp",
				label: t("spycraft.builder.review.reviewButton", { name, user: player?.name ?? "—" }),
				onClick: () => AgentBuilder.openFor(holder)
			}));
		}
	}
	actions.after(box);
}

/**
 * The buttons on a whisper about a build: the GM opens one waiting for them,
 * and the player carries on with one sent back or opens the agent approved.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateReviewCard(message, html) {
	const card = flagState(message, REVIEW_CARD_FLAG);
	if (!card) return;
	const holder = fromUuidSync(card.holder);
	const controls = [];
	if (card.kind === "sent" && game.user.isGM && isPending(holder)) {
		controls.push({ action: "open", label: t("spycraft.builder.review.open"), icon: "fa-solid fa-stamp" });
	} else if (card.kind === "returned" && holder && ownsBuild(holder) && AgentBuilder.hasDraft(holder)) {
		controls.push({ action: "open", label: t("spycraft.builder.continueBuild"), icon: "fa-solid fa-user-plus" });
	} else if (card.kind === "approved" && fromUuidSync(card.actor)?.isOwner) {
		controls.push({ action: "sheet", label: t("spycraft.builder.review.openAgent"), icon: "fa-solid fa-id-card" });
	}
	if (!controls.length) return;
	appendControls(html, controls, "reviewAction", async (button) => {
		if (button.dataset.reviewAction === "sheet") return fromUuidSync(card.actor)?.sheet.render(true);
		const target = fromUuidSync(card.holder);
		// Approved or withdrawn since the card was drawn.
		if (!target || (card.kind === "sent" ? !isPending(target) : !AgentBuilder.hasDraft(target))) return warn("spycraft.builder.review.gone");
		AgentBuilder.openFor(target);
	});
}

/**
 * Another user changed a build or its review: the directory shows it, and
 * an open window reads it again, or closes once the build is written.
 * @param {Actor|User} holder
 * @param {object} change
 * @param {object} _options
 * @param {string} userId
 */
function onHolderChanged(holder, change, _options, userId) {
	const flags = change.flags?.[SYSTEM_ID];
	if (!flags || !(REVIEW_FLAG in flags || DRAFT_FLAG in flags)) return;
	// A draft's autosaves leave the button as it was; only its coming or going changes it.
	if (REVIEW_FLAG in flags || (holder === game.user && AgentBuilder.hasDraft(holder) !== drawnWithDraft)) ui.actors?.render();
	if (userId === game.user.id) return;
	const app = AgentBuilder.windowFor(holder);
	if (!app) return;
	// Sending back and withdrawing leave the draft; only writing the build clears it.
	if (AgentBuilder.hasDraft(holder)) app.reload();
	else app.close();
}

/** Called during init. */
export function registerBuilderLaunch() {
	Hooks.on("renderActorDirectory", onRenderDirectory);
	Hooks.on("renderChatMessageHTML", activateReviewCard);
	Hooks.on("updateUser", onHolderChanged);
	Hooks.on("updateActor", (actor, ...rest) => {
		if (actor.type === "agent") onHolderChanged(actor, ...rest);
	});
	Hooks.on("deleteUser", (user) => foundry.applications.instances.get(newWindowId(user))?.close());
}
