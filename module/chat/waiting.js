import { contestWaiting } from "../actions/contest.js";
import { targetKind } from "../actions/damage.js";
import { spycraftDialog } from "../dialogs.js";
import { t, warn } from "../i18n.js";
import { waitingEntries } from "../rules/apply-hits.js";
import { cardOutcome, saveResolvable } from "../rules/check-card.js";
import { flagState, flaggedMessages } from "./cards.js";

/**
 * What's waiting (M152): a short list at the head of the combat tracker, in its window and in the sidebar, of the cards a
 * fight still waits on. For the GC: damage cards with a target not yet hit, hits waiting to get through cover, area cards
 * not applied, failed saves not resolved, contests not rolled or resolved, and Refresh dice not taken. For a player, only
 * what waits on them: a contest roll of theirs, a failed save they may still boost, their Refresh. Each entry scrolls the
 * chat log to its card and flashes it. The GC's Next Round asks once a round while entries wait.
 *
 * It's read from the cards' flags through the index in module/chat/cards.js, and drawn again a frame after a card
 * changes.
 */

/** The flags the list reads, and so the cards whose changes redraw it. */
const FLAGS = Object.freeze(["damage", "area", "check", "contest", "refresh"]);

/** Areas whose damage goes out from the area card, not the damage card. */
const AREA_DAMAGE = new Set(["blast", "cone", "cluster"]);

/** How long an entry's card stays lit once it's scrolled to, in ms. */
const FLASH_MS = 1600;

/**
 * The cards that may be waiting, posted since a time.
 * @param {number} since
 * @returns {import("../rules/apply-hits.js").WaitingCard[]}
 */
function waitingCards(since) {
	const recent = (flag) => flaggedMessages(flag).filter((message) => message.timestamp >= since && message.visible);
	const cards = [];
	for (const message of recent("damage")) {
		const state = flagState(message, "damage");
		const target = state.target ? fromUuidSync(state.target) : null;
		if (!target || !targetKind(target) || AREA_DAMAGE.has(state.area?.kind) || state.aimItem) continue;
		const pending = !state.heldInstead && !state.applied.some((entry) => entry.uuid === target.uuid);
		cards.push({
			id: message.id, kind: state.cover ? "cover" : "damage", time: message.timestamp, pending,
			label: t(state.cover ? "spycraft.waiting.cover" : "spycraft.waiting.damage", { weapon: state.weapon || t("spycraft.damage.title"), name: state.targetName || target.name })
		});
	}
	for (const message of recent("area")) {
		const state = flagState(message, "area");
		const pending = !state.applied && (state.targets ?? []).some((entry) => entry.amount > 0 && !entry.applied);
		cards.push({ id: message.id, kind: "area", time: message.timestamp, pending, label: t("spycraft.waiting.area", { name: state.name ?? "" }) });
	}
	for (const message of recent("check")) {
		const state = flagState(message, "check");
		if (!state.save) continue;
		const outcome = cardOutcome(state);
		const roller = fromUuidSync(state.actor ?? "");
		// A player's own failed save they may still boost.
		const mine = !game.user.isGM && Boolean(roller?.isOwner) && outcome.success === false && Boolean(outcome.canBoost) && !state.save.applied;
		cards.push({
			id: message.id, kind: "save", time: message.timestamp, pending: saveResolvable(state, outcome) || mine, mine,
			label: t("spycraft.waiting.save", { name: roller?.name ?? "", save: t(`spycraft.saves.${state.save.key}`) })
		});
	}
	for (const message of recent("contest")) {
		const waiting = contestWaiting(message);
		if (!waiting) continue;
		const label = waiting.who.length
			? t("spycraft.waiting.contestRoll", { title: waiting.title, names: waiting.who.join(", ") })
			: t("spycraft.waiting.contestResolve", { title: waiting.title });
		cards.push({ id: message.id, kind: "contest", time: message.timestamp, pending: waiting.pending, mine: waiting.mine, who: waiting.who, label });
	}
	for (const message of recent("refresh")) {
		const state = flagState(message, "refresh");
		const actor = fromUuidSync(state.actor ?? "");
		const mine = !game.user.isGM && Boolean(actor?.isOwner);
		cards.push({ id: message.id, kind: "refresh", time: message.timestamp, pending: !state.used, mine, label: t("spycraft.waiting.refresh", { name: actor?.name ?? "" }) });
	}
	return cards;
}

/**
 * When a fight began, for which cards are its business: its creation.
 * @param {Combat} combat
 * @returns {number}
 */
const fightSince = (combat) => combat?._stats?.createdTime ?? 0;

/**
 * What waits in a fight for this user.
 * @param {Combat|null} combat
 * @returns {ReturnType<typeof waitingEntries>}
 */
export function waitingIn(combat) {
	if (!combat?.started) return { entries: [], more: 0, total: 0 };
	return waitingEntries(waitingCards(fightSince(combat)), { isGM: game.user.isGM, since: fightSince(combat) });
}

