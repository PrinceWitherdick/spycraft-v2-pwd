/**
 * The gear parse stage (scripts/parse/tables.js and gear.js), run on short
 * hand-written tables in the shape of xpdf's table mode. Items, numbers and
 * notes are invented (docs/LEGAL.md); only table numbers, column headings
 * and the few phrases the parser keys on are real.
 */
import { describe, expect, it } from "vitest";
import { folderChain } from "../../scripts/files.js";
import {
	BOOK_TABLES, COMMON_ITEMS, GEAR_TABLES, buildGearEntries, cellValue, commonItemEntry, gearDocuments, groupCategory, kitEntry, parseKits, quantityOf,
	readGearTable, tidyQualities
} from "../../scripts/parse/gear.js";
import { describe as describeEntry, findText, headingKeys, nameKeys, overrideFor, textIndex } from "../../scripts/parse/gear-text.js";
import { marksOf, readTable, sectionCaliber, splitCells, stripMarks, tableSegments } from "../../scripts/parse/tables.js";

/** A table-mode line: each cell padded to its column's width, after an indent. */
const line = (widths, cells) => `    ${cells.map((cell, index) => (index < cells.length - 1 ? cell.padEnd(widths[index]) : cell)).join("")}`;
const config = (id) => GEAR_TABLES.find((table) => table.id === id);
const read = (id, text) => readGearTable(config(id), tableSegments([{ page: 300, text }]));

describe("splitCells", () => {
	it("splits on two or more spaces or a tab, keeping where each cell starts", () => {
		expect(splitCells("  Widget, small  1 lbs.\t$10")).toEqual([
			{ text: "Widget, small", start: 2 },
			{ text: "1 lbs.", start: 17 },
			{ text: "$10", start: 24 }
		]);
	});
});

describe("footnote marks", () => {
	it("are stripped from cells and listed", () => {
		expect(stripMarks("Widget, large**")).toBe("Widget, large");
		expect(stripMarks("Radio, pocket †")).toBe("Radio, pocket");
		expect(stripMarks("R$400∆∆")).toBe("R$400");
		expect(marksOf("Widget, large**")).toEqual(["**"]);
		expect(marksOf("3.3 lbs.∆∆")).toEqual(["∆∆"]);
	});

	it("leave an empty cell blank and a wrapped list without its dangling comma", () => {
		expect(cellValue("—")).toBe("");
		expect(cellValue("—/1h")).toBe("—/1h");
		expect(cellValue("OPN (no cover),")).toBe("OPN (no cover)");
	});
});

describe("sectionCaliber", () => {
	it("reads Caliber lines, ranges, continuations and Reputation-only sections", () => {
		expect(sectionCaliber("Caliber I")).toBe(1);
		expect(sectionCaliber("Calibers III–V")).toBe(3);
		expect(sectionCaliber("Caliber IV Continued")).toBe(4);
		expect(sectionCaliber("Reputation/Net Worth Only")).toBe("rep");
		expect(sectionCaliber("Widget, small")).toBeNull();
	});
});

