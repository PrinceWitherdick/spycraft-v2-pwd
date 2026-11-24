/**
 * The GC's Intel files (module/actions/briefing.js, module/sheets/toolkit-intel.js): what's kept about each briefing
 * across missions. When it was sent, to whom, who opened it and who read it to the end, and whether the GC counts it
 * as shown to the players. These are the table's conventions, not the book's rules, so nothing here cites a page.
 * Pure: the GC Toolkit's Intel files page reads it.
 */

import { wholeNumber } from "./modifiers.js";

/** How many sendings a file keeps, newest last. */
export const MAX_SENDINGS = 20;

/** What a player's browser reports about a transmission: it drew the text, then it showed all of it. */
export const RECEIPT_STAGES = Object.freeze(["opened", "finished"]);

/** How the cabinet may be filtered. */
export const FILE_FILTERS = Object.freeze(["all", "unshown", "shown"]);

/** The drawer for briefings whose journal entry is in no folder. */
export const UNFILED = "";

/**
 * @typedef {object} Sending One time a briefing was transmitted.
 * @property {string} id The transmission's id on the Intel Phase board.
 * @property {number} at When (ms).
 * @property {number} mission The mission count then.
 * @property {string[]} to The user ids it was addressed to; empty for everyone.
 * @property {string[]} audience The players sent it, as user ids: who the receipts are counted against.
 * @property {string} reader The user id of whoever read it aloud, if anyone.
 * @property {string} style The style it played in.
 * @property {Record<string, {opened: number, finished: number}>} receipts By user id: when they opened it and
 *   when it finished for them (ms; 0 for not yet).
 */

/**
 * @typedef {object} IntelFile What's kept about one briefing page.
 * @property {boolean} shown Whether the GC counts it as shown to the players.
 * @property {number} shownAt When it was marked (ms).
 * @property {number} shownMission The mission count when it was marked.
 * @property {"sent"|"hand"|""} shownBy Marked by transmitting it, or by hand (read aloud, say).
 * @property {Sending[]} sent Its sendings, newest last.
 */

/**
 * @typedef {object} IntelFiles
 * @property {Record<string, IntelFile>} files By the briefing page's uuid.
 */

/** @returns {string} A stored string, or "" for anything else. */
export const text = (value) => (typeof value === "string" ? value : "");
/** @returns {string[]} A stored list of ids, without empties or repeats. */
export const ids = (value) => (Array.isArray(value) ? [...new Set(value.map(String).filter(Boolean))] : []);
/** @returns {boolean} Whether a stored value is a plain record (not null, not a list). */
export const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

/** @returns {IntelFile} A file with nothing recorded. */
export const emptyFile = () => ({ shown: false, shownAt: 0, shownMission: 0, shownBy: "", sent: [] });

/**
 * One stored sending with anything missing filled in, or null for one with no id.
 * @param {object} stored
 * @returns {Sending|null}
 */
function normalizeSending(stored) {
	if (!isObject(stored) || !stored.id) return null;
	const audience = ids(stored.audience);
	const receipts = Object.fromEntries(Object.entries(isObject(stored.receipts) ? stored.receipts : {})
		.filter(([userId, receipt]) => audience.includes(userId) && isObject(receipt))
		.map(([userId, receipt]) => [userId, { opened: wholeNumber(receipt.opened), finished: wholeNumber(receipt.finished) }]));
	return {
		id: String(stored.id),
		at: wholeNumber(stored.at),
		mission: wholeNumber(stored.mission),
		to: ids(stored.to),
		audience,
		reader: text(stored.reader),
		style: text(stored.style),
		receipts
	};
}

/**
 * The stored files with anything missing filled in.
 * @param {object} [stored]
 * @returns {IntelFiles}
 */
export function normalizeIntelFiles(stored) {
	const files = {};
	for (const [uuid, file] of Object.entries(isObject(stored?.files) ? stored.files : {})) {
		if (!uuid || !isObject(file)) continue;
		const shown = file.shown === true;
		files[uuid] = {
			shown,
			shownAt: shown ? wholeNumber(file.shownAt) : 0,
			shownMission: shown ? wholeNumber(file.shownMission) : 0,
			shownBy: shown && ["sent", "hand"].includes(file.shownBy) ? file.shownBy : "",
			sent: (Array.isArray(file.sent) ? file.sent : []).map(normalizeSending).filter(Boolean).slice(-MAX_SENDINGS)
		};
	}
	return { files };
}

/**
 * @param {IntelFiles} state
 * @param {string} uuid A briefing page's uuid.
 * @returns {IntelFile} Its file, or an empty one.
 */
export const fileOf = (state, uuid) => state.files[uuid] ?? emptyFile();

/**
 * The files with a sending added to a briefing's, the oldest dropped past MAX_SENDINGS. Sending it shows it, so the
 * file is marked shown unless it already was.
 * @param {IntelFiles} state
 * @param {string} uuid
 * @param {Partial<Sending>} sending
 * @returns {IntelFiles}
 */
export function addSending(state, uuid, sending) {
	const record = normalizeSending({ ...sending, receipts: {} });
	if (!uuid || !record) return state;
	const file = fileOf(state, uuid);
	const marked = file.shown ? {} : { shown: true, shownAt: record.at, shownMission: record.mission, shownBy: "sent" };
	return { files: { ...state.files, [uuid]: { ...file, ...marked, sent: [...file.sent.filter((other) => other.id !== record.id), record].slice(-MAX_SENDINGS) } } };
}

