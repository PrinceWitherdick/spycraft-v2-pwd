/**
 * M50, Conflict leftovers II (p367–390, p60): chase Attack and Defense in combat, the brainwashing snap, Convert and
 * Romance as lasting seductions, Showdown and Confront as fights that decide their conflict, the Prey's dice for the
 * Predator alone, Free Time's late return, interrogation endings, Smash from altitude and a chase's Step 4.
 *
 * Rounds are set straight to their Advantages step with the winner and Strategy a test needs, so the dice never
 * decide one: the Advantages, prompts and endings are what's tested.
 */
import { chaseOperators, chaseRange, conflictAction, getConflict } from "../../module/actions/conflict.js";
import { endSceneConverted } from "../../module/actions/conflict-scenes.js";
import { subplotButton } from "../../module/actions/dossier.js";
import { intelStore } from "../../module/actions/intel.js";
import { defenseFor } from "../../module/actions/attack.js";
import { ConflictTracker } from "../../module/apps/ConflictTracker.js";
import { IntelApp } from "../../module/apps/IntelApp.js";
import { cardState } from "../../module/chat/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, it, makeActor, messagesSince, waitFor } from "./harness.js";
import { cardWith, flagOf, loc, setSetting, setting, SLOW } from "./helpers.js";
import { expectClean } from "./sheet-checks.js";

const TRACKER_ID = `${SYSTEM_ID}-conflicts`;
const INTEL_ID = `${SYSTEM_ID}-intel`;

/** Each of the expected fields matches. */
function has(actual, expected, label = "") {
	for (const [key, value] of Object.entries(expected)) {
		if (value && typeof value === "object" && !Array.isArray(value)) has(actual?.[key], value, `${label} ${key}`.trim());
		else expect(actual?.[key], `${label} ${key}`.trim()).toEqual(value);
	}
}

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

/** Put a conflict at its Advantages step, the side having won with the Strategy. */
const wonWith = (id, winner, strategy, { count = 3, lead } = {}) => force(id, {
	step: "advantages", strategies: { a: winner === "a" ? strategy : "", b: winner === "b" ? strategy : "" },
	outcome: { winner, margin: 10, advantages: count, shift: 0, ruined: [] }, ...(lead == null ? {} : { lead })
});

/** Choose Advantages for the round's winner. */
async function choose(id, choices, extra = {}) {
	const answer = await conflictAction("advantages", { id, choices, ...extra });
	expect(answer?.warning ?? null, "the Advantages applied").toBe(null);
	return getConflict(id);
}

/** An organization with Ratings. */
const makeOrganization = (ratings = {}) => makeActor("organization", { system: { ratings: { goals: 2, history: 1, image: 3, sites: 1, tools: 4, ...ratings } } });

/** The tracker, open on a conflict and rendered. */
async function tracker(id) {
	await ConflictTracker.show(id);
	return waitFor(() => {
		const app = foundry.applications.instances.get(TRACKER_ID);
		return app?.rendered && app.element?.isConnected && app.selected === id ? app : null;
	}, { message: "the Dramatic Conflicts window" });
}

/** The newest GC note holding the Prey's dice. */
const diceNote = (count) => waitFor(() => messagesSince(count).find((message) => flagOf(message, "eventBudget")), { message: "the dice note" });

