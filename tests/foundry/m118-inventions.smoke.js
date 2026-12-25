/**
 * M118: inventions and building leftovers. An invented poison joins the team's gear picks with 3 doses (p154, p156);
 * a vaccine is a Pharmacology task with its disease's numbers, and its Vaccinate cures it (p156–157); Genetics,
 * Pharmacology and Super-Science retries linger per Challenge (p154, p157); growing food (p154); a slow structure's
 * threat and error on the cash ledger, and its repair from Game Control's Mission page (p153); Chemistry works on acids and
 * explosives, which go off on their builder when the task fails for good (p151–152); Table 4.8's scenery saves
 * (p226); and R&R's Interest (p151).
 */
import { pickCatalog } from "../../module/apps/pack-entries.js";
import { cashOf } from "../../module/actions/cash.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { removeStatuses } from "../../module/actions/conditions.js";
import { contagionEffect, exposeTo, hazardsOf } from "../../module/actions/hazards.js";
import { VACCINE_FLAG, repairStructure } from "../../module/actions/inventions.js";
import { TEAM_GEAR_FLAG } from "../../module/actions/team-gear.js";
import { cardState, commitCheckChange } from "../../module/chat/check-card.js";
import { postTaskCard } from "../../module/chat/task-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { POISON_FLAG } from "../../module/rules/covert-gear.js";
import { inventedContagion, vaccineTask } from "../../module/rules/inventions.js";
import { gearPlayContext, runGearPlay } from "../../module/sheets/gear-play.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, makeActor, stage, waitFor } from "./harness.js";
import { advanceClock, applyResult, cardWith, clickCard, closeGameControl, everyDie, fillNext, loc, newMessage, openGameControl, releaseTargets, rollGcCheck, withDice } from "./helpers.js";

/** A task card's state. */
const taskOf = (message) => game.messages.get(message.id)?.flags?.[SYSTEM_ID]?.complexTask ?? null;

/** Roll a task card's next Challenge with every die on a face, and return its check card. */
async function rollChallenge(task, face) {
	const before = game.messages.size;
	return withDice(everyDie(face), async () => {
		await clickCard(task, "[data-task-action=roll]");
		return newMessage(before, (message) => cardState(message)?.complexTask?.message === task.id, "the Challenge");
	});
}

/** A poison of 1d4 days, DC 12: 1d4 lethal, then bleeding. */
const POISON = {
	kind: "poison", onset: 1, save: 1,
	primary: [{ type: "lethal", grade: 1 }],
	secondary: [{ type: "condition", condition: "bleeding" }]
};

/** An agent's explosive: 2d6, 10-ft. blast, Complexity 15/+0. */
const explosive = (data = {}) => foundry.utils.mergeObject({
	name: "Smoke Charge", type: "weapon",
	system: { category: "explosive", damage: "2d6", qualities: "BLS (10 ft.)", complexity: "15/+0", caliber: 1 }
}, data);

