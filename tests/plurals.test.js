/**
 * F-046: "(s)" plurals in the localized strings settle by the number they count.
 */
import { describe, expect, it } from "vitest";
import { settlePlurals } from "../module/plurals.js";
import en from "../languages/en.json" with { type: "json" };

describe("settlePlurals", () => {
	it("reads singular for 1 and plural otherwise", () => {
		expect(settlePlurals("{count} round(s)", { count: 1 })).toBe("{count} round");
		expect(settlePlurals("{count} round(s)", { count: 4 })).toBe("{count} rounds");
		expect(settlePlurals("{count} round(s)", { count: 0 })).toBe("{count} rounds");
		expect(settlePlurals("{count} round(s)", { count: "1" })).toBe("{count} round");
	});

	it("takes the nearest number before the word", () => {
		const template = "{name} may ask {count} question(s) about {other}";
		expect(settlePlurals(template, { name: "Ana", count: 1, other: "Bo" })).toBe("{name} may ask {count} question about {other}");
		expect(settlePlurals("{count} clue(s) or secret(s)", { count: 2 })).toBe("{count} clues or secrets");
	});

	it("makes a verb straight after it agree", () => {
		expect(settlePlurals("{count} feat(s) are forfeit", { count: 1 })).toBe("{count} feat is forfeit");
		expect(settlePlurals("{count} feat(s) are forfeit", { count: 3 })).toBe("{count} feats are forfeit");
		expect(settlePlurals("{count} feat(s) still need choosing.", { count: 1 })).toBe("{count} feat still needs choosing.");
		expect(settlePlurals("{count} increase(s) haven't been chosen", { count: 1 })).toBe("{count} increase hasn't been chosen");
	});

	it("knows the irregular plurals", () => {
		expect(settlePlurals("Retry after {count} failed try(s)", { count: 2 })).toBe("Retry after {count} failed tries");
		expect(settlePlurals("{count} die(s)", { count: 2 })).toBe("{count} dice");
		expect(settlePlurals("{count} die(s)", { count: 1 })).toBe("{count} die");
		expect(settlePlurals("{npcs} standard NPC(s) cleared, {injuries} injury(s) healed.", { npcs: 1, injuries: 2 }))
			.toBe("{npcs} standard NPC cleared, {injuries} injuries healed.");
		expect(settlePlurals("{injuries} injury(s) healed.", { injuries: 1 })).toBe("{injuries} injury healed.");
	});

	it("leaves one with no number before it, and strings with none", () => {
		expect(settlePlurals("Career Level(s) {levels}", { levels: "3, 4" })).toBe("Career Level(s) {levels}");
		expect(settlePlurals("{name} round(s)", { name: "Ana" })).toBe("{name} round(s)");
		expect(settlePlurals("Plain text", { count: 1 })).toBe("Plain text");
	});

	it("leaves every string of ours readable: a counted word always ends whole", () => {
		const strings = [];
		const walk = (node) => Object.values(node).forEach((value) => (typeof value === "string" ? strings.push(value) : walk(value)));
		walk(en);
		for (const text of strings.filter((entry) => entry.includes("(s)"))) {
			const data = Object.fromEntries([...text.matchAll(/\{([^}]+)\}/g)].map((match) => [match[1], 1]));
			const settled = settlePlurals(text, data);
			if (Object.keys(data).length && /\{[^}]+\}[^(]*\w\(s\)/.test(text)) expect(settled, text).not.toMatch(/\w\(s\)/);
		}
	});

	it("counts 1 die where a number counts dice (F-076)", () => {
		expect(settlePlurals("{count} GC dice", { count: 1 })).toBe("{count} GC die");
		expect(settlePlurals("+{count} action dice", { count: 1 })).toBe("+{count} action die");
		expect(settlePlurals("The GC gains {dice} action dice.", { dice: 2 })).toBe("The GC gains {dice} action dice.");
		expect(settlePlurals("{count} dice", { count: "1" })).toBe("{count} die");
		expect(settlePlurals("{name} rolls the dice", { name: "Ana" })).toBe("{name} rolls the dice");
	});
});
