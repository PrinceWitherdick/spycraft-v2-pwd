/**
 * M128: Intel Phase briefings. A briefing is a journal page of its own type, written in the journal's editor with its
 * style, stamps and memo lines above it; @Redact[...] hides words from players; the GC transmits it, and it opens and
 * plays for whoever it was sent to, in the viewer, which skips, replays, steps its speed and mutes. Someone who logs
 * in late sees it finished, and someone not sent it never sees it.
 */
import { briefingHtml, createBriefing, openTransmitDialog, previewBriefing, transmitBriefing } from "../../module/actions/briefing.js";
import { playCue } from "../../module/audio/synth.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, it, waitFor } from "./harness.js";
import { change, click, makePlayer, setSetting, setting } from "./helpers.js";
import { PLAYER_ID, asPlayer } from "./player.js";

const VIEWER_ID = `${SYSTEM_ID}-briefing`;

/** A briefing's text with a heading, an image, a redaction and a secret block. */
const TEXT = [
	"<h2>Operation Smoke</h2>",
	"<p>Meet @Redact[Agent Lark] at the old pier at midnight.</p>",
	"<p><img src=\"icons/svg/mystery-man.svg\" width=\"64\" height=\"64\"></p>",
	"<section class=\"secret\" id=\"secret-smoke\"><p>The handler is the mole.</p></section>",
	"<p>Bring the case.</p>"
].join("");

/** A journal entry holding one briefing page. */
async function makeBriefing(system = {}, content = TEXT) {
	const entry = await CONFIG.JournalEntry.documentClass.create({
		name: "Smoke briefing",
		pages: [{ name: "Smoke briefing", type: "briefing", text: { content }, system: { style: "terminal", ...system } }]
	});
	return entry.pages.contents[0];
}

/** The viewer, once open on this page. */
const viewerOpen = () => waitFor(() => {
	const app = foundry.applications.instances.get(VIEWER_ID);
	return app?.rendered && app.element?.isConnected ? app : null;
}, { message: "the briefing viewer" });

/** Wait for the player's viewer to be open on this transmission. */
const playerViewerOpen = (record) => waitFor(() => asPlayer((arg) => {
	const app = foundry.applications.instances.get(arg.id);
	return Boolean(app?.rendered && app.record?.id === arg.record);
}, { id: VIEWER_ID, record }), { message: "the player's briefing viewer" });

/** Once the player's viewer is open on this transmission: skip it, and report what it shows. */
async function playerViewer(record) {
	await playerViewerOpen(record);
	return asPlayer(async (id) => {
		const app = foundry.applications.instances.get(id);
		app.skip();
		await app.finished;
		const stage = app.element.querySelector("[data-stage]");
		return {
			text: stage?.textContent ?? "",
			heading: Boolean(stage?.querySelector(".spycraft-briefing__body h2")),
			image: Boolean(stage?.querySelector(".spycraft-briefing__body img:not(.spycraft-briefing__hidden)")),
			pending: stage?.querySelectorAll(".spycraft-briefing__pending").length ?? -1,
			redactions: stage?.querySelectorAll(".spycraft-redact").length ?? 0,
			done: stage?.classList.contains("spycraft-briefing--done") ?? false,
			placard: Boolean(stage?.querySelector(".spycraft-briefing__placard")),
			style: [...(stage?.classList ?? [])].find((name) => /--(terminal|typewriter|dossier|cipher)$/.test(name)) ?? ""
		};
	}, VIEWER_ID);
}

/** On the player's page: close the viewer. */
const closePlayerViewer = () => asPlayer(async (id) => {
	await foundry.applications.instances.get(id)?.close({ animate: false });
	return true;
}, VIEWER_ID);

