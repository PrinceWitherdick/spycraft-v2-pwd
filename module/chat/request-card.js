import { requestAdjustments, rollKnowledgeCheck, rollSkillCheck } from "../actions/check.js";
import { promptSave } from "../actions/save.js";
import { answererFor } from "../actions/stand-off.js";
import { checkLabel, saveTitle, t, warn } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { mayRollRequest, requestMode, requestRows } from "../rules/roll-requests.js";
import { SYSTEM_ID } from "../system-id.js";
import { appendControls, flagState, ownersAndGms, postCard, renderCard } from "./cards.js";
import { cardState, commitCheckChange, linkedCheckCards, privateCard, watchLinkedChecks } from "./check-card.js";
import { spycraftDialog } from "../dialogs.js";
import { queryUser } from "../queries.js";

/**
 * Rolls the GC asks for (module/rules/roll-requests.js): the GC posts a card
 * naming the roll and the agents; each agent's owner rolls from it, or from
 * the pop-up it sends them, through their usual dialog with the GC's choices
 * fixed; and the active GC's client keeps the card's results current, setting
 * a hidden DC on each roll as it comes in.
 */

/** Flag holding the request card's state. */
const FLAG = "rollRequest";

/** Query that shows a player the pop-up for one of their agents. */
const POPUP_QUERY = `${SYSTEM_ID}.rollRequest`;

/** How long the GC's client keeps a pop-up's query open, in ms. The player may leave it a while. */
const POPUP_TIMEOUT = 15 * 60_000;

/** Requested rolls this client has a dialog open for, by request card and actor, so an agent rolls once. */
const PENDING = new Set();

/**
 * @typedef {object} RequestState
 * @property {"skill"|"save"|"knowledge"} kind
 * @property {string} [skill]       A skill check's skill.
 * @property {string|null} [check]  Its check, or null for an untyped one.
 * @property {string} [attribute]   Its attribute.
 * @property {string} [save]        A save's key.
 * @property {number|null} dc
 * @property {boolean} hideDc       Keep the DC off the players' dialogs; the GC's client sets it on each card.
 * @property {number} threat
 * @property {number} error
 * @property {number} modifier
 * @property {string} mode          A mode forced on a skill check, or "".
 * @property {{actor: string, name: string}[]} participants
 * @property {{actor: string, name: string}|null} [target] The character a check is aimed at, if the GC named one (F-075).
 * @property {string[]} [rolled]    Agents who have rolled, kept by the GC's client for players who can't see a blind roll.
 * @property {string[]} [dcApplied] Check cards that have had the hidden DC set.
 * @property {{message: string, saved: string, failed: string, data: object}} [outcomeNote] A one-line note the GC's
 *   client rewrites with the first participant's outcome once it's rolled: `saved`'s or `failed`'s localization key,
 *   given `data` and the roll's `result` (Bald-Faced Lie, F-266). A roll kept from the players leaves the note as it is.
 */

/**
 * @param {ChatMessage|undefined} message
 * @returns {RequestState|null}
 */
const requestState = (message) => flagState(message, FLAG);

/**
 * What's being asked for, as a heading.
 * @param {RequestState} state
 * @returns {string}
 */
function requestTitle(state) {
	if (state.kind === "save") return saveTitle(state.save);
	if (state.kind === "knowledge") return t("spycraft.check.knowledge");
	return checkLabel(state.skill, state.check, state.attribute);
}

/**
 * The request as the roll entry points take it (module/actions/check.js).
 * @param {ChatMessage} message
 * @param {RequestState} state
 * @param {Actor} actor The agent rolling it.
 * @returns {import("../actions/check.js").RollRequest}
 */
const rollRequestFor = (message, state, actor) => ({
	message: message.id,
	dc: state.dc,
	hideDc: state.hideDc,
	threat: state.threat,
	error: state.error,
	modifier: state.modifier,
	mode: requestMode(state.kind, state.mode),
	target: state.target?.actor ?? null,
	// Another client may have rolled for the agent while the dialog was open.
	stillOpen: () => mayRollNow(message.id, actor)
});

/**
 * Whether an agent may roll their part of a request now, warning if not.
 * @param {string} messageId
 * @param {Actor} actor
 * @returns {boolean}
 */