/** The icon each kind of entry carries. */
const ICONS = Object.freeze({
	damage: "fa-heart-crack", cover: "fa-shield-halved", area: "fa-burst", save: "fa-shield-heart", contest: "fa-people-arrows", refresh: "fa-mug-hot"
});

/**
 * Scroll the chat log to a card and light it up.
 * @param {string} id
 */
function showCard(id) {
	if (ui.sidebar?.tabGroups?.primary !== "chat" && !ui.combat?.popout?.rendered) ui.chat?.activate?.();
	const element = ui.chat?.element?.querySelector(`.chat-message[data-message-id="${id}"]`)
		?? document.querySelector(`#chat .chat-message[data-message-id="${id}"]`);
	if (!element) return warn("spycraft.waiting.notShown");
	element.scrollIntoView({ block: "center", behavior: "smooth" });
	element.classList.add("spycraft-flash");
	setTimeout(() => element.classList.remove("spycraft-flash"), FLASH_MS);
}

/**
 * The list's markup, or null with nothing waiting.
 * @param {Combat} combat
 * @returns {HTMLElement|null}
 */
function waitingElement(combat) {
	const { entries, more } = waitingIn(combat);
	if (!entries.length) return null;
	const box = document.createElement("section");
	box.className = "spycraft-waiting";
	box.setAttribute("aria-label", t("spycraft.waiting.title"));
	const heading = document.createElement("h4");
	heading.className = "spycraft-waiting__title";
	heading.textContent = t("spycraft.waiting.title");
	box.append(heading);
	const list = document.createElement("ul");
	list.className = "spycraft-waiting__list";
	for (const entry of entries) {
		const item = document.createElement("li");
		const button = document.createElement("button");
		button.type = "button";
		button.className = "spycraft-waiting__entry";
		button.dataset.messageId = entry.id;
		button.dataset.tooltip = t("spycraft.waiting.show");
		const icon = document.createElement("i");
		icon.className = `fa-solid ${ICONS[entry.kind] ?? "fa-hourglass-half"}`;
		icon.setAttribute("inert", "");
		const text = document.createElement("span");
		text.textContent = entry.label;
		button.append(icon, text);
		button.addEventListener("click", (event) => {
			event.preventDefault();
			event.stopPropagation();
			showCard(entry.id);
		});
		item.append(button);
		list.append(item);
	}
	if (more) {
		const item = document.createElement("li");
		item.className = "spycraft-waiting__more";
		item.textContent = t("spycraft.waiting.more", { count: more });
		list.append(item);
	}
	box.append(list);
	return box;
}

/**
 * Draw the list into a rendered tracker, in place of the one it had.
 * @param {HTMLElement|null|undefined} element The tracker's element.
 * @param {Combat|null} combat
 */
export function drawWaiting(element, combat) {
	if (!element) return;
	element.querySelector(".spycraft-waiting")?.remove();
	const box = combat ? waitingElement(combat) : null;
	if (!box) return;
	const header = element.querySelector(".combat-tracker-header");
	const content = element.querySelector(".window-content") ?? element;
	if (header) header.after(box);
	else content.prepend(box);
}

/** Set while a redraw waits for the next frame. */
let queued = false;

/** Redraw the list in the sidebar tracker and its window, on the next frame. */
function queueRedraw() {
	if (queued || !game.ready) return;
	queued = true;
	requestAnimationFrame(() => {
		queued = false;
		for (const tracker of [ui.combat, ui.combat?.popout]) {
			if (tracker?.rendered) drawWaiting(tracker.element, tracker.viewed ?? null);
		}
	});
}

/**
 * Redraw when a card the list reads changes.
 * @param {ChatMessage} message
 */
function onCardChange(message) {
	if (FLAGS.some((flag) => flagState(message, flag))) queueRedraw();
}

/** The fight and round the GC was last asked about, so Next Round asks once a round. */
let askedFor = "";

/**
 * Before the GC ends a round, ask once if cards still wait (M152). Answered no, the round goes on.
 * @param {Combat} combat
 * @returns {Promise<boolean>} Whether to end the round.
 */
export async function confirmRoundEnd(combat) {
	const key = `${combat.id}:${combat.round}`;
	if (!game.user.isGM || askedFor === key) return true;
	const { total } = waitingIn(combat);
	if (!total) return true;
	askedFor = key;
	const confirmed = await spycraftDialog.confirm({
		window: { title: t("spycraft.waiting.endTitle"), icon: "fa-solid fa-hourglass-half" },
		content: `<p>${t("spycraft.waiting.endConfirm", { count: total })}</p>`,
		// Ending the round is the default, so a test's or macro's Next Round carries on.
		yes: { default: true },
		no: { default: false }
	});
	return Boolean(confirmed);
}

/** Called during init. */
export function registerWaiting() {
	for (const hook of ["createChatMessage", "updateChatMessage", "deleteChatMessage"]) Hooks.on(hook, onCardChange);
}
