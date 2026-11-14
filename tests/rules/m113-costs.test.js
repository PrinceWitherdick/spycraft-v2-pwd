import { describe, expect, it } from "vitest";
import { doubledTime } from "../../module/rules/action-time.js";
import { inCone } from "../../module/rules/areas.js";
import { combatProfile, injurySpeed } from "../../module/rules/character.js";
import { proficiencyAction } from "../../module/rules/combat.js";
import { ACID_SHED, ELECTRIC_INJURY, LIMBS, acidShed, electricInjurySaves, limbsLost } from "../../module/rules/damage.js";
import { braceCost } from "../../module/rules/field-gear.js";
import { planSpecialHit } from "../../module/rules/hits.js";
import { DIVERSION } from "../../module/rules/initiative.js";
import { betweenOpponents, withdrawStartClear } from "../../module/rules/movement.js";
import { HANDS, canDraw, handsFor, handsFree, heldOneHanded } from "../../module/rules/readiness.js";

/** M113: injuries, what actions cost, and the rules around them. Page numbers are PDF pages. */

const SCORES = { str: 10, dex: 10, con: 12, int: 10, wis: 12, cha: 10 };
const special = (overrides = {}) => ({
	statuses: [], combat: combatProfile(), scores: SCORES, saves: { fortitude: 2, reflex: 2, will: 2 },
	vitality: 30, wounds: 12, woundsMax: 12, size: "M", stress: 0, subdual: 0, injuries: [], ...overrides
});
const dice = (...results) => {
	const queue = [...results];
	return { random: () => 0, roll: () => (queue.length ? queue.shift() : 1) };
};

describe("broken and maimed limbs (Table 5.5, p334)", () => {
	const arm = { key: "brokenLimb", limb: "arm" };
	const leg = { key: "maimedLimb", limb: "leg" };

	it("names an arm or a leg, the GC's pick", () => {
		expect(LIMBS).toEqual(["arm", "leg"]);
		expect(limbsLost([arm, leg, { key: "brokenLimb", limb: "" }, { key: "internalRupture", limb: "arm" }], "arm")).toBe(1);
	});

	it("costs 20 ft. of Speed a leg", () => {
		expect(injurySpeed([leg])).toBe(20);
		expect(injurySpeed([leg, { key: "brokenLimb", limb: "leg" }])).toBe(40);
		expect(injurySpeed([arm])).toBe(0);
		expect(injurySpeed(undefined)).toBe(0);
	});

	it("costs the use of an arm: one hand to hold weapons in (p349)", () => {
		expect(handsFor([])).toBe(HANDS);
		expect(handsFor([arm])).toBe(1);
		expect(handsFor([arm, { key: "maimedLimb", limb: "arm" }])).toBe(0);
		expect(handsFree([], "M", handsFor([arm]))).toBe(1);
		expect(canDraw({ hands: 1 }, [{ hands: 1 }], "M", 1)).toBe(false);
		expect(canDraw({ hands: 1 }, [], "M", 1)).toBe(true);
	});

	it("leaves a 2-handed weapon held in one hand, at the one-handed −4 (p349)", () => {
		expect(heldOneHanded({ id: "a", hands: 2 }, [{ id: "a", hands: 2 }])).toBe(false);
		expect(heldOneHanded({ id: "a", hands: 2 }, [{ id: "a", hands: 2 }], 1)).toBe(true);
		expect(heldOneHanded({ id: "a", hands: 1 }, [], 1)).toBe(false);
	});

	it("asks which limb as the injury is planned, and leaves it unknown when no one says", async () => {
		const asked = [];
		const chooseLimb = async (key) => (asked.push(key), "leg");
		// 2 dice on 20 damage: an injury in place of wounds; 38 is a broken limb.
		const plan = await planSpecialHit(special({ chooseLimb }), { amounts: [20], criticalDice: 2, critical: "injury" }, dice(38, 3));
		expect(asked).toEqual(["brokenLimb"]);
		expect(plan.update.injuries).toEqual([{ key: "brokenLimb", missions: 3, attribute: "", limb: "leg" }]);
		expect(plan.lines.map((line) => line.key)).toContain("spycraft.damage.injuryLimb.leg");
		const unasked = await planSpecialHit(special({ chooseLimb: async () => null }), { amounts: [20], criticalDice: 2, critical: "injury" }, dice(38, 3));
		expect(unasked.update.injuries[0].limb).toBe("");
		// Another injury isn't a limb, and doesn't ask.
		const none = await planSpecialHit(special({ chooseLimb }), { amounts: [20], criticalDice: 2, critical: "injury" }, dice(42, 3));
		expect(none.update.injuries[0]).toEqual({ key: "internalRupture", missions: 3, attribute: "con" });
	});
});

describe("Proficiency actions untrained (Table 5.15, p354)", () => {
	it("doubles the time: a half action to a full, a full to the round", () => {
		expect(doubledTime("half")).toBe("full");
		expect(doubledTime("full")).toBe("round");
		expect(doubledTime("round")).toBe("round");
		// Bounce, a free trick, has no time to double.
		expect(doubledTime("free")).toBe("free");
	});

	it("tags Aim, Disarm, Grapple, Reload and Bounce", () => {
		expect(["aim", "disarm", "grapple", "reload", "bounce"].every(proficiencyAction)).toBe(true);
		expect(["standardAttack", "brace", "draw", "trip"].some(proficiencyAction)).toBe(false);
	});
});

