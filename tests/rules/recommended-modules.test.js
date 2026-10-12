import { describe, expect, it } from "vitest";
import { RECOMMENDED_FEATURES, featureStatus } from "../../module/rules/recommended-modules.js";

const animations = RECOMMENDED_FEATURES.find((feature) => feature.key === "animations");
const on = (...ids) => (id) => ids.includes(id);

describe("RECOMMENDED_FEATURES", () => {
	it("names every module the animation code needs", () => {
		const ids = animations.modules.flatMap((module) => module.ids);
		for (const id of ["autoanimations", "sequencer", "socketlib", "JB2A_DnD5e", "jb2a_patreon"]) expect(ids).toContain(id);
	});

	it("links every module to its package page", () => {
		for (const module of RECOMMENDED_FEATURES.flatMap((feature) => feature.modules)) {
			expect(module.url).toMatch(/^https:\/\/foundryvtt\.com\/packages\/[\w-]+$/);
		}
	});
});

describe("featureStatus", () => {
	it("works only with every module on", () => {
		const status = featureStatus(animations, on("autoanimations", "sequencer", "socketlib", "JB2A_DnD5e"));
		expect(status).toMatchObject({ key: "animations", ready: true, missing: [] });
	});

	it("counts the Patreon JB2A as JB2A", () => {
		expect(featureStatus(animations, on("autoanimations", "sequencer", "socketlib", "jb2a_patreon")).ready).toBe(true);
	});

	it("names what's missing, in the card's order", () => {
		const status = featureStatus(animations, on("sequencer", "JB2A_DnD5e"));
		expect(status.ready).toBe(false);
		expect(status.missing).toEqual(["Automated Animations", "socketlib"]);
		expect(status.modules.map((module) => module.on)).toEqual([false, true, false, true]);
	});
});