describe("m50-conflicts", () => {
	it("a chase's Attack and Defense count against the other participants for a full round (p369)", async () => {
		const hunter = await makeActor("agent");
		const quarry = await makeActor("agent");
		const conflict = await start("chase", side(hunter), side(quarry));
		await wonWith(conflict.id, "a", "tacticalPloy");
		const chosen = await choose(conflict.id, { attack: 2, defense: 1 });
		has(chosen.sides.a.edge, { attack: 6, threat: 1, defense: 4, error: 0, round: 1 });
		expect(chaseRange(hunter, quarry).edge).toEqual({ attack: 6, threat: 1, defense: 0, error: 0 });
		expect(chaseRange(quarry, hunter).edge).toEqual({ attack: 0, threat: 0, defense: 4, error: 0 });
		// The quarry's attacks meet the hunter's Defense 4 higher.
		const against = (target, attacker) => defenseFor(target, attacker, { ignoreDodge: false, effects: {}, ranged: true, rules: { modifiers: [] } });
		const withEdge = against(hunter, quarry);
		await force(conflict.id, { sides: { a: { edge: null } } });
		expect(withEdge - against(hunter, quarry), "the Defense Advantage").toBe(4);
		await force(conflict.id, { sides: { a: { edge: chosen.sides.a.edge } } });
		const app = await tracker(conflict.id);
		await waitFor(() => app.element.textContent.includes(loc("spycraft.conflict.info.attackEdge", { name: chosen.sides.a.label, bonus: 6, threat: 1 })), {
			message: "the Attack line"
		});
		expectClean(app.element, "the chase with an edge");
		// It lasts until the next round's opposed check is settled.
		await conflictAction("nextRound", { id: conflict.id });
		expect(getConflict(conflict.id).sides.a.edge?.attack).toBe(6);
		await force(conflict.id, { step: "paused", paused: 0 });
		await conflictAction("nextRound", { id: conflict.id });
		expect(getConflict(conflict.id).sides.a.edge ?? null, "lapsed past a round unsettled").toBe(null);
	}, SLOW);

	it("drivers, pilots and runners in a chase alongside a fight have 1 half action (p367)", async () => {
		const runner = await makeActor("agent");
		const driver = await makeActor("agent");
		const passenger = await makeActor("agent");
		const car = await makeActor("vehicle", { name: "Smoke car", system: { driver: driver.uuid, occupants: [passenger.uuid] } });
		const conflict = await start("chase", side(runner), side(car, passenger));
		const combat = await CONFIG.Combat.documentClass.create({});
		await conflictAction("patch", { id: conflict.id, path: "combat", value: combat.id });
		const operators = chaseOperators(combat);
		expect(operators.has(runner.uuid), "the runner").toBe(true);
		expect(operators.has(driver.uuid), "the driver").toBe(true);
		expect(operators.has(passenger.uuid), "the passenger").toBe(false);
		expect(chaseOperators(null).size).toBe(0);
	});

	it("Smash comes from altitude, and only to a powered aircraft (p367)", async () => {
		const helicopter = await makeActor("vehicle", { name: "Smoke helicopter", system: { vehicleType: "rotaryWing" } });
		const runner = await makeActor("agent");
		const conflict = await start("chase", side(helicopter), side(runner));
		await conflictAction("patch", { id: conflict.id, path: "setup.altitude.a", value: "700" });
		await conflictAction("patch", { id: conflict.id, path: "setup.altitude.b", value: "0" });
		const high = getConflict(conflict.id);
		expect(high.setup.smash.side).toBe("a");
		expect(high.setup.smash.points).toBeGreaterThan(0);
		// Lower than 200 ft. above, there's no Smash.
		await conflictAction("patch", { id: conflict.id, path: "setup.altitude.a", value: "150" });
		expect(getConflict(conflict.id).setup.smash).toEqual({ side: null, points: 0 });
		// A runner never holds Smash, even set by hand.
		await conflictAction("patch", { id: conflict.id, path: "setup.smash.side", value: "b" });
		expect(getConflict(conflict.id).setup.smash.side).toBe(null);
		const app = await tracker(conflict.id);
		expect(app.element.querySelector("[data-path='setup.altitude.a']"), "the altitude field").toBeTruthy();
		expectClean(app.element, "the chase's altitude");
	});

	it("failing a brainwashing's Crisis save snaps the one who failed (p372)", async () => {
		const brainwasher = await makeActor("agent");
		const prisoner = await makeActor("npc");
		const conflict = await start("brainwashing", side(brainwasher), side(prisoner));
		await wonWith(conflict.id, "a", "newTactic", { lead: 7 });
		const prompted = await choose(conflict.id, { crisis: 1 });
		expect(prompted.step).toBe("prompts");
		for (const prompt of prompted.prompts) {
			await conflictAction("promptSet", { id: conflict.id, prompt: prompt.id, status: prompt.side === "b" ? "fail" : "pass" });
		}
		const count = game.messages.size;
		await conflictAction("resolvePrompts", { id: conflict.id });
		const ended = await until(conflict.id, (entry) => entry.status === "ended", "the brainwashing to end");
		expect(ended.winner).toBe("a");
		await cardWith(loc("spycraft.conflictScenes.snapped", { name: prisoner.name }), count);
		const damage = prisoner.system.attributeDamage;
		for (const attribute of ["wis", "cha"]) {
			expect(damage[attribute].temporary, `temporary ${attribute}`).toBeGreaterThan(0);
			expect(damage[attribute].temporary, `temporary ${attribute}`).toBeLessThan(4);
		}
		expect(brainwasher.system.attributeDamage.wis.temporary).toBe(0);
	}, SLOW);

	it("a Raid gives the Prey dice as many as the Lead, for the Predator alone (p380)", async () => {
		const mole = await makeActor("agent");
		const organization = await makeOrganization();
		const conflict = await start("infiltration", side(mole), side(organization));
		await force(conflict.id, { setup: { approach: "high" } });
		await wonWith(conflict.id, "a", "breakIn", { lead: 3 });
		const count = game.messages.size;
		const after = await choose(conflict.id, { raid: 1 });
		const note = await diceNote(count);
		has(flagOf(note, "eventBudget"), { left: after.lead, target: mole.uuid });
		await waitFor(() => document.querySelector(`#chat [data-message-id="${note.id}"] [data-event-budget=wanted]`), { message: "the note's buttons" });
	});

	it("a Convert plays the organization's seduction a round at a time, and its win converts the infiltrator (p379)", async () => {
		const mole = await makeActor("agent");
		const organization = await makeOrganization({ goals: 5 });
		const conflict = await start("infiltration", side(mole), side(organization));
		await wonWith(conflict.id, "b", "showOfStrength");
		await choose(conflict.id, { convert: 2 });
		const seduction = await waitFor(() => Object.values(setting("conflicts")).find((entry) => entry.lasting?.parent === conflict.id), { message: "the seduction" });
		expect(seduction.type).toBe("seduction");
		expect(seduction.sides.a.roller, "the organization rolls flat").toBe("");
		// 2 × the higher of Image 3 and Tools 4.
		expect(seduction.sides.a.bonus).toBe(8);
		has(seduction.lasting, { kind: "convert", left: 1 });
		// Its second round, then it waits for another Convert.
		await force(seduction.id, { step: "outside" });
		await conflictAction("nextRound", { id: seduction.id });
		expect(getConflict(seduction.id).step).toBe("choose");
		await force(seduction.id, { step: "outside" });
		await conflictAction("nextRound", { id: seduction.id });
		const held = getConflict(seduction.id);
		expect(held.step).toBe("held");
		const app = await tracker(seduction.id);
		await waitFor(() => app.element.textContent.includes(loc("spycraft.conflict.cta.heldConvert")), { message: "the held seduction" });
		expectClean(app.element, "the held seduction");
		const before = held.round;
		await wonWith(conflict.id, "b", "showOfStrength");
		await choose(conflict.id, { convert: 1 });
		const going = await until(seduction.id, (entry) => entry.step === "choose", "the seduction to go on");
		expect(going.round).toBe(before);
		// The organization wins it: the infiltrator serves it, and may try to break free at the scene's end.
		await conflictAction("end", { id: seduction.id, winner: "a" });
		const effect = await waitFor(() => intelStore().effects.find((entry) => entry.kind === "converted"), { message: "the conversion" });
		expect(effect.against).toContain(mole.uuid);
		expect(effect.dc).toBe(8);
		const count = game.messages.size;
		await endSceneConverted();
		const save = await waitFor(() => messagesSince(count).find((message) => cardState(message)?.save?.consequence?.type === "converted"), { message: "the Will save" });
		expect(cardState(save).dc).toBe(8);
	}, SLOW);

	it("an infiltration's end ends the Convert it started", async () => {
		const mole = await makeActor("agent");
		const organization = await makeOrganization({ goals: 5 });
		const conflict = await start("infiltration", side(mole), side(organization));
		await wonWith(conflict.id, "b", "showOfStrength");
		await choose(conflict.id, { convert: 1 });
		const seduction = await waitFor(() => Object.values(setting("conflicts")).find((entry) => entry.lasting?.parent === conflict.id), { message: "the seduction" });
		await conflictAction("end", { id: conflict.id, winner: "a" });
		const over = await until(seduction.id, (entry) => entry.status === "ended", "the seduction to end");
		expect(over.winner).toBe("none");
	});

	it("a Showdown is fought out: survive it and the Lead rises 2, lose it and the Prey wins with dice (p380)", async () => {
		const mole = await makeActor("agent");
		const organization = await makeOrganization();
		const boss = await makeActor("npc", { name: "Smoke boss", system: { category: "special", organization: { id: organization.id } } });
		const conflict = await start("infiltration", side(mole), side(organization));
		await wonWith(conflict.id, "b", "securitySweep", { lead: 5 });
		const pending = await choose(conflict.id, { showdown: 1 });
		has(pending.fight, { kind: "showdown", status: "pending" });
		const blocked = await conflictAction("nextRound", { id: conflict.id });
		expect(blocked?.warning).toBe("spycraft.conflictScenes.fightFirst");
		const app = await tracker(conflict.id);
		expect(app.element.querySelector("[data-action=startFight]"), "Start the fight").toBeTruthy();
		expect(app.element.querySelector("[data-action=nextRound]"), "no next round yet").toBe(null);
		expectClean(app.element, "the Showdown to start");
		// The GC ticks the boss; with no tokens on a scene, it's fought by hand.
		answerDialog(async (_dialog, element) => {
			element.querySelector(`input[name="${boss.id}"]`).checked = true;
			return "ok";
		});
		await conflictAction("startFight", { id: conflict.id });
		const running = await until(conflict.id, (entry) => entry.fight?.status === "running", "the fight");
		expect(running.fight.fighters).toEqual({ predator: [mole.uuid], prey: [boss.uuid] });
		await conflictAction("settleFight", { id: conflict.id, preyOut: true });
		const survived = getConflict(conflict.id);
		expect(survived.status).toBe("active");
		expect(survived.lead).toBe(7);
		// A second Showdown the infiltrator loses.
		await wonWith(conflict.id, "b", "securitySweep", { lead: 5 });
		await choose(conflict.id, { showdown: 1 });
		await force(conflict.id, { fight: { status: "running", fighters: { predator: [mole.uuid], prey: [boss.uuid] } } });
		const count = game.messages.size;
		await conflictAction("settleFight", { id: conflict.id, predatorOut: true });
		const lost = await until(conflict.id, (entry) => entry.status === "ended", "the infiltration to end");
		expect(lost.winner).toBe("b");
		const note = await diceNote(count);
		expect(flagOf(note, "eventBudget").left).toBe(lost.lead);
	}, SLOW);

	it("a Confront's fight decides the manhunt as its combat ends, the Prey ambushing (p387)", async () => {
		const hunter = await makeActor("agent");
		const hunted = await makeActor("agent");
		const conflict = await start("manhunt", side(hunter), side(hunted));
		await force(conflict.id, { sides: { b: { org: { tools: 3 } } } });
		await wonWith(conflict.id, "b", "noWitnesses");
		await choose(conflict.id, { confront: 1 });
		await conflictAction("startFight", { id: conflict.id });
		const running = await until(conflict.id, (entry) => entry.fight?.status === "running", "the fight");
		expect(running.fight.fighters).toEqual({ predator: [hunter.uuid], prey: [hunted.uuid] });
		has(hunted.getFlag(SYSTEM_ID, "ambush"), { side: "ambushers", initiative: 2, sneak: 1 }, "the Prey's quick ambush");
		// Its combat ends with the hunter down: the Prey wins.
		const combat = await CONFIG.Combat.documentClass.create({});
		await force(conflict.id, { fight: { combat: combat.id } });
		// Mission gear left behind for the fight (p387; M123) comes back as its combat ends.
		const [rifle] = await hunter.createEmbeddedDocuments("Item", [{ name: "Rifle", type: "weapon", flags: { [SYSTEM_ID]: { confrontAside: combat.id } } }]);
		expect(hunter.items.get(rifle.id).system.setAside, "set aside for the fight").toBe(true);
		await hunter.toggleStatusEffect("unconscious", { active: true });
		await combat.delete();
		const ended = await until(conflict.id, (entry) => entry.status === "ended", "the manhunt to end");
		expect(ended.winner).toBe("b");
		await cardWith(loc("spycraft.conflictScenes.fightOver.confront.prey"));
		await waitFor(() => hunter.items.get(rifle.id)?.getFlag(SYSTEM_ID, "confrontAside") === undefined, { message: "the mark cleared" });
		expect(hunter.items.get(rifle.id).system.setAside).toBe(false);
	}, SLOW);

	it("Free Time's late return is rolled from the Intel window, and failing it unmasks the infiltrator (p379)", async () => {
		const mole = await makeActor("agent");
		const organization = await makeOrganization();
		const conflict = await start("infiltration", side(mole), side(organization));
		await force(conflict.id, { sides: { a: { covers: [3] } } });
		await wonWith(conflict.id, "a", "stepOut", { lead: 4 });
		await choose(conflict.id, { freeTime: 1 });
		const effect = await waitFor(() => intelStore().effects.find((entry) => entry.kind === "freeTime"), { message: "the Free Time" });
		expect(effect.conflictId).toBe(conflict.id);
		// 20 + 4 × Goals 2.
		expect(effect.dc).toBe(28);
		await IntelApp.open();
		const app = await waitFor(() => {
			const open = foundry.applications.instances.get(INTEL_ID);
			return open?.rendered && open.element?.querySelector("[data-action=lateReturn]") ? open : null;
		}, { message: "the late return button" });
		expectClean(app.element, "the Intel window");
		const count = game.messages.size;
		await conflictAction("lateReturn", { effect: effect.id, failed: true });
		const ended = await until(conflict.id, (entry) => entry.status === "ended", "the infiltration to end");
		expect(ended.winner).toBe("b");
		expect(flagOf(await diceNote(count), "eventBudget").left).toBe(ended.lead);
		expect(intelStore().effects.some((entry) => entry.id === effect.id), "the Free Time spent").toBe(false);
	}, SLOW);

	it("an interrogation's end makes a later one easier, or bars it (p384)", async () => {
		const cop = await makeActor("agent");
		const suspect = await makeActor("npc");
		const first = await start("interrogation", side(cop), side(suspect));
		await conflictAction("end", { id: first.id, winner: "a" });
		await waitFor(() => intelStore().effects.find((entry) => entry.kind === "cracked"), { message: "the cracked effect" });
		const again = await start("interrogation", side(cop), side(suspect));
		expect(again.lead, "2 lower, at least 1").toBe(Math.max(1, first.lead - 2));
		await conflictAction("end", { id: again.id, winner: "b" });
		await waitFor(() => intelStore().effects.find((entry) => entry.kind === "barred" && entry.conflict === "interrogation"), { message: "the bar" });
		const answer = await game.system.api.startConflict({ type: "interrogation", name: "Smoke barred", sides: { a: side(cop), b: side(suspect) } });
		expect(answer?.warning).toBe("spycraft.conflict.barred");
	});

	it("a manhunt called off for its publicity bars its hunter from any manhunt, and says so (p384; F-046)", async () => {
		const hunter = await makeActor("agent", { name: "Smoke loud hunter" });
		const [first, second] = await Promise.all([makeActor("npc", { name: "Smoke first quarry" }), makeActor("npc", { name: "Smoke second quarry" })]);
		const store = foundry.utils.deepClone(setting("intel"));
		store.effects = [...(store.effects ?? []), { id: foundry.utils.randomID(), kind: "barred", conflict: "manhunt", by: [first.uuid], against: [hunter.uuid], any: true }];
		await setSetting("intel", store);
		const answer = await game.system.api.startConflict({ type: "manhunt", name: "Smoke loud hunt", sides: { a: side(hunter), b: side(second) } });
		expect(answer?.warning, "the publicity's bar, against another Prey too").toBe("spycraft.conflict.barredPublicity");
	});

	it("a Romance plays a round each mission it's active, and its end completes or fails it (p60)", async () => {
		const agent = await makeActor("agent");
		const flame = await makeActor("npc", { name: "Smoke flame" });
		const [romance] = await agent.createEmbeddedDocuments("Item", [{
			name: "Smoke romance", type: "subplot", system: { kind: "romance", active: true, missionsActive: 1, npc: flame.uuid }
		}]);
		expect(subplotButton(romance, true)).toBe("romance");
		const { playRomance } = await import("../../module/actions/conflict-scenes.js");
		const answer = await playRomance(romance);
		const seduction = getConflict(answer.id);
		has(seduction, { type: "seduction", lasting: { kind: "romance", subplot: romance.uuid, granted: 1, left: 0 } });
		expect(seduction.sides.a.roller).toBe(agent.uuid);
		expect(seduction.sides.b.roller).toBe(flame.uuid);
		// One round a mission.
		await force(seduction.id, { step: "outside" });
		await conflictAction("nextRound", { id: seduction.id });
		expect(getConflict(seduction.id).step).toBe("held");
		const again = await conflictAction("romance", { subplot: romance.uuid, npc: flame.uuid });
		expect(again?.warning).toBe("spycraft.conflictScenes.romanceDone");
		await romance.update({ "system.missionsActive": 2 });
		await playRomance(romance);
		expect(getConflict(seduction.id).step).toBe("choose");
		await conflictAction("end", { id: seduction.id, winner: "a" });
		await waitFor(() => romance.system.completed, { message: "the Romance to complete" });
	}, SLOW);
});
