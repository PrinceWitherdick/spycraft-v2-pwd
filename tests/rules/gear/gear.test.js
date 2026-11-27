/**
 * Spot checks of the gear pack's rules as data (Tables 4.9–4.12, p228–237; descriptions p278–291):
 * a character carrying an item gets its modifiers on the checks the book names.
 * Page numbers are PDF page indexes (printed page + 2).
 */

import { describe, expect, it } from "vitest";
import { readPack } from "../../../scripts/files.js";
import { gearEntryOf, heldGear } from "../../../module/rules/gear-rules.js";
import { boxRef, rollModifiers, ruleEffects, ruleNotes, sourceRules } from "../../../module/rules/feat-rules.js";
import { stackModifiers } from "../../../module/rules/modifiers.js";

const GEAR = readPack("gear");

/**
 * The rules a character carrying these gear entries has.
 * @param {string[]} files File names in packs/src/gear, without .json.
 * @param {object} [options]
 * @param {string} [options.condition="intact"]
 * @param {boolean} [options.carried=true]
 * @returns {object[]}
 */
function carrying(files, { condition = "intact", carried = true } = {}) {
	const items = files.map((file) => {
		const doc = GEAR.get(`${file}.json`);
		if (!doc) throw new Error(`no gear entry ${file}`);
		return gearEntryOf({ id: file, type: doc.type, name: doc.name, system: { ...doc.system, carried, condition } });
	});
	return sourceRules(heldGear(items));
}

/** What a roll's modifiers add up to, for one field, with the boxes ticked. */
const total = (rules, roll, context, { field = "bonus", ticked = [] } = {}) => {
	// A box shared by rules is ticked by its own ref, as the dialog ticks it (boxRef).
	const refs = new Set(rules.filter((rule) => ticked.includes(rule.text)).map(boxRef));
	return rollModifiers(rules, roll, context, { field, ticked: refs }).modifiers.reduce((sum, modifier) => sum + (Number(modifier.value) || 0), 0);
};

/** The texts a roll asks about. */
const asked = (rules, roll, context, field = "bonus") => rollModifiers(rules, roll, context, { field }).offered.map((entry) => entry.text);

