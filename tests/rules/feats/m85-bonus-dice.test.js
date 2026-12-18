/**
 * M85: action dice that come and go. Each rule is read from the packs and held to its page.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
	BAIT_DIE, FORTUNE_MAX, addExtra, addFleeting, baitEarned, diceIn, expireExtra, expireFleeting, fitFleeting, foolMayTrade, fortuneDice, gainedDice,
	gainedDieWords, gainedLineKey, fleetingTaken, leftVehicleDice, mayPassStartDie, poolDie, refundFleeting, spendFleeting, steppedDie, takeExtra
} from "../../../module/rules/bonus-dice.js";
import { abilityLevels, legacyAbilities } from "../../../module/rules/classes.js";
import { heldAbilities, ruleEffects, sourceRules } from "../../../module/rules/feat-rules.js";
import { effectsOf, rulesOf } from "./feat-data.js";

const DIR = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));
const CLASSES = readdirSync(DIR).map((file) => JSON.parse(readFileSync(`${DIR}${file}`, "utf8"))).filter((doc) => doc.type === "class");

/** One class's abilities as rule sources at a class level. */
function abilityRules(name, level, context = {}) {
	const doc = CLASSES.find((entry) => entry.name === name);
	const cls = { id: "c", name: doc.name, level, table: doc.system.table, abilities: abilityLevels(doc.system.table.slice(0, level)) };
	return sourceRules(heldAbilities({ classes: [cls], sources: { c: doc.system.abilities }, legacy: legacyAbilities([cls]), picks: { c: [] } }),
		{ startingDice: 3, classLevel: level, mod: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 }, ...context });
}

const named = (rules, name) => rules.filter((rule) => rule.name === name);
const notes = (rules) => rules.filter((entry) => entry.kind === "note").map((entry) => entry.text);

describe("M85 Fortune Favors the Bold: every die gained is a size larger, and past a d12 it's 2 d6 (p191)", () => {
	it("steps the die, and a step past a d12 gives 2 d6 for each die only when it's the feat's", () => {
		expect(steppedDie(8, 1, 1)).toEqual({ die: 10, perGain: 1 });
		expect(steppedDie(10, 1, 1)).toEqual({ die: 12, perGain: 1 });
		// A d10 career die in a spirited campaign (p410) with the feat passes a d12.
		expect(steppedDie(10, 2, 1)).toEqual({ die: 6, perGain: 2 });
		// Spirited alone stops at a d12.
		expect(steppedDie(12, 1, 0)).toEqual({ die: 12, perGain: 1 });
		expect(poolDie(10, 1, 1)).toEqual({ die: 6, perGain: 2, steps: 2, bold: 1 });
		expect(poolDie(4, 0, 0)).toEqual({ die: 4, perGain: 1, steps: 0, bold: 0 });
	});

	it("steps a die of another size as it's gained, into the pool when it matches", () => {
		// A Bait and Switch d4 for an agent whose d4 pool the feat made a d6.
		expect(gainedDice({ die: 4, count: 1, pool: { die: 6, steps: 1, bold: 1 } })).toEqual({ die: 6, count: 1, pool: true });
		expect(gainedDice({ die: 4, count: 1, pool: { die: 8, steps: 1, bold: 1 } })).toEqual({ die: 6, count: 1, pool: false });
		expect(gainedDice({ die: 12, count: 1, pool: { die: 6, steps: 2, bold: 1 } })).toEqual({ die: 6, count: 2, pool: true });
	});

	it("names the die a gain gives in its words (F-132)", () => {
		// Fortunate's button for a holder of Fortune Favors the Bold: each die gained a step larger (p191).
		const bold = gainedDice({ die: 4, count: 1, pool: { die: 8, steps: 1, bold: 1 } });
		expect(gainedDieWords("Extra d4 action die", 4, bold)).toBe("Extra d6 action die");
		// Only the agent's die changes: the GC's, named after it, is still the rule's.
		expect(gainedDieWords("Take a d4 (the GC gets a d4 too)", 4, bold)).toBe("Take a d6 (the GC gets a d4 too)");
		// Unstepped, or with no die named, the words stay; a die past a d12 is 2 d6.
		expect(gainedDieWords("Extra d4 action die", 4, { die: 4, count: 1 })).toBe("Extra d4 action die");
		expect(gainedDieWords("Critical moment", 6, { die: 8, count: 1 })).toBe("Critical moment");
		expect(gainedDieWords("Take a d12", 12, { die: 6, count: 2 })).toBe("Take a 2d6");
		expect(gainedDieWords("", 4, bold)).toBe("");
	});

	it("says die or dice, and each, as the card's gain calls for", () => {
		expect(gainedLineKey(1, 1)).toBe("spycraft.classDice.gainedOne");
		expect(gainedLineKey(1, 2)).toBe("spycraft.classDice.gainedOneMany");
		expect(gainedLineKey(3, 1)).toBe("spycraft.classDice.gainedDie");
		expect(gainedLineKey(3, 2)).toBe("spycraft.classDice.gained");
		const words = JSON.parse(readFileSync(fileURLToPath(new URL("../../../languages/en.json", import.meta.url)), "utf8")).spycraft.classDice;
		expect(words.gainedOne).toContain("1 action die ");
		expect(words.gainedDie).toContain("1 action die ");
		expect(words.gainedOneMany).toContain("{count} action dice");
	});

	it("keeps no note: the die step is all it does, and it says which dice it reaches", () => {
		const rules = rulesOf(["fortune-favors-the-bold"]);
		expect(notes(rules)).toEqual([]);
		expect(rules.find((rule) => rule.target === "actionDieStep")?.value).toBe(1);
	});
});

