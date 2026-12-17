/**
 * M94: shoulder to shoulder. Each rule is read from the packs and held to its page.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { timeOverrides } from "../../../module/rules/action-time.js";
import { deriveAgent } from "../../../module/rules/agent.js";
import { combatProfile } from "../../../module/rules/character.js";
import { abilitySource, ruleEffects, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { planSpecialHit } from "../../../module/rules/hits.js";
import {
	SYNCHRONIZED, abilityStartingDice, absorbTemporary, backable, backedThisRound, grantTemporary, synchronizedReach, synchronizedRefusal,
	synchronizedRise, synchronizedRule, teamCopies, teamCopy, temporaryGrants
} from "../../../module/rules/teamwork.js";
import { roundEndReset } from "../../../module/rules/initiative.js";
import { effectsOf, rulesOf, total } from "./feat-data.js";

const PACKS = new URL("../../../packs/src/", import.meta.url);

/** One class ability's rules, as an agent holding it at a stage would have them. */
function abilityRules(cls, name, { numeral = 1, classLevel = 5, gained = 1, context = {} } = {}) {
	const doc = JSON.parse(readFileSync(new URL(`classes/${cls}.json`, PACKS), "utf8"));
	const definition = doc.system.abilities.find((ability) => ability.name === name);
	return sourceRules([abilitySource(`ability:${cls}:${name}`, definition, { options: [], numeral, classLevel, gained, cell: {}, optionCount: {} })], context);
}

const notes = (rules) => rules.filter((rule) => rule.kind === "note").map((rule) => rule.text);
const problems = (rules) => rules.flatMap((rule) => ruleProblems(rule, { options: [] }));

describe("M94 the packs: no notes left", () => {
	it("leaves Horde Mastery, Horde Supremacy, Blood of Heroes, Synchronized and Improved Fortune no note, and every rule passes", () => {
		for (const file of ["horde-mastery", "horde-supremacy"]) {
			const rules = rulesOf([file]);
			expect(notes(rules), file).toEqual([]);
			expect(problems(rules), file).toEqual([]);
		}
		for (const [cls, name] of [["tactician", "Blood of Heroes"], ["hacker", "Synchronized"], ["pointman", "Improved Fortune"]]) {
			const rules = abilityRules(cls, name, { classLevel: 20, gained: 2, context: { startingDice: 3 } });
			expect(notes(rules), name).toEqual([]);
			expect(problems(rules), name).toEqual([]);
		}
	});
});

describe("M94 Blood of Heroes (Tactician, p84)", () => {
	it("gives temporary vitality equal to the class level as each combat begins", () => {
		const rules = abilityRules("tactician", "Blood of Heroes", { classLevel: 7 });
		expect(ruleEffects(rules, "actor", {}).effects.combatTempVitality).toBe(7);
	});

	it("doesn't stack: a second grant leaves the better", () => {
		expect(grantTemporary(0, 4)).toBe(4);
		expect(grantTemporary(6, 4)).toBe(6);
		expect(grantTemporary(3, 8)).toBe(8);
	});

	it("reaches the holder and the teammates on their side who can see or hear them, the best holder's for each", () => {
		const members = [
			{ id: "tac", side: 1, value: 5, able: true },
			{ id: "near", side: 1, value: 0, able: true },
			{ id: "far", side: 1, value: 0, able: true },
			{ id: "other", side: 1, value: 7, able: true },
			{ id: "foe", side: -1, value: 0, able: true },
			{ id: "down", side: 1, value: 0, able: false }
		];
		const sees = { "tac>near": true, "other>near": false, "tac>far": false, "other>far": true, "tac>other": true, "other>tac": true };
		const grants = temporaryGrants(members, (holder, member) => Boolean(sees[`${holder}>${member}`]));
		expect(grants.get("tac")).toEqual({ value: 7, from: "other" });
		expect(grants.get("near")).toEqual({ value: 5, from: "tac" });
		expect(grants.get("far")).toEqual({ value: 7, from: "other" });
		expect(grants.has("foe")).toBe(false);
		expect(grants.has("down")).toBe(false);
	});

	it("takes a hit's vitality damage first, never a critical's wounds", () => {
		expect(absorbTemporary(5, 8)).toEqual({ temporary: 0, amount: 3, absorbed: 5 });
		expect(absorbTemporary(5, 3)).toEqual({ temporary: 2, amount: 0, absorbed: 3 });
		expect(absorbTemporary(5, 8, { toWounds: true })).toEqual({ temporary: 5, amount: 8, absorbed: 0 });
	});

	it("comes off first in a special character's hit plan", async () => {
		const target = (tempVitality) => ({
			statuses: [], combat: combatProfile(), scores: { con: 12, wis: 12 }, vitality: 20, wounds: 12, woundsMax: 12,
			stress: 0, subdual: 0, injuries: [], tempVitality
		});
		const dice = () => ({ roll: () => 1, random: () => 0 });
		const soaked = await planSpecialHit(target(5), { amounts: [8] }, dice());
		expect(soaked.update.tempVitality).toBe(0);
		expect(soaked.update.vitality).toBe(17);
		expect(soaked.lines.some((line) => line.key === "spycraft.teamwork.temporaryLine" && line.data.amount === 5)).toBe(true);
		const kept = await planSpecialHit(target(10), { amounts: [4] }, dice());
		expect(kept.update.tempVitality).toBe(6);
		expect(kept.update.vitality).toBeUndefined();
		// Without temporary vitality the plan is as before.
		const plain = await planSpecialHit(target(0), { amounts: [8] }, dice());
		expect(plain.update.vitality).toBe(12);
		expect("tempVitality" in plain.update).toBe(false);
	});
});

