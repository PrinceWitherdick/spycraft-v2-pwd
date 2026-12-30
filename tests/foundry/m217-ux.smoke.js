/**
 * M217: the user-experience fixes that only show in a drawn window or card: what's being typed kept over a redraw, a
 * searchable list, the hits' damage cards folding under their reports, a group's hits applied at once, the guide's button
 * in title bars, the welcome cards, and finding gear and feats from the sheet. Their layout is measured here too, so a new
 * piece of markup is never left out of the audit.
 */
import { answerDialog, describe, expect, importFromPack, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { SLOW, attackFromSheet, agentWithGear, cardWith, change, clickCard, everyDie, flagOf, frames, newMessage, redraw, rendered, setEditMode, viewScene, withDice, linked, tokenOf } from "./helpers.js";
import { auditLayout } from "./layout-audit.js";
import { postWelcome } from "../../module/chat/welcome-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";

/** Nothing off-centre in an element. */
function level(element, where) {
	expect(auditLayout(element).map((finding) => `${where}: ${finding.path} ${finding.kind ?? ""}`), where).toEqual([]);
}

describe("m217 user experience", () => {
	it("keeps what's being typed on a sheet when something else redraws it", async () => {
		const actor = await makeActor("agent");
		const sheet = await renderSheet(actor);
		await setEditMode(sheet, true);
		const name = sheet.element.querySelector("input[name=name]");
		name.focus();
		name.value = "Half a na";
		await redraw(sheet, () => sheet.render());
		const after = sheet.element.querySelector("input[name=name]");
		expect(after.value, "the words typed").toBe("Half a na");
		expect(document.activeElement, "the field keeps the keyboard").toBe(after);
	}, SLOW);

	it("finds a check by typing in Request a Roll", async () => {
		const { RollRequestApp } = await import("../../module/apps/RollRequestApp.js");
		const app = await RollRequestApp.open();
		const combo = await waitFor(() => app.element.querySelector(".spycraft-search-select"), { message: "the searchable list" });
		const field = combo.querySelector("input");
		const select = combo.querySelector("select");
		const before = select.value;
		field.focus();
		field.value = "acro jump";
		field.dispatchEvent(new Event("input", { bubbles: true }));
		field.dispatchEvent(new Event("change", { bubbles: true }));
		expect(select.value, "another check chosen").not.toBe(before);
		expect(select.selectedOptions[0].textContent.toLowerCase()).toContain("jump");
		await frames();
		level(app.element, "Request a Roll");
		await app.close({ animate: false });
	}, SLOW);

	it("folds a hit's damage card once it's applied, and opens it again from the report", async () => {
		const agent = await agentWithGear();
		const thug = await importFromPack("npcs", "Thug");
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: thug, x: 8, y: 5 }]);
		await waitFor(() => tokenOf(thug)?.targetArrows, { message: "the target drawn" });
		tokenOf(thug).setTarget(true, { releaseOthers: true });
		const attack = await withDice(everyDie(18), () => attackFromSheet(agent, "Glock 17, 9mm P"));
		let count = game.messages.size;
		await clickCard(attack, "[data-check-action=damage]");
		const damage = await newMessage(count, (message) => flagOf(message, "damage"), "the damage card");
		count = game.messages.size;
		await clickCard(damage, "[data-damage-action=apply]");
		const report = await newMessage(count, (message) => flagOf(message, "hitUndo"), "the hit's report");
		const card = () => document.querySelector(`#chat [data-message-id="${damage.id}"]`);
		await waitFor(() => /folded/.test(card().className), { message: "the damage card folded" });
		const drawn = await rendered(report, (element) => element.querySelector("[data-hit-card]"));
		drawn.querySelector("[data-hit-card]").click();
		await waitFor(() => !/folded/.test(card().className), { message: "the damage card opened out" });
	}, SLOW);

	it("puts the guide's button in the title bars", async () => {
		const agent = await makeActor("agent");
		const sheet = await renderSheet(agent);
		const button = () => sheet.element.querySelectorAll(".window-header .spycraft-guide-button");
		expect(button().length, "one on the agent's sheet").toBe(1);
		await redraw(sheet, () => sheet.render());
		expect(button().length, "still one once redrawn").toBe(1);
		button()[0].click();
		const page = await waitFor(() => [...foundry.applications.instances.values()].find((app) => app !== sheet && app.rendered && /JournalEntry/.test(app.document?.documentName ?? "")), { message: "the guide" });
		await page.close({ animate: false });
	}, SLOW);

	it("draws the welcome card's first steps and buttons", async () => {
		const message = await postWelcome();
		const card = await rendered(message, (element) => element.querySelector("[data-welcome-action=guide]"));
		expect(card.querySelectorAll(".spycraft-welcome__steps > li").length).toBe(5);
		expect([...card.querySelectorAll("[data-welcome-action]")].map((button) => button.dataset.welcomeAction)).toEqual(["campaign", "import", "guide", "tutorial", "modules"]);
		await frames();
		level(card, "the welcome card");
	});

	it("finds a feat by name in the feat tree window, in whichever tree it's in", async () => {
		const { FeatTreeApp } = await import("../../module/apps/FeatTreeApp.js");
		const app = await FeatTreeApp.open({ actor: null, tree: "style" });
		const select = await waitFor(() => app.element.querySelector("select[data-find-feat]"), { message: "Find a feat" });
		const option = [...select.options].find((entry) => entry.textContent.trim() === "Weapon Focus");
		expect(option, "the feat listed").toBeTruthy();
		const uuid = option.value;
		change(select, uuid);
		await waitFor(() => app.selected === uuid && app.element.querySelector(`[data-feat-node][data-uuid="${uuid}"][aria-pressed=true]`), { message: "the feat selected in its tree" });
		await app.close({ animate: false });
	}, SLOW);

	it("opens the gear to choose from on the Gear tab, and measures the new buttons", async () => {
		const actor = await makeActor("agent");
		const sheet = await renderSheet(actor);
		const browse = sheet.element.querySelector("[data-action=browseGear]");
		expect(browse, "Browse gear, with the edit switch off").toBeTruthy();
		sheet.changeTab("gear", "primary");
		await frames();
		level(browse.parentElement, "the Gear tab's tools");
		browse.click();
		const catalog = await waitFor(() => [...foundry.applications.instances.values()].find((app) => app.id?.includes("catalog") && app.rendered), { message: "the list of gear" });
		await catalog.close({ animate: false });
	}, SLOW);

	it("asks before an NPC's new Talent takes the old one's place", async () => {
		const npc = await makeActor("npc", { ...linked });
		const pack = game.packs.get(`${SYSTEM_ID}.talents`);
		const [first, second] = (await pack.getDocuments()).slice(0, 2);
		const sheet = await renderSheet(npc);
		await sheet._onDropItem(new DragEvent("drop"), first);
		answerDialog(() => "no");
		await sheet._onDropItem(new DragEvent("drop"), second);
		expect(npc.items.filter((item) => item.type === "talent").map((item) => item.name), "No keeps the old one").toEqual([first.name]);
		answerDialog(() => "yes");
		await sheet._onDropItem(new DragEvent("drop"), second);
		expect(npc.items.filter((item) => item.type === "talent").map((item) => item.name), "Yes replaces it").toEqual([second.name]);
	}, SLOW);

	it("takes back an awarded die", async () => {
		const { awardDie, gcDice, takeBackAward } = await import("../../module/actions/action-dice.js");
		const actor = await makeActor("agent");
		const before = { value: actor.system.actionDice.value, gc: gcDice() };
		await awardDie(actor);
		await takeBackAward(actor);
		expect({ value: actor.system.actionDice.value, gc: gcDice() }).toEqual(before);
		expect(actor.system.actionDice.awarded).toBe(0);
		await cardWith("taken back");
	});
});
