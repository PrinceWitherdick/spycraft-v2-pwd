import { bootOps } from "../apps/ops/motion.js";
import { compareText, t, warn } from "../i18n.js";
import { queryUser, serialQueue } from "../queries.js";
import { BRIEFING_STYLES, REDACT_PATTERN, briefingStyle, redactable, redactionFiller } from "../rules/briefing.js";
import { RECEIPT_STAGES, addReceipt, addSending, markShown, normalizeIntelFiles, pruneFiles, receiptTally } from "../rules/intel-files.js";
import { missedTransmission, sentTo, transmissionsFor } from "../rules/intel-phase.js";
import { INTEL_PHASE_HOOK, SETTINGS, getSetting, safeSetting, setSetting } from "../settings.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { isStoreEntry } from "../world-store.js";
import { currentBoard, pruneBoard, recordTransmission } from "./intel-phase.js";
import { spycraftDialog } from "../dialogs.js";
import { wallClock } from "../wall-clock.js";

/**
 * Briefings (M128): the GC writes the mission's briefing as a journal page of the "briefing" type
 * (module/data-models/briefing.js), then sends it to the players, who see it play out in its style
 * (module/apps/BriefingViewer.js). A transmission on the Intel Phase board names the page; each client reads its text
 * itself, so a typo fixed after sending is fixed for everyone, and someone who logs in late can still play it.
 *
 * `@Redact[words]` in the text shows players a black bar the length of the words, and the GC the words, marked.
 * Like Foundry's own secret blocks, it only hides them on screen: the page's text reaches every client that can see it.
 *
 * The GC's Intel files (module/rules/intel-files.js, Game Control's Intel files page) keep what became of each
 * briefing across missions: when it was sent and to whom, whether the GC counts it as shown, and which players opened
 * it and read it to the end. A player's browser reports those two moments to the GC's by a query of its own.
 */

/** The page type. */
export const BRIEFING_TYPE = "briefing";

/** How many played transmissions a browser remembers. */
const SEEN_KEPT = 50;

/** The query a player's browser tells the GC's by that it opened a briefing, or showed all of it. */
const BRIEFING_RECEIPT_QUERY = `${SYSTEM_ID}.briefingReceipt`;

/** How many receipts a browser holds for a GC who isn't logged in. */
const RECEIPTS_HELD = 40;

/** How long a receipt waits for the GC's browser to take it (ms). */
const RECEIPT_TIMEOUT = 10_000;

/**
 * @param {*} page
 * @returns {boolean} Whether it's a briefing page.
 */
export const isBriefing = (page) => page?.documentName === "JournalEntryPage" && page.type === BRIEFING_TYPE;

/** @type {JournalEntryPage[]|null} The world's briefings in the Journal's order, until a journal changes. */
let allBriefings = null;

/** @returns {JournalEntryPage[]} The world's briefings this user can see, in the Journal's order. */
export function briefingPages() {
	allBriefings ??= game.journal.contents
		.sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || compareText(a.name, b.name))
		.flatMap((entry) => entry.pages.contents.filter(isBriefing).sort((a, b) => a.sort - b.sort));
	return game.user.isGM ? [...allBriefings] : allBriefings.filter((page) => page.testUserPermission(game.user, "OBSERVER"));
}

/**
 * Run a function whenever a journal entry or page changes, or a folder of the Journal's (the Intel files' drawers).
 * The world store is a journal entry too (module/world-store.js), written with every change to the ledger or the
 * board, and holds no briefings, so its changes don't count.
 * @param {() => void} listener
 * @returns {() => void} Stops listening.
 */
export function onJournalChange(listener) {
	const changed = (document) => {
		if (document.documentName === "Folder" && document.type !== "JournalEntry") return;
		if (!isStoreEntry(document)) listener();
	};
	const hooks = [];
	for (const type of ["JournalEntry", "JournalEntryPage", "Folder"]) {
		for (const change of ["create", "update", "delete"]) hooks.push([`${change}${type}`, Hooks.on(`${change}${type}`, changed)]);
	}
	return () => {
		for (const [event, id] of hooks) Hooks.off(event, id);
	};
}

