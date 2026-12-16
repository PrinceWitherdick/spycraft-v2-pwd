/**
 * M92: gear you call your own (p199). Each rule is read from the packs and held to its page.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { addExtra } from "../../../module/rules/bonus-dice.js";
import { ruleEffects, weaponDescriptor } from "../../../module/rules/feat-rules.js";
import { unbreakableItem } from "../../../module/rules/gear-feats.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import {
	AWAY_LIMIT, CLEAN_HOURS, awayRecord, cardDice, favoredSessionDice, motherHenSplit, ownGearPickEntries, ownGearPicks, ownGearWarnings,
	pickedPossession, polishLapsed, possessionPick, possessionPickChoices
} from "../../../module/rules/own-gear.js";
import { asked, effectsOf, rulesOf, total } from "./feat-data.js";

const FEATS = ["favored-gear", "signature-gear", "trademark-gear", "clean-and-polished", "mother-hen"];

const doc = (file) => JSON.parse(readFileSync(new URL(`../../../packs/src/feats/${file}.json`, import.meta.url), "utf8"));
const weapon = (name, system = {}) => weaponDescriptor({ category: "handgun", ...system }, { name, id: "w1" });
/** A skill check's context, made with an item (module/actions/check-item.js) or with none. */
const madeWith = (name, system = {}) => ({ skill: "intimidate", item: name ? weaponDescriptor(system, { name, id: "i1" }) : null });
/** A Possession's pick source, as the gear feats' items carry (p199). */
const POSSESSION = Object.freeze({ pick: { source: "possession" } });
/** A check made with one of the character's Possessions. */
const owned = (name) => madeWith(name, POSSESSION);

describe("M92 the packs: no notes left (p199)", () => {
	it("leaves none of the five feats a note, and every rule passes", () => {
		for (const file of FEATS) {
			const rules = doc(file).system.rules;
			expect(rules.filter((rule) => rule.kind === "note"), file).toEqual([]);
			expect(rules.flatMap((rule) => ruleProblems(rule, { options: [] })), file).toEqual([]);
		}
	});

	it("picks a Possession for Favored, Signature and Trademark Gear", () => {
		for (const file of ["favored-gear", "signature-gear", "trademark-gear"]) expect(doc(file).system.pickKind, file).toBe("possession");
	});
});

describe("M92 Favored Gear (p199)", () => {
	const rules = rulesOf(["favored-gear"], { picks: { "favored-gear": "Colt M1911A1, .45 ACP" } });

	it("asks nothing on checks: the item a roll is made with ties its dice to it (cardDice)", () => {
		expect(asked(rules, "skill", { skill: "mechanics" }, "check")).toEqual([]);
		expect(rules.filter((rule) => rule.when), "no rule reads the roll").toEqual([]);
	});

	it("still gives the extra Possession", () => {
		expect(ruleEffects(rules, "picks", {}).effects.favoredGear).toBe(1);
	});

	it("costs the difference in dice above the mission's Caliber, and gives it below", () => {
		expect(favoredSessionDice(3, 1)).toEqual({ owe: 2, gain: 0 });
		expect(favoredSessionDice(1, 4)).toEqual({ owe: 0, gain: 3 });
		expect(favoredSessionDice(2, 2)).toEqual({ owe: 0, gain: 0 });
	});


	it("spends a favored item's dice only on its own cards, and on an attack only for threats", () => {
		const extra = [{ id: "a", count: 2, die: 6 }, { id: "b", count: 1, die: 6, item: "Colt" }];
		expect(cardDice(extra, {}).map((entry) => entry.id)).toEqual(["a"]);
		expect(cardDice(extra, { madeWith: "colt" })).toEqual(extra);
		expect(cardDice(extra, { madeWith: "Colt M1911" }).map((entry) => entry.id), "another item").toEqual(["a"]);
		expect(cardDice(extra, { madeWith: "Colt", attack: {} })[1]).toEqual({ ...extra[1], threatOnly: true });
		// F-153: mission gear of the favored item's name isn't the Possession the feat names (p199).
		expect(cardDice(extra, { madeWith: "Colt", madeWithSource: "mission" }).map((entry) => entry.id), "a mission copy").toEqual(["a"]);
		expect(cardDice(extra, { madeWith: "Colt", madeWithSource: "possession" })).toEqual(extra);
	});

	it("holds a favored item's dice apart from other dice of the same size and source", () => {
		const one = addExtra([], { id: "a", die: 6, count: 1, lasts: "session", source: "x" });
		const both = addExtra(one, { id: "b", die: 6, count: 2, lasts: "session", source: "x", item: "Colt" });
		expect(both).toEqual([{ id: "a", die: 6, count: 1, lasts: "session", source: "x" }, { id: "b", die: 6, count: 2, lasts: "session", source: "x", item: "Colt" }]);
		expect(addExtra(both, { id: "c", die: 6, count: 1, lasts: "session", source: "x", item: "Colt" })[1].count).toBe(3);
	});
});

