import { appendControls, flagState, flaggedMessages, renderCard } from "../chat/cards.js";
import { cardState } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { onceAtATime } from "../queries.js";
import { changedSince, restoreUpdate, undoRefusal } from "../rules/apply-hits.js";
import { SYSTEM_ID } from "../system-id.js";
import { addStatuses, removeStatuses } from "./conditions.js";
import { setFluid } from "./initiative.js";

/**
 * Undo a hit (M152). A damage report carries what its hit changed (module/actions/damage.js applyPlan): the health and
 * other fields before and after, the statuses it gave and took, its fluid Initiative cost, its save cards, and the acid
 * or fire it left lingering. The GC's Undo puts those back, deletes its save cards still unresolved, strikes the report
 * through and lets the damage card apply to that target again.
 *
 * It's refused, with the reason, once a later hit on the same character still stands, one of its saves was resolved, or
 * something else changed the fields it wrote. What the hit set off beyond its own character (a drop's rewards, a feat's
 * reaction, an opening for Threaten) isn't taken back; the GC undoes those by hand.
 */

/**
 * Flag on a damage report holding its undo record: {entries: UndoEntry[], view: {title, reason, lines}, undone, settling?}.
 * `settling`: the damage card's apply that posted it is still recording its target and what it leaves lingering.
 */
export const UNDO_FLAG = "hitUndo";

/** Reports being undone on this client, by id, so a double click undoes once. */
const undoing = onceAtATime();

/**
 * @param {ChatMessage|undefined} message
 * @returns {{entries: import("../rules/apply-hits.js").UndoEntry[], view: object, undone: boolean}|null}
 */
const undoState = (message) => flagState(message, UNDO_FLAG);

/**
 * Add what a hit left lingering to its report's undo record: acid it started, a fire it set (module/chat/damage-card.js).
 * @param {string} reportId
 * @param {Actor} actor
 * @param {{acid?: string, burning?: boolean}} lingering
 */
export async function noteLingering(reportId, actor, { acid, burning }) {
	const message = game.messages.get(reportId);
	const state = undoState(message);
	if (!state || !message.isOwner) return;
	const entries = state.entries.map((entry) => (entry.actor === actor.uuid
		? { ...entry, ...(acid ? { acid } : {}), ...(burning ? { burning: true } : {}) } : entry));
	await message.setFlag(SYSTEM_ID, `${UNDO_FLAG}.entries`, entries);
}

/**
 * The damage card's apply has finished with its report (module/chat/damage-card.js applyTo), so an Undo may read it.
 * @param {string} reportId
 */
export async function settleReport(reportId) {
	const message = game.messages.get(reportId);
	if (!undoState(message)?.settling || !message.isOwner) return;
	await message.setFlag(SYSTEM_ID, `${UNDO_FLAG}.settling`, false);
}

/** How long an Undo waits on a report another client is still settling before it goes ahead regardless, in ms. */
const SETTLE_WAIT = 10000;

/**
 * Wait until a report is settled (settleReport), on whichever client applied its hit, or SETTLE_WAIT has passed.
 * @param {string} reportId
 * @returns {Promise<void>}
 */
function reportSettled(reportId) {
	if (!undoState(game.messages.get(reportId))?.settling) return Promise.resolve();
	return new Promise((resolve) => {
		const done = () => {
			Hooks.off("updateChatMessage", updated);
			Hooks.off("deleteChatMessage", deleted);
			clearTimeout(timer);
			resolve();
		};
		const updated = Hooks.on("updateChatMessage", (message) => {
			if (message.id === reportId && !undoState(message)?.settling) done();
		});
		const deleted = Hooks.on("deleteChatMessage", (message) => {
			if (message.id === reportId) done();
		});
		const timer = setTimeout(done, SETTLE_WAIT);
	});
}

/**
 * Why a report's hit can't be undone now, or null.
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {string|null}
 */
