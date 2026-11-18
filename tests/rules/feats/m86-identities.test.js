/**
 * M86: covers, identities and looking harmless. Each rule is read from the packs and held to its page.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { abilityLevels, legacyAbilities } from "../../../module/rules/classes.js";
import { heldAbilities, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import {
	FLAWLESS, HARMLESS_CHECK, HARMLESS_OPPOSED, SHADOW_CABINET_STEP, focusesInPlay, harmlessBars, harmlessEnded, harmlessFools, harmlessUntil,
	interestsInPlay, personaAdds, personaDefined, personaDefinition, personaEditable, personaInForce, personaLimit, personaRoom, shadowCabinetCut,
	unmaskBarred
} from "../../../module/rules/identities.js";
import { effectsOf, rulesOf } from "./feat-data.js";

const DIR = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));
const CLASSES = readdirSync(DIR).map((file) => JSON.parse(readFileSync(`${DIR}${file}`, "utf8"))).filter((doc) => doc.type === "class");

/** One class's abilities as rule sources at a class level. */
function abilityRules(name, level, context = {}) {
	const doc = CLASSES.find((entry) => entry.name === name);
	const cls = { id: "c", name: doc.name, level, table: doc.system.table, abilities: abilityLevels(doc.system.table.slice(0, level)) };
	return sourceRules(heldAbilities({ classes: [cls], sources: { c: doc.system.abilities }, legacy: legacyAbilities([cls]), picks: { c: [] } }),
		{ startingDice: 3, classLevel: level, mod: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 }, ...context });
}

const notes = (rules) => rules.filter((entry) => entry.kind === "note").map((entry) => entry.text);
const named = (rules, name) => rules.filter((rule) => rule.name === name);
const problems = (rules) => rules.flatMap((rule) => ruleProblems(rule, { options: [rule.option].filter(Boolean) }));

describe("M86 Flawless Identity: alternate identities (p211)", () => {
	const rules = rulesOf(["flawless-identity"], { context: { startingDice: 4 } });

	it("gives as many identities as the starting action dice, each documented at Power Rating 6", () => {
		expect(effectsOf(rules, "actor", {}).personaLimit).toBe(4);
		expect(personaLimit(4)).toBe(4);
		expect(personaLimit(-1)).toBe(0);
		expect(FLAWLESS).toMatchObject({ power: 6, interests: 2, dice: 1, minutes: 1 });
	});

	it("gets into one for 1 action die, drops it for free, and makes one with its own action; no note is left", () => {
		const assume = rules.find((rule) => rule.kind === "action" && rule.key === "flawlessIdentity");
		expect(assume).toMatchObject({ dice: 1, persona: true, time: "free" });
		expect(rules.find((rule) => rule.key === "flawlessDrop")).toMatchObject({ dropPersona: true, time: "free" });
		expect(rules.find((rule) => rule.key === "flawlessDefine")?.newPersona).toBe(true);
		expect(notes(rules)).toEqual([]);
		expect(problems(rules)).toEqual([]);
	});

	it("holds 1 Profession focus and 2 Interests, trimmed and without repeats", () => {
		expect(personaDefinition({ focus: "  Courier ", interests: ["Jazz", "jazz ", "  Chess", "Sailing"] })).toEqual({ focus: "Courier", interests: ["Jazz", "Chess"] });
		expect(personaDefined({ focus: "Courier", interests: ["Jazz", "Chess"] })).toBe(true);
		expect(personaDefined({ focus: "Courier", interests: ["Jazz"] })).toBe(false);
		expect(personaDefined({ focus: "", interests: ["Jazz", "Chess"] })).toBe(false);
	});

	it("is defined freely once, and a defined one is replaced only in the Intel Phase", () => {
		expect(personaEditable({ defined: false, intelPhase: false })).toBe(true);
		expect(personaEditable({ defined: true, intelPhase: false })).toBe(false);
		expect(personaEditable({ defined: true, intelPhase: true })).toBe(true);
		expect(personaRoom({ held: 3, limit: 4 })).toBe(true);
		expect(personaRoom({ held: 4, limit: 4 })).toBe(false);
	});

	it("adds its focus and Interests only while the agent is in it, and none once it's blown", () => {
		const persona = { flawless: true, focus: "Courier", interests: ["Jazz", "Chess"] };
		expect(personaAdds(persona)).toEqual({ focus: "Courier", interests: ["Jazz", "Chess"] });
		expect(personaAdds(persona, { blown: true })).toBeNull();
		expect(personaAdds({ focus: "Courier", interests: [] })).toBeNull();
		expect(personaInForce({ id: "i", name: "Cover identity: Marco", flags: { persona } })).toEqual({ id: "i", name: "Cover identity: Marco", ...personaAdds(persona) });
		expect(personaInForce({ id: "i", name: "x", flags: { persona, blown: true } })).toBeNull();
		expect(personaInForce(null)).toBeNull();
		const system = { interests: new Set(["Chess", "Opera"]), skills: { profession: { focuses: new Set(["Pilot"]) }, cultures: { focuses: new Set(["French"]) } } };
		expect(interestsInPlay(system)).toEqual(["Chess", "Opera"]);
		expect(focusesInPlay(system, "profession")).toEqual(["Pilot"]);
		const inCharacter = { ...system, persona: personaInForce({ id: "i", name: "x", flags: { persona } }) };
		expect(interestsInPlay(inCharacter)).toEqual(["Chess", "Opera", "Jazz"]);
		expect(focusesInPlay(inCharacter, "profession")).toEqual(["Pilot", "Courier"]);
		// Only Profession takes the identity's focus.
		expect(focusesInPlay(inCharacter, "cultures")).toEqual(["French"]);
	});

	it("can't be looked into while its owner is in it: only brainwashing uncovers them", () => {
		expect(unmaskBarred({ flawless: true, inCharacter: true })).toBe(true);
		expect(unmaskBarred({ flawless: true, inCharacter: false })).toBe(false);
		expect(unmaskBarred({ flawless: false, inCharacter: true })).toBe(false);
	});
});

