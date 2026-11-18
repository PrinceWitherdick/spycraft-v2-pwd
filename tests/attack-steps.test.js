/**
 * The attack-step registry (module/actions/attack-steps.js): the order steps run in at a point, a stop ending the
 * run, and the fields steps give a card.
 */
import { describe, expect, it } from "vitest";
import { attackStepFields, registerAttackStep, runAttackSteps } from "../module/actions/attack-steps.js";

describe("attack steps", () => {
	it("runs a point's steps lowest order first, then in the order registered", async () => {
		const ran = [];
		registerAttackStep("late", { order: 20, after: () => ran.push("late") });
		registerAttackStep("first", { order: 10, after: () => ran.push("first") });
		registerAttackStep("tied", { order: 20, after: async () => ran.push("tied") });
		registerAttackStep("unordered", { after: () => ran.push("unordered") });
		await runAttackSteps("after", {});
		expect(ran).toEqual(["unordered", "first", "late", "tied"]);
	});

	it("stops at the first step that ends the attack, with its result", async () => {
		const ran = [];
		registerAttackStep("goesOn", {
			order: 1,
			open: () => {
				ran.push("goesOn");
			}
		});
		registerAttackStep("ends", { order: 2, open: async () => ({ stop: true, result: "warned" }) });
		registerAttackStep("never", {
			order: 3,
			open: () => {
				ran.push("never");
			}
		});
		expect(await runAttackSteps("open", {})).toEqual({ stop: true, result: "warned" });
		expect(ran).toEqual(["goesOn"]);
	});

	it("gives a stop with no result as null, and no stop when every step goes on", async () => {
		registerAttackStep("refuses", { chosen: ({ action }) => (action === "kick" ? { stop: true } : undefined) });
		expect(await runAttackSteps("chosen", { action: "kick" })).toEqual({ stop: true, result: null });
		expect(await runAttackSteps("chosen", { action: "standardAttack" })).toBeNull();
	});

	it("never stops once the attack is made", async () => {
		const ran = [];
		registerAttackStep("afterStop", { order: 100, after: () => ({ stop: true }) });
		registerAttackStep("afterStill", { order: 101, after: () => ran.push("still") });
		expect(await runAttackSteps("after", {})).toBeNull();
		expect(ran).toEqual(["still"]);
	});

	it("gathers the card's fields, and names those bound to the first target", async () => {
		registerAttackStep("bound", { targetBound: true, card: () => ({ vengeance: 4 }) });
		registerAttackStep("plain", { card: async () => ({ mark: true }) });
		registerAttackStep("none", { card: () => undefined });
		expect(await attackStepFields("card", {})).toEqual({ fields: { vengeance: 4, mark: true }, targetBound: ["vengeance"] });
	});

	it("lets a step read and add to the context it's given", async () => {
		registerAttackStep("notes", {
			rolled: ({ card, natural }) => {
				card.attack.notes.push(`rolled ${natural}`);
				return { guarded: true };
			}
		});
		const card = { attack: { notes: [] } };
		expect((await attackStepFields("rolled", { card, natural: 1 })).fields).toEqual({ guarded: true });
		expect(card.attack.notes).toEqual(["rolled 1"]);
	});

	it("replaces a step registered again under its key, in its first place", async () => {
		const ran = [];
		registerAttackStep("again", { order: 0, ready: () => ran.push("old") });
		registerAttackStep("other", { order: 0, ready: () => ran.push("other") });
		registerAttackStep("again", { order: 0, ready: () => ran.push("new") });
		await runAttackSteps("ready", {});
		expect(ran).toEqual(["new", "other"]);
	});
});