function refusalFor(message, state) {
	const actors = state.entries.map((entry) => fromUuidSync(entry.actor));
	const uuids = new Set(state.entries.map((entry) => entry.actor));
	const later = flaggedMessages(UNDO_FLAG).some((other) => other.id !== message.id && other.timestamp > message.timestamp
		&& !undoState(other).undone && undoState(other).entries.some((entry) => uuids.has(entry.actor)));
	const changed = state.entries.flatMap((entry, index) => (actors[index]
		? changedSince(entry.after, (path) => foundry.utils.getProperty(actors[index]._source, path)) : []));
	const savesResolved = state.entries.some((entry) => entry.saves.some((id) => cardState(game.messages.get(id))?.save?.applied));
	return undoRefusal({ undone: state.undone, gone: actors.some((actor) => !actor), laterHit: later, changed, savesResolved });
}

/**
 * Put one character back as the hit found them.
 * @param {Actor} actor
 * @param {import("../rules/apply-hits.js").UndoEntry} entry
 */
async function restore(actor, entry) {
	const update = restoreUpdate(entry.before, entry.after);
	// The lingering acid and fire it started, written with the fields.
	if (entry.acid || entry.burning) {
		const { hazardsOf } = await import("./hazards.js");
		const hazards = hazardsOf(actor);
		if (entry.acid) update[`flags.${SYSTEM_ID}.hazards.acid`] = hazards.acid.filter((each) => each.id !== entry.acid);
		if (entry.burning) update[`flags.${SYSTEM_ID}.hazards.burning`] = null;
	}
	if (!foundry.utils.isEmpty(update)) await actor.update(update);
	const gone = [...(entry.added ?? []), ...(entry.burning ? ["burning"] : [])];
	if (gone.length) await removeStatuses(actor, gone);
	if (entry.removed?.length) await addStatuses(actor, entry.removed, { swap: false });
	if (entry.fluid) await setFluid(actor, entry.fluid, [], { quiet: true });
	// Its save cards still unresolved go; refusalFor has checked none was resolved.
	const saves = entry.saves.filter((id) => game.messages.get(id));
	if (saves.length) await ChatMessage.implementation.deleteDocuments(saves);
}

/**
 * Undo a report's hit. GC only.
 * @param {ChatMessage} message
 */
async function undoHit(message) {
	if (!undoState(message) || !game.user.isGM || undoing.busy(message.id)) return;
	// The report is posted while its card's apply is still running: that finishes first (the acid or fire it leaves, the
	// card's record of the target), so the Undo sees all of it. A player's client may be running it, so the report says.
	const { appliesSettled } = await import("../chat/damage-card.js");
	await Promise.all([...new Set(undoState(message).entries.map((entry) => String(entry.source ?? "")))].map((id) => appliesSettled(id)));
	await reportSettled(message.id);
	const state = undoState(game.messages.get(message.id) ?? message);
	if (!state) return;
	const refusal = refusalFor(message, state);
	if (refusal) return warn(`spycraft.hitUndo.refused.${refusal}`);
	await undoing(message.id, async () => {
		for (const entry of state.entries) {
			const actor = fromUuidSync(entry.actor);
			await restore(actor, entry);
			// The damage card it came from may apply to them again.
			const card = game.messages.get(String(entry.source ?? "")) ?? null;
			if (card) {
				const { unmarkApplied } = await import("../chat/damage-card.js");
				await unmarkApplied(card, entry.actor);
			}
		}
		const content = await renderCard("damage-report", { ...state.view, undone: t("spycraft.hitUndo.undone", { name: game.user.name }) });
		await message.update({ content, [`flags.${SYSTEM_ID}.${UNDO_FLAG}.undone`]: true });
	});
}

/**
 * The GC's Undo on a report that can still be undone.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateReport(message, html) {
	const state = undoState(message);
	if (!state || state.undone || !game.user.isGM || !state.entries?.length) return;
	appendControls(html, [{ action: "undo", icon: "fa-solid fa-rotate-left", label: t("spycraft.hitUndo.button") }], "hitUndo", () => undoHit(message));
}

/** Called during init. */
export function registerHitUndo() {
	Hooks.on("renderChatMessageHTML", activateReport);
}
