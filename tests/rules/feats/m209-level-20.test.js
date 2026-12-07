/**
 * M209: pack rules the Level 20 live test found wrong (Weapon Focus, Combat Instincts). Each rule is read from the
 * packs and held to its page. Page numbers are PDF pages.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { matchWhen } from "../../../module/rules/feat-conditions.js";
import { effectsOf, rulesOf } from "./feat-data.js";

const FEATS = fileURLToPath(new URL("../../../packs/src/feats/", import.meta.url));
const featDoc = (file) => JSON.parse(readFileSync(`${FEATS}${file}.json`, "utf8"));

describe("Weapon Focus's forte (p178; the forte, p30)", () => {
	it("gives the picked proficiency's forte, held as any other forte", () => {
		expect(effectsOf(rulesOf(["weapon-focus"], { picks: { "weapon-focus": "handgun" } }), "actor", {}).proficiencyFortes).toEqual(["handgun"]);
		const two = [...rulesOf(["weapon-focus"], { picks: { "weapon-focus": "handgun" } }), ...rulesOf(["weapon-focus"], { picks: { "weapon-focus": "rifle" } })];
		expect(effectsOf(two, "actor", {}).proficiencyFortes, "taken again for another proficiency").toEqual(["handgun", "rifle"]);
	});

	it("adds no attack modifier of its own, so it can't stack with the same forte", () => {
		const rules = rulesOf(["weapon-focus"], { picks: { "weapon-focus": "rifle" } });
		expect(rules.filter((rule) => rule.kind === "modifier")).toEqual([]);
	});

	it("may not pick Unarmed", () => {
		expect(featDoc("weapon-focus").system.pickExclude).toEqual(["unarmed"]);
	});
});

describe("Combat Instincts answers an adjacent opponent only (p174)", () => {
	const [rule] = featDoc("combat-instincts").system.rules;

	it("isn't offered against an attacker who isn't adjacent", () => {
		expect(matchWhen(rule.when, { statuses: [], target: { adjacent: false } })).toBe(false);
	});

	it("is offered against an adjacent attacker", () => {
		expect(matchWhen(rule.when, { statuses: [], target: { adjacent: true } })).not.toBe(false);
	});

	it("still isn't offered while flat-footed", () => {
		expect(matchWhen(rule.when, { statuses: ["flatFooted"], target: { adjacent: true } })).toBe(false);
	});
});
