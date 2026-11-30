import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { SYSTEM_ID } from "../module/system-id.js";
import { ALWAYS, addCoverage, batchesFor, batchesRunning, changedFiles, changedLines } from "../scripts/smoke-select.js";

const folders = [];
/** A folder of files, as a checkout or the copy a full run kept. */
function tree(files) {
	const base = mkdtempSync(join(tmpdir(), "smoke-select-"));
	folders.push(base);
	for (const [path, text] of Object.entries(files)) {
		mkdirSync(dirname(join(base, path)), { recursive: true });
		writeFileSync(join(base, path), text);
	}
	return base;
}
afterAll(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true })));

describe("which lines changed", () => {
	const text = (...lines) => lines.join("\n");
	it("finds a line changed, gone or added, and nothing in what's the same", () => {
		expect(changedLines(text("a", "b", "c"), text("a", "b", "c"))).toEqual([]);
		expect(changedLines(text("a", "b", "c"), text("a", "B", "c"))).toContain(2);
		expect(changedLines(text("a", "b", "c", "d"), text("a", "c", "d"))).toEqual([2]);
		expect(changedLines(text("a", "b", "c"), text("a", "b", "new", "c"))).toEqual([2]);
	});

	it("leaves out the lines between two changes, and a carriage return", () => {
		const before = Array.from({ length: 40 }, (_, index) => `line ${index + 1}`);
		const after = [...before];
		after[4] = "changed";
		after[30] = "changed too";
		const lines = changedLines(before.join("\n"), after.join("\r\n"));
		expect(lines).toEqual(expect.arrayContaining([5, 31]));
		expect(lines.filter((line) => line > 6 && line < 30)).toEqual([]);
	});

	it("takes a file that's new, or gone", () => {
		expect(changedLines("", text("a", "b")).length).toBeGreaterThan(0);
		expect(changedLines(text("a", "b"), "").length).toBeGreaterThan(0);
	});
});

describe("what a batch ran", () => {
	it("keeps the lines of the functions that ran in the system's own files", () => {
		const source = "const a = 1;\nexport function ran() {\n\treturn a;\n}\nexport function idle() {\n\treturn 0;\n}\n";
		const base = tree({ "module/x.js": source });
		const at = (text) => source.indexOf(text);
		const store = {};
		addCoverage(store, "wealth", [
			{ url: `http://localhost:30100/systems/${SYSTEM_ID}/module/x.js`, functions: [
				{ ranges: [{ startOffset: at("function ran"), endOffset: at("}\nexport") + 1, count: 2 }] },
				{ ranges: [{ startOffset: at("function idle"), endOffset: source.length - 1, count: 0 }] }
			] },
			{ url: "http://localhost:30100/scripts/foundry.mjs", functions: [{ ranges: [{ startOffset: 0, endOffset: 5, count: 1 }] }] },
			{ url: `http://localhost:30100/systems/${SYSTEM_ID}/tests/foundry/wealth.smoke.js`, functions: [] },
			{ url: "", functions: [] }
		], base);
		expect(store).toEqual({ wealth: { "module/x.js": ["2-4"] } });
	});

	const coverage = {
		boot: { "module/x.js": ["1-60", "40-50"] },
		one: { "module/x.js": ["5-20", "10-12", "40-50"] },
		two: { "module/x.js": ["5-20", "40-50"] },
		three: { "module/x.js": ["40-50"] },
		four: { "module/x.js": ["40-50"] }
	};

	it("gives a line to the innermost function over it", () => {
		expect([...batchesRunning(coverage, "module/x.js", [11])]).toEqual(["one"]);
		expect([...batchesRunning(coverage, "module/x.js", [6])].sort()).toEqual(["one", "two"]);
		expect([...batchesRunning(coverage, "module/x.js", [45])].sort()).toEqual(["four", "one", "three", "two"]);
		expect([...batchesRunning(coverage, "module/y.js", [1])]).toEqual([]);
	});

	it("gives a line in no function to the batches that run what most don't", () => {
		expect([...batchesRunning(coverage, "module/x.js", [2])].sort()).toEqual(["one", "two"]);
	});
});

