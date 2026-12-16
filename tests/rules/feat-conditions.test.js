import { describe, expect, it } from "vitest";
import { CONDITION_KEYS, CONDITION_READERS, matchWhen, weaponConditionProblems } from "../../module/rules/feat-conditions.js";

const read = (key, expected, context = {}) => CONDITION_READERS[key](expected, context);

describe("condition keys (module/rules/feat-conditions.js)", () => {
	it("lists every reader, frozen", () => {
		expect(Object.isFrozen(CONDITION_KEYS)).toBe(true);
		expect(Object.isFrozen(CONDITION_READERS)).toBe(true);
		for (const key of ["skill", "check", "weapon", "armed", "driving", "conflict", "odds", "within", "withoutFeat", "ask"]) {
			expect(CONDITION_KEYS).toContain(key);
		}
	});

	it("gives every reader an answer for an empty context without throwing", () => {
		for (const key of CONDITION_KEYS) {
			expect([true, false, undefined]).toContain(read(key, "x"));
		}
	});
});

describe("one-of readers", () => {
	const keys = { skill: "skill", attribute: "attribute", synergy: "synergy", save: "save", action: "action", trick: "trick", weakness: "weakness", band: "band",
		groupRole: "groupRole", armor: "armor", stance: "stance", disposition: "disposition", terrain: "terrain", light: "light", ammo: "ammo",
		gearCategory: "gearCategory" };

	it.each(Object.entries(keys))("%s matches one value or a list, and asks when the context is silent", (key, field) => {
		expect(read(key, "a", { [field]: "a" })).toBe(true);
		expect(read(key, ["b", "a"], { [field]: "a" })).toBe(true);
		expect(read(key, "a", { [field]: "b" })).toBe(false);
		expect(read(key, [], { [field]: "a" })).toBe(false);
		expect(read(key, "a", {})).toBeUndefined();
	});

	it("tells an empty value from a missing one", () => {
		// Outside a group check the role is "" (p25's Instructor reads it).
		expect(read("groupRole", "tutor", { groupRole: "" })).toBe(false);
		expect(read("groupRole", "", { groupRole: "" })).toBe(true);
		expect(read("armor", "none", { armor: "none" })).toBe(true);
	});
});

describe("flag readers", () => {
	const keys = { knowledge: "knowledge", indirect: "indirect", retry: "retry", aimed: "aimed", braced: "braced", sneak: "sneak",
		moving: "moving", mounted: "mounted", underwater: "underwater", dramatic: "dramatic", surprise: "surprise", combat: "combat" };

	it.each(Object.entries(keys))("%s compares truthiness, and asks when the context is silent", (key, field) => {
		expect(read(key, true, { [field]: true })).toBe(true);
		expect(read(key, false, { [field]: false })).toBe(true);
		expect(read(key, true, { [field]: false })).toBe(false);
		expect(read(key, false, { [field]: true })).toBe(false);
		expect(read(key, true, { [field]: 1 })).toBe(true);
		expect(read(key, true, { [field]: null })).toBe(false);
		expect(read(key, true, {})).toBeUndefined();
	});

	it("reads the target's and attacker's flags from their own objects", () => {
		expect(read("targetSpecial", true, { target: { special: true } })).toBe(true);
		expect(read("targetSpecial", true, { target: { special: false } })).toBe(false);
		expect(read("targetSpecial", true, { target: {} })).toBeUndefined();
		expect(read("targetSpecial", true, {})).toBeUndefined();
		expect(read("targetVulnerable", true, { target: { vulnerable: true } })).toBe(true);
		expect(read("flanked", false, { target: { flanked: true } })).toBe(false);
		expect(read("adjacent", true, { target: { adjacent: true } })).toBe(true);
	});
});

