/**
 * M165: the feat rows both feat tree views and the builder's feat table draw from (module/apps/feat-catalog.js), so they
 * can't drift apart on what's taken, what's met, or when another copy may be taken. Localization echoes its keys.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { checkPrerequisites, parsePrerequisites } from "../../module/rules/prerequisites.js";

let rows;
beforeAll(async () => {
	vi.stubGlobal("game", {
		i18n: {
			lang: "en",
			localize: (key) => key,
			format: (key, data) => `${key} ${JSON.stringify(data)}`
		}
	});
	rows = await import("../../module/apps/feat-catalog.js");
});

const entry = (name, prerequisites, system = {}) => ({
	uuid: `Compendium.x.feats.Item.${name.replace(/\W/g, "")}`, name, system: { tree: "basicCombat", prerequisites, ...system },
	requirements: parsePrerequisites(prerequisites)
});

describe("featRow", () => {
	it("reads met, unmet and every term's status from the check", () => {
		const feat = entry("Cleave Mastery", "BAB +3, Cleave Basics");
		const row = rows.featRow(feat, checkPrerequisites(feat.requirements, { bab: 4, feats: [] }), []);
		expect(row).toMatchObject({ uuid: feat.uuid, name: "Cleave Mastery", tree: "basicCombat", met: false, taken: false, heldId: "", againHint: "", unknown: false });
		expect(row.terms).toEqual([{ text: "BAB +3", status: "met" }, { text: "Cleave Basics", status: "unmet" }]);
		expect(row.unmet).toContain("Cleave Basics");
	});

	it("marks a feat held, case aside, by its first copy, and offers another only under a repeatable feat's cap", () => {
		const once = entry("Toughness", "", { repeatable: true, maxTimes: 3 });
		const check = checkPrerequisites([], {});
		const owned = [{ id: "a", name: "toughness" }, { id: "b", name: "Toughness" }, { id: "c", name: "Other" }];
		expect(rows.featRow(once, check, owned)).toMatchObject({ taken: true, heldId: "a" });
		expect(rows.featRow(once, check, owned).againHint).toContain("spycraft.builder.takeAgainHint");
		expect(rows.featRow(once, check, [...owned, { id: "d", name: "Toughness" }]).againHint).toBe("");
		expect(rows.featRow(entry("Cleave Basics", ""), check, [{ id: "e", name: "Cleave Basics" }]).againHint).toBe("");
	});

	it("lists a feat's terms plain when there's no agent to test them against", () => {
		const feat = entry("Cleave Mastery", "BAB +3, Cleave Basics");
		const row = rows.featRow(feat, rows.plainCheck(feat.requirements), []);
		expect(row.met).toBe(true);
		expect(row.terms).toEqual([{ text: "BAB +3", status: "plain" }, { text: "Cleave Basics", status: "plain" }]);
	});
});

describe("featLookups", () => {
	it("finds feats by name and links them in one graph", () => {
		const feats = [entry("Cleave Basics", ""), entry("Cleave Mastery", "Cleave Basics")];
		const { featsByName, featGraph } = rows.featLookups(feats);
		expect(featsByName.get("cleave mastery")).toBe(feats[1]);
		expect(featGraph.edges).toEqual([{ from: feats[0].uuid, to: feats[1].uuid, alt: false }]);
	});
});