describe("M94 Horde Mastery and Horde Supremacy for teammates (p176)", () => {
	it("marks what teammates gain as team rules, and leaves Horde Supremacy's Initiative halving to the holder", () => {
		const mastery = rulesOf(["horde-mastery"]);
		expect(mastery.map((rule) => [rule.id, Boolean(rule.team)])).toEqual([["pummel", true], ["grapple", true]]);
		const supremacy = rulesOf(["horde-supremacy"]);
		expect(supremacy.map((rule) => [rule.id, Boolean(rule.team)])).toEqual([["damage", true], ["count", false]]);
	});

	it("copies a teammate's team rules once a feat, and none of a feat the member holds", () => {
		const mastery = rulesOf(["horde-mastery"]);
		const supremacy = rulesOf(["horde-supremacy"]);
		const holders = [
			{ name: "Ana", id: "a", rules: [...mastery, ...supremacy] },
			{ name: "Bo", id: "b", rules: mastery }
		];
		const copies = teamCopies(holders, []);
		expect(copies.map(({ rule, holder }) => `${rule.name}:${rule.id}:${holder.name}`)).toEqual([
			"Horde Mastery:pummel:Ana", "Horde Mastery:grapple:Ana", "Horde Supremacy:damage:Ana"
		]);
		expect(teamCopies(holders, ["Horde Mastery"]).map(({ rule }) => rule.name)).toEqual(["Horde Supremacy"]);
		// Bo's copy comes when Ana has none.
		expect(teamCopies([{ name: "Ana", id: "a", rules: [] }, holders[1]], []).map(({ holder }) => holder.name)).toEqual(["Bo", "Bo"]);
		// A feat named with its holder's choice is told by its own name (F-155).
		const chosen = mastery.map((rule) => ({ ...rule, name: "Horde Mastery (Smoke)", baseName: "Horde Mastery" }));
		expect(teamCopies([{ name: "Ana", id: "a", rules: chosen }], ["Horde Mastery"])).toEqual([]);
	});

	it("gives the copy its own ref and no team mark, and keeps the 2-to-1 condition", () => {
		const [pummel] = rulesOf(["horde-mastery"]);
		const copy = teamCopy(pummel, "tok");
		expect(copy.ref).toBe(`team:tok/${pummel.ref}`);
		expect(copy.team).toBeUndefined();
		expect(copy.when).toEqual({ odds: 2 });
		// A scene-wide team rule's copy loses its own marker (Plan of Action, p73).
		const scene = teamCopy({ ref: "plan", teamScene: true, team: true }, "fa", "teamScene");
		expect(scene).toEqual({ ref: "team:fa/plan", team: true });
	});

	it("gives a teammate's copies the feat's benefits at 2 to 1, and nothing without", () => {
		const copies = teamCopies([{ name: "Ana", id: "a", rules: [...rulesOf(["horde-mastery"]), ...rulesOf(["horde-supremacy"])] }], [])
			.map(({ rule, holder }) => teamCopy(rule, holder.id));
		expect(total(copies, "damage", { band: "cqb", odds: 2 })).toBe(2);
		expect(total(copies, "damage", { band: "cqb", odds: 1 })).toBe(0);
		expect(total(copies, "skill", { action: "grapple", odds: 2 })).toBe(1);
		// The half-action Pummel, once a round, counted on the teammate's own uses (module/rules/action-time.js).
		const pummel = copies.find((rule) => rule.key === "actionTime");
		expect(pummel).toMatchObject({ value: { actions: ["pummel"], time: "half" }, uses: { per: "round", max: 1 }, when: { odds: 2 } });
		expect(timeOverrides(copies, "pummel", "full").map((rule) => rule.ref)).toEqual([pummel.ref]);
		expect(effectsOf(copies, "actor", { odds: 2 }).halfRiseInSight).toBeUndefined();
	});
});

