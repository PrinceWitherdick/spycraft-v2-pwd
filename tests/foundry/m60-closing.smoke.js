/**
 * M60, Conflict endings and quick versions (p366–387, p283, p349): a chase's ending moves, Impact's leap, Stress held
 * until a conflict ends, the quick hack, manhunt and interrogation, a mismatched chase's one opposed check, restoring
 * altered memories, the vehicle defense system's obstacle and four legs carrying more.
 *
 * Endings are set by the GC's End button and rounds straight to their Advantages, so dice never decide what's tested.
 */
import { previewCheck } from "../../module/actions/check.js";
import { conflictAction, getConflict } from "../../module/actions/conflict.js";
import { deployObstacle } from "../../module/actions/defense-system.js";
import { intelStore } from "../../module/actions/intel.js";
import { heldStress } from "../../module/actions/social.js";
import { ConflictTracker } from "../../module/apps/ConflictTracker.js";
import { IntelApp } from "../../module/apps/IntelApp.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, it, makeActor, messagesSince, waitFor } from "./harness.js";
import { clickCard, flagOf, newMessage, rendered, setSetting, setting, SLOW } from "./helpers.js";
import { expectClean } from "./sheet-checks.js";

const TRACKER_ID = `${SYSTEM_ID}-conflicts`;
const INTEL_ID = `${SYSTEM_ID}-intel`;

/** A side of characters, by actor. */
const side = (...actors) => ({ actors: actors.map((actor) => actor.uuid) });

/** Start a conflict and return it, freshly read. */
async function start(type, a, b) {
	const answer = await game.system.api.startConflict({ type, name: `Smoke ${type}`, sides: { a, b } });
	expect(answer?.id, `${type} started`).toBeTruthy();
	return getConflict(answer.id);
}

/** Wait until the conflict matches. */
const until = (id, predicate, message) => waitFor(() => {
	const conflict = getConflict(id);
	return conflict && predicate(conflict) ? conflict : null;
}, { message });

/** Change a stored conflict, as a test's setup. */
async function force(id, changes) {
	const all = foundry.utils.deepClone(setting("conflicts"));
	all[id] = foundry.utils.mergeObject(all[id], changes, { inplace: false });
	await setSetting("conflicts", all);
	return getConflict(id);
}

/** The tracker, open on a conflict and rendered with a button. */
async function trackerWith(id, action) {
	await ConflictTracker.show(id);
	return waitFor(() => {
		const app = foundry.applications.instances.get(TRACKER_ID);
		return app?.rendered && app.selected === id && app.element?.querySelector(`[data-action=${action}]`) ? app : null;
	}, { message: `the ${action} button` });
}

/** The newest chase checks card. */
const chaseCard = (count) => newMessage(count, (message) => flagOf(message, "chaseChecks"), "the chase checks card");

