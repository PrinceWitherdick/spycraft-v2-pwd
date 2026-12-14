/**
 * M136: the mission globe. The GC sets where the mission is in the ledger, with pictures; shown to the team, the
 * globe opens for everyone and plays: it turns to the place, lights its country and enhances down to it. Skipped, it
 * shows the place found. Until it's shown, a player's Intel Phase window keeps the place to itself. The GC's form
 * finds a city among the map's, pins a place by its coordinates, and saves.
 */
import { currentBoard } from "../../module/actions/intel-phase.js";
import { canSeeLocation, currentLocation, hideLocation, loadAtlas, openLocationEditor, openLocator, setMissionLocation, showLocation } from "../../module/actions/locator.js";
import { SETTINGS } from "../../module/settings.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, waitFor } from "./harness.js";
import { change, click, loc, setSetting } from "./helpers.js";
import { asPlayer } from "./player.js";

const VIEWER_ID = `${SYSTEM_ID}-locator`;
const EDITOR_ID = `${SYSTEM_ID}-location-editor`;

/** A place with two of core's own pictures, so nothing is fetched from the web. */
const PLACE = {
	name: "Dubai",
	region: "United Arab Emirates",
	country: "United Arab Emirates",
	lat: 25.2048,
	lon: 55.2708,
	images: [
		{ id: "one", src: "icons/svg/castle.svg", caption: "The tower" },
		{ id: "two", src: "icons/svg/bridge.svg", caption: "The creek" }
	]
};

/** An open window, by its id. */
const windowOpen = (id, what) => waitFor(() => {
	const app = foundry.applications.instances.get(id);
	return app?.rendered && app.element?.isConnected ? app : null;
}, { message: what });

/** The GC's globe, once its map is drawn. */
const viewerDrawn = async () => {
	const app = await windowOpen(VIEWER_ID, "the globe");
	await waitFor(() => app.element.querySelector("[data-stage]")?.dataset.beat, { message: "the globe drawn" });
	return app;
};

/** What a globe window shows, read off its page. */
const shown = (app) => ({
	status: app.element.querySelector("[data-status]")?.textContent ?? "",
	labels: [...app.element.querySelectorAll(".spycraft-locator__label--on")].map((label) => label.textContent),
	shots: app.element.querySelectorAll(".spycraft-locator__shot--on").length,
	located: Boolean(app.element.querySelector(".spycraft-locator__lock--on")),
	playing: app.playing
});

/** Close the globe on both pages, and put the place and its showing away. */
async function tidy() {
	await foundry.applications.instances.get(VIEWER_ID)?.close({ animate: false });
	await foundry.applications.instances.get(EDITOR_ID)?.close({ animate: false });
	await asPlayer(async (id) => {
		await foundry.applications.instances.get(id)?.close({ animate: false });
		return true;
	}, VIEWER_ID);
	await hideLocation();
	await setMissionLocation(null);
	await setSetting(SETTINGS.briefingMotion, "auto");
}

