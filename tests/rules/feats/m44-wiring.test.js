import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { abilitySource, ruleEffects, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import {
	REQUEST_POWERS, autoSuccessPrice, codeRequestCaliber, missionFeatures, pickFeatures, requestFeatures, warChestCash
} from "../../../module/rules/gear-feats.js";
import {
	deriveLoadout, pickModeCaliber, raisedPickNotes, raisedPickOpen, raisedPickUpgrades, raisedPicksOver, requestCalibers, withExtraPicks, withFavoredGear
} from "../../../module/rules/gear.js";
import { exposurePenalty, standingReward } from "../../../module/rules/mission.js";
import { effectsOf, rulesOf } from "./feat-data.js";

/**
 * M44's wiring: the feats' and class abilities' effects M41's Request, pick, mission and cash code now reads.
 * Fixtures are our own numbers; page numbers are PDF pages (printed + 2).
 */

const CLASSES = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));
const FEATS = fileURLToPath(new URL("../../../packs/src/feats/", import.meta.url));

/** A class's ability definition. */
const abilityOf = (cls, name) => JSON.parse(readFileSync(`${CLASSES}${cls}.json`, "utf8")).system.abilities.find((ability) => ability.name === name);

/** A class ability's rules, as a character holding it would have them. */
function abilityRules(cls, name, { numeral = 1, classLevel = 1, context = {} } = {}) {
	return sourceRules([abilitySource(`ability:${cls}:${name}`, abilityOf(cls, name), { options: [], numeral, classLevel, gained: 1, cell: {}, optionCount: {} })], context);
}

/** A feat's own rules, as written. */
const featRules = (file) => JSON.parse(readFileSync(`${FEATS}${file}.json`, "utf8")).system.rules;

/** The kinds of rule an entry has. */
const kinds = (rules) => rules.map((rule) => rule.kind);

describe("Request checks (module/actions/gear.js requestCheck)", () => {
	it("asks for Caliber V only with Total Control, and never above the mission's (p211, p221)", () => {
		expect(requestCalibers(5)).toEqual([1, 2, 3, 4]);
		expect(requestCalibers(5, { caliberV: true })).toEqual([1, 2, 3, 4, 5]);
		expect(requestCalibers(3, { caliberV: true })).toEqual([1, 2, 3]);
		expect(requestFeatures(effectsOf(rulesOf(["total-control"]), "request", {})).caliberV).toBe(true);
	});

	it("counts a code's or software's Power Rating lower for the DC: a lower Caliber's (Master Key, Cryptographer)", () => {
		// Codes: Power Rating 1, 2, 4, 6, 8 at Calibers I–V.
		expect(REQUEST_POWERS.code).toEqual([1, 2, 4, 6, 8]);
		expect(codeRequestCaliber("code", 4, 2)).toBe(3);
		expect(codeRequestCaliber("code", 3, 2)).toBe(2);
		expect(codeRequestCaliber("code", 2, 2)).toBe(1);
		expect(codeRequestCaliber("code", 1, 3)).toBe(1);
		// Power Rating 8 counted as 7 still needs Caliber V's code; as 6, Caliber IV's.
		expect(codeRequestCaliber("code", 5, 1)).toBe(5);
		expect(codeRequestCaliber("code", 5, 2)).toBe(4);
		// Software at the top of each Caliber's range: 2, 4, 5, 6, 7.
		expect(codeRequestCaliber("software", 3, 1)).toBe(2);
		expect(codeRequestCaliber("software", 2, 1)).toBe(2);
		expect(codeRequestCaliber("software", 2, 2)).toBe(1);
		expect(codeRequestCaliber("software", 4, 0)).toBe(4);
		expect(requestFeatures(effectsOf(rulesOf(["cryptographer"]), "request", {})).codeCut).toBe(2);
		expect(requestFeatures(effectsOf(abilityRules("hacker", "Master Key", { numeral: 2, classLevel: 11 }), "request", {})).codeCut).toBe(2);
	});

	it("buys an Electronic or Gadget Request's success, or any Gear check's, for a die (Technophile, p77)", () => {
		const rules = abilityRules("inventor", "Technophile");
		// One box, the player's to tick, whichever check it is.
		const offered = ruleEffects(rules, "fieldGear", {}).offered;
		expect(offered.map((entry) => entry.rule.key)).toEqual(["gearAutoSuccess"]);
		const ticked = new Set(offered.map((entry) => entry.ref));
		const buy = (context, options = { ticked }) => autoSuccessPrice(ruleEffects(rules, "fieldGear", context, options).effects);
		expect(buy({ gearCategory: "E" })).toBe(1);
		expect(buy({ gearCategory: "G" })).toBe(1);
		expect(buy({ gearCategory: "W" })).toBe(0);
		// Money comes from no table, so no category matches it.
		expect(buy({ gearCategory: "" })).toBe(0);
		// A Gear check names no category.
		expect(buy({})).toBe(1);
		// Unticked, nothing's bought.
		expect(buy({ gearCategory: "E" }, {})).toBe(0);
		expect(buy({}, {})).toBe(0);
		// A Request reads it with its own effects.
		expect(requestFeatures(ruleEffects(rules, "fieldGear", { gearCategory: "G" }, { ticked }).effects).autoSuccess).toBe(1);
		expect(rules.flatMap((rule) => ruleProblems(rule))).toEqual([]);
		expect(kinds(abilityOf("inventor", "Technophile").rules)).not.toContain("note");
	});

	it("asks for Local Hero's bonus, the Terrain feats held, on home turf (p209)", () => {
		const rules = rulesOf(["local-hero"], { context: { featCount: { terrain: 3 } } });
		const before = ruleEffects(rules, "request", {});
		expect(before.offered.map((entry) => entry.text)).toEqual(["Making it on your home turf"]);
		expect(requestFeatures(before.effects).bonus).toBe(0);
		const ticked = new Set(before.offered.map((entry) => entry.ref));
		expect(requestFeatures(ruleEffects(rules, "request", { gearCategory: "W" }, { ticked }).effects).bonus).toBe(3);
		// M111: Networking's opposition is an effect, and the feat has Home Turf's mark action.
		expect(kinds(featRules("local-hero"))).toEqual(["effect", "effect", "action"]);
	});

	it("writes Priority Request and Halls of Power wholly as rules (p68, p72, p78)", () => {
		for (const [cls, name] of [["cleaner", "Priority Request"], ["field-analyst", "Priority Request"], ["politico", "Halls of Power"]]) {
			expect(kinds(abilityOf(cls, name).rules), `${cls} ${name}`).not.toContain("note");
		}
	});
});