describe("M86 the Illuminatus (p76–77)", () => {
	it("Usual Suspects: from Level 7, the linked identities are held as with Flawless Identity; no note is left", () => {
		const usual = (level) => named(abilityRules("Illuminatus", level), "Usual Suspects");
		expect(notes(usual(10))).toEqual([]);
		expect(effectsOf(usual(6), "actor", {}).sharedFlawless).toBeUndefined();
		expect(effectsOf(usual(7), "actor", {}).sharedFlawless).toBe(true);
	});

	it("Terminally Harmless: from Level 4, its rounds are the class level", () => {
		expect(effectsOf(abilityRules("Illuminatus", 3), "actor", {}).harmlessStart).toBeUndefined();
		expect(effectsOf(abilityRules("Illuminatus", 4), "actor", {}).harmlessStart).toBe(4);
		expect(effectsOf(abilityRules("Illuminatus", 9), "actor", {}).harmlessStart).toBe(9);
		expect(notes(named(abilityRules("Illuminatus", 10), "Terminally Harmless"))).toEqual([]);
		expect(HARMLESS_CHECK).toMatchObject({ skill: "blend", check: "stealth" });
		expect(HARMLESS_OPPOSED).toMatchObject({ skill: "senseMotive", attribute: "wis", tags: ["VIS"] });
	});

	it("Terminally Harmless: fools an opponent its result beats, a tie going to the higher bonus", () => {
		expect(harmlessFools({ result: 20, bonus: 5 }, { result: 19, bonus: 9 })).toBe(true);
		expect(harmlessFools({ result: 19, bonus: 5 }, { result: 20, bonus: 1 })).toBe(false);
		expect(harmlessFools({ result: 20, bonus: 6 }, { result: 20, bonus: 5 })).toBe(true);
		expect(harmlessFools({ result: 20, bonus: 5 }, { result: 20, bonus: 6 })).toBe(false);
		// A tie the bonuses don't break fools no one; the GC may roll it off.
		expect(harmlessFools({ result: 20, bonus: 5 }, { result: 20, bonus: 5 })).toBe(false);
		expect(harmlessFools({ result: 20, bonus: 5 }, null)).toBe(false);
	});

	it("Terminally Harmless: bars the fooled for the class level's rounds, counting the first", () => {
		expect(harmlessUntil(1, 4)).toBe(4);
		expect(harmlessUntil(3, 6)).toBe(8);
		expect(harmlessUntil(0, 4)).toBe(4);
		const entries = [{ actor: "ill", from: ["thug", "boss"], until: 4 }];
		expect(harmlessBars(entries, { attacker: "thug", target: "ill", round: 4 })).toBe(true);
		expect(harmlessBars(entries, { attacker: "thug", target: "ill", round: 5 })).toBe(false);
		expect(harmlessBars(entries, { attacker: "guard", target: "ill", round: 1 })).toBe(false);
		expect(harmlessBars(entries, { attacker: "thug", target: "teammate", round: 1 })).toBe(false);
		// Readying a weapon, an attack action or an Intimidate check ends it.
		expect(harmlessEnded(entries, "ill")).toEqual([]);
		expect(harmlessEnded(entries, "other")).toEqual(entries);
	});

	it("Shadow Cabinet: once a session, cuts a teammate's penalty by 1 Reputation or $50,000, never below that", () => {
		const cabinet = named(abilityRules("Illuminatus", 10), "Shadow Cabinet");
		expect(notes(cabinet)).toEqual([]);
		expect(cabinet.find((rule) => rule.key === "exposureShield")?.uses).toEqual({ per: "session", max: 1 });
		expect(effectsOf(cabinet, "actor", {}).exposureHalf).toBe(true);
		expect(SHADOW_CABINET_STEP).toEqual({ reputation: 1, netWorth: 50000 });
		expect(shadowCabinetCut(3, "reputation")).toBe(1);
		expect(shadowCabinetCut(2, "reputation")).toBe(1);
		expect(shadowCabinetCut(1, "reputation")).toBe(0);
		expect(shadowCabinetCut(150000, "netWorth")).toBe(50000);
		expect(shadowCabinetCut(75000, "netWorth")).toBe(25000);
		expect(shadowCabinetCut(50000, "netWorth")).toBe(0);
	});
});

describe("M86 the Transporter's cargo cover (Protect the Package, p85)", () => {
	it("gives the cargo matching cover identities from Level 5; no note is left", () => {
		const pkg = (level) => named(abilityRules("Transporter", level), "Protect the Package");
		expect(effectsOf(pkg(4), "actor", {}).cargoCover).toBeUndefined();
		expect(effectsOf(pkg(5), "actor", {}).cargoCover).toBe(true);
		expect(notes(pkg(10))).toEqual([]);
		expect(problems(pkg(10))).toEqual([]);
	});
});