describe("readTable", () => {
	const widths = [26, 5, 6, 10, 8, 7];
	const text = [
		"Table 9.1: widget picks (descriptions: See page 999)",
		"",
		line(widths, ["Picks by Caliber", "PR", "Cap", "Weight", "Comp", "Year", "Street Value*"]),
		"",
		line(widths, ["Caliber I"]),
		"",
		line(widths, ["Widget, small (×2)", "1", "—", "1 lbs.", "10/+0", "1990s", "$10"]),
		line(widths, ["Widget, large**", "2", "+5", "5 lbs.", "12/+0", "1980s", "R$50"]),
		// An empty cell with no dash: the row is one cell short and is placed by position.
		line(widths, ["Widget, plain", "1", "", "2 lbs.", "10/+0", "1970s", "$20"]),
		line(widths, ["Any 2 Caliber I Widget picks ∆"]),
		line(widths, ["Calibers II–III"]),
		// A long name printed over two lines, the numbers on the second.
		line(widths, ["Widget, with a very"]),
		line(widths, ["long name †", "3", "—", "4 lbs.", "15/+1", "2000s", "$30"]),
		line(widths, ["Reputation/Net Worth Only"]),
		line(widths, ["Widget, grand", "9", "—", "9 lbs.", "40/+3", "2000s", "20/$1,000,000"]),
		["A Reader (Order #", "12345678)"].join(""),
		"    *   An invented note about the price column.",
		"    **  An invented note that runs on",
		"    to a second line.",
		"    Continued on page 301"
	].join("\n");
	const table = readTable(tableSegments([{ page: 300, text }]), { skip: /^Any \d/ });
	const byName = (name) => table.items.find((item) => stripMarks(item.cells[0]) === name);

	it("finds the rows under each section, skipping non-items", () => {
		expect(table.items.map((item) => [stripMarks(item.cells[0]), item.caliber])).toEqual([
			["Widget, small (×2)", 1],
			["Widget, large", 1],
			["Widget, plain", 1],
			["Widget, with a very long name", 2],
			["Widget, grand", "rep"]
		]);
		expect(table.skipped.map(({ name }) => name)).toEqual(["Any 2 Caliber I Widget picks"]);
	});

	it("places a short row's cells by column position", () => {
		expect(byName("Widget, plain").cells).toEqual(["Widget, plain", "1", "", "2 lbs.", "10/+0", "1970s", "$20"]);
		expect(table.positional).toHaveLength(1);
	});

	it("joins a name printed over two lines", () => {
		expect(byName("Widget, with a very long name").nameParts).toEqual({ lead: "Widget, with a very", main: "long name †", tails: [] });
	});

	it("collects footnotes, joining their wrapped lines, and drops the purchase watermark", () => {
		expect(table.footnotes).toEqual([
			{ mark: "*", text: "An invented note about the price column." },
			{ mark: "**", text: "An invented note that runs on to a second line." }
		]);
		expect(JSON.stringify(table)).not.toMatch(/Order #/);
	});
});

describe("vehicle rows (Table 4.16's shape)", () => {
	const widths = [20, 10, 6, 6, 8, 8, 5, 7, 10, 6, 24, 7];
	const text = [
		"Table 4.16: personal ground vehicle picks (descriptions: See page 999)",
		line(widths, ["Vehicle", "Size", "Occ", "A/T*", "MPH*", "D/S", "Upg", "Comp", "Cargo*", "R/F*", "Qualities", "Year", "SV"]),
		line(widths, ["Caliber I"]),
		line(widths, ["Trike, pedal**", "M (1×1)", "1", "PD/3", "PD", "10/+5", "—", "12/+0", "PD", "PD", "MUS, OPN (no cover),", "1990s", "$300"]),
		// Qualities running onto a line of their own.
		line(widths, ["", "", "", "", "", "", "", "", "", "", "ORD"]),
		"    +2 invented helmets (see page 999)",
		line(widths, ["Scooter, electric", "M (1×1)", "1+1", "2/4", "15/25", "10/+6", "1", "15/+0", "20 lbs.", "2/B", "OPN (no cover) STB", "2010s", "$900"]),
		line(widths, ["Calibers II–V"]),
		line(widths, ["None"]),
		"    **  With 1 Vehicle pick, the team gains 1 of this vehicle per team member."
	].join("\n");
	const { entries } = buildGearEntries({ tables: [read("4.16", text)] });
	const [trike, scooter] = entries;

	it("joins wrapped qualities and puts back a dropped comma", () => {
		expect(trike.system.qualities).toBe("MUS, OPN (no cover), ORD");
		expect(scooter.system.qualities).toBe("OPN (no cover), STB");
	});

	it("lists a text sub-row as something that comes with the vehicle", () => {
		expect(trike.system.includes).toEqual(["2 invented helmets"]);
	});

	it("gives one per team member when the footnote says so", () => {
		expect(trike.name).toBe("Trike, pedal");
		expect(trike.system.perTeam).toBe(true);
		expect(scooter.system.perTeam).toBe(false);
	});

	it("keeps the columns as printed and counts upgrades", () => {
		expect(scooter.system).toMatchObject({
			vehicleType: "personalGround", caliber: 1, size: "M (1×1)", occupancy: "1+1", accelerationTurning: "2/4", mph: "15/25",
			defenseSave: "10/+6", upgrades: 1, cargo: "20 lbs.", rangeFuel: "2/B", year: "2010s", streetValue: "$900", weight: 0
		});
	});
});

describe("armor rows (Table 4.13's shape)", () => {
	const widths = [26, 6, 6, 13, 5, 6, 8, 12, 5, 9, 7, 7];
	const text = [
		"Table 4.13: Security picks: Armor and Protective Gear (descriptions: See page 999)",
		line(widths, ["Armor Name", "Type", "DR*", "Resistances", "DP", "ACP", "Speed", "Search DC", "Upg", "Wgt", "Comp", "Year", "Value"]),
		line(widths, ["Caliber I"]),
		line(widths, ["Invented vest**", "P", "3/1", "—", "–1", "–1", "—", "14", "1", "4 lbs.", "15/+0", "1990s", "$300"]),
		line(widths, ["+Hat, invented", "—", "1/1", "—", "—", "–1†", "—", "obvious", "—", "1 lbs.", "10/+0", "1990s", "$50"]),
		line(widths, ["Caliber II"]),
		line(widths, ["Any 1 Caliber I armor or protective gear pick", "", "", "", "", "", "", "", "2"]),
		line(widths, ["Invented suit (sealed)", "F", "5/5", "CN (all)", "–4", "–3", "–5 ft.", "obvious", "—", "30 lbs.", "30/+2", "1970s", "$9,000"]),
		line(widths, ["+ Hat, invented", "—", "1/1", "—", "—", "–1†", "—", "obvious", "—", "1 lbs.", "10/+0", "1990s", "$50"])
	].join("\n");
	const table = read("4.13", text);
	const { entries } = buildGearEntries({ tables: [table] });
	const named = (name) => entries.filter((entry) => entry.name === name);

	it("makes each + sub-row an entry of its own, once, at the lowest Caliber", () => {
		expect(entries.map((entry) => entry.name)).toEqual(["Invented vest", "Hat, invented", "Invented suit (sealed)"]);
		expect(named("Hat, invented")[0].system).toMatchObject({ caliber: 1, slot: "other", armorType: "", damageReduction: "1/1", armorCheckPenalty: "–1" });
		expect(named("Invented vest")[0].system.includes).toEqual(["Hat, invented"]);
		expect(named("Invented suit (sealed)")[0].system.includes).toEqual(["Hat, invented"]);
	});

	it("skips split picks", () => {
		expect(table.skipped.map(({ name }) => name)).toEqual(["Any 1 Caliber I armor or protective gear pick"]);
	});

	it("reads the armor columns", () => {
		expect(named("Invented vest")[0].system).toMatchObject({ slot: "armor", armorType: "P", damageReduction: "3/1", resistances: "", upgrades: 1, weight: 4 });
		expect(named("Invented suit (sealed)")[0].system).toMatchObject({ caliber: 2, resistances: "CN (all)", speed: "–5 ft.", noticeDc: "obvious" });
	});
});

describe("firearm rows (Table 4.36's shape)", () => {
	const widths = [20, 8, 9, 7, 5, 8, 6, 16, 9, 5, 7, 6];
	const text = [
		"Table 4.36: backup pistol Picks (descriptions: See page 999)",
		line(widths, ["Weapon Name", "Damage", "E/T", "Ammo", "Rec", "Rng", "SZ/H", "Qualities", "Wgt", "Upg", "Comp", "Year", "SV"]),
		line(widths, ["Caliber I"]),
		// A model on a line of its own, with a row per cartridge under it.
		line(widths, ["Widgetron P1"]),
		line(widths, [".22 LR", "1d4", "1/20", "8M4", "3", "10 ft.", "D/1h", "—", "1 lbs.", "1*", "15/+0", "1990", "$200"]),
		line(widths, [".32 ACP", "1d6", "1–2/20", "7M4", "5", "15 ft.", "D/1h", "DST", "1 lbs.", "—", "15/+0", "1990", "$210"]),
		// A model on its row, with its cartridge and more qualities on the line below.
		line(widths, ["Gizmoworks Carbine", "2d6", "1/19–20", "20M3", "9", "40 ft.", "T/2h", "CLS,", "6 lbs.", "2", "20/+1", "2001", "R$900"]),
		line(widths, ["9mm P", "", "", "", "", "", "", "UPG (bipod)"]),
		"    *  Invented note: this weapon comes with 12 doses of any Caliber I poison."
	].join("\n");
	const { entries } = buildGearEntries({ tables: [read("4.36", text)] });

	it("names each entry by model and cartridge", () => {
		expect(entries.map((entry) => entry.name)).toEqual(["Widgetron P1, .22 LR", "Widgetron P1, .32 ACP", "Gizmoworks Carbine, 9mm P"]);
		expect(entries.map((entry) => entry.model)).toEqual(["Widgetron P1", "Widgetron P1", "Gizmoworks Carbine"]);
	});

	it("reads the weapon columns with the category from the table", () => {
		expect(entries[2].system).toMatchObject({
			category: "backupPistol", damage: "2d6", errorThreat: "1/19–20", ammo: "20M3", recoil: "9", range: "40 ft.",
			sizeHands: "T/2h", qualities: "CLS, UPG (bipod)", weight: 6, upgrades: 2, streetValue: "R$900", caliber: 1
		});
	});

	it("adds what a footnote says comes with the weapon", () => {
		expect(entries[0].system.includes).toEqual(["12 doses of any Caliber I poison"]);
		expect(entries[0].system.upgrades).toBe(1);
		expect(entries[1].system.includes).toEqual([]);
	});
});

describe("what M120 reads beyond the columns", () => {
	it("marks an armor that takes trauma plates from its footnote (Table 4.13's shape)", () => {
		const widths = [26, 6, 6, 13, 5, 6, 8, 12, 5, 9, 7, 7];
		const text = [
			"Table 4.13: Security picks: Armor and Protective Gear (descriptions: See page 999)",
			line(widths, ["Armor Name", "Type", "DR*", "Resistances", "DP", "ACP", "Speed", "Search DC", "Upg", "Wgt", "Comp", "Year", "Value"]),
			line(widths, ["Caliber I"]),
			line(widths, ["Invented vest**", "P", "3/1", "—", "–1", "–1", "—", "14", "1", "4 lbs.", "15/+0", "1990s", "$300"]),
			line(widths, ["Invented coat", "P", "2/1", "—", "–1", "–1", "—", "16", "—", "5 lbs.", "15/+0", "1990s", "$200"]),
			"    **  This armor can accept trauma plates."
		].join("\n");
		const built = buildGearEntries({ tables: [read("4.13", text)] });
		expect(built.entries.map((entry) => [entry.name, entry.system.traumaPlates])).toEqual([["Invented vest", true], ["Invented coat", false]]);
		expect(built.report.footnotes, "the footnote is a field now").toEqual([]);
	});

	const vehicleWidths = [22, 16, 6, 6, 10, 8, 7, 7, 10, 8, 14, 7];
	const vehicleHead = ["Vehicle", "Size", "Occ", "A/T", "MPH", "D/S", "Upg", "Comp", "Cargo", "R/F", "Qualities", "Year", "SV"];

	it("reads a Reputation-only vehicle's cost from its Upg cell (Table 4.22's shape)", () => {
		const text = [
			"Table 4.22: performance aircraft Picks (descriptions: See page 999)",
			line(vehicleWidths, vehicleHead),
			line(vehicleWidths, ["Caliber V"]),
			line(vehicleWidths, ["Glider, invented", "H (2×8, W9)", "1", "3/4", "60/90", "8/+9", "2", "20/+1", "50 lbs.", "4/J", "DUC", "1990s", "$90,000"]),
			line(vehicleWidths, ["Reputation/Net Worth Only"]),
			line(vehicleWidths, ["Jet, invented", "H (2×9, W9)", "1", "5/5", "600/900", "8/+10", "15/3*", "30/+2", "50 lbs.", "5/J", "DUC", "1990s", "R$9,000,000"]),
			line(vehicleWidths, ["Liner, invented", "G (5×30, W20)", "3+90", "2/1", "500/600", "2/+12", "20/—*", "30/+2", "2 tons", "6/J", "DUC", "1980s", "$90,000,000"]),
			"    *  The number to the left of the slash is the vehicle’s Reputation cost; an invented rest of the note."
		].join("\n");
		const built = buildGearEntries({ tables: [read("4.22", text)] });
		const [glider, jet, liner] = built.entries;
		expect(glider.system).toMatchObject({ caliber: 5, upgrades: 2, reputation: "", reputationOnly: false, optionRows: [] });
		// 15 Reputation and 3 upgrades; the Net Worth is the Reputation × $50,000.
		expect(jet.system).toMatchObject({ caliber: 5, upgrades: 3, reputation: "15/$750,000", reputationOnly: true, streetValue: "R$9,000,000" });
		expect(liner.system).toMatchObject({ upgrades: 0, reputation: "20/$1,000,000", reputationOnly: true });
		expect(jet.caliberKey).toBe("rep");
		expect(built.report.footnotes).toEqual([]);
	});

	it("keeps a vehicle's option rows on it, and its trailers out of the picks (Table 4.19's shape)", () => {
		const text = [
			"Table 4.19: Heavy Ground Vehicle Picks (descriptions: See page 999)",
			line(vehicleWidths, vehicleHead),
			line(vehicleWidths, ["Caliber II"]),
			line(vehicleWidths, ["Hauler, invented", "H (2×5)", "1+1", "0/2", "50/80", "8/+15", "2", "22/+1", "200 lbs.", "20/D", "TRO", "1920s", "$90,000"]),
			line(vehicleWidths, ["Hauler, invented", "H (2×5)", "1+1", "0/2", "50/80", "8/+15", "2*", "22/+1", "200 lbs.", "20/D", "TRO", "1920s", "$90,000"]),
			line(vehicleWidths, ["+Sleeper cab", "—", "1+2", "0/2", "60/80", "8/+15", "—", "22/+1", "400 lbs.", "–10/D", "LVQ, TRO", "1950s", "$95,000"]),
			line(vehicleWidths, ["+1 trailer", "H (2×16)", "—", "0/2", "50/80", "8/+15", "—", "12/+0", "—", "–15/D", "TRO", "1920s", "—"]),
			"    *  If the sleeper cab is chosen, an invented rest of the note.",
			line(vehicleWidths, ["Trailer, invented", "H (2×11)", "0", "—/—", "—/—", "8/+10", "—", "12/+0", "30 tons", "—", "UNP", "1920s", "$20,000"])
		].join("\n");
		const built = buildGearEntries({ tables: [read("4.19", text)] });
		expect(built.entries.map((entry) => entry.name)).toEqual(["Hauler, invented", "Trailer, invented"]);
		const [hauler, trailer] = built.entries;
		// The two printed rows are one entry, and the options hang on it rather than being picks of their own.
		expect(hauler.system.upgrades).toBe(2);
		expect(hauler.system.optionRows).toEqual([
			{
				key: "sleeperCab", name: "Sleeper cab", size: "", occupancy: "1+2", accelerationTurning: "0/2", mph: "60/80", defenseSave: "8/+15",
				cargo: "400 lbs.", rangeFuel: "–10/D", qualities: "LVQ, TRO", year: "1950s", streetValue: "$95,000"
			},
			{
				key: "trailers1", name: "1 trailer", size: "H (2×16)", occupancy: "", accelerationTurning: "0/2", mph: "50/80", defenseSave: "8/+15",
				cargo: "", rangeFuel: "–15/D", qualities: "TRO", year: "1920s", streetValue: ""
			}
		]);
		expect(trailer.system).toMatchObject({ caliber: 0, cargo: "30 tons", optionRows: [] });
		expect(built.report.footnotes).toEqual([]);
	});

	it("moves a Reputation-only Mechanism's cost out of its street value (Table 4.10's shape)", () => {
		const widths = [26, 5, 6, 12, 9, 10, 6, 8, 8, 6];
		const text = [
			"Table 4.10: gadget mechanism Picks (descriptions: See page 999)",
			line(widths, ["Mechanisms by Caliber", "PR", "Cap", "Rng", "SZ/Hand", "Battery", "Save", "Weight", "Comp", "Year", "Street Value*"]),
			line(widths, ["Caliber V"]),
			line(widths, ["Gizmo, plain", "4", "—", "—", "—/1h", "3 uses", "—", "—", "30/+2", "—", "—"]),
			line(widths, ["Reputation/Net Worth Only"]),
			line(widths, ["Gizmo, grand", "8", "—", "self", "—/1h", "10 min.", "—", "—", "35/+2", "—", "12/$600,000"])
		].join("\n");
		const { entries } = buildGearEntries({ tables: [read("4.10", text)] });
		expect(entries[0].system).toMatchObject({ reputation: "", reputationOnly: false, streetValue: "" });
		expect(entries[1].system).toMatchObject({ caliber: 5, reputation: "12/$600,000", reputationOnly: true, streetValue: "", powerRating: "8" });
	});

	it("makes the sample Common Items entries no pick buys (p214)", () => {
		expect(COMMON_ITEMS.map((item) => item.name)).toEqual(["Binoculars", "Fatigues", "Flashlight", "Tactical/headset radio, basic", "Torch"]);
		const radio = commonItemEntry(COMMON_ITEMS[3]);
		expect(radio).toMatchObject({ pack: "gear", type: "gear", caliberKey: 0, config: { folder: "Common Items", text: ["common-items"] } });
		expect(radio.system).toMatchObject({
			caliber: 0, source: "Spycraft 2.0 Rulebook p214", powerRating: "1", range: "1/4 mile", battery: "4 hrs.", damageSave: "+5", complexity: "15/+1",
			weight: 1, sizeHands: "T/1h", reputationOnly: false
		});
		const [folder, ...items] = gearDocuments(COMMON_ITEMS.map((item) => ({ ...commonItemEntry(item), system: { ...commonItemEntry(item).system, description: "<p>x</p>" } }))).get("gear");
		expect(folder.document.name).toBe("Common Items");
		expect(items.map(({ file }) => file)).toEqual(["binoculars.json", "fatigues.json", "flashlight.json", "tactical-headset-radio-basic.json", "torch.json"]);
		for (const { document } of items) expect(document.folder).toBe(folder.document._id);
	});
});

describe("tidyQualities", () => {
	it("puts back commas a wrapped line drops, leaving parameters alone", () => {
		expect(tidyQualities("FLM (no blast), UNP LOB (radar S, thermal F),OPN")).toBe("FLM (no blast), UNP, LOB (radar S, thermal F), OPN");
		expect(tidyQualities("AP (3), TRP (+2)")).toBe("AP (3), TRP (+2)");
	});
});

describe("quantityOf", () => {
	it("reads how many come with a pick", () => {
		expect(quantityOf("Widget, small (×4)")).toBe(4);
		expect(quantityOf("Widget pair (×2, boxed)")).toBe(2);
		expect(quantityOf("Widget")).toBe(1);
	});
});

describe("parseKits (p215–217)", () => {
	const pages = [{
		page: 216,
		text: [
			"Widget Kit I (Small, 5 lbs.): an invented list of tools.",
			"Widget Kit III (Large, non-portable): Widget kit II and more invented tools.",
			"Some prose between kits, which isn't a kit."
		].join("\n")
	}];

	it("reads the name, Grade, Size and weight", () => {
		expect(parseKits(pages)).toEqual([
			{ name: "Widget Kit I", kit: "Widget Kit", grade: 1, size: "Small", weight: 5, portable: true, page: 216 },
			{ name: "Widget Kit III", kit: "Widget Kit", grade: 3, size: "Large", weight: 0, portable: false, page: 216 }
		]);
	});

	it("gives a kit its Grade as its Caliber", () => {
		expect(kitEntry(parseKits(pages)[1]).system).toMatchObject({ caliber: 3, grade: 3, kit: "Widget Kit", portable: false, size: "Large" });
	});
});

describe("description matching", () => {
	const texts = new Map([
		["gadgets", {
			"§ Invented Rules": "<p>Invented rules.</p>",
			"Gear Pick, Miniature": "<p>Invented shared text.</p>",
			Widgets: "<p>Invented widget text.</p>"
		}],
		["weapons", {
			"§ Rocket Launchers": "<p>Invented launcher rules.</p>",
			"Invented Launcher (Nowhere)": "<p>Invented launcher text.</p>"
		}],
		["weapon-upgrades", { "Red Dot Sight": "<p>Invented sight text.</p>" }]
	]);
	const index = textIndex(texts);

	it("matches plurals, qualifiers, country tags and turned-around names", () => {
		expect(findText(index, "Widget, small (×2)", { files: ["gadgets"] }).heading).toBe("Widgets");
		expect(findText(index, "Invented launcher", { files: ["weapons"] }).heading).toBe("Invented Launcher (Nowhere)");
		expect(findText(index, "Sight, red dot", { files: ["weapon-upgrades"] }).heading).toBe("Red Dot Sight");
		expect(findText(index, "Unknown gizmo", { files: ["gadgets"] })).toBeNull();
	});

	it("lists the keys a heading and a name are matched by", () => {
		expect(headingKeys("Walther PP/PPK (Germany)")).toEqual(expect.arrayContaining(["walther pp", "walther ppk"]));
		expect(headingKeys("WP (White Phosphorus)")).toEqual(expect.arrayContaining(["wp", "white phosphorus"]));
		expect(headingKeys("Helmet, Fire (helmet)")).not.toContain("helmet");
		expect(nameKeys("Bug, audio (×4)")).toEqual(expect.arrayContaining(["bug, audio", "bug", "bugs"]));
	});

	it("uses an override where the name can't be matched", () => {
		expect(overrideFor("4.10", ["Upgraded"])).toBe("Gear Pick, Miniature");
		const entry = { name: "Upgraded", type: "mechanism", table: "4.10", config: config("4.10"), caliberKey: 1, system: { caliber: 1 } };
		expect(describeEntry(index, entry)).toEqual({ html: "<p>Invented shared text.</p>", heading: "gadgets: Gear Pick, Miniature" });
	});

	it("appends a weapon category's rules section", () => {
		const entry = { name: "Invented launcher", type: "weapon", table: "4.59", config: config("4.59"), caliberKey: 3, system: { caliber: 3 } };
		expect(describeEntry(index, entry).html).toBe("<p>Invented launcher text.</p><h3>Rocket Launchers</h3><p>Invented launcher rules.</p>");
	});

	it("writes a sentence from the row when nothing matches", () => {
		const entry = { name: "Unknown launcher", type: "weapon", table: "4.59", config: config("4.59"), caliberKey: 2, system: { caliber: 2 } };
		const { html, heading } = describeEntry(index, entry);
		expect(heading).toBeNull();
		expect(html).toMatch(/^<p>A Caliber II rocket launcher\.<\/p><h3>Rocket Launchers<\/h3>/);
	});
});

describe("electronic picks one to each team member (Table 4.9 †, p229; M145)", () => {
	const widths = [24, 5, 6, 10, 8, 7];
	const text = [
		"Table 4.9: electronic picks (descriptions: See page 999)",
		line(widths, ["Picks by Caliber", "PR", "Cap", "Weight", "Comp", "Year", "Street Value*"]),
		line(widths, ["Caliber I"]),
		line(widths, ["Radio, pocket †", "1", "—", "1 lbs.", "10/+0", "1990s", "$10"]),
		line(widths, ["Computer, laptop †", "1", "—", "5 lbs.", "10/+0", "1990s", "$90"]),
		line(widths, ["Widget, small", "1", "—", "1 lbs.", "10/+0", "1990s", "$20"]),
		"    †  Each pick grants 1 invented radio to each team member. It also recharges for free."
	].join("\n");
	const { entries } = buildGearEntries({ tables: [readGearTable(config("4.9"), tableSegments([{ page: 228, text }]))] });
	const byName = Object.fromEntries(entries.map((entry) => [entry.name, entry]));

	it("marks the † rows, but not the laptop (Q16)", () => {
		expect(byName["Radio, pocket"].system.perTeam).toBe(true);
		expect(byName["Computer, laptop"].system.perTeam).toBe(false);
		expect(byName["Widget, small"].system.perTeam).toBe(false);
	});

	it("leaves a Common Item one per pick", () => {
		expect(commonItemEntry(COMMON_ITEMS[0]).system.perTeam).toBe(false);
	});
});

describe("gearDocuments", () => {
	const widths = [24, 5, 6, 10, 8, 7];
	const text = [
		"Table 4.9: electronic picks (descriptions: See page 999)",
		line(widths, ["Picks by Caliber", "PR", "Cap", "Weight", "Comp", "Year", "Street Value*"]),
		line(widths, ["Caliber I"]),
		line(widths, ["Widget, small (×2)", "1", "—", "1 lbs.", "10/+0", "1990s", "$10"]),
		line(widths, ["Caliber II"]),
		line(widths, ["Widget, small (×2)", "2", "—", "1 lbs.", "10/+0", "1990s", "$20"])
	].join("\n");
	const { entries } = buildGearEntries({ tables: [readGearTable(config("4.9"), tableSegments([{ page: 228, text }]))] });
	for (const entry of entries) entry.system.description = "<p>Invented.</p>";
	const documents = gearDocuments(entries).get("gear");
	const folders = documents.filter(({ document }) => document._key.startsWith("!folders!"));
	const items = documents.filter(({ document }) => document._key.startsWith("!items!"));

	it("files each item under its table's folder and a Caliber subfolder", () => {
		expect(folders.map(({ document }) => document.name)).toEqual(["Electronic", "Caliber I", "Caliber II"]);
		const [top] = folders;
		for (const { document } of folders.slice(1)) expect(document.folder).toBe(top.document._id);
		expect(items.map(({ document }) => document.folder)).toEqual([folders[1].document._id, folders[2].document._id]);
	});

	it("gives the same name at two Calibers its own id and file", () => {
		expect(items.map(({ file }) => file)).toEqual(["widget-small-x2-cal1.json", "widget-small-x2-cal2.json"]);
		expect(new Set(items.map(({ document }) => document._id)).size).toBe(2);
		expect(items[0].document.system).toMatchObject({ category: "E", quantity: 2, powerRating: "1", source: "Spycraft 2.0 Rulebook p228" });
	});
});

describe("the Bag Full of Guns supplements' tables (BOOK_TABLES, EXPANSION_TABLES)", () => {
	/** A supplement's weapon table in table mode: invented weapons under real group headings, the side running head tacked on. */
	const widths = [24, 10, 11, 10, 8, 9, 8, 32, 10, 5, 7, 6];
	const weapons = [
		"                      TABLE 1: INVENTED WEAPONS",
		"",
		// Table mode runs some labels together a single space apart.
		`${line(widths, ["Weapon Name", "Dmg", "E/T", "Ammo Recoil", "", "Rng SZ/Hand Qualities", "", "", "Wgt Upg Comp Year", "", "", "", "SV"])}   spycraft 2.0 | introduction`,
		"",
		"Backup Pistols",
		"",
		"Caliber I",
		"",
		"Widgetov PM",
		"",
		line(widths, ["9×18mm Widget", "1d12", "1–2/20", "12M3", "17", "20  ft.", "D/1h", "—", "1.6  lbs.", "0", "17/+0", "1993", "$250"]),
		"",
		"Widgetov PSS  Silent Pistol",
		"",
		line(widths, ["7.62×41mm SP-4", "2d4", "1–2/20", "6M9", "8", "20 ft.", "D/1h", "DST, INS, UPG (permanent", "1.8 lbs.", "0", "20/+1", "1983", "R$1,900"]),
		line(widths, ["", "(AP 1)", "", "", "", "", "", "vertical foregrip)"]),
		"",
		"Squad Automatic Weapons   (SAW)",
		"",
		"Caliber IV",
		"",
		"Gizmo-95",
		"",
		line(widths, ["5.8×42mm “heavy round”", "3d6+1", "1–3/19–20", "30M6", "17", "150 ft.", "S/2h", "QKY, 2RB, UPG (bipod)", "8 lbs.", "—", "27/+1", "1995", "R$5,000"]),
		"                                                      Caliber IV           spycraft 2.0 | introduction",
		"",
		"                                                                  7"
	].join("\n");
	const config = GEAR_TABLES.find((table) => table.id === "RH.1");
	const segments = tableSegments([{ page: 6, text: weapons }], { book: BOOK_TABLES["bfog-red-heat"] });
	const { entries } = buildGearEntries({ tables: [readGearTable(config, segments)] });

	it("cuts a titled segment, with the running head and the page number dropped and merged header labels split", () => {
		expect(segments).toHaveLength(1);
		expect(segments[0].id).toBe("RH.1");
		expect(segments[0].header.map(({ text }) => text)).toEqual(["Weapon Name", "Dmg", "E/T", "Ammo", "Recoil", "Rng", "SZ/Hand", "Qualities", "Wgt", "Upg", "Comp", "Year", "SV"]);
	});

	it("takes each row's category, icon and noun from its group, and the book from its table", () => {
		expect(entries.map((entry) => [entry.name, entry.system.category, entry.group])).toEqual([
			["Widgetov PM, 9×18mm Widget", "backupPistol", "Backup Pistols"],
			["Widgetov PSS Silent Pistol, 7.62×41mm SP-4", "backupPistol", "Backup Pistols"],
			["Gizmo-95, 5.8×42mm “heavy round”", "saw", "Squad Automatic Weapons (SAW)"]
		]);
		expect(entries[0].icon).toBe("pistol");
		expect(entries[0].noun).toBe("backup pistol");
		expect(entries[2].icon).toBe("machineGun");
		expect(entries[0].system.source).toBe("Bag Full of Guns: Red Heat p6");
	});

	it("mends a cell table mode broke on a wide gap, a model name printed in two pieces, and a quality's parameter set apart", () => {
		expect(entries[0].system).toMatchObject({ range: "20 ft.", weight: 1.6, recoil: "17", ammo: "12M3" });
		expect(entries[1].system).toMatchObject({ damage: "2d4 (AP 1)", qualities: "DST, INS, UPG (permanent vertical foregrip)", weight: 1.8 });
		expect(entries[2].system.qualities).toBe("QKY, 2RB, UPG (bipod)");
	});

	it("files them under the book, the group and the Caliber", () => {
		const docs = gearDocuments(entries).get("weapons");
		const folders = new Map(docs.filter(({ document }) => document._key.startsWith("!folders!")).map(({ document }) => [document._id, document]));
		const item = docs.find(({ document }) => document.name === "Gizmo-95, 5.8×42mm “heavy round”").document;
		const path = folderChain(folders, item.folder).map((folder) => folder.name).reverse();
		expect(path).toEqual(["Red Heat", "Squad Automatic Weapons (SAW)", "Caliber IV"]);
	});

	it("reads an untitled book's tables from their header lines, and indented rows as a model's configurations", () => {
		const rifleWidths = [20, 7, 11, 9, 7, 9, 17, 36, 10, 4, 7, 7];
		const text = [
			line(rifleWidths, ["Weapon Name", "Dmg", "E/T", "Ammo Recoil", "", "Rng SZ/Hand Qualities", "", "", "Wgt Upg Comp Year", "", "", "", "SV"]),
			"",
			"Caliber IV",
			"",
			"FN Widget-L (Mk. 16) — 5.56×45mm NATO",
			"",
			`   ${line(rifleWidths, ["Standard", "4d4", "1–2/20", "30M5", "10", "100 ft.", "S/2h", "CLS, DEP, MOD (10 min.),", "7.8 lbs.", "1", "22/+1", "2006", "R$4,295"]).trimStart()}`,
			`${" ".repeat(75)}RGD, UPG (vertical foregrip)`,
			`   ${line(rifleWidths, ["Carbine", "4d4", "1–2/20", "30M5", "12", "50 ft.", "T/2h", "CLS, DEP, MOD (10 min.), RGD", "7 lbs.", "—", "22/+1", "2006", "R$4,295"]).trimStart()}`,
			"",
			"Upgrade                  Available For                  Location   Cost   Street Value   Time    Comp    Wgt",
			"",
			"Airburst Widget          Any standalone or              —          3      R$5,000        1 hr.   35/+2   2 lbs.",
			"                         underbarrel grenade launcher",
			"",
			"    Ammunition Type        Damage             Blast  Increment    Threat Range    Weight      Street Value",
			"",
			"Grenade Launcher Ammunition",
			"",
			"    20mm widget HE         4d6 (explosive)    5 ft.               20              0.2 lbs.    R$75"
		].join("\n");
		const found = tableSegments([{ page: 5, text }], { book: BOOK_TABLES["bfog-rifle"] });
		expect(found.map((segment) => segment.id)).toEqual(["TMR.weapons", "TMR.upgrades", "TMR.ammunition"]);
		const tables = found.map((segment) => readGearTable(GEAR_TABLES.find((table) => table.id === segment.id), [segment]));
		const built = buildGearEntries({ tables }).entries;
		expect(built.map((entry) => entry.name)).toEqual(["FN Widget-L (Mk. 16), 5.56×45mm NATO, Standard", "FN Widget-L (Mk. 16), 5.56×45mm NATO, Carbine", "Airburst Widget", "20mm widget HE"]);
		expect(built[0].system).toMatchObject({ category: "assaultRifle", qualities: "CLS, DEP, MOD (10 min.), RGD, UPG (vertical foregrip)", upgrades: 1, source: "Bag Full of Guns: This Is My Rifle p5" });
		expect(built[1].system).toMatchObject({ weight: 7, upgrades: 0 });
		expect(built[2].system).toMatchObject({ availableFor: "Any standalone or underbarrel grenade launcher", cost: 3 });
		expect(built[3].system).toMatchObject({ availableFor: "any grenade launcher", qualities: "BLS (5 ft.)", errorThreat: "—/20", weight: 0.2 });
	});

	it("names a weapon category by its group heading", () => {
		expect(groupCategory("Edged Melee Weapons")).toBe("edged");
		expect(groupCategory("General Purpose Machine Guns (GPMG)")).toBe("gpmg");
		expect(groupCategory("Heavy  Submachine Guns")).toBe("heavySmg");
		expect(groupCategory("Toys")).toBeNull();
	});
});
