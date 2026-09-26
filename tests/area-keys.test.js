/**
 * The localization keys module/actions/area.js and hazards.js build from
 * their rules' tables, which tests/templates.test.js can't see quoted.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FIRE_DOUSING, SMOKE_DENSITY, WIND } from "../module/rules/areas.js";
import { CONTAGIONS } from "../module/rules/contagions.js";
import { CONDITIONS } from "../module/rules/conditions.js";

const lang = JSON.parse(readFileSync(join(import.meta.dirname, "..", "languages", "en.json"), "utf8"));
const lookup = (key) => key.split(".").reduce((node, part) => node?.[part], lang);

const keys = [
	...["blast", "cone", "cluster", "gas", "light"].flatMap((kind) => [`spycraft.area.kinds.${kind}`, `spycraft.area.placeKind.${kind}`]),
	...Object.keys(SMOKE_DENSITY).map((key) => `spycraft.area.density.${key}`),
	...Object.keys(WIND).map((key) => `spycraft.area.wind.${key}`),
	...["none", "half", "full"].map((key) => `spycraft.area.moved.${key}`),
	...["primary", "secondary"].map((key) => `spycraft.area.stages.${key}`),
	...["fire", "smoke", "gas", "light"].map((key) => `spycraft.area.start.${key}`),
	...[...Object.keys(FIRE_DOUSING), "roll", "wash"].map((key) => `spycraft.area.tend.${key}`),
	...["basic", "improved", "advanced"].map((key) => `spycraft.area.contagionGroups.${key}`),
	...[...new Set(Object.values(CONTAGIONS).map((entry) => entry.key))].map((key) => `spycraft.area.contagions.${key}`),
	...[...new Set(Object.values(CONTAGIONS).flatMap((entry) => [entry.primary, entry.secondary])
		.map((phase) => phase.effect.condition?.id).filter(Boolean))].map((id) => `spycraft.conditions.${id}`),
	...["smokeLight", "smokeModerate", "smokeDense", "burning", "holdingBreath", "airSupply"].map((id) => `spycraft.conditions.${id}`),
	...["blastStun", "ignite", "contagion", "smoke", "breath"].map((key) => `spycraft.save.consequences.${key}`)
];

describe("area and hazard localization", () => {
	it.each(keys)("%s exists", (key) => {
		expect(typeof lookup(key)).toBe("string");
	});

	it("names only conditions the system has", () => {
		for (const entry of Object.values(CONTAGIONS)) {
			for (const phase of [entry.primary, entry.secondary]) {
				if (phase.effect.condition) expect(CONDITIONS[phase.effect.condition.id]).toBeDefined();
			}
		}
	});
});