describe("M85 dice that go at a fight's or a scene's end (Hot-Blooded p73, Adrenaline Junkie p83)", () => {
	const fight = { count: 2, lasts: "combat", source: "Hot-Blooded" };
	const scene = { count: 1, lasts: "scene", source: "Adrenaline Junkie" };

	it("adds to an entry of the same span and source, and never notes dice that last the session", () => {
		expect(addFleeting([fight], { count: 1, lasts: "combat", source: "Hot-Blooded" })).toEqual([{ ...fight, count: 3 }]);
		expect(addFleeting([fight], scene)).toEqual([fight, scene]);
		expect(addFleeting([fight], { count: 1, lasts: "session", source: "x" })).toEqual([fight]);
	});

	it("spends the fight's dice first, then the scene's, and only what the pool lost", () => {
		expect(spendFleeting([scene, fight], 1)).toEqual([scene, { ...fight, count: 1 }]);
		expect(spendFleeting([scene, fight], 3)).toEqual([]);
		expect(spendFleeting([scene, fight], 0)).toEqual([scene, fight]);
		expect(diceIn(spendFleeting([scene, fight], 2))).toBe(1);
	});

	it("names the fleeting dice a spend takes, and a refund hands them back to go when they would have", () => {
		expect(fleetingTaken([scene, fight], 1)).toEqual([{ ...fight, count: 1 }]);
		expect(fleetingTaken([scene, fight], 5)).toEqual([fight, scene]);
		expect(fleetingTaken([], 2)).toEqual([]);
		// A Hot-Blooded die spent and refunded is still the fight's.
		const one = { spent: 1, taken: [{ ...fight, count: 1 }] };
		expect(refundFleeting([scene, { ...fight, count: 1 }], one, 1)).toEqual([scene, fight]);
		expect(refundFleeting([], one, 1)).toEqual([{ ...fight, count: 1 }]);
		// 4 spent, 3 of them fleeting: the lasting die comes back first, then the scene's, then the fight's.
		const four = { spent: 4, taken: [fight, scene] };
		expect(refundFleeting([], four, 1)).toEqual([]);
		expect(refundFleeting([], four, 2)).toEqual([scene]);
		expect(refundFleeting([], four, 4)).toEqual([scene, fight]);
		expect(refundFleeting([], four, 9)).toEqual([scene, fight]);
	});

	it("never notes more of them than the pool holds", () => {
		expect(fitFleeting([scene, fight], 5)).toEqual([scene, fight]);
		expect(fitFleeting([scene, fight], 1)).toEqual([scene]);
	});

	it("takes the fight's dice as it ends, and the scene's and any fight's as the scene ends", () => {
		expect(expireFleeting([scene, fight], 6, "combat")).toEqual({ lost: 2, fleeting: [scene], sources: ["Hot-Blooded"] });
		expect(expireFleeting([scene, fight], 6, "scene")).toEqual({ lost: 3, fleeting: [], sources: ["Adrenaline Junkie", "Hot-Blooded"] });
		// Spent down to 1 die: only that one goes.
		expect(expireFleeting([scene, fight], 1, "scene").lost).toBe(1);
	});

	it("gives the pass to a teammate in the fight who hasn't taken one from a Grunt (p73)", () => {
		const fighting = ["grunt", "a", "b"];
		expect(mayPassStartDie({ giver: "grunt", taker: "a", fighting, taken: [] })).toBe(true);
		expect(mayPassStartDie({ giver: "grunt", taker: "a", fighting, taken: ["a"] })).toBe(false);
		expect(mayPassStartDie({ giver: "grunt", taker: "grunt", fighting, taken: [] })).toBe(false);
		expect(mayPassStartDie({ giver: "grunt", taker: "c", fighting, taken: [] })).toBe(false);
	});

	it("Hot-Blooded gives its dice and the pass, with no note left (p73)", () => {
		const rules = named(abilityRules("Grunt", 1), "Hot-Blooded");
		expect(notes(rules)).toEqual([]);
		const effects = ruleEffects(rules, "actor", {}).effects;
		expect(effects.passStartDie).toBe(true);
		expect(effects.combatStartDice).toBe(1);
		expect(ruleEffects(rules, "actor", { dramatic: true }).effects.combatStartDice).toBe(2);
	});

	it("Adrenaline Junkie keeps its die and uses, with no note left (p83)", () => {
		const rules = named(abilityRules("Stuntman", 10), "Adrenaline Junkie");
		expect(rules.length).toBeGreaterThan(0);
		expect(notes(rules)).toEqual([]);
		expect(rules.find((rule) => rule.key === "adrenalineDie")?.uses?.per).toBe("session");
	});
});

