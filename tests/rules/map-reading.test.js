import { describe, expect, it } from "vitest";
import { AMBIENT_LIGHT, ambientLight, cornered, coverFromCorners, lightFor, oddsRatio } from "../../module/rules/map-reading.js";
import { attackBlock, conditionModifiers } from "../../module/rules/conditions.js";

describe("reading the map (M22)", () => {
	it("gives cover by the target corners hidden from the attacker's best corner (p347)", () => {
		expect(coverFromCorners([0, 2, 4, 4])).toBe(0);
		expect(coverFromCorners([2, 3, 2, 4])).toBe(2);
		expect(coverFromCorners([4, 4, 4, 4])).toBe(4);
		expect(coverFromCorners([])).toBe(0);
	});

	it("sets Table 5.14's ambient light from darkness and light sources (p353)", () => {
		expect(ambientLight({ darkness: 0 })).toBe("moderate");
		expect(ambientLight({ darkness: 0.5 })).toBe("dim");
		expect(ambientLight({ darkness: 0.8 })).toBe("faint");
		expect(ambientLight({ darkness: 1 })).toBe("none");
		expect(ambientLight({ darkness: 1, lit: "dim" })).toBe("moderate");
		expect(ambientLight({ darkness: 1, lit: "bright" })).toBe("bright");
		expect(AMBIENT_LIGHT.faint).toMatchObject({ check: -4, defense: 4 });
	});

	it("lets low-light vision ignore every light penalty but pitch black's (p450)", () => {
		expect(lightFor("faint", true)).toMatchObject({ check: 0, defense: 0 });
		expect(lightFor("none", true)).toMatchObject({ check: -8, defense: 8 });
		expect(lightFor("bright", true)).toMatchObject({ check: 1, defense: -2 });
	});

	it("counts a side's numerical advantage", () => {
		expect(oddsRatio(4, 2)).toBe(2);
		expect(oddsRatio(3, 0)).toBe(Infinity);
		expect(oddsRatio(0, 3)).toBe(0);
	});

	it("corners a terrified character with every square around walled off or taken (p344)", () => {
		expect(cornered([false, false, false])).toBe(true);
		expect(cornered([false, true, false])).toBe(false);
		const terrified = conditionModifiers(["terrified"]);
		expect(attackBlock(terrified)).toBeNull();
		expect(attackBlock(terrified, null, { cornered: true })).toBe("terrifiedTrapped");
	});
});
