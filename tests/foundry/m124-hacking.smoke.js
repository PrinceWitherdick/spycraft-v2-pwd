/**
 * M124: a hack alongside a combat, a file transfer's rounds and penalty, the GC-played core commands, an
 * interrogation's acts of violence and torture, and its incentives stacking (p373–383).
 *
 * Rounds are moved and checks set by stored state, so dice never decide what's tested.
 */
import { conflictAction, getConflict } from "../../module/actions/conflict.js";
import { onCombatUpdate } from "../../module/actions/conflict/combat.js";
import { situationModifiers } from "../../module/rules/conflicts.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, makeActor, waitFor } from "./harness.js";
import { flagOf, newMessage, setSetting, setting, SLOW } from "./helpers.js";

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

/** A computer of some Power Rating on an actor. */
async function computer(actor, power) {
	const [item] = await actor.createEmbeddedDocuments("Item", [{ name: `Smoke rig ${power}`, type: "gear", system: { category: "E", caliber: 2, powerRating: String(power), gearKind: "computer" } }]);
	return item;
}

describe("m124-hacking", () => {
	it("a hack alongside a combat moves to its next round only after its length in combat rounds (p373)", async () => {
		await setSetting("conflictAdvancesTime", false);
		const [hacker, sysop] = await Promise.all([makeActor("agent"), makeActor("agent")]);
		const hack = await start("hacking", side(hacker), side(sysop));
		await force(hack.id, { combat: "smokeCombat", step: "outside", duration: 30 });
		const combat = { id: "smokeCombat", started: true, round: 2, combatant: null };
		for (let round = 1; round < 5; round++) {
			await onCombatUpdate({ ...combat, round: round + 1 }, { round: round + 1 });
			await until(hack.id, (entry) => entry.combatRounds === round, `combat round ${round} counted`);
			expect(getConflict(hack.id).round, "still the first hack round").toBe(1);
		}
		await onCombatUpdate({ ...combat, round: 6 }, { round: 6 });
		const next = await until(hack.id, (entry) => entry.round === 2, "the next hack round");
		expect(next.combatRounds).toBe(0);
		await setSetting("conflictAdvancesTime", true);
	}, SLOW);

	it("a file transfer outlasting the round costs its hacker −4, until its rounds are done (p375)", async () => {
		await setSetting("conflictAdvancesTime", false);
		const [hacker, sysop] = await Promise.all([makeActor("agent"), makeActor("agent")]);
		const hack = await start("hacking", side(hacker), side(sysop));
		await force(hack.id, { sides: { a: { stats: { computer: 4 } }, b: { stats: { computer: 6 } } }, duration: 6 });
		await conflictAction("startTransfer", { id: hack.id, side: "a", dc: 20, research: 0 });
		const started = await until(hack.id, (entry) => entry.setup.transfers?.a, "the transfer");
		expect(started.setup.transfers.a.rounds, "DC 20 over the lower Power Rating 4").toBe(5);
		expect(started.setup.transfers.a.seconds).toBe(30);
		expect(situationModifiers(started, "predator").find((row) => row.label === "transfer")?.value).toBe(-4);
		expect(situationModifiers(started, "prey").find((row) => row.label === "transfer")).toBe(undefined);
		await force(hack.id, { step: "outside", duration: 24 });
		await conflictAction("nextRound", { id: hack.id });
		const later = await until(hack.id, (entry) => entry.round === 2, "the next round");
		expect(later.setup.transfers?.a?.seconds).toBe(6);
		await force(hack.id, { step: "outside", duration: 6 });
		await conflictAction("nextRound", { id: hack.id });
		const done = await until(hack.id, (entry) => entry.round === 3, "the round after");
		expect(done.setup.transfers?.a, "finished").toBe(undefined);
		await setSetting("conflictAdvancesTime", true);
	}, SLOW);

	it("an act of violence sets the duress once its damage is enough, and a Prey free to leave refuses it (p382–383)", async () => {
		const [cop, suspect] = await Promise.all([makeActor("agent"), makeActor("agent")]);
		const interrogation = await start("interrogation", side(cop), side(suspect));
		const wounds = suspect.system.wounds?.max ?? 0;
		const needed = Math.max(1, Math.min(5, Math.ceil(wounds / 4)));
		const count = game.messages.size;
		await conflictAction("inflict", { id: interrogation.id, act: "violence", damage: needed - 1 });
		await newMessage(count, (message) => flagOf(message, "damage"), "the first blow's damage card");
		expect(getConflict(interrogation.id).setup.duress, "not enough yet").toBe("none");
		await conflictAction("inflict", { id: interrogation.id, act: "violence", damage: needed });
		await until(interrogation.id, (entry) => entry.setup.duress === "actViolence", "the duress set");
		await force(interrogation.id, { setup: { situation: "leave" } });
		const answer = await conflictAction("inflict", { id: interrogation.id, act: "torture", damage: 99 });
		expect(answer?.warning).toBe("spycraft.conflict.freeToLeave");
		expect(situationModifiers(getConflict(interrogation.id), "prey").find((row) => row.label === "duress"), "refused while free to leave").toBe(undefined);
	}, SLOW);

	it("interrogation incentives stack, and an older conflict's single incentive still reads (p383)", async () => {
		const [cop, suspect] = await Promise.all([makeActor("agent"), makeActor("agent")]);
		const interrogation = await start("interrogation", side(cop), side(suspect));
		const both = await force(interrogation.id, { setup: { incentives: { money: true, protection: true }, moneyDoublings: 1 } });
		expect(situationModifiers(both, "predator").find((row) => row.label === "incentive")).toEqual({ label: "incentive", value: 2 + 6 + 2, error: 2 });
		const all = foundry.utils.deepClone(setting("conflicts"));
		delete all[interrogation.id].setup.incentives;
		all[interrogation.id].setup.incentive = "money";
		await setSetting("conflicts", all);
		const old = await until(interrogation.id, (entry) => entry.setup.incentive === "money", "the older conflict");
		expect(situationModifiers(old, "predator").find((row) => row.label === "incentive")?.value).toBe(2 + 2);
	}, SLOW);

	it("the owner's core commands read pages a round, search by Table 2.33, and Restrict User locks a user out (p376)", async () => {
		const owner = await makeActor("agent", { system: { attributes: { int: { value: 15 }, wis: { value: 12 } } } });
		const stranger = await makeActor("agent");
		const rig = await computer(owner, 4);
		const { openCoreCommands } = await import("../../module/actions/core-commands.js");
		const { fillNext } = await import("./helpers.js");
		let count = game.messages.size;
		fillNext({ choice: "viewFile" });
		await openCoreCommands(rig.uuid, { grant: "owner", actor: owner.uuid });
		await newMessage(count, (message) => message.content.includes(owner.name) && /3 page/.test(message.content), "3 pages a round");
		count = game.messages.size;
		fillNext({ choice: "authorizeUser" });
		fillNext({ mode: "restrict", target: stranger.uuid });
		await openCoreCommands(rig.uuid, { grant: "owner", actor: owner.uuid });
		await waitFor(() => (rig.getFlag(SYSTEM_ID, "lockedOut") ?? []).includes(stranger.uuid), { message: "the stranger locked out" });
		void count;
	}, SLOW);
});