describe("gear picks (module/rules/gear.js deriveLoadout)", () => {
	const stored = { reserve: { picks: {}, items: 0, bonusPicks: 0, bonusItems: 0 }, teamPick: "", upgradeTrades: {}, commonItems: 0, missionItems: 0 };
	const item = (overrides) => ({ id: overrides.name ?? "x", type: "gear", caliber: 1, category: "", source: "", weight: 0, quantity: 1, carried: true, ...overrides });
	const base = {
		stored, classPicks: { W: 1, V: 1 }, strength: 10, wisdom: 10, wisMod: 1, chaMod: 0, allegiance: "faction", missionCaliber: 2, possessions: 1
	};
	const keys = (loadout) => loadout.warnings.map((warning) => warning.key);

	it("adds Extra Gear's pick in its category (p199)", () => {
		expect(withExtraPicks({ W: 1 }, ["S", "W", "?"])).toEqual({ W: 2, S: 1 });
		const featPicks = pickFeatures(effectsOf(rulesOf(["extra-gear"], { choices: { "extra-gear": "security" } }), "picks", {}));
		const inventory = [item({ name: "vest", type: "armor", category: "S", source: "mission" }), item({ name: "gun", type: "weapon", category: "W", source: "mission" })];
		expect(keys(deriveLoadout({ ...base, inventory }))).toContain("spycraft.warnings.picksOver");
		const loadout = deriveLoadout({ ...base, inventory, featPicks });
		expect(loadout.picks.categories.find((entry) => entry.key === "S").class).toBe(1);
		expect(keys(loadout)).not.toContain("spycraft.warnings.picksOver");
		expect(kinds(featRules("extra-gear"))).not.toContain("note");
	});

	it("adds Favored Gear's Possession, of Caliber ⅓ the career level at most (p199)", () => {
		const featPicks = pickFeatures(effectsOf(rulesOf(["favored-gear"]), "picks", {}), 4);
		expect(withFavoredGear([{ count: 1, caliber: 1 }], featPicks)).toEqual([{ count: 1, caliber: 1 }, { count: 1, caliber: 2 }]);
		expect(withFavoredGear([{ count: 1, caliber: 1 }], null)).toEqual([{ count: 1, caliber: 1 }]);
		// Possessions 1 gives 1 at Caliber II and 2 at Caliber I (Table 4.2).
		const inventory = ["a", "b", "c"].map((name) => item({ name, source: "possession", caliber: 2 }));
		expect(deriveLoadout({ ...base, inventory }).possessions.unplaced).toBe(2);
		expect(deriveLoadout({ ...base, inventory, featPicks }).possessions.unplaced).toBe(1);
	});

	it("allows the picks a feat or ability raises a Caliber, by category, any category last (p39, p52, p74, p80)", () => {
		expect(pickModeCaliber("up", 2)).toBe(3);
		expect(pickModeCaliber("up", 5)).toBe(5);
		expect(raisedPicksOver(["W", "W"], [{ category: "W", picks: 1 }])).toBe(1);
		expect(raisedPicksOver(["W", "V"], [{ category: "W", picks: 1 }, { category: "", picks: 1 }])).toBe(0);
		expect(raisedPicksOver(["V"], [])).toBe(1);
		const featPicks = pickFeatures(effectsOf(abilityRules("wheelman", "Custom Ride"), "picks", {}));
		const car = item({ name: "car", type: "vehicle", category: "V", source: "mission", caliber: 3, mode: "up" });
		const loadout = deriveLoadout({ ...base, inventory: [car], featPicks });
		expect(loadout.tooHigh).toEqual([]);
		expect(keys(loadout)).not.toContain("spycraft.warnings.raisedPicksOver");
		expect(keys(deriveLoadout({ ...base, inventory: [car] }))).toContain("spycraft.warnings.raisedPicksOver");
		// Higher still is too high.
		expect(deriveLoadout({ ...base, inventory: [{ ...car, caliber: 4 }], featPicks }).tooHigh).toEqual(["car"]);
	});

	it("says whether one more pick may be taken a Caliber higher, for the gear picker (F-202, p39)", () => {
		const featPicks = pickFeatures(effectsOf(abilityRules("wheelman", "Custom Ride"), "picks", {}));
		const open = deriveLoadout({ ...base, inventory: [], featPicks });
		expect(open.raised.allowed).toEqual(featPicks.caliberUp);
		expect(raisedPickOpen(open.raised, { category: "V" })).toBe(true);
		expect(raisedPickOpen(open.raised, { category: "W" })).toBe(false);
		const car = item({ name: "car", type: "vehicle", category: "V", source: "mission", caliber: 3, mode: "up" });
		const taken = deriveLoadout({ ...base, inventory: [car], featPicks });
		expect(taken.raised.taken).toEqual([{ category: "V", proficiency: "" }]);
		expect(raisedPickOpen(taken.raised, { category: "V" })).toBe(false);
		// None at Caliber V, where the allowance gives upgrades instead (p39).
		expect(raisedPickOpen(deriveLoadout({ ...base, inventory: [], missionCaliber: 5, featPicks }).raised, { category: "V" })).toBe(false);
		expect(raisedPickOpen(deriveLoadout({ ...base, inventory: [] }).raised, { category: "V" })).toBe(false);
	});

	it("holds Big Stick's raised pick to a weapon of the chosen proficiencies (F-288, p51)", () => {
		const stick = [{ category: "W", picks: 1, proficiencies: ["rifle", "edged"] }];
		expect(raisedPicksOver([{ category: "W", proficiency: "rifle" }], stick)).toBe(0);
		expect(raisedPicksOver([{ category: "W", proficiency: "tactical" }], stick), "a grenade launcher").toBe(1);
		expect(raisedPicksOver([{ category: "W", proficiency: "rifle" }, { category: "W", proficiency: "rifle" }], stick), "a second").toBe(1);
		expect(raisedPicksOver([{ category: "W", proficiency: "rifle" }], [{ category: "W", picks: 1, proficiencies: [] }]), "none chosen yet").toBe(1);
		// A plain allowance stays for what the held one doesn't cover; letters alone still count.
		expect(raisedPicksOver([{ category: "W", proficiency: "tactical" }, { category: "W", proficiency: "rifle" }], [...stick, { category: "", picks: 1 }])).toBe(0);
		expect(raisedPicksOver(["W", "S"], [{ category: "W", picks: 1 }, { category: "", picks: 1 }])).toBe(0);
	});

	it("says what a raised pick gives at Caliber V, nothing for a Resource that takes no upgrades (F-225, p79, p214)", () => {
		expect(raisedPickNotes([{ category: "R", picks: 1 }, { category: "W", picks: 1 }, { category: "", picks: 1 }, { category: "S", picks: 0 }], 6))
			.toEqual([{ category: "R", takes: false, upgrades: 0 }, { category: "W", takes: true, upgrades: 6 }, { category: "", takes: true, upgrades: 6 }]);
		const featPicks = pickFeatures({ caliberUpPicks: [{ category: "R", picks: 1 }] });
		expect(deriveLoadout({ ...base, missionCaliber: 5, inventory: [], featPicks, startingDice: 6 }).raisedAtV).toEqual([{ category: "R", takes: false, upgrades: 0 }]);
		expect(deriveLoadout({ ...base, missionCaliber: 3, inventory: [], featPicks, startingDice: 6 }).raisedAtV, "below Caliber V the pick is raised").toEqual([]);
	});

	it("turns raised picks into the starting dice's worth of upgrades at Caliber V (p39, p52, p74)", () => {
		expect(raisedPickUpgrades([{ category: "W", picks: 2 }, { category: "", picks: 1 }, { category: "G", picks: 1 }], 3))
			.toEqual({ categories: { W: 6 }, any: 3 });
		const featPicks = pickFeatures(effectsOf(abilityRules("grunt", "Heavily Armed", { classLevel: 5 }), "picks", {}));
		const sight = item({ name: "sight", type: "upgrade", category: "W", cost: 3 });
		const at5 = { ...base, missionCaliber: 5, inventory: [sight], featPicks };
		expect(deriveLoadout({ ...at5, startingDice: 3 }).upgrades.W).toMatchObject({ bonus: 3, over: false });
		expect(deriveLoadout({ ...at5, startingDice: 2 }).upgrades.W.over).toBe(true);
		// Below Caliber V the pick is raised instead.
		expect(deriveLoadout({ ...at5, missionCaliber: 4, startingDice: 3 }).upgrades.W.over).toBe(true);
		// Gear Prep's are for any category.
		const prep = pickFeatures(effectsOf(abilityRules("intruder", "Gear Prep"), "picks", {}));
		expect(deriveLoadout({ ...at5, featPicks: prep, startingDice: 3 }).upgrades.W.over).toBe(false);
		// And none is raised at Caliber V.
		const raised = item({ name: "gun", type: "weapon", category: "W", source: "mission", caliber: 5, mode: "up" });
		expect(keys(deriveLoadout({ ...at5, inventory: [raised], startingDice: 3 }))).toContain("spycraft.warnings.raisedPicksOver");
		for (const [cls, name] of [["grunt", "Heavily Armed"], ["intruder", "Gear Prep"], ["wheelman", "Custom Ride"]]) {
			expect(kinds(abilityOf(cls, name).rules), name).not.toContain("note");
		}
		// Gadgets take no upgrades here, so Cutting Edge's Caliber V part stays a note.
		expect(kinds(abilityOf("raptor", "Cutting Edge").rules)).toContain("note");
	});

	it("holds Utility Belt's Common Items beyond the Reserve limit (p77)", () => {
		const featPicks = pickFeatures(effectsOf(abilityRules("inventor", "Utility Belt", { classLevel: 3 }), "picks", {}));
		const full = { ...stored, reserve: { ...stored.reserve, items: 4 } };
		expect(keys(deriveLoadout({ ...base, stored: full, inventory: [] }))).toContain("spycraft.warnings.reserveOver");
		const loadout = deriveLoadout({ ...base, stored: full, inventory: [], featPicks });
		expect(loadout.reserve).toEqual({ limit: 1, held: 1, extraItems: 3, extraHeld: 0 });
		expect(keys(loadout)).not.toContain("spycraft.warnings.reserveOver");
	});

	it("holds Procure's 2 more Reserve picks and/or Common Items, even at Wisdom +0 (F-201, p40)", () => {
		const featPicks = pickFeatures({ extraReserveHeld: 2 });
		const held = { ...stored, reserve: { ...stored.reserve, picks: { ...stored.reserve.picks, W: 2 }, items: 1 } };
		const loadout = deriveLoadout({ ...base, stored: held, inventory: [], featPicks });
		// Wisdom +1 and Procure's 2: 2 picks and a Common Item fit.
		expect(loadout.reserve).toMatchObject({ limit: 3, held: 3, extraHeld: 2 });
		expect(keys(loadout)).not.toContain("spycraft.warnings.reserveOver");
		const none = deriveLoadout({ ...base, wisMod: 0, stored: { ...stored, reserve: { ...stored.reserve, picks: { ...stored.reserve.picks, R: 2 } } }, inventory: [], featPicks });
		expect(none.reserve.limit, "+0 Wisdom: Procure's 2 alone").toBe(2);
		expect(keys(none)).not.toContain("spycraft.warnings.reserveOver");
	});

	it("lets a Housing hold Micro-Miniaturized's extra Mechanism (p199)", () => {
		const inventory = [
			item({ name: "pen", type: "gear", size: "F" }),
			item({ name: "m1", type: "mechanism", category: "G", housing: "pen" }),
			item({ name: "m2", type: "mechanism", category: "G", housing: "pen" })
		];
		expect(keys(deriveLoadout({ ...base, inventory }))).toContain("spycraft.warnings.housingsOver");
		const extraMechanisms = effectsOf(rulesOf(["micro-miniaturized"]), "actor", {}).extraMechanisms;
		const loadout = deriveLoadout({ ...base, inventory, extraMechanisms });
		expect(loadout.housings.pen.max).toBe(2);
		expect(keys(loadout)).not.toContain("spycraft.warnings.housingsOver");
	});
});