describe("list readers", () => {
	it("matches when any expected entry is in the context's list", () => {
		expect(read("tags", ["covert", "loud"], { tags: ["loud"] })).toBe(true);
		expect(read("tags", "covert", { tags: ["loud"] })).toBe(false);
		expect(read("tags", "covert", { tags: [] })).toBe(false);
		expect(read("tags", "covert", {})).toBeUndefined();
		expect(read("tags", "covert", { tags: new Set(["covert"]) })).toBe(true);
		expect(read("against", "fire", { against: ["fire", "stress"] })).toBe(true);
		expect(read("status", "prone", { statuses: ["prone"] })).toBe(true);
		expect(read("mark", "rage", { marks: ["rage"] })).toBe(true);
		expect(read("mark", "rage", { marks: [] })).toBe(false);
	});

	it("reads target and attacker lists, asking when either is missing", () => {
		expect(read("targetStatus", "sprawled", { target: { statuses: ["sprawled"] } })).toBe(true);
		expect(read("targetStatus", "sprawled", { target: {} })).toBeUndefined();
		expect(read("attackerStatus", "blinded", { attacker: { statuses: ["blinded"] } })).toBe(true);
		expect(read("attackerStatus", "blinded", { attacker: { statuses: [] } })).toBe(false);
		expect(read("marked", "quarry", { target: { marks: ["quarry"] } })).toBe(true);
		expect(read("marked", "quarry", {})).toBeUndefined();
	});

	it("notStatus is the reverse of status, and still asks when silent", () => {
		expect(read("notStatus", "prone", { statuses: ["prone"] })).toBe(false);
		expect(read("notStatus", "prone", { statuses: [] })).toBe(true);
		expect(read("notStatus", ["prone", "fatigued"], { statuses: ["fatigued"] })).toBe(false);
		expect(read("notStatus", "prone", {})).toBeUndefined();
	});
});

describe("the check reader", () => {
	it("matches a bare check key against the context's check", () => {
		expect(read("check", "search", { check: "search" })).toBe(true);
		expect(read("check", ["listen", "search"], { check: "search" })).toBe(true);
		expect(read("check", "listen", { check: "search" })).toBe(false);
		expect(read("check", "listen", {})).toBeUndefined();
	});

	it("drops a skill.check entry once the skill is known to be another", () => {
		expect(read("check", "notice.search", { skill: "notice", check: "search" })).toBe(true);
		expect(read("check", "notice.search", { skill: "search", check: "search" })).toBe(false);
		expect(read("check", "notice.search", { skill: "search" })).toBe(false);
		expect(read("check", "notice.search", { skill: "notice" })).toBeUndefined();
		expect(read("check", ["bluff.feint", "notice.search"], { skill: "notice", check: "search" })).toBe(true);
	});

	it("matches a skill.check entry by its check when the skill isn't known", () => {
		expect(read("check", "notice.search", { check: "search" })).toBe(true);
		expect(read("check", "notice.search", { check: "listen" })).toBe(false);
	});

	it("answers false for an empty list", () => {
		expect(read("check", [], { check: "search" })).toBe(false);
	});
});

describe("Knowledge readers (p76, p200-201)", () => {
	it("topic is true for a synergy skill named, and asked otherwise", () => {
		expect(read("topic", "bluff", { synergy: "bluff" })).toBe(true);
		expect(read("topic", ["drive", "bluff"], { synergy: "bluff" })).toBe(true);
		// A topic can belong to a skill the character gets no synergy from, so it's never ruled out.
		expect(read("topic", "bluff", { synergy: "drive" })).toBeUndefined();
		expect(read("topic", "bluff", { synergy: "" })).toBeUndefined();
		expect(read("topic", "bluff", {})).toBeUndefined();
	});

	it("ranks compares numbers, so Well-Rounded's 0 matches (p203)", () => {
		expect(read("ranks", 0, { ranks: 0 })).toBe(true);
		expect(read("ranks", 0, { ranks: "0" })).toBe(true);
		expect(read("ranks", 0, { ranks: 1 })).toBe(false);
		expect(read("ranks", 0, {})).toBeUndefined();
	});
});

