/**
 * The Classic agent sheet (module/sheets/ClassicAgentSheet.js): its Front, Back, Notes and Settings
 * pages, the Front holding the header and the Agent tab's record less its vehicles, and the Back the
 * Career, Dossier and Gear panels, the Wealth panel and the vehicle boxes in the record sheet's two
 * columns. Then the agentSheet setting that picks between the two
 * (module/sheets/agent-sheet-style.js).
 */
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, giveItems, it, makeActor, renderSheet, stage, waitFor } from "./harness.js";
import { change, click, find, openTab, redraw, setSetting } from "./helpers.js";
import { expectClean } from "./sheet-checks.js";

/** Whether an element takes up room on the page, which a hidden tab's contents don't. */
const shown = (element) => element.getClientRects().length > 0;

describe("classic-sheet", () => {
	it("draws the record sheet's two pages, then Notes and Settings", async () => {
		const agent = await makeActor("agent", { flags: { core: { sheetClass: `${SYSTEM_ID}.ClassicAgentSheet` } } });
		const sheet = await renderSheet(agent);
		expect(sheet.constructor.name, "the sheet").toBe("ClassicAgentSheet");
		expect([...sheet.element.querySelectorAll("nav.spycraft-tab-rail [data-tab]")].map((tab) => tab.dataset.tab))
			.toEqual(["front", "back", "notes", "settings"]);

		stage("front");
		const front = find(sheet, ".tab[data-tab=front]");
		expect(front.classList.contains("active"), "the Front shown first").toBe(true);
		expect(shown(find(front, ".spycraft-agent-top input[name=name]")), "the name on the Front").toBe(true);
		expect(shown(find(front, ".spycraft-record .spycraft-attributes-block")), "the attributes on the Front").toBe(true);
		expect(front.querySelector(".tab .tab"), "no tab drawn inside the page").toBe(null);
		expectClean(front, "the Front");

		stage("back");
		const back = await openTab(sheet, "back");
		expect(shown(front), "the Front once the Back is picked").toBe(false);
		expect(sheet.element.querySelectorAll(".spycraft-agent-top").length, "the header, only on the Front").toBe(1);
		const [left, right] = back.querySelectorAll(".spycraft-classic-column");
		expect(shown(find(left, "[name='system.allegiance']")), "the profile on the left").toBe(true);
		const profile = find(left, "[name='system.allegiance']").closest(".spycraft-panel");
		expect(profile.querySelector(".spycraft-heading"), "the profile unheaded").toBe(null);
		expect(getComputedStyle(profile).borderTopStyle, "the profile unboxed").toBe("none");
		expect(shown(find(right, "[data-toggle-set='system.proficiencies']")), "the proficiencies on the right").toBe(true);
		expect(left.getBoundingClientRect().top, "the columns side by side").toBe(right.getBoundingClientRect().top);

		stage("the rest of the Back's columns");
		expect(shown(find(left, ".spycraft-mission-gear-panel")), "the mission gear on the left").toBe(true);
		expect(shown(find(left, ".spycraft-capacity")), "the carrying capacity on the left").toBe(true);
		// The record sheet's Mission Gear box holds the gear (p502); the picks by category open in their own window.
		expect(back.querySelector("select[name='system.gear.teamPick']"), "no picks by category on the Back").toBe(null);
		expect(shown(find(left, "[data-action=openGearPicks]")), "the button that opens them").toBe(true);
		// Each column stacks on its own, so the Feat Abilities sit right under the Proficiencies, whatever the left holds.
		const proficiencies = find(right, "[data-toggle-set='system.proficiencies']").closest(".spycraft-panel");
		const feats = find(right, "[data-type=feat]").closest(".spycraft-panel");
		expect(feats.getBoundingClientRect().top - proficiencies.getBoundingClientRect().bottom < 20, "the feats against the proficiencies").toBe(true);
		expect(shown(find(right, ".spycraft-wealth")), "the Wealth panel on the right").toBe(true);
		expect(back.querySelector(".tab"), "no tab drawn inside the Back").toBe(null);
		expect(shown(find(right, ".spycraft-vehicle-slot .spycraft-placeholder")), "the empty Vehicle box on the right").toBe(true);
		expect(shown(find(right, ".spycraft-weapons--vehicle .spycraft-placeholder")), "the empty Vehicle Weapon box on the right").toBe(true);
		expect(back.querySelector(".tab[data-tab=gear]"), "the Gear tab not drawn whole").toBe(null);
		for (const [selector, what] of [["[name='system.gear.commonItems']", "Common Items"], [".spycraft-inventory", "the inventory"],
			[".spycraft-origin", "origin"], ["[name='system.organization.id']", "Organization"]]) {
			expect(back.querySelector(selector), `no ${what} on the Back`).toBe(null);
		}
		expectClean(back, "the Back");

		stage("notes and settings");
		await openTab(sheet, "notes");
		expect(shown(find(sheet, ".spycraft-agent-top")), "the header on Notes").toBe(false);
		const settings = await openTab(sheet, "settings");
		find(settings, '[data-setting="restoreOpenSheets"]');
		expectClean(settings, "the Settings page");
	});

	it("lists the mission gear on the Back, and opens the picks by category in a window", async () => {
		const agent = await makeActor("agent", { flags: { core: { sheetClass: `${SYSTEM_ID}.ClassicAgentSheet` } } });
		const [pistol, glock, rifle] = await giveItems(agent, "weapons", ["Beretta 92, 9mm P", "Glock 17, 9mm P", "Colt M4A1, 5.56x45mm NATO"]);
		await pistol.update({ "system.pick.source": "mission" });
		await glock.update({ "system.pick.source": "possession" });
		const sheet = await renderSheet(agent);
		const back = await openTab(sheet, "back");

		stage("the box's lines");
		const list = find(back, ".spycraft-mission-gear");
		expect(list.querySelector(`[data-item-id="${pistol.id}"]`), "the mission pick listed").toBeTruthy();
		expect(list.querySelector(`[data-item-id="${glock.id}"]`), "no Possession among the mission gear").toBe(null);
		expect(find(list, `[data-item-id="${rifle.id}"]`).classList.contains("spycraft-item--unassigned"), "gear with no source marked").toBe(true);
		const looseSource = `.spycraft-mission-gear [data-item-id="${rifle.id}"] [data-item-field='system.pick.source']`;
		await redraw(sheet, () => change(find(sheet, looseSource), "mission"));
		expect(agent.items.get(rifle.id).system.pick.source, "the source set from the Back").toBe("mission");
		expectClean(find(sheet, ".tab[data-tab=back]"), "the Back with mission gear");

		stage("the picks window");
		await click(sheet, "[data-action=openGearPicks]");
		// By name: the system runs from its bundle, so a class imported here isn't the one it made.
		const picks = await waitFor(() => Object.values(agent.apps).find((app) => app.constructor.name === "GearPicksApp" && app.rendered),
			{ message: "the picks window" });
		expect(find(picks, "select[name='system.gear.teamPick']"), "the team pick").toBeTruthy();
		change(find(picks, "input[name='system.gear.reserve.picks.W']"), 1);
		await waitFor(() => agent.system.gear.reserve.picks.W === 1, { message: "the Reserve pick saved" });
		await waitFor(() => picks.element.querySelector("input[name='system.gear.reserve.picks.W']")?.value === "1", { message: "the window redrawn" });
		expectClean(picks.element, "the picks window");
		await picks.close();
	});

	it("draws the vehicles on the Back, not the Front", async () => {
		const agent = await makeActor("agent", { flags: { core: { sheetClass: `${SYSTEM_ID}.ClassicAgentSheet` } } });
		const [car] = await giveItems(agent, "vehicles", "Car, compact");
		const [pistol] = await giveItems(agent, "weapons", "Beretta 92, 9mm P");
		await pistol.update({ "system.installedIn": car.id });
		const [mount] = await agent.createEmbeddedDocuments("Item", [{ name: "Smoke mount", type: "weapon", system: { category: "vehicle" } }]);
		const sheet = await renderSheet(agent);
		expect(sheet.element.querySelector(".tab[data-tab=front] .spycraft-vehicle-slot"), "no Vehicle box on the Front").toBe(null);

		const back = await openTab(sheet, "back");
		const [, right] = back.querySelectorAll(".spycraft-classic-column");
		expect(shown(find(right, `.spycraft-vehicle-slot tbody[data-item-id="${car.id}"]`)), "the car in the Vehicle box").toBe(true);
		const weapons = find(right, ".spycraft-weapons--vehicle");
		expect(shown(find(weapons, `tbody[data-item-id="${pistol.id}"]`)), "the installed weapon").toBe(true);
		const loose = find(weapons, `tbody[data-item-id="${mount.id}"]`);
		expect(loose.querySelector(".spycraft-weapon__name .spycraft-muted")?.textContent, "the loose weapon marked")
			.toBe(game.i18n.localize("spycraft.agent.notInstalled"));
		expect(weapons.querySelector(".spycraft-placeholder"), "no placeholder with weapons").toBe(null);
		expectClean(back, "the Back with vehicles");
	});

	it("opens agents in the style this browser picks, and switches open sheets", async () => {
		const agent = await makeActor("agent");
		try {
			stage("classic");
			await setSetting("agentSheet", "classic");
			const classic = await renderSheet(agent);
			expect(classic.constructor.name, "the sheet with Classic picked").toBe("ClassicAgentSheet");

			stage("back to modern from the Settings page");
			const settings = await openTab(classic, "settings");
			change(find(settings, '[data-setting="agentSheet"]'), "modern");
			const modern = await waitFor(() => agent.sheet?.rendered && agent.sheet.constructor.name === "ModernAgentSheet" && agent.sheet,
				{ message: "the open sheet reopened as Modern" });
			expect(classic.rendered, "the Classic sheet closed").toBe(false);
			await modern.close();

			stage("an agent's own sheet wins");
			const own = await makeActor("agent", { flags: { core: { sheetClass: `${SYSTEM_ID}.ClassicAgentSheet` } } });
			expect((await renderSheet(own)).constructor.name, "the agent's own pick").toBe("ClassicAgentSheet");
		} finally {
			await setSetting("agentSheet", "");
		}
	});

	it("follows the world's default sheet until this browser picks one", async () => {
		const defaults = game.settings.get("core", "sheetClasses");
		const agent = await makeActor("agent");
		try {
			stage("the GC makes Classic the world's default");
			await setSetting("agentSheet", "");
			await game.settings.set("core", "sheetClasses", foundry.utils.mergeObject(foundry.utils.deepClone(defaults),
				{ Actor: { agent: `${SYSTEM_ID}.ClassicAgentSheet` } }));
			await setSetting("agentSheet", "modern");
			await setSetting("agentSheet", "");
			expect((await renderSheet(agent)).constructor.name, "the world's default").toBe("ClassicAgentSheet");
			await agent.sheet.close();

			stage("this browser's own pick wins");
			await setSetting("agentSheet", "modern");
			expect((await renderSheet(agent)).constructor.name, "this browser's pick").toBe("ModernAgentSheet");
		} finally {
			await game.settings.set("core", "sheetClasses", defaults);
			await setSetting("agentSheet", "");
		}
	});
});
