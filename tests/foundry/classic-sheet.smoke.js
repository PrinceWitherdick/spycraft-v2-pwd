/**
 * The Classic agent sheet (module/sheets/ClassicAgentSheet.js): its Front, Back, Notes and Settings
 * pages, the Front holding the header and the record sheet's first page less its vehicles, laid out
 * as the book's (p501), and the Back the Career, Dossier and Gear panels, the Wealth panel and the
 * vehicle boxes in the record sheet's two columns (p502). Then the agentSheet setting that picks
 * between the two layouts (module/sheets/agent-sheet-style.js).
 */
import { weaponsOf } from "../../module/actions/attack.js";
import { AgentBuilder, windowId } from "../../module/apps/AgentBuilder.js";
import { IMPORT_MACRO_IMG } from "../../module/importer/macro.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, importFromPack, it, makeActor, renderSheet, stage, waitFor, withDefaultSheet } from "./harness.js";
import { BUY, boughtAttributes, change, click, fillNext, find, openTab, pause, redraw, setSetting } from "./helpers.js";
import { expectClean } from "./sheet-checks.js";

/** Whether an element takes up room on the page, which a hidden tab's contents don't. */
const shown = (element) => element.getClientRects().length > 0;

/**
 * A new agent that opens on the Classic sheet, with bought scores if given.
 * @param {Record<string, number>} [scores]
 */