describe("m60-closing", () => {
	it("a chase the Predator wins gives its team a surprise round and the Prey a free Impact (p369)", async () => {
		const hunter = await makeActor("agent");
		const quarry = await makeActor("agent");
		const car = await makeActor("vehicle", { name: "Smoke getaway", system: { driver: quarry.uuid, moving: true } });
		const chase = await start("chase", side(hunter), side(car, quarry));
		// The last round's results and the vehicles' top speeds, which the Impact's damage comes from (p369).
		await force(chase.id, { results: { a: { result: 18 }, b: { result: 12 } }, sides: { a: { stats: { top: 30 } }, b: { stats: { top: 60 } } } });
		await conflictAction("end", { id: chase.id, winner: "a" });
		const app = await trackerWith(chase.id, "endSurprise");
		expect(Boolean(app.element.querySelector("[data-action=endImpact]")), "the free Impact").toBe(true);
		expect(app.element.querySelector("[data-action=endCrisis]"), "no parting Crisis for the Predator").toBe(null);
		expectClean(app.element, "a won chase's ending moves");
		await conflictAction("endSurprise", { id: chase.id });
		const edge = await waitFor(() => hunter.getFlag(SYSTEM_ID, "ambush"), { message: "the surprise round" });
		expect(edge.initiative, "a plain surprise round").toBe(0);
		expect(edge.sneak).toBe(0);
		expect(edge.actions).toBe(1);
		expect(car.system.moving, "the Prey's vehicle stopped").toBe(false);
		const count = game.messages.size;
		await conflictAction("endImpact", { id: chase.id });
		await newMessage(count, (message) => flagOf(message, "damage"), "the Impact's damage card");
		expect(getConflict(chase.id).ending).toEqual({ surprise: true, impact: true });
		expect((await conflictAction("endImpact", { id: chase.id }))?.warning, "once").toBe("spycraft.conflict.notNow");
	}, SLOW);

	it("a chase the Prey wins leaves the Predator a parting Crisis, failed into a crash (p369)", async () => {
		const hunter = await makeActor("agent");
		const quarry = await makeActor("agent");
		const car = await makeActor("vehicle", { name: "Smoke pursuer", system: { driver: hunter.uuid, moving: true, speed: 40 } });
		const chase = await start("chase", side(car, hunter), side(quarry));
		await conflictAction("end", { id: chase.id, winner: "b" });
		await trackerWith(chase.id, "endCrisis");
		const count = game.messages.size;
		await conflictAction("endCrisis", { id: chase.id });
		const card = await chaseCard(count);
		const state = flagOf(card, "chaseChecks");
		expect(state.kind).toBe("crash");
		expect(state.skip, "a Crisis may be skipped").toBe(true);
		expect(state.targets.map((target) => [target.actor, target.vehicle])).toEqual([[hunter.uuid, car.uuid]]);
		expect(state.dc, "Open's Crisis DC").toBe(15);
		// Before the roll the line reads as words, not "—, Waiting" (F-046).
		expect(card.content).toContain(foundry.utils.escapeHTML(game.i18n.format("spycraft.chaseChecks.lineWaiting", { name: state.targets[0].name })));
		expect(card.content).not.toContain("—,");
		// The GC reads the hunter's check as failed.
		await card.update({ [`flags.${SYSTEM_ID}.chaseChecks.targets`]: state.targets.map((target) => ({ ...target, status: "fail" })) });
		await rendered(card);
		const before = game.messages.size;
		await clickCard(card, "[data-chase-action=settle]");
		await newMessage(before, (message) => message.content.includes(car.name), "the crash");
		expect(car.system.moving, "the crash stops it").toBe(false);
		expect(flagOf(game.messages.get(card.id), "chaseChecks").outcome).toBeTruthy();
		expect(game.messages.get(card.id).content, "the settled line names the status alone").not.toContain("—,");
	}, SLOW);

	it("a conflict's Stress can't be recovered until it ends (p369, p384)", async () => {
		const cop = await makeActor("agent");
		const suspect = await makeActor("agent");
		const interrogation = await start("interrogation", side(cop), side(suspect));
		await force(interrogation.id, {
			step: "advantages", strategies: { a: "waitingGame", b: "" }, outcome: { winner: "a", margin: 10, advantages: 1, shift: 0, ruined: [] }
		});
		const answer = await conflictAction("advantages", { id: interrogation.id, choices: { stress: 1 } });
		expect(answer?.warning ?? null).toBe(null);
		const held = await until(interrogation.id, (entry) => entry.heldStress?.[suspect.uuid] > 0, "the held stress");
		expect(heldStress(suspect), "recovery stops there").toBe(held.heldStress[suspect.uuid]);
		expect(suspect.system.stress).toBeGreaterThan(0);
		await conflictAction("end", { id: interrogation.id, winner: "a" });
		await until(interrogation.id, (entry) => entry.status === "ended", "the end");
		expect(heldStress(suspect), "free once it's over").toBe(0);
	}, SLOW);

	it("an interrogation's quick version is one Intimidate check (p382)", async () => {
		const cop = await makeActor("agent");
		const suspect = await makeActor("npc");
		const interrogation = await start("interrogation", side(cop), side(suspect));
		const app = await trackerWith(interrogation.id, "quickVersion");
		expectClean(app.element, "the quick version button");
		await conflictAction("quickVersion", { id: interrogation.id, dc: 15, modifier: 2, error: 1, attribute: "str" });
		const quick = await until(interrogation.id, (entry) => entry.step === "prompts", "the check");
		expect(quick.prompts.map((prompt) => [prompt.kind, prompt.side, prompt.dc, prompt.skill, prompt.attribute, prompt.modifier, prompt.error]))
			.toEqual([["quick", "a", 15, "intimidate", "str", 2, 1]]);
		await conflictAction("promptSet", { id: interrogation.id, prompt: quick.prompts[0].id, status: "pass" });
		const count = game.messages.size;
		await conflictAction("resolvePrompts", { id: interrogation.id });
		const ended = await until(interrogation.id, (entry) => entry.status === "ended", "the interrogation to end");
		expect(ended.winner, "the Predator cracked them").toBe("a");
		// The check passed decides it, and the ending says so (F-069).
		const ending = await waitFor(() => messagesSince(count).find((message) => message.content.includes(game.i18n.localize("spycraft.conflict.ended"))), { message: "the ending card" });
		expect(ending.content).toContain(game.i18n.localize("spycraft.conflict.checkPassDecides"));
		expect(ending.content).not.toContain(game.i18n.localize("spycraft.conflict.checkDecides"));
		expect((await conflictAction("quickVersion", { id: interrogation.id, dc: 10 }))?.warning).toBe("spycraft.conflict.notNow");
		// The check's result is on the quick version's own card, not the round's "Checks to make" (F-046).
		const result = messagesSince(count).find((message) => message.content.includes(game.i18n.localize("spycraft.conflictEndings.quickTitle")));
		expect(result, "the quick version's card").toBeTruthy();
		expect(messagesSince(count).some((message) => message.content.includes(game.i18n.localize("spycraft.conflict.promptsTitle"))), "no round card's checks").toBe(false);
	}, SLOW);

	it("a manhunt's quick version is a Complex Task with Bribe and Language, which decides it (p384)", async () => {
		const hunter = await makeActor("agent");
		const fugitive = await makeActor("npc");
		const manhunt = await start("manhunt", side(hunter), side(fugitive));
		const count = game.messages.size;
		await conflictAction("quickVersion", { id: manhunt.id, dc: 18, challenges: manhunt.lead });
		const card = await newMessage(count, (message) => flagOf(message, "complexTask")?.kind === "quickConflict", "the task card");
		const task = flagOf(card, "complexTask");
		expect([task.skill, task.attribute, task.dc, task.need]).toEqual(["investigation", "wis", 18, manhunt.lead]);
		expect(task.quickConflict).toEqual({ conflict: manhunt.id, done: false, tags: ["BRB", "LNG"] });
		expect(getConflict(manhunt.id).step).toBe("quick");
		await conflictAction("quickSettle", { id: manhunt.id, success: false });
		const ended = await until(manhunt.id, (entry) => entry.status === "ended", "the manhunt to end");
		expect(ended.winner, "the Prey got away").toBe("b");
	}, SLOW);

	it("a mismatched chase is one opposed check (p366)", async () => {
		const runner = await makeActor("agent");
		const rider = await makeActor("agent");
		const chase = await start("chase", side(runner), side(rider));
		await force(chase.id, { sides: { a: { stats: { chaseClass: "foot" } }, b: { stats: { chaseClass: "standardGround" } } } });
		await trackerWith(chase.id, "singleCheck");
		const count = game.messages.size;
		await conflictAction("singleCheck", { id: chase.id });
		const card = await newMessage(count, (message) => flagOf(message, "contest")?.kind === "mismatchedChase", "the contest card");
		expect(flagOf(card, "contest").sides.map((entry) => entry.members[0].uuid)).toEqual([runner.uuid, rider.uuid]);
		// Each side's check names its attribute, never a raw key (F-051).
		expect(card.content).not.toContain("spycraft.attributesAbbr");
		expect(card.content).not.toContain("undefined");
		expectClean(await rendered(card), "the mismatched chase's card");
		await conflictAction("quickSettle", { id: chase.id, winner: "a" });
		expect((await until(chase.id, (entry) => entry.status === "ended", "the chase to end")).winner).toBe("a");
	}, SLOW);

	it("a brainwashing the Predator wins leaves altered memories the GC can set a Therapy task for (p370, p372)", async () => {
		const brainwasher = await makeActor("agent");
		const captive = await makeActor("agent", { name: "Smoke captive" });
		const brainwash = await start("brainwashing", side(brainwasher), side(captive));
		await conflictAction("end", { id: brainwash.id, winner: "a" });
		const effect = await waitFor(() => intelStore().effects.find((entry) => entry.kind === "altered" && entry.against.includes(captive.uuid)), {
			message: "the altered memories"
		});
		expect(effect.by).toEqual([brainwasher.uuid]);
		// 20 + the brainwasher's Manipulate bonus, untrained here.
		expect(effect.dc).toBe(20 + previewCheck(brainwasher, "manipulate", null, "wis").bonus);
		await IntelApp.open();
		const app = await waitFor(() => {
			const open = foundry.applications.instances.get(INTEL_ID);
			return open?.rendered && open.element?.querySelector(`[data-id="${effect.id}"] [data-action=restoreMemories]`) ? open : null;
		}, { message: "the restore button" });
		expectClean(app.element, "the Intel window");
		const count = game.messages.size;
		answerDialog((_dialog, element) => {
			element.querySelector("select").value = captive.uuid;
		});
		app.element.querySelector(`[data-id="${effect.id}"] [data-action=restoreMemories]`).click();
		const card = await newMessage(count, (message) => flagOf(message, "complexTask")?.kind === "restoreMemories", "the Therapy task");
		const task = flagOf(card, "complexTask");
		expect([task.skill, task.check, task.dc, task.need]).toEqual(["medicine", "therapy", effect.dc, 5]);
		await app.close();
	}, SLOW);

	it("a vehicle defense system's obstacle catches the Predators at a Lead within its Power Rating (p283)", async () => {
		const hunter = await makeActor("agent");
		const quarry = await makeActor("agent");
		const pursuer = await makeActor("vehicle", { name: "Smoke chaser", system: { driver: hunter.uuid } });
		const getaway = await makeActor("vehicle", { name: "Smoke spiker", system: { driver: quarry.uuid } });
		const [spikes] = await getaway.createEmbeddedDocuments("Item", [{
			name: "Vehicle defense system", type: "mechanism", system: { powerRating: "3", battery: "3 uses" }
		}]);
		const chase = await start("chase", side(pursuer, hunter), side(getaway, quarry));
		await force(chase.id, { lead: 5 });
		let count = game.messages.size;
		await deployObstacle(spikes);
		expect(messagesSince(count).some((message) => flagOf(message, "chaseChecks")), "too far ahead").toBe(false);
		await force(chase.id, { lead: 3 });
		count = game.messages.size;
		await deployObstacle(spikes);
		const state = flagOf(await chaseCard(count), "chaseChecks");
		expect(state.targets.map((target) => target.actor)).toEqual([hunter.uuid]);
		expect(state.skip ?? false, "no slowing down past it").toBe(false);
	}, SLOW);

	it("four or more legs carry 50% more at each load (p349)", async () => {
		const horse = await makeActor("npc", { name: "Smoke horse", system: { category: "animal", legs: 4 } });
		const bird = await makeActor("npc", { name: "Smoke bird", system: { category: "animal", legs: 2 } });
		expect(horse.system.carrying.heavy, "Str 10, Medium").toBe(150);
		expect(bird.system.carrying.heavy).toBe(100);
	});
});
