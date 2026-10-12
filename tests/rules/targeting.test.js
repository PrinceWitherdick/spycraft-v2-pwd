import { describe, expect, it } from "vitest";
import { assembleAttack } from "../../module/rules/combat.js";
import {
	bestRow, hitChance, lineBetween, midpoint, neededRoll, placeReadout, readoutRect, readoutRow, segmentHitsRect, situationTags
} from "../../module/rules/targeting.js";

const trained = { trained: true, penalty: 0 };

describe("the roll a target needs (p329–331)", () => {
	it("is the DC less the bonus", () => {
		expect(neededRoll(5, 15)).toBe(10);
		expect(neededRoll(5, null)).toBeNull();
	});

	it("counts every natural that reaches the DC", () => {
		expect(hitChance(5, 15)).toBeCloseTo(0.55);
		expect(hitChance(0, 20)).toBeCloseTo(0.05);
	});

	it("is certain or hopeless at the ends, with no automatic hit or miss", () => {
		expect(hitChance(20, 15)).toBe(1);
		expect(hitChance(14, 15)).toBe(1);
		expect(hitChance(0, 21)).toBe(0);
		expect(hitChance(0, null)).toBeNull();
	});
});

describe("situation tags", () => {
	it("names what the situation and feats add, not the attacker's standing bonuses", () => {
		const { modifiers } = assembleAttack({
			base: 3, attributeMod: 2, basics: trained, kind: "firearm",
			options: { range: -4, intoMelee: true, size: 1, forte: 1, flanking: true, feats: [{ label: "feat", name: "Point Blank", value: 1 }] }
		});
		expect(situationTags(modifiers)).toEqual([
			{ label: "range", name: null, value: -4 },
			{ label: "intoMelee", name: null, value: -4 },
			{ label: "flanking", name: null, value: 1 },
			{ label: "feat", name: "Point Blank", value: 1 }
		]);
	});

	it("leaves out a stacked modifier that doesn't count", () => {
		expect(situationTags([{ label: "range", value: -2, applied: false }, { label: "target", value: 4, applied: true }]))
			.toEqual([{ label: "target", name: null, value: 4 }]);
	});
});

describe("a readout row", () => {
	const estimate = {
		id: "pistol", name: "Pistol", bonus: 6, defense: 13, cover: 4, range: { increments: 2, penalty: -2 },
		modifiers: [{ label: "bab", value: 4, applied: true }, { label: "range", value: -2, applied: true }], flags: []
	};

	it("keeps cover apart from Defense and adds both into the DC", () => {
		const row = readoutRow(estimate);
		expect(row).toMatchObject({ dc: 17, defense: 13, cover: 4, need: 11, chance: 50, usable: true });
	});

	it("shows a natural the d20 can roll, from 1 to 20", () => {
		expect(readoutRow({ ...estimate, bonus: -3 })).toMatchObject({ need: 20, chance: 5 });
		expect(readoutRow({ ...estimate, bonus: 30 })).toMatchObject({ need: 1, chance: 100 });
	});

	it("shows no natural when even a 20 misses, since it's no automatic hit", () => {
		expect(readoutRow({ ...estimate, bonus: -10 })).toMatchObject({ dc: 17, need: null, chance: 0 });
	});

	it("tells the range penalty's increments", () => {
		expect(readoutRow(estimate).tags).toEqual([{ label: "range", name: null, value: -2, increments: 2 }]);
	});

	it("is unusable out of range, but only warned with no lock", () => {
		expect(readoutRow({ ...estimate, flags: ["outOfRange"] }).usable).toBe(false);
		expect(readoutRow({ ...estimate, flags: ["lockOn"] }).usable).toBe(true);
	});

	it("is unusable where the attack would be refused: underwater, or a self-guided weapon at a small target", () => {
		expect(readoutRow({ ...estimate, flags: ["underwater"] }).usable).toBe(false);
		expect(readoutRow({ ...estimate, flags: ["tooSmall", "lockOn"] }).usable).toBe(false);
	});

	it("keeps the bonus but no DC, roll or chance with the Defense withheld", () => {
		const row = readoutRow(estimate, { showDefense: false });
		expect(row).toMatchObject({ bonus: 6, defense: null, dc: null, need: null, chance: null, cover: 4, usable: true });
		expect(row.tags.length).toBe(1);
	});

	it("still picks the best row by bonus with the Defense withheld", () => {
		const rows = [{ ...estimate, bonus: 4 }, { ...estimate, bonus: 7 }].map((entry) => readoutRow(entry, { showDefense: false }));
		expect(bestRow(rows)).toBe(1);
	});

	it("has no DC with no Defense to meet", () => {
		expect(readoutRow({ ...estimate, defense: null })).toMatchObject({ dc: null, need: null, chance: null });
	});
});