function mayRollNow(messageId, actor) {
	const message = game.messages.get(messageId);
	const state = requestState(message);
	if (!state) warn("spycraft.check.gone");
	else if (mayRollRequest(state.participants, rollsFor(message, state).rolled, actor.uuid)) return true;
	else warn("spycraft.rollRequest.alreadyRolled", { name: actor.name });
	return false;
}

/**
 * Who has rolled: those the GC's client has recorded, and any card this
 * client can see.
 * @param {ChatMessage} message
 * @param {RequestState} state
 * @returns {{cards: Map<string, ChatMessage>, rolled: Set<string>}}
 */
function rollsFor(message, state) {
	const cards = linkedCheckCards(message.id, FLAG);
	return { cards, rolled: new Set([...(state.rolled ?? []), ...cards.keys()]) };
}

/**
 * The request card's HTML.
 * @param {RequestState} state
 * @param {Map<string, ChatMessage>} cards Each agent's roll.
 * @returns {Promise<string>}
 */
function renderRequestCard(state, cards) {
	const outcomes = new Map([...cards].map(([uuid, card]) => {
		const cardData = cardState(card);
		const { result, success } = cardOutcome(cardData);
		// A roll whispered to the GC stays off a card others see, as a secret one does.
		return [uuid, { mode: privateCard(card) ? "secret" : cardData.mode, result, success }];
	}));
	// A roll recorded but not seen here, such as a blind one, still counts as rolled.
	for (const uuid of state.rolled ?? []) if (!outcomes.has(uuid)) outcomes.set(uuid, { mode: "secret", result: null, success: null });
	const mode = requestMode(state.kind, state.mode);
	const tags = [
		state.hideDc ? t("spycraft.rollRequest.dcHidden") : state.dc != null ? `${t("spycraft.check.dc")} ${state.dc}` : "",
		mode && mode !== "active" ? t(`spycraft.check.modes.${mode}`) : "",
		state.target ? t("spycraft.rollRequest.targetPart", { name: state.target.name }) : "",
		...requestAdjustments(state)
	].filter(Boolean);
	return renderCard("request-card", {
		heading: t("spycraft.rollRequest.cardTitle"),
		title: requestTitle(state),
		tags,
		rows: requestRows(state.participants, outcomes).map((row) => ({
			name: row.name,
			status: row.status,
			result: row.status === "waiting" ? t("spycraft.rollRequest.waiting")
				: row.status === "hidden" ? t("spycraft.group.rolledHidden") : String(row.result),
			good: row.success === true,
			bad: row.success === false
		}))
	});
}


/**
 * Show each player one pop-up for all their agents in the request, without waiting for them (F-072). An agent with no
 * player logged in rolls from the card.
 * @param {ChatMessage} message
 * @param {Actor[]} actors
 */
function sendPopups(message, actors) {
	const byUser = Map.groupBy(actors.map((actor) => ({ actor, user: answererFor(actor) })).filter(({ user }) => user && !user.isGM), ({ user }) => user);
	for (const [user, entries] of byUser) {
		queryUser(user, POPUP_QUERY, { messageId: message.id, actors: entries.map(({ actor }) => actor.uuid) }, { timeout: POPUP_TIMEOUT }).catch(() => null);
	}
}

/**
 * Post a request card, and send its pop-ups. GC only.
 * @param {RequestState} state
 * @param {object} [options]
 * @param {boolean} [options.whisper=false] Only the agents' players and the GCs see it.
 * @param {boolean} [options.popup=true]    Ask each agent's player with a pop-up too.
 * @returns {Promise<ChatMessage|null>}
 */
export async function postRequestCard(state, { whisper = false, popup = true } = {}) {
	if (!game.user.isGM) return null;
	const actors = state.participants.map((entry) => fromUuidSync(entry.actor)).filter(Boolean);
	const message = await postCard(null, await renderRequestCard(state, new Map()), {
		mode: "public",
		flags: { [FLAG]: { ...state, rolled: [], dcApplied: [] } },
		...(whisper ? { whisper: ownersAndGms(...actors) } : {})
	});
	if (popup && message) sendPopups(message, actors);
	return message;
}

/**
 * Roll an agent's part of a request, through the usual dialog with the GC's
 * choices fixed.
 * @param {ChatMessage} message
 * @param {string} actorUuid
 * @param {object} [options]
 * @param {boolean} [options.quick=false] Roll that dialog's defaults without showing it (M217).
 * @returns {Promise<ChatMessage|null>}
 */
