/**
 * M58: skill-check side rules. Climbing's Defense and its check after damage (p115), a surprise check's bonus
 * (p20–23, p325), Profession in place of Bluff (p148), a stashed item found by a search (p161–162), a directed check's
 * synergy (p94), Appraise's estimate (p112) and catching yourself in a fall (p116).
 */
import { rollSkillCheck } from "../../module/actions/check.js";
import { addStatus } from "../../module/actions/conditions.js";
import { applyDamage } from "../../module/actions/damage.js";
import { teachWatchers } from "../../module/actions/directed.js";
import { stashedItems } from "../../module/actions/stash.js";
import { cardState } from "../../module/chat/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, messagesSince, stage, waitFor } from "./harness.js";
import { agentWithGear, applyResult, clickCard, everyDie, fillNext, loc, newMessage, releaseTargets, tokenOf, tokensDrawn, viewScene, withDice } from "./helpers.js";

const modifier = (card, label) => cardState(card).modifiers.find((entry) => entry.label === label);

describe("M58 skill-check side rules", () => {
	it("climbing costs the Dex bonus to Defense under 5 Athletics ranks, and damage calls for the Climb again (p115)", async () => {
		const agent = await makeActor("agent", { system: { attributes: { dex: { base: 16 } } } });
		const defense = agent.system.defense.total;
		await addStatus(agent, "climbing");
		await waitFor(() => agent.system.defense.total === defense - 3, { message: `Defense ${agent.system.defense.total} from ${defense}` });
		const count = game.messages.size;
		await applyDamage(agent, { amounts: [4], types: ["lethal"], ignoreDr: true });
		await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.footing?.check === "climb", "the Climb card");
	});

	it("a check to decide surprise takes the character's surprise bonus (Clever, p20; p325)", async () => {
		const agent = await makeActor("agent");
		await giveItems(agent, "talents", ["Clever"]);
		await waitFor(() => agent.system.surprise > 0, { message: "the surprise bonus" });
		fillNext({ surprise: true });
		const card = await withDice(everyDie(10), () => rollSkillCheck(agent, "sneak", { check: "hide" }));
		expect(modifier(card, "surprise")?.value).toBe(agent.system.surprise);
	});

	it("posing as a profession uses the Profession bonus for Falsify/Disguise (p148)", async () => {
		// A plain test agent has no Career Levels, so no ranks: give it 3 Soldier levels first.
		const agent = await agentWithGear([]);
		// A misc bonus too, so Profession's bonus differs from Bluff's.
		await agent.update({ "system.skills.profession.bought": [4], "system.skills.profession.misc": 3 });
		await waitFor(() => agent.system.skills.profession.ranks >= 1, { message: "the Profession ranks" });
		// The Disguise check that makes the disguise; Deception takes it only once one is worn (M141, m141-checks).
		fillNext({ professionPose: true });
		const card = await withDice(everyDie(10), () => rollSkillCheck(agent, "falsify", { check: "disguise" }));
		const profession = Math.max(...agent.system.skills.profession.bonuses.map((entry) => entry.total));
		const own = agent.system.skills.falsify.bonuses.find((entry) => entry.attribute === "wis").total;
		expect(modifier(card, "profession")?.value).toBe(profession - own);
	});

	it("a stashed item keeps its result, and a search aimed at its carrier finds it for the GC (p161–162)", async () => {
		releaseTargets();
		const agent = await makeActor("agent");
		const [pistol] = await giveItems(agent, "weapons", ["Glock 17, 9mm P"]);
		const guard = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: agent, x: 4, y: 4 }, { actor: guard, x: 6, y: 4 }]);
		await tokensDrawn(agent, guard);
		stage("stashing");
		fillNext({ dc: "5" });
		// The detection window, then the item's choice.
		answerDialog(() => undefined);
		const stash = await withDice(everyDie(12), () => rollSkillCheck(agent, "sleightOfHand", { check: "stashItemPerson" }));
		answerDialog((_dialog, element) => {
			element.querySelector("[name=choice]").value = pistol.id;
		});
		await clickCard(stash, "[data-card-extra=stashMark]");
		await waitFor(() => stashedItems(agent).some((entry) => entry.id === pistol.id), { message: "the stashed pistol" });
		stage("searching");
		tokenOf(agent).setTarget(true, { releaseOthers: true });
		fillNext({ dc: "5" });
		const search = await withDice(everyDie(20), () => rollSkillCheck(guard, "search", { check: "perception" }));
		expect(cardState(search).stashSpot?.items?.length).toBe(1);
		const count = game.messages.size;
		await clickCard(search, "[data-card-extra=stashSpot]");
		await newMessage(count, (message) => message.content.includes(pistol.name), "the GC's finding");
	});

	it("a directed check's synergy goes on the watcher's next identical check alone (p94)", async () => {
		const watcher = await makeActor("agent");
		await teachWatchers({ skill: "analysis", check: "appraise", ranks: 8, critical: false, watchers: [{ id: watcher.uuid, bonus: 2 }] });
		fillNext({ dc: "15" });
		const first = await withDice(everyDie(10), () => rollSkillCheck(watcher, "analysis", { check: "appraise" }));
		expect(cardState(first).modifiers.some((entry) => entry.type === "synergy" && entry.value === 2), JSON.stringify(cardState(first).modifiers)).toBe(true);
		await waitFor(() => !watcher.getFlag(SYSTEM_ID, "directed")?.analysis_appraise, { message: "the synergy used" });
	});

	it("Appraise's Apply gives the appraiser an estimate of the value the GC enters (p112)", async () => {
		const agent = await makeActor("agent");
		fillNext({ dc: "5" });
		const card = await withDice(everyDie(18), () => rollSkillCheck(agent, "analysis", { check: "appraise" }));
		answerDialog((_dialog, element) => {
			element.querySelector("input").value = "1000";
		});
		const count = game.messages.size;
		await applyResult(card);
		const note = await newMessage(count, (message) => message.content.includes(loc("spycraft.appraise.estimate", { name: agent.name, estimate: "" }).trim().split(" ")[0]), "the estimate");
		expect(Boolean(note)).toBe(true);
	});

	it("a Climb failed by 5 or more offers to catch yourself at the DC + 10, for 1d6 subdual (p115–116)", async () => {
		const agent = await makeActor("agent");
		// DC 4, rolled 2 with no kit: failed by 5 or more, so the catch is at DC 14, which an untrained 20 (capped at 15) makes.
		fillNext({ dc: "4" });
		const climb = await withDice(everyDie(2), () => rollSkillCheck(agent, "athletics", { check: "climb" }));
		const subdual = agent.system.subdual ?? 0;
		const count = game.messages.size;
		fillNext({});
		// The dice stay fixed until the catching check has posted.
		const caught = await withDice(everyDie(20), async () => {
			await clickCard(climb, "[data-card-extra=catchFall]");
			return newMessage(count, (message) => cardState(message)?.catchFall, "the catching check");
		});
		expect(cardState(caught).dc).toBe(14);
		await waitFor(() => (agent.system.subdual ?? 0) > subdual, {
			message: `the catch's subdual (${subdual} → ${agent.system.subdual}; ${messagesSince(count).map((message) => message.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 140)).join(" | ")})`
		});
	});
});