describe("m128-briefings", () => {
	it("is a journal page type of its own, its style, stamps and memo lines edited above the journal's editor", async () => {
		expect(game.documentTypes.JournalEntryPage.includes("briefing"), "the briefing page type").toBe(true);
		const page = await makeBriefing();
		const sheet = page.sheet;
		await sheet.render({ force: true });
		await waitFor(() => sheet.rendered && sheet.element.querySelector(".spycraft-briefing-settings"), { message: "the briefing's settings" });
		expect(sheet.element.querySelector("prose-mirror[name='text.content']"), "the journal's editor").toBeTruthy();
		change(sheet.element.querySelector("[name='system.style']"), "cipher");
		await waitFor(() => page.system.style === "cipher", { message: "the style saved" });
		change(sheet.element.querySelector("[name='stamps.urgent']"), true);
		await waitFor(() => page.system.stamps.has("urgent") && page.system.stamps.has("topSecret"), { message: "the stamp saved, the others kept" });
		change(sheet.element.querySelector("[name='system.subject']"), "Smoke at the pier");
		await waitFor(() => page.system.subject === "Smoke at the pier", { message: "the subject saved" });
		// The words kept through the settings' saves.
		expect(page.text.content.includes("old pier"), "the text kept").toBe(true);
	});

	it("shows the GC the redacted words and players a bar the same length, with no letters", async () => {
		const page = await makeBriefing();
		const gc = await briefingHtml(page, { forPlayers: false });
		expect(gc.includes("Agent Lark"), "the GC's words").toBe(true);
		expect(gc.includes("The handler is the mole"), "the GC's secret").toBe(true);
		const players = await briefingHtml(page);
		expect(players.includes("Lark"), "no redacted words for players").toBe(false);
		expect(players.includes("mole"), "no secret for players").toBe(false);
		expect(players.includes("spycraft-redact"), "the bar").toBe(true);
		// The page in the Journal, as its owner sees it: the words, marked.
		await page.parent.sheet.render({ force: true, pageId: page.id });
		const shown = await waitFor(() => page.parent.sheet.element?.querySelector(".spycraft-redact--shown"), { message: "the GC's marked words" });
		expect(shown.textContent).toBe("Agent Lark");
	});

	it("transmitted to everyone, opens and plays for the player; skipped, it holds the heading, the image and a bar, not the words", async () => {
		const page = await makeBriefing({ style: "typewriter", stamps: ["topSecret", "urgent"] });
		const record = await transmitBriefing(page);
		expect(record?.page).toBe(page.uuid);
		expect(page.testUserPermission(game.users.get(PLAYER_ID), "OBSERVER"), "shared with the player").toBe(true);
		const seen = await playerViewer(record.id);
		expect(seen.style).toBe("spycraft-briefing--typewriter");
		expect(seen.heading, "the heading").toBe(true);
		expect(seen.image, "the image").toBe(true);
		expect(seen.redactions, "the bar").toBe(1);
		expect(seen.pending, "nothing left hidden").toBe(0);
		expect(seen.done, "finished").toBe(true);
		expect(seen.text.includes("Bring the case"), "the last line").toBe(true);
		expect(seen.text.includes("Lark"), "no redacted words").toBe(false);
		expect(seen.text.includes("mole"), "no secret").toBe(false);
		// The GC gets a copy to read along.
		const mine = await viewerOpen();
		expect(mine.record?.id).toBe(record.id);
		await closePlayerViewer();
	});

	it("transmitted to chosen players, never opens for the others", async () => {
		const other = await makePlayer();
		const page = await makeBriefing();
		// The player's page notes every transmission its viewer draws.
		await asPlayer((id) => {
			globalThis.smokeBriefingsDrawn = [];
			globalThis.smokeBriefingsHook = Hooks.on("renderApplicationV2", (app) => {
				if (app.id === id) globalThis.smokeBriefingsDrawn.push(app.record?.id);
			});
		}, VIEWER_ID);
		const record = await transmitBriefing(page, { to: [other.id] });
		// Boards reach a page in order, so once the next one has opened there, the first has been dealt with.
		const next = await transmitBriefing(page, { to: [PLAYER_ID] });
		await playerViewerOpen(next.id);
		const result = await asPlayer(async (id) => {
			const { currentBoard } = await import(`/systems/${game.system.id}/module/actions/intel-phase.js`);
			Hooks.off("renderApplicationV2", globalThis.smokeBriefingsHook);
			return { arrived: currentBoard().transmissions.some((entry) => entry.id === id), drawn: globalThis.smokeBriefingsDrawn };
		}, record.id);
		expect(result.arrived, "the board reached the player").toBe(true);
		expect(result.drawn.includes(next.id), "the one sent to them drawn").toBe(true);
		expect(result.drawn.includes(record.id), "not opened for a player it wasn't sent to").toBe(false);
		await closePlayerViewer();
	});

	it("shares its entry, so it's in the player's Journal, and keeps the entry's other pages closed", async () => {
		const page = await makeBriefing();
		const entry = page.parent;
		const [notes] = await entry.createEmbeddedDocuments("JournalEntryPage", [{ name: "GC notes", type: "text", text: { content: "<p>Mine</p>" } }]);
		const record = await transmitBriefing(page, { to: [PLAYER_ID] });
		const player = game.users.get(PLAYER_ID);
		expect(entry.testUserPermission(player, "OBSERVER"), "the entry").toBe(true);
		expect(page.testUserPermission(player, "OBSERVER"), "the briefing").toBe(true);
		expect(notes.testUserPermission(player, "OBSERVER"), "the GC's notes").toBe(false);
		await playerViewerOpen(record.id);
		const listed = await asPlayer((id) => game.journal.get(id)?.visible ?? false, entry.id);
		expect(listed, "listed in the player's Journal").toBe(true);
		await closePlayerViewer();
	});

	it("is sent to a player named to read it, even one not ticked", async () => {
		const other = await makePlayer();
		const page = await makeBriefing();
		const record = await transmitBriefing(page, { to: [other.id], reader: PLAYER_ID });
		expect(record.to).toEqual([other.id, PLAYER_ID]);
		expect(page.testUserPermission(game.users.get(PLAYER_ID), "OBSERVER"), "shared with the reader").toBe(true);
		await playerViewerOpen(record.id);
		await closePlayerViewer();
	});

	it("sent to the GC alone, naming a player as reader doesn't send it to them", async () => {
		const page = await makeBriefing();
		answerDialog((_dialog, element) => {
			element.querySelector("input[name=audience][value=gc]").checked = true;
			element.querySelector("select[name=reader]").value = PLAYER_ID;
		});
		const record = await openTransmitDialog(page);
		expect(record?.to).toEqual([game.user.id]);
		expect(record?.reader).toBe("");
		expect(page.testUserPermission(game.users.get(PLAYER_ID), "OBSERVER"), "not shared").toBe(false);
	});

	it("opens finished for someone who logs in after it was sent, and not again once seen", async () => {
		const page = await makeBriefing({ style: "dossier" });
		const record = await transmitBriefing(page);
		await playerViewer(record.id);
		await closePlayerViewer();
		const late = await asPlayer(async (arg) => {
			const { openMissedBriefing } = await import(`/systems/${game.system.id}/module/actions/briefing.js`);
			const seen = game.settings.get(game.system.id, "briefingsSeen");
			const marked = seen.includes(arg.record);
			// As if this browser had never played it.
			await game.settings.set(game.system.id, "briefingsSeen", seen.filter((id) => id !== arg.record));
			try {
				const app = await openMissedBriefing();
				await app?.finished;
				const done = app?.element?.querySelector("[data-stage]")?.classList.contains("spycraft-briefing--done") ?? false;
				await app?.close({ animate: false });
				const again = await openMissedBriefing();
				await again?.close({ animate: false });
				return { marked, opened: app?.record?.id === arg.record, done, again: Boolean(again) };
			} finally {
				await game.settings.set(game.system.id, "briefingsSeen", seen);
			}
		}, { record: record.id });
		expect(late.marked, "marked seen once played").toBe(true);
		expect(late.opened, "opened for the late joiner").toBe(true);
		expect(late.done, "shown finished").toBe(true);
		expect(late.again, "not opened a second time").toBe(false);
	});

	it("holds a placard for everyone but its reader, until they choose to look", async () => {
		const page = await makeBriefing();
		const record = await transmitBriefing(page, { reader: game.user.id });
		await playerViewerOpen(record.id);
		const seen = await asPlayer(async (id) => {
			const app = foundry.applications.instances.get(id);
			const placard = app.element.querySelector(".spycraft-briefing__placard")?.textContent ?? "";
			await app.replay();
			app.skip();
			await app.finished;
			return { placard, after: Boolean(app.element.querySelector(".spycraft-briefing__placard")), text: app.element.querySelector("[data-stage]").textContent };
		}, VIEWER_ID);
		expect(seen.placard.includes(game.user.name), "names the reader").toBe(true);
		expect(seen.after, "the placard gone once they look").toBe(false);
		expect(seen.text.includes("Bring the case")).toBe(true);
		await closePlayerViewer();
	});

	it("keeps a briefing added to a shared entry closed until it's sent", async () => {
		const page = await makeBriefing();
		const entry = page.parent;
		await transmitBriefing(page, { to: [PLAYER_ID] });
		const [next] = await entry.createEmbeddedDocuments("JournalEntryPage", [{ name: "Next mission", type: "briefing", text: { content: TEXT } }]);
		const player = game.users.get(PLAYER_ID);
		expect(next.testUserPermission(player, "OBSERVER"), "the unsent briefing").toBe(false);
		expect(page.testUserPermission(player, "OBSERVER"), "the one sent").toBe(true);
		await closePlayerViewer();
		const record = await transmitBriefing(next, { to: [PLAYER_ID] });
		expect(next.testUserPermission(player, "OBSERVER"), "once sent").toBe(true);
		await playerViewerOpen(record.id);
		await closePlayerViewer();
	});

	it("names the briefing that replaced another in its header, and tells whoever waited on the first", async () => {
		const long = `<p>${"Static on the line. ".repeat(40)}</p>`;
		const one = await makeBriefing({}, long);
		const two = await makeBriefing({}, long);
		await two.update({ name: "Second briefing" });
		const viewer = await previewBriefing(one);
		await viewerOpen();
		const first = viewer.finished;
		await previewBriefing(two);
		await waitFor(() => viewer.element.querySelector(".window-title")?.textContent.trim() === "Second briefing", { message: "the new title" });
		const settled = await Promise.race([first.then(() => true), new Promise((resolve) => setTimeout(() => resolve(false), 2000))]);
		expect(settled, "the replaced briefing's promise").toBe(true);
		await viewer.close({ animate: false });
	});

	it("steps its speed, replays, mutes, and skips with the keyboard", async () => {
		const page = await makeBriefing({ style: "cipher" }, `<p>${"Static on the line. ".repeat(40)}</p>`);
		const viewer = await previewBriefing(page);
		await viewerOpen();
		expect(viewer.element.querySelector(".spycraft-briefing-viewer__note"), "the preview's note").toBeTruthy();
		await click(viewer, "[data-action=speed]");
		expect(viewer.speed).toBe(2);
		expect(viewer.element.querySelector("[data-speed-label]").textContent).toBe("2×");
		const sound = setting("briefingSound");
		try {
			await click(viewer, "[data-action=sound]");
			await waitFor(() => setting("briefingSound") === !sound, { message: "the sound setting" });
			// Muted, nothing plays; with the audio locked or not, a cue never throws.
			if (sound) expect(playCue("ding")).toBe(false);
		} finally {
			await setSetting("briefingSound", sound);
		}
		expect(typeof playCue("strike")).toBe("boolean");
		const stage = viewer.element.querySelector("[data-stage]");
		stage.focus();
		stage.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
		await viewer.finished;
		expect(stage.classList.contains("spycraft-briefing--done"), "skipped with Space").toBe(true);
		await click(viewer, "[data-action=replay]");
		await waitFor(() => viewer.element.querySelector("[data-stage].spycraft-briefing--playing"), { message: "playing again" });
		viewer.skip();
		await viewer.finished;
		expect(viewer.element.querySelectorAll(".spycraft-briefing__pending").length).toBe(0);
	});

	it("plays shown finished when this browser's animation is off, and fades with reduced motion", async () => {
		const page = await makeBriefing({ style: "dossier", stamps: ["topSecret"] });
		const motion = setting("briefingMotion");
		try {
			await setSetting("briefingMotion", "off");
			const viewer = await previewBriefing(page);
			await viewer.finished;
			expect(viewer.element.querySelector("[data-stage]").classList.contains("spycraft-briefing--done")).toBe(true);
			expect(viewer.element.querySelectorAll(".spycraft-briefing__pending").length).toBe(0);
			await setSetting("briefingMotion", "reduced");
			await viewer.replay();
			expect(viewer.element.querySelector("[data-stage]").classList.contains("spycraft-briefing--reduced")).toBe(true);
			viewer.skip();
			await viewer.finished;
		} finally {
			await setSetting("briefingMotion", motion);
		}
	});

	it("sends from the page in the Journal, through the Transmit dialog, to the players ticked", async () => {
		const page = await makeBriefing();
		const sheet = page.parent.sheet;
		await sheet.render({ force: true, pageId: page.id });
		const preview = await waitFor(() => sheet.element?.querySelector("[data-briefing-button=preview]"), { message: "the page's Preview button" });
		preview.click();
		const viewer = await viewerOpen();
		expect(viewer.preview).toBe(true);
		await viewer.close({ animate: false });
		answerDialog((_dialog, element) => {
			element.querySelector("input[name=audience][value=chosen]").checked = true;
			element.querySelector(`input[name="to.${PLAYER_ID}"]`).checked = true;
			element.querySelector("select[name=style]").value = "dossier";
		});
		const record = await openTransmitDialog(page);
		expect(record?.to).toEqual([PLAYER_ID]);
		expect(record?.style).toBe("dossier");
		const seen = await playerViewer(record.id);
		expect(seen.style).toBe("spycraft-briefing--dossier");
		await closePlayerViewer();
	});

	it("starts a new briefing as a journal entry, open to write in", async () => {
		const page = await createBriefing();
		expect(page?.type).toBe("briefing");
		await waitFor(() => page.sheet.rendered && page.sheet.element.querySelector(".spycraft-briefing-settings"), { message: "the new briefing's sheet" });
		expect(page.parent.name).toBe(page.name);
	});
});