export async function rollRequested(message, actorUuid, { quick = false } = {}) {
	const state = requestState(message);
	const actor = fromUuidSync(actorUuid);
	if (!state || !actor?.isOwner) return warn("spycraft.check.gone");
	const key = `${message.id}|${actorUuid}`;
	// The pop-up and the card's button may both be pressed; a roll from another client is caught as the dialog closes.
	if (PENDING.has(key)) {
		warn("spycraft.rollRequest.alreadyRolling", { name: actor.name });
		return null;
	}
	if (!mayRollNow(message.id, actor)) return null;
	const request = rollRequestFor(message, state, actor);
	PENDING.add(key);
	try {
		if (state.kind === "save") return await promptSave(actor, state.save, { request, quick });
		if (state.kind === "knowledge") return await rollKnowledgeCheck(actor, { request, quick });
		return await rollSkillCheck(actor, state.skill, { check: state.check ?? "", attribute: state.attribute, request, quick });
	} finally {
		PENDING.delete(key);
	}
}

/** Whether this user last ticked the pop-up's box for the roll's options, which the next one starts with (M217). */
let optionsFirst = false;

/** The pop-up open on this client for each request card: its dialog and the agents it offers (F-072). */
const OPEN_POPUPS = new Map();

/**
 * The agents of a pop-up still to roll, and this user's to roll.
 * @param {ChatMessage} message
 * @param {RequestState} state
 * @param {string[]} uuids
 * @returns {string[]}
 */
function stillToRoll(message, state, uuids) {
	const { rolled } = rollsFor(message, state);
	return uuids.filter((uuid) => mayRollRequest(state.participants, rolled, uuid) && fromUuidSync(uuid)?.isOwner);
}

/**
 * The player's side of the pop-up: one window for all their agents in the request, with a Roll button for each still
 * to roll. It asks again for the others after each roll, and closes once every one has rolled, from it or the card
 * (F-072), or once it's closed or a roll is called off in its own dialog. A press rolls at once with the usual settings;
 * the tick opens the roll's dialog first, to add a feat, a synergy or gear (M217). It has no button to put it off: its ✕ does
 * that, and the card keeps each one's Roll.
 * @param {{messageId: string, actors?: string[], actor?: string}} data `actor`: a pop-up sent before F-072, for one.
 * @returns {Promise<boolean>} Whether they rolled any.
 */
async function answerPopup({ messageId, actors, actor }) {
	const uuids = actors ?? (actor ? [actor] : []);
	let rolledAny = false;
	for (;;) {
		const message = game.messages.get(messageId);
		const state = requestState(message);
		if (!state) return rolledAny;
		const left = stillToRoll(message, state, uuids);
		if (!left.length) return rolledAny;
		const names = left.map((uuid) => fromUuidSync(uuid).name);
		const escape = foundry.utils.escapeHTML;
		const dc = state.hideDc || state.dc == null ? "" : ` ${t("spycraft.rollRequest.popupDc", { dc: state.dc })}`;
		const entry = { uuids: left, dialog: null, stale: false };
		const chosen = await spycraftDialog.wait({
			window: { title: t("spycraft.rollRequest.cardTitle"), icon: "fa-solid fa-bullhorn" },
			content: `<p>${escape(t("spycraft.rollRequest.popup", { name: names.join(", "), roll: requestTitle(state) }) + dc)}</p>`
				+ `<label class="checkbox"><input type="checkbox" name="options"${optionsFirst ? " checked" : ""}> ${escape(t("spycraft.rollRequest.popupOptions"))}</label>`,
			buttons: [
				...left.map((uuid, index) => ({
					action: `roll${index}`, icon: "fa-solid fa-dice-d20", default: index === 0,
					callback: (_event, button) => {
						optionsFirst = Boolean(button.form?.elements.options?.checked);
						return `roll${index}`;
					},
					label: left.length === 1 ? t("spycraft.check.roll") : t("spycraft.group.rollFor", { name: names[index] })
				}))
			],
			rejectClose: false,
			render: (_event, dialog) => {
				entry.dialog = dialog;
				OPEN_POPUPS.set(messageId, entry);
			}
		});
		if (OPEN_POPUPS.get(messageId) === entry) OPEN_POPUPS.delete(messageId);
		// Closed because one of its agents rolled from the card: ask again for any left.
		if (entry.stale) continue;
		const index = typeof chosen === "string" && chosen.startsWith("roll") ? Number(chosen.slice(4)) : -1;
		if (!left[index]) return rolledAny;
		// A roll called off in its own dialog puts the rest off too: the card still offers each one's roll.
		if (!(await rollRequested(game.messages.get(messageId), left[index], { quick: !optionsFirst }))) return rolledAny;
		rolledAny = true;
	}
}

