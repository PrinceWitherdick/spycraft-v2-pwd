/**
 * M101: sizing people up. Mark (p205), Gunslinger's Eye (p184), Digital Fingerprints (Mad Skillz, p39) and Current
 * Dossier (Spookshow, p49) read the character targeted. Each rule is read from the packs and held to its page.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SKILLS } from "../../../module/config.js";
import { abilitySource, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { MISSION_SOURCES } from "../../../module/rules/gear.js";
import {
	FINGERPRINTS_DC, HIDE_DIE_COST, MARK_SKILLS, SHOOTER_DETAILS, dossierGear, fingerprintsDc, hideable, isSpecialCharacter, markSkills, maySizeUp,
	shooterReading, sizedUpThisMission, skillReading, specialCharacter, withSizedUp
} from "../../../module/rules/sizing-up.js";
import { rulesOf } from "./feat-data.js";

const CLASSES = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));
const classDoc = (file) => JSON.parse(readFileSync(`${CLASSES}${file}.json`, "utf8"));

/** A class ability's rules, as a character holding it with the options given would have them. */
function abilityRules(file, name, options = []) {
	const definition = classDoc(file).system.abilities.find((ability) => ability.name === name);
	return sourceRules([abilitySource(`ability:${file}:${name}`, definition, { options, numeral: 1, classLevel: 10, gained: 1, cell: {}, optionCount: {} })], {});
}

const notes = (rules) => rules.filter((rule) => rule.kind === "note");

describe("M101 the packs: sizing up is a rule, not a note", () => {
	it("gives Mark and Gunslinger's Eye a reading and leaves no note (p184, p205)", () => {
		const mark = rulesOf(["mark"]);
		expect(mark.find((rule) => rule.kind === "action")).toMatchObject({ sizeUp: "skills", time: "free" });
		const eye = rulesOf(["gunslinger-s-eye"], { context: { featCount: { rangedCombat: 3 } } });
		expect(eye.find((rule) => rule.kind === "action")).toMatchObject({ sizeUp: "shooter", time: "free" });
		expect(notes([...mark, ...eye])).toEqual([]);
		for (const rule of [...mark, ...eye]) expect(ruleProblems(rule), rule.id).toEqual([]);
	});

	it("makes Digital Fingerprints and Current Dossier actions of their options (p39, p49)", () => {
		for (const [file, name, option, reading] of [["hacker", "Mad Skillz", "digitalFingerprints", "fingerprints"], ["snoop", "Spookshow", "currentDossier", "gear"]]) {
			const rules = abilityRules(file, name, [option]).filter((rule) => rule.option === option);
			expect(notes(rules), file).toEqual([]);
			expect(rules.find((rule) => rule.kind === "action"), file).toMatchObject({ sizeUp: reading, time: "free" });
			for (const rule of rules) expect(ruleProblems(rule, { options: [option] }), rule.id).toEqual([]);
		}
		// Not without the option.
		expect(abilityRules("hacker", "Mad Skillz", ["iceMan"]).some((rule) => rule.sizeUp)).toBe(false);
	});
});

describe("M101 Mark (p205)", () => {
	const known = Object.keys(SKILLS);

	it("names 3 different skills", () => {
		expect(MARK_SKILLS).toBe(3);
		expect(markSkills(["bluff", "notice", "computers"], known)).toEqual({ skills: ["bluff", "notice", "computers"], problem: "" });
		expect(markSkills(["bluff", "", "computers"], known).problem).toBe("count");
		expect(markSkills(["bluff", "bluff", "computers"], known).problem).toBe("same");
		expect(markSkills(["bluff", "notice", "juggling"], known).problem).toBe("unknown");
	});

	it("tells one bonus, or one for each attribute when they differ", () => {
		expect(skillReading([{ attribute: "int", bonus: 6 }, { attribute: "wis", bonus: 6 }])).toEqual([{ bonus: 6 }]);
		expect(skillReading([{ attribute: "str", bonus: 3 }, { attribute: "dex", bonus: 7 }]))
			.toEqual([{ attribute: "dex", bonus: 7 }, { attribute: "str", bonus: 3 }]);
		expect(skillReading([])).toEqual([]);
	});
});