describe("m118 inventions", () => {
	it("an invented poison joins the maker's gear and the team's picks, with 3 doses and no antidotes (p154, p156)", async () => {
		const agent = await makeActor("agent");
		const task = await postTaskCard({
			actor: agent.uuid, skill: "science", check: "pharmacology", attribute: "int", dc: 1, challenges: 2, kind: "invention", name: "Smoke Venom",
			data: { type: "contagion", kind: "poison", design: POISON, name: "Smoke Venom", extraError: 0, done: false, caliber: 1, timeFactor: 1 }
		});
		for (let index = 0; index < 2; index++) {
			await rollChallenge(task, 15);
			await waitFor(() => taskOf(task).progress?.done === index + 1, { message: `Challenge ${index + 1}` });
		}
		await waitFor(() => taskOf(task).invention?.done, { message: "the poison made" });
		const id = taskOf(task).invention.contagion;
		const own = await waitFor(() => agent.items.find((item) => item.name === "Smoke Venom"), { message: "the maker's copy" });
		expect(own.system.gearKind).toBe("poison");
		expect(own.getFlag(SYSTEM_ID, POISON_FLAG)).toEqual({ doses: 3, antidotes: 0 });
		expect(own.getFlag(SYSTEM_ID, "contagion")).toBe(id);
		const play = gearPlayContext(own);
		expect(play.buttons.map((entry) => entry.play), "a dose, no antidote").toContain("dose");
		expect(play.buttons.map((entry) => entry.play)).not.toContain("antidote");
		stage("the team's copy");
		const team = await waitFor(() => game.items.find((item) => item.getFlag(SYSTEM_ID, TEAM_GEAR_FLAG) && item.name === "Smoke Venom"), { message: "the world's copy" });
		expect(team.ownership.default).toBe(CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER);
		expect(team.folder?.getFlag(SYSTEM_ID, TEAM_GEAR_FLAG)).toBe(true);
		expect(team.system.caliber).toBe(own.system.caliber);
		const catalog = await pickCatalog({ world: true });
		expect(catalog.find((entry) => entry.uuid === team.uuid)?.category, "a Tradecraft gear pick").toBe("T");
	});

	it("a vaccine takes its disease's Genetics numbers, with Pharmacology's retry rise (p156–157)", async () => {
		const agent = await makeActor("agent");
		const count = game.messages.size;
		fillNext({});
		fillNext({ choice: "vaccine" });
		fillNext({ id: "disease.influenza", steps: 0 });
		expect(await rollSkillCheck(agent, "science", { check: "pharmacology" })).toBeFalsy();
		const task = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.complexTask, "the task card");
		const expected = vaccineTask("disease.influenza");
		const state = taskOf(task);
		expect(`${state.invention.type} ${state.invention.contagion} DC ${state.dc} ${state.need} rise ${state.retryRise}`)
			.toBe(`vaccine disease.influenza DC ${expected.dc} ${expected.challenges} rise 2`);
	});

	it("a finished vaccine's Vaccinate cures its disease (p156)", async () => {
		const agent = await makeActor("agent");
		const task = await postTaskCard({
			actor: agent.uuid, skill: "science", check: "pharmacology", attribute: "int", dc: 1, challenges: 2, kind: "invention", name: "Vaccine",
			data: { type: "vaccine", contagion: "disease.influenza", kind: "disease", name: "Influenza", extraError: 0, done: false, caliber: 1, timeFactor: 1 }
		});
		for (let index = 0; index < 2; index++) {
			await rollChallenge(task, 15);
			await waitFor(() => taskOf(task).progress?.done === index + 1, { message: `Challenge ${index + 1}` });
		}
		const vaccine = await waitFor(() => agent.items.find((item) => item.getFlag(SYSTEM_ID, VACCINE_FLAG) === "disease.influenza"), { message: "the vaccine" });
		expect(gearPlayContext(vaccine).buttons.map((entry) => entry.play)).toContain("vaccinate");
		await exposeTo(agent, "disease.influenza", "smoke");
		expect(hazardsOf(agent).contagions.map((entry) => entry.contagion)).toEqual(["disease.influenza"]);
		// Aimed at no one: releaseTargets also drops a token whose scene an earlier test deleted, which un-targeting throws on.
		releaseTargets();
		await runGearPlay(vaccine, "vaccinate");
		await waitFor(() => !hazardsOf(agent).contagions.length, { message: "cured" });
	});

	it("a Science retry adds 2 until its Challenge is done, and the roll adds none of its own (p154, p157)", async () => {
		const agent = await makeActor("agent");
		const task = await postTaskCard({
			actor: agent.uuid, skill: "science", check: "genetics", attribute: "int", dc: 60, challenges: 2, retryRise: 2, name: "Smoke culture"
		});
		const first = await rollChallenge(task, 5);
		await waitFor(() => taskOf(task).progress?.errorIncrease === 2, { message: "the first miss's rise" });
		const second = await rollChallenge(task, 5);
		expect(cardState(second).error - cardState(first).error, "2 more on the retry").toBe(2);
		await waitFor(() => taskOf(task).progress?.errorIncrease === 4, { message: "the second miss's rise" });
	});

	it("growing food: the result in man-days, in a month (p154)", async () => {
		const agent = await makeActor("agent");
		const card = await rollGcCheck(agent, "science", "genetics", { more: [{ choice: "food" }], natural: 15 });
		expect(cardState(card).apply.kind).toBe("food");
		const days = cardOutcome(cardState(card)).result;
		await applyResult(card);
		await cardWith(loc("spycraft.invention.foodGrown", { days, time: `1 ${loc("spycraft.building.unitOne.month")}` }));
	});

	it("a slow structure's threat gives back a quarter, and its error costs one (p153)", async () => {
		const agent = await makeActor("agent", { system: { wealth: { spendingCash: 4 } } });
		const start = cashOf(agent).onHand;
		const data = {
			type: "structure", permanent: true, cost: 4000, threatRefund: 1000, errorCost: 25, squares: 4, material: "wood", weeks: 1, minutes: null,
			name: "Smoke Hut", extraError: 0, done: false
		};
		const easy = await postTaskCard({ actor: agent.uuid, skill: "science", check: "engineering", attribute: "int", dc: 1, challenges: 2, kind: "invention", name: "Smoke Hut", data });
		const threat = await rollChallenge(easy, 20);
		expect(cardState(threat).apply.kind).toBe("structure");
		await applyResult(threat);
		await waitFor(() => cashOf(agent).onHand === start + 1000, { message: "the threat's refund" });
		const hard = await postTaskCard({ actor: agent.uuid, skill: "science", check: "engineering", attribute: "int", dc: 40, challenges: 2, kind: "invention", name: "Smoke Hut", data });
		const error = await rollChallenge(hard, 1);
		await applyResult(error);
		await waitFor(() => cashOf(agent).onHand === start + 1000 - 25, { message: "the error's cost" });
	});

	it("repairs a structure for $250 and 4 hours a square, and calls one with every square broken destroyed (p153)", async () => {
		fillNext({ name: "Smoke Wall", squares: 2, total: 0, payer: "" });
		await repairStructure();
		await cardWith(loc("spycraft.invention.repaired", { name: "Smoke Wall", squares: 2, cost: "$500", hours: 8 }));
		fillNext({ name: "Smoke Ruin", squares: 4, total: 4, payer: "" });
		await repairStructure();
		await cardWith(loc("spycraft.invention.destroyed", { name: "Smoke Ruin" }));
		stage("the GC's button");
		const panel = await openGameControl("mission");
		expect(panel.element.querySelector(".tab[data-tab=mission] [data-action=repairStructure]")?.textContent.trim()).toBe(loc("spycraft.invention.repairButton"));
		await closeGameControl(panel);
	});

	it("Chemistry repairs an explosive, which Mechanics no longer does (p139, p151)", async () => {
		const agent = await makeActor("agent");
		const [charge] = await agent.createEmbeddedDocuments("Item", [explosive({ system: { failedSaves: 1 } })]);
		fillNext({});
		expect(await rollSkillCheck(agent, "mechanics", { check: "repair" }), "nothing Mechanics repairs").toBeFalsy();
		const card = await rollGcCheck(agent, "science", "chemistry", { more: [{ choice: "repair" }] });
		expect(`${cardState(card).apply.kind} ${cardState(card).apply.item}`).toBe(`repair ${charge.uuid}`);
		expect(cardState(card).dc).toBe(15);
	});

	it("a Chemistry build that fails for good sets the explosive off on its builder (p152)", async () => {
		const agent = await makeActor("agent");
		const [charge] = await agent.createEmbeddedDocuments("Item", [explosive()]);
		const task = await postTaskCard({
			actor: agent.uuid, skill: "science", check: "chemistry", attribute: "int", dc: 40, challenges: 2, kind: "build", name: "Build: charge",
			data: {
				check: "science.chemistry", name: charge.name, items: [charge.uuid], types: ["weapon"], size: "M", error: 0, cost: 0,
				time: { formula: "1", unit: "hour" }, level: "medium", tableDc: 15, housing: "", done: false, made: []
			}
		});
		const card = await rollChallenge(task, 1);
		const vitality = agent.system.vitality.value;
		expect(await commitCheckChange(card, { type: "error", dice: 1 }), "the GC's critical failure").toBe(true);
		await waitFor(() => taskOf(task).progress?.failed, { message: "the task failed" });
		await cardWith(loc("spycraft.building.failedTitle", { name: charge.name }));
		await waitFor(() => agent.system.vitality.value < vitality, { message: "the builder hurt" });
	});

	it("a bomb's build that fails for good sets it off on its builder (p152)", async () => {
		const agent = await makeActor("agent");
		const [raw] = await agent.createEmbeddedDocuments("Item", [explosive({ name: "Smoke ANFO", system: { explosiveForm: "raw" } })]);
		const task = await postTaskCard({
			actor: agent.uuid, skill: "science", check: "chemistry", attribute: "int", dc: 40, challenges: 2, name: "Smoke bomb",
			bomb: { explosive: raw.id, units: 2, parts: [], error: 0, made: null }
		});
		const card = await rollChallenge(task, 1);
		const vitality = agent.system.vitality.value;
		expect(await commitCheckChange(card, { type: "error", dice: 1 })).toBe(true);
		await cardWith(loc("spycraft.explosives.bombFailed", { weapon: "Smoke ANFO" }));
		await waitFor(() => agent.system.vitality.value < vitality, { message: "the builder hurt" });
	});

	it("smashed scenery saves with its Table 4.8 bonus, and one above the smasher's Strength is refused (p118, p226)", async () => {
		const agent = await makeActor("agent");
		const card = await rollGcCheck(agent, "athletics", "smash", { more: [{ choice: "scenery" }, { material: "wood", measure: "thickness:inch2" }], natural: 15 });
		expect(cardState(card).apply.scenery.bonus, "wood, 2 in.").toBe(8);
		const label = cardState(card).apply.scenery.label;
		await withDice([[1, 20]], async () => {
			await applyResult(card);
			// The card escapes the line's apostrophe, so it looks for the part before it.
			await cardWith(loc("spycraft.smash.sceneryBroken", { target: label }).split("'")[0]);
		});
		const count = game.messages.size;
		expect(await rollGcCheck(agent, "athletics", "smash", { more: [{ choice: "scenery" }, { material: "steel", measure: "thickness:foot4" }] }), "steel, 4 ft.").toBeFalsy();
		expect(game.messages.size).toBe(count);
	});

	it("R&R takes +1 from an Interest when the box is ticked (p151)", async () => {
		// R&R can't be retried (p151), so each roll is a different agent's.
		const agent = await makeActor("agent", { system: { interests: ["Smoke chess"] } });
		const other = await makeActor("agent", { system: { interests: ["Smoke chess"] } });
		const plain = await rollGcCheck(agent, "resolve", "rAndR", { natural: 10 });
		const helped = await rollGcCheck(other, "resolve", "rAndR", { values: { rAndRInterest: true }, natural: 10 });
		expect(cardOutcome(cardState(helped)).result - cardOutcome(cardState(plain)).result).toBe(1);
	});

	it("a contagion's bleeding may begin again even where a wound was bleeding already (Table 2.41 **, p155)", async () => {
		const agent = await makeActor("agent", { name: "Smoke Bleeding Bleeder" });
		await agent.toggleStatusEffect("bleeding", { active: true });
		await contagionEffect(agent, inventedContagion(POISON).secondary.effect, "Smoke Venom");
		await removeStatuses(agent, ["bleeding"]);
		await waitFor(() => agent.getFlag(SYSTEM_ID, "bleedRelapse"), { message: "the stopped bleed noted" });
		stage("a new wound, and then the hour's 1");
		await agent.toggleStatusEffect("bleeding", { active: true });
		await withDice([[1, 6]], () => advanceClock(3600 + 60));
		await waitFor(() => !agent.getFlag(SYSTEM_ID, "bleedRelapse"), { message: "the bleeding begun again" });
		await waitFor(() => agent.effects.some((effect) => effect.getFlag(SYSTEM_ID, "relapse")?.source === "Smoke Venom"), { message: "the wound's bleeding marked" });
		await removeStatuses(agent, ["bleeding"]);
		await waitFor(() => agent.getFlag(SYSTEM_ID, "bleedRelapse"), { message: "noted again" });
	});

	it("a contagion's bleeding, once stopped, may begin again each hour on a 1 in 6 (Table 2.41 **, p155)", async () => {
		const agent = await makeActor("agent", { name: "Smoke Bleeder" });
		// The secondary phase of an invented poison: bleeding, until stopped.
		await contagionEffect(agent, inventedContagion(POISON).secondary.effect, "Smoke Venom");
		expect(agent.statuses.has("bleeding")).toBe(true);
		stage("stopped");
		const count = game.messages.size;
		await removeStatuses(agent, ["bleeding"]);
		await waitFor(() => agent.getFlag(SYSTEM_ID, "bleedRelapse"), { message: "the stopped bleed noted" });
		const card = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.bleedRelapseCard, "the GC's card");
		expect(card.content).toContain("Smoke Venom");
		stage("two hours, neither a 1");
		const noted = agent.getFlag(SYSTEM_ID, "bleedRelapse").checked;
		await withDice([[4, 6], [6, 6]], () => advanceClock(2 * 3600 + 60));
		await waitFor(() => agent.getFlag(SYSTEM_ID, "bleedRelapse")?.checked === noted + 2 * 3600, { message: "two hours rolled for" });
		expect(agent.statuses.has("bleeding"), "still stopped").toBe(false);
		stage("the next hour's 1");
		await withDice([[1, 6]], () => advanceClock(3600));
		await waitFor(() => agent.statuses.has("bleeding"), { message: "the bleeding back" });
		expect(agent.getFlag(SYSTEM_ID, "bleedRelapse"), "the hours start over when it's next stopped").toBeFalsy();
		stage("stopped again, and ended by the GC");
		await removeStatuses(agent, ["bleeding"]);
		await waitFor(() => agent.getFlag(SYSTEM_ID, "bleedRelapse"), { message: "noted again" });
		const again = game.messages.contents.findLast((message) => message.flags?.[SYSTEM_ID]?.bleedRelapseCard);
		await clickCard(again, "[data-bleed-relapse-action=end]");
		await waitFor(() => !agent.getFlag(SYSTEM_ID, "bleedRelapse"), { message: "the relapses ended" });
		await withDice([[1, 6]], () => advanceClock(3600));
		expect(agent.statuses.has("bleeding")).toBe(false);
		// Bleeding from a wound carries no such flag.
		await agent.toggleStatusEffect("bleeding", { active: true });
		await agent.toggleStatusEffect("bleeding", { active: false });
		expect(agent.getFlag(SYSTEM_ID, "bleedRelapse")).toBeFalsy();
	});
});
