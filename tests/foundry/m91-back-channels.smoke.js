/**
 * M91: back channels. Sources' Request checks through informants (Sleuth, p47), skill training held to the Intel Phase
 * (p284), and Total Control's Caliber rise (p211).
 */
import { startSession } from "../../module/actions/action-dice.js";
import { PLEDGE_FLAG } from "../../module/rules/back-channels.js";
import { useFeatAction } from "../../module/actions/feat-rules.js";
import { setIntelPhase } from "../../module/actions/mission.js";
import { addPickItem, pickItemFlag } from "../../module/actions/pick-items.js";
import { postNote } from "../../module/chat/cards.js";
import { inIntelPhase } from "../../module/actions/campaign.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import { SLOW, fillNext, flagOf, linked, newMessage, setSetting, setting, withDice } from "./helpers.js";

/** An agent with levels in one compendium class. */
async function classAgent(name, levels) {
	const agent = await makeActor("agent", linked);
	const [cls] = await giveItems(agent, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	return agent;
}

/** The agent's action rule with this field, once their rules hold it. */
const actionWith = (agent, field) => waitFor(() => agent.system.rules?.find((rule) => rule.kind === "action" && rule[field]), {
	timeout: 20_000, message: `the ${field} action`
});

/** Run a test with the mission's Caliber and Intel Phase set, putting them back after. */
async function withMission({ caliber, intel }, run) {
	const was = { caliber: setting("missionCaliber"), intel: inIntelPhase() };
	await setSetting("missionCaliber", caliber);
	await setIntelPhase(intel);
	try {
		return await run();
	} finally {
		await setSetting("missionCaliber", was.caliber);
		await setIntelPhase(was.intel);
	}
}

/** The options of the next drop-down dialog, picking the one `pick` names (or the first). */
function readChoices(seen, pick) {
	answerDialog((_dialog, element) => {
		const select = element.querySelector("select[name=choice]");
		seen.push(...[...select.options].map((option) => option.textContent));
		const wanted = [...select.options].find((option) => pick && option.textContent.startsWith(pick));
		if (wanted) {
			select.value = wanted.value;
			select.dispatchEvent(new Event("change", { bubbles: true }));
		}
	});
}

describe("m91-back-channels", () => {
	it("Sources II asks for skill training outside the Intel Phase: a Reserve pick, no dice, the class level (p47)", async () => {
		const agent = await classAgent("Sleuth", 11);
		const action = await actionWith(agent, "sources");
		expect(action.sources).toEqual({ stage: 2, level: 11 });
		await agent.update({ "system.gear.reserve.picks.R": 1, "system.actionDice.value": 3 });
		await withMission({ caliber: 2, intel: false }, async () => {
			const count = game.messages.size;
			const clock = game.time.worldTime;
			fillNext({ kind: "skillTraining", caliber: "2", location: "city" });
			expect(await withDice([[20, 20]], () => useFeatAction(agent, action.ref))).toBe(true);
			const card = await newMessage(count, (message) => flagOf(message, "pickItem"), "the granted card");
			// The hour with the informants passes on the game clock (F-156).
			await waitFor(() => game.time.worldTime === clock + 3600, { message: "the clock an hour on" });
			expect(card.rolls[0].total).toBe(20 + agent.system.request);
			const flag = flagOf(card, "pickItem");
			expect([flag.category, flag.caliber, flag.kinds, flag.anyTime]).toEqual(["R", 2, ["skillTraining"], true]);
			expect(agent.system.gear.reserve.picks.R, "the Reserve pick spent").toBe(0);
			expect(agent.system.actionDice.value, "no action dice spent").toBe(3);

			// The card's item is skill training only, though it isn't the Intel Phase.
			const seen = [];
			readChoices(seen, "Skill training");
			const item = await addPickItem(card);
			expect(seen.length > 0 && seen.every((label) => label.startsWith("Skill training")), seen.join("; ")).toBe(true);
			expect(item?.name).toBe("Skill training");
			expect(await useFeatAction(agent, action.ref), "no Reserve pick left for it").toBe(false);
		});
	}, SLOW);

	it("Sources I asks only for a dossier, and an ordinary Resource pick brings no skill training outside the Intel Phase (p47, p284)", async () => {
		const agent = await classAgent("Sleuth", 2);
		const action = await actionWith(agent, "sources");
		expect(action.sources.stage).toBe(1);
		// Only a Resource pick: Sources I has nothing to fill it with.
		await agent.update({ "system.gear.reserve.picks.R": 1 });
		await withMission({ caliber: 2, intel: false }, async () => {
			expect(await useFeatAction(agent, action.ref), "a dossier needs a Tradecraft pick").toBe(false);
			const message = await postNote(agent, "A Request is granted.", { flags: pickItemFlag(agent, { category: "R", caliber: 2, source: "request" }) });
			const seen = [];
			readChoices(seen);
			await addPickItem(message);
			expect(seen.length > 0, "other Resources are offered").toBe(true);
			expect(seen.some((label) => label.startsWith("Skill training")), seen.join("; ")).toBe(false);
		});
	}, SLOW);

	it("Total Control raises the Caliber in the Intel Phase for 2 dice now and 2 each later session of the mission (p211)", async () => {
		const agent = await makeActor("agent", linked);
		const [feat] = await giveItems(agent, "feats", "Total Control");
		// Its prerequisites (career level 18, Office Gossip) don't matter here.
		await feat.update({ "system.waived": true });
		const action = await actionWith(agent, "caliberRise");
		const plain = await makeActor("agent", linked);
		await agent.update({ "system.actionDice.value": 4 });
		await withMission({ caliber: 2, intel: false }, async () => {
			expect(await useFeatAction(agent, action.ref), "not outside the Intel Phase").toBe(false);
			await setIntelPhase(true);
			answerDialog(() => "yes");
			expect(await useFeatAction(agent, action.ref)).toBe(true);
			await waitFor(() => setting("missionCaliber") === 3, { message: "the Caliber raised" });
			expect(agent.system.actionDice.value, "2 dice discarded").toBe(2);
			expect(agent.getFlag(SYSTEM_ID, PLEDGE_FLAG)?.mission).toBe(String(setting("missionCount")));
			expect(await useFeatAction(agent, action.ref), "once a mission").toBe(false);

			await startSession([agent, plain]);
			await waitFor(() => plain.system.actionDice.spent === 0 && agent.system.actionDice.spent === 0, { message: "the session started" });
			expect(agent.system.actionDice.value, "2 fewer this session").toBe(Math.max(0, plain.system.actionDice.value - 2));

			// The pledge goes with the mission.
			await setSetting("missionCount", (Number(setting("missionCount")) || 1) + 1);
			await startSession([agent, plain]);
			await waitFor(() => agent.system.actionDice.value === plain.system.actionDice.value, { message: "a full pool next mission" });
		});
	}, SLOW);
});
