/**
 * The rules modules that take campaign qualities (p407–410) as an option.
 * Each test compares the same input with and without a quality in play.
 */
import { describe, expect, it } from "vitest";
import { deriveAgent } from "../../module/rules/agent.js";
import { campaignCheck, campaignEffects } from "../../module/rules/campaign-qualities.js";
import { combatProfile } from "../../module/rules/character.js";
import { assembleCheck, canTake, resolveCheck, takeTimeMultiplier } from "../../module/rules/checks.js";
import { assembleAttack } from "../../module/rules/combat.js";
import { massiveDamageSave } from "../../module/rules/damage.js";
import { planSpecialHit, planStandardHit } from "../../module/rules/hits.js";

const operator = {
	name: "Operator", tier: "base", vitalityDie: 10, skillPoints: 6, proficiencies: 2, classSkills: ["notice"],
	table: Array.from({ length: 20 }, (_, index) => ({
		bab: index + 1, fortitude: 1, reflex: 1, will: 1, defense: 1, initiative: 1, wealth: 1, gear: "", abilities: ""
	}))
};

/** A made-up agent at a Career Level, rolling 5 on every later vitality die. */
function agent(level, campaign, extra = {}) {
	return deriveAgent({
		attributes: Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map((key) => [key, { base: 10, bonus: 0 }])),
		advancement: Array.from({ length: level }, () => ({ class: "operator", vitality: 5, attribute: "" })),
		classes: { operator },
		grants: [],
		skills: { bluff: { ranks: 1, misc: 0 } },
		wealth: { lifestyle: 1, possessions: 1, spendingCash: 1 },
		interestsTaken: 0,
		xp: 0,
		campaign,
		...extra
	});
}

describe("deriveAgent with campaign qualities", () => {
	it("changes Table 1.3's progressions", () => {
		const standard = agent(6);
		const fast = agent(6, campaignEffects(["fastFeats", "fastInterests", "fastProficiencies"]));
		expect(standard.allowances.feats.allowed).toBe(3);
		expect(fast.allowances.feats.allowed).toBe(4);
		// Interests come at 2 and 6, or 2 and 5.
		expect(agent(5, campaignEffects(["fastInterests"])).allowances.interests.allowed).toBe(agent(5).allowances.interests.allowed + 1);
		expect(fast.allowances.proficiencies.allowed).toBeGreaterThan(standard.allowances.proficiencies.allowed);
		expect(agent(3, campaignEffects(["fastAttributes"])).levels[2].increase).toBe(true);
	});

	it("halves and doubles the XP each level needs", () => {
		expect(agent(2).nextLevel.xp).toBe(6000);
		expect(agent(2, campaignEffects(["fastGrowth"])).nextLevel).toEqual({ xp: 3000, earned: false });
		expect(agent(2, campaignEffects(["slowGrowth"]), { xp: 12000 }).nextLevel).toEqual({ xp: 12000, earned: true });
	});

	it("changes action dice and adds a Crossroads Title's", () => {
		expect(agent(1).actionDice).toMatchObject({ count: 3, die: 4, explode: "max" });
		expect(agent(1, campaignEffects(["spirited"])).actionDice).toMatchObject({ count: 5, die: 6, explode: "both" });
		expect(agent(1, campaignEffects(["bleak"])).actionDice).toMatchObject({ count: 1, explode: "none" });
		expect(agent(1, undefined, { crossroads: "hardened" }).actionDice.count).toBe(5);
	});

	it("puts worn gear's scores in place of the agent's own (a diving hardsuit's joints, p286)", () => {
		const suit = { id: "suit", type: "armor", name: "Diving hardsuit", worn: true,
			rules: [{ id: "joints", kind: "effect", key: "attributeSet", value: { str: 16, dex: 8 } }] };
		const worn = agent(1, undefined, { gearItems: [suit] });
		expect(worn.attributes.str.value).toBe(16);
		expect(worn.attributes.dex.value).toBe(8);
		expect(worn.attributes.con.value).toBe(10);
		expect(agent(1, undefined, { gearItems: [{ ...suit, worn: false, carried: false }] }).attributes.str.value).toBe(10);
	});

	it("hears in Wis × 30 ft. increments with a parabolic microphone in hand, not stowed (p279)", () => {
		const mic = { id: "mic", type: "gear", name: "Microphone, parabolic", carried: true, ready: "stowed",
			rules: [{ id: "hearing", kind: "effect", key: "senseHearingPerWis", value: 30, drawn: true }] };
		expect(agent(1, undefined, { gearItems: [mic] }).senses.hearing).toBe(0);
		expect(agent(1, undefined, { gearItems: [{ ...mic, ready: "drawn" }] }).senses.hearing).toBe(300);
	});

	it("sees in Wis × 100 ft. increments with field glasses set up, not stowed (Table 4.15, p236, p288; M145)", () => {
		const glasses = { id: "glasses", type: "gear", name: "Field glasses", carried: true, ready: "stowed",
			rules: [{ id: "vision", kind: "effect", key: "senseVisionPerWis", value: 100, drawn: true }] };
		expect(agent(1, undefined, { gearItems: [glasses] }).senses.vision).toBe(0);
		expect(agent(1, undefined, { gearItems: [{ ...glasses, ready: "drawn" }] }).senses.vision).toBe(1000);
	});

	it("leaves the abilities that count starting action dice alone (p31, p408)", () => {
		const origins = [{ id: "t", name: "Persistent", rules: [{ id: "retry", kind: "effect", key: "freeRetry", value: true, when: { retry: true },
			text: "Retry", uses: { per: "session", max: "@startingDice" } }] }];
		const uses = (campaign, extra = {}) => agent(1, campaign, { origins, ...extra }).rules.find((rule) => rule.id === "retry").uses.max;
		expect(uses(undefined)).toBe(3);
		expect(uses(campaignEffects(["spirited"]))).toBe(3);
		expect(uses(campaignEffects(["bleak"]))).toBe(3);
		// A character option, as a Crossroads Title is, does change them.
		expect(uses(undefined, { crossroads: "hardened" })).toBe(5);
		expect(agent(1, undefined, { crossroads: "crafty" }).crossroadsXp).toBe(0.1);
	});

	it("gives fragile characters little vitality after Level 1", () => {
		// d10: 10 at Level 1, then 5 + 0 a level, or 3 under fragile.
		expect(agent(3).vitality.max).toBe(20);
		expect(agent(3, campaignEffects(["fragile"])).vitality.max).toBe(16);
	});

	it("reads the other character qualities", () => {
		const small = agent(1, campaignEffects(["smallScreen", "jackOfAllTrades", "soap", "bigBudget"]));
		expect(small.pointBuy.budget).toBe(32);
		expect(small.skills.bluff.classSkill).toBe(true);
		expect(small.allowances.subplots).toBe(2);
		expect(small.wealth.total).toBe(agent(1).wealth.total + 4);
		const freelance = agent(1, campaignEffects(["freelance"]), { allegiance: "faction" });
		expect(freelance.warnings.map((entry) => entry.key)).toContain("spycraft.warnings.allegianceCampaign");
	});
});

