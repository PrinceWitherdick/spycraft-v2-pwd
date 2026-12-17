import { describe, expect, it } from "vitest";
import {
	attackModes,
	empReach,
	empShorts,
	gadgetAttack,
	gadgetNumbers,
	healingAmount,
	incinerated,
	loseMechanisms,
	maskedPower,
	mechanismKind,
	miniatureChanges,
	miniatureWeight,
	scaledBattery,
	silenced,
	skillCheckBonus
} from "../../module/rules/gadgets.js";

describe("which Mechanism an entry is (Table 4.10, p230–231)", () => {
	it("reads the name, longer names first", () => {
		expect(mechanismKind("EMP hardening (device)").key).toBe("empHardening");
		expect(mechanismKind("EMP").key).toBe("emp");
		expect(mechanismKind("Ahead of it’s time").key).toBe("aheadOfItsTime");
		expect(mechanismKind("Hologram, moving").key).toBe("hologram");
		expect(mechanismKind("Gear pick, miniature").choice).toBe("gearPick");
		expect(mechanismKind("A toaster")).toBeNull();
	});

	it("marks the † Mechanisms, and which of them are left on rather than used (p280)", () => {
		expect(mechanismKind("Defense boost")).toMatchObject({ activation: true, use: false, standing: true });
		expect(mechanismKind("Healing")).toMatchObject({ activation: true, use: true, standing: false });
		expect(mechanismKind("Damage reduction")).toMatchObject({ activation: false, standing: false });
		expect(mechanismKind("Battery life boost").option).toBe(true);
	});
});

describe("a gadget's numbers (Table 4.66, p280–281)", () => {
	const part = (key, extra = {}) => ({ id: key, key, power: null, save: null, lost: false, ...extra });

	it("takes 2 off the Knowledge DC a Mechanism beyond the first, and adds Disguised gadget's Power Rating", () => {
		expect(gadgetNumbers({ size: "M", parts: [part("silence")] }).knowledgeDc).toBe(32);
		expect(gadgetNumbers({ size: "M", parts: [part("silence"), part("emp"), part("disguisedGadget", { power: 6 })] }).knowledgeDc).toBe(32 - 4 + 6);
		// Lost Mechanisms take nothing off.
		expect(gadgetNumbers({ size: "M", parts: [part("a"), part("b", { lost: true }), part("c", { lost: true })] }).knowledgeDc).toBe(32);
		// A readied miniature halves it, rounded up.
		expect(gadgetNumbers({ size: "T", parts: [part("gearPickMiniature")], readied: true }).knowledgeDc).toBe(18);
	});

	it("saves at the Housing's listed save, or its Size row's, plus Durable gadget and Damage save boost", () => {
		expect(gadgetNumbers({ size: "S", parts: [part("attack")] }).save).toBe(8);
		expect(gadgetNumbers({ size: "S", listedSave: 3, parts: [part("attack")] }).save).toBe(3);
		expect(gadgetNumbers({ size: "S", parts: [part("durableGadget", { power: 4 }), part("damageSaveBoost", { save: 2 })] }).save).toBe(14);
		// A lost Mechanism adds nothing.
		expect(gadgetNumbers({ size: "S", parts: [part("durableGadget", { power: 4, lost: true }), part("attack")] }).save).toBe(8);
	});

	it("holds as many Mechanisms as the Size allows, and is destroyed with the last", () => {
		const numbers = gadgetNumbers({ size: "D", parts: [part("a", { lost: true }), part("b", { lost: true })] });
		expect(numbers).toMatchObject({ max: 2, count: 2, intact: 0, destroyed: true });
		expect(gadgetNumbers({ size: "", parts: [part("a")] })).toMatchObject({ knowledgeDc: null, save: null, max: null });
	});

	it("loses 1 random Mechanism a failed save (p281)", () => {
		expect(loseMechanisms(["a", "b", "c"], 1, () => 0.5)).toEqual({ lost: ["b"], destroyed: false });
		expect(loseMechanisms(["a", "b"], 3, () => 0)).toEqual({ lost: ["a", "b"], destroyed: true });
		expect(loseMechanisms([], 1)).toEqual({ lost: [], destroyed: false });
	});
});