/**
 * A briefing style's name; an unknown style reads as the first.
 * @param {string} style
 * @returns {string}
 */
export const briefingStyleLabel = (style) => t(`spycraft.briefing.styles.${briefingStyle(style)}`);

/** @returns {{value: string, label: string}[]} The briefing styles, for a select. */
export const briefingStyleOptions = () => BRIEFING_STYLES.map((value) => ({ value, label: briefingStyleLabel(value) }));

/**
 * A briefing's classification and memo lines in words, as its viewer and the GC's Intel files show them.
 * @param {object} system A briefing page's system data.
 * @returns {{classification: string, memo: {label: string, value: string}[]}}
 */
export function briefingHeading(system) {
	return {
		classification: system.classification && system.classification !== "none" ? t(`spycraft.briefing.classifications.${system.classification}`) : "",
		memo: [["from", system.from], ["to", system.to], ["subject", system.subject]]
			.filter(([, value]) => value).map(([key, value]) => ({ label: t(`spycraft.briefing.memo.${key}`), value }))
	};
}

/**
 * A window action on the briefing a control belongs to (the Intel Phase window's list, Game Control's Intel files).
 * @param {(target: HTMLElement) => Promise<JournalEntryPage|null>} pageOf How the window finds the page.
 * @param {(page: JournalEntryPage) => unknown} run
 * @returns {(event: Event, target: HTMLElement) => Promise<unknown>}
 */
export const onBriefingPage = (pageOf, run) => async (_event, target) => {
	const page = await pageOf(target);
	if (page) return run(page);
};

/**
 * A briefing's text, enriched, as players see it: secret blocks not yet revealed gone, and redactions bars. The GC may
 * ask for it with the redacted words shown.
 * @param {JournalEntryPage} page
 * @param {object} [options]
 * @param {boolean} [options.forPlayers=true]
 * @returns {Promise<string>}
 */
export function briefingHtml(page, { forPlayers = true } = {}) {
	const content = page?.text?.content ?? "";
	return foundry.applications.ux.TextEditor.implementation.enrichHTML(content, { secrets: !forPlayers, relativeTo: page });
}

/**
 * `@Redact[words]` as a span: the words for whoever may see secrets (the page's owner), a bar for everyone else.
 * @param {RegExpMatchArray} match
 * @param {{secrets?: boolean}} [options]
 * @returns {HTMLElement}
 */
function redaction(match, options = {}) {
	const span = document.createElement("span");
	span.classList.add("spycraft-redact");
	if (options.secrets) {
		span.classList.add("spycraft-redact--shown");
		span.dataset.tooltip = t("spycraft.briefing.redactedForPlayers");
		span.textContent = match[1];
	} else {
		span.setAttribute("aria-label", t("spycraft.briefing.redacted"));
		span.textContent = redactionFiller(match[1]);
	}
	return span;
}

/**
 * The editor's Redact button: the selected words become `@Redact[words]`.
 * @param {EditorState} state
 * @param {(transaction: Transaction) => void} [dispatch]
 * @returns {boolean}
 */
function redactSelection(state, dispatch) {
	const { from, to, empty } = state.selection;
	if (empty) return false;
	const words = redactable(state.doc.textBetween(from, to, " "));
	if (!words) return false;
	dispatch?.(state.tr.insertText(`@Redact[${words}]`, from, to));
	return true;
}

/**
 * Add the Redact button to a briefing page's editor.
 * @param {ProseMirrorMenu} menu
 * @param {object[]} items
 */
function addRedactItem(menu, items) {
	if (!menu.view?.dom?.closest?.(".spycraft-briefing-page")) return;
	items.push({
		action: "spycraft-redact",
		title: "spycraft.briefing.redact",
		icon: '<i class="fa-solid fa-highlighter fa-fw"></i>',
		scope: menu.constructor._MENU_ITEM_SCOPES?.TEXT ?? "text",
		cmd: redactSelection
	});
}

/* -------------------------------------------- */
/*  The GC's Intel files                          */
/* -------------------------------------------- */

/** Changes to the Intel files queued on this client: each reads them, then saves its copy, so they go one at a time. */
const fileWrites = serialQueue();

