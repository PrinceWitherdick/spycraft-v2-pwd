/**
 * M161: starting and keeping conflicts. The new-conflict dialog's search, the type's own setup that the starting Lead
 * follows until the first reveal (which posts the "begins" card), "Same as the last", the quick tick, a quiet manhunt
 * whose cards only the GC sees until the Prey is told, a chase out of a fight with its strip in the combat tracker,
 * ended conflicts listed apart with Clear all, a group deleted together, and a slow round's next on the game clock.
 *
 * Written in a cloud session with no Foundry: not yet run (docs/ROADMAP.md, M161).
 */
import { conflictAction, getConflict, sideStrategies } from "../../module/actions/conflict.js";
import { ConflictTracker } from "../../module/apps/ConflictTracker.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, it, makeActor, renderSheet, stage, waitFor } from "./harness.js";
import { click, fill, loc, named, setSetting, setSides, setting, SLOW } from "./helpers.js";
import { PLAYER_ID, asPlayer } from "./player.js";

const TRACKER_ID = `${SYSTEM_ID}-conflicts`;

/** The tracker, open on a conflict, once the selector is drawn. */
async function tracker(id, selector = ".spycraft-conflict__stage") {
	await ConflictTracker.show(id);
	return waitFor(() => {
		const app = foundry.applications.instances.get(TRACKER_ID);
		return app?.rendered && app.selected === id && app.element?.querySelector(selector) ? app : null;
	}, { message: selector });
}

/** Each side picks the first Strategy open to it. */
async function pickBoth(id) {
	for (const side of ["a", "b"]) {
		const option = sideStrategies(getConflict(id), side).find((entry) => entry.met !== false);
		await conflictAction("pick", { id, side, strategy: option.strategy.key });
	}
	return waitFor(() => getConflict(id)?.picked?.a && getConflict(id)?.picked?.b, { message: "both picks" });
}

/** A conflict's cards. */
const cardsOf = (id) => game.messages.contents.filter((message) => message.flags?.[SYSTEM_ID]?.conflictCard?.id === id);

