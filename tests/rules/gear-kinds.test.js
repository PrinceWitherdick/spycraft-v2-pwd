import { describe, expect, it } from "vitest";
import { GEAR_KINDS, GEAR_KIND_CHOICES, gearKindOf, kindFromName } from "../../module/rules/gear-kinds.js";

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

	it("offers blank, none and every kind as choices", () => {
		expect(GEAR_KIND_CHOICES).toEqual(["", "none", ...GEAR_KINDS]);
		expect(new Set(GEAR_KINDS).size).toBe(GEAR_KINDS.length);
	});
});