describe("M92 Signature and Trademark Gear (p199)", () => {
	it("gives Signature Gear's +1 morale to checks made with its item, and no other", () => {
		const rules = rulesOf(["signature-gear"], { picks: { "signature-gear": "Colt" } });
		expect(total(rules, "skill", owned("Colt"))).toBe(1);
		expect(total(rules, "skill", owned("Glock"))).toBe(0);
		expect(total(rules, "skill", madeWith(null))).toBe(0);
		// The pick names one item: another whose name holds it isn't that item, as its favored dice say too.
		expect(total(rules, "skill", owned("Colt, engraved"))).toBe(0);
		expect(total(rules, "skill", owned("colt"))).toBe(1);
		// F-153: the item is one of the character's Possessions, so mission gear of its name gains nothing.
		expect(total(rules, "skill", madeWith("Colt", { pick: { source: "mission" } })), "a mission copy").toBe(0);
	});

	it("doubles Trademark Gear's boosts with its bonus on checks made with its item, and on its weapon's damage", () => {
		const rules = rulesOf(["trademark-gear"], { picks: { "trademark-gear": "Colt" } });
		expect(asked(rules, "skill", madeWith(null), "check"), "nothing asked").toEqual([]);
		expect(effectsOf(rules, "check", owned("Colt")).doubleBoost).toBe(true);
		expect(total(rules, "skill", owned("Colt"))).toBe(2);
		expect(effectsOf(rules, "check", owned("Glock")).doubleBoost).toBeUndefined();
		expect(effectsOf(rules, "attack", { weapon: weapon("Colt", POSSESSION) }).damageDoubleBoost).toBe(true);
		expect(effectsOf(rules, "attack", { weapon: weapon("Glock", POSSESSION) }).damageDoubleBoost).toBeUndefined();
		// F-153: mission gear of its name isn't the Trademark item.
		expect(effectsOf(rules, "check", madeWith("Colt", { pick: { source: "mission" } })).doubleBoost).toBeUndefined();
		expect(effectsOf(rules, "attack", { weapon: weapon("Colt", { pick: { source: "mission" } }) }).damageDoubleBoost).toBeUndefined();
	});

	it("warns when the picks don't hold together", () => {
		const inventory = [
			{ name: "Colt", source: "possession", caliber: 2 },
			{ name: "Rifle", source: "possession", caliber: 3 },
			{ name: "Radio", source: "mission", caliber: 1 }
		];
		// The feats as the packs hold them, known by their rules: a renamed copy still counts.
		const [favored, signature, trademark] = ["favored-gear", "signature-gear", "trademark-gear"].map((file) => (pick) => ({
			name: "Renamed", rules: doc(file).system.rules, pick
		}));
		const feats = [
			favored("Colt"), favored("colt"), favored("Rifle"), favored("Radio"), favored(""),
			signature("Colt"), signature("Knife"),
			trademark("Rifle"),
			// Card Shark's doubled boosts aren't Trademark Gear's.
			{ name: "Card Shark", rules: doc("card-shark").system.rules, pick: "Knife" }
		];
		expect(ownGearPicks(feats, "favored")).toEqual(["Colt", "colt", "Rifle", "Radio"]);
		expect(ownGearPicks(feats, "trademark")).toEqual(["Rifle"]);
		expect(pickedPossession(inventory, "colt")).toBe(inventory[0]);
		expect(pickedPossession(inventory, "Radio")).toBeNull();
		expect(ownGearWarnings({ feats, inventory, favoredCaliber: 2 }).map((warning) => warning.key.split(".").at(-1))).toEqual([
			"favoredCaliber", "favoredNotPossession", "favoredRepeated", "signatureNotFavored", "trademarkNotSignature"
		]);
		expect(ownGearWarnings({ feats: feats.slice(0, 1), inventory, favoredCaliber: 2 })).toEqual([]);
		// The Caliber in the warning's words as a numeral (F-157).
		expect(ownGearWarnings({ feats, inventory, favoredCaliber: 2 })[0].data.caliber).toBe("II");
	});
});