describe("m161-start", () => {
	it("the dialog's setup moves the Lead, and the begins card waits for the first reveal", async () => {
		const hunter = await makeActor("agent", { name: "M161 hunter" });
		const quarry = await makeActor("agent", { name: "M161 quarry" });

		stage("the search narrows the list; the setup shows for the type");
		answerDialog((_dialog, element) => {
			fill(element, { type: "manhunt", name: "M161 hunt", "setup.manhunt.radius": "country", "predator.label": "M161 Bureau" });
			expect(element.querySelector("[data-setup-type=manhunt]").hidden, "the manhunt's setup").toBe(false);
			expect(element.querySelector("[data-setup-type=chase]").hidden, "the chase's setup").toBe(true);
			// A manhunt's conditions (p384–385) stand under its fields, and no other type has any.
			expect(element.querySelector("[data-setup-type=manhunt] [data-start-condition]")?.textContent, "the manhunt's conditions").toMatch(/24 hours/);
			expect(element.querySelectorAll("[data-start-condition]").length, "only the manhunt's").toBe(1);
			expect(element.querySelector("[data-quiet]").hidden, "the quiet tick").toBe(false);
			const search = element.querySelector("[name=search]");
			search.value = "M161 hun";
			search.dispatchEvent(new Event("input"));
			const shown = [...element.querySelectorAll(".spycraft-new-conflict__candidates li:not([hidden])")].map((row) => row.dataset.name);
			expect(shown, "the search").toContain(hunter.name);
			expect(shown, "the search").not.toContain(quarry.name);
			setSides(element, { [hunter.name]: "predator", [quarry.name]: "prey" });
		});
		await ConflictTracker.startNew();
		const conflict = await named("M161 hunt");
		// A country-wide hunt starts at Lead 7 (Table 6.13).
		expect(conflict.lead, "the Lead from the dialog's radius").toBe(7);
		expect(cardsOf(conflict.id), "no begins card yet").toHaveLength(0);

		stage("the Lead follows the drawer's setup until the reveal");
		await conflictAction("patch", { id: conflict.id, path: "setup.radius", value: "neighborhood" });
		expect(getConflict(conflict.id).lead).toBe(4);
		const app = await tracker(conflict.id);
		expect(app.element.textContent).toContain(loc("spycraft.conflict.starting.leadFollows"));

		stage("the first reveal posts the begins card");
		await pickBoth(conflict.id);
		await conflictAction("reveal", { id: conflict.id });
		await waitFor(() => cardsOf(conflict.id).some((message) => message.content.includes(loc("spycraft.conflict.begins"))), { message: "the begins card" });
		await conflictAction("patch", { id: conflict.id, path: "setup.radius", value: "continent" });
		expect(getConflict(conflict.id).lead, "the Lead no longer follows").toBe(4);

		stage("the next dialog of the type offers the same labels and setup");
		answerDialog((_dialog, element) => {
			fill(element, { type: "manhunt" });
			const same = element.querySelector("[data-same-as-last]");
			expect(same.hidden, "Same as the last").toBe(false);
			same.click();
			expect(element.querySelector("[name='predator.label']").value).toBe("M161 Bureau");
			expect(element.querySelector("[name='setup.manhunt.radius']").value).toBe("country");
			fill(element, { name: "M161 same" });
			setSides(element, { [hunter.name]: "predator", [quarry.name]: "prey" });
		});
		await ConflictTracker.startNew();
		expect((await named("M161 same")).setup.radius, "the remembered radius").toBe("country");
	}, SLOW);

	it("a quiet manhunt shows only the GC its cards until the Prey is told", async () => {
		const hunter = await makeActor("agent", { name: "M161 quiet hunter" });
		const quarry = await makeActor("agent", { name: "M161 quiet quarry" });
		answerDialog((_dialog, element) => {
			fill(element, { type: "manhunt", name: "M161 quiet", quiet: true });
			setSides(element, { [hunter.name]: "predator", [quarry.name]: "prey" });
		});
		await ConflictTracker.startNew();
		const conflict = await named("M161 quiet");
		expect(conflict.quiet).toBe(true);
		await pickBoth(conflict.id);
		await conflictAction("reveal", { id: conflict.id });
		const cards = await waitFor(() => (cardsOf(conflict.id).length >= 2 ? cardsOf(conflict.id) : null), { message: "the GC's cards" });
		for (const card of cards) expect(card.whisper.length, "whispered to the GC").toBeGreaterThan(0);
		const app = await tracker(conflict.id, "[data-action=tellPrey]");
		await click(app, "[data-action=tellPrey]");
		await waitFor(() => getConflict(conflict.id)?.quiet === false, { message: "the Prey told" });
		const told = await waitFor(() => cardsOf(conflict.id).find((message) => message.content.includes(loc("spycraft.conflict.starting.toldPrey", { name: conflict.sides.b.label }))), { message: "the told card" });
		expect(told.whisper, "told to everyone").toHaveLength(0);
	}, SLOW);

	it("a chase out of a fight runs alongside it, with a strip in the combat tracker", async () => {
		const agent = await makeActor("agent", { name: "M161 driver" });
		const thug = await makeActor("npc", { name: "M161 thug" });
		const combat = await CONFIG.Combat.documentClass.create({ scene: canvas.scene?.id ?? null, active: true });
		await combat.createEmbeddedDocuments("Combatant", [{ actorId: agent.id }, { actorId: thug.id }]);
		await combat.startCombat();
		answerDialog((_dialog, element) => {
			expect(element.querySelector("[name=type]").value, "a chase").toBe("chase");
			expect(element.querySelector("[name=combat]").value, "the fight").toBe(combat.id);
			fill(element, { name: "M161 chase" });
			setSides(element, { [agent.name]: "predator", [thug.name]: "prey" });
		});
		await ConflictTracker.startChaseFrom(combat);
		const conflict = await named("M161 chase");
		expect(conflict.combat).toBe(combat.id);
		await ui.combat.render({ force: true });
		const strip = await waitFor(() => ui.combat.element?.querySelector(".spycraft-combat-conflicts"), { message: "the strip" });
		expect(strip.textContent).toContain("M161 chase");
		await combat.delete();
	}, SLOW);

	it("the GC starts a chase from a vehicle sheet's driving buttons, and the title bar's menu holds nothing of ours (M192)", async () => {
		const vehicle = await makeActor("vehicle", { name: "M192 car" });
		for (const sheetClass of Object.keys(CONFIG.Actor.sheetClasses.vehicle)) {
			const name = sheetClass.split(".").pop();
			await vehicle.update({ "flags.core.sheetClass": sheetClass });
			const sheet = await renderSheet(vehicle);
			expect([...sheet._headerControlButtons()].map((control) => control.action).includes("startChase"), `${name}: not in the menu`).toBe(false);
			const buttons = sheet.element.querySelectorAll(".spycraft-vehicle__motion [data-action=startChase]");
			expect(buttons.length, `${name}: one Start a chase button`).toBe(1);
			let asked = null;
			answerDialog(async (dialog, element) => {
				const row = [...element.querySelectorAll(".spycraft-new-conflict__candidates li")].find((entry) => entry.dataset.name === vehicle.name);
				asked = { type: element.querySelector("[name=type]").value, side: row?.querySelector("select")?.value };
				// Only looked at: closed, with nothing left for the harness to press, so no chase starts and asks what it uses.
				await dialog.close({ animate: false });
				element.replaceChildren();
			});
			await click(sheet, "[data-action=startChase]");
			await waitFor(() => asked, { message: `${name}: the new-conflict dialog` });
			expect(asked, `${name}: a chase, the vehicle the Predator's`).toEqual({ type: "chase", side: "predator" });
			await sheet.close({ animate: false });
		}
	}, SLOW);

	it("a player who owns a vehicle has no Start a chase button (M192)", async () => {
		const vehicle = await makeActor("vehicle", { name: "M192 player's car" });
		await vehicle.update({ [`ownership.${PLAYER_ID}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER });
		await waitFor(() => asPlayer((id) => game.actors.get(id)?.isOwner ?? false, vehicle.id), { message: "the player to own the vehicle" });
		for (const sheetClass of Object.keys(CONFIG.Actor.sheetClasses.vehicle)) {
			await vehicle.update({ "flags.core.sheetClass": sheetClass });
			await waitFor(() => asPlayer(({ id, wanted }) => game.actors.get(id)?.getFlag("core", "sheetClass") === wanted, { id: vehicle.id, wanted: sheetClass }), { message: "the layout on the player's page" });
			const seen = await asPlayer(async (id) => {
				const { sheet } = game.actors.get(id);
				await sheet.render({ force: true });
				const has = (action) => Boolean(sheet.element.querySelector(`[data-action=${action}]`));
				const found = { accelerate: has("accelerate"), startChase: has("startChase") };
				await sheet.close({ animate: false });
				return found;
			}, vehicle.id);
			expect(seen, sheetClass).toEqual({ accelerate: true, startChase: false });
		}
	}, SLOW);

	it("ended conflicts leave the tabs, Clear all takes them, and a group is deleted together", async () => {
		const [first, second, third] = await Promise.all(["M161 a", "M161 b", "M161 c"].map((name) => makeActor("agent", { name })));
		const ended = await game.system.api.startConflict({ type: "chase", name: "M161 ended", sides: { a: { actors: [first.uuid] }, b: { actors: [second.uuid] } } });
		await conflictAction("end", { id: ended.id, winner: "none" });
		const running = await game.system.api.startConflict({ type: "chase", name: "M161 running", sides: { a: { actors: [first.uuid] }, b: { actors: [second.uuid] } } });
		let app = await tracker(running.id);
		const tabs = [...app.element.querySelectorAll(".spycraft-conflict__tabs > button[data-action=select]")].map((button) => button.dataset.id);
		expect(tabs, "the running tab").toContain(running.id);
		expect(tabs, "no ended tab").not.toContain(ended.id);
		expect(app.element.querySelector(`.spycraft-conflict__ended [data-id="${ended.id}"]`), "the ended list").toBeTruthy();
		answerDialog(() => "yes");
		await click(app, "[data-action=clearEnded]");
		await waitFor(() => !getConflict(ended.id), { message: "the ended one cleared" });
		expect(getConflict(running.id), "the running one kept").toBeTruthy();

		stage("a chain's pairs go together");
		const chain = await game.system.api.startConflict({
			type: "chase", name: "M161 chain", pursuit: "chain",
			sides: { a: { actors: [first.uuid] }, b: { actors: [second.uuid] } }, hunters: [{ actors: [third.uuid] }]
		});
		const group = getConflict(chain.id).group.id;
		app = await tracker(chain.id, "[data-action=delete]");
		answerDialog(() => "yes");
		await click(app, "[data-action=delete]");
		await waitFor(() => !Object.values(setting("conflicts")).some((entry) => entry.group?.id === group), { message: "every pair gone" });
	}, SLOW);

	it("a slow round shows its next on the clock and asks before a day passes", async () => {
		const hunter = await makeActor("agent", { name: "M161 slow hunter" });
		const quarry = await makeActor("agent", { name: "M161 slow quarry" });
		const { id } = await game.system.api.startConflict({ type: "manhunt", name: "M161 slow", sides: { a: { actors: [hunter.uuid] }, b: { actors: [quarry.uuid] } } });
		const all = foundry.utils.deepClone(setting("conflicts"));
		Object.assign(all[id], { step: "outside", duration: 86400, roundStarted: game.time.worldTime });
		await setSetting("conflicts", all);
		await setSetting("conflictAdvancesTime", true);
		const app = await tracker(id, "[data-action=nextRound]");
		// The time left, a day, not a calendar date (F-046).
		const due = loc("spycraft.conflict.starting.nextDue", { time: loc("spycraft.conflict.durations.days", { count: 1 }) });
		expect(app.element.textContent, "the next round's time").toContain(due);
		const before = game.time.worldTime;
		answerDialog(() => "keep");
		await click(app, "[data-action=nextRound]");
		await waitFor(() => getConflict(id)?.round === 2, { message: "round 2" });
		expect(game.time.worldTime, "the clock left").toBe(before);
		await setSetting("conflictAdvancesTime", false);
	}, SLOW);
});
