import { areaWaiting } from "../actions/area.js";
import { contestWaiting } from "../actions/contest.js";
import { saveWaiting } from "../actions/save.js";
import { spycraftDialog } from "../dialogs.js";
import { t, warn } from "../i18n.js";
import { waitingEntries } from "../rules/apply-hits.js";
import { flagState } from "./cards.js";
import { damageWaiting } from "./damage-card.js";

/**
 * What's waiting (M152): a short list at the head of the combat tracker, in its window and in the sidebar, of the cards a
 * fight still waits on. For the GC: damage cards with a target not yet hit, hits waiting to get through cover, area cards
 * not applied, failed saves not resolved, contests not rolled or resolved, and Refresh dice not taken. For a player, only
 * what waits on them: a contest roll of theirs, a failed save they may still boost, their Refresh. Each entry scrolls the
 * chat log to its card and flashes it. The GC's Next Round asks once a round while entries wait.
 *
 * Each kind of card says what it waits on itself (WAITING_CARDS): the damage card (module/chat/damage-card.js),
 * the area card (module/actions/area.js), a save's check card (module/actions/save.js) and the contest card
 * (module/actions/contest.js). The list is read from the chat log's newest cards back to the fight's start, and drawn
 * again a frame after a card changes.
 */

/**
 * What one card waits on: a WaitingCard (module/rules/apply-hits.js) without its message's id and time, and with its
 * label to be worked out only for the entries shown.
 * @typedef {object} WaitingEntry
 * @property {string} kind One of module/rules/apply-hits.js WAITING_KINDS.
 * @property {boolean} pending It's still waiting on someone.
 * @property {boolean} [mine] It waits on this user.
 * @property {string[]} [who] Who hasn't rolled, for a contest.
 * @property {() => string} label What it's about, for the entry.
 */

/**
 * By flag, what a card carrying it waits on, or null when it waits on nothing. Filled during init (registerWaiting);
 * the list reads these cards and their changes redraw it.
 * @type {Map<string, (message: ChatMessage, state: object) => WaitingEntry|null>}
 */
const WAITING_CARDS = new Map();

/**
 * What a contest card waits on (module/actions/contest.js contestWaiting).
 * @param {ChatMessage} message
 * @returns {WaitingEntry|null}
 */
function contestEntry(message) {
	const waiting = contestWaiting(message);
	if (!waiting) return null;
	return {
		kind: "contest", pending: waiting.pending, mine: waiting.mine, who: waiting.who,
		label: () => (waiting.who.length
			? t("spycraft.waiting.contestRoll", { title: waiting.title, names: waiting.who.join(", ") })
			: t("spycraft.waiting.contestResolve", { title: waiting.title }))
	};
}

/**
 * What a Refresh card waits on (module/actions/combat-actions.js): its dice, until taken.
 * @param {ChatMessage} _message
 * @param {{actor?: string, used?: boolean}} state
 * @returns {WaitingEntry}
 */
function refreshEntry(_message, state) {
	const actor = () => fromUuidSync(state.actor ?? "");
	return {
		kind: "refresh", pending: !state.used, mine: !game.user.isGM && Boolean(actor()?.isOwner),
		label: () => t("spycraft.waiting.refresh", { name: actor()?.name ?? "" })
	};
}

/** How long an entry's card stays lit once it's scrolled to, in ms. */
const FLASH_MS = 1600;

/**
 * The cards posted since a time that wait on this user: for the GC every one still waiting, for a player only theirs.
 * The chat log is read from its newest card back, oldest first in the result.
 * @param {number} since
 * @returns {(WaitingEntry & {id: string, time: number})[]}
 */