describe("the weapon reader", () => {
	const pistol = { id: "w1", name: "Service Pistol", kind: "firearm", category: "handgun", proficiency: "handgun", hands: 1, ranged: true,
		melee: false, qualities: ["AP", "trip"] };

	it("asks without a weapon and fails with none (null)", () => {
		expect(read("weapon", { ranged: true }, {})).toBeUndefined();
		expect(read("weapon", { ranged: true }, { weapon: null })).toBe(false);
	});

	it("matches every named property", () => {
		expect(read("weapon", { kind: "firearm", hands: 1, ranged: true }, { weapon: pistol })).toBe(true);
		expect(read("weapon", { kind: ["blade", "firearm"] }, { weapon: pistol })).toBe(true);
		expect(read("weapon", { kind: "firearm", hands: 2 }, { weapon: pistol })).toBe(false);
		expect(read("weapon", { melee: true }, { weapon: pistol })).toBe(false);
		expect(read("weapon", {}, { weapon: pistol })).toBe(true);
		expect(read("weapon", null, { weapon: pistol })).toBe(true);
	});

	it("asks for a property the weapon doesn't say, unless another fails", () => {
		expect(read("weapon", { readied: true }, { weapon: pistol })).toBeUndefined();
		expect(read("weapon", { readied: true, kind: "blade" }, { weapon: pistol })).toBe(false);
		expect(read("weapon", { improvised: false, kind: "firearm" }, { weapon: pistol })).toBeUndefined();
	});

	it("reads qualities, absent qualities and names", () => {
		expect(read("weapon", { quality: "AP" }, { weapon: pistol })).toBe(true);
		expect(read("weapon", { quality: ["keen", "trip"] }, { weapon: pistol })).toBe(true);
		expect(read("weapon", { quality: "keen" }, { weapon: pistol })).toBe(false);
		expect(read("weapon", { noQuality: "keen" }, { weapon: pistol })).toBe(true);
		expect(read("weapon", { noQuality: ["keen", "AP"] }, { weapon: pistol })).toBe(false);
		expect(read("weapon", { noQuality: "keen" }, { weapon: { kind: "firearm" } })).toBeUndefined();
		expect(read("weapon", { quality: "AP" }, { weapon: { kind: "firearm" } })).toBeUndefined();
		expect(read("weapon", { name: "pistol" }, { weapon: pistol })).toBe(true);
		expect(read("weapon", { name: ["rifle", "SERVICE"] }, { weapon: pistol })).toBe(true);
		expect(read("weapon", { name: "rifle" }, { weapon: pistol })).toBe(false);
		expect(read("weapon", { name: "rifle" }, { weapon: { kind: "firearm" } })).toBeUndefined();
	});

	it("negates a condition with not, takes any of a list, and holds the Size to maxSize (an unknown Size counts)", () => {
		expect(read("weapon", { not: { proficiency: "tactical" } }, { weapon: { proficiency: "handgun" } })).toBe(true);
		expect(read("weapon", { not: { proficiency: "tactical" } }, { weapon: { proficiency: "tactical" } })).toBe(false);
		expect(read("weapon", { not: { readied: true } }, { weapon: { proficiency: "handgun" } })).toBeUndefined();
		const workbench = { any: [{ assembled: true }, { underTest: true }] };
		expect(read("weapon", workbench, { weapon: { assembled: false, underTest: true } })).toBe(true);
		expect(read("weapon", workbench, { weapon: { assembled: false, underTest: false } })).toBe(false);
		expect(read("weapon", workbench, { weapon: { assembled: false } })).toBeUndefined();
		expect(read("weapon", { maxSize: "M" }, { weapon: { size: "S" } })).toBe(true);
		expect(read("weapon", { maxSize: "M" }, { weapon: { size: "M" } })).toBe(true);
		expect(read("weapon", { maxSize: "M" }, { weapon: { size: "L" } })).toBe(false);
		expect(read("weapon", { maxSize: "M" }, { weapon: { size: "" } })).toBe(true);
		expect(read("weapon", { maxSize: "M" }, { weapon: { kind: "firearm" } })).toBeUndefined();
	});

	it("finds unknown weapon condition keys and malformed forms", () => {
		expect(weaponConditionProblems({ kind: "firearm", not: { proficiency: "tactical" }, any: [{ assembled: true }], maxSize: "M" })).toEqual([]);
		expect(weaponConditionProblems({ workshop: true })).toEqual(["unknown weapon condition workshop"]);
		expect(weaponConditionProblems({ maxSize: "medium" })).toEqual(["maxSize is a Size letter, not medium"]);
		expect(weaponConditionProblems({ any: [] })).toEqual(["any lists weapon conditions"]);
		expect(weaponConditionProblems({ not: { tactical: false } })).toEqual(["unknown weapon condition tactical"]);
	});

	it("item matches the weapon's id", () => {
		expect(read("item", "w1", { weapon: pistol })).toBe(true);
		expect(read("item", "w2", { weapon: pistol })).toBe(false);
		expect(read("item", "w1", { weapon: null })).toBe(false);
		expect(read("item", "w1", {})).toBeUndefined();
	});
});