describe("gear pack rules (packs/src/gear)", () => {
	it("a chemical analyzer gives +1 and +5 to the cap with Analysis/Forensics only (p279)", () => {
		const rules = carrying(["chemical-analyzer-cal1"]);
		const forensics = { skill: "analysis", check: "forensics" };
		expect(total(rules, "skill", forensics)).toBe(1);
		expect(total(rules, "skill", forensics, { field: "cap" })).toBe(5);
		expect(total(rules, "skill", { skill: "analysis", check: "decipher" })).toBe(0);
	});

	it("a stress analyzer helps Sense Motive/Detect Lie: voice +1, retina +3, as gear bonuses (p279)", () => {
		const detectLie = { skill: "senseMotive", check: "detectLie" };
		expect(total(carrying(["stress-analyzer-voice-cal3"]), "skill", detectLie)).toBe(1);
		expect(total(carrying(["stress-analyzer-retina-cal5"]), "skill", detectLie)).toBe(3);
		expect(total(carrying(["stress-analyzer-retina-cal5"]), "skill", detectLie, { field: "cap" })).toBe(10);
		expect(total(carrying(["stress-analyzer-voice-cal3"]), "skill", { skill: "senseMotive", check: "innuendo" })).toBe(0);
		// Gear bonuses don't stack: carrying both gives the retina model's +3 (p98).
		const both = rollModifiers(carrying(["stress-analyzer-voice-cal3", "stress-analyzer-retina-cal5"]), "skill", detectLie).modifiers;
		expect(both.every((modifier) => modifier.type === "gear")).toBe(true);
		expect(stackModifiers(both).total).toBe(3);
	});

	it("gear that's broken or left behind brings nothing (p226)", () => {
		const forensics = { skill: "analysis", check: "forensics" };
		expect(total(carrying(["chemical-analyzer-cal1"], { condition: "broken" }), "skill", forensics)).toBe(0);
		expect(total(carrying(["chemical-analyzer-cal1"], { carried: false }), "skill", forensics)).toBe(0);
	});

	it("software asks which program runs, for the checks each one helps (p279)", () => {
		const rules = carrying(["computer-software-cal3"]);
		const engineering = { skill: "science", check: "engineering" };
		expect(asked(rules, "skill", engineering)).toEqual(["CAD/CAM software running"]);
		expect(total(rules, "skill", engineering)).toBe(0);
		expect(total(rules, "skill", engineering, { ticked: ["CAD/CAM software running"] })).toBe(1);
		expect(asked(rules, "skill", { skill: "analysis", check: "decipher" })).toEqual(["Code Cracker software running"]);
		expect(asked(rules, "skill", { skill: "investigation", check: "detectSearch" })).toEqual(["Image Processing software running"]);
		expect(asked(rules, "skill", { skill: "investigation", check: "research" })).toEqual(["Information Database running, about its topic"]);
		expect(asked(rules, "knowledge", {})).toEqual(["Cultures Database running, about its region", "Information Database running, about its topic"]);
		expect(asked(rules, "skill", { skill: "bluff", check: "deception" })).toEqual([]);
	});

	it("a computer's result cap modifier counts when the check is made with it (p278)", () => {
		const rules = carrying(["computer-desktop-rep"]);
		const decipher = { skill: "analysis", check: "decipher" };
		expect(asked(rules, "skill", decipher, "cap")).toEqual(["Making this check with the computer"]);
		expect(total(rules, "skill", decipher, { field: "cap", ticked: ["Making this check with the computer"] })).toBe(15);
		// A Caliber I desktop has no modifier, so no rules.
		expect(carrying(["computer-desktop-cal1"])).toEqual([]);
	});

	it("bomb sniffers and bug sweepers raise the cap of Search/Perception sweeps (p279, Table 4.9)", () => {
		const perception = { skill: "search", check: "perception" };
		expect(total(carrying(["bomb-sniffer-military-cal4"]), "skill", perception, { field: "cap", ticked: ["Sweeping for explosives with the bomb sniffer"] })).toBe(10);
		expect(total(carrying(["bug-sweeper-commercial-cal2"]), "skill", perception, { field: "cap", ticked: ["Sweeping for bugs with the bug sweeper"] })).toBe(5);
		expect(asked(carrying(["bug-sweeper-commercial-cal2"]), "skill", { skill: "notice", check: "awareness" }, "cap")).toEqual([]);
		// The same box drops the sweep's Vision tag.
		const rules = carrying(["bug-sweeper-commercial-cal2"]);
		const box = new Set(rules.filter((rule) => rule.text === "Sweeping for bugs with the bug sweeper").map(boxRef));
		expect(ruleEffects(rules, "check", perception, { ticked: box }).effects.dropTags).toEqual(["VIS"]);
	});

	it("reconnaissance photos let you search from afar, at a penalty by scope (p284)", () => {
		const perception = { skill: "search", check: "perception" };
		const text = "Searching the target area through the photos";
		expect(total(carrying(["reconnaissance-broad-cal2"]), "skill", perception, { ticked: [text] })).toBe(-6);
		expect(total(carrying(["reconnaissance-narrow-cal4"]), "skill", perception, { ticked: [text] })).toBe(-3);
		expect(carrying(["reconnaissance-keyhole-rep"]).every((rule) => rule.kind === "note")).toBe(true);
	});

	it("a dossier raises the Predator's cap by 4 × its Power Rating (p288)", () => {
		const rules = carrying(["dossier-cal3"]);
		const text = "Predator in a brainwashing, interrogation or manhunt against the dossier's subject";
		const manhunt = { skill: "investigation", conflict: { type: "manhunt", role: "predator" } };
		expect(total(rules, "skill", manhunt, { field: "cap", ticked: [text] })).toBe(12);
		expect(asked(rules, "skill", { skill: "investigation", conflict: { type: "seduction" } }, "cap")).toEqual([]);
		expect(asked(rules, "skill", { skill: "bluff", conflict: null }, "cap")).toEqual([]);
		// Any of the holder's Conflict skill checks, a skill a Strategy or Twist switched to included (p236–237; M159).
		const switched = { skill: "bluff", conflict: { type: "interrogation", role: "predator" } };
		expect(total(rules, "skill", switched, { field: "cap", ticked: [text] })).toBe(12);
	});

	it("carrying medical shots asks nothing: the patient's shot flag gives the bonus (p285; M115)", () => {
		const rules = carrying(["medical-gear-antivenin-shot-x3-cal1", "medical-gear-antibiotic-shot-x3-cal1", "medical-gear-stimulant-shot-x3-cal1"]);
		for (const against of [["poison"], ["disease"], ["needs"]]) {
			expect(asked(rules, "save", { save: "fortitude", against })).toEqual([]);
			expect(total(rules, "save", { save: "fortitude", against })).toBe(0);
		}
	});

	it("an item the system can't apply shows its notes on the sheet", () => {
		const notes = ruleNotes(carrying(["flare-gun-cal1"]), null);
		expect(notes).toEqual([{ name: "Flare gun", text: expect.stringContaining("250") }]);
	});
});