function waitingCards(since) {
	const isGM = game.user.isGM;
	const messages = game.messages.contents;
	const cards = [];
	for (let index = messages.length - 1; index >= 0; index--) {
		const message = messages[index];
		if (message.timestamp < since) break;
		if (!message.visible) continue;
		for (const [flag, entryOf] of WAITING_CARDS) {
			const state = flagState(message, flag);
			const entry = state ? entryOf(message, state) : null;
			if (entry?.pending && (isGM || entry.mine)) cards.push({ ...entry, id: message.id, time: message.timestamp });
		}
	}
	return cards.reverse();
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
 * @returns {{entries: import("../rules/apply-hits.js").WaitingCard[], more: number, total: number}}
 */
export function waitingIn(combat) {
	if (!combat?.started) return { entries: [], more: 0, total: 0 };
	const since = fightSince(combat);
	const { entries, more, total } = waitingEntries(waitingCards(since), { isGM: game.user.isGM, since });
	return { entries: entries.map((entry) => ({ ...entry, label: entry.label() })), more, total };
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
 * @param {ReturnType<typeof waitingIn>} waiting What waits in the fight.
 * @returns {HTMLElement|null}
 */
function waitingElement({ entries, more }) {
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
 * Put a strip under a rendered tracker's header (or at the head of its content), in place of the one it had: the cards
 * the fight waits on, the conflicts beside it (module/apps/CombatTracker.js).
 * @param {HTMLElement} element The tracker's element.
 * @param {string} selector The strip's, to find the old one by.
 * @param {HTMLElement|null} strip Null to only take the old one away.
 */
export function mountUnderHeader(element, selector, strip) {
	element.querySelector(selector)?.remove();
	if (!strip) return;
	const header = element.querySelector(".combat-tracker-header");
	if (header) header.after(strip);
	else (element.querySelector(".window-content") ?? element).prepend(strip);
}

/**
 * Draw something into each rendered combat tracker: the sidebar's and its popped-out window.
 * @param {(element: HTMLElement, combat: Combat|null) => void} draw
 */
export function forEachTracker(draw) {
	for (const tracker of [ui.combat, ui.combat?.popout]) {
		if (tracker?.rendered) draw(tracker.element, tracker.viewed ?? null);
	}
}

/**
 * Draw the list into a rendered tracker, in place of the one it had.
 * @param {HTMLElement|null|undefined} element The tracker's element.
 * @param {Combat|null} combat
 * @param {Map<Combat, ReturnType<typeof waitingIn>>|null} [read] What waits in each fight, already read from the chat log
 *   for this redraw: the sidebar's tracker and its window show the same fight, so the log is read once for both.
 */
export function drawWaiting(element, combat, read = null) {
	if (!element) return;
	let waiting = null;
	if (combat) {
		waiting = read?.get(combat) ?? waitingIn(combat);
		read?.set(combat, waiting);
	}
	mountUnderHeader(element, ".spycraft-waiting", waiting ? waitingElement(waiting) : null);
}

/** Set while a redraw waits for the next frame. */
let queued = false;

/** Redraw the list in the sidebar tracker and its window, on the next frame. */
function queueRedraw() {
	if (queued || !game.ready) return;
	queued = true;
	requestAnimationFrame(() => {
		queued = false;
		const read = new Map();
		forEachTracker((element, combat) => drawWaiting(element, combat, read));
	});
}

/**
 * Redraw when a card the list reads changes.
 * @param {ChatMessage} message
 */
function onCardChange(message) {
	for (const flag of WAITING_CARDS.keys()) {
		if (flagState(message, flag)) return queueRedraw();
	}
}

/** The fight and round the GC was last asked about, so Next Round asks once a round. */
let askedFor = "";

/** The question while it's open, for its fight and round: a second Next Round waits for the same answer (M217). */
let asking = null;

/**
 * Before the GC ends a round, ask once if cards still wait (M152). Answered no, the round goes on. A second press, or a
 * player's End Turn, while the question is open gets its answer, rather than ending the round under it.
 * @param {Combat} combat
 * @returns {Promise<boolean>} Whether to end the round.
 */
export async function confirmRoundEnd(combat) {
	const key = `${combat.id}:${combat.round}`;
	if (!game.user.isGM) return true;
	if (asking?.key === key) return asking.answer;
	if (askedFor === key) return true;
	const { total } = waitingIn(combat);
	if (!total) return true;
	askedFor = key;
	const question = { key, answer: spycraftDialog.confirm({
		window: { title: t("spycraft.waiting.endTitle"), icon: "fa-solid fa-hourglass-half" },
		content: `<p>${t("spycraft.waiting.endConfirm", { count: total })}</p>`,
		// Ending the round is the default, so a test's or macro's Next Round carries on.
		yes: { default: true },
		no: { default: false }
	}).then(Boolean) };
	asking = question;
	try {
		return await question.answer;
	} finally {
		if (asking === question) asking = null;
	}
}

/** Called during init. */
export function registerWaiting() {
	// Each card module's own reading.
	const cards = [["damage", damageWaiting], ["area", areaWaiting], ["check", saveWaiting], ["contest", contestEntry], ["refresh", refreshEntry]];
	for (const [flag, entryOf] of cards) WAITING_CARDS.set(flag, entryOf);
	for (const hook of ["createChatMessage", "updateChatMessage", "deleteChatMessage"]) Hooks.on(hook, onCardChange);
}
