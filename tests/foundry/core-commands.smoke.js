/**
 * Dramatic Conflict leftovers (M45): a hack's core commands on the agents' computers and software (p375–376), an
 * Access Point's Internal Access (p374, p379), a Conspiracy's turned characters (p379), and the bar a Prey's win sets
 * on trying again this mission (p372, p376, p381).
 */
import { conflictAction, getConflict, readRoll } from "../../module/actions/conflict.js";
import { openCoreCommands } from "../../module/actions/core-commands.js";
import { runSoftware } from "../../module/actions/electronics.js";
import { newMission } from "../../module/actions/gear.js";
import { addEffects, removeIntel } from "../../module/actions/intel.js";
import { ConflictTracker } from "../../module/apps/ConflictTracker.js";
import { IntelApp } from "../../module/apps/IntelApp.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { cardWith, click, fillNext, loc, setting, SLOW } from "./helpers.js";
import { expectClean } from "./sheet-checks.js";

const TRACKER_ID = `${SYSTEM_ID}-conflicts`;
const INTEL_ID = `${SYSTEM_ID}-intel`;

/** Give an actor an item made from data. */
async function own(actor, data) {
	const [item] = await actor.createEmbeddedDocuments("Item", [data]);
	return item;
}

/** An Electronic gear pick. */
const electronic = (name, system = {}) => ({ name, type: "gear", system: { category: "E", caliber: 1, ...system } });

/** A side of characters, by actor, and a flat GC side. */
const side = (...actors) => ({ actors: actors.map((actor) => actor.uuid) });
const flat = (bonus, label) => ({ actors: [], bonus, label });

/** Start a conflict and return the GM's answer. */
const start = (type, a, b) => game.system.api.startConflict({ type, name: `Smoke ${type}`, sides: { a, b } });

/** Wait until the conflict matches. */
const until = (id, predicate, message) => waitFor(() => {
	const conflict = getConflict(id);
	return conflict && predicate(conflict) ? conflict : null;
}, { message });

/** The tracker, open on a conflict and rendered. */
async function tracker(id) {
	await ConflictTracker.show(id);
	return waitFor(() => {
		const app = foundry.applications.instances.get(TRACKER_ID);
		return app?.rendered && app.element?.isConnected && app.selected === id ? app : null;
	}, { message: "the Dramatic Conflicts window" });
}

/** Play a round from the tracker to the winner's Advantages: picks, reveal, rolls and resolution. */
async function playRound(app, id, strategies) {
	for (const [key, strategy] of Object.entries(strategies)) {
		await click(app, `[data-action=pick][data-side=${key}][data-strategy=${strategy}]`);
		await until(id, (conflict) => conflict.picked[key], `side ${key} to pick`);
	}
	await click(app, "[data-action=reveal]");
	await until(id, (conflict) => conflict.step === "roll", "the reveal");
	for (const key of ["a", "b"]) {
		await click(app, `[data-action=roll][data-side=${key}]`);
		await waitFor(() => readRoll(getConflict(id), key), { message: `side ${key}'s roll` });
	}
	await click(app, "[data-action=resolve]");
	return until(id, (conflict) => conflict.step === "advantages", "the round to resolve");
}

/** Choose Advantages in the tracker's picker and apply them. */
async function chooseAdvantages(app, id, counts) {
	await waitFor(() => app.element.querySelector(".spycraft-conflict__picker [data-action=applyAdvantages]"), { message: "the Advantage picker" });
	const picker = app.element.querySelector(".spycraft-conflict__picker");
	for (const [key, count] of Object.entries(counts)) {
		const input = picker.querySelector(`input[name=${key}]`);
		expect(input, `the ${key} Advantage`).toBeTruthy();
		input.value = String(count);
		input.dispatchEvent(new Event("input", { bubbles: true }));
	}
	// Fewer than earned asks once (M160).
	const taken = Object.values(counts).reduce((sum, count) => sum + count, 0);
	if (taken < (getConflict(id).outcome?.advantages ?? 0)) answerDialog(() => "yes");
	picker.querySelector("[data-action=applyAdvantages]").click();
	return until(id, (conflict) => conflict.step !== "advantages", "the Advantages to apply");
}

