import { describe, expect, it } from "vitest";
import {
	CHEAP_SHOT_STATUSES,
	CONDITIONS,
	cheapShotDc,
	cheapShotStatus,
	losesDexForRanks,
	ROUND_CONDITIONS,
	actionBarred,
	attackBlock,
	checkConditions,
	conditionModifiers,
	costsInitiative,
	expandConditions,
	freeOfConditions,
	gainCondition,
	movementBlock,
	rageIntimidateMods,
	repeatResistBonus,
	roundConditionFluid,
	shakenLevel,
	swappedCondition,
	unfocused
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
			expect(condition.img, id).toMatch(/^(icons\/svg|systems\/[^/]+\/assets\/icons\/conditions)\/.+\.svg$/);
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
		// Helpless gives any attack from Melee Range +4, not only melee attacks (p344).
		expect(mods.attackers.inMelee).toBe(4);
		expect(mods.attackers.melee).toBe(0);
	});

	it("leaves flanking to the attack, which knows who stands where (p343)", () => {
		expect(conditionModifiers(["flanked"]).attackers).toEqual({ all: 0, melee: 0, ranged: 0, adjacentMelee: 0, rangedFar: 0, inMelee: 0 });
	});

	it("counts smoke once, at its thickest (Table 5.14)", () => {
		expect(conditionModifiers(["smokeLight", "smokeDense"]).smoke).toBe(4);
		expect(conditionModifiers(["smokeModerate"]).targetDefense).toBe(0);
	});

	it("takes drunk's −2 from Dex- and Wis-based attacks too (p343)", () => {
		expect(conditionModifiers(["drunk"]).attackAttributes).toEqual({ dex: -2, wis: -2 });
	});

	it("knows who can't move, who can only crawl and who can't run (p342–344)", () => {
		for (const id of ["held", "pinned", "bound", "buried", "paralyzed", "sprawled", "stunned", "unconscious"]) {
			expect(conditionModifiers([id]).immobile, id).toBe(true);
		}
		expect(conditionModifiers(["prone"])).toMatchObject({ immobile: false, crawl: true });
		for (const id of ["fatigued", "exhausted", "entangled"]) expect(conditionModifiers([id]).noRun, id).toBe(true);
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
		expect(checkConditions(mods, { attribute: "dex", tags: ["VIS", "ACP"] })).toEqual({ modifier: -2 - 4 - 8, cap: -20, noTake: false, rule: null, blocked: false });
		expect(checkConditions(mods, { attribute: "int", tags: [] })).toMatchObject({ modifier: -2, cap: 0 });
	});

	it("rules out taking 10 or 20 while shaken, and flags baffled and incompetent", () => {
		expect(checkConditions(conditionModifiers(["shaken1"]), { attribute: "cha" })).toMatchObject({ modifier: -4, noTake: true });
		expect(checkConditions(conditionModifiers(["baffled"]), { attribute: "int" }).rule).toBe("half");
		expect(checkConditions(conditionModifiers(["baffled", "incompetent"]), { attribute: "int" }).rule).toBe("zero");
	});

	it("does nothing without conditions", () => {
		expect(checkConditions(undefined, { attribute: "str" })).toEqual({ modifier: 0, cap: 0, noTake: false, rule: null, blocked: false });
	});

	it("rules out paralyzed Str and Dex checks and bound Grasp and Hands-On ones (p342, p344)", () => {
		expect(checkConditions(conditionModifiers(["paralyzed"]), { attribute: "dex" }).blocked).toBe(true);
		expect(checkConditions(conditionModifiers(["paralyzed"]), { attribute: "int" }).blocked).toBe(false);
		expect(checkConditions(conditionModifiers(["bound"]), { attribute: "dex", tags: ["HDO"] }).blocked).toBe(true);
		expect(checkConditions(conditionModifiers(["bound"]), { attribute: "wis", tags: ["VIS"] }).blocked).toBe(false);
	});

	it("leaves a Berserker Mastery rage's Intimidate open, and no other bar (p186, p343; F-271)", () => {
		const check = { attribute: "cha", tags: ["LNG"] };
		expect(checkConditions(conditionModifiers(["enraged"]), check).blocked).toBe(true);
		expect(checkConditions(rageIntimidateMods(conditionModifiers(["enraged"])), check).blocked).toBe(false);
		expect(checkConditions(rageIntimidateMods(conditionModifiers(["frenzied"])), check).blocked).toBe(false);
		// Concentration and Tumble stay barred; a mute character still can't speak.
		expect(checkConditions(rageIntimidateMods(conditionModifiers(["enraged"])), { attribute: "wis", tags: ["CNC"] }).blocked).toBe(true);
		expect(checkConditions(rageIntimidateMods(conditionModifiers(["enraged", "mute"])), check).blocked).toBe(true);
		expect(rageIntimidateMods(null)).toBeNull();
	});

	it("lowers the cap of a Language check aimed at a deafened character (p342)", () => {
		const aimedAt = conditionModifiers(["deafened"]);
		expect(checkConditions(conditionModifiers([]), { attribute: "cha", tags: ["LNG"], aimedAt }).cap).toBe(-20);
		expect(checkConditions(conditionModifiers([]), { attribute: "cha", tags: ["VIS"], aimedAt }).cap).toBe(0);
		expect(checkConditions(conditionModifiers(["deafened"]), { attribute: "cha", tags: ["LNG"] }).cap).toBe(0);
	});
});

