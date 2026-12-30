/**
 * The Guides compendium's pages by what they explain (M217), and the ? in a window's title bar that opens the page for
 * it: the GC's Guide for a GC, the Player's Guide for a player, where each has one.
 */

import { openBriefingPage } from "../actions/briefing.js";
import { t, warn } from "../i18n.js";
import { SYSTEM_ID, packId } from "../system-id.js";

/** The guides' journals (packs/src/journal). */
const JOURNALS = Object.freeze({ player: "jezYHHcKXV7PZmEx", gc: "D3NWVPNhsOHPgzOp", reference: "nxpdY2fW3TByf0uP" });

/** @param {keyof typeof JOURNALS} journal @param {string} page @returns {{journal: string, page: string}} */
const at = (journal, page) => Object.freeze({ journal, page });

/** Each topic's page for a GC and for a player; a topic with one page is that page for both. */
export const GUIDE_TOPICS = Object.freeze({
	start: { gc: at("gc", "sk3pPJDSTQTeVOFv"), player: at("player", "y3iE33UhlriCbN2F") },
	gameControl: { gc: at("gc", "DSEqB8UhF7gjfp8A") },
	missions: { gc: at("gc", "VSWU1CrOJljiNdCY"), player: at("player", "2ywb2TeUkoSjLDTK") },
	npcs: { gc: at("gc", "MGv2q0oCSWKswqzg") },
	combat: { gc: at("gc", "SYPLDmlNq7qArPRB"), player: at("player", "C784KDIApRAbTyUY") },
	conflicts: { gc: at("gc", "GfGVDpepL4BB4ENT"), player: at("player", "iF1Ued0AsbaKoBro") },
	requests: { gc: at("gc", "1iUP6ybK9rDtAMir") },
	builder: { player: at("player", "4VMvVxkvX1WVJVaC") },
	agent: { player: at("player", "463Vto2f2Wyw1vHy") },
	glossary: { player: at("reference", "gL0sSaRyPaGe2170") }
});

/** @param {{journal: keyof typeof JOURNALS, page: string}} entry @returns {string} The page's UUID. */
export const guideUuid = ({ journal, page }) => `Compendium.${packId("journal")}.JournalEntry.${JOURNALS[journal]}.JournalEntryPage.${page}`;

/**
 * A topic's page for this user.
 * @param {keyof typeof GUIDE_TOPICS} topic
 * @returns {{journal: string, page: string}|null}
 */
const pageFor = (topic) => {
	const pages = GUIDE_TOPICS[topic];
	return pages ? (game.user.isGM ? pages.gc ?? pages.player : pages.player) ?? null : null;
};

/**
 * Open the guide at the page about something.
 * @param {keyof typeof GUIDE_TOPICS} topic
 */
export async function openGuide(topic) {
	const entry = pageFor(topic);
	const page = entry ? await fromUuid(guideUuid(entry)).catch(() => null) : null;
	if (!page) return warn("spycraft.guide.missing");
	return openBriefingPage(page);
}

/** The windows with a ? in their title bar, by the end of their id. */
const WINDOWS = Object.freeze({ "mission-ledger": "missions", "intel-phase": "missions", "group-check": "requests", "roll-request": "requests" });

/** The sheets with one, by their actor's type. */
const SHEETS = Object.freeze({ gmToolkit: "gameControl", agent: "agent", npc: "npcs", organization: "npcs" });

/**
 * What a window's ? explains.
 * @param {ApplicationV2} app
 * @returns {keyof typeof GUIDE_TOPICS|null}
 */
function topicOf(app) {
	const id = String(app.id ?? "");
	if (id.startsWith(`${SYSTEM_ID}-`)) {
		const name = id.slice(SYSTEM_ID.length + 1);
		if (name in WINDOWS) return WINDOWS[name];
		if (name.startsWith("fluid-")) return "combat";
	}
	if (app.options?.classes?.includes("spycraft-builder")) return "builder";
	const actor = app.document?.documentName === "Actor" ? app.document : null;
	// The agent's own windows, such as its token's setup, are core's and have none.
	return actor && app.options?.classes?.includes("spycraft") ? SHEETS[actor.type] ?? null : null;
}

/** Called during init: the ? beside the close button of every window the guides explain. */
export function registerGuideButtons() {
	Hooks.on("renderApplicationV2", (app, element) => {
		const topic = topicOf(app);
		if (!topic || !pageFor(topic)) return;
		const header = (element?.closest?.(".application") ?? element)?.querySelector?.(":scope > .window-header");
		if (!header || header.querySelector(".spycraft-guide-button")) return;
		const button = document.createElement("button");
		Object.assign(button, { type: "button", className: "header-control icon fa-solid fa-circle-question spycraft-guide-button" });
		button.dataset.tooltip = t("spycraft.guide.open");
		button.setAttribute("aria-label", t("spycraft.guide.open"));
		button.addEventListener("click", () => openGuide(topic));
		const close = header.querySelector("[data-action=close]");
		if (close) close.before(button);
		else header.append(button);
	});
}
