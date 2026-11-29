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
	it("works fully with every module on", () => {
		const status = featureStatus(animations, on("autoanimations", "sequencer", "socketlib", "JB2A_DnD5e"));
		expect(status).toMatchObject({ key: "animations", ready: true, full: true, missing: [], extras: [] });
	});

	it("counts the Patreon JB2A as JB2A", () => {
		expect(featureStatus(animations, on("autoanimations", "sequencer", "socketlib", "jb2a_patreon")).full).toBe(true);
	});

	it("works with Sequencer and a JB2A alone, naming what Automated Animations would add (M161)", () => {
		const status = featureStatus(animations, on("sequencer", "JB2A_DnD5e"));
		expect(status).toMatchObject({ ready: true, full: false, missing: [], extras: ["Automated Animations", "socketlib"] });
		expect(status.modules.map((module) => module.on)).toEqual([false, true, false, true]);
		expect(status.modules.map((module) => module.optional)).toEqual([true, false, true, false]);
	});

	it("names what's missing, in the card's order", () => {
		const status = featureStatus(animations, on("autoanimations", "socketlib"));
		expect(status.ready).toBe(false);
		expect(status.missing).toEqual(["Sequencer", "JB2A"]);
		expect(featureStatus(RECOMMENDED_FEATURES[0], on()).missing).toEqual(["Dice So Nice"]);
	});
});