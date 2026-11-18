/**
 * M59: class options and feats as data, in play. Uncanny Dodge V keeps its holder from being flat-footed (p86), and
 * The Look raises the appearance modifier the Lifestyle skills take (p205).
 */
import { addStatus } from "../../module/actions/conditions.js";
import { describe, expect, it, makeActor, waitFor } from "./harness.js";

/** A feat of the test's own, carrying these rules. */
const ownFeat = (actor, name, rules) => actor.createEmbeddedDocuments("Item", [{ name, type: "feat", system: { rules, waived: true } }]);

describe("M59 class options and feats", () => {
	it("a character who's never flat-footed doesn't become so (Uncanny Dodge V, p86)", async () => {
		const agent = await makeActor("agent");
		await ownFeat(agent, "Smoke Dodge", [{ id: "never", kind: "effect", key: "neverFlatFooted", value: true }]);
		await waitFor(() => agent.system.featEffects?.neverFlatFooted, { message: "the effect" });
		// Refused inside addStatus (module/actions/conditions.js), which makes no effect.
		await addStatus(agent, "flatFooted");
		expect(agent.statuses.has("flatFooted")).toBe(false);
	});

	it("The Look adds 1 to the appearance modifier on Impress (p205)", async () => {
		const agent = await makeActor("agent");
		const before = agent.system.skills.impress.appearance;
		await ownFeat(agent, "Smoke Look", [{ id: "appearance", kind: "effect", key: "appearanceBonus", value: 1 }]);
		await waitFor(() => agent.system.skills.impress.appearance === before + 1, { message: `appearance ${agent.system.skills.impress.appearance}` });
	});
});
