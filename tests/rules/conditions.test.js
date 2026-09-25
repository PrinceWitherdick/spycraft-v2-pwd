import { describe, expect, it } from "vitest";
import {
	CONDITIONS,
	ROUND_CONDITIONS,
	checkConditions,
	conditionModifiers,
	costsInitiative,
	expandConditions,
	gainCondition,
	roundConditionFluid,
	shakenLevel
} from "../../module/rules/conditions.js";

describe("CONDITIONS", () => {
	it("lists every condition the book defines (p342–344)", () => {
		const book = [
			"baffled", "bleeding", "blinded", "bound", "buried", "crouched", "dazed", "dead", "deafened", "destroyed", "drained",
			"drunk", "dying", "enraged", "entangled", "exhausted", "fatigued", "fixated", "flanked", "flatFooted", "frenzied",
			"frightened", "held", "helpless", "hidden", "incompetent", "invisible", "mute", "nauseated", "paralyzed", "pinned",
			"prone", "reeling", "shaken1", "shaken2", "shaken3", "shaken4", "sickened", "sleeping", "sprawled", "stunned",
			"terrified", "unconscious", "vulnerable"
		];
		for (const id of book) expect(CONDITIONS, id).toHaveProperty(id);
	});

	it("only implies conditions it defines, and gives each an icon", () => {
		for (const [id, condition] of Object.entries(CONDITIONS)) {
			expect(condition.img, id).toMatch(/^icons\/svg\/.+\.svg$/);
			for (const implied of condition.implies ?? []) expect(CONDITIONS, `${id} → ${implied}`).toHaveProperty(implied);
		}
	});
});

describe("expandConditions", () => {
	it("follows implications through several steps", () => {
		expect([...expandConditions(["pinned"])].sort()).toEqual(["held", "pinned", "vulnerable"]);
		expect([...expandConditions(["sleeping"])].sort()).toEqual(["blinded", "helpless", "sleeping", "vulnerable"]);
		expect([...expandConditions(["shaken4"])].sort()).toEqual(["shaken1", "shaken2", "shaken3", "shaken4"]);
	});

	it("keeps statuses it doesn't know", () => {
		expect(expandConditions(["burning"]).has("burning")).toBe(true);
	});
});

describe("conditionModifiers", () => {
	it("adds up the numbers of every condition held (p342)", () => {
		const mods = conditionModifiers(["sickened", "entangled"]);
		expect(mods.attack).toBe(-4);
		expect(mods.skill).toBe(-2);
		expect(mods.skillAttributes.dex).toBe(-4);
		expect(mods.save).toBe(-2);
		expect(mods.damage).toBe(-2);
		expect(mods.speedHalf).toBe(true);
	});

	it("lowers Str and Dex for fatigue and exhaustion (p343)", () => {
		expect(conditionModifiers(["fatigued"]).attributes).toEqual({ str: -2, dex: -2 });
		expect(conditionModifiers(["exhausted"]).attributes).toEqual({ str: -6, dex: -6 });
	});

	it("carries implied conditions' effects, counting each once", () => {
		const mods = conditionModifiers(["sleeping", "blinded"]);
		expect(mods.vulnerable).toBe(true);
		expect(mods.caps.VIS).toBe(-20);
		expect(mods.targetDefense).toBe(8);
		expect(mods.attackers.melee).toBe(4);
	});

	it("builds shaken up level by level, with the surcharge replaced rather than added (p344)", () => {
		const two = conditionModifiers(["shaken2"]);
		expect(two.noTake).toBe(true);
		expect(two.skillAttributes).toEqual({ cha: -4, wis: -4 });
		expect(two.initiative).toBe(-4);
		expect(two.diceSurcharge).toBe(1);
		const three = conditionModifiers(["shaken3"]);
		expect(three.diceSurcharge).toBe(2);
		expect(three.saves).toEqual({ reflex: -4, will: -4 });
		const four = conditionModifiers(["shaken4"]);
		expect(four.diceSurcharge).toBe(Infinity);
		expect(four.attack).toBe(-4);
	});

	it("gives dodge bonuses for the defensive stances (p359, p363)", () => {
		expect(conditionModifiers(["fightDefensively"])).toMatchObject({ dodge: 2, attack: -4, skill: -4 });
		expect(conditionModifiers(["totalDefense"]).dodge).toBe(4);
	});

	it("gives nothing for no statuses", () => {
		const mods = conditionModifiers([]);
		expect(mods.attack).toBe(0);
		expect(mods.vulnerable).toBe(false);
		expect(mods.active).toEqual([]);
	});
});

