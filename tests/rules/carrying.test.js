import { describe, expect, it } from "vitest";
import { carryChanges, carryConsequences, carryState, nextCarryState, startsWorn, wearableGear } from "../../module/rules/carrying.js";

describe("carryState", () => {
	it("reads carried, worn or left behind", () => {
		expect(carryState({ carried: true })).toBe("carried");
		expect(carryState({ carried: false })).toBe("leftBehind");
		expect(carryState({ carried: true, worn: true, wearable: true })).toBe("worn");
	});

	it("reads worn armor marked not carried as worn", () => {
		expect(carryState({ carried: false, worn: true, wearable: true })).toBe("worn");
	});

	it("ignores worn on what can't be worn", () => {
		expect(carryState({ carried: true, worn: true, wearable: false })).toBe("carried");
	});
});

describe("nextCarryState", () => {
	it("steps armor carried, worn, left behind and back", () => {
		const armor = (state) => ({ wearable: true, carried: state !== "leftBehind", worn: state === "worn" });
		expect(nextCarryState(armor("carried"))).toBe("worn");
		expect(nextCarryState(armor("worn"))).toBe("leftBehind");
		expect(nextCarryState(armor("leftBehind"))).toBe("carried");
	});

	it("steps anything else carried, left behind and back", () => {
		expect(nextCarryState({ carried: true })).toBe("leftBehind");
		expect(nextCarryState({ carried: false })).toBe("carried");
	});
});

describe("carryChanges", () => {
	it("keeps worn armor carried", () => {
		expect(carryChanges("worn", { wearable: true })).toEqual({ "system.carried": true, "system.worn": true });
		expect(carryChanges("carried", { wearable: true })).toEqual({ "system.carried": true, "system.worn": false });
		expect(carryChanges("leftBehind", { wearable: true })).toEqual({ "system.carried": false, "system.worn": false });
	});

	it("touches worn only on what can be worn", () => {
		expect(carryChanges("leftBehind")).toEqual({ "system.carried": false });
	});

});

describe("carryConsequences", () => {
	const armor = { carried: true, worn: true };
	const wearable = { wearable: true };
	it("takes off what's left behind, though the form sends it as worn", () => {
		expect(carryConsequences({ carried: false }, armor, wearable)).toEqual({ worn: false });
		expect(carryConsequences({ carried: false, worn: true }, armor, wearable)).toEqual({ worn: false });
		expect(carryConsequences({ carried: false }, { carried: true, worn: false }, wearable)).toEqual({});
	});

	it("carries what's put on", () => {
		expect(carryConsequences({ worn: true }, { carried: false, worn: false }, wearable)).toEqual({ carried: true });
		expect(carryConsequences({ worn: true, carried: false }, { carried: false, worn: false }, wearable)).toEqual({ carried: true });
		expect(carryConsequences({ worn: true }, { carried: true, worn: false }, wearable)).toEqual({});
	});

	it("stows a drawn weapon left behind, unless the change says where it goes", () => {
		const drawn = { carried: true, ready: "drawn" };
		expect(carryConsequences({ carried: false }, drawn)).toEqual({ ready: "stowed" });
		expect(carryConsequences({ carried: false, ready: "dropped" }, drawn)).toEqual({});
		expect(carryConsequences({ carried: false }, { carried: true, ready: "stowed" })).toEqual({});
	});

	it("leaves every other change alone", () => {
		expect(carryConsequences({}, armor, wearable)).toEqual({});
		expect(carryConsequences({ carried: true, worn: true }, armor, wearable)).toEqual({});
		expect(carryConsequences({ worn: false }, armor, wearable)).toEqual({});
		expect(carryConsequences({ carried: false }, { carried: false, worn: true }, wearable)).toEqual({});
		expect(carryConsequences({ worn: true }, { carried: false, worn: false })).toEqual({});
	});
});

describe("wearableGear", () => {
	it("is armor and the protective gear worn on its own (p286–288)", () => {
		expect(wearableGear({ type: "armor", slot: "armor" })).toBe(true);
		expect(wearableGear({ type: "upgrade", target: "armor", slot: "helmet" })).toBe(true);
		expect(wearableGear({ type: "upgrade", target: "armor", slot: "" })).toBe(false);
		expect(wearableGear({ type: "upgrade", target: "weapon", slot: "" })).toBe(false);
		expect(wearableGear({ type: "weapon" })).toBe(false);
	});
});

describe("startsWorn", () => {
	it("wears new armor in a free slot", () => {
		expect(startsWorn("armor", [])).toBe(true);
		expect(startsWorn("helmet", ["armor"])).toBe(true);
	});

	it("doesn't wear a second suit, helmet or shield", () => {
		for (const slot of ["armor", "helmet", "shield"]) expect(startsWorn(slot, [slot]), slot).toBe(false);
	});

	it("wears other protective gear alongside more of it", () => {
		expect(startsWorn("other", ["other", "armor"])).toBe(true);
	});

	it("doesn't wear what has no slot", () => {
		expect(startsWorn("", [])).toBe(false);
	});
});
