import { readdirSync, readFileSync } from "node:fs";
import { extname, join, relative } from "node:path";
import Handlebars from "handlebars";
import { describe, expect, it } from "vitest";
import { ATTRIBUTES } from "../module/config.js";

const root = join(import.meta.dirname, "..");
const systemManifest = JSON.parse(readFileSync(join(root, "system.json"), "utf8"));
const lang = JSON.parse(readFileSync(join(root, "languages/en.json"), "utf8"));

/** @returns {string[]} Every file under `dir` with the given extension. */
function walk(dir, extension) {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return walk(path, extension);
		return extname(entry.name) === extension ? [path] : [];
	});
}

const lookup = (key) => key.split(".").reduce((node, part) => node?.[part], lang);
const templates = walk(join(root, "templates"), ".hbs");
const scripts = [...walk(join(root, "module"), ".js"), join(root, "spycraft.js")];

describe("templates", () => {
	it.each(templates.map((file) => [relative(root, file), file]))("%s compiles", (_name, file) => {
		expect(() => Handlebars.precompile(readFileSync(file, "utf8"))).not.toThrow();
	});
});

describe("localization", () => {
	const quoted = [...templates, ...scripts].flatMap((file) =>
		[...readFileSync(file, "utf8").matchAll(/["'](spycraft\.[\w.]+)["']/g)].map((match) => match[1]));

	// Keys built at runtime from the config lists.
	const built = ATTRIBUTES.map((key) => `spycraft.attributes.${key}`);

	it.each([...new Set([...quoted, ...built])])("%s exists", (key) => {
		expect(typeof lookup(key)).toBe("string");
	});

	it("names every document type", () => {
		for (const [documentName, types] of Object.entries(systemManifest.documentTypes)) {
			for (const type of Object.keys(types)) {
				expect(lang.TYPES[documentName]?.[type], `${documentName}.${type}`).toBeTypeOf("string");
			}
		}
	});
});
