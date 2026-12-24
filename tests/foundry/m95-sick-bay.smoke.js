/**
 * M95: patch-ups and pathogens. Bandage's First Aid with and without a first aid kit, and its halved error range in
 * combat (p174); a contagion's maker exposed by a Challenge's error, and Poison Basics keeping them safe (p157, p211);
 * Disease Basics' sample Possession (p210).
 */
import { useFeatAction } from "../../module/actions/feat-rules.js";
import { cardState } from "../../module/chat/check-card.js";
import { postTaskCard } from "../../module/chat/task-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, giveItems, it, makeActor, sceneWithTokens, waitFor } from "./harness.js";
import {
	SLOW, applyResult, cardWith, clickCard, everyDie, fight, fillNext, giveFeats, linked, loc, newMessage, rollGcCheck, setDc, tokenOf, tokensDrawn, withDice,
	workDone
} from "./helpers.js";

/** An agent of so many levels in a class, its prerequisites cleared. */
async function classAgent(name, levels) {
	const actor = await makeActor("agent", linked);
	const [cls] = await giveItems(actor, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	await actor.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	return actor;
}

/** A Level 6 agent down to 1 vitality, with room to heal more than First Aid gives back. */
async function hurtPatient(name) {
	const patient = await classAgent("Soldier", 6);
	await patient.update({ name });
	await waitFor(() => patient.system.vitality.max > 20, { message: "the patient's vitality" });
	await patient.update(patient.system.healthUpdate("vitality", 1));
	return patient;
}

/** First Aid on the targeted patient, set to succeed and applied; the vitality the patient regained. */
async function firstAid(healer, patient) {
	tokenOf(patient).setTarget(true, { releaseOthers: true });
	const card = await rollGcCheck(healer, "medicine", "firstAid", { values: { gearGrade: "1" } });
	expect(cardState(card).apply.kind).toBe("firstAid");
	const before = patient.system.vitality.value;
	await setDc(card, 1);
	await withDice(everyDie(2), () => applyResult(card));
	await cardWith(loc("spycraft.medicine.titles.firstAid", { name: patient.name }));
	await waitFor(() => patient.system.vitality.value !== before, { message: "the vitality healed" });
	return { card, gained: patient.system.vitality.value - before };
}

/** A task card's state. */
const taskOf = (message) => game.messages.get(message.id)?.flags?.[SYSTEM_ID]?.complexTask ?? null;

/** Brewing a weakening poison from Table 4.70, as the invention offer posts it (module/actions/inventions.js). */
const brewing = (agent) => postTaskCard({
	actor: agent.uuid, skill: "science", check: "pharmacology", attribute: "int", dc: 25, challenges: 2, name: "Smoke weakening poison", kind: "invention",
	data: { type: "known", contagion: "basic.weakeningPoison", kind: "poison", name: "Weakening poison", timeFactor: 1, caliber: 1, extraError: 0, done: false }
});

/** Roll the task's next Challenge from its card with every die on 1: an error. */
async function erringChallenge(task) {
	const count = game.messages.size;
	return withDice(everyDie(1), async () => {
		await clickCard(task, "[data-task-action=roll]");
		return newMessage(count, (message) => cardState(message)?.complexTask?.message === task.id, "the Challenge's card");
	});
}

describe("m95-sick-bay", () => {
	it("Bandage adds the healer's career level to First Aid only with a first aid kit (p174)", async () => {
		const healer = await classAgent("Soldier", 4);
		await giveFeats(healer, ["Bandage"]);
		const first = await hurtPatient("Smoke Bandaged");
		const second = await hurtPatient("Smoke Kitted");
		await sceneWithTokens([{ actor: healer, x: 2, y: 2 }, { actor: first, x: 3, y: 2 }, { actor: second, x: 2, y: 3 }]);
		await tokensDrawn(healer, first, second);
		await waitFor(() => healer.system.featEffects?.firstAidLevel && healer.system.careerLevel === 4, { message: "Bandage at Level 4" });

		const without = await firstAid(healer, first);
		expect(cardState(without.card).apply.kit, "no kit").toBe(false);
		expect(without.gained, "the patient's career level alone").toBe(6);

		await giveItems(healer, "gear", "First Aid Kit I");
		await waitFor(() => Object.keys(healer.system.loadout?.kits ?? {}).some((kit) => kit.toLowerCase() === "first aid kit"), { message: "the kit in the loadout" });
		const withKit = await firstAid(healer, second);
		expect(cardState(withKit.card).apply.kit, "a kit").toBe(true);
		expect(withKit.gained, "the healer's 4 levels too").toBe(6 + 4);
	}, SLOW);

	it("Bandage's Medicine error range rises by only 1 in combat (p174)", async () => {
		const healer = await classAgent("Soldier", 2);
		await giveFeats(healer, ["Bandage"]);
		// First Aid is once a scene for each patient, so the fight's check treats another.
		const patient = await hurtPatient("Smoke Calm");
		const other = await hurtPatient("Smoke Under Fire");
		await sceneWithTokens([{ actor: healer, x: 2, y: 2 }, { actor: patient, x: 3, y: 2 }, { actor: other, x: 2, y: 3 }]);
		await tokensDrawn(healer, patient, other);
		await waitFor(() => healer.system.featEffects?.medicineCombatHalf, { message: "Bandage's half error" });
		tokenOf(patient).setTarget(true, { releaseOthers: true });
		const calm = await rollGcCheck(healer, "medicine", "firstAid", { values: { gearGrade: "1" } });
		// That minute's work is over before the fight (p103): it would come into it otherwise.
		await workDone(healer, calm);
		const combat = await fight([tokenOf(healer), tokenOf(other)], [20, 10]);
		await combat.startCombat();
		tokenOf(other).setTarget(true, { releaseOthers: true });
		const pressed = await rollGcCheck(healer, "medicine", "firstAid", { values: { gearGrade: "1" } });
		expect(cardState(pressed).error - cardState(calm).error, "+1, not +2").toBe(1);
		await combat.delete();
	}, SLOW);

	it("a Challenge's error exposes a poison's maker to its lowest secondary effect, with no save (p157)", async () => {
		const maker = await makeActor("agent", linked);
		const task = await brewing(maker);
		const count = game.messages.size;
		await erringChallenge(task);
		await waitFor(() => (taskOf(task).erred ?? []).length === 1, { message: "the error counted" });
		const card = await newMessage(count, (message) => message.content.includes(loc("spycraft.sickBay.exposedTitle", { name: maker.name })), "the exposure card");
		expect(card.content).toContain("Weakening poison");
		// Weakening poison's secondary phase is 1d3 Str (Table 4.70).
		await waitFor(() => (maker.system.attributeDamage?.str?.temporary ?? 0) >= 1, { message: "the Strength damage" });
	}, SLOW);

	it("Poison Basics keeps the maker from poisoning themselves (p211)", async () => {
		const maker = await makeActor("agent", linked);
		await giveFeats(maker, ["Poison Basics"]);
		await waitFor(() => maker.system.featEffects?.labSafe?.includes("poison"), { message: "Poison Basics' lab safety" });
		const task = await brewing(maker);
		const count = game.messages.size;
		await erringChallenge(task);
		const card = await newMessage(count, (message) => message.content.includes(loc("spycraft.sickBay.exposedTitle", { name: maker.name })), "the safety card");
		expect(card.content).toContain("Poison Basics");
		expect(maker.system.attributeDamage?.str?.temporary ?? 0, "no Strength damage").toBe(0);
	}, SLOW);

	it("Disease Basics takes one disease sample Possession from Table 3.2 by career level (p210)", async () => {
		const agent = await classAgent("Soldier", 4);
		await giveFeats(agent, ["Disease Basics"]);
		const action = await waitFor(() => agent.system.rules?.find((rule) => rule.kind === "action" && rule.diseaseSample), { message: "the sample action" });
		fillNext({ choice: "disease.influenza" });
		expect(await useFeatAction(agent, action.ref)).toBe(true);
		const sample = await waitFor(() => agent.items.find((item) => item.system.pickKind === "diseaseSample"), { message: "the sample" });
		expect(sample.system.pick.source).toBe("possession");
		expect(sample.getFlag(SYSTEM_ID, "contagion")).toBe("disease.influenza");
		const slot = await waitFor(() => agent.system.loadout?.possessions?.slots?.find((entry) => entry.kind === "diseaseSample"), { message: "the sample's pick" });
		expect(slot.used, "the sample fills the feat's pick").toBe(1);
		const count = agent.items.size;
		expect(await useFeatAction(agent, action.ref), "a second sample").toBe(false);
		expect(agent.items.size).toBe(count);
	}, SLOW);
});
