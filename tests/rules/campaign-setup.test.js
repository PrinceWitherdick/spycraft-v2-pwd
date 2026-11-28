import { describe, expect, it } from "vitest";
import { NAME_MAX, ORGANIZATION_PRESETS, agentDefaults, cleanSetup } from "../../module/rules/campaign-setup.js";

describe("the campaign setup", () => {
	it("offers each ready-made name once", () => {
		const names = ORGANIZATION_PRESETS.flatMap((group) => group.names);
		expect(names.length).toBeGreaterThan(10);
		expect(new Set(names).size).toBe(names.length);
	});

	it("leaves out real services players might find controversial", () => {
		const names = ORGANIZATION_PRESETS.flatMap((group) => group.names);
		for (const name of ["Mossad", "KGB", "GRU", "SVR", "FSB"]) expect(names).not.toContain(name);
	});

	it("stores its names trimmed, on one line and capped", () => {
		expect(cleanSetup({ organization: "  The\n Agency ", campaign: "Cold  Snap", done: 1 }))
			.toEqual({ done: true, organization: "The Agency", campaign: "Cold Snap" });
		expect(cleanSetup({ organization: "x".repeat(300) }).organization).toHaveLength(NAME_MAX);
		expect(cleanSetup()).toEqual({ done: false, organization: "", campaign: "" });
	});

	it("fills a new agent's blank names only, and a Freelancer's Organization never (p14)", () => {
		const setup = { organization: "The Bureau", campaign: "Cold Snap" };
		expect(agentDefaults(setup, {})).toEqual({ faction: "The Bureau", campaign: "Cold Snap" });
		expect(agentDefaults(setup, { faction: "Own outfit", campaign: "" })).toEqual({ campaign: "Cold Snap" });
		expect(agentDefaults(setup, { allegiance: "freelance" })).toEqual({ campaign: "Cold Snap" });
		expect(agentDefaults({ organization: "", campaign: " " }, {})).toEqual({});
	});
});