describe("missions and money", () => {
	it("pays Career Agent's +1 Reputation or +$50,000 Net Worth at the mission's end (p210)", () => {
		const career = missionFeatures(effectsOf(rulesOf(["career-agent"]), "actor", {})).missionReward;
		expect(standingReward({ allegiance: "faction", caliber: 3, career }).total)
			.toBe(standingReward({ allegiance: "faction", caliber: 3 }).total + 1);
		expect(standingReward({ allegiance: "freelance", caliber: 2, career })).toMatchObject({ career: 50000 });
		expect(standingReward({ allegiance: "freelance", caliber: 2, career, money: 0.5 }).career).toBe(25000);
		expect(featRules("career-agent").map((rule) => rule.kind)).toEqual(["effect"]);
	});

	it("halves exposure penalties, rounded up, for Shadow Cabinet (p77)", () => {
		const effects = effectsOf(abilityRules("illuminatus", "Shadow Cabinet", { classLevel: 10 }), "actor", {});
		const halved = missionFeatures(effects).exposureHalf;
		const full = exposurePenalty("noise", "drawMedium");
		const half = exposurePenalty("noise", "drawMedium", { halved });
		expect(half.reputation).toBe(Math.ceil(full.reputation / 2));
		expect(half.netWorth).toBe(Math.ceil(full.netWorth / 2));
		// After the half for stopping something worse, halved again.
		const both = exposurePenalty("noise", "drawMedium", { halved, preventing: true });
		expect(both.reputation).toBe(Math.ceil(Math.ceil(full.reputation / 2) / 2));
	});

	it("turns War Chest's dice into $500 a point, as a once-a-mission action (p79)", () => {
		expect(warChestCash(11)).toBe(5500);
		expect(warChestCash(-2)).toBe(0);
		const rules = abilityRules("politico", "War Chest", { classLevel: 7, context: { mod: { cha: 2 } } });
		const action = rules.find((rule) => rule.kind === "action");
		expect(action).toMatchObject({ warChest: true, uses: { max: 1, per: "mission" } });
		expect(ruleProblems(action)).toEqual([]);
		expect(missionFeatures(effectsOf(rules, "actor", {})).warChest).toEqual({ dice: 2, team: true });
		expect(kinds(rules)).not.toContain("note");
	});

	it("leaves only what's the GC's in the notes it shortened", () => {
		const note = (rules) => rules.find((rule) => rule.kind === "note")?.text ?? "";
		expect(note(featRules("cryptographer"))).not.toMatch(/request/i);
		expect(note(featRules("total-control"))).not.toMatch(/Caliber V/);
		expect(note(abilityOf("hacker", "Master Key").rules)).not.toMatch(/request/i);
		expect(note(abilityOf("illuminatus", "Shadow Cabinet").rules)).not.toMatch(/halved/i);
		expect(kinds(abilityOf("illuminatus", "Circumstantial Evidence").rules)).not.toContain("note");
		expect(kinds(abilityOf("inventor", "Utility Belt").rules)).not.toContain("note");
	});
});