describe("m136-locator", () => {
	it("keeps the mission's place in the ledger, finds a bare place its country, and clears it", async () => {
		await setMissionLocation({ name: "Dubai", lat: 25.2048, lon: 55.2708 });
		expect(currentLocation()).toEqual({ name: "Dubai", region: "United Arab Emirates", country: "United Arab Emirates", lat: 25.2048, lon: 55.2708, images: [] });
		// A picture with an address a page mustn't show is dropped.
		await setMissionLocation({ ...PLACE, images: [...PLACE.images, { id: "bad", src: "javascript:alert(1)" }] });
		expect(currentLocation().images.map((image) => image.id)).toEqual(["one", "two"]);
		await setMissionLocation(null);
		expect(currentLocation()).toBeNull();
		// With nothing set there's nothing to show.
		expect(await showLocation()).toBe(false);
		expect(currentBoard().located).toBeNull();
	});

	it("loads the bundled map: its countries and its cities", async () => {
		const { world, places } = await loadAtlas();
		expect(world.countries.length).toBeGreaterThan(200);
		expect(world.arcs.length).toBeGreaterThan(1000);
		expect(places.find((place) => place[0] === "Dubai")).toBeTruthy();
	});

	it("shown to the team, opens and plays for the player; skipped, it shows the place found with its pictures", async () => {
		await setSetting(SETTINGS.briefingMotion, "full");
		await asPlayer(async (id) => {
			const { SETTINGS: keys, setSetting: set } = await import(`/systems/${id}/module/settings.js`);
			await set(keys.briefingMotion, "full");
			return true;
		}, SYSTEM_ID);
		await setMissionLocation(PLACE);
		expect(await showLocation()).toBe(true);
		expect(typeof currentBoard().located, "the place it was shown").toBe("string");
		// The GC's own globe plays too.
		const mine = await viewerDrawn();
		expect(mine.playing, "the GC's globe playing").toBe(true);
		expect(shown(mine).located, "not found yet").toBe(false);
		// Something is drawn on the canvas.
		const canvas = mine.element.querySelector("[data-globe]");
		expect(canvas.width).toBeGreaterThan(100);
		const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
		expect(pixels.some((value, index) => index % 4 === 3 && value > 0), "the globe drawn").toBe(true);
		await waitFor(() => asPlayer((id) => {
			const app = foundry.applications.instances.get(id);
			return Boolean(app?.rendered && app.element.querySelector("[data-stage]")?.dataset.beat);
		}, VIEWER_ID), { message: "the player's globe" });
		const theirs = await asPlayer(async (id) => {
			const app = foundry.applications.instances.get(id);
			const playing = app.playing;
			app.skip();
			await app.finished;
			return {
				playing,
				after: app.playing,
				status: app.element.querySelector("[data-status]").textContent,
				labels: [...app.element.querySelectorAll(".spycraft-locator__label--on")].map((label) => label.textContent),
				shots: app.element.querySelectorAll(".spycraft-locator__shot--on").length,
				located: Boolean(app.element.querySelector(".spycraft-locator__lock--on")),
				gcControls: app.element.querySelectorAll("[data-action=showTeam], [data-action=edit]").length
			};
		}, VIEWER_ID);
		expect(theirs.playing, "playing for the player").toBe(true);
		expect(theirs.after, "stopped once skipped").toBe(false);
		expect(theirs.status).toBe(loc("spycraft.locator.status.locked"));
		expect(theirs.labels).toEqual(["United Arab Emirates", "Dubai"]);
		expect(theirs.shots, "both pictures up").toBe(2);
		expect(theirs.located, "the stamp").toBe(true);
		expect(theirs.gcControls, "no GC controls for a player").toBe(0);
		// The GC's: Skip shows it found, Replay plays it again, and a picture goes up large.
		await click(mine, "[data-action=skip]");
		expect(shown(mine)).toEqual({ status: loc("spycraft.locator.status.locked"), labels: ["United Arab Emirates", "Dubai"], shots: 2, located: true, playing: false });
		await click(mine, "[data-action=enlarge][data-id=one]");
		expect(mine.element.querySelector(".spycraft-locator__large--on img").getAttribute("src")).toBe("icons/svg/castle.svg");
		await click(mine, "[data-action=shrink]");
		expect(mine.element.querySelector(".spycraft-locator__large--on")).toBeNull();
		await click(mine, "[data-action=replay]");
		expect(mine.playing, "playing again").toBe(true);
		expect(shown(mine).located, "the stamp down again").toBe(false);
		mine.skip();
		await tidy();
	});

	it("shows it found, with nothing playing, when the motion setting is off", async () => {
		await setSetting(SETTINGS.briefingMotion, "off");
		await setMissionLocation(PLACE);
		await openLocator({ animate: true });
		const app = await viewerDrawn();
		expect(shown(app)).toEqual({ status: loc("spycraft.locator.status.locked"), labels: ["United Arab Emirates", "Dubai"], shots: 2, located: true, playing: false });
		// The place changed under it: the globe shows the new one.
		await setMissionLocation({ name: "Reykjavik", lat: 64.1466, lon: -21.9426 });
		await waitFor(() => shown(app).labels.includes("Reykjavik"), { message: "the globe on the new place" });
		expect(shown(app).labels).toEqual(["Iceland", "Reykjavik"]);
		await tidy();
	});

	it("names the cities near Tangier with no label over another (F-077)", async () => {
		await setSetting(SETTINGS.briefingMotion, "off");
		await setMissionLocation({ name: "Tangier", lat: 35.7595, lon: -5.834 });
		await openLocator({ animate: true });
		const app = await viewerDrawn();
		const canvas = app.element.querySelector("canvas");
		const names = await waitFor(() => canvas?.dataset.cityLabels, { message: "the cities named" });
		const labels = names.split("|");
		expect(new Set(labels).size, "each named once").toBe(labels.length);
		// Gibraltar, the larger, keeps its label; Algeciras's moves or goes rather than covering it.
		expect(labels).toContain("GIBRALTAR");
		await tidy();
	});

	it("keeps the place from a player's Intel Phase window until the GC shows it", async () => {
		const { setIntelPhase } = await import("../../module/actions/mission.js");
		await setIntelPhase(true);
		await setSetting(SETTINGS.briefingMotion, "off");
		await setMissionLocation(PLACE);
		expect(canSeeLocation(), "the GC sees it").toBe(true);
		const panel = () => asPlayer(async (id) => {
			await game.system.api.openIntelPhase();
			const app = foundry.applications.instances.get(`${id}-intel-phase`);
			await app.render({ parts: ["location"] });
			const part = app.element.querySelector(".spycraft-intel-phase__location");
			const { canSeeLocation: sees, openLocator: open } = await import(`/systems/${id}/module/actions/locator.js`);
			const viewer = sees() ? true : await open();
			return { name: part.querySelector("[data-location-name]")?.textContent ?? "", view: Boolean(part.querySelector("[data-action=viewLocation]")), gc: part.querySelectorAll("[data-action=editLocation], [data-action=showLocation]").length, sees: sees(), opened: Boolean(viewer) };
		}, SYSTEM_ID);
		expect(await panel()).toEqual({ name: "", view: false, gc: 0, sees: false, opened: false });
		// The GC's window names it, marked as not shown, with the buttons to change and show it.
		await game.system.api.openIntelPhase();
		const mine = await windowOpen(`${SYSTEM_ID}-intel-phase`, "the Intel Phase window");
		await waitFor(() => mine.element.querySelector("[data-location-name]"), { message: "the GC's location line" });
		expect(mine.element.querySelector("[data-location-name]").textContent).toBe("Dubai, United Arab Emirates");
		expect(mine.element.querySelector("[data-location-shown]").textContent).toBe(loc("spycraft.locator.unshown"));
		await click(mine, "[data-action=showLocation]");
		await waitFor(() => currentBoard().located, { message: "the showing on the board" });
		await waitFor(async () => (await panel()).view, { message: "the player's location line" });
		expect(await panel()).toEqual({ name: "Dubai, United Arab Emirates", view: true, gc: 0, sees: true, opened: true });
		await waitFor(() => mine.element.querySelector("[data-location-shown]")?.textContent === loc("spycraft.locator.shown"), { message: "marked shown" });
		// Cleared, the player's globe closes and their window forgets the place.
		await hideLocation();
		await setMissionLocation(null);
		await waitFor(async () => !(await panel()).view, { message: "the place gone from the player's window" });
		await asPlayer(async (id) => {
			await foundry.applications.instances.get(`${id}-intel-phase`)?.close({ animate: false });
			return true;
		}, SYSTEM_ID);
		await mine.close({ animate: false });
		await tidy();
	});

	it("the GC's form finds a city, pins by coordinates, takes a picture and saves", async () => {
		await setMissionLocation(null);
		await openLocationEditor();
		const app = await windowOpen(EDITOR_ID, "the location form");
		const field = (selector) => app.element.querySelector(selector);
		// Nothing can be saved until a place is pinned.
		expect(field("[data-action=save]").disabled).toBe(true);
		await loadAtlas();
		const search = field("[data-search]");
		search.value = "dub";
		search.dispatchEvent(new Event("input", { bubbles: true }));
		const result = await waitFor(() => field(".spycraft-location-editor__result"), { message: "the cities found" });
		expect(result.textContent).toBe("DubaiUnited Arab Emirates");
		result.click();
		await waitFor(() => field("[name=name]").value === "Dubai", { message: "the city taken" });
		expect(field("[name=region]").value).toBe("United Arab Emirates");
		expect(field("[data-action=save]").disabled).toBe(false);
		expect(field("[data-country-line]").textContent).toBe(loc("spycraft.locator.edit.lights", { country: "United Arab Emirates" }));
		// Coordinates typed move the pin, and the region follows the country.
		field("[name=lat]").value = "48.8566";
		change(field("[name=lon]"), "2.3522");
		await waitFor(() => field("[name=region]").value === "France", { message: "the region following the pin" });
		change(field("[name=name]"), "Paris");
		// A region typed stays put.
		change(field("[name=region]"), "Île-de-France");
		field("[name=lat]").value = "48.9";
		change(field("[name=lon]"), "2.4");
		expect(field("[name=region]").value).toBe("Île-de-France");
		// A picture of the GC's own, and one refused.
		field("[data-new-image]").value = "icons/svg/castle.svg";
		await click(app, "[data-action=addImage]");
		await waitFor(() => field(".spycraft-location-editor__image"), { message: "the picture's row" });
		change(field("[data-caption]"), "The tower");
		field("[data-new-image]").value = "javascript:alert(1)";
		await click(app, "[data-action=addImage]");
		expect(app.element.querySelectorAll(".spycraft-location-editor__image").length).toBe(1);
		await click(app, "[data-action=save]");
		await waitFor(() => currentLocation()?.name === "Paris", { message: "the place saved" });
		const saved = currentLocation();
		expect({ ...saved, images: saved.images.map(({ src, caption }) => ({ src, caption })) }).toEqual({
			name: "Paris", region: "Île-de-France", country: "France", lat: 48.9, lon: 2.4, images: [{ src: "icons/svg/castle.svg", caption: "The tower" }]
		});
		await waitFor(() => !foundry.applications.instances.get(EDITOR_ID), { message: "the form closed" });
		await tidy();
	});
});