/** @returns {import("../rules/intel-files.js").IntelFiles} What's kept about each briefing. */
export const currentIntelFiles = () => normalizeIntelFiles(getSetting(SETTINGS.intelFiles));

/**
 * Change the Intel files. GM only.
 * @param {(state: import("../rules/intel-files.js").IntelFiles) => import("../rules/intel-files.js").IntelFiles} change
 *   Returns the new files; the ones it was given back, for nothing to save.
 */
export function changeIntelFiles(change) {
	if (!game.user.isGM) return Promise.resolve();
	return fileWrites(async () => {
		const state = currentIntelFiles();
		const next = change(state);
		if (next && next !== state) await setSetting(SETTINGS.intelFiles, next);
	});
}

/**
 * Mark a briefing as shown to the players, or not: for one read aloud at the table, or one sent by mistake. Sending
 * a briefing marks it by itself (transmitBriefing). GM only.
 * @param {JournalEntryPage} page
 * @param {boolean} on
 */
export function setBriefingShown(page, on) {
	if (!game.user.isGM || !isBriefing(page)) return Promise.resolve();
	return changeIntelFiles((state) => markShown(state, page.uuid, on, { at: wallClock(), mission: getSetting(SETTINGS.missionCount) ?? 1 }));
}

/**
 * A player's receipts, on the GC's browser, recorded in one change: each against its transmission if it was sent to
 * them. They need no agent and no Intel Phase, unlike the Intel Phase's own query: a briefing may be read at any time.
 * @param {{receipts: {id: string, stage: string}[]}} data
 * @param {{user: User}} context
 * @returns {Promise<{done: boolean}>} Done once they're on record, or can never be: the browser then stops sending them.
 */
async function answerReceipts(data, { user }) {
	if (!user || user.isGM || !Array.isArray(data?.receipts)) return { done: true };
	const receipts = data.receipts.filter((entry) => entry?.id && RECEIPT_STAGES.includes(entry.stage));
	// A transmission the files don't know (one from before they were kept, or sent to others) has nowhere to go.
	if (receipts.length) {
		await changeIntelFiles((state) => receipts.reduce((files, { id, stage }) => addReceipt(files, String(id), user.id, stage, wallClock()), state));
	}
	return { done: true };
}

/** @returns {{id: string, stage: string}[]} The receipts this browser still owes the GC. */
const receiptsHeld = () => safeSetting(SETTINGS.briefingReceiptsPending, []).filter((entry) => entry?.id && RECEIPT_STAGES.includes(entry.stage));

/**
 * Hand receipts to the GC's browser, in one query.
 * @param {{id: string, stage: string}[]} receipts
 * @returns {Promise<boolean>} Whether a GC took them.
 */
async function deliverReceipts(receipts) {
	const gm = game.users.activeGM;
	if (!gm) return false;
	try {
		const answer = await queryUser(gm, BRIEFING_RECEIPT_QUERY, { receipts }, { timeout: RECEIPT_TIMEOUT });
		return Boolean(answer?.done);
	} catch {
		return false;
	}
}

/** One hand-over at a time, so a receipt held and one just made don't both rewrite the held list. */
const receiptSends = serialQueue();

/**
 * Tell the GC this player's browser opened a transmission, or showed all of it. Silent: with no GC logged in it's
 * held in this browser and sent when one is (sendHeldReceipts). Nothing for a GC, whose own viewing isn't a receipt.
 * @param {string} id The transmission's id.
 * @param {"opened"|"finished"} stage
 * @returns {Promise<void>}
 */
export function sendReceipt(id, stage) {
	if (game.user.isGM || !id || !RECEIPT_STAGES.includes(stage)) return Promise.resolve();
	return receiptSends(async () => {
		const receipt = { id, stage };
		if (await deliverReceipts([receipt])) return;
		const held = receiptsHeld();
		if (held.some((entry) => entry.id === id && entry.stage === stage)) return;
		await setSetting(SETTINGS.briefingReceiptsPending, [...held, receipt].slice(-RECEIPTS_HELD));
	}).catch((error) => console.error(error));
}