describe("M85 dice held apart from the pool", () => {
	const d4 = { id: "a", die: 4, count: 1, lasts: "scene", source: "Bait and Switch" };
	const d8 = { id: "b", die: 8, count: 2, lasts: "session", source: "Improved Fortune" };

	it("adds to an entry of the same die, span and source", () => {
		expect(addExtra([d4], { id: "c", die: 4, count: 1, lasts: "scene", source: "Bait and Switch" })).toEqual([{ ...d4, count: 2 }]);
		expect(addExtra([d4], d8)).toEqual([d4, d8]);
		expect(addExtra([d4], { ...d8, count: 0 })).toEqual([d4]);
	});

	it("spends from one entry, refusing more than it holds", () => {
		expect(takeExtra([d4, d8], "b", 1)).toEqual([d4, { ...d8, count: 1 }]);
		expect(takeExtra([d4, d8], "a", 1)).toEqual([d8]);
		expect(takeExtra([d4, d8], "a", 2)).toBeNull();
		expect(takeExtra([d4, d8], "z", 1)).toBeNull();
	});

	it("loses the scene's at its end, and keeps the session's", () => {
		expect(expireExtra([d4, d8], "combat")).toEqual({ extra: [d4, d8], lost: 0 });
		expect(expireExtra([d4, d8], "scene")).toEqual({ extra: [d8], lost: 1 });
	});
});

describe("M85 Bait and Switch: a d4 for the scene from an opponent's success (p70)", () => {
	const state = (more) => ({ skill: "senseMotive", actor: "npc", target: { uuid: "con" }, ...more });

	it("comes from a successful Investigation or Sense Motive check aimed at the Con Artist", () => {
		expect(BAIT_DIE).toBe(4);
		expect(baitEarned(state(), { success: true }, "con")).toBe(true);
		expect(baitEarned(state({ skill: "investigation" }), { success: true }, "con")).toBe(true);
		expect(baitEarned(state({ skill: "notice" }), { success: true }, "con")).toBe(false);
		// Not yet settled, failed, aimed at someone else or rolled by the Con Artist.
		expect(baitEarned(state(), { success: null }, "con")).toBe(false);
		expect(baitEarned(state(), { success: false }, "con")).toBe(false);
		expect(baitEarned(state({ target: { uuid: "other" } }), { success: true }, "con")).toBe(false);
		expect(baitEarned(state({ actor: "con" }), { success: true }, "con")).toBe(false);
		// Only an opponent's success: a teammate's gives nothing (p70; F-293).
		expect(baitEarned(state(), { success: true }, "con", { allied: true })).toBe(false);
		// An opposing Detect Lie names whom it's against without targeting them.
		expect(baitEarned(state({ target: undefined, against: "con" }), { success: true }, "con")).toBe(true);
	});

	it("is a rule from Level 5, and Level 9's penalty is a rule too (M104)", () => {
		expect(named(abilityRules("Con Artist", 4), "Bait and Switch")).toEqual([]);
		const rules = named(abilityRules("Con Artist", 5), "Bait and Switch");
		expect(ruleEffects(rules, "actor", {}).effects.baitAndSwitch).toBe(true);
		expect(notes(rules)).toEqual([]);
		expect(notes(named(abilityRules("Con Artist", 9), "Bait and Switch"))).toEqual([]);
	});
});

