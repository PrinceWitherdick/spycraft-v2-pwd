import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { findStrategy } from "../../module/rules/conflict-strategies.js";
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