describe("which batches a change needs", () => {
	const files = {
		"module/wealth.js": "export const A = 1;\nexport function wealth() {\n\treturn A;\n}\nexport function debt() {\n\treturn \"spycraft.debt\";\n}\n",
		"module/parts.js": "export const PARTS = {\n\t\"spycraft-line\": \"item/line.hbs\"\n};\nexport function sheet() {\n\treturn \"item/sheet.hbs\";\n}\n",
		"templates/item/line.hbs": "<p>line</p>",
		"templates/item/sheet.hbs": "<div>{{> spycraft-line}}</div>",
		"styles/a.css": "a {}",
		"languages/en.json": JSON.stringify({ spycraft: { debt: "Debt", other: "Other" } }),
		"packs/src/feats/iron-will.json": JSON.stringify({ name: "Iron Will", system: { page: 1 } }),
		"tests/foundry/helpers.js": "export const pause = () => 1;\nexport function sign() {\n\treturn 1;\n}\n",
		"tests/foundry/harness.js": "export const it = 1;\n",
		...Object.fromEntries([...ALWAYS, "wealth", "sheets", "feats", "idle", "hints", "packs"].map((name) => [`tests/foundry/${name}.smoke.js`, `// ${name}\n`])),
		"tests/foundry/feats.smoke.js": "it(\"Iron Will\", () => sign());\n"
	};
	const coverage = {
		boot: { "module/wealth.js": ["1-8"], "module/parts.js": ["1-7"] },
		wealth: { "module/wealth.js": ["2-4"] },
		feats: { "module/wealth.js": ["5-7"] },
		sheets: { "module/parts.js": ["4-6"] },
		idle: {}
	};
	const kept = tree(files);
	/** The batches picked besides those that always run, for the files given in place of the kept ones. */
	const picked = (changes) => {
		const root = tree({ ...files, ...changes });
		const found = changedFiles(kept, root);
		expect(found.sort()).toEqual(Object.keys(changes).sort());
		const { batches, all } = batchesFor({ coverage, kept, root, files: found });
		expect(batches).toEqual(expect.arrayContaining([...ALWAYS]));
		return all ? "all" : batches.filter((name) => !ALWAYS.includes(name));
	};

	it("picks the batches that ran the changed function, and no others", () => {
		expect(picked({ "module/wealth.js": files["module/wealth.js"].replace("return A", "return A + 1") })).toEqual(["wealth"]);
		expect(picked({})).toEqual([]);
	});

	it("picks the batches that draw a template, through the templates that take it as a partial", () => {
		expect(picked({ "templates/item/sheet.hbs": "<div>new</div>" })).toEqual(["sheets"]);
		expect(picked({ "templates/item/line.hbs": "<p>new</p>" })).toEqual(["sheets"]);
	});

	it("picks the batches that show words that changed", () => {
		expect(picked({ "languages/en.json": JSON.stringify({ spycraft: { debt: "Owed", other: "Other" } }) })).toEqual(["feats"]);
	});

	it("picks what styles, packs and tests need", () => {
		expect(picked({ "styles/a.css": "a { color: red }" })).toEqual(["hints"]);
		expect(picked({ "packs/src/feats/iron-will.json": JSON.stringify({ name: "Iron Will", system: { page: 2 } }) })).toEqual(["feats", "packs"]);
		expect(picked({ "tests/foundry/idle.smoke.js": "// idle, changed\n" })).toEqual(["idle"]);
		expect(picked({ "tests/foundry/helpers.js": files["tests/foundry/helpers.js"].replace("\treturn 1", "\treturn 2") })).toEqual(["feats"]);
	});

	it("picks every batch when the suite's own machinery changed", () => {
		expect(picked({ "tests/foundry/harness.js": "export const it = 2;\n" })).toBe("all");
	});
});