/** The Intel window, open and rendered. */
async function intelWindow() {
	await IntelApp.open();
	return waitFor(() => {
		const app = foundry.applications.instances.get(INTEL_ID);
		return app?.rendered && app.element?.isConnected ? app : null;
	}, { message: "the Intel window" });
}

/** The world's intel effects of a kind. */
const effectsOf = (kind) => setting("intel").effects.filter((effect) => effect.kind === kind);

describe("core commands", () => {
	it("a hack's Core Command uploads a Virus to the defender's computer, and the winner then runs and purges at will", async () => {
		const hacker = await makeActor("agent");
		await own(hacker, electronic("Computer, laptop", { powerRating: "4" }));
		await own(hacker, electronic("Software, Virus", { powerRating: "5" }));
		const victim = await makeActor("agent");
		const desktop = await own(victim, electronic("Computer, desktop", { powerRating: "6" }));
		const { id } = await start("hacking", side(hacker), flat(-100, "Sysop"));
		// The defender's side has no character; the GC names the computer it defends.
		await conflictAction("patch", { id, path: "sides.b.computer", value: desktop.uuid });
		await until(id, (conflict) => conflict.sides.b.stats.computer === 6, "the defender's computer");
		expect(getConflict(id).sides.a.computer, "the hacker's own computer").toBeTruthy();
		// Kernel Interrupt needs Lead 1–2 (Table 6.7).
		await conflictAction("patch", { id, path: "lead", value: 2 });
		await conflictAction("patch", { id, path: "setup.backDoor", value: 3 });
		const app = await tracker(id);
		const resolved = await playRound(app, id, { a: "kernelInterrupt", b: "codeSlinging" });
		expect(resolved.outcome.winner).toBe("a");
		const applied = await chooseAdvantages(app, id, { coreCommand: 1 });
		expect(applied.sides.a.commands).toEqual({ advantage: 1, seize: 0 });

		// The only command that fits the empty computer is an upload: 30 over the lower Power Rating, 4, is 7 rounds.
		const shown = await tracker(id);
		expectClean(shown.element, "the tracker with a core command to run");
		const before = game.messages.size;
		// The Advantage offers the GC-played commands too (M124), so the upload is picked first.
		fillNext({ choice: "uploadProgram" });
		fillNext({ dc: 30 });
		await click(shown, "[data-action=coreCommands][data-grant=advantage]");
		const card = await cardWith(loc("spycraft.coreCommand.cardTitle", { computer: desktop.name }), before);
		expect(card.content).toContain(loc("spycraft.coreCommand.uploading", { name: hacker.name, program: "Software, Virus", computer: desktop.name, rounds: 7, dc: 30 }));
		await until(id, (conflict) => conflict.sides.a.commands.advantage === 0, "the command spent");
		// The program lands once its 7 rounds have passed on the game clock (M159).
		expect(desktop.system.foreign, "not yet").toHaveLength(0);
		await game.time.advance(7 * 6);
		await waitFor(() => desktop.system.foreign.length === 1, { message: "the Virus uploaded" });
		const { name, power, kind, by, running } = desktop.system.foreign[0];
		expect({ name, power, kind, by, running }).toEqual({ name: "Software, Virus", power: 5, kind: "virus", by: hacker.uuid, running: false });

		// Winning the hack hands the hacker the system, with the back door left in it (p375–376).
		await conflictAction("end", { id, winner: "a" });
		await waitFor(() => effectsOf("control").length === 1, { message: "the hacker's control" });
		const control = effectsOf("control")[0];
		expect([control.by, control.system, control.computer]).toEqual([[hacker.uuid], desktop.uuid, desktop.uuid]);
		expect(effectsOf("backDoor")[0]?.system, "the back door is in the desktop").toBe(desktop.uuid);
		const intel = await intelWindow();
		expectClean(intel.element, "the Intel window with control of a system");
		fillNext({ choice: "executeProgram" });
		fillNext();
		await click(intel, "[data-action=coreCommands]");
		await waitFor(() => desktop.system.viruses.length === 1, { message: "the Virus run" });
		expect(desktop.system.powerValue, "6 − 5").toBe(1);

		// A purge takes its time on the game clock (M159): 1 minute, and 1 more for each foreign program stronger than the
		// system, here the uploaded Virus, Power 5 against the system's 1, counted once though it's running (p376). Then the
		// Virus and the back door are gone; the hacker still holds the system.
		fillNext({ choice: "purge" });
		const purgeStart = game.time.worldTime;
		await openCoreCommands(desktop.uuid, { grant: "control", actor: hacker.uuid });
		const [job] = await waitFor(() => {
			const pending = desktop.getFlag(SYSTEM_ID, "pendingCommands") ?? [];
			return pending.length === 1 ? pending : null;
		}, { message: "the purge under way" });
		expect(job.due - purgeStart, "2 minutes").toBe(120);
		expect(desktop.system.viruses, "not yet").toHaveLength(1);
		await game.time.advance(60);
		await new Promise((resolve) => setTimeout(resolve, 500));
		expect(desktop.system.viruses, "not after a minute").toHaveLength(1);
		await game.time.advance(job.due - game.time.worldTime);
		await waitFor(() => !desktop.system.viruses.length && !desktop.system.foreign.length, { message: "the purge" });
		expect(desktop.system.powerValue).toBe(6);
		expect(effectsOf("backDoor")).toHaveLength(0);
		expect(effectsOf("control")).toHaveLength(1);
	}, SLOW);

	it("the owner powers a computer down, which stops its programs until it's powered up", async () => {
		const agent = await makeActor("agent");
		const desktop = await own(agent, electronic("Computer, desktop", { powerRating: "6" }));
		const guard = await own(agent, electronic("Software, Anti-Virus", { powerRating: "2" }));
		expect(await runSoftware(guard, desktop.id)).toBe(true);
		const sheet = await renderSheet(desktop);
		await waitFor(() => sheet.element?.querySelector("[data-play=commands]"), { message: "the core commands button" });
		fillNext({ choice: "powerDown" });
		sheet.element.querySelector("[data-play=commands]").click();
		await waitFor(() => desktop.system.poweredDown, { message: "the computer powered down" });
		expect(guard.system.runsOn, "its program stopped").toBe("");
		expect(desktop.system.idle).toBe(true);
		expect(await runSoftware(guard, desktop.id), "nothing runs on it while it's down").toBe(false);
		await sheet.render({ force: true });
		await waitFor(() => sheet.element?.textContent.includes(loc("spycraft.coreCommand.isDown")), { message: "the sheet to say so" });
		expectClean(sheet.element, "a powered-down computer");
		// Powering up is the only command left, so it runs without asking.
		await openCoreCommands(desktop.uuid, { grant: "owner" });
		await waitFor(() => !desktop.system.poweredDown, { message: "the computer powered up" });
		expect(await runSoftware(guard, desktop.id)).toBe(true);
		await sheet.close();
	}, SLOW);
});

