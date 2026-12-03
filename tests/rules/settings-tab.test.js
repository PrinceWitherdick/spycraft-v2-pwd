import { describe, expect, it } from "vitest";
import {
	SETTING_GROUPS, entryIdle, groupsFor, offersMenu, offersSetting, sectionEntries, settingMatches, settingRow, settingValue, trimmedLabel
} from "../../module/rules/settings-tab.js";

describe("the Settings page's groups", () => {
	it("keeps the GM's groups from players", () => {
		expect(groupsFor(true)).toEqual(SETTING_GROUPS);
		expect(groupsFor(false).every((group) => !group.gmOnly)).toBe(true);
	});

	it("only writes the settings and opens the windows it offers", () => {
		expect(offersSetting("initiativeMode", true)).toBe(true);
		expect(offersSetting("initiativeMode", false)).toBe(false);
		expect(offersSetting("restoreOpenSheets", false)).toBe(true);
		expect(offersSetting("targetReadout", false)).toBe(true);
		expect(offersSetting("vehicleCrewCard", false)).toBe(true);
		expect(offersSetting("targetReadoutDefense", true)).toBe(true);
		expect(offersSetting("targetReadoutDefense", false)).toBe(false);
		expect(offersSetting("agentSheet", false)).toBe(true);
		expect(offersSetting("agentFileTheme", false)).toBe(true);
		expect(offersSetting("gcActionDice", true)).toBe(false);
		expect(offersSetting("npcAmmo", true)).toBe(true);
		expect(offersSetting("npcAmmo", false)).toBe(false);
		expect(offersSetting("testMacros", true)).toBe(false);
		expect(offersMenu("rulebookMenu", true)).toBe(true);
		expect(offersMenu("rulebookMenu", false)).toBe(false);
	});

	it("puts each setting in one group", () => {
		const keys = SETTING_GROUPS.flatMap((group) => group.keys);
		expect(new Set(keys).size).toBe(keys.length);
		expect(offersSetting("mapReadingCover", true)).toBe(true);
		expect(offersSetting("mapReadingCover", false)).toBe(false);
		expect(offersSetting("effectsMotion", false)).toBe(true);
	});

	it("gathers each group's settings and windows from its sections", () => {
		const table = SETTING_GROUPS.find((group) => group.id === "table");
		expect(table.keys).toEqual(expect.arrayContaining(["initiativeMode", "longTermGear", "conflictAutoAdvance"]));
		expect(table.menus).toEqual(["setupMenu", "campaignMenu"]);
		expect(offersMenu("animationResetMenu", true)).toBe(true);
		expect(offersSetting("offTurnMovesFree", true)).toBe(true);
	});

	it("gives a group of more than one section a subheading for each, with ids its own", () => {
		for (const group of SETTING_GROUPS) {
			const ids = group.sections.map((section) => section.id);
			expect(new Set(ids).size, group.id).toBe(ids.length);
			if (group.sections.length > 1) for (const section of group.sections) expect(section.title, `${group.id}.${section.id}`).toMatch(/^spycraft\./);
		}
	});

	it("draws an entry under a setting of its own section, after it", () => {
		const nested = SETTING_GROUPS.flatMap((group) => group.sections).flatMap((section) => {
			const entries = sectionEntries(section);
			return entries.map((entry, index) => ({ entry, before: entries.slice(0, index) })).filter(({ entry }) => entry.under);
		});
		// The files' theme isn't under the agents' sheet setting: it themes the NPC file too (M203).
		expect(nested.map(({ entry }) => entry.key ?? entry.menu)).toEqual(["offTurnMovesFree", "animationResetMenu"]);
		for (const { entry, before } of nested) expect(before.map((other) => other.key), entry.key ?? entry.menu).toContain(entry.under);
	});
});

describe("entryIdle", () => {
	it("is idle only while the setting it's under holds one of its values", () => {
		const offTurn = { under: "movementDial", offWhen: ["off"] };
		expect(entryIdle(offTurn, "off")).toBe(true);
		expect(entryIdle(offTurn, "by-turn")).toBe(false);
		expect(entryIdle({ under: "animateOn" }, "attack")).toBe(false);
	});
});

describe("trimmedLabel", () => {
	it("drops what comes before the first colon and begins the rest with a capital", () => {
		expect(trimmedLabel("Map reading: who sees whom")).toBe("Who sees whom");
		expect(trimmedLabel("Map reading: weather, noise and distance")).toBe("Weather, noise and distance");
		expect(trimmedLabel("Initiative")).toBe("Initiative");
		expect(trimmedLabel("Odd: ")).toBe("Odd: ");
	});
});

describe("settingMatches", () => {
	it("matches every word of the query, in any case, anywhere in the row", () => {
		const row = ["Initiative mode", "Fluid or static initiative.", "The game"];
		expect(settingMatches("", row)).toBe(true);
		expect(settingMatches("   ", row)).toBe(true);
		expect(settingMatches("INIT", row)).toBe(true);
		expect(settingMatches("static game", row)).toBe(true);
		expect(settingMatches("  fluid   mode ", row)).toBe(true);
		expect(settingMatches("static ammo", row)).toBe(false);
		expect(settingMatches("x", [])).toBe(false);
	});
});

describe("settingRow", () => {
	it("draws a tick box", () => {
		expect(settingRow("a", { kind: "check", name: "n", hint: "h" }, true))
			.toEqual({ key: "a", label: "n", hint: "h", isCheck: true, checked: true });
	});

	it("draws a drop-down with the current choice selected", () => {
		const row = settingRow("mode", { kind: "choice", choices: { fluid: "F", static: "S" } }, "static");
		expect(row.isChoice).toBe(true);
		expect(row.choices).toEqual([
			{ value: "fluid", label: "F", selected: false },
			{ value: "static", label: "S", selected: true }
		]);
	});

	it("draws a number box with its bounds", () => {
		expect(settingRow("level", { kind: "number", min: 0, max: 20, step: 1 }, 3))
			.toMatchObject({ isNumber: true, min: 0, max: 20, step: 1, value: 3 });
	});

	it("draws nothing it doesn't know how to", () => {
		expect(settingRow("x", null, 1)).toBeNull();
		expect(settingRow("x", { kind: "object" }, {})).toBeNull();
	});
});

describe("settingValue", () => {
	it("holds a number to its bounds and to whole steps", () => {
		const shape = { kind: "number", min: 0, max: 20, step: 1 };
		expect(settingValue(shape, "5")).toBe(5);
		expect(settingValue(shape, "25")).toBe(20);
		expect(settingValue(shape, "-3")).toBe(0);
		expect(settingValue(shape, "2.6")).toBe(3);
		expect(settingValue(shape, "")).toBeUndefined();
		expect(settingValue(shape, "x")).toBeUndefined();
	});

	it("takes only a choice the setting has", () => {
		const shape = { kind: "choice", choices: { fluid: "F", static: "S" } };
		expect(settingValue(shape, "static")).toBe("static");
		expect(settingValue(shape, "other")).toBeUndefined();
	});

	it("reads a tick box", () => {
		expect(settingValue({ kind: "check" }, 1)).toBe(true);
		expect(settingValue({ kind: "check" }, false)).toBe(false);
	});
});