/**
 * Close this client's pop-up for a request once one of its agents has rolled (F-072): it reopens for those left.
 * @param {ChatMessage} message
 * @param {Set<string>} rolled
 */
function settlePopup(message, rolled) {
	const entry = OPEN_POPUPS.get(message.id);
	if (!entry?.dialog || !entry.uuids.some((uuid) => rolled.has(uuid))) return;
	entry.stale = true;
	OPEN_POPUPS.delete(message.id);
	entry.dialog.close();
}

/**
 * Rewrite a request's outcome note (RequestState.outcomeNote) with its roll's outcome, as boosts and changes move it.
 * @param {RequestState} state
 * @param {Map<string, ChatMessage>} cards Each participant's roll.
 */
async function rewriteOutcomeNote(state, cards) {
	const follow = state.outcomeNote;
	const note = game.messages.get(follow?.message);
	const card = cards.get(state.participants[0]?.actor);
	if (!note || !card || privateCard(card)) return;
	const { result, success } = cardOutcome(cardState(card));
	if (typeof success !== "boolean") return;
	const content = await renderCard("dice-note", { text: t(success ? follow.saved : follow.failed, { ...follow.data, result }) });
	if (content !== note.content) await note.update({ content });
}

/**
 * Bring a request card up to date with its rolls, and set a hidden DC on
 * each new roll. Runs on the active GC's client.
 * @param {ChatMessage} message The request card.
 */
async function syncRequest(message) {
	const state = requestState(message);
	if (!state) return;
	const cards = linkedCheckCards(message.id, FLAG);
	// By check card, so a roll made again after the GC deletes the first gets the DC too.
	const dcApplied = (state.dcApplied ?? []).filter((id) => game.messages.has(id));
	if (state.hideDc && state.dc != null) {
		const unset = [...cards.values()].filter((card) => !dcApplied.includes(card.id));
		// The dc change moves it for the campaign, an Image and an honorable target as a DC set on the card would.
		await Promise.all(unset.map((card) => commitCheckChange(card, { type: "dc", dc: state.dc })));
		dcApplied.push(...unset.map((card) => card.id));
	}
	await rewriteOutcomeNote(state, cards);
	// The GC sees every roll, blind ones included, so this list is whole; a deleted roll may be made again.
	const rolled = [...cards.keys()];
	const content = await renderRequestCard({ ...state, rolled }, cards);
	const same = (a, b) => a.length === b.length && a.every((id) => b.includes(id));
	if (content === message.content && same(rolled, state.rolled ?? []) && same(dcApplied, state.dcApplied ?? [])) return;
	await message.update({ content, [`flags.${SYSTEM_ID}.${FLAG}.rolled`]: rolled, [`flags.${SYSTEM_ID}.${FLAG}.dcApplied`]: dcApplied });
}

/**
 * Add this user's buttons to a rendered request card: a roll for each of
 * their agents still to roll. The GC owns every agent, so they can roll for
 * a player who isn't there.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateRequestCard(message, html) {
	const state = requestState(message);
	if (!state) return;
	const { rolled } = rollsFor(message, state);
	settlePopup(message, rolled);
	const controls = state.participants
		.filter((entry) => mayRollRequest(state.participants, rolled, entry.actor) && fromUuidSync(entry.actor)?.isOwner)
		.map((entry) => ({ action: "roll", data: { actor: entry.actor }, icon: "fa-solid fa-dice-d20", label: t("spycraft.group.rollFor", { name: entry.name }) }));
	if (!controls.length) return;
	appendControls(html, controls, "requestAction", (button, event) => rollRequested(message, button.dataset.actor, { quick: Boolean(event?.shiftKey) }));
}

/** Called during init. */
export function registerRequestCard() {
	CONFIG.queries[POPUP_QUERY] = answerPopup;
	Hooks.on("renderChatMessageHTML", activateRequestCard);
	watchLinkedChecks(FLAG, syncRequest);
}
