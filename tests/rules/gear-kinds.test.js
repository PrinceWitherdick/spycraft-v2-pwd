import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { FIELD_GEAR_KINDS } from "../../module/rules/field-gear.js";
import { GEAR_KINDS, GEAR_KIND_CHOICES, gearKindOf, keptKind, kindFromName } from "../../module/rules/gear-kinds.js";

describe("what a gear pick works as (p278–279, p283–290)", () => {
	it("reads the kind from the name as the packs print it", () => {
		expect(kindFromName("Computer, laptop")).toBe("computer");
		expect(kindFromName("Computer software")).toBe("software");
		expect(kindFromName("Software, Virus")).toBe("virus");
		expect(kindFromName("Software, Anti-Virus")).toBe("antiVirus");
		expect(kindFromName("Software, Trace")).toBe("software");
		expect(kindFromName("Jammer")).toBe("jammer");
		expect(kindFromName("Skill training")).toBe("skillTraining");
		expect(kindFromName("Legal help, immunity")).toBe("immunity");
		expect(kindFromName("Radio, tactical")).toBeNull();
	});

	it("takes the kind entered over the name, so a renamed item keeps working", () => {
		expect(gearKindOf("computer", "Laptop")).toEqual({
			itemKind: "computer", computer: true, software: false, programKind: null, jammer: false, resourceKind: null, pickKind: null
		});
		expect(gearKindOf("featTraining", "Ausbildung").resourceKind).toBe("featTraining");
		expect(gearKindOf("jammer", "Störsender").jammer).toBe(true);
	});

	it("falls back to the name when none is entered", () => {
		expect(gearKindOf("", "Computer, desktop").computer).toBe(true);
		expect(gearKindOf("", "Laptop")).toEqual({
			itemKind: "", computer: false, software: false, programKind: null, jammer: false, resourceKind: null, pickKind: null
		});
	});

	it("counts a Virus or Anti-Virus as software with its program kind (p279)", () => {
		expect(gearKindOf("virus", "Worm")).toMatchObject({ itemKind: "virus", software: true, programKind: "virus", computer: false });
		expect(gearKindOf("", "Software, Anti-Virus")).toMatchObject({ software: true, programKind: "antiVirus" });
		expect(gearKindOf("software", "Software, Virus").programKind, "plain software chosen over the name").toBeNull();
	});

	it("lets the owner say an item is none of them whatever its name", () => {
		expect(gearKindOf("none", "Computer, laptop")).toEqual({
			itemKind: "", computer: false, software: false, programKind: null, jammer: false, resourceKind: null, pickKind: null
		});
	});

	it("knows the gear packs' field gear by name, and nothing else in them as field gear (p279, p285)", () => {
		const named = fs.readdirSync("packs/src/gear").filter((file) => file.endsWith(".json"))
			.map((file) => JSON.parse(fs.readFileSync(`packs/src/gear/${file}`, "utf8")).name)
			.map((name) => [name, kindFromName(name)])
			.filter(([, kind]) => FIELD_GEAR_KINDS.includes(kind));
		expect(Object.fromEntries(named)).toEqual({
			"Acid, commercial": "acid", "Acid, concentrated": "acid", "Acid, corrosive": "acid", "Acid, industrial": "acid", "Acid, mild": "acid",
			"Flare gun": "flareGun", Flashlight: "flashlight", Goggles: "goggles", "Laser designator": "laserDesignator", "Grapple gun, standard": "grappleGun", "Grapple gun, winch": "grappleWinch",
			"Medical gear, atropine shot (×3)": "atropine", "Medical gear, blood expander (×3)": "bloodExpander",
			"Medical gear, liquid skin patch (×3)": "liquidSkin", "Medical gear, antibiotic shot (×3)": "antibiotic",
			"Medical gear, antivenin shot (×3)": "antivenin", "Medical gear, stimulant shot (×3)": "stimulant"
		});
	});

	it("lets field gear be set by hand or opted out", () => {
		expect(gearKindOf("goggles", "Night eyes").itemKind).toBe("goggles");
		expect(gearKindOf("none", "Grapple gun, winch").itemKind).toBe("");
	});

	it("offers blank, none and every kind as choices", () => {
		expect(GEAR_KIND_CHOICES).toEqual(["", "none", ...GEAR_KINDS]);
		expect(new Set(GEAR_KINDS).size).toBe(GEAR_KINDS.length);
	});
});

describe("a renamed pick keeps its kind (F-227, p288)", () => {
	it("writes the old name's kind when the new name says another", () => {
		expect(keptKind({ stored: "", changed: undefined, from: "Cover identity", to: "Dr. Anna Weiss" })).toBe("coverIdentity");
		expect(keptKind({ stored: "", changed: "", from: "Computer, laptop", to: "My laptop" })).toBe("computer");
	});

	it("leaves an entered kind, a kind the change writes, a name that still says it, and a name that says nothing", () => {
		expect(keptKind({ stored: "computer", from: "Computer, laptop", to: "Laptop" })).toBeNull();
		expect(keptKind({ stored: "", changed: "none", from: "Cover identity", to: "Anna" })).toBeNull();
		expect(keptKind({ stored: "", from: "Cover identity", to: "Cover identity (Anna)" })).toBeNull();
		expect(keptKind({ stored: "", from: "Radio, tactical", to: "Radio" })).toBeNull();
	});
});