describe("the Attack Mechanism (p280)", () => {
	it("deals 1d6 a Power Rating at the left range increment", () => {
		expect(gadgetAttack({ power: 4, range: "20 ft./10 ft.", type: "fire" })).toEqual({
			dice: 4, damage: "4d6 fire", increment: 20, blastFeet: null, destroys: false
		});
		expect(gadgetAttack({ power: 1, range: "10 ft./5 ft .", type: "stress" }).damage).toBe("1d6");
	});

	it("makes a cone at 1 less or a radius at 2 less, with the blast increment, destroying the gadget", () => {
		expect(gadgetAttack({ power: 6, range: "25 ft./10 ft.", mode: "cone" })).toMatchObject({ damage: "5d6", blastFeet: 10, destroys: true });
		expect(gadgetAttack({ power: 6, range: "25 ft./10 ft.", mode: "radius" })).toMatchObject({ damage: "4d6", blastFeet: 10 });
		expect(attackModes(2, "15 ft./5 ft.")).toEqual(["direct", "cone"]);
		expect(attackModes(1, "10 ft./5 ft .")).toEqual(["direct"]);
	});
});

describe("Healing, EMP, Skill check and Incinerator (p281, p283)", () => {
	it("heals Power Rating wounds and 1d8 vitality a Power Rating", () => {
		expect(healingAmount(3)).toEqual({ wounds: 3, vitality: "3d8" });
		expect(healingAmount(null)).toBeNull();
	});

	it("reaches a flat distance or dice of feet, and shorts devices by Power Rating", () => {
		expect(empReach("5 ft.")).toEqual({ feet: 5, formula: null });
		expect(empReach("4d6 blast")).toEqual({ feet: null, formula: "4d6" });
		expect(empShorts({ power: null })).toBe(true);
		expect(empShorts({ power: 6, roll: 6 })).toBe(true);
		expect(empShorts({ power: 6, roll: 5 })).toBe(false);
		expect(empShorts({ power: null, hardened: true })).toBe(false);
	});

	it("gives a Skill check 4 a Power Rating", () => {
		expect(skillCheckBonus(5)).toBe(20);
	});

	it("destroys and breaks objects by their Damage save", () => {
		expect(incinerated("low", 5)).toBe("destroyed");
		expect(incinerated("low", 6)).toBe("broken");
		expect(incinerated("high", 21)).toBe("intact");
	});
});

describe("Sensor mask and Silence (p282)", () => {
	it("takes the mask's Power Rating off a sensor's, to 0", () => {
		expect(maskedPower(5, 4)).toBe(1);
		expect(maskedPower(3, 8)).toBe(0);
	});

	it("costs unseen observers twice the Power Rating and that much error range", () => {
		expect(silenced(7)).toEqual({ modifier: -14, error: 7 });
	});
});

describe("miniatures (p281–282)", () => {
	it("adds 15/+2 Complexity, halves weight and battery, and adds the options in the Housing", () => {
		const changes = miniatureChanges({
			key: "gearPickMiniature", caliber: 3, housingSize: "T", itemSize: "S",
			options: [{ key: "batteryLifeBoost", battery: "×3" }, { key: "powerRatingBoost", powerRating: "+1" }, { key: "resultCapBoost", cap: "+10" }]
		});
		expect(changes).toEqual({
			complexity: { dc: 15, error: 2 }, weightScale: 0.5, batteryScale: 1.5, power: 1, cap: 10, recoil: 5, housingSize: "T", itemSize: "S", readyActions: 3,
			upgrades: 0, aheadYears: 0
		});
		expect(miniatureChanges({ key: "commonItemMiniature", housingSize: "N", itemSize: "D" })).toMatchObject({ recoil: 0, readyActions: 1 });
	});

	it("rounds a halved weight up, and a battery's seconds or uses", () => {
		expect(miniatureWeight(5)).toBe(3);
		expect(miniatureWeight(0.5)).toBe(0.25);
		expect(scaledBattery({ kind: "uses", uses: 3 }, 0.5)).toEqual({ kind: "uses", uses: 2 });
		expect(scaledBattery({ kind: "time", seconds: 600 }, 1.5)).toEqual({ kind: "time", seconds: 900 });
		expect(scaledBattery({ kind: "doses", uses: 3 }, 0.5)).toEqual({ kind: "doses", uses: 3 });
	});
});
