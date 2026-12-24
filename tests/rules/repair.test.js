import { describe, expect, it } from "vitest";
import {
	SPOT_CHECKS, SPOT_REACH, itemSkills, complexityOf, disableOutcome, modifyCharge, modifyComplexity, modifyOutcome, optimizeDc, optimizeOutcome, optimizeSaveDc, optimizedBoost, optimizedRating, optimizedSaveDue, optimizedVehicle, VEHICLE_POWER_RATINGS, repairErrorDc, repairOutcome, repairable, vehicleRepairable,
	sabotageError, sabotageOutcome, tamperTell, workingPower
} from "../../module/rules/repair.js";

describe("Complexity (p226)", () => {
	it("reads a DC and error range modifier", () => {
		expect(complexityOf("25/+1")).toEqual({ dc: 25, error: 1 });
		expect(complexityOf("17/+0")).toEqual({ dc: 17, error: 0 });
		expect(complexityOf("5/–1")).toEqual({ dc: 5, error: -1 });
	});

	it("works out a DC from the Threat Level", () => {
		expect(complexityOf("13+(2×TL)/+0", 4)).toEqual({ dc: 21, error: 0 });
	});

	it("takes the first of two DCs, and nothing from a blank", () => {
		expect(complexityOf("20 or 25/+1")).toEqual({ dc: 20, error: 1 });
		expect(complexityOf("")).toEqual({ dc: null, error: 0 });
		expect(complexityOf("/+0")).toEqual({ dc: null, error: 0 });
	});
});

describe("Repair (p129, p143)", () => {
	it("fixes the item, faster on a threat or critical success", () => {
		expect(repairOutcome("success")).toMatchObject({ fixed: true, time: 1 });
		expect(repairOutcome("threat")).toMatchObject({ fixed: true, time: 0.5, minimumMinutes: 30 });
		expect(repairOutcome("criticalSuccess")).toMatchObject({ fixed: true, time: 0.25, minimumMinutes: 15 });
		expect(repairOutcome("failure").fixed).toBe(false);
	});

	it("makes the item save on an error, DC 10 + 3 a Caliber beyond the first", () => {
		expect(repairOutcome("error", { caliber: 3 }).saveDc).toBe(16);
		expect(repairErrorDc(1)).toBe(10);
	});

	it("bars the repair on a critical failure, and destroys the item for 3 dice", () => {
		expect(repairOutcome("criticalFailure", { errorDice: 1 })).toMatchObject({ barred: true, destroyed: false });
		expect(repairOutcome("criticalFailure", { errorDice: 3 })).toMatchObject({ barred: true, destroyed: true });
	});

	it("repairs broken items, and sabotage once it's found", () => {
		expect(repairable({ condition: "broken" })).toBe(true);
		expect(repairable({ condition: "intact" })).toBe(false);
		expect(repairable({ condition: "intact", sabotage: { error: 3, spotted: true } })).toBe(true);
		expect(repairable({ condition: "destroyed" })).toBe(false);
		expect(repairable({ condition: "broken", repairBarred: true })).toBe(false);
	});

	it("repairs a vehicle broken by Damage saves or harmed by Table 4.72, never a destroyed one (F-216, p143, p292–293)", () => {
		expect(vehicleRepairable({ state: "broken" })).toBe(true);
		expect(vehicleRepairable({ state: "intact", harm: { acceleration: 0, rotors: false } })).toBe(false);
		expect(vehicleRepairable({ state: "intact", harm: { tires: 1 } })).toBe(true);
		expect(vehicleRepairable({ state: "intact", harm: { rotors: true } })).toBe(true);
		expect(vehicleRepairable({ state: "intact", criticalsTaken: 1 })).toBe(true);
		expect(vehicleRepairable({ state: "destroyed", harm: { engine: 2 } })).toBe(false);
	});

	it("bars a vehicle a Repair check's critical failure left unrepairable, as it does an item (F-216, p143)", () => {
		expect(vehicleRepairable({ state: "broken", repairBarred: true })).toBe(false);
		expect(vehicleRepairable({ state: "intact", harm: { tires: 1 }, repairBarred: true })).toBe(false);
		expect(vehicleRepairable({ state: "broken", repairBarred: false })).toBe(true);
	});
});

describe("Sabotage (p130, p143)", () => {
	it("fails when the item makes its Damage save against the result", () => {
		expect(sabotageOutcome({ result: 20, save: 20 })).toMatchObject({ dc: 20, outcome: "saved", spotDc: 20 });
	});

	it("may only disable the item when the save fails by up to 4", () => {
		expect(sabotageOutcome({ result: 20, save: 16 })).toMatchObject({ failedBy: 4, outcome: "disable", error: 0 });
	});

	it("adds 1 error range for every 2 the save fails by, at most 10", () => {
		expect(sabotageOutcome({ result: 30, save: 18 })).toMatchObject({ dc: 25, failedBy: 7, outcome: "sabotaged", error: 3 });
		expect(sabotageOutcome({ result: 80, save: 1 })).toMatchObject({ outcome: "sabotaged", error: 10 });
	});

	it("widens the error range while the item is sabotaged", () => {
		expect(sabotageError({ error: 3 })).toBe(3);
		expect(sabotageError(null)).toBe(0);
	});
});

