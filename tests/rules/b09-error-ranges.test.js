/**
 * B9 of the live test's fixes: error ranges, retries and dice. Page numbers are PDF pages (printed page + 2).
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkRanges } from "../../module/rules/checks.js";
import { freeBoostReaches } from "../../module/rules/sure-success.js";

const PACKS = fileURLToPath(new URL("../../packs/src/", import.meta.url));
const doc = (path) => JSON.parse(readFileSync(`${PACKS}${path}.json`, "utf8"));

/** Every modifier rule on the error range in a pack folder, with the entry and ability holding it. */
function errorRules(folder) {
	const found = [];
	for (const file of readdirSync(`${PACKS}${folder}`).filter((name) => name.endsWith(".json"))) {
		const entry = JSON.parse(readFileSync(`${PACKS}${folder}/${file}`, "utf8"));
		const visit = (node, owner) => {
			if (Array.isArray(node)) return node.forEach((item) => visit(item, owner));
			if (!node || typeof node !== "object") return;
			const name = typeof node.name === "string" ? node.name : owner;
			for (const rule of Array.isArray(node.rules) ? node.rules : []) {
				if (rule.kind === "modifier" && rule.field === "error") found.push({ entry: entry.name, owner: name, rule });
			}
			for (const [key, value] of Object.entries(node)) if (key !== "rules") visit(value, name);
		};
		visit(entry.system, entry.name);
	}
	return found;
}

describe("error range cuts that stop at 1 (p32–53, p176–183, p202; F-184)", () => {
	const all = [...errorRules("feats"), ...errorRules("classes")];
	const cuts = all.filter(({ rule }) => typeof rule.value === "number" && rule.value < 0);

	it("marks the book's \"minimum 1\" cuts: Mark of a Professional, the Skill Masteries, By Any Means, the explosive Basics", () => {
		const minOne = ["Mark of a Professional", "By Any Means", "Bombard", "Explosive Basics", "Grenade Basics", "Guided Weapon Basics"];
		const marked = cuts.filter(({ owner, entry, rule }) => minOne.includes(owner) || minOne.includes(entry) || rule.id === "skillMastery");
		expect(marked.length).toBeGreaterThan(100);
		expect(marked.every(({ rule }) => rule.min === 1)).toBe(true);
	});

	it("leaves the cuts that may reach 0 unmarked: No Worries, One Shot, Meticulous, Breakdown, A Sucker Born Every Minute", () => {
		const toZero = ["Research Project", "Spookshow", "Weapon Specialist", "Perfect Killer", "Meticulous", "Breakdown", "A Sucker Born Every Minute"];
		const open = cuts.filter(({ owner, rule }) => toZero.includes(owner) && rule.id !== "skillMastery");
		expect(open.length).toBeGreaterThan(6);
		expect(open.some(({ rule }) => rule.min !== undefined)).toBe(false);
	});

	it("keeps a natural 1 an error at 10 ranks with Mark of a Professional, and an untrained 1–3 at 1–2 (p202)", () => {
		expect(checkRanges({ errorToOne: 1 }).error).toBe(1);
		expect(checkRanges({ errorToOne: 1, untrained: true }).error).toBe(2);
	});
});

describe("…I Know What I'm Doing's d10 needs a DC more than 20 over the career level (p83; F-237)", () => {
	it("reaches a DC above the floor, not one at it or below, nor an unknown one", () => {
		expect(freeBoostReaches(41, 40)).toBe(true);
		expect(freeBoostReaches(40, 40)).toBe(false);
		expect(freeBoostReaches(15, 40)).toBe(false);
		expect(freeBoostReaches(null, 40)).toBe(false);
	});

	it("has no floor without the effect", () => {
		expect(freeBoostReaches(null, 0)).toBe(true);
		expect(freeBoostReaches(5, undefined)).toBe(true);
	});

	it("is the Stuntman's, at the career level + 20, beside the asked d10", () => {
		const ability = doc("classes/stuntman").system.abilities.find((entry) => entry.name.includes("Know What"));
		expect(ability.rules.find((rule) => rule.key === "freeBoostOver")).toMatchObject({ value: "@careerLevel + 20", when: { attribute: ["str", "dex"] } });
		expect(ability.rules.find((rule) => rule.key === "freeBoost")).toMatchObject({ value: 10 });
	});
});

describe("Fortunate's GC die (p191; F-131)", () => {
	it("is a d4 for the scene, as the holder's", () => {
		const rule = doc("feats/fortunate").system.rules.find((entry) => entry.bonusDice);
		expect(rule.bonusDice).toMatchObject({ die: 4, lasts: "scene", gc: 1 });
	});
});