describe("attackBlock", () => {
	it("rules out any attack while paralyzed (p344)", () => {
		expect(attackBlock(conditionModifiers(["paralyzed"]))).toBe("paralyzed");
		expect(attackBlock(conditionModifiers(["paralyzed"]), "kick")).toBe("paralyzed");
	});

	it("lets a held character only grapple, and a bound one only kick (p342, p344, p360)", () => {
		expect(attackBlock(conditionModifiers(["held"]))).toBe(null);
		expect(attackBlock(conditionModifiers(["held"]), "grapple")).toBe(null);
		expect(attackBlock(conditionModifiers(["pinned"]), "standardAttack")).toBe("heldOnly");
		expect(attackBlock(conditionModifiers(["bound"]), "kick")).toBe(null);
		expect(attackBlock(conditionModifiers(["bound"]), "grapple")).toBe("boundHands");
	});

	it("stops a terrified character attacking only when they can't move (p344)", () => {
		expect(attackBlock(conditionModifiers(["terrified"]))).toBe(null);
		expect(attackBlock(conditionModifiers(["terrified", "held"]))).toBe("terrifiedTrapped");
		expect(attackBlock(conditionModifiers([]), "standardAttack")).toBe(null);
	});
});

describe("actions a condition bars (p344; M150)", () => {
	it("leaves a held or pinned character only the grapple check and free actions", () => {
		for (const status of ["held", "pinned"]) {
			const mods = conditionModifiers([status]);
			for (const action of ["aim", "brace", "ready", "reload", "standardMove", "totalDefense", "draw"]) expect(actionBarred(mods, action)).toBe(true);
			for (const action of ["delay", "press", "dropReadyItem"]) expect(actionBarred(mods, action)).toBe(false);
		}
	});

	it("leaves a paralyzed character only mental actions, and no speech", () => {
		const mods = conditionModifiers(["paralyzed"]);
		for (const action of ["aim", "standUp", "diversion", "reload"]) expect(actionBarred(mods, action)).toBe(true);
		for (const action of ["anticipate", "regroup", "refresh", "delay", "press"]) expect(actionBarred(mods, action)).toBe(false);
		expect(mods.noTags).toContain("LNG");
	});

	it("leaves a sleeping character no action, no move and no attack, but their checks", () => {
		const mods = conditionModifiers(["sleeping"]);
		expect(mods.noActions).toBeFalsy();
		expect(mods.immobile).toBe(true);
		expect(attackBlock(mods)).toBe("sleeping");
		for (const action of ["aim", "regroup", "press", "standUp"]) expect(actionBarred(mods, action)).toBe(true);
	});
});

