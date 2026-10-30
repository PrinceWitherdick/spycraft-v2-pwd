import { describe, expect, it } from "vitest";
import {
	attributeDamageOf,
	attributeLossOverflow,
	EXPOSURE,
	exposureInjuries,
	heatSavePenalty,
	permanentLoss,
	temporaryLoss,
	wisZeroSeconds,
	zeroAttributeConditions
} from "../../module/rules/attribute-damage.js";
import { temporaryAttributes } from "../../module/rules/character.js";

describe("attribute damage (p19)", () => {
	it("fills in every attribute", () => {
		const damage = attributeDamageOf({ con: { temporary: 2 } });
		expect(Object.keys(damage)).toEqual(["str", "dex", "con", "int", "wis", "cha"]);
		expect(damage.con).toEqual({ temporary: 2, permanent: 0 });
		expect(damage.str).toEqual({ temporary: 0, permanent: 0 });
	});

	it("splits temporary and permanent losses", () => {
		const damage = { str: { temporary: 1, permanent: 2 } };
		expect(temporaryLoss(damage).str).toBe(1);
		expect(permanentLoss(damage).str).toBe(2);
		expect(temporaryLoss(undefined).dex).toBe(0);
	});

	it("lowers the current scores with the temporary damage", () => {
		const changes = temporaryAttributes({}, [], { con: { temporary: 2, permanent: 1 } });
		expect(changes.con).toBe(-2);
		expect(changes.str).toBe(0);
	});

	it("brings each attribute's condition at 0 or below", () => {
		expect(zeroAttributeConditions("con", 1)).toEqual([]);
		expect(zeroAttributeConditions("con", 0)).toEqual(["dead"]);
		expect(zeroAttributeConditions("str", -1)).toEqual(["dazed", "sprawled", "helpless"]);
		expect(zeroAttributeConditions("dex", 0)).toEqual(["paralyzed"]);
		expect(zeroAttributeConditions("int", 0)).toEqual(["stunned"]);
		expect(zeroAttributeConditions("cha", 0)).toEqual(["unconscious"]);
		expect(zeroAttributeConditions("wis", 0, () => 0.2)).toEqual(["frenzied"]);
		expect(zeroAttributeConditions("wis", 0, () => 0.7)).toEqual(["terrified"]);
	});

	it("turns vitality below 0 into subdual and wounds below 0 into stress", () => {
		expect(attributeLossOverflow({ vitality: 1, wounds: 5 }, { vitality: -2, wounds: 4 }))
			.toEqual({ subdual: 2, stress: 0, vitality: 0, wounds: null, unconscious: false });
		expect(attributeLossOverflow({ vitality: 0, wounds: 0 }, { vitality: 0, wounds: -1 }))
			.toEqual({ subdual: 0, stress: 1, vitality: null, wounds: 0, unconscious: true });
	});

	it("leaves a dying character's wounds alone", () => {
		expect(attributeLossOverflow({ vitality: 0, wounds: -3 }, { vitality: 0, wounds: -4 }).stress).toBe(0);
	});
});

describe("cold and heat (p336, p339)", () => {
	it("damage Con and Str", () => {
		expect(EXPOSURE.cold.attribute).toBe("con");
		expect(EXPOSURE.heat.attribute).toBe("str");
	});

	it("gives armor a penalty against heat's subdual save", () => {
		expect(heatSavePenalty("")).toBe(0);
		expect(heatSavePenalty("P")).toBe(-2);
		expect(heatSavePenalty("M")).toBe(-4);
		expect(heatSavePenalty("F")).toBe(-8);
	});

	it("builds exposure and calls for a save each 50 points", () => {
		const first = exposureInjuries({ cold: 30 }, { cold: 15 });
		expect(first.exposure).toEqual({ cold: 45, heat: 0 });
		expect(first.changed).toBe(true);
		expect(first.saves).toEqual([]);
		const second = exposureInjuries(first.exposure, { cold: 10 });
		expect(second.saves).toHaveLength(1);
		expect(second.saves[0]).toMatchObject({
			key: "fortitude", dc: 15, consequence: { type: "attribute", attribute: "con", amount: 1, permanent: true }
		});
		expect(exposureInjuries({ heat: 40 }, { heat: 70 }).saves).toHaveLength(2);
	});

	it("changes nothing without cold or heat", () => {
		expect(exposureInjuries({ cold: 10 }, {})).toMatchObject({ changed: false, saves: [] });
	});
});

describe("Wisdom at 0's next flip (wisZeroSeconds, p19)", () => {
	it("comes after the minutes rolled, twice as long asleep, stunned or unconscious", () => {
		expect(wisZeroSeconds(7, [])).toBe(420);
		expect(wisZeroSeconds(7, ["sleeping"])).toBe(840);
		expect(wisZeroSeconds(7, ["frenzied", "stunned"])).toBe(840);
	});
});