describe("conflict leftovers", () => {
	it("a Prey who holds out bars the Predator's group from trying again this mission, until the GC lifts it", async () => {
		const brainwasher = await makeActor("agent");
		const partner = await makeActor("agent");
		const victim = await makeActor("agent");
		const first = await start("brainwashing", side(brainwasher, partner), side(victim));
		await conflictAction("end", { id: first.id, winner: "b" });
		await waitFor(() => effectsOf("barred").length === 1, { message: "the bar" });
		// The brainwasher's partner can't try the same Prey either (p372).
		const again = await start("brainwashing", side(partner), side(victim));
		expect(again?.id, "a barred brainwashing").toBeFalsy();
		expect(again?.warning).toBe("spycraft.conflict.barred");
		const other = await start("brainwashing", side(partner), side(await makeActor("agent")));
		expect(other?.id, "another Prey").toBeTruthy();
		const intel = await intelWindow();
		expectClean(intel.element, "the Intel window with a bar");
		await removeIntel("effects", effectsOf("barred")[0].id);
		expect((await start("brainwashing", side(partner), side(victim)))?.id, "the GC lifted the bar").toBeTruthy();

		// A hacker the defender held off is locked out of that system for the mission (p376); a new mission lifts it.
		const hacker = await makeActor("agent");
		const hack = await start("hacking", side(hacker), flat(0, "Smoke Sysop"));
		await conflictAction("end", { id: hack.id, winner: "b" });
		await waitFor(() => effectsOf("barred").some((effect) => effect.conflict === "hacking"), { message: "the lock-out" });
		expect((await start("hacking", side(hacker), flat(0, "Smoke Sysop")))?.warning).toBe("spycraft.conflict.barred");
		await newMission();
		await waitFor(() => !effectsOf("barred").length, { message: "the new mission to lift it" });
		expect((await start("hacking", side(hacker), flat(0, "Smoke Sysop")))?.id).toBeTruthy();
	}, SLOW);

	it("an Access Point hacks the organization with Internal Access from a terminal, and keeps the hours left", async () => {
		const organization = await makeActor("organization");
		const sysop = await makeActor("agent", { system: { organization: { id: organization.id } } });
		await own(sysop, electronic("Computer, desktop", { powerRating: "6" }));
		const mole = await makeActor("agent");
		await own(mole, electronic("Computer, laptop", { powerRating: "8" }));
		await addEffects([{ kind: "accessPoint", by: [mole.uuid], organization: organization.uuid, hours: 1, source: "Smoke", labels: { by: mole.name, organization: organization.name } }]);
		const { id } = await start("hacking", side(mole), side(sysop));
		const hack = getConflict(id);
		expect(hack.setup.access).toBe("internal");
		expect(hack.setup.accessPoint?.hours).toBe(1);
		// The terminal is the system's Power Rating less 2 (p374).
		expect(hack.sides.a.stats.computer).toBe(4);
		const app = await tracker(id);
		expectClean(app.element, "a hack through an Access Point");
		await conflictAction("end", { id, winner: "none" });
		await waitFor(() => effectsOf("accessPoint")[0]?.hours < 1, { message: "the hours spent" });
		expect(effectsOf("accessPoint")[0].hours).toBeGreaterThan(0);
	}, SLOW);

	it("a Conspiracy turns the standard characters the GC picks, who then sit out the organization's fights", async () => {
		const organization = await makeActor("organization");
		const goon = await makeActor("npc", { system: { organization: { id: organization.id } } });
		const mole = await makeActor("agent");
		await own(mole, { name: "Cover identity", type: "gear", system: { category: "T", caliber: 3, powerRating: "6" } });
		const { id } = await start("infiltration", side(mole), { actors: [organization.uuid], bonus: -100, label: "Smoke Org" });
		const app = await tracker(id);
		const resolved = await playRound(app, id, { a: "rottenApples", b: "counterIntelligence" });
		expect(resolved.outcome.winner).toBe("a");
		const prompted = await chooseAdvantages(app, id, { conspiracy: 1 });
		const [prompt] = prompted.prompts;
		expect(prompt.kind).toBe("conspiracy");
		await conflictAction("promptSet", { id, prompt: prompt.id, status: "pass" });
		await conflictAction("resolvePrompts", { id });
		const settled = await until(id, (conflict) => conflict.changes.some((entry) => entry.kind === "conspiracy"), "the Conspiracy to wait on the GC");
		const change = settled.changes.find((entry) => entry.kind === "conspiracy");
		answerDialog((_dialog, element) => {
			const box = element.querySelector(`input[name="${goon.id}"]`);
			expect(box, "the goon to pick").toBeTruthy();
			box.checked = true;
		});
		await conflictAction("settleChange", { id, change: change.id });
		await waitFor(() => effectsOf("conspiracy")[0]?.turned?.includes(goon.uuid), { message: "the goon turned" });
		expect(goon.system.dispositionToward(mole.id)).toBe("neutral");
		const intel = await intelWindow();
		expect(intel.element.textContent).toContain(goon.name);
		// Turned, the goon won't join a fight this mission (p379).
		const combat = await CONFIG.Combat.documentClass.create({});
		const added = await combat.createEmbeddedDocuments("Combatant", [{ actorId: goon.id }]);
		expect(added, "the goon refuses to fight").toHaveLength(0);
		await combat.delete();
	}, SLOW);
});