describe("repeats and movement", () => {
	it("helps a save against a condition already held (p342–343)", () => {
		expect(repeatResistBonus(["baffled"], ["baffled"])).toBe(8);
		expect(repeatResistBonus(["exhausted"], ["fatigued"])).toBe(6);
		expect(repeatResistBonus(["fatigued"], ["exhausted"])).toBe(0);
		expect(repeatResistBonus([], ["enraged"])).toBe(0);
		expect(repeatResistBonus(["frenzied"], ["enraged"])).toBe(8);
	});

	it("stops moves a character's conditions rule out", () => {
		const speed = 30;
		expect(movementBlock(conditionModifiers(["held"]), { feet: 5, movedFeet: 0, speed })).toBe("immobile");
		expect(movementBlock(conditionModifiers(["prone"]), { feet: 5, movedFeet: 0, speed })).toBe(null);
		expect(movementBlock(conditionModifiers(["prone"]), { feet: 5, movedFeet: 5, speed })).toBe("crawl");
		expect(movementBlock(conditionModifiers(["fatigued"]), { feet: 30, movedFeet: 30, speed })).toBe(null);
		expect(movementBlock(conditionModifiers(["fatigued"]), { feet: 35, movedFeet: 30, speed })).toBe("noRun");
		expect(movementBlock(conditionModifiers([]), { feet: 120, movedFeet: 0, speed })).toBe(null);
		// Holding someone in a grapple, the only action is the grapple check (p359).
		expect(movementBlock(conditionModifiers([]), { feet: 5, movedFeet: 0, speed, grappling: true })).toBe("grappling");
		expect(movementBlock(conditionModifiers(["held"]), { feet: 5, movedFeet: 0, speed, grappling: true })).toBe("immobile");
	});

	it("knows which statuses aren't conditions, for Regroup and Refresh (p361)", () => {
		expect(freeOfConditions(["fightDefensively", "braced", "unknown-module-status"])).toBe(true);
		expect(freeOfConditions(["fatigued"])).toBe(false);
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

describe("fixated (p343)", () => {
	it("is blinded and deafened to all but its focus, still walking at full Speed", () => {
		const own = conditionModifiers(["fixated"]);
		const toward = unfocused(own);
		expect(toward.tags).toEqual({ VIS: -8, HER: -8 });
		expect(toward.caps).toEqual({ VIS: -20, HER: -10 });
		expect(toward.aimedCaps).toEqual({ LNG: -20 });
		expect(toward.attackers.all).toBe(2);
		expect(toward.vulnerable).toBe(true);
		expect(toward.speedHalf).toBe(false);
		// The +8 Defense their targets gain is sightDefense's to count.
		expect(toward.targetDefense).toBe(0);
		expect(toward.active).toEqual(own.active);
	});

	it("changes nothing for one not fixated, or already blinded and deafened", () => {
		const plain = conditionModifiers(["prone"]);
		expect(unfocused(plain)).toBe(plain);
		const both = conditionModifiers(["fixated", "blinded", "deafened"]);
		expect(unfocused(both)).toBe(both);
		expect(unfocused(null)).toBe(null);
	});
});

describe("swappedCondition", () => {
	it("nauseates in place of a stun with Must Complete the Mission, and leaves the rest alone (p69)", () => {
		expect(swappedCondition("stunned", { stunNauseates: true })).toBe("nauseated");
		expect(swappedCondition("blinded", { stunNauseates: true })).toBe("blinded");
		expect(swappedCondition("stunned", {})).toBe("stunned");
		expect(swappedCondition("stunned", null)).toBe("stunned");
	});
});

describe("Cheap Shot's weaknesses (p357)", () => {
	it("cost 2 with checks keyed to the attribute, or 10 ft. of Speed", () => {
		expect(CHEAP_SHOT_STATUSES).toHaveLength(7);
		const wis = conditionModifiers([cheapShotStatus("wis")]);
		expect(wis.skillAttributes).toEqual({ wis: -2 });
		expect(wis.attackAttributes).toEqual({ wis: -2 });
		expect(conditionModifiers([cheapShotStatus("speed")]).speed).toBe(-10);
		// They aren't conditions, so Regroup and Refresh don't count them (p361).
		expect(freeOfConditions(CHEAP_SHOT_STATUSES)).toBe(true);
	});

	it("are shaken off at DC 20, 2 lower for each whole minute since", () => {
		expect(cheapShotDc(0)).toBe(20);
		expect(cheapShotDc(59)).toBe(20);
		expect(cheapShotDc(60)).toBe(18);
		expect(cheapShotDc(300)).toBe(10);
		expect(cheapShotDc(6000)).toBe(0);
	});
});

describe("footing: off-balance, climbing and swimming (p108, p115, p120)", () => {
	it("give attackers +2 and take the Dex bonus to Defense under 5 ranks", () => {
		const climbing = conditionModifiers(["climbing"]);
		expect(climbing.attackers.all).toBe(2);
		expect(losesDexForRanks(climbing, () => 4)).toBe(true);
		expect(losesDexForRanks(climbing, (skill) => (skill === "athletics" ? 5 : 0))).toBe(false);
		expect(losesDexForRanks(conditionModifiers(["balancing"]), (skill) => (skill === "athletics" ? 9 : 0))).toBe(true);
		expect(losesDexForRanks(conditionModifiers([]), () => 0)).toBe(false);
		expect(freeOfConditions(["climbing", "swimming", "balancing"])).toBe(true);
	});
});
