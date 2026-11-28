import { describe, expect, it } from "vitest";
import { actorOptions } from "../../module/rules/create-actor.js";

const ids = (who) => actorOptions(who).map((option) => option.id);

describe("actorOptions", () => {
	it("offers a GC every way to make an actor, the toolkit only while the world has none", () => {
		expect(ids({ isGM: true })).toEqual(["agent", "agentBlank", "agentPremade", "npc", "vehicle", "organization", "gmToolkit"]);
		expect(ids({ isGM: true, haveToolkit: true })).not.toContain("gmToolkit");
	});

	it("offers a player the builder alone", () => {
		expect(ids({ isGM: false })).toEqual(["agent"]);
	});

	it("leaves out what can't be made, and names each row by key", () => {
		expect(ids({ isGM: true, canCreate: (type) => type !== "vehicle" })).not.toContain("vehicle");
		expect(actorOptions({ isGM: false })[0]).toMatchObject({
			type: "agent", label: "spycraft.createActor.options.agent.label", hint: "spycraft.createActor.options.agent.hint"
		});
	});
});
