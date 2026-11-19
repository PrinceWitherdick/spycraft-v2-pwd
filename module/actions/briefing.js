import { t, warn } from "../i18n.js";
import { BRIEFING_STYLES, REDACT_PATTERN, briefingStyle, redactable, redactionFiller } from "../rules/briefing.js";
import { missedTransmission, sentTo, transmissionsFor } from "../rules/intel-phase.js";
import { INTEL_PHASE_HOOK, SETTINGS, safeSetting, setSetting } from "../settings.js";
import { templatePath } from "../system-id.js";
import { storeEntry } from "../world-store.js";
import { currentBoard, recordTransmission } from "./intel-phase.js";

/**
 * Briefings (M128): the GC writes the mission's briefing as a journal page of the "briefing" type
 * (module/data-models/briefing.js), then sends it to the players, who see it play out in its style
 * (module/apps/BriefingViewer.js). A transmission on the Intel Phase board names the page; each client reads its text
 * itself, so a typo fixed after sending is fixed for everyone, and someone who logs in late can still play it.
 *
 * `@Redact[words]` in the text shows players a black bar the length of the words, and the GC the words, marked.
 * Like Foundry's own secret blocks, it only hides them on screen: the page's text reaches every client that can see it.
 */

/** The page type. */
export const BRIEFING_TYPE = "briefing";

/** How many played transmissions a browser remembers. */
const SEEN_KEPT = 50;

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
		.sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.name.localeCompare(b.name))
		.flatMap((entry) => entry.pages.contents.filter(isBriefing).sort((a, b) => a.sort - b.sort));
	return game.user.isGM ? [...allBriefings] : allBriefings.filter((page) => page.testUserPermission(game.user, "OBSERVER"));
}

/**
 * Run a function whenever a journal entry or page changes. The world store is a journal entry too (module/world-store.js),
 * written with every change to the ledger or the board, and holds no briefings, so its changes don't count.
 * @param {() => void} listener
 */
export function onJournalChange(listener) {
	const changed = (document) => {
		if (document !== storeEntry()) listener();
	};
	for (const type of ["JournalEntry", "JournalEntryPage"]) {
		for (const change of ["create", "update", "delete"]) Hooks.on(`${change}${type}`, changed);
	}
}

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
 * @returns {Promise<import("../rules/intel-phase.js").Transmission|null>}
 */
export async function transmitBriefing(page, { to = [], reader = "", style } = {}) {
	if (!game.user.isGM) {
		warn("spycraft.briefing.gcOnly");
		return null;
	}
	if (!isBriefing(page)) return null;
	const readerUser = game.users.get(reader);
	const audience = to.length && readerUser && !readerUser.isGM && !to.includes(reader) ? [...to, reader] : [...to];
	await shareBriefing(page, game.users.filter((user) => !user.isGM && (!audience.length || audience.includes(user.id))));
	const record = {
		id: foundry.utils.randomID(),
		page: page.uuid,
		title: page.name,
		style: briefingStyle(style ?? page.system.style),
		to: audience,
		reader: reader || "",
		at: game.time.serverTime,
		by: game.user.id
	};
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
		styles: BRIEFING_STYLES.map((key) => ({ value: key, label: t(`spycraft.briefing.styles.${key}`) })),
		style: page.system.style
	});
	const form = await foundry.applications.api.DialogV2.input({
		window: { title: t("spycraft.briefing.transmitTitle", { name: page.name }), icon: "fa-solid fa-satellite-dish" },
		classes: ["spycraft", "spycraft-dialog", "spycraft-transmit-dialog"],
		position: { width: 420 },
		content,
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
const seenHere = () => safeSetting(SETTINGS.briefingsSeen, []);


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
 * @returns {Promise<JournalEntryPage|null>}
 */
export async function createBriefing() {
	if (!game.user.isGM) return null;
	const name = t("spycraft.briefing.newName");
	const entry = await CONFIG.JournalEntry.documentClass.create({
		name,
		pages: [{ name, type: BRIEFING_TYPE, text: { content: `<p>${t("spycraft.briefing.newText")}</p>` } }]
	});
	const page = entry?.pages.contents[0] ?? null;
	await page?.sheet?.render({ force: true });
	return page;
}

/** Transmissions this client has met, so a change to the board opens only the new ones. */
const known = new Set();

/** Open the newest briefing just sent to this user. */
async function onBoardChange() {
	const board = currentBoard();
	const fresh = board.transmissions.filter((record) => !known.has(record.id));
	for (const record of fresh) known.add(record.id);
	const mine = fresh.filter((record) => sentTo(record, game.user.id, game.user.isGM));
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
	const missed = missedTransmission(board, game.user.id, game.user.isGM, seenHere(), game.time.serverTime);
	return missed ? playTransmission(missed, { animate: false }) : null;
}

/** Called during init. */
export function registerBriefings() {
	CONFIG.TextEditor.enrichers.push({ pattern: REDACT_PATTERN, enricher: redaction });
	Hooks.on("getProseMirrorMenuItems", addRedactItem);
	Hooks.on("preCreateJournalEntryPage", closeNewBriefing);
	onJournalChange(() => {
		allBriefings = null;
	});
	Hooks.on(INTEL_PHASE_HOOK, () => {
		onBoardChange().catch((error) => console.error(error));
	});
	Hooks.once("ready", () => {
		openMissedBriefing().catch((error) => console.error(error));
	});
}