describe("M85 Fortune's Fool: trade a die for one an opponent spent on your error (p191)", () => {
	it("trades once a card, on the holder's own card, once dice activated its error", () => {
		const state = { actor: "fool", errorDice: 1 };
		expect(foolMayTrade(state, "fool", "m1", [])).toBe(true);
		expect(foolMayTrade(state, "fool", "m1", ["m1"])).toBe(false);
		expect(foolMayTrade({ ...state, errorDice: 0 }, "fool", "m1", [])).toBe(false);
		expect(foolMayTrade({ ...state, actor: "other" }, "fool", "m1", [])).toBe(false);
	});

	it("is a rule with no note", () => {
		const rules = rulesOf(["fortune-s-fool"]);
		expect(notes(rules)).toEqual([]);
		expect(effectsOf(rules, "actor", {}).fortunesFool).toBe(true);
	});
});

describe("M85 Improved Fortune: dice of the Pointman's size (p43)", () => {
	it("gives each Pointman's dice, largest first, 3 at most in all", () => {
		expect(FORTUNE_MAX).toBe(3);
		expect(fortuneDice([{ count: 1, die: 6 }])).toEqual([{ die: 6, count: 1 }]);
		expect(fortuneDice([{ count: 1, die: 6 }, { count: 2, die: 10 }, { count: 2, die: 8 }])).toEqual([{ die: 10, count: 2 }, { die: 8, count: 1 }]);
		expect(fortuneDice([])).toEqual([]);
		// However many Pointmen, 3 at most; none for no team or missing counts.
		expect(fortuneDice([{ count: 2, die: 8 }, { count: 2, die: 8 }, { count: 2, die: 8 }])).toEqual([{ die: 8, count: FORTUNE_MAX }]);
		expect(fortuneDice(null)).toEqual([]);
		expect(fortuneDice([{ die: 8 }, { count: 0, die: 6 }])).toEqual([]);
	});
});

describe("Crew Dog's die is lost on leaving its vehicle (p193; F-090)", () => {
	const car = "Actor.car";
	it("keeps dice tied to a vehicle in entries of their own", () => {
		const fleeting = addFleeting(addFleeting([], { count: 1, lasts: "scene", source: "Crew Dog" }), { count: 1, lasts: "scene", source: "Crew Dog", vehicle: car });
		expect(fleeting).toEqual([{ count: 1, lasts: "scene", source: "Crew Dog" }, { count: 1, lasts: "scene", source: "Crew Dog", vehicle: car }]);
		const extra = addExtra(addExtra([], { id: "a", die: 6, count: 1, lasts: "scene", source: "Crew Dog", vehicle: car }), { id: "b", die: 6, count: 1, lasts: "scene", source: "Crew Dog", vehicle: car });
		expect(extra).toEqual([{ id: "a", die: 6, count: 2, lasts: "scene", source: "Crew Dog", vehicle: car }]);
	});

	it("takes them from the pool and from the dice held apart, and leaves the rest", () => {
		const dice = {
			value: 4,
			fleeting: [{ count: 1, lasts: "scene", source: "Crew Dog", vehicle: car }, { count: 1, lasts: "combat", source: "Hot-Blooded" }],
			extra: [{ id: "a", die: 6, count: 1, lasts: "scene", source: "Crew Dog", vehicle: car }, { id: "b", die: 4, count: 1, lasts: "scene", source: "Bait" }]
		};
		expect(leftVehicleDice(dice, car)).toEqual({
			value: 3,
			fleeting: [{ count: 1, lasts: "combat", source: "Hot-Blooded" }],
			extra: [{ id: "b", die: 4, count: 1, lasts: "scene", source: "Bait" }],
			lost: 2
		});
		expect(leftVehicleDice(dice, "Actor.other").lost, "another vehicle's leaving takes nothing").toBe(0);
		// A pool die already spent isn't taken twice.
		expect(leftVehicleDice({ ...dice, value: 0 }, car)).toMatchObject({ value: 0, lost: 1 });
	});
});