describe("M101 Gunslinger's Eye (p184)", () => {
	it("tells ranged attack, Initiative and Ranged Combat feats, less what's hidden", () => {
		expect(SHOOTER_DETAILS).toEqual(["ranged", "initiative", "rangedFeats"]);
		const numbers = { ranged: 7, initiative: 4, rangedFeats: 3 };
		expect(shooterReading(numbers)).toEqual([{ key: "ranged", value: 7 }, { key: "initiative", value: 4 }, { key: "rangedFeats", value: 3 }]);
		expect(shooterReading(numbers, ["initiative"])[1]).toEqual({ key: "initiative", value: null });
	});

	it("hides 1 detail for each action die the target can spend", () => {
		expect(HIDE_DIE_COST).toBe(1);
		expect(hideable(["rangedFeats", "ranged"], 5)).toEqual(["ranged", "rangedFeats"]);
		expect(hideable(["ranged", "initiative", "rangedFeats"], 2)).toEqual(["ranged", "initiative"]);
		expect(hideable(["ranged"], 0)).toEqual([]);
		expect(hideable(["nonsense"], 3)).toEqual([]);
	});

	it("works on each character once a mission", () => {
		const kept = withSizedUp([], "4", "Actor.a");
		expect(maySizeUp(kept, "4", "Actor.a")).toBe(false);
		expect(maySizeUp(kept, "4", "Actor.b")).toBe(true);
		// A new mission starts afresh, and drops the old entries.
		expect(maySizeUp(kept, "5", "Actor.a")).toBe(true);
		expect(withSizedUp(kept, "5", "Actor.b")).toEqual([{ uuid: "Actor.b", mission: "5" }]);
		expect(sizedUpThisMission(undefined, "1")).toEqual([]);
	});
});

describe("M101 Digital Fingerprints (p39)", () => {
	it("is DC 10 + the user's total Computers bonus", () => {
		expect(FINGERPRINTS_DC).toBe(10);
		expect(fingerprintsDc(12)).toBe(22);
		expect(fingerprintsDc(0)).toBe(10);
	});
});

describe("M101 Current Dossier (p49)", () => {
	it("reads only a special character", () => {
		expect(specialCharacter({ type: "agent" })).toBe(true);
		expect(specialCharacter({ type: "npc", category: "special" })).toBe(true);
		expect(specialCharacter({ type: "npc", category: "standard" })).toBe(false);
		expect(specialCharacter({ type: "npc", category: "standard", promoted: true })).toBe(true);
		expect(specialCharacter({ type: "npc", category: "animal" })).toBe(false);
		expect(specialCharacter({ type: "npc", category: "animal", partner: true })).toBe(true);
		expect(specialCharacter({ type: "npc", category: "standard", partner: true })).toBe(false);
		expect(specialCharacter({ type: "vehicle" })).toBe(false);
	});

	it("reads an actor's own data the same way", () => {
		expect(isSpecialCharacter({ type: "agent" })).toBe(true);
		expect(isSpecialCharacter({ type: "npc", system: { category: "special" } })).toBe(true);
		expect(isSpecialCharacter({ type: "npc", system: { category: "standard" } })).toBe(false);
		expect(isSpecialCharacter({ type: "npc", system: { category: "standard", promoted: true } })).toBe(true);
		// An animal partner is read from isPartner.
		expect(isSpecialCharacter({ type: "npc", system: { category: "animal", isPartner: true } })).toBe(true);
		expect(isSpecialCharacter({ type: "npc", system: { category: "animal", partner: true } })).toBe(false);
		expect(isSpecialCharacter({ type: "npc" })).toBe(false);
	});

	it("lists an agent's mission gear but not their Possessions, and all an NPC carries", () => {
		const items = [
			{ name: "Pistol", source: "mission" }, { name: "Smoke grenade", source: "team", quantity: 3 },
			{ name: "Wristwatch", source: "possession" }, { name: "Found rifle", source: "" }
		];
		expect(dossierGear(items, { agent: true, missionSources: MISSION_SOURCES }))
			.toEqual([{ name: "Pistol", count: 1 }, { name: "Smoke grenade", count: 3 }]);
		expect(dossierGear(items, { agent: false, missionSources: MISSION_SOURCES }).map((entry) => entry.name))
			.toEqual(["Found rifle", "Pistol", "Smoke grenade", "Wristwatch"]);
	});
});
