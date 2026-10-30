/**
 * M63: ambush feats in play (p195, p208–209). Ambush Mastery and Supremacy rush an ambush for more error range, and
 * Supremacy's threats cost a die less; Ambush Basics gives the check the CrossCheck tag, a helper's too; and a Terrain
 * Training's terrain lowers the DC the targets set by 2.
 */
import { givesCrossCheck, rollSkillCheck } from "../../module/actions/check.js";
import { cardState } from "../../module/chat/check-card.js";
import { answerDialog, describe, expect, it, makeActor } from "./harness.js";
import { fillNext, rollGcCheck, withDice } from "./helpers.js";

/** A feat of the test's own, carrying these rules. */
const ownFeat = (actor, name, rules) => actor.createEmbeddedDocuments("Item", [{ name, type: "feat", system: { rules, waived: true } }]);

describe("M63 ambushes", () => {
	it("Ambush Mastery rushes a quick ambush into a round for 2 more error range, with its benefits (p195)", async () => {
		const agent = await makeActor("agent");
		await ownFeat(agent, "Smoke Mastery", [{ id: "rush", kind: "effect", key: "ambushRush", value: ["quick"] }]);
		const quick = await rollGcCheck(agent, "tactics", "ambush", { more: [{ choice: "quick" }], natural: 15 });
		const rushed = await rollGcCheck(agent, "tactics", "ambush", { more: [{ choice: "quickRushed" }], natural: 15 });
		expect(cardState(rushed).apply.speed).toBe("quick");
		expect(cardState(rushed).error - cardState(quick).error).toBe(2);
	});

	it("Ambush Supremacy's threats cost a die less to activate (p195)", async () => {
		const agent = await makeActor("agent");
		const plain = await rollGcCheck(agent, "tactics", "ambush", { more: [{ choice: "slow" }] });
		expect(cardState(plain).threatCost).toBe(1);
		await ownFeat(agent, "Smoke Supremacy", [{ id: "threatCost", kind: "effect", key: "threatCostCut", value: 1, when: { check: "tactics.ambush" } }]);
		const cheap = await rollGcCheck(agent, "tactics", "ambush", { more: [{ choice: "slow" }] });
		expect(cardState(cheap).threatCost).toBe(0);
	});

	it("Ambush Basics lets the check be made as a Cross-Check, and a helper's feat counts for the leader (p195)", async () => {
		const agent = await makeActor("agent");
		const helper = await makeActor("agent");
		// Without the feat, the dialog has no Cross-Check box.
		let offered = null;
		answerDialog((_dialog, element) => {
			offered = Boolean(element.querySelector("[name=crossCheck]"));
		});
		fillNext({ choice: "slow" });
		await withDice([[15, 20]], () => rollSkillCheck(agent, "tactics", { check: "ambush" }));
		expect(offered, "no Cross-Check box without the feat").toBe(false);
		await ownFeat(helper, "Smoke Basics", [{ id: "crossCheck", kind: "effect", key: "crossCheckTag", value: ["tactics.ambush"] }]);
		expect(givesCrossCheck(helper, "tactics", "ambush")).toBe(true);
		expect(givesCrossCheck(agent, "tactics", "ambush")).toBe(false);
		expect(givesCrossCheck(helper, "tactics", "rally")).toBe(false);
		const own = await rollGcCheck(helper, "tactics", "ambush", { values: { crossCheck: true }, more: [{ choice: "slow" }] });
		expect(cardState(own).crossCheck).toBe(true);
		fillNext({ crossCheck: true });
		fillNext({ choice: "slow" });
		const led = await withDice([[15, 20]], () => rollSkillCheck(agent, "tactics", { check: "ambush", group: { message: "", role: "leader", crossCheck: true } }));
		expect(cardState(led).crossCheck).toBe(true);
	});

	it("an ambush planned in a Terrain Training's terrain lowers the targets' DC by 2 (p208–209)", async () => {
		const agent = await makeActor("agent");
		await ownFeat(agent, "Smoke Training", [{
			id: "ambush", kind: "effect", key: "terrainAmbush", when: { check: "tactics.ambush", terrain: "forest" }, text: "An ambush you plan in forest terrain"
		}]);
		// With no token on the map, the dialog asks whether it's planned there.
		const card = await rollGcCheck(agent, "tactics", "ambush", { values: { dc: 15, "featRules.0": true }, more: [{ choice: "slow" }] });
		expect(cardState(card).dc).toBe(13);
		expect(cardState(card).addedDc).toBe(-2);
		const elsewhere = await rollGcCheck(agent, "tactics", "ambush", { values: { dc: 15 }, more: [{ choice: "slow" }] });
		expect(cardState(elsewhere).dc).toBe(15);
	});
});