describe("Disable (p128, p141)", () => {
	it("disables the item when it fails its save against the result, though it isn't broken", () => {
		expect(disableOutcome({ tier: "success", result: 20, save: 15 })).toEqual({ dc: 20, disabled: true, saves: true });
		expect(disableOutcome({ tier: "success", result: 20, save: 20 }).disabled).toBe(false);
	});

	it("spares the item its save on an error, and can't disable it on a critical failure", () => {
		expect(disableOutcome({ tier: "error", result: 30 })).toMatchObject({ disabled: false, saves: false });
		expect(disableOutcome({ tier: "criticalFailure", result: 30 })).toMatchObject({ disabled: false, saves: false });
	});
});

describe("Modify (p129, p142)", () => {
	it("takes the higher DC and the higher error range of the item and the upgrade", () => {
		expect(modifyComplexity({ dc: 20, error: 2 }, { dc: 25, error: 1 })).toEqual({ dc: 25, error: 2 });
		expect(modifyComplexity({ dc: null, error: 0 }, { dc: 15, error: 0 })).toEqual({ dc: 15, error: 0 });
	});

	it("attaches the upgrade on a success, faster on a threat or critical success", () => {
		expect(modifyOutcome("success")).toMatchObject({ installed: true, time: 1 });
		expect(modifyOutcome("threat").time).toBe(0.5);
		expect(modifyOutcome("criticalSuccess").time).toBe(0.25);
	});

	it("costs half the upgrade on an error, all of it on a critical failure, or a fault for the GC's dice", () => {
		expect(modifyOutcome("error")).toMatchObject({ installed: false, cost: 0.5 });
		expect(modifyOutcome("criticalFailure")).toMatchObject({ cost: 1, fault: 0 });
		expect(modifyOutcome("criticalFailure", { errorDice: 6 })).toMatchObject({ cost: 0, fault: 4 });
	});
});

describe("Optimize (p122, p129, p142)", () => {
	it("sets the DC from the original Power Rating, ×3 for a computer", () => {
		expect(optimizeDc(4)).toBe(35);
		expect(optimizeDc(4, { computer: true })).toBe(27);
		expect(optimizeSaveDc(4)).toBe(27);
	});

	it("boosts on a success, with a benefit for beating the DC by 10 or a threat, and both on a critical", () => {
		expect(optimizeOutcome("success", { result: 30, dc: 25 })).toEqual({ boosted: true, benefits: 0, save: false, lost: 0, time: 1 });
		expect(optimizeOutcome("success", { result: 35, dc: 25 }).benefits).toBe(1);
		expect(optimizeOutcome("threat", { result: 26, dc: 25 }).benefits).toBe(1);
		// A threat by 9 or less gives a benefit at the usual time; by 10 or more, its benefit and half the time (p125).
		expect(optimizeOutcome("threat", { result: 30, dc: 25 })).toMatchObject({ benefits: 1, time: 1 });
		expect(optimizeOutcome("threat", { result: 37, dc: 25 })).toMatchObject({ benefits: 1, time: 0.5 });
		expect(optimizeOutcome("success", { result: 37, dc: 25 }).time).toBe(1);
		expect(optimizeOutcome("criticalSuccess", { result: 26, dc: 25 }).benefits).toBe(2);
	});

	it("makes the item save on an error, and costs it 2 Power Rating on a critical failure", () => {
		expect(optimizeOutcome("error", { result: 10, dc: 25 })).toMatchObject({ boosted: false, save: true });
		expect(optimizeOutcome("criticalFailure", { result: 1, dc: 25 })).toMatchObject({ lost: 2 });
	});

	it("lasts the scene, never past 10, and a fault never takes it below 0", () => {
		expect(optimizedBoost({ boost: 2, scene: "3" }, "3")).toBe(2);
		expect(optimizedBoost({ boost: 2, scene: "3" }, "4")).toBe(0);
		expect(workingPower(9, { boost: 2 })).toBe(10);
		expect(workingPower(1, { lost: 2 })).toBe(0);
		expect(workingPower(null, { boost: 1 })).toBeNull();
	});

	it("counts a faulty item as repairable", () => {
		expect(repairable({ condition: "intact", fault: { error: 2 } })).toBe(true);
	});
});