describe("F-153 each gear feat names 1 item (p199)", () => {
	const twin = (id, system = {}) => weaponDescriptor({ category: "handgun", pick: { source: "possession" }, ...system }, { name: "Colt", id });

	it("gives Signature and Trademark Gear's bonuses to the one item picked, not another Possession of its name", () => {
		const signature = rulesOf(["signature-gear"], { picks: { "signature-gear": "Colt" }, pickItems: { "signature-gear": "w1" } });
		expect(total(signature, "damage", { weapon: twin("w1") })).toBe(1);
		expect(total(signature, "damage", { weapon: twin("w2") }), "the other Colt").toBe(0);
		const trademark = rulesOf(["trademark-gear"], { picks: { "trademark-gear": "Colt" }, pickItems: { "trademark-gear": "w1" } });
		expect(effectsOf(trademark, "attack", { weapon: twin("w1") }).damageDoubleBoost).toBe(true);
		expect(effectsOf(trademark, "attack", { weapon: twin("w2") }).damageDoubleBoost).toBeUndefined();
		// A pick typed, or made before, names no item: its name decides, as it did.
		const typed = rulesOf(["signature-gear"], { picks: { "signature-gear": "Colt" } });
		expect(total(typed, "damage", { weapon: twin("w2") })).toBe(1);
	});

	it("spares only that item from a critical failure", () => {
		const effects = effectsOf(rulesOf(["signature-gear"], { picks: { "signature-gear": "Colt" }, pickItems: { "signature-gear": "w1" } }), "actor", {});
		expect(effects.unbreakable).toEqual([{ name: "Colt", item: "w1" }]);
		expect(unbreakableItem("Colt", effects, "possession", "w1")).toBe(true);
		expect(unbreakableItem("Colt", effects, "possession", "w2"), "the other Colt").toBe(false);
	});

	it("lets two Favored Gear copies name two Possessions of one name, and Signature Gear the second", () => {
		const inventory = [
			{ id: "w1", name: "Colt", source: "possession", caliber: 1 },
			{ id: "w2", name: "Colt", source: "possession", caliber: 1 }
		];
		const rules = (file) => doc(file).system.rules;
		const feats = [
			{ rules: rules("favored-gear"), pick: "Colt", pickItem: "w1" },
			{ rules: rules("favored-gear"), pick: "Colt", pickItem: "w2" },
			{ rules: rules("signature-gear"), pick: "Colt", pickItem: "w2" }
		];
		expect(ownGearPickEntries(feats, "favored")).toEqual([{ pick: "Colt", item: "w1" }, { pick: "Colt", item: "w2" }]);
		expect(pickedPossession(inventory, "Colt", "w2")).toBe(inventory[1]);
		expect(pickedPossession(inventory, "Colt")).toBe(inventory[0]);
		expect(ownGearWarnings({ feats, inventory, favoredCaliber: 2 })).toEqual([]);
		// The same item twice is still repeated, and a Signature Gear item no Favored Gear names is still warned of.
		const again = [feats[0], { ...feats[1], pickItem: "w1" }, { ...feats[2], pickItem: "w2" }];
		expect(ownGearWarnings({ feats: again, inventory, favoredCaliber: 2 }).map((warning) => warning.key.split(".").at(-1)))
			.toEqual(["favoredRepeated", "signatureNotFavored"]);
	});

	it("keeps a Possession picked from the select as its name and its id, and a typed name as a name alone", () => {
		const possessions = [{ id: "w1", name: "Colt" }, { id: "w2", name: "Colt" }, { id: "r1", name: "Rifle" }];
		expect(possessionPick("w2", possessions)).toEqual({ pick: "Colt", pickItem: "w2" });
		expect(possessionPick("Knife", possessions)).toEqual({ pick: "Knife", pickItem: "" });
		const { options, selected } = possessionPickChoices(possessions, { pick: "Colt", pickItem: "w2" });
		expect(options).toEqual([{ value: "w1", label: "Colt (1)" }, { value: "w2", label: "Colt (2)" }, { value: "r1", label: "Rifle" }]);
		expect(selected).toBe("w2");
		expect(possessionPickChoices(possessions, { pick: "colt" }).selected, "a pick made before shows the first of its name").toBe("w1");
		expect(possessionPickChoices(possessions, { pick: "Knife" })).toMatchObject({ selected: "Knife", options: expect.arrayContaining([{ value: "Knife", label: "Knife" }]) });
	});

	it("spends a favored item's dice on that item's cards alone", () => {
		const extra = [{ id: "d1", die: 6, count: 1, item: "Colt", itemId: "w1" }];
		expect(cardDice(extra, { madeWith: "Colt", madeWithId: "w1", madeWithSource: "possession" })).toHaveLength(1);
		expect(cardDice(extra, { madeWith: "Colt", madeWithId: "w2", madeWithSource: "possession" }), "the other Colt").toEqual([]);
		// A card from before kept no id: its name decides.
		expect(cardDice(extra, { madeWith: "Colt", madeWithSource: "possession" })).toHaveLength(1);
	});
});

