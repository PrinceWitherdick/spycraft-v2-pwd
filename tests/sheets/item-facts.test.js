import { beforeAll, describe, expect, it, vi } from "vitest";

let facts;
beforeAll(async () => {
	vi.stubGlobal("game", { i18n: { localize: (key) => key, format: (key) => key, lang: "en" } });
	facts = await import("../../module/sheets/item-facts.js");
});

/** A gear context with nothing in it but what a test sets. */
const gearContext = (context = {}) => ({ selects: [], columns: [], qualities: [], ownedSelects: [], links: [], sourceOptions: [], categoryOptions: [], ...context });
const column = (key, value) => ({ key, label: `col.${key}`, value });

describe("an item's facts (M194)", () => {
	it("leaves out what's blank: nothing, a 0 or the tables' dash", () => {
		for (const value of ["", " ", "—", "-", 0, null, undefined]) expect(facts.isFilled(value), JSON.stringify(value)).toBe(false);
		for (const value of ["1d10", "0/0", 1, 0.5]) expect(facts.isFilled(value), JSON.stringify(value)).toBe(true);
	});

	it("reads a gear item's selects by their labels, and its columns, but not how the system is set up", () => {
		const gear = gearContext({
			selects: [
				{ name: "system.caliber", label: "caliber", value: 2, options: [{ value: 0, label: "—" }, { value: 2, label: "II" }] },
				{ name: "system.animation", label: "animation", value: "rifle", options: [{ value: "rifle", label: "Rifle" }], setup: true },
				{ name: "system.gearKind", label: "kind", value: "computer", options: [{ value: "computer", label: "A computer" }], setup: true },
				{ name: "system.scale", label: "scale", value: "", options: [{ value: "", label: "As printed" }] }
			],
			columns: [column("damage", "1d10"), column("qualities", "ACC"), column("quantity", 1), column("weight", 0), column("complexity", "—")],
			qualities: [{ label: "Accurate" }]
		});
		expect(facts.gearFacts({ system: {} }, gear)).toEqual([{ label: "caliber", value: "II" }, { label: "col.damage", value: "1d10" }]);
	});

	it("reads ammunition's kind though it's left to its name", () => {
		const gear = gearContext({ selects: [{ name: "system.kind", label: "kind", value: "", options: [{ value: "", label: "From the name" }], fact: "Hollow point" }] });
		expect(facts.gearFacts({ system: {} }, gear)).toEqual([{ label: "kind", value: "Hollow point" }]);
	});

	it("says where an owned item came from, what it's fitted to and what it has been through, but not what has a field", () => {
		const items = new Map([["host", { id: "host", system: {} }]]);
		const item = { id: "self", parent: { items }, system: { pick: { source: "mission", category: "" }, failedSaves: 1, criticalsTaken: 0, shoddy: 0, powerLost: 0 } };
		const gear = gearContext({
			sourceOptions: [{ value: "mission", label: "Mission pick" }],
			categoryOptions: [{ value: "", label: "Its own (W)" }],
			ownedSelects: [
				{ name: "system.pick.mode", label: "mode", value: "", options: [{ value: "", label: "Whole" }] },
				{ name: "system.hardpointReloads", label: "reloads", value: "0", options: [{ value: "0", label: "None" }] },
				{ name: "system.paidWith", label: "paid", value: "", options: [{ value: "", label: "An upgrade" }], always: true },
				{ name: "system.choice", label: "choice", value: "dex", options: [{ value: "dex", label: "Dexterity" }], live: true }
			],
			links: [
				{ label: "in", value: "host", options: [{ value: "host", label: "Rifle" }] },
				{ label: "housing", value: "Pen", options: [{ value: "Pen", label: "Pen" }] }
			]
		});
		const found = facts.ownedFacts(item, gear);
		expect(found.map(({ label, value, itemId }) => [label, value, itemId])).toEqual([
			["spycraft.gear.source", "Mission pick", undefined], ["spycraft.gear.pickCategory", "Its own (W)", undefined], ["paid", "An upgrade", undefined],
			["in", "Rifle", "host"], ["housing", "Pen", undefined], ["spycraft.gear.failedSaves", 1, undefined]
		]);
		expect(facts.ownedFacts({ ...item, parent: null }, gear)).toEqual([]);
	});

	it("says what the owner's feats make of an owned item (F-146, F-280, p38, p199–200)", () => {
		const owned = (system, effects = {}, name = "Radio") => facts.ownerNumberFacts({ type: "gear", name, parent: { system: { featEffects: effects } }, system }, { threatLevel: 2 });
		const labels = (list) => list.map((entry) => entry.label);
		// Electronic Warrior's Signal Rating and range, as the owner's.
		expect(labels(owned({ powerValue: 7, range: "25 miles", ownerNumbers: { signal: { power: 9, increment: 165000 }, device: { power: 7, perDie: 0 }, saveBonus: 0 } })))
			.toEqual(["spycraft.gear.ownedFacts.signal", "spycraft.gear.ownedFacts.increment"]);
		// Trap Master's on a security device only.
		const device = { powerValue: 4, itemKind: "securityDevice", ownerNumbers: { signal: { power: 4, increment: null }, device: { power: 6, perDie: 1 }, saveBonus: 0 } };
		expect(labels(owned(device))).toEqual(["spycraft.gear.ownedFacts.device"]);
		expect(labels(owned({ ...device, itemKind: "" })), "not a device").toEqual([]);
		// Mother Hen's save, and a lapsed Clean and Polished.
		const glock = { save: 10, unpolished: true, pick: { source: "possession" }, ownerNumbers: { signal: { power: 0, increment: null }, device: { power: 0, perDie: 0 }, saveBonus: 4 } };
		expect(labels(owned(glock, { polishedPossessions: true }))).toEqual(["spycraft.gear.ownedFacts.save", "spycraft.gear.ownedFacts.polish"]);
		expect(labels(owned(glock)), "no Clean and Polished").toEqual(["spycraft.gear.ownedFacts.save"]);
		// Micro-Miniaturized's Recoil: a miniature's +5 gone when it fits after all (p199, p281).
		const blank = { signal: { power: 0, increment: null }, device: { power: 0, perDie: 0 }, saveBonus: 0 };
		const mini = owned({ recoilValue: 7, ownerNumbers: { ...blank, recoil: 2 } }, {}, "Pistol");
		expect(labels(mini)).toEqual(["spycraft.gear.ownedFacts.recoil"]);
		expect(owned({ recoilValue: 2, ownerNumbers: { ...blank, recoil: 2 } }, {}, "Pistol"), "as printed").toEqual([]);
		expect(owned({ recoilValue: null, ownerNumbers: { ...blank, recoil: null } }, {}, "Knife"), "no Recoil").toEqual([]);
		// Complex Substitution's +5 on a code, its Complexity read at the Threat Level.
		const code = owned({ category: "T", complexity: "18+(2×TL)/+0" }, { codeDcBonus: 5 }, "Code");
		expect(labels(code)).toEqual(["spycraft.gear.ownedFacts.decipher"]);
		expect(owned({ category: "T", complexity: "18+(2×TL)/+0" }, {}, "Code"), "without it").toEqual([]);
	});
});
