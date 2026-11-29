import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const en = JSON.parse(readFileSync(new URL("../languages/en.json", import.meta.url), "utf8"));

/** The warnings the agent file draws as notes (ModernAgentSheet's NOTE_WARNINGS), with a title and line of their own. */
const NOTES = ["encumbered", "drained", "ranksWaiting", "picksRestricted"];

/** Every leaf key under an object, dotted ("vehicleUpgrade.engine"). */
const leaves = (object, prefix = "") => Object.entries(object).flatMap(([key, value]) => (typeof value === "string" ? [`${prefix}${key}`] : leaves(value, `${prefix}${key}.`)));

const lookup = (object, path) => path.split(".").reduce((node, key) => node?.[key], object);

describe("Agent file warning titles", () => {
	const file = en.spycraft.agent.file;
	const warnings = leaves(en.spycraft.warnings);

	it("gives every warning a bold title: a note's own, or a thing to fix's", () => {
		const missing = warnings.filter((key) => (NOTES.includes(key) ? !lookup(file.note, `${key}.title`) : typeof lookup(file.fixTitle, key) !== "string"));
		expect(missing).toEqual([]);
	});

	it("gives a note a line, and names no title for a warning that isn't there", () => {
		for (const name of NOTES) expect(lookup(file.note, `${name}.body`), name).toBeTruthy();
		const stray = leaves(file.fixTitle).filter((key) => !warnings.includes(key) || NOTES.includes(key));
		expect(stray).toEqual([]);
	});
});