describe("the armed reader", () => {
	const armed = [
		{ kind: "melee", category: "blade", sub: "SW", proficiency: "edged", ranged: false, hands: 2 },
		{ kind: "firearm", category: "handgun", sub: "serviceRevolver", proficiency: "handgun", ranged: true, hands: 1 }
	];

	it("asks when the context doesn't say what's carried", () => {
		expect(read("armed", "firearm", {})).toBeUndefined();
	});

	it("matches a kind, category, sub-type, proficiency or reach", () => {
		expect(read("armed", "firearm", { armed })).toBe(true);
		expect(read("armed", "handgun", { armed })).toBe(true);
		expect(read("armed", "serviceRevolver", { armed })).toBe(true);
		expect(read("armed", "edged", { armed })).toBe(true);
		expect(read("armed", "ranged", { armed })).toBe(true);
		expect(read("armed", "melee", { armed: [armed[1]] })).toBe(false);
		expect(read("armed", ["AX", "rifle"], { armed })).toBe(false);
		expect(read("armed", "firearm", { armed: [] })).toBe(false);
	});

	it("matches a weapon condition only when one weapon meets all of it", () => {
		expect(read("armed", { sub: "SW", hands: 2 }, { armed })).toBe(true);
		expect(read("armed", { sub: "SW", hands: 1 }, { armed })).toBe(false);
		// A property no weapon states leaves it unknown, which isn't a match.
		expect(read("armed", { sub: "SW", readied: true }, { armed })).toBe(false);
	});
});

describe("the driving reader (p194)", () => {
	const car = { type: "personalGround", movement: "ground", moving: true };

	it("asks when the context doesn't say", () => {
		expect(read("driving", true, {})).toBeUndefined();
	});

	it("reads true and false as operating anything or nothing", () => {
		expect(read("driving", true, { driving: car })).toBe(true);
		expect(read("driving", false, { driving: car })).toBe(false);
		expect(read("driving", false, { driving: null })).toBe(true);
		expect(read("driving", true, { driving: null })).toBe(false);
	});

	it("matches a category, movement or moving", () => {
		expect(read("driving", "personalGround", { driving: car })).toBe(true);
		expect(read("driving", ["water", "ground"], { driving: car })).toBe(true);
		expect(read("driving", "moving", { driving: car })).toBe(true);
		expect(read("driving", "moving", { driving: { ...car, moving: false } })).toBe(false);
		expect(read("driving", "water", { driving: car })).toBe(false);
		expect(read("driving", "personalGround", { driving: null })).toBe(false);
	});
});

describe("conflict readers (p194)", () => {
	it("are false outside any conflict and asked when the context is silent", () => {
		for (const key of ["conflict", "role", "conflictPrompt"]) {
			expect(read(key, "chase", { conflict: null })).toBe(false);
			expect(read(key, "chase", {})).toBeUndefined();
		}
	});

	it("read the conflict's type, role and prompt", () => {
		const conflict = { type: "chase", role: "prey", prompt: "crisis" };
		expect(read("conflict", "chase", { conflict })).toBe(true);
		expect(read("conflict", "seduction", { conflict })).toBe(false);
		expect(read("role", ["predator", "prey"], { conflict })).toBe(true);
		expect(read("conflictPrompt", "crisis", { conflict })).toBe(true);
		expect(read("conflictPrompt", "", { conflict })).toBe(false);
		expect(read("conflictPrompt", "", { conflict: { ...conflict, prompt: "" } })).toBe(true);
		expect(read("role", "prey", { conflict: { type: "chase" } })).toBeUndefined();
	});
});