describe("the best row", () => {
	it("is the usable one most likely to hit, then the higher bonus, then the first", () => {
		const rows = [
			{ bonus: 9, chance: 70, usable: false },
			{ bonus: 4, chance: 45, usable: true },
			{ bonus: 6, chance: 55, usable: true },
			{ bonus: 7, chance: 55, usable: true },
			{ bonus: 7, chance: 55, usable: true }
		];
		expect(bestRow(rows)).toBe(3);
	});

	it("is none when nothing is usable", () => {
		expect(bestRow([{ bonus: 3, chance: 40, usable: false }])).toBe(-1);
		expect(bestRow([])).toBe(-1);
	});
});

describe("the line and labels", () => {
	it("finds the midpoint", () => {
		expect(midpoint({ x: 0, y: 0 }, { x: 100, y: 50 })).toEqual({ x: 50, y: 25 });
	});

	it("trims the line to the tokens' edges", () => {
		expect(lineBetween({ x: 0, y: 0 }, { x: 300, y: 0 }, 50, 100)).toEqual({ from: { x: 50, y: 0 }, to: { x: 200, y: 0 } });
	});

	it("draws nothing between tokens that touch", () => {
		expect(lineBetween({ x: 0, y: 0 }, { x: 100, y: 0 }, 50, 50)).toBeNull();
	});

	const bounds = { x: 1000, y: 1000, width: 100, height: 100 };
	const size = { width: 300, height: 200 };

	it("puts the readout beside the target, or centred above or below it", () => {
		expect(readoutRect(bounds, size, 10, "right")).toEqual({ x: 1110, y: 1000, ...size });
		expect(readoutRect(bounds, size, 10, "left")).toEqual({ x: 690, y: 1000, ...size });
		expect(readoutRect(bounds, size, 10, "below")).toEqual({ x: 900, y: 1110, ...size });
		expect(readoutRect(bounds, size, 10, "above")).toEqual({ x: 900, y: 790, ...size });
	});

	it("tells whether the line crosses a rectangle", () => {
		const rect = { x: 0, y: 0, width: 10, height: 10 };
		expect(segmentHitsRect({ x: -5, y: 5 }, { x: 15, y: 5 }, rect)).toBe(true);
		expect(segmentHitsRect({ x: -5, y: 20 }, { x: 15, y: 20 }, rect)).toBe(false);
		expect(segmentHitsRect({ x: -10, y: 5 }, { x: -1, y: 5 }, rect)).toBe(false);
	});

	it("goes on the side away from the attacker when it fits", () => {
		expect(placeReadout({ bounds, size, gap: 10, attacker: { x: 0, y: 1050 } }).x).toBe(1110);
		expect(placeReadout({ bounds, size, gap: 10, attacker: { x: 3000, y: 1050 } }).x).toBe(690);
	});

	it("goes above or below rather than off the view or across the line", () => {
		// No room on the right: below, away from an attacker up and to the left, keeps off the line.
		const view = { x: 0, y: 0, width: 1300, height: 2000 };
		expect(placeReadout({ bounds, size, gap: 10, attacker: { x: 200, y: 200 }, view })).toMatchObject({ x: 900, y: 1110 });
		// With nowhere it fits, the side away from the attacker.
		expect(placeReadout({ bounds, size, gap: 10, attacker: { x: 0, y: 1050 }, view: { x: 950, y: 950, width: 200, height: 200 } }).x).toBe(1110);
	});
});