describe("checks with campaign qualities", () => {
	const skill = { ranks: 2, resultCap: 20 };

	it("lifts caps, makes checks active and halves penalties under omni-competent", () => {
		const choices = campaignCheck(campaignEffects(["omniCompetent"]), { skill: "bluff", attribute: "cha", scores: {} }).choices;
		const check = assembleCheck({ skill, attributeMod: 0, choices: { mode: "secret", unnamed: -5, gear: -1, campaign: choices } });
		expect(check).toMatchObject({ mode: "active", cap: null, bonus: 2 - 2 - 1 });
	});

	it("widens errors on the lowest attribute and on Medicine", () => {
		const scores = { str: 8, dex: 12, con: 10, int: 10, wis: 10, cha: 14 };
		expect(campaignCheck(campaignEffects(["comedyOfErrors"]), { skill: "athletics", attribute: "str", scores }).errorIncrease).toBe(2);
		expect(campaignCheck(campaignEffects(["comedyOfErrors"]), { skill: "bluff", attribute: "cha", scores }).errorIncrease).toBe(0);
		expect(campaignCheck(campaignEffects(["gritty"]), { skill: "medicine", attribute: "wis", scores }).errorIncrease).toBe(2);
	});

	it("limits the dice on an error under comedy of errors", () => {
		expect(campaignCheck(campaignEffects(["comedyOfErrors"]), { skill: "bluff", attribute: "cha", scores: {} }).errorLimit).toBe(2);
		expect(campaignCheck(campaignEffects([]), { skill: "bluff", attribute: "cha", scores: {} }).errorLimit).toBeNull();
	});

	it("moves the Triumph", () => {
		const roll = { natural: 15, bonus: 50, cap: null, threat: 20, error: 1, dc: 20 };
		expect(resolveCheck(roll).triumph).toBe(false);
		expect(resolveCheck({ ...roll, triumphAt: 60 }).triumph).toBe(true);
	});

	it("forbids taking 10 under tense, and slows it under comedy of errors", () => {
		expect(canTake({ take: 10, allowed: true, error: 1, noTake10: true })).toMatchObject({ allowed: false, reason: "campaign" });
		expect(canTake({ take: 20, allowed: true, error: 1, noTake10: true }).allowed).toBe(true);
		expect(takeTimeMultiplier(10, false, 4)).toBe(4);
	});
});

describe("combat with campaign qualities", () => {
	it("adds subtle's penalty and violent's threat range to attacks", () => {
		const basics = { trained: true, penalty: -4 };
		const attack = assembleAttack({ base: 3, attributeMod: 1, basics, kind: "firearm", options: { campaign: -1, threatIncrease: 2 } });
		expect(attack.bonus).toBe(3);
		expect(attack.threat).toBe(18);
	});

	it("moves the massive damage save", () => {
		expect(massiveDamageSave(30)).toMatchObject({ severe: false });
		expect(massiveDamageSave(30, 0, campaignEffects(["bulletproof"]).massiveDamage)).toBeNull();
		expect(massiveDamageSave(30, 0, campaignEffects(["gritty"]).massiveDamage)).toMatchObject({ severe: true });
	});

	it("halves and doubles stress", async () => {
		const target = (stressScale) => ({
			statuses: [], combat: combatProfile(), scores: { con: 12, wis: 12 }, vitality: 30, wounds: 12, woundsMax: 12,
			stress: 0, subdual: 0, injuries: [], stressScale
		});
		const roll = () => ({ roll: () => 3, random: () => 0 });
		expect((await planSpecialHit(target(1), { amounts: [6], types: ["stress"] }, roll())).update.stress).toBe(6);
		expect((await planSpecialHit(target(0.5), { amounts: [6], types: ["stress"] }, roll())).update.stress).toBe(3);
		// An explosion's share of stress and its 1d4 are doubled together.
		const blast = async (scale) => (await planSpecialHit(target(scale), { amounts: [8], types: ["explosive"] }, roll())).update.stress;
		expect(await blast(2)).toBe(2 * await blast(1));
		// A standard NPC's Damage save counts the stress doubled.
		const standard = await planStandardHit({ ...target(2), damageSave: 0, sceneDamage: 0, toughUsed: 0 }, { amounts: [4], types: ["stress"] }, roll());
		expect(standard.lines[0].data.amount).toBe(8);
	});
});