describe("M92 Clean and Polished (p199)", () => {
	const rules = rulesOf(["clean-and-polished"]);

	it("makes an error with a Possession it still covers cost 1 more die, on attacks and on checks made with it", () => {
		expect(effectsOf(rules, "attack", { weapon: weapon("Colt", { pick: { source: "possession" } }) }).missCost).toBe(1);
		expect(effectsOf(rules, "attack", { weapon: weapon("Colt", { pick: { source: "possession" }, unpolished: true }) }).missCost).toBeUndefined();
		const possession = { pick: { source: "possession" } };
		expect(effectsOf(rules, "check", madeWith("Colt", possession)).errorCost).toBe(1);
		expect(effectsOf(rules, "check", madeWith("Colt", { ...possession, unpolished: true })).errorCost).toBeUndefined();
		expect(effectsOf(rules, "check", madeWith("Colt")).errorCost, "not a Possession").toBeUndefined();
		expect(effectsOf(rules, "check", madeWith(null)).errorCost).toBeUndefined();
		expect(asked(rules, "skill", madeWith(null), "check")).toEqual([]);
	});

	it("keeps the record of when a Possession was set down", () => {
		expect(effectsOf(rules, "actor", {}).polishedPossessions).toBe(true);
		const action = rules.find((rule) => rule.kind === "action");
		expect(action).toMatchObject({ key: "cleanPossession", polish: true });
	});

	it("lapses on a Possession picked up after more than 24 hours away, until it's cleaned", () => {
		expect(AWAY_LIMIT).toBe(86400);
		expect(CLEAN_HOURS).toBe(1);
		const down = awayRecord(null, false, 1000);
		expect(down).toBe(1000);
		expect(awayRecord(down, false, 5000), "set down again, still away from then").toBe(1000);
		expect(awayRecord(down, true, 1000 + AWAY_LIMIT), "back in time").toBeNull();
		const late = awayRecord(down, true, 1001 + AWAY_LIMIT);
		expect(late, "back too late, so it keeps the time").toBe(1000);
		expect(polishLapsed({ carried: true, awaySince: late }, 1001 + AWAY_LIMIT)).toBe(true);
		// Set down and picked up again at once, it's still lapsed until it's cleaned.
		expect(awayRecord(awayRecord(late, false, 2 * AWAY_LIMIT), true, 2 * AWAY_LIMIT)).toBe(1000);
	});

	it("counts a Possession still away more than 24 hours as lapsed", () => {
		expect(polishLapsed({ carried: false, awaySince: 0 }, AWAY_LIMIT + 1)).toBe(true);
		expect(polishLapsed({ carried: false, awaySince: 0 }, AWAY_LIMIT)).toBe(false);
		expect(polishLapsed({ carried: true, awaySince: null }, AWAY_LIMIT * 9)).toBe(false);
	});
});

describe("M92 Mother Hen (p199)", () => {
	it("moves half the damage to the owner, rounded up", () => {
		expect(motherHenSplit(9)).toEqual({ owner: 5, item: 4 });
		expect(motherHenSplit(8)).toEqual({ owner: 4, item: 4 });
		expect(motherHenSplit(1)).toEqual({ owner: 1, item: 0 });
		expect(motherHenSplit(0)).toEqual({ owner: 0, item: 0 });
	});

	it("shields Possessions and still raises their saves", () => {
		const effects = effectsOf(rulesOf(["mother-hen"]), "actor", {});
		expect(effects).toMatchObject({ shieldPossessions: true, possessionSave: 4 });
	});
});