describe("map and range readers", () => {
	it("odds holds at or above the number", () => {
		expect(read("odds", 2, { odds: 2 })).toBe(true);
		expect(read("odds", "2", { odds: 3 })).toBe(true);
		expect(read("odds", 2, { odds: 1 })).toBe(false);
		expect(read("odds", 2, { odds: 0 })).toBe(false);
		expect(read("odds", 2, {})).toBeUndefined();
	});

	it("within holds at or under the distance, and asks with no distance", () => {
		expect(read("within", 30, { feet: 30 })).toBe(true);
		expect(read("within", "30", { feet: 5 })).toBe(true);
		expect(read("within", 30, { feet: 35 })).toBe(false);
		expect(read("within", 30, { feet: 0 })).toBeUndefined();
		expect(read("within", 30, {})).toBeUndefined();
	});

	it("increments holds at or under the count", () => {
		expect(read("increments", 1, { increments: 1 })).toBe(true);
		expect(read("increments", 1, { increments: 0 })).toBe(true);
		expect(read("increments", 1, { increments: 2 })).toBe(false);
		expect(read("increments", 1, {})).toBeUndefined();
	});
});

describe("the withoutFeat and ask readers", () => {
	it("withoutFeat fails when any named feat is held, by name in any case", () => {
		expect(read("withoutFeat", "Armor Supremacy", { feats: ["Armor Basics"] })).toBe(true);
		expect(read("withoutFeat", "Armor Supremacy", { feats: ["armor supremacy"] })).toBe(false);
		expect(read("withoutFeat", ["Armor Mastery", "Armor Supremacy"], { feats: ["ARMOR MASTERY"] })).toBe(false);
		expect(read("withoutFeat", "Armor Supremacy", { feats: [] })).toBe(true);
		expect(read("withoutFeat", "Armor Supremacy", {})).toBeUndefined();
	});

	it("ask is always asked", () => {
		expect(read("ask", "when the moon is full", { combat: true })).toBeUndefined();
		expect(read("ask", true)).toBeUndefined();
	});
});

describe("matchWhen", () => {
	it("holds with no circumstances", () => {
		expect(matchWhen(undefined)).toBe(true);
		expect(matchWhen(null, { skill: "notice" })).toBe(true);
		expect(matchWhen({}, { skill: "notice" })).toBe(true);
	});

	it("holds when every circumstance does", () => {
		expect(matchWhen({ skill: "notice", combat: true }, { skill: "notice", combat: true })).toBe(true);
	});

	it("fails when any circumstance fails, even beside unknown ones", () => {
		expect(matchWhen({ skill: "notice", ask: "x" }, { skill: "bluff" })).toBe(false);
		expect(matchWhen({ ask: "x", skill: "notice" }, { skill: "bluff" })).toBe(false);
	});

	it("is unknown when some can't be told and none fails", () => {
		expect(matchWhen({ skill: "notice", ask: "x" }, { skill: "notice" })).toBeUndefined();
		expect(matchWhen({ skill: "notice" })).toBeUndefined();
		expect(matchWhen({ skill: "notice" }, {})).toBeUndefined();
	});

	it("treats an unknown key as asked", () => {
		expect(matchWhen({ phaseOfMoon: "full" }, { skill: "notice" })).toBeUndefined();
		expect(matchWhen({ phaseOfMoon: "full", skill: "bluff" }, { skill: "notice" })).toBe(false);
	});
});

describe("classSkillOf: a class skill of a class the character has (Crusade, p32–33; F-259)", () => {
	const classSkills = { advocate: ["bluff", "sneak"] };
	it("reads the class's skills, its abilities' among them", () => {
		expect(read("classSkillOf", "advocate", { skill: "sneak", classSkills })).toBe(true);
		expect(read("classSkillOf", "Advocate", { skill: "bluff", classSkills })).toBe(true);
		expect(read("classSkillOf", "advocate", { skill: "athletics", classSkills })).toBe(false);
	});

	it("is unknown without the skill or levels in the class", () => {
		expect(read("classSkillOf", "advocate", { classSkills })).toBeUndefined();
		expect(read("classSkillOf", "advocate", { skill: "bluff", classSkills: {} })).toBeUndefined();
		expect(read("classSkillOf", "advocate", { skill: "bluff" })).toBeUndefined();
	});
});
