import { describe, expect, it } from "vitest";
import { CRITICAL_MISSES } from "../../module/rules/combat.js";
import { JAM_FLAG, MISS_EFFECTS, isJammed, jamOf, missEffect, missWeaponCondition } from "../../module/rules/critical-misses.js";

/** Table 5.4: Critical Miss Effects (p332), applied. */
describe("critical miss effects (Table 5.4, p332)", () => {
	it("knows what every row of the table does", () => {
		const keys = [...new Set(Object.values(CRITICAL_MISSES).flat().map((row) => row.key))];
		expect(keys.filter((key) => !missEffect(key))).toEqual([]);
		expect(Object.keys(MISS_EFFECTS).sort()).toEqual([...keys].sort());
		expect(missEffect("nonsense")).toBe(null);
	});

	describe("unarmed", () => {
		it("trips the attacker, who is sprawled", () => {
			expect(missEffect("trip")).toEqual({ status: "sprawled" });
		});
		it("knocks them against the scenery for 1d6 subdual", () => {
			expect(missEffect("scenery1d6")).toEqual({ selfDamage: { formula: "1d6", types: ["subdual"] } });
		});
		it("disorients them: stunned to the end of the next round's count", () => {
			expect(missEffect("disoriented")).toEqual({ status: "stunned", rounds: 1 });
		});
		it("slams them against the scenery for 2d6 subdual", () => {
			expect(missEffect("scenery2d6")).toEqual({ selfDamage: { formula: "2d6", types: ["subdual"] } });
		});
	});

	describe("melee", () => {
		it("drops the weapon in the attacker's square", () => {
			expect(missEffect("dropWeapon")).toEqual({ weapon: "drop" });
		});
		it("sticks it in the scenery, a full action to free, with no loss of aim", () => {
			expect(missEffect("stuck")).toEqual({ weapon: "jam", clear: "full" });
		});
		it("breaks it until repaired", () => {
			expect(missEffect("broken")).toEqual({ weapon: "broken" });
		});
		it("destroys it, and the attack lands on the wielder", () => {
			expect(missEffect("destroyedSelf")).toEqual({ weapon: "destroyed", selfHit: true });
		});
	});

	describe("hurled", () => {
		it("lets the GC move a wild throw up to 6 squares", () => {
			expect(missEffect("wild")).toEqual({ squares: 6 });
		});
		it("hits someone adjacent to the target, or within 30 ft. of them, as the GC picks", () => {
			expect(missEffect("hitsAdjacent")).toEqual({ stray: "adjacent", feet: 5 });
			expect(missEffect("hitsNearby")).toEqual({ stray: "nearby", feet: 30 });
		});
		it("drops an explosive in the thrower's own square", () => {
			expect(missEffect("dropExplosive")).toEqual({ weapon: "drop", explosive: true });
		});
	});

	describe("firearm", () => {
		it("misfires a dud round: a half action to clear, and aim and brace lost", () => {
			expect(missEffect("dud")).toEqual({ weapon: "jam", clear: "half", loseAim: true });
		});
		it("jams: a full action to clear, and aim and brace lost", () => {
			expect(missEffect("jam")).toEqual({ weapon: "jam", clear: "full", loseAim: true });
		});
		it("blows up in the chamber: destroyed, 2d6 lethal and a Fortitude save at DC 20 or blinded for 1d4 rounds", () => {
			expect(missEffect("chamberExplosion")).toEqual({
				weapon: "destroyed",
				selfDamage: { formula: "2d6", types: ["lethal"] },
				save: { key: "fortitude", dc: 20, condition: "blinded", rounds: "1d4" }
			});
		});
	});

	it("keeps a jam, a dud or a stuck weapon on the weapon until it's cleared", () => {
		expect(JAM_FLAG).toBe("jammed");
		expect(jamOf("dud")).toEqual({ key: "dud", clear: "half" });
		expect(jamOf("jam")).toEqual({ key: "jam", clear: "full" });
		expect(jamOf("stuck")).toEqual({ key: "stuck", clear: "full" });
		expect(jamOf("broken")).toBe(null);
		expect(isJammed(jamOf("dud"))).toBe(true);
		expect(isJammed(null)).toBe(false);
		expect(isJammed({})).toBe(false);
	});

	it("leaves a Signature Gear item as it was where a row would destroy it (F-152, p199)", () => {
		expect(missWeaponCondition(missEffect("chamberExplosion"))).toBe("destroyed");
		expect(missWeaponCondition(missEffect("destroyedSelf"))).toBe("destroyed");
		// "Can't be destroyed due to a critical failure": not destroyed, and not broken in its place.
		expect(missWeaponCondition(missEffect("chamberExplosion"), true)).toBe(null);
		expect(missWeaponCondition(missEffect("destroyedSelf"), true)).toBe(null);
		// A row that only breaks the weapon still breaks it.
		expect(missWeaponCondition(missEffect("broken"), true)).toBe("broken");
		expect(missWeaponCondition(missEffect("jam"))).toBe(null);
	});
});
