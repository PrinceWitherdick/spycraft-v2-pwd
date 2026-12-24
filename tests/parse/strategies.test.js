import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { STRATEGIES, findStrategy } from "../../module/rules/conflict-strategies.js";
import { advantageMoreMessage } from "../../module/rules/conflict-view.js";
import { advantageStep } from "../../module/rules/conflicts.js";
import { ROOT } from "../../scripts/files.js";
import { documentId } from "../../scripts/parse/documents.js";
import { formatter, strategyDocuments, strategySummary } from "../../scripts/parse/strategies.js";

const lang = JSON.parse(readFileSync(join(ROOT, "languages", "en.json"), "utf8"));

describe("strategyDocuments", () => {
	const entries = strategyDocuments(lang);
	const items = entries.filter(({ document }) => document.type === "strategy");

	it("gives every card its own file and id", () => {
		expect(new Set(entries.map(({ file }) => file)).size).toBe(entries.length);
		expect(new Set(entries.map(({ document }) => document._id)).size).toBe(entries.length);
	});

	it("keys each card's id by conflict, so Set Up appears once a conflict", () => {
		const setUps = items.filter(({ document }) => document.system.key === "setUp");
		expect(setUps.length).toBeGreaterThan(1);
		for (const { document } of setUps) expect(document._id).toBe(documentId("strategies", `${document.system.conflict}:setUp`));
	});
});

describe("strategySummary", () => {
	it("says who may play it, its modifier, what it needs and what it offers", () => {
		const html = strategySummary(findStrategy("chase", "clip"), lang);
		expect(html).toContain("Either side");
		expect(html).toContain("−4");
		expect(html).toContain("Lead 1–2");
		expect(html).toContain("<strong>Defense:</strong>");
		expect(html).toContain("<strong>Impact:</strong>");
	});

	it("gives a Predator's round length and other skill", () => {
		const html = strategySummary(findStrategy("interrogation", "headFake"), lang);
		expect(html).toContain("Manipulate (Wis)");
		expect(html).toContain("30 minute");
	});

	it("offers any Advantage but Victory for a class ability's Strategy", () => {
		expect(strategySummary(findStrategy("chase", "thatsImpossible"), lang)).toContain("any Advantage but Victory");
	});
});

describe("formatter", () => {
	it("fills placeholders and refuses a missing key", () => {
		const { format, has } = formatter({ a: { b: "x {n} y" } });
		expect(format("a.b", { n: 3 })).toBe("x 3 y");
		expect(has("a.c")).toBe(false);
		expect(() => format("a.c")).toThrow();
	});
});

describe("every Strategy's description", () => {
	const items = strategyDocuments(lang).filter(({ document }) => document.type === "strategy").map(({ document }) => document);
	const { format, has } = formatter(lang);

	it("reads as English at one pick: no unsettled plural, and no number that comes to nothing", () => {
		for (const item of items) {
			const text = item.system.description;
			expect(text, item.name).not.toMatch(/\(s\)|\b0 (more|lower|wider)\b|\{\w+\}/);
			expect(text, item.name).not.toMatch(/\b1 (rounds|hours|events|grades|files|secrets|clues|Sites|Profiles|dice|times|minutes|days)\b/);
		}
	});

	it("says what each extra pick in the same round adds, for every Advantage that grows (p369–390)", () => {
		let grown = 0;
		for (const row of STRATEGIES) {
			if (row.advantages === "any") continue;
			const html = strategySummary(row, lang);
			for (const key of row.advantages) {
				if (!advantageStep(row.conflict, key)) continue;
				grown += 1;
				const entry = html.split("<li>").find((part) => part.startsWith(`<strong>${format(`spycraft.conflict.advantages.${key}`)}:`));
				expect(entry, `${row.conflict} ${row.key} ${key}`).toMatch(/extra picks?\b/);
			}
		}
		expect(grown).toBeGreaterThan(100);
	});

	it("writes the growth from the tracker's numbers", () => {
		const more = advantageMoreMessage("infiltration", "accessPoint", has);
		expect(format(more.text, more.data)).toBe("Every 2 extra picks in the same round add 1 more hour, to 4 at most.");
		expect(strategySummary(findStrategy("chase", "clip"), lang)).toContain("Each extra pick in the same round adds +2 more");
	});

	it("matches the pack's sources", () => {
		for (const { file, document } of strategyDocuments(lang)) {
			if (document.type !== "strategy") continue;
			const stored = JSON.parse(readFileSync(join(ROOT, "packs", "src", "strategies", file), "utf8"));
			expect(stored.system.description, file).toBe(document.system.description);
		}
	});
});
