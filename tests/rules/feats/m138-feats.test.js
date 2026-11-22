/**
 * M138: feats and class abilities the late November 2026 audit found missing or only printed. Each rule is read from
 * the packs and held to its page.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ruleEffects } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { useKey } from "../../../module/rules/feat-uses.js";
import { halfCheckTime } from "../../../module/rules/check-time.js";
import { forceFailDue } from "../../../module/rules/chance.js";
import { cardOutcome, changeCard } from "../../../module/rules/check-card.js";
import { mayRoll } from "../../../module/rules/group-checks.js";
import { deriveNpc } from "../../../module/rules/npc.js";
import { bonusDiceRefusal } from "../../../module/rules/team-marks.js";
import { consultantFee } from "../../../module/rules/contacts.js";
import { CHECK_UNIT_SECONDS } from "../../../module/rules/check-time.js";
import { rulesOf } from "./feat-data.js";

const PACKS = fileURLToPath(new URL("../../../packs/src/", import.meta.url));
const doc = (path) => JSON.parse(readFileSync(`${PACKS}${path}.json`, "utf8"));

describe("M138 the packs", () => {
	it("passes ruleProblems for every feat rule changed", () => {
		for (const file of ["fire-team-mastery", "tac-squad-basics"]) {
			for (const rule of doc(`feats/${file}`).system.rules) expect(ruleProblems(rule, { options: [] }), `${file} ${rule.id}`).toEqual([]);
		}
	});
});

describe("Fire-Team Mastery (p176)", () => {
	const rules = rulesOf(["fire-team-mastery"]);
	const stabilize = { skill: "medicine", check: "stabilize" };

	it("offers a Medicine/Stabilize check as a free action, once a round, at 2-to-1", () => {
		const offered = ruleEffects(rules, "check", { ...stabilize, odds: 2 }).offered;
		expect(offered).toHaveLength(1);
		const ticked = ruleEffects(rules, "check", { ...stabilize, odds: 3 }, { ticked: new Set([offered[0].ref]) });
		expect(ticked.effects.checkTimeFree).toBe(true);
		expect(ticked.applied.map((rule) => rule.uses)).toEqual([{ per: "round", max: 1 }]);
	});

	it("offers nothing short of 2-to-1, or on another check", () => {
		expect(ruleEffects(rules, "check", { ...stabilize, odds: 1.5 }).offered).toEqual([]);
		expect(ruleEffects(rules, "check", { skill: "medicine", check: "firstAid", odds: 2 }).offered).toEqual([]);
	});
});

describe("Lucky Break on a skill check (p192)", () => {
	// A skill card aimed at someone: 12 + 5 = 17 against DC 16, a success by 1.
	const skill = (state = {}) => ({
		natural: 12, bonus: 5, cap: null, threat: 20, error: 1, dc: 16, take: 0, mode: "active", boostable: true, threatCost: 1, boosts: [],
		threatDice: 0, errorDice: 0, target: { uuid: "t", name: "T" }, ...state
	});

	it("makes a check aimed at the holder that succeeded by 1 or less fail, once", () => {
		const close = skill();
		expect(forceFailDue(close, cardOutcome(close))).toBe(true);
		const failed = changeCard(close, { type: "forceFail", by: "Lucky Break" });
		expect(failed.forcedFail).toBe("Lucky Break");
		expect(cardOutcome(failed)).toMatchObject({ success: false, threat: false, canBoost: false });
		expect(changeCard(failed, { type: "forceFail" })).toBeNull();
	});

	it("needs a target, a DC, and a success by 1 or less", () => {
		expect(forceFailDue(skill({ dc: 15 }), cardOutcome(skill({ dc: 15 }))), "by 2").toBe(false);
		expect(forceFailDue(skill({ dc: 18 }), cardOutcome(skill({ dc: 18 }))), "a failure").toBe(false);
		expect(forceFailDue(skill({ target: null }), cardOutcome(skill({ target: null }))), "no target").toBe(false);
		expect(forceFailDue(skill({ dc: null }), cardOutcome(skill({ dc: null }))), "no DC").toBe(false);
		const attack = skill({ attack: { target: { uuid: "t" } } });
		expect(forceFailDue(attack, cardOutcome(attack)), "an attack takes forceMiss").toBe(false);
	});
});

describe("Lead (p42)", () => {
	const participants = [{ id: "a", bonus: 9 }, { id: "b", bonus: 2 }, { id: "c", bonus: 5 }];

	it("lets the Pointman choose who rolls a team check", () => {
		expect([...mayRoll({ mode: "team", need: "best", participants })]).toEqual(["a"]);
		expect([...mayRoll({ mode: "team", need: "best", roller: "b", participants })]).toEqual(["b"]);
		// A roller who isn't taking part changes nothing, and once someone rolls, no one else may.
		expect([...mayRoll({ mode: "team", need: "best", roller: "z", participants })]).toEqual(["a"]);
		expect(mayRoll({ mode: "team", roller: "b", participants: [{ ...participants[0], outcome: {} }, participants[1]] }).size).toBe(0);
	});

	it("shares a focus with an NPC ally, which counts for its skill", () => {
		const npc = (lentTraining) => deriveNpc({ category: "standard", threatLevel: 3, tier: 2, grades: {}, attributes: {}, qualities: [], lentTraining });
		expect([...npc().skills.cultures.focuses]).toEqual([]);
		expect([...npc({ proficiencies: [], focuses: { cultures: ["Europe"] } }).skills.cultures.focuses]).toEqual(["Europe"]);
	});
});

describe("Connected's consultant (p34)", () => {
	it("charges $100 an hour of help, rounded up to whole hours", () => {
		expect(consultantFee({ count: 2, unit: "hour" }, 100, CHECK_UNIT_SECONDS)).toEqual({ hours: 2, amount: 200 });
		expect(consultantFee({ count: 90, unit: "minute" }, 100, CHECK_UNIT_SECONDS)).toEqual({ hours: 2, amount: 200 });
		expect(consultantFee({ count: 1, unit: "full" }, 100, CHECK_UNIT_SECONDS)).toEqual({ hours: 1, amount: 100 });
		expect(consultantFee({ count: null, unit: "minute" }, 100, CHECK_UNIT_SECONDS), "a time that varies").toBeNull();
		expect(consultantFee({ count: 2, unit: "hour" }, 0, CHECK_UNIT_SECONDS), "no fee").toBeNull();
	});

	it("is paid from the card once", () => {
		const card = { natural: 10, bonus: 5, dc: 15, mode: "active", boosts: [], consultantFee: { hours: 2, amount: 200, perHour: 100, paid: false } };
		const paid = changeCard(card, { type: "consultantPaid", price: 150 });
		expect(paid.consultantFee).toMatchObject({ paid: true, price: 150 });
		expect(changeCard(paid, { type: "consultantPaid", price: 150 })).toBeNull();
	});

	it("is on Connected's contact in the pack", () => {
		const ability = doc("classes/explorer").system.abilities.find((entry) => entry.name === "Connected");
		expect(ability.rules.find((rule) => rule.contact)?.contact.fee).toBe(100);
	});
});

describe("Seize the Moment (p84)", () => {
	it("is declared at the beginning of a round, before anyone has acted", () => {
		const spec = { die: 6, count: 2, lasts: "scene", team: true, flip: true };
		expect(bonusDiceRefusal(spec, { combat: true, acted: false })).toBe("");
		expect(bonusDiceRefusal(spec, { combat: true, acted: true })).toBe("lateInRound");
		expect(bonusDiceRefusal({ ...spec, flip: false }, { combat: true, acted: true })).toBe("");
	});
});

describe("Tac-Squad Basics (p177)", () => {
	const rules = rulesOf(["tac-squad-basics"]);
	const coercion = { skill: "intimidate", check: "coercion", odds: 2 };

	it("offers an Intimidate/Coercion check as a half action, sharing the round's use with the free Threaten", () => {
		const offered = ruleEffects(rules, "check", coercion).offered;
		expect(offered).toHaveLength(1);
		const ticked = ruleEffects(rules, "check", coercion, { ticked: new Set([offered[0].ref]) });
		expect(ticked.effects.checkTimeHalf).toBe(true);
		const threaten = rules.find((rule) => rule.key === "actionTime");
		expect(ticked.applied.map(useKey)).toEqual([useKey(threaten)]);
		expect(ruleEffects(rules, "check", { ...coercion, check: "interrogation" }).offered).toEqual([]);
	});

	it("makes a full action or longer a half action, and keeps a shorter time", () => {
		expect(halfCheckTime({ count: 1, unit: "full", multiplier: 1 }, true)).toEqual({ count: 1, unit: "half", multiplier: 1, half: true });
		expect(halfCheckTime({ count: 2, unit: "minute", multiplier: 1 }, true)).toEqual({ count: 1, unit: "half", multiplier: 1, half: true });
		expect(halfCheckTime({ count: 1, unit: "half", multiplier: 1 }, true)).toEqual({ count: 1, unit: "half", multiplier: 1 });
		expect(halfCheckTime({ count: 1, unit: "full", multiplier: 1 }, false)).toEqual({ count: 1, unit: "full", multiplier: 1 });
		expect(halfCheckTime({ count: null, unit: "minute", multiplier: 2 }, true)).toEqual({ count: null, unit: "minute", multiplier: 2 });
	});
});