/** Send the receipts this browser held while no GC was logged in. */
function sendHeldReceipts() {
	if (game.user.isGM) return Promise.resolve();
	return receiptSends(async () => {
		const held = receiptsHeld();
		if (!held.length || !game.users.activeGM) return;
		if (await deliverReceipts(held)) await setSetting(SETTINGS.briefingReceiptsPending, []);
	}).catch((error) => console.error(error));
}

/**
 * Forget briefings that have been deleted: their files, and their sendings on the Intel Phase's board. The active GC's
 * browser does it, so it's done once.
 */
async function forgetDeletedBriefings() {
	if (game.user !== game.users.activeGM) return;
	const live = () => briefingPages().map((page) => page.uuid);
	await Promise.all([changeIntelFiles((state) => pruneFiles(state, live())), pruneBoard(live)]);
}

/* -------------------------------------------- */
/*  Sending                                       */
/* -------------------------------------------- */

/**
 * Let players find a briefing in the Journal. The sidebar lists only entries they may observe, so the entry is shared
 * as well as the page. Its other pages would open with it, so any that only inherit the entry's level are closed to
 * them first.
 * @param {JournalEntryPage} page
 * @param {User[]} players
 */
async function shareBriefing(page, players) {
	const { INHERIT, NONE, OBSERVER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
	const entry = page.parent;
	const lacking = (document) => players.filter((user) => !document.testUserPermission(user, "OBSERVER"));
	const levels = (users, level) => Object.fromEntries(users.map((user) => [`ownership.${user.id}`, level]));
	const newcomers = lacking(entry);
	const inherits = (other, user) => (other.ownership[user.id] ?? other.ownership.default) === INHERIT;
	const updates = entry.pages.contents.map((other) => ({
		_id: other.id,
		...(other.id === page.id ? levels(lacking(page), OBSERVER) : levels(newcomers.filter((user) => inherits(other, user)), NONE))
	})).filter((update) => Object.keys(update).length > 1);
	if (updates.length) await entry.updateEmbeddedDocuments("JournalEntryPage", updates);
	if (newcomers.length) await entry.update(levels(newcomers, OBSERVER));
}

/**
 * Keep a new briefing closed until it's sent. Sending one shares its whole entry (shareBriefing), so a briefing added to
 * that entry afterwards would inherit the players' level and show in their Journal, redacted words and all.
 * @param {JournalEntryPage} page The page about to be made.
 */
function closeNewBriefing(page) {
	const { INHERIT, NONE } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
	const entry = page.parent;
	if (!isBriefing(page) || !entry || (page.ownership.default ?? INHERIT) !== INHERIT) return;
	if (!game.users.some((user) => !user.isGM && entry.testUserPermission(user, "OBSERVER"))) return;
	page.updateSource({ "ownership.default": NONE });
}

/**
 * Send a briefing to the players: it opens and plays for each one sent it. It's shared with them first, so they can
 * read it again in the Journal. A player named to read it aloud is sent it too, since the others wait on them. GM only.
 * @param {JournalEntryPage} page
 * @param {object} [options]
 * @param {string[]} [options.to=[]] User ids; none for everyone.
 * @param {string} [options.reader=""] The user id of whoever reads it aloud: the others wait until they're done.
 * @param {string} [options.style] The style it plays in, if not the page's own.
 * @param {boolean} [options.quiet=false] Don't open it by itself here, in the sender's browser (a macro sending several).
 * @returns {Promise<import("../rules/intel-phase.js").Transmission|null>}
 */
export async function transmitBriefing(page, { to = [], reader = "", style, quiet = false } = {}) {
	if (!game.user.isGM) {
		warn("spycraft.briefing.gcOnly");
		return null;
	}
	if (!isBriefing(page)) return null;
	const readerUser = game.users.get(reader);
	const audience = to.length && readerUser && !readerUser.isGM && !to.includes(reader) ? [...to, reader] : [...to];
	const players = game.users.filter((user) => !user.isGM && (!audience.length || audience.includes(user.id)));
	await shareBriefing(page, players);
	const record = {
		id: foundry.utils.randomID(),
		page: page.uuid,
		title: page.name,
		style: briefingStyle(style ?? page.system.style),
		to: audience,
		reader: reader || "",
		at: wallClock(),
		by: game.user.id,
		quiet: Boolean(quiet)
	};
	// On file before it's on the board, so a receipt can't come back for a sending the files don't hold yet.
	await changeIntelFiles((state) => addSending(state, page.uuid, {
		id: record.id,
		at: record.at,
		mission: getSetting(SETTINGS.missionCount) ?? 1,
		to: record.to,
		audience: players.map((user) => user.id),
		reader: record.reader,
		style: record.style
	}));
	await recordTransmission(record);
	return record;
}

/**
 * Ask the GC who a briefing goes to, who reads it, and its style, then send it.
 * @param {JournalEntryPage} page
 * @returns {Promise<import("../rules/intel-phase.js").Transmission|null>} Null if cancelled.
 */
export async function openTransmitDialog(page) {
	if (!game.user.isGM || !isBriefing(page)) return null;
	const players = game.users.filter((user) => !user.isGM).map((user) => ({ id: user.id, name: user.name, active: user.active }));
	const content = await foundry.applications.handlebars.renderTemplate(templatePath("dialogs/transmit-briefing.hbs"), {
		players,
		readers: [{ value: "", label: t("spycraft.briefing.noReader") }, ...game.users.map((user) => ({ value: user.id, label: user.name }))],
		styles: briefingStyleOptions(),
		style: page.system.style
	});
	const form = await spycraftDialog.input({
		window: { title: t("spycraft.briefing.transmitTitle", { name: page.name }), icon: "fa-solid fa-satellite-dish" },
		// In the ops look, dark in both themes (styles/ops.css).
		classes: ["spycraft-transmit-dialog", "spycraft-ops", "themed", "theme-dark"],
		position: { width: 440 },
		content,
		render: (_event, dialog) => bootOps(dialog.element, ".spycraft-transmit > *"),
		ok: { label: t("spycraft.briefing.transmit"), icon: "fa-solid fa-satellite-dish" },
		rejectClose: false
	});
	if (!form) return null;
	const chosen = Object.entries(form).filter(([key, on]) => key.startsWith("to.") && on).map(([key]) => key.slice(3));
	const audience = form.audience;
	if (audience === "chosen" && !chosen.length) {
		warn("spycraft.briefing.nobodyChosen");
		return null;
	}
	const to = audience === "chosen" ? chosen : audience === "gc" ? [game.user.id] : [];
	// Sent to the GC alone, the GC is the one reading: naming a player mustn't send it to them.
	const reader = audience === "gc" ? "" : String(form.reader ?? "");
	return transmitBriefing(page, { to, reader, style: String(form.style ?? "") || undefined });
}

/* -------------------------------------------- */
/*  Playing                                       */
/* -------------------------------------------- */

/** @returns {string[]} The transmissions this browser has played. */
export const seenHere = () => safeSetting(SETTINGS.briefingsSeen, []);

/**
 * Note that this browser has played a transmission, so it won't open again by itself.
 * @param {string} id
 */
export async function markSeen(id) {
	const seen = seenHere();
	if (!id || seen.includes(id)) return;
	await setSetting(SETTINGS.briefingsSeen, [...seen, id].slice(-SEEN_KEPT));
}

/**
 * Play a transmission in the viewer.
 * @param {import("../rules/intel-phase.js").Transmission} record
 * @param {{animate?: boolean}} [options] `animate: false` shows it finished.
 * @returns {Promise<import("../apps/BriefingViewer.js").BriefingViewer>}
 */
export async function playTransmission(record, { animate = true } = {}) {
	const { BriefingViewer } = await import("../apps/BriefingViewer.js");
	return BriefingViewer.show(record, { animate });
}

/**
 * How many a sending reached have read it to the end, in words, and whether all have. Sent to the GC alone, to read
 * aloud, it has no one to count.
 * @param {import("../rules/intel-files.js").Sending} [sending]
 * @returns {{tally: string, allRead: boolean}}
 */
export function readTally(sending) {
	const tally = sending ? receiptTally(sending) : null;
	if (!tally?.audience) return { tally: "", allRead: false };
	return { tally: t("spycraft.intelFiles.read", tally), allRead: tally.finished === tally.audience };
}

/**
 * Open a briefing's journal entry at its page, as the Intel Phase window and Game Control's Intel files do.
 * @param {JournalEntryPage} page
 */
export const openBriefingPage = (page) => page.parent?.sheet?.render({ force: true, pageId: page.id });

/**
 * Show the GC a briefing as the players will see it, without sending it.
 * @param {JournalEntryPage} page
 * @returns {Promise<import("../apps/BriefingViewer.js").BriefingViewer>}
 */
export async function previewBriefing(page) {
	const { BriefingViewer } = await import("../apps/BriefingViewer.js");
	return BriefingViewer.show(page, { preview: true });
}

/**
 * Open a briefing by its page's uuid: the GC's preview, or the newest transmission of it sent to this user.
 * @param {string} uuid
 * @returns {Promise<import("../apps/BriefingViewer.js").BriefingViewer|null>}
 */
export async function openBriefing(uuid) {
	const record = transmissionsFor(currentBoard(), game.user.id, game.user.isGM).find((entry) => entry.page === uuid);
	if (record) return playTransmission(record);
	const page = await fromUuid(uuid);
	if (!isBriefing(page)) return null;
	return previewBriefing(page);
}

/**
 * Start a new briefing: a journal entry holding one briefing page, open to write in. GM only.
 * @param {object} [options]
 * @param {string} [options.folder] The id of the Journal folder to file it in (a drawer of the Intel files).
 * @returns {Promise<JournalEntryPage|null>}
 */
export async function createBriefing({ folder = "" } = {}) {
	if (!game.user.isGM) return null;
	const name = t("spycraft.briefing.newName");
	const entry = await CONFIG.JournalEntry.documentClass.create({
		name,
		folder: game.folders.get(folder)?.type === "JournalEntry" ? folder : null,
		pages: [{ name, type: BRIEFING_TYPE, text: { content: `<p>${t("spycraft.briefing.newText")}</p>` } }]
	});
	const page = entry?.pages.contents[0] ?? null;
	await page?.sheet?.render({ force: true });
	return page;
}

/** Transmissions this client has met, so a change to the board opens only the new ones. */
const known = new Set();

/** Open the newest briefing just sent to this user, unless this user sent it quietly. */
async function onBoardChange() {
	const board = currentBoard();
	const fresh = board.transmissions.filter((record) => !known.has(record.id));
	for (const record of fresh) known.add(record.id);
	const mine = fresh.filter((record) => sentTo(record, game.user.id, game.user.isGM) && !(record.quiet && record.by === game.user.id));
	if (mine.length) await playTransmission(mine.at(-1));
}

/**
 * As this client loads: what's on the board is known, and the newest briefing sent to this user that they missed by
 * logging in late opens, finished, with Replay.
 * @returns {Promise<import("../apps/BriefingViewer.js").BriefingViewer|null>}
 */
export async function openMissedBriefing() {
	const board = currentBoard();
	for (const record of board.transmissions) known.add(record.id);
	const missed = missedTransmission(board, game.user.id, game.user.isGM, seenHere(), wallClock());
	return missed ? playTransmission(missed, { animate: false }) : null;
}

/** Called during init. */
export function registerBriefings() {
	CONFIG.TextEditor.enrichers.push({ pattern: REDACT_PATTERN, enricher: redaction });
	Hooks.on("getProseMirrorMenuItems", addRedactItem);
	CONFIG.queries[BRIEFING_RECEIPT_QUERY] = answerReceipts;
	Hooks.on("preCreateJournalEntryPage", closeNewBriefing);
	onJournalChange(() => {
		allBriefings = null;
	});
	for (const event of ["deleteJournalEntry", "deleteJournalEntryPage"]) {
		Hooks.on(event, () => forgetDeletedBriefings().catch((error) => console.error(error)));
	}
	// A GC logging in can take the receipts held for them.
	Hooks.on("userConnected", (user, connected) => {
		if (connected && user.isGM) sendHeldReceipts();
	});
	Hooks.on(INTEL_PHASE_HOOK, () => {
		onBoardChange().catch((error) => console.error(error));
	});
	Hooks.once("ready", () => {
		openMissedBriefing().catch((error) => console.error(error));
		sendHeldReceipts();
	});
}