describe("checkConditions", () => {
	it("adds the penalties for a check's attribute and tags (p342–344)", () => {
		const mods = conditionModifiers(["sickened", "entangled", "blinded"]);
		expect(checkConditions(mods, { attribute: "dex", tags: ["VIS", "ACP"] })).toEqual({ modifier: -2 - 4 - 8, cap: -20, noTake: false, rule: null });
		expect(checkConditions(mods, { attribute: "int", tags: [] })).toMatchObject({ modifier: -2, cap: 0 });
	});

	it("rules out taking 10 or 20 while shaken, and flags baffled and incompetent", () => {
		expect(checkConditions(conditionModifiers(["shaken1"]), { attribute: "cha" })).toMatchObject({ modifier: -4, noTake: true });
		expect(checkConditions(conditionModifiers(["baffled"]), { attribute: "int" }).rule).toBe("half");
		expect(checkConditions(conditionModifiers(["baffled", "incompetent"]), { attribute: "int" }).rule).toBe("zero");
	});

	it("does nothing without conditions", () => {
		expect(checkConditions(undefined, { attribute: "str" })).toEqual({ modifier: 0, cap: 0, noTake: false, rule: null });
	});
});

describe("gainCondition", () => {
	it("makes a second fatigue exhaustion, and fatigue on exhaustion unconsciousness (p343)", () => {
		expect(gainCondition([], "fatigued")).toEqual({ add: ["fatigued"], remove: [] });
		expect(gainCondition(["fatigued"], "fatigued")).toEqual({ add: ["exhausted"], remove: ["fatigued"] });
		expect(gainCondition(["exhausted"], "fatigued")).toEqual({ add: ["unconscious"], remove: [] });
		expect(gainCondition(["exhausted"], "exhausted")).toEqual({ add: ["unconscious"], remove: [] });
		expect(gainCondition(["fatigued"], "exhausted")).toEqual({ add: ["exhausted"], remove: ["fatigued"] });
	});

	it("turns baffled twice into incompetent and enraged twice into frenzied (p342–343)", () => {
		expect(gainCondition(["baffled"], "baffled").add).toEqual(["incompetent"]);
		expect(gainCondition(["enraged"], "enraged").add).toEqual(["frenzied"]);
	});

	it("adds shaken numerals together, to at most IV (p344)", () => {
		expect(gainCondition([], "shaken2")).toEqual({ add: ["shaken2"], remove: [] });
		expect(gainCondition(["shaken1"], "shaken2")).toEqual({ add: ["shaken3"], remove: ["shaken1"] });
		expect(gainCondition(["shaken3"], "shaken2")).toEqual({ add: ["shaken4"], remove: ["shaken3"] });
	});

	it("ignores a condition already held", () => {
		expect(gainCondition(["blinded"], "blinded")).toEqual({ add: [], remove: [] });
	});
});

describe("round conditions", () => {
	it("reads Table 5.2's condition rows (p326)", () => {
		expect([...ROUND_CONDITIONS].sort()).toEqual(["bleeding", "exhausted", "fatigued", "shaken2"]);
	});

	it("applies each once, implied ones too", () => {
		expect(roundConditionFluid(["bleeding", "shaken3"])).toEqual([
			{ id: "bleeding", value: -1 },
			{ id: "shaken2", value: -2 }
		]);
	});

	it("reads the shaken numeral", () => {
		expect(shakenLevel(["shaken3", "prone"])).toBe(3);
		expect(shakenLevel([])).toBe(0);
	});
});

describe("costsInitiative", () => {
	it("counts conditions with a fluid modifier each round and every shaken numeral (Table 5.2, p344)", () => {
		expect(costsInitiative("fatigued")).toBe(true);
		expect(costsInitiative("shaken1")).toBe(true);
		expect(costsInitiative("shaken4")).toBe(true);
		expect(costsInitiative("prone")).toBe(false);
	});

	it("shows dead and destroyed over the whole token", () => {
		expect(CONDITIONS.dead.overlay).toBe(true);
		expect(CONDITIONS.destroyed.overlay).toBe(true);
	});
});