function classicAgent(scores) {
	return makeActor("agent", {
		flags: { core: { sheetClass: `${SYSTEM_ID}.ClassicAgentSheet` } },
		...(scores ? { system: { attributes: boughtAttributes(scores) } } : {})
	});
}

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

	it("folds a feat from a summary with nothing pressable in it, the feat's name and buttons laid over it", async () => {
		const agent = await importFromPack("agents");
		await agent.update({ "flags.core.sheetClass": `${SYSTEM_ID}.ClassicAgentSheet` });
		const sheet = await renderSheet(agent);
		const back = await openTab(sheet, "back");
		const feat = find(back, ".spycraft-feat:has(> details)");
		const details = find(feat, "details");
		const summary = find(details, "summary");
		const name = find(feat, ".spycraft-feat__over [data-action=viewItem]");
		// A summary is a button itself, so nothing in it may be pressed or focused (C4 of docs/plans/ui-style-audit.md).
		expect(summary.querySelectorAll("button, a, input, select, textarea, [tabindex], [data-action]").length, "nothing pressable in the fold").toBe(0);
		expect(find(summary, ".sr-only").textContent.trim(), "the fold named for its feat").toBe(name.textContent.trim());
		// The real row lies on its hidden copy in the summary, so the summary keeps the row's height and arrow.
		const ghost = find(summary, ".spycraft-item__name").getBoundingClientRect();
		const real = name.getBoundingClientRect();
		expect(Math.abs(ghost.left - real.left) + Math.abs(ghost.top - real.top) + Math.abs(ghost.right - real.right), "the row on its copy").toBeLessThan(1);
		// Core's welcome tour lays an overlay over the whole page.
		await foundry.nue?.Tour?.activeTour?.exit?.();
		feat.scrollIntoView({ block: "center" });
		const pressed = (element) => {
			const box = element.getBoundingClientRect();
			return document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
		};
		const hit = pressed(name);
		expect(hit === name, `a press on the name lands on the name, not ${hit?.outerHTML.slice(0, 160)}`).toBe(true);
		expect(summary.contains(pressed(find(feat, ".spycraft-feat__over > .spycraft-muted"))), "a press on the tree lands on the fold").toBe(true);
		const open = details.open;
		summary.click();
		expect(details.open, "the summary folds the row").toBe(!open);
		await sheet.close({ animate: false });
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
		// A vehicle weapon on one of the car's spots: a pistol has no firmpoint to go on (p295–296).
		const [gun] = await giveItems(agent, "upgrades", "Machine gun, general purpose");
		await gun.update({ "system.installedIn": car.id });
		const [mount] = await agent.createEmbeddedDocuments("Item", [{ name: "Smoke mount", type: "weapon", system: { category: "vehicle" } }]);
		const sheet = await renderSheet(agent);
		expect(sheet.element.querySelector(".tab[data-tab=front] .spycraft-vehicle-slot"), "no Vehicle box on the Front").toBe(null);

		const back = await openTab(sheet, "back");
		const [, right] = back.querySelectorAll(".spycraft-classic-column");
		expect(shown(find(right, `.spycraft-vehicle-slot tbody[data-item-id="${car.id}"]`)), "the car in the Vehicle box").toBe(true);
		const weapons = find(right, ".spycraft-weapons--vehicle");
		expect(shown(find(weapons, `tbody[data-item-id="${gun.id}"]`)), "the installed weapon").toBe(true);
		// Laid out like the weapon boxes (p502): the vehicle's row runs to MPH, with Def/Save, Cargo, Rng/Fuel and
		// Qualities in the band under it, and each weapon's runs to Blast, with its two ammo slots under it.
		const vehicle = find(right, `.spycraft-vehicle-slot tbody[data-item-id="${car.id}"]`);
		expect(vehicle.querySelectorAll("tr:first-child > td")).toHaveLength(4);
		expect(vehicle.querySelectorAll(".spycraft-ammo-band__head")).toHaveLength(4);
		expect(vehicle.closest(".spycraft-record__box").querySelector("th.spycraft-grid-table__title")).toBeTruthy();
		const installed = find(weapons, `tbody[data-item-id="${gun.id}"]`);
		expect(installed.querySelectorAll("tr:first-child > td")).toHaveLength(6);
		expect(installed.querySelectorAll(".spycraft-ammo-band__head")).toHaveLength(6);
		expect(installed.querySelector(".spycraft-ammo__shots input[data-item-field='system.shots']")).toBeTruthy();
		const loose = find(weapons, `tbody[data-item-id="${mount.id}"]`);
		expect(loose.querySelector(".spycraft-weapon__name .spycraft-muted")?.textContent, "the loose weapon marked")
			.toBe(game.i18n.localize("spycraft.agent.notInstalled"));
		expect(weapons.querySelector(".spycraft-placeholder"), "no placeholder with weapons").toBe(null);
		expectClean(back, "the Back with vehicles");
	});

	it("tallies the action dice spent, and draws the attribute table plain", async () => {
		const actor = await classicAgent(BUY);
		await actor.update({ "system.actionDice.value": 4 });
		const sheet = await renderSheet(actor);
		const front = () => find(sheet, ".tab[data-tab=front]");
		// No zebra stripes, and "Attribute name" centered over the chips.
		const rows = front().querySelectorAll(".spycraft-attribute-table tbody tr");
		for (const row of rows) expect(getComputedStyle(row).backgroundColor, "a plain row").toBe("rgba(0, 0, 0, 0)");
		expect(getComputedStyle(find(front(), ".spycraft-attribute-table thead th")).textAlign).toBe("center");
		const [score, modifier] = [...rows[0].querySelectorAll(".spycraft-attribute-table__temp .spycraft-box")].map((box) => box.getBoundingClientRect());
		expect(Math.round(modifier.left - score.right), "4px between the temp boxes").toBe(4);
		for (const row of rows) {
			const cells = [...row.querySelectorAll("td.spycraft-attribute-table__temp")].map((cell) => cell.getBoundingClientRect());
			const boxes = [...row.querySelectorAll("td.spycraft-attribute-table__temp .spycraft-box")].map((element) => element.getBoundingClientRect());
			expect(Math.round(boxes[0].left - cells[0].left), "the band 5px left of the boxes").toBe(5);
			expect(Math.round(cells[1].right - boxes[1].right), "the band 5px right of the boxes").toBe(5);
			const [scoreBox, modBox] = [...row.querySelectorAll("td:not(.spycraft-attribute-table__temp) .spycraft-box")].map((element) => element.getBoundingClientRect());
			expect(Math.round(modBox.left - scoreBox.right), "2px between the score and modifier").toBe(2);
			expect(Math.round(cells[0].left - modBox.right), "10px from the modifier to the band").toBe(10);
		}
		// 2px between the rows' boxes, in and out of the band.
		for (const selector of ["td:not(.spycraft-attribute-table__temp) .spycraft-box", "td.spycraft-attribute-table__temp .spycraft-box"]) {
			const boxes = [...rows].map((row) => row.querySelector(selector).getBoundingClientRect());
			for (let index = 1; index < boxes.length; index++) {
				expect(Math.round(boxes[index].top - boxes[index - 1].bottom), `2px above row ${index + 1}'s ${selector}`).toBe(2);
			}
		}
		// The captions over the score and modifier clear of each other.
		const text = (th) => {
			const range = document.createRange();
			// The words themselves, not the caption's box-wide span.
			range.selectNodeContents(document.createTreeWalker(th, NodeFilter.SHOW_TEXT).nextNode());
			return range.getBoundingClientRect();
		};
		const [, attribute, tempScore, tempModifier, scoreHead, modifierHead] = [...front().querySelectorAll(".spycraft-attribute-table thead th")].map(text);
		const captions = [scoreHead, modifierHead, tempScore, tempModifier];
		for (let index = 1; index < captions.length; index++) {
			expect(captions[index].left, `caption ${index + 1} clear of caption ${index}`).toBeGreaterThan(captions[index - 1].right);
		}
		// "Attribute" centered over its two columns' boxes, and "Score" and "Mod" each over its own box (p501). "Mod" is
		// short (the type floor, C4), so the two words no longer span the columns: the boxes do.
		const middle = ({ left, right }) => (left + right) / 2;
		const [scoreBox, modifierBox] = [...rows[0].querySelectorAll("td:not(.spycraft-attribute-table__temp) .spycraft-box")].map((box) => box.getBoundingClientRect());
		expect(Math.abs(middle(attribute) - (scoreBox.left + modifierBox.right) / 2), "Attribute centered over the score and modifier").toBeLessThan(1.5);
		expect(Math.abs(middle(scoreHead) - middle(scoreBox)), "Score centered over its box").toBeLessThan(1.5);
		expect(Math.abs(middle(modifierHead) - middle(modifierBox)), "Modifier centered over its box").toBeLessThan(1.5);
		expect(Math.abs(attribute.top - tempScore.top), "Attribute on the Temp captions' first line").toBeLessThan(1.5);
		expect(Math.abs(scoreHead.bottom - tempScore.bottom), "Score on their second line").toBeLessThan(1.5);
		const temp = (row) => [row.querySelector("td.spycraft-attribute-table__temp"), row.querySelector("td.spycraft-attribute-table__temp .spycraft-box")]
			.map((element) => element.getBoundingClientRect());
		const [top, topBox] = temp(rows[0]);
		const [bottom, bottomBox] = temp(rows[rows.length - 1]);
		expect(Math.round(topBox.top - top.top), "the band 5px above the boxes").toBe(5);
		expect(Math.round(bottom.bottom - bottomBox.bottom), "the band 5px below the boxes").toBe(5);
		expect(getComputedStyle(rows[0].querySelector("td.spycraft-attribute-table__temp")).backgroundColor, "the record sheet's grey").toBe("rgb(147, 149, 152)");
		// Typing the dice spent takes them from the pool (p501).
		change(find(front(), "input[name='system.actionDice.spent']"), 3);
		await waitFor(() => actor.system.actionDice.spent === 3, { message: "the dice spent" });
		expect(actor.system.actionDice.value, "the pool").toBe(1);
		change(find(front(), "input[name='system.actionDice.spent']"), 9);
		await waitFor(() => actor.system.actionDice.spent === 4, { message: "no more spent than the pool held" });
		// With the pool empty there's nothing to save, and the box goes back to what was kept.
		change(find(front(), "input[name='system.actionDice.spent']"), 9);
		await waitFor(() => find(front(), "input[name='system.actionDice.spent']").value === "4", { message: "the box redrawn" });
		expect(actor.system.actionDice.value).toBe(0);
		// Closed, so the next sheet opens where the layout test expects it.
		await sheet.close();
	});

	it("lays out the statistics as the record sheet does, each row level across its columns", async () => {
		const actor = await classicAgent(BUY);
		const sheet = await renderSheet(actor);
		const tab = find(sheet, ".tab[data-tab=front]");
		const area = (name) => find(sheet, `.tab[data-tab=front] .spycraft-record__${name}`);
		const rect = (element) => element.getBoundingClientRect();
		const total = (name) => rect(area(name).querySelector(".spycraft-box"));
		const round = ({ left, right, top, bottom }) => [left, right, top, bottom].map(Math.round);
		const layout = JSON.stringify(Object.fromEntries(["attributes", "health", "defense", "knowledge", "dice"]
			.map((name) => [name, round(rect(area(name)))]).concat([["tab", round(rect(tab))]])));
		expect(area("dice").querySelector("input[name='system.actionDice.spent']")).toBeTruthy();
		// The attributes, then health, Defense and Initiative, then the checks and action dice at the right.
		expect(rect(area("health")).left, `beside the attributes ${layout}`).toBeGreaterThan(rect(area("attributes")).right);
		expect(rect(area("knowledge")).left, `beside the middle column ${layout}`).toBeGreaterThan(rect(area("defense")).right);
		expect(rect(area("knowledge")).right, `at the right ${layout}`).toBeGreaterThan(rect(tab).right - 40);
		// Vitality over Wounds and Subdual over Stress, close together, their columns captioned once (p501).
		const current = (track) => rect(area("health").querySelector(`input[name^='system.${track}']`));
		expect(area("health").querySelectorAll(".spycraft-cell__caption").length, "Total, Current, Threshold, Current").toBe(4);
		expect(current("wounds").top - current("vitality").bottom, `Wounds close under Vitality ${layout}`).toBeLessThan(8);
		expect(Math.round(current("stress").top), "Stress level with Wounds").toBe(Math.round(current("wounds").top));
		expect(Math.round(current("subdual").top), "Subdual level with Vitality").toBe(Math.round(current("vitality").top));
		// Vitality level with STR and Initiative with the action dice (p501).
		const str = rect(area("attributes").querySelector("tbody .spycraft-chip"));
		expect(Math.abs(rect(area("health").querySelector(".spycraft-chip")).top - str.top), `Vitality level with STR ${layout}`).toBeLessThan(1);
		expect(Math.abs(total("initiative").bottom - total("dice").bottom), `initiative level with the dice ${layout}`).toBeLessThan(2);
		// Defense and the Gear check level with INT, Initiative and the action dice with CHA.
		const attribute = (index) => rect(area("attributes").querySelectorAll("tbody .spycraft-chip")[index]);
		const [int, cha] = [attribute(3), attribute(5)];
		for (const [name, row, label] of [["defense", int, "INT"], ["gear", int, "INT"], ["initiative", cha, "CHA"], ["dice", cha, "CHA"]]) {
			for (const [part, box] of [["chip", rect(area(name).querySelector(".spycraft-chip"))], ["total", total(name)]]) {
				expect(Math.abs(box.top - row.top), `${name}'s ${part} level with ${label} ${layout}`).toBeLessThan(1);
				expect(Math.abs(box.bottom - row.bottom), `${name}'s ${part} as tall as ${label}'s ${layout}`).toBeLessThan(1);
			}
		}
		// The Knowledge and Request checks clear of each other and of the Gear check's captions.
		expect(rect(area("request")).top, `Request under Knowledge ${layout}`).toBeGreaterThan(rect(area("knowledge")).bottom);
		expect(rect(area("gear")).top, `Gear under Request ${layout}`).toBeGreaterThan(rect(area("request")).bottom);
		// Defense's boxes clear of Initiative's captions, and Wounds of Defense's.
		expect(total("defense").bottom, "Defense clear of Initiative").toBeLessThan(rect(area("initiative").querySelector(".spycraft-cell__caption")).top);
		expect(rect(area("health")).bottom, "Wounds clear of Defense").toBeLessThan(rect(area("defense").querySelector(".spycraft-cell__caption")).top);
		const last = [...tab.querySelectorAll(".spycraft-record__top :is(button, .spycraft-box)")].map((element) => rect(element).right);
		expect(Math.max(...last), `inside the tab ${layout}`).toBeLessThan(rect(tab).right + 1);
		// The three columns stay side by side for as long as they fit.
		const rightmost = () => Math.max(...[...tab.querySelectorAll(".spycraft-record__top :is(button, .spycraft-box)")].map((element) => rect(element).right));
		await sheet.setPosition({ width: 995 });
		await waitFor(() => rect(area("knowledge")).left > rect(area("defense")).right, { message: "the checks still beside the rest at 995px" });
		expect(rightmost(), "still inside the tab at 995px").toBeLessThan(rect(tab).right + 1);
		// And the weapons beside the saves, each tab's title on one line.
		const weaponsBox = () => rect(find(sheet, ".tab[data-tab=front] .spycraft-weapons"));
		expect(area("narrowSide").checkVisibility(), "the copy under the attributes hidden at 995px").toBe(false);
		expect(weaponsBox().left, "weapons beside the saves at 995px").toBeGreaterThan(rect(area("side")).right);
		expect(weaponsBox().right, "weapons inside the tab at 995px").toBeLessThan(rect(tab).right + 1);
		const [primaryTitle, secondaryTitle] = [...tab.querySelectorAll(".spycraft-weapons .spycraft-grid-table__title")].map(rect);
		expect(Math.round(secondaryTitle.height), "Secondary Weapon on one line at 995px").toBe(Math.round(primaryTitle.height));
		// Too narrow for three columns, the checks go under the rest.
		await sheet.setPosition({ width: 960 });
		await waitFor(() => rect(area("knowledge")).top > rect(area("initiative")).bottom, { message: "the checks under the rest" });
		expect(Math.max(...[...tab.querySelectorAll(".spycraft-record__top :is(button, .spycraft-box)")].map((element) => rect(element).right)), "still inside the tab")
			.toBeLessThan(rect(tab).right + 1);
		// And the saves over the base attacks go up under the attributes, beside the checks, and the weapons and
		// armor take the whole width under them.
		expect(area("side").checkVisibility(), "the saves and attacks shown once").toBe(false);
		const [saves, attacks] = [...area("narrowSide").querySelectorAll(".spycraft-sums--table")].map(rect);
		expect(Math.round(saves.left), "saves under the attributes").toBe(Math.round(rect(area("attributes")).left));
		expect(saves.top - rect(area("attributes")).bottom, "directly under them").toBeLessThan(20);
		expect(saves.top, "beside the checks").toBeLessThan(rect(area("knowledge")).bottom);
		// The two columns spread across the tab, Defense's row out to its right edge.
		const defenseEnd = rect([...area("defense").querySelectorAll(".spycraft-box")].at(-1)).right;
		expect(defenseEnd, "the right column at the tab's right").toBeGreaterThan(rect(tab).right - 40);
		expect(Math.round(attacks.left), "attacks under the saves").toBe(Math.round(saves.left));
		expect(attacks.top - saves.bottom, "directly under them").toBeLessThan(20);
		expect(attacks.top, "beside the checks").toBeLessThan(rect(area("dice")).bottom);
		expect(rect(find(sheet, ".tab[data-tab=front] .spycraft-weapons")).top, "weapons under them").toBeGreaterThan(attacks.bottom);
		expect(rect(find(sheet, ".tab[data-tab=front] .spycraft-weapons")).left - rect(tab).left, "weapons the whole width").toBeLessThan(20);
		expect(rect(find(sheet, ".tab[data-tab=front] .spycraft-weapons")).right, "weapons inside the tab").toBeLessThan(rect(tab).right + 1);
		expectClean(tab, "the Front");
	});

	it("draws every statistic's box square but the attribute scores, as the record sheet does", async () => {
		const actor = await classicAgent(BUY);
		const sheet = await renderSheet(actor);
		const tab = find(sheet, ".tab[data-tab=front]");
		const scores = [...tab.querySelectorAll(".spycraft-box--score")];
		expect(scores.length, "six attribute scores").toBe(6);
		for (const box of scores) expect(box.offsetWidth, "a score wider than tall").toBeGreaterThan(box.offsetHeight + 4);
		// The point buy's inputs aren't on the record sheet, and keep their own size; the action dice row's hidden
		// spacer only holds its column open.
		const squares = [...tab.querySelectorAll(".spycraft-record__top .spycraft-box:not(.spycraft-box--score), .spycraft-record__body .spycraft-sums--table .spycraft-box")]
			.filter((box) => !box.closest(".spycraft-point-buy") && box.checkVisibility({ visibilityProperty: true }));
		expect(squares.length, "the modifiers, health, Defense, Initiative, checks, action dice, saves and attacks").toBe(75);
		for (const box of squares) {
			const label = `${box.closest("[class*=spycraft-record__], .spycraft-sums--table")?.className} ${box.outerHTML.slice(0, 60)}`;
			expect(Math.abs(box.offsetWidth - box.offsetHeight), `square: ${label}`).toBeLessThan(1);
		}
		// The widest values an agent reaches still fit.
		for (const box of squares.filter((element) => element.matches("span"))) {
			const before = box.textContent;
			for (const value of ["+23", "−10", "188", "d12"]) {
				box.textContent = value;
				expect(box.scrollWidth, `${value} fits`).toBeLessThan(box.clientWidth + 1);
			}
			box.textContent = before;
		}
		for (const input of squares.filter((element) => element.matches("input"))) {
			input.value = "188";
			expect(input.scrollWidth, `188 fits ${input.name}`).toBeLessThan(input.clientWidth + 1);
		}
		await sheet.render();
		expectClean(find(sheet, ".tab[data-tab=front]"), "the Front");
	});

	it("captions the saves and attacks once, over their columns", async () => {
		const actor = await classicAgent(BUY);
		const sheet = await renderSheet(actor);
		// The saves' copy under the attributes is hidden at this width.
		const tables = [...sheet.element.querySelectorAll(".tab[data-tab=front] .spycraft-sums--table")].filter((table) => table.checkVisibility());
		expect(tables.length, "saves and attacks").toBe(2);
		// Saves over base attacks, as narrow as they go, the weapons over the armor beside them (p501).
		const [saves, attacks] = [...tables].map((table) => table.getBoundingClientRect());
		const [weapons, armor] = [".spycraft-weapons", ".spycraft-armor"].map((selector) => find(sheet, `.tab[data-tab=front] ${selector}`).closest(".spycraft-record__box").getBoundingClientRect());
		expect(attacks.top, "attacks under saves").toBeGreaterThan(saves.bottom - 1);
		expect(Math.round(attacks.left)).toBe(Math.round(saves.left));
		expect(weapons.left, "weapons beside the saves").toBeGreaterThan(saves.right);
		expect(Math.round(weapons.top), "level with the saves").toBe(Math.round(saves.top));
		expect(armor.top, "armor under the weapons").toBeGreaterThan(weapons.bottom - 1);
		expect(weapons.width / saves.width, "two thirds beside one").toBeGreaterThan(1.8);
		for (const table of tables) {
			const last = [...table.querySelectorAll(".spycraft-box")].at(-1).getBoundingClientRect();
			expect(last.right, "the rows fit their third of the tab").toBeLessThan(table.getBoundingClientRect().right + 1);
			const rows = table.querySelectorAll(".spycraft-sum:not(.spycraft-sum--head)");
			expect(rows.length, "three saves or attacks").toBe(3);
			expect(table.querySelectorAll(".spycraft-sum:not(.spycraft-sum--head) .spycraft-cell__caption").length, "no captions in the rows").toBe(0);
			// Each caption sits over its column's boxes.
			const captions = [...table.querySelectorAll(".spycraft-sum--head .spycraft-cell__caption")];
			expect(captions.length).toBe(4);
			const centre = (element) => { const box = element.getBoundingClientRect(); return box.left + box.width / 2; };
			for (const row of rows) {
				const boxes = [...row.querySelectorAll(".spycraft-box")];
				boxes.forEach((box, index) => expect(Math.abs(centre(box) - centre(captions[index])), `column ${index}`).toBeLessThan(2));
				// The captions wrap rather than spread the boxes apart.
				boxes.forEach((box, index) => expect(captions[index].getBoundingClientRect().width, `caption ${index} about as wide as its box`).toBeLessThan(box.getBoundingClientRect().width + 6));
			}
		}
		expectClean(find(sheet, ".tab[data-tab=front]"), "the Front");
	});

	it("shows the record sheet's logo in the header once the importer has drawn it", async () => {
		const actor = await classicAgent();
		const sheet = await renderSheet(actor);
		expect(sheet.element.querySelector(".spycraft-header__logo"), "no logo before an import").toBeFalsy();
		expect(find(sheet, ".spycraft-lines--record").classList.contains("spycraft-lines--logo")).toBe(false);
		// Any picture stands in for the drawn logo; the open sheet redraws when the setting changes.
		await redraw(sheet, () => setSetting("recordLogo", IMPORT_MACRO_IMG));
		expect(find(sheet, ".spycraft-header__logo").getAttribute("src")).toBe(IMPORT_MACRO_IMG);
		expect(find(sheet, ".spycraft-lines--record").classList.contains("spycraft-lines--logo")).toBe(true);
	});

	it("fills the Primary and Secondary Weapon boxes, and leaves any others off the Front", async () => {
		const actor = await classicAgent();
		await giveItems(actor, "weapons", ["Beretta 92, 9mm P", "Glock 17, 9mm P", "FN Browning High-Power, 9mm P"]);
		const sheet = await renderSheet(actor);
		await openTab(sheet, "front");
		const slot = (key) => find(sheet, `.spycraft-weapons--${key} tbody.spycraft-weapon`).dataset.itemId;
		// Nothing chosen: the first two weapons in sheet order, and the third nowhere on the Front.
		const [first, second, third] = weaponsOf(actor);
		const front = () => find(sheet, ".tab[data-tab=front]");
		expect(slot("primary"), "first weapon is primary").toBe(first.id);
		expect(slot("secondary"), "second weapon is secondary").toBe(second.id);
		expect(front().querySelector(`tbody[data-item-id="${third.id}"]`), "third weapon off the Front").toBeFalsy();
		// Each box has the book's two ammo slots: Ammo Type, Ammo Special and Shots twice.
		expect(find(sheet, ".spycraft-weapons--primary").querySelectorAll(".spycraft-ammo-band__head").length).toBe(6);
		expect(find(sheet, ".spycraft-weapons--primary .spycraft-ammo__shots input[data-item-field='system.shots']")).toBeTruthy();
		// The Size/Hands code is spelled out on hover.
		const sizeHands = [...find(sheet, ".spycraft-weapons--primary tbody.spycraft-weapon tr").cells].find((cell) => cell.textContent === "D/1h");
		expect(sizeHands?.dataset.tooltip, "Size/Hands tooltip").toBe("Diminutive, 1-handed");
		// The armor box sits under both weapon boxes.
		const armor = find(sheet, ".spycraft-armor").getBoundingClientRect();
		expect(armor.top, "armor under the secondary weapon").toBeGreaterThan(find(sheet, ".spycraft-weapons--secondary").getBoundingClientRect().bottom - 1);

		// Swapping the third weapon in as primary takes the first off the Front.
		await redraw(sheet, () => change(find(sheet, "select[name='system.gear.primaryWeapon']"), third.id));
		expect(actor.system.gear.primaryWeapon).toBe(third.id);
		expect(slot("primary"), "chosen primary").toBe(third.id);
		expect(slot("secondary"), "secondary kept").toBe(second.id);
		expect(front().querySelector(`tbody[data-item-id="${first.id}"]`), "first weapon off the Front").toBeFalsy();

		// A chosen weapon that's gone gives its box back to the next in order.
		await third.delete();
		await waitFor(() => sheet.element.querySelector(`.spycraft-weapons--primary tbody[data-item-id="${first.id}"]`), { message: "the first weapon back in the primary box" });
	});

	it("draws the record sheet's ink banners, and its blank Subplot cells and contact blocks", async () => {
		const actor = await classicAgent();
		await actor.createEmbeddedDocuments("Item", [
			{ name: "Smoke double", type: "subplot", system: { kind: "mistakenIdentity" } },
			{ name: "Smoke second", type: "subplot", system: { kind: "amnesia" } }
		]);
		const sheet = await renderSheet(actor);
		const ink = (heading) => getComputedStyle(heading).backgroundColor !== "rgba(0, 0, 0, 0)";
		expect(ink(find(sheet, ".tab[data-tab=front] .spycraft-panel > .spycraft-heading")), "an ink banner on the Front").toBe(true);
		const back = await openTab(sheet, "back");
		// Two Subplots still fill the record sheet's three rows of two cells (p502), the rest drawn blank, each with its
		// Completed box in a cell of its own.
		expect(back.querySelectorAll(".spycraft-subplots tbody tr")).toHaveLength(3);
		expect(back.querySelectorAll(".spycraft-subplots__item")).toHaveLength(6);
		expect(back.querySelectorAll("td.spycraft-subplots__done")).toHaveLength(6);
		expect(back.querySelectorAll(".spycraft-subplots__item--blank")).toHaveLength(4);
		// Contact #1–#3, drawn blank without contacts.
		expect(back.querySelectorAll(".spycraft-contact--blank")).toHaveLength(3);
		expectClean(back, "the Back");

		stage("the picks window, styled as the Back");
		await click(sheet, "[data-action=openGearPicks]");
		const picks = await waitFor(() => Object.values(actor.apps).find((app) => app.constructor.name === "GearPicksApp" && app.rendered),
			{ message: "the picks window" });
		expect(picks.element.classList.contains("spycraft-agent-classic"), "the Classic sheet's class").toBe(true);
		expect(ink(find(picks, ".spycraft-panel > .spycraft-heading")), "an ink banner in the window").toBe(true);
		await picks.close();
	});

	it("sets Drive's focuses out under Ground, Air and Water, and still ticks them", async () => {
		const actor = await classicAgent();
		const sheet = await renderSheet(actor);
		const list = () => find(sheet, "input[data-toggle-set='system.skills.drive.focuses']").closest(".spycraft-focus-list");
		const captions = [...list().querySelectorAll(".spycraft-focus-kind")];
		expect(captions.map((caption) => caption.textContent.trim()), "Drive's kinds").toEqual(["Ground", "Air", "Water"]);
		const rows = [...list().querySelectorAll(".spycraft-focus-row--indented")];
		expect(rows, "the indented rows").toHaveLength(12);
		// The Air caption comes just before Personal Aircraft's row, and the rows sit right of the caption's words.
		const aircraft = find(list(), "input[value='Personal Aircraft']").closest(".spycraft-focus-row");
		expect(aircraft.previousElementSibling, "the Air caption over its first row").toBe(captions[1]);
		expect(aircraft.getBoundingClientRect().left > captions[1].getBoundingClientRect().left, "the row indented").toBe(true);

		await redraw(sheet, () => change(find(list(), "input[value='Personal Aircraft']"), true));
		expect(actor.system.skills.drive.focuses.has("Personal Aircraft"), "the focus ticked").toBe(true);
	});

	it("adds a Profession under the list with the button there, and removes it with its cross", async () => {
		const actor = await classicAgent();
		const sheet = await renderSheet(actor);
		const group = () => find(sheet, "[data-action=addFocus][data-skill=profession]").closest(".spycraft-focus-group");
		// No tag box over the list, as the record sheet has none (p501).
		expect(group().querySelector("string-tags"), "no tag box").toBe(null);
		expect(group().querySelector(".spycraft-focus-row"), "no rows before a Profession").toBe(null);

		stage("add");
		fillNext({ text: "Smoke courier" });
		await click(sheet, "[data-action=addFocus][data-skill=profession]");
		await waitFor(() => actor.system.skills.profession.focuses.has("Smoke courier"), { message: "the Profession added" });
		const name = await waitFor(() => group().querySelector(".spycraft-focus-row:not(.spycraft-focus-row--head) .spycraft-focus-row__name"), { message: "its row" });
		expect(name.textContent.trim()).toBe("Smoke courier");
		// The button stays under the last row.
		expect(group().lastElementChild.dataset.action, "the button last").toBe("addFocus");
		expectClean(group(), "the Profession group");

		stage("remove");
		await redraw(sheet, () => change(find(sheet, "input[data-forte-toggle=profession]"), true));
		expect(actor.system.skills.profession.fortes).toHaveLength(1);
		await click(sheet, "[data-action=deleteFocus][data-focus='Smoke courier']");
		await waitFor(() => actor.system.skills.profession.focuses.size === 0, { message: "the Profession removed" });
		expect(actor.system.skills.profession.fortes, "its forte with it").toHaveLength(0);
	});

	it("lists only the conditions held, and adds another from a window picked with the button under them", async () => {
		const actor = await classicAgent();
		const sheet = await renderSheet(actor);
		const box = () => find(sheet, ".spycraft-focus-conditions");
		const shown = () => [...box().querySelectorAll("li[data-condition-label]:not([hidden]) [data-condition]")].map((button) => button.dataset.condition);
		expect(box().querySelector("input[type=search]"), "no search box on the sheet").toBe(null);
		expect(shown(), "none held, none listed").toEqual([]);

		stage("pick");
		let seen = {};
		answerDialog((dialog, element) => {
			seen = { classes: [...dialog.element.classList], options: element.querySelectorAll("[data-pick]").length };
			const search = find(element, "input[type=search]");
			search.value = "fatig";
			search.dispatchEvent(new Event("input", { bubbles: true }));
			seen.matches = [...element.querySelectorAll("li:not([hidden]) [data-pick]")].map((button) => button.dataset.pick);
			find(element, "[data-pick=fatigued]").click();
		});
		await click(sheet, "[data-action=addCondition]");
		await waitFor(() => actor.statuses.has("fatigued"), { message: "fatigued given" });
		expect(seen.classes, "styled as the system's dialogs").toContain("spycraft-dialog");
		expect(seen.options, "every condition to pick from").toBeGreaterThan(10);
		expect(seen.matches).toEqual(["fatigued"]);
		await waitFor(() => shown().includes("fatigued"), { message: "fatigued listed" });
		expect(box().lastElementChild.dataset.action, "the button under the list").toBe("addCondition");

		stage("remove");
		await click(sheet, "[data-action=toggleCondition][data-condition=fatigued]");
		await waitFor(() => !actor.statuses.has("fatigued"), { message: "fatigued taken off" });
		await waitFor(() => shown().length === 0, { message: "the list empty again" });
		expectClean(box(), "the conditions");
	});

	// The harness runs the suite with the setting at "modern", so each test puts it back.
	it("opens agents in the style this browser picks, and switches open sheets", async () => {
		const agent = await makeActor("agent");
		try {
			stage("classic");
			await setSetting("agentSheet", "classic");
			const classic = await renderSheet(agent);
			expect(classic.constructor.name, "the sheet with Classic picked").toBe("ClassicAgentSheet");

			stage("modern");
			await setSetting("agentSheet", "modern");
			const modern = await waitFor(() => agent.sheet?.rendered && agent.sheet.constructor.name === "ModernAgentSheet" && agent.sheet,
				{ message: "the open sheet reopened as Modern" });
			expect(classic.rendered, "the Classic sheet closed").toBe(false);
			await modern.close();

			stage("an agent's own sheet wins");
			const own = await makeActor("agent", { flags: { core: { sheetClass: `${SYSTEM_ID}.ClassicAgentSheet` } } });
			expect((await renderSheet(own)).constructor.name, "the agent's own pick").toBe("ClassicAgentSheet");
		} finally {
			await setSetting("agentSheet", "modern");
		}
	});

	it("switching the style reopens only the sheets open now, not those closed earlier (F-012)", async () => {
		const closed = await makeActor("agent", { name: "Smoke Closed Earlier" });
		const open = await makeActor("agent", { name: "Smoke Open Now" });
		try {
			await setSetting("agentSheet", "modern");
			await (await renderSheet(closed)).close();
			await renderSheet(open);
			await setSetting("agentSheet", "classic");
			await waitFor(() => open.sheet?.rendered && open.sheet.constructor.name === "ClassicAgentSheet", { message: "the open sheet in Classic" });
			await pause(300);
			const drawn = [...foundry.applications.instances.values()].filter((app) => app.rendered && app.document === closed);
			expect(drawn, "the sheet closed earlier stays closed").toEqual([]);
			await open.sheet.close();
		} finally {
			await setSetting("agentSheet", "modern");
		}
	});

	it("opens the agent file by default, and Classic in a world that made it the default (M207)", async () => {
		const agent = await makeActor("agent");
		try {
			stage("no pick in this browser");
			await setSetting("agentSheet", "");
			expect((await renderSheet(agent)).constructor.name, "the registered default").toBe("ModernAgentSheet");
			await agent.sheet.close();

			stage("both can be picked and made the default");
			const { sheetClasses, defaultClasses } = foundry.applications.apps.DocumentSheetConfig.getSheetClassesForSubType("Actor", "agent");
			const both = [`${SYSTEM_ID}.ClassicAgentSheet`, `${SYSTEM_ID}.ModernAgentSheet`];
			expect(Object.keys(sheetClasses).sort(), "Configure Sheet's choices").toEqual(both);
			expect(Object.keys(defaultClasses).sort(), "the world default's choices").toEqual(both);
			expect(game.settings.settings.get(`${SYSTEM_ID}.agentSheet`).config, "the setting in Configure Settings").toBe(true);

			stage("a world that made Classic its default");
			await withDefaultSheet("agent", `${SYSTEM_ID}.ClassicAgentSheet`, async () => {
				await setSetting("agentSheet", "modern");
				await setSetting("agentSheet", "");
				expect((await renderSheet(agent)).constructor.name, "the world's default").toBe("ClassicAgentSheet");
			});
		} finally {
			await setSetting("agentSheet", "modern");
		}
	});

	it("offers Level up on the Front once the XP is there, and it opens the builder's level mode (p15, p29)", async () => {
		const agent = await classicAgent();
		const [soldier] = await giveItems(agent, "classes", "Soldier");
		// Career Level 2 takes 3,000 XP.
		await agent.update({ "system.advancement": [{ class: soldier.id, vitality: 6, attribute: "" }], "system.xp": 3000 });
		expect(AgentBuilder.levelRefusal(agent), "nothing stops the level").toBe(null);
		const sheet = await renderSheet(agent);
		const front = find(sheet, ".tab[data-tab=front]");
		const button = find(front, ".spycraft-agent-top [data-action=levelUp]");
		expect(shown(button), "Level up on the Front").toBe(true);
		expect(button.disabled).toBe(false);
		expect(button.textContent.trim()).toBe(game.i18n.format("spycraft.builder.levelUp", { level: 2 }));
		expectClean(front, "the Front with Level up");
		await click(front, ".spycraft-agent-top [data-action=levelUp]");
		const builder = await waitFor(() => foundry.applications.instances.get(windowId(agent, "level"))?.rendered
			&& foundry.applications.instances.get(windowId(agent, "level")), { message: "the level window" });
		expect(builder.preview.system.careerLevel).toBe(2);
		await builder.close();
	});
});