describe("which skill works on an item (p129, p143)", () => {
	it("is Electronics for gear picks and Mechanisms, Mechanics for the rest, either for a kit", () => {
		expect(itemSkills({ type: "gear", system: { category: "E" } })).toEqual(["electronics"]);
		expect(itemSkills({ type: "mechanism", system: {} })).toEqual(["electronics"]);
		expect(itemSkills({ type: "weapon", system: {} })).toEqual(["mechanics"]);
		expect(itemSkills({ type: "kit", system: {} })).toEqual(["electronics", "mechanics"]);
	});

	it("leaves Security gear to the Security skill, and anything not gear alone", () => {
		expect(itemSkills({ type: "gear", system: { category: "S" } })).toEqual([]);
		expect(itemSkills({ type: "feat", system: {} })).toEqual([]);
	});

	it("spots sabotage with Notice/Awareness or Search/Perception, within reach", () => {
		expect(SPOT_CHECKS.map(({ skill, check }) => `${skill}.${check}`)).toEqual(["notice.awareness", "search.perception"]);
		expect(SPOT_REACH).toBe(30);
	});
});

describe("modifyCharge (p129, p142; M140)", () => {
	it("charges half the upgrade's cost again on an error, rounded up, and all of it on a critical failure", () => {
		expect(modifyCharge(1505, modifyOutcome("error").cost)).toBe(753);
		expect(modifyCharge(1500, modifyOutcome("criticalFailure").cost)).toBe(1500);
	});

	it("charges nothing on a success, or the GC's faulty item, and leaves an upgrade with no price to the GC", () => {
		expect(modifyCharge(1500, modifyOutcome("success").cost)).toBeNull();
		expect(modifyCharge(1500, modifyOutcome("criticalFailure", { errorDice: 2 }).cost)).toBeNull();
		expect(modifyCharge(null, 0.5)).toBeNull();
		expect(modifyCharge(0, 1)).toBeNull();
	});
});

describe("an optimized item's save after each use (p122, p129, p142; M141)", () => {
	it("is due after a check at the boosted Power Rating this scene", () => {
		expect(optimizedSaveDue({ boost: 1, scene: "3", noSaves: false, saved: false }, "3")).toBe(true);
		// A boost from an earlier scene has gone.
		expect(optimizedSaveDue({ boost: 1, scene: "2", noSaves: false, saved: false }, "3")).toBe(false);
		expect(optimizedSaveDue(null, "3")).toBe(false);
	});

	it("stops for the scene once the no-more-saves benefit has a save passed", () => {
		expect(optimizedSaveDue({ boost: 1, scene: "3", noSaves: true, saved: false }, "3")).toBe(true);
		expect(optimizedSaveDue({ boost: 1, scene: "3", noSaves: true, saved: true }, "3")).toBe(false);
		// Without the benefit a pass spares nothing.
		expect(optimizedSaveDue({ boost: 2, scene: "3", noSaves: false, saved: true }, "3")).toBe(true);
	});
});

describe("what a failed Sabotage or Disable gives away (p128–130, p141–143; M141)", () => {
	it("makes a Sabotage error plain to the next opponent who uses the item", () => {
		expect(tamperTell("sabotage", "error")).toBe("opponent");
		// A Disable error only spares the item its save.
		expect(tamperTell("disable", "error")).toBe(null);
	});

	it("fools the character on a critical failure of either", () => {
		expect(tamperTell("sabotage", "criticalFailure")).toBe("fooled");
		expect(tamperTell("disable", "criticalFailure")).toBe("fooled");
		expect(tamperTell("sabotage", "failure")).toBe(null);
		expect(tamperTell("disable", "success")).toBe(null);
	});
});

describe("optimizing a vehicle, which has two Power Ratings (p142; p291, p366)", () => {
	const ratings = { acceleration: 3, turning: 2 };

	it("names Acceleration and Turning as its Power Ratings", () => {
		expect(VEHICLE_POWER_RATINGS).toEqual(["acceleration", "turning"]);
	});

	it("boosts only the one rating the check named", () => {
		expect(optimizedVehicle(ratings, { rating: "turning", boost: 1, scene: "3" }, "3")).toEqual({ acceleration: 3, turning: 3 });
		expect(optimizedVehicle(ratings, { rating: "acceleration", boost: 2, scene: "3" }, "3")).toEqual({ acceleration: 5, turning: 2 });
		expect(optimizedRating({ rating: "acceleration", boost: 2, scene: "3" }, "3")).toBe("acceleration");
	});

	it("never takes it past 10, and ends with the scene", () => {
		expect(optimizedVehicle({ acceleration: 9, turning: 2 }, { rating: "acceleration", boost: 2, scene: "3" }, "3").acceleration).toBe(10);
		expect(optimizedVehicle(ratings, { rating: "acceleration", boost: 2, scene: "3" }, "4")).toEqual(ratings);
		expect(optimizedRating({ rating: "acceleration", boost: 2, scene: "3" }, "4")).toBe(null);
	});

	it("boosts nothing with no record, or one that names no rating of a vehicle's", () => {
		expect(optimizedVehicle(ratings, null, "3")).toEqual(ratings);
		expect(optimizedVehicle(ratings, { boost: 1, scene: "3" }, "3")).toEqual(ratings);
		expect(optimizedRating({ rating: "power", boost: 1, scene: "3" }, "3")).toBe(null);
	});
});