/**
 * The files with a briefing marked as shown by hand, or not shown. Its sendings stay either way: they're the record of
 * what went out.
 * @param {IntelFiles} state
 * @param {string} uuid
 * @param {boolean} on
 * @param {{at?: number, mission?: number}} [when]
 * @returns {IntelFiles}
 */
export function markShown(state, uuid, on, { at = 0, mission = 0 } = {}) {
	if (!uuid) return state;
	const file = fileOf(state, uuid);
	if (file.shown === Boolean(on)) return state;
	const marked = on ? { shown: true, shownAt: wholeNumber(at), shownMission: wholeNumber(mission), shownBy: "hand" } : { shown: false, shownAt: 0, shownMission: 0, shownBy: "" };
	return { files: { ...state.files, [uuid]: { ...file, ...marked } } };
}

/**
 * The files with a player's receipt for a transmission. Each stage is kept once, at its first time; a browser that
 * finished without reporting it opened is taken to have opened it then. A user the briefing wasn't sent to is refused.
 * @param {IntelFiles} state
 * @param {string} transmissionId
 * @param {string} userId
 * @param {"opened"|"finished"} stage
 * @param {number} at When (ms).
 * @returns {IntelFiles} The files, the same object when nothing changed.
 */
export function addReceipt(state, transmissionId, userId, stage, at) {
	if (!RECEIPT_STAGES.includes(stage) || !transmissionId || !userId) return state;
	for (const [uuid, file] of Object.entries(state.files)) {
		const sending = file.sent.find((entry) => entry.id === transmissionId);
		if (!sending) continue;
		if (!sending.audience.includes(userId)) return state;
		const before = sending.receipts[userId] ?? { opened: 0, finished: 0 };
		const time = Math.max(1, wholeNumber(at));
		const after = {
			opened: before.opened || time,
			finished: before.finished || (stage === "finished" ? time : 0)
		};
		if (after.opened === before.opened && after.finished === before.finished) return state;
		const sent = file.sent.map((entry) => (entry === sending ? { ...sending, receipts: { ...sending.receipts, [userId]: after } } : entry));
		return { files: { ...state.files, [uuid]: { ...file, sent } } };
	}
	return state;
}

/**
 * How a sending was received: how many it went to, and how many of them opened it and read it to the end.
 * @param {Sending} sending
 * @returns {{audience: number, opened: number, finished: number}}
 */
export function receiptTally(sending) {
	const receipts = sending.audience.map((userId) => sending.receipts[userId]);
	return {
		audience: sending.audience.length,
		opened: receipts.filter((receipt) => receipt?.opened).length,
		finished: receipts.filter((receipt) => receipt?.finished).length
	};
}

/**
 * Where one player stands with a sending.
 * @param {Sending} sending
 * @param {string} userId
 * @returns {"sent"|"opened"|"finished"}
 */
export function receiptStage(sending, userId) {
	const receipt = sending.receipts[userId];
	return receipt?.finished ? "finished" : receipt?.opened ? "opened" : "sent";
}

/**
 * The files without those of briefings that no longer exist.
 * @param {IntelFiles} state
 * @param {Iterable<string>} liveUuids The uuids of the briefing pages there are.
 * @returns {IntelFiles} The same object when nothing went.
 */
export function pruneFiles(state, liveUuids) {
	const live = new Set(liveUuids);
	const kept = Object.entries(state.files).filter(([uuid]) => live.has(uuid));
	return kept.length === Object.keys(state.files).length ? state : { files: Object.fromEntries(kept) };
}

/**
 * @param {IntelFile} file
 * @param {string} filter One of FILE_FILTERS.
 * @returns {boolean} Whether the filter lets the file through.
 */
const passesFilter = (file, filter) => filter === "shown" ? file.shown : filter === "unshown" ? !file.shown : true;

/**
 * The cabinet: a drawer for each journal folder that holds a briefing (and one for those in no folder), each briefing
 * a file in it with what's kept about it. Drawers and files keep the order they're given in; a drawer the filter
 * empties is left out.
 * @param {{uuid: string, drawer: string, drawerName: string}[]} pages The briefing pages, in the Journal's order, each
 *   with the id and name of the folder its entry is in (UNFILED for none).
 * @param {IntelFiles} state
 * @param {object} [options]
 * @param {string} [options.filter="all"] One of FILE_FILTERS.
 * @returns {{id: string, name: string, total: number, shown: number, files: (object & {file: IntelFile})[]}[]} Each
 *   drawer with the count of all its briefings and of those shown, whatever the filter.
 */
export function fileCabinet(pages, state, { filter = "all" } = {}) {
	const drawers = new Map();
	for (const page of pages) {
		if (!drawers.has(page.drawer)) drawers.set(page.drawer, { id: page.drawer, name: page.drawerName, total: 0, shown: 0, files: [] });
		const drawer = drawers.get(page.drawer);
		const file = fileOf(state, page.uuid);
		drawer.total++;
		if (file.shown) drawer.shown++;
		if (passesFilter(file, filter)) drawer.files.push({ ...page, file });
	}
	return [...drawers.values()].filter((drawer) => drawer.files.length);
}

/**
 * The first briefing not yet shown: the next one to send.
 * @template {{uuid: string}} T
 * @param {T[]} pages The briefing pages, in the Journal's order.
 * @param {IntelFiles} state
 * @returns {T|null}
 */
export const nextUnshown = (pages, state) => pages.find((page) => !fileOf(state, page.uuid).shown) ?? null;
