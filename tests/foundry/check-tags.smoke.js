/**
 * M37: what the Flat-Footed, Hands-On and Language skill tags do (p103), and the threats and errors that carry on
 * to a character's next checks of the kind: Balance's on the same surface (p108), Awareness's and Perception's
 * together (p148, p158), and Canvass Area's in its area for the mission (p139).
 */
import { rollSkillCheck } from "../../module/actions/check.js";
import { endScene } from "../../module/actions/scene.js";
import { cardState } from "../../module/chat/check-card.js";
import { answerDialog, describe, expect, it, stage, waitFor } from "./harness.js";
import { agentWithGear, change, clickCard, everyDie, fight, fillNext, freshAgent, linked, loc, rendered, rollGcCheck, viewScene, withDice } from "./helpers.js";
import { expectClean } from "./sheet-checks.js";

describe("check-tags", () => {
	it("a Flat-Footed check failed in a fight offers a button that leaves its maker flat-footed (p103)", async () => {
		const agent = await freshAgent(linked);
		// Outside a fight the card isn't marked.
		const calm = await rollGcCheck(agent, "acrobatics", "balance", { values: { dc: 30 }, natural: 2 });
		expect(cardState(calm).flatFootedTag ?? false).toBe(false);
		await endScene();
		stage("the scene");
		await viewScene([{ actor: agent, x: 5, y: 5 }]);
		const token = await waitFor(() => canvas.tokens.placeables.find((placed) => placed.document.actorId === agent.id), { message: "the token" });
		stage("the fight");
		const combat = await fight([token], [15]);
		await combat.startCombat();
		// Everyone starts a fight flat-footed, which the agent's own turn ends, so the button's effect shows.
		await waitFor(() => !agent.statuses.has("flatFooted"), { message: "the agent's turn to clear flat-footed" });
		stage("the check");
		const card = await rollGcCheck(agent, "acrobatics", "balance", { values: { dc: 30 }, natural: 2 });
		expect(cardState(card).flatFootedTag).toBe(true);
		const element = await rendered(card, (html) => html.querySelector("[data-check-action=flatFooted]"));
		expectClean(element, "the failed Balance card");
		await clickCard(card, "[data-check-action=flatFooted]");
		await waitFor(() => agent.statuses.has("flatFooted"), { message: "flat-footed" });
		await waitFor(() => cardState(game.messages.get(card.id)).flatFootedSet, { message: "the card marked" });
		await combat.delete();
	}, { timeout: 120_000 });

	it("Hands-On is −4 with one hand, and Language cuts the result cap by 20 (p103)", async () => {
		const agent = await freshAgent();
		const both = await rollGcCheck(agent, "athletics", "climb", { values: { dc: 5 } });
		const one = await rollGcCheck(agent, "athletics", "climb", { values: { dc: 5, oneHand: true } });
		expect(cardState(one).bonus - cardState(both).bonus).toBe(-4);
		expect((await rendered(one)).innerText).toContain(loc("spycraft.checkTags.oneHandLine", { penalty: "−4" }));
		// F-025: the card's modifiers name the −4, not "Other", and the dialog's read-out lists it, so its parts add up.
		const modifiers = cardState(one).modifiers;
		expect(modifiers.find((entry) => entry.label === "handsOn")?.value, JSON.stringify(modifiers)).toBe(-4);
		expect(modifiers.some((entry) => entry.label === "unnamed" && entry.value), JSON.stringify(modifiers)).toBe(false);
		let readout = null;
		answerDialog((_dialog, element) => {
			change(element.querySelector("[name=dc]"), "5");
			change(element.querySelector("[name=oneHand]"), true);
			readout = {
				formula: element.querySelector(".spycraft-check-dialog__formula").textContent,
				breakdown: element.querySelector(".spycraft-check-dialog__breakdown").textContent
			};
		});
		await withDice(everyDie(10), () => rollSkillCheck(agent, "athletics", { check: "climb" }));
		expect(readout.breakdown, readout.breakdown).toContain(`${loc("spycraft.check.modifiers.handsOn")} −4`);
		const parts = [...readout.breakdown.matchAll(/([+−])(\d+)/g)].reduce((sum, [, sign, size]) => sum + (sign === "−" ? -1 : 1) * Number(size), 0);
		const [, sign, size] = readout.formula.match(/([+−]) (\d+)$/) ?? ["", "+", "0"];
		expect(parts, `${readout.formula} = ${readout.breakdown}`).toBe((sign === "−" ? -1 : 1) * Number(size));
		// Trained, since an untrained check's cap of 15 less 20 bars it (p90).
		const trained = await agentWithGear([]);
		await trained.update({ "system.skills.investigation.bought": [4, 1, 1] });
		await waitFor(() => trained.system.skills.investigation.ranks > 0, { message: "Investigation ranks" });
		const spoken = await rollGcCheck(trained, "investigation", "canvassArea", { values: { dc: 10 }, more: [{ place: "Docks" }] });
		const unspoken = await rollGcCheck(trained, "investigation", "canvassArea", { values: { dc: 10, noLanguage: true }, more: [{ place: "Docks" }] });
		expect(cardState(unspoken).cap).toBe(Math.max(0, cardState(spoken).cap - 20));
	});

	it("a Balance error adds 5 to the DC on the same surface until a Balance check succeeds (p108)", async () => {
		const agent = await freshAgent();
		const erred = await rollGcCheck(agent, "acrobatics", "balance", { values: { dc: 20 }, natural: 1 });
		expect(cardState(erred).dc).toBe(20);
		// Asked whether it's the same surface, the player says yes (the question defaults to no).
		fillNext({ dc: 5, retry: false });
		fillNext({}, "yes");
		const harder = await withDice([[15, 20]], () => rollSkillCheck(agent, "acrobatics", { check: "balance" }));
		expect(cardState(harder).dc).toBe(10);
		expect(cardState(harder).addedDc).toBe(5);
		expect((await rendered(harder)).innerText).toContain(loc("spycraft.lingering.line", {
			effects: `${loc("spycraft.lingering.tiers.error")}: ${loc("spycraft.lingering.changes.dc", { value: "+5" })}`
		}));
		// That success ended it: no question, and the DC as typed.
		const plain = await rollGcCheck(agent, "acrobatics", "balance", { values: { dc: 5 } });
		expect(cardState(plain).dc).toBe(5);
	});

	it("an Awareness error costs Perception 5 result cap and 1 more error range this scene (p148, p158)", async () => {
		const agent = await freshAgent();
		const before = await rollGcCheck(agent, "search", "perception", { values: { dc: 5 } });
		await rollGcCheck(agent, "notice", "awareness", { values: { dc: 40 }, natural: 1 });
		const after = await rollGcCheck(agent, "search", "perception", { values: { dc: 5 } });
		expect(cardState(after).error).toBe(cardState(before).error + 1);
		expect(cardState(after).cap).toBe(Math.max(0, cardState(before).cap - 5));
	});

	it("a Canvass Area error widens the error range there by 2 for the mission, not elsewhere (p139)", async () => {
		const agent = await freshAgent();
		const first = await rollGcCheck(agent, "investigation", "canvassArea", { values: { dc: 40 }, more: [{ place: "Old Town" }], natural: 1 });
		await endScene();
		const there = await rollGcCheck(agent, "investigation", "canvassArea", { values: { dc: 10 }, more: [{ place: "old town" }] });
		expect(cardState(there).error).toBe(cardState(first).error + 2);
		expect(cardState(there).lingering.place).toBe("old town");
		const elsewhere = await rollGcCheck(agent, "investigation", "canvassArea", { values: { dc: 10 }, more: [{ place: "Harbor" }] });
		expect(cardState(elsewhere).error).toBe(cardState(first).error);
	});
});