describe("electrical critical injuries (p338)", () => {
	it("calls for one Fortitude save at 25 or more, and a second at 50 or more, each DC 15", () => {
		expect(ELECTRIC_INJURY.nerve).toEqual({ at: 25, dc: 15, attribute: "dex", loss: 1 });
		expect(electricInjurySaves(24)).toEqual([]);
		expect(electricInjurySaves(25)).toEqual([
			{ key: "fortitude", dc: 15, injury: "nerve", consequence: { type: "attribute", attribute: "dex", amount: 1, permanent: true } }
		]);
		expect(electricInjurySaves(50).map((save) => save.consequence)).toEqual([
			{ type: "attribute", attribute: "dex", amount: 1, permanent: true },
			{ type: "condition", condition: "paralyzed", rounds: "2d6" }
		]);
	});

	it("reads the electrical damage the attack dealt in all, past resistance", async () => {
		const plan = await planSpecialHit(special(), { amounts: [15, 15], types: ["electric"] }, dice());
		expect(plan.saves.filter((save) => save.consequence.type === "attribute")).toHaveLength(1);
		const resisted = await planSpecialHit(special({ combat: combatProfile({ resistances: { electric: 10 } }) }), { amounts: [30], types: ["electric"] }, dice());
		expect(resisted.saves.some((save) => save.consequence.type === "attribute")).toBe(false);
		const big = await planSpecialHit(special({ vitality: 60 }), { amounts: [55], types: ["electric"] }, dice());
		const reasons = big.saves.filter((save) => ["attribute", "condition"].includes(save.consequence.type)).map((save) => save.reason.key);
		expect(reasons).toEqual(["spycraft.damage.electricInjury.nerve", "spycraft.damage.electricInjury.paralysis"]);
	});
});

describe("Diversion's backfire (p358)", () => {
	it("gives the opponent +2 with their next attack, until the following round ends", () => {
		expect(DIVERSION.backfire).toEqual({ value: 2, lasts: "nextRound" });
	});
});

describe("Brace (p344, p356)", () => {
	it("is a free action prone, or with a bipod rested; otherwise a half action", () => {
		expect(braceCost({ prone: true })).toBe("free");
		expect(braceCost({ bipod: false, rested: false, prone: true })).toBe("free");
		expect(braceCost({ bipod: true, rested: true })).toBe("free");
		expect(braceCost({ bipod: true, rested: false })).toBe("half");
		expect(braceCost({})).toBe("half");
	});

	it("covers a 90° cone facing out from the character", () => {
		const from = { x: 0, y: 0 };
		expect(inCone(from, 0, { x: 10, y: 0 })).toBe(true);
		expect(inCone(from, 0, { x: 10, y: 10 })).toBe(true);
		expect(inCone(from, 0, { x: 10, y: 11 })).toBe(false);
		expect(inCone(from, 90, { x: 0, y: 10 })).toBe(true);
		expect(inCone(from, 270, { x: 0, y: 10 })).toBe(false);
		expect(inCone(from, 180, { x: -10, y: 3 })).toBe(true);
		expect(inCone(from, 0, from)).toBe(true);
	});
});

describe("Withdraw's first step (p363)", () => {
	const at = (x, y) => ({ x, y });

	it("tells a character between two opponents", () => {
		expect(betweenOpponents(at(5, 5), [at(4, 5), at(6, 5)])).toBe(true);
		expect(betweenOpponents(at(5, 5), [at(4, 4), at(6, 6)])).toBe(true);
		expect(betweenOpponents(at(5, 5), [at(4, 5), at(6, 6)])).toBe(false);
		expect(betweenOpponents(at(5, 5), [at(4, 5)])).toBe(false);
	});

	it("needs the first 5 ft. to leave every opponent behind", () => {
		const opponents = [at(6, 5)];
		expect(withdrawStartClear([at(5, 5), at(4, 5), at(3, 5)], opponents)).toBe(true);
		expect(withdrawStartClear([at(5, 5), at(5, 4), at(5, 3)], opponents)).toBe(false);
		expect(withdrawStartClear([at(5, 5)], opponents)).toBe(true);
		expect(withdrawStartClear([at(5, 5), at(4, 5)], [])).toBe(true);
	});

	it("between two, needs the first 10 ft. to", () => {
		const opponents = [at(4, 5), at(6, 5)];
		expect(withdrawStartClear([at(5, 5), at(5, 4), at(5, 3)], opponents, true)).toBe(true);
		expect(withdrawStartClear([at(5, 5), at(5, 4), at(5, 3)], opponents, false)).toBe(false);
		expect(withdrawStartClear([at(5, 5), at(5, 4)], opponents, true)).toBe(false);
	});
});

describe("shedding gear against acid (p335)", () => {
	it("gives +1 a half action given up, up to both, for armor or 1 item", () => {
		expect(ACID_SHED).toEqual({ maxHalves: 2, perHalf: 1, what: ["armor", "item"] });
		expect(acidShed(1, "armor")).toEqual({ halves: 1, bonus: 1, what: "armor", armorOff: true });
		expect(acidShed(2, "item")).toEqual({ halves: 2, bonus: 2, what: "item", armorOff: false });
		expect(acidShed(3, "item").halves).toBe(2);
		expect(acidShed(2, "")).toEqual({ halves: 0, bonus: 0, what: "", armorOff: false });
		expect(acidShed(0, "armor").armorOff).toBe(false);
	});
});