describe("M94 Synchronized (Hacker, p38–39)", () => {
	it("backs 1 teammate at its first stage and any number at its second (Level 20)", () => {
		const first = abilityRules("hacker", "Synchronized", { classLevel: 10, gained: 1 }).find((rule) => rule.kind === "action");
		const second = abilityRules("hacker", "Synchronized", { classLevel: 20, gained: 2 }).find((rule) => rule.kind === "action");
		expect(first.synchronized).toEqual({ stage: 1 });
		expect(second.synchronized).toEqual({ stage: 2 });
		expect(synchronizedReach(first.synchronized.stage)).toBe(1);
		expect(synchronizedReach(second.synchronized.stage)).toBe(Infinity);
	});

	it("is declared at a round's start in a started fight, before the Hacker acts, once a round", () => {
		expect(synchronizedRefusal({ started: false, spent: 0 })).toBe("spycraft.teamwork.syncNoCombat");
		expect(synchronizedRefusal({ started: true, spent: 1 })).toBe("spycraft.teamwork.syncActed");
		expect(synchronizedRefusal({ started: true, spent: 0, actions: 1 })).toBe("spycraft.teamwork.syncActed");
		expect(synchronizedRefusal({ started: true, spent: 0, backing: true })).toBe("spycraft.teamwork.syncAlready");
		expect(synchronizedRefusal({ started: true, spent: 0 })).toBe("");
	});

	it("raises a count by 5, but not past the turn under way for a teammate still to act", () => {
		expect(synchronizedRise(12)).toBe(SYNCHRONIZED.initiative);
		expect(synchronizedRise(12, { current: null })).toBe(5);
		expect(synchronizedRise(12, { current: 30 })).toBe(5);
		expect(synchronizedRise(17, { current: 20 })).toBe(2);
		expect(synchronizedRise(20, { current: 20 })).toBe(0);
	});

	it("backs nobody twice: one Synchronized at a time", () => {
		const backed = backedThisRound({ round: 3, backed: { b: { by: "h1", name: "Kai" } } }, 3);
		expect(backable(["a", "b", "c"], backed)).toEqual(["a", "c"]);
		// Last round's backing is over.
		expect(backedThisRound({ round: 2, backed: { b: { by: "h1", name: "Kai" } } }, 3)).toEqual({});
		expect(backedThisRound(null, 3)).toEqual({});
	});

	it("gives +2 threat range with skill checks and +5 Initiative Count, taken back as the round ends", () => {
		const rule = { ...synchronizedRule("Backed up"), ref: "sync", name: "Synchronized" };
		expect(total([rule], "skill", {}, "threat")).toBe(SYNCHRONIZED.threat);
		expect(total([rule], "attack", {}, "threat")).toBe(0);
		expect(SYNCHRONIZED.initiative).toBe(5);
		// The round's end takes back a combatant's rise for the round (module/documents/combat.js).
		expect(roundEndReset({ jointRound: null, readyAt: null }, 3).roundRise).toBe(0);
	});
});

describe("M94 Improved Fortune (Pointman, p43)", () => {
	it("counts its dice toward abilities that count starting action dice, 3 at most", () => {
		expect(abilityStartingDice(3, 0)).toBe(3);
		expect(abilityStartingDice(3, 2)).toBe(5);
		expect(abilityStartingDice(3, 5)).toBe(6);
	});

	it("reaches an agent's rules that count @startingDice", () => {
		const operator = {
			name: "Operator", tier: "base", vitalityDie: 10, skillPoints: 6, proficiencies: 2, classSkills: [],
			table: Array.from({ length: 20 }, (_, index) => ({ bab: index + 1, fortitude: 1, reflex: 1, will: 1, defense: 1, initiative: 1, wealth: 1, gear: "", abilities: "" }))
		};
		const agent = (fortuneDice) => deriveAgent({
			attributes: Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map((key) => [key, { base: 10, bonus: 0 }])),
			advancement: [{ class: "operator", vitality: 10, attribute: "" }],
			classes: { operator },
			grants: [],
			origins: [{ id: "origin", name: "Test Origin", rules: [{ id: "dice", kind: "effect", key: "combatStartDice", value: "@startingDice" }] }],
			skills: {},
			wealth: { lifestyle: 1, possessions: 1, spendingCash: 1 },
			interestsTaken: 0,
			xp: 0,
			fortuneDice
		});
		const dice = (fortune) => agent(fortune).rules.find((rule) => rule.key === "combatStartDice").value;
		expect(dice(2) - dice(0)).toBe(2);
		expect(dice(4) - dice(0)).toBe(3);
	});
});
