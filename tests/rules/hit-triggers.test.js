import { describe, expect, it } from "vitest";
import {
	BACKHAND, STONE_COLD, atemiLoss, backhandAgainst, cheapShotAdds, cheapShotRefusal, cheapShotTotal, dropBonus, droppedBy, overrunLeft,
	secondHitCard, sumAdds, teamMarkBonus, undermineHold, vengeanceWeapon, withBackhand, withTeamMark, withUnarmedHit, withVengeance
} from "../../module/rules/hit-triggers.js";
import { conditionCosts, conditionModifiers } from "../../module/rules/conditions.js";
import { featCountByTree, reactionTriggered, ruleEffects } from "../../module/rules/feat-rules.js";
import { ruleProblems } from "../../module/rules/rule-problems.js";
import { turnStartReset } from "../../module/rules/initiative.js";
import { rulesOf } from "./feats/feat-data.js";

describe("a Black Cat's curse (p191, p193)", () => {
	it("adds its error range, and with Tough Luck its threat cost, to every check and attack", () => {
		expect(conditionCosts(null)).toEqual({ error: 0, threatCost: 0 });
		expect(conditionCosts({ error: 2 })).toEqual({ error: 2, threatCost: 0 });
		expect(conditionCosts({ error: 2, threatCost: 1 })).toEqual({ error: 2, threatCost: 1 });
	});
});

describe("drops (p205, p207, p334)", () => {
	it("a special character drops when their wounds go from above 0 to 0 or less", () => {
		expect(droppedBy({ kind: "special", before: { wounds: 3 }, after: { wounds: 0 } })).toBe(true);
		expect(droppedBy({ kind: "special", before: { wounds: 3 }, after: { wounds: -4 } })).toBe(true);
		expect(droppedBy({ kind: "special", before: { wounds: 3 }, after: { wounds: 1 } })).toBe(false);
		// Already down: a second hit doesn't drop them again.
		expect(droppedBy({ kind: "special", before: { wounds: 0 }, after: { wounds: -3 } })).toBe(false);
	});

	it("a standard character, who has no wound points, drops when knocked out or killed", () => {
		expect(droppedBy({ kind: "standard", before: { statuses: [] }, after: { statuses: ["unconscious"] } })).toBe(true);
		expect(droppedBy({ kind: "standard", before: { statuses: ["prone"] }, after: { statuses: ["prone", "dead"] } })).toBe(true);
		expect(droppedBy({ kind: "standard", before: { statuses: ["unconscious"] }, after: { statuses: ["dead"] } })).toBe(false);
		expect(droppedBy({ kind: "standard", before: { statuses: [] }, after: { statuses: ["sprawled"] } })).toBe(false);
		expect(droppedBy({ kind: "item", before: {}, after: {} })).toBe(false);
	});
});

describe("Stone Cold and Backhand (p68, p207)", () => {
	it("Stone Cold gives +1 a drop this combat, at most +4", () => {
		expect(STONE_COLD).toEqual({ per: 1, max: 4 });
		expect([0, 1, 3, 4, 7].map((drops) => dropBonus(drops))).toEqual([0, 1, 3, 4, 4]);
		expect(dropBonus(5, 2)).toBe(2);
	});

	it("Backhand's +4 morale lasts 1 minute against one opponent", () => {
		expect(BACKHAND).toEqual({ value: 4, seconds: 60 });
		const held = withBackhand([], "a", 100);
		expect(held).toEqual([{ opponent: "a", until: 160 }]);
		expect(backhandAgainst(held, "a", 159)).toBe(true);
		expect(backhandAgainst(held, "a", 160)).toBe(false);
		expect(backhandAgainst(held, "b", 120)).toBe(false);
		// Another hit on the same opponent starts the minute again; ones run out drop away.
		expect(withBackhand([...held, { opponent: "b", until: 90 }], "a", 130)).toEqual([{ opponent: "a", until: 190 }]);
	});
});

describe("Overrun (p46)", () => {
	it("counts the team's final attacks against the Scout's class level", () => {
		expect(overrunLeft(0, 14)).toBe(14);
		expect(overrunLeft(13, 14)).toBe(1);
		expect(overrunLeft(15, 14)).toBe(0);
	});
});

describe("Autofire Mastery's mark (p182)", () => {
	it("is once a round per opponent", () => {
		const first = withTeamMark([], { source: "c1", opponent: "a", value: 2, round: 3 });
		expect(first).toHaveLength(1);
		expect(withTeamMark(first, { source: "c2", opponent: "a", value: 2, round: 3 })).toBe(null);
		expect(withTeamMark(first, { source: "c3", opponent: "b", value: 2, round: 3 })).toHaveLength(2);
		// A new round's mark on the same opponent stands in for the old one.
		expect(withTeamMark(first, { source: "c4", opponent: "a", value: 2, round: 4 })).toEqual([{ source: "c4", opponent: "a", value: 2, round: 4 }]);
	});

	it("gives teammates the best mark on the target; marks don't add up", () => {
		expect(teamMarkBonus([[{ opponent: "a", value: 2 }], [{ opponent: "a", value: 2 }, { opponent: "b", value: 2 }]], "a")).toBe(2);
		expect(teamMarkBonus([[{ opponent: "b", value: 2 }]], "a")).toBe(0);
		expect(teamMarkBonus([], "a")).toBe(0);
	});

	it("lasts 1 full round: until the marker's count comes round again", () => {
		const record = { counted: false, readyRound: null, anticipated: [], refreshRound: null, refreshSpoiled: false };
		const marks = [{ source: "c1", opponent: "a", value: 2, round: 3 }];
		expect(turnStartReset({ ...record, teamMarks: marks }, 4).fields.teamMarks).toEqual([]);
		expect(turnStartReset({ ...record, teamMarks: marks }, 3).fields).not.toHaveProperty("teamMarks");
	});
});

describe("Brawling Supremacy's second hit (p187)", () => {
	it("is the second non-final unarmed hit on one opponent this round", () => {
		let hits = withUnarmedHit([], { card: "c1", opponent: "a", round: 2 }, true);
		expect(secondHitCard(hits, "a", 2)).toBe(null);
		hits = withUnarmedHit(hits, { card: "c2", opponent: "b", round: 2 }, true);
		expect(secondHitCard(hits, "a", 2)).toBe(null);
		hits = withUnarmedHit(hits, { card: "c3", opponent: "a", round: 2 }, true);
		expect(secondHitCard(hits, "a", 2)).toBe("c3");
		// A third hit gives no more: the book gives 1 final attack.
		hits = withUnarmedHit(hits, { card: "c4", opponent: "a", round: 2 }, true);
		expect(secondHitCard(hits, "a", 2)).toBe("c3");
		// A boost that turns the first into a miss makes the next one the second.
		hits = withUnarmedHit(hits, { card: "c1", opponent: "a", round: 2 }, false);
		expect(secondHitCard(hits, "a", 2)).toBe("c4");
		// A new round starts the count again.
		expect(withUnarmedHit(hits, { card: "c5", opponent: "a", round: 3 }, true)).toEqual([{ card: "c5", opponent: "a", round: 3 }]);
	});

	it("is a reaction trigger read from the card", () => {
		expect(reactionTriggered({ trigger: "secondHit" }, { success: true }, 15, { secondHit: true })).toBe(true);
		expect(reactionTriggered({ trigger: "secondHit" }, { success: true }, 15, { secondHit: false })).toBe(false);
		expect(reactionTriggered({ trigger: "secondHit" }, { success: false }, 15, { secondHit: true })).toBe(false);
	});
});

describe("Gun-Fu's vengeance (p86)", () => {
	it("needs an unarmed strike or a handgun", () => {
		expect(vengeanceWeapon({ kind: "unarmed" })).toBe(true);
		expect(vengeanceWeapon({ kind: "firearm", proficiency: "handgun" })).toBe(true);
		expect(vengeanceWeapon({ kind: "firearm", proficiency: "rifle" })).toBe(false);
		expect(vengeanceWeapon(null)).toBe(false);
	});

	it("keeps each opponent's latest hit, and 0 clears it", () => {
		const held = withVengeance(withVengeance([], "a", 7), "b", 3);
		expect(withVengeance(held, "a", 12)).toEqual([{ opponent: "b", amount: 3 }, { opponent: "a", amount: 12 }]);
		expect(withVengeance(held, "a", 0)).toEqual([{ opponent: "b", amount: 3 }]);
	});
});

describe("Cheap Shot's add-ons (p190, p196, p357)", () => {
	it("Submission Basics doubles the penalty and Crippling Strike adds −1 or −5 ft., undoubled", () => {
		expect(cheapShotAdds("dex")).toBe(null);
		expect(cheapShotAdds("dex", { doubled: true })).toEqual({ skillAttributes: { dex: -2 }, attackAttributes: { dex: -2 } });
		expect(cheapShotAdds("dex", { crippling: true })).toEqual({ skillAttributes: { dex: -1 }, attackAttributes: { dex: -1 } });
		expect(cheapShotAdds("dex", { doubled: true, crippling: true })).toEqual({ skillAttributes: { dex: -3 }, attackAttributes: { dex: -3 } });
		expect(cheapShotAdds("speed", { doubled: true, crippling: true })).toEqual({ speed: -15 });
	});

	it("adds to the status's own numbers", () => {
		const plain = conditionModifiers(["cheapShotDex"]);
		const doubled = conditionModifiers(["cheapShotDex"], [cheapShotAdds("dex", { doubled: true })]);
		expect(plain.skillAttributes.dex).toBe(-2);
		expect(doubled.skillAttributes.dex).toBe(-4);
		expect(doubled.attackAttributes.dex).toBe(-4);
		expect(conditionModifiers(["cheapShotSpeed"], [cheapShotAdds("speed", { crippling: true })]).speed).toBe(-15);
	});

	it("lands once a scene, or once a weakness with Submission Supremacy", () => {
		expect(cheapShotRefusal([], "dex", false)).toBe(null);
		expect(cheapShotRefusal(["dex"], "str", false)).toBe("already");
		expect(cheapShotRefusal(["dex"], "str", true)).toBe(null);
		expect(cheapShotRefusal(["dex"], "dex", true)).toBe("sameWeakness");
	});

	it("a Cheap Shot's whole penalty is its weakness's own and what the feats add (p190, p196, p357)", () => {
		expect(cheapShotTotal("dex", null)).toBe(-2);
		expect(cheapShotTotal("dex", cheapShotAdds("dex", { doubled: true, crippling: true }))).toBe(-5);
		expect(cheapShotTotal("speed", null)).toBe(-10);
		expect(cheapShotTotal("speed", cheapShotAdds("speed", { doubled: true }))).toBe(-20);
	});

	it("the feats give the effects on a Cheap Shot", () => {
		const context = (extra) => ({ trick: "cheapShot", weapon: { kind: "unarmed" }, target: { vulnerable: true }, ...extra });
		const basics = ruleEffects(rulesOf(["submission-basics"]), "attack", context()).effects;
		expect(basics.cheapShotDouble).toBe(true);
		expect(ruleEffects(rulesOf(["submission-basics"]), "attack", context({ weapon: { kind: "melee" } })).effects.cheapShotDouble).toBeUndefined();
		expect(ruleEffects(rulesOf(["submission-supremacy"]), "attack", context()).effects.cheapShotRepeat).toBe(true);
		expect(ruleEffects(rulesOf(["crippling-strike"]), "attack", context()).effects.cheapShotCrippling).toBe(true);
	});
});

describe("Undermine (p207)", () => {
	it("costs the Cha modifier with Initiative and skills for 1 round per Style feat", () => {
		expect(undermineHold({ chaMod: 3, styleFeats: 2 })).toEqual({ rounds: 2, adds: { initiative: -3, skill: -3 } });
		// No penalty with no Cha bonus, but the dice are still barred.
		expect(undermineHold({ chaMod: -1, styleFeats: 1 })).toEqual({ rounds: 1, adds: null });
	});

	it("the undermined status bars action dice", () => {
		const mods = conditionModifiers(["undermined"], [{ initiative: -3, skill: -3 }]);
		expect(mods.noDice).toBe(true);
		expect(mods.initiative).toBe(-3);
		expect(mods.skill).toBe(-3);
		expect(conditionModifiers([]).noDice).toBe(false);
	});
});

describe("Atemi (p190)", () => {
	it("takes 1 point, never below half the score before any Atemi, rounded up", () => {
		expect(atemiLoss({ score: 14 })).toBe(1);
		// 9 → floor 5: from 6 (one taken) to 5 is allowed, from 5 no further.
		expect(atemiLoss({ score: 6, already: 3 })).toBe(1);
		expect(atemiLoss({ score: 5, already: 4 })).toBe(0);
		expect(atemiLoss({ score: 1 })).toBe(0);
	});

	it("adds up on the status", () => {
		expect(sumAdds({ attributes: { str: -1 } }, { attributes: { str: -1, dex: -1 } })).toEqual({ attributes: { str: -2, dex: -1 } });
		expect(sumAdds(null, { attributes: { wis: -1 } })).toEqual({ attributes: { wis: -1 } });
		expect(conditionModifiers(["atemi"], [{ attributes: { str: -2 } }]).attributes.str).toBe(-2);
	});
});

describe("the packs' M65 rules", () => {
	it("are well formed", () => {
		const rules = rulesOf([
			"stone-cold", "martial-arts", "berserker-mastery", "crippling-strike", "submission-basics", "submission-supremacy", "autofire-mastery",
			"brawling-supremacy", "undermine", "vital-points-basics"
		]);
		expect(rules.flatMap((rule) => ruleProblems(rule))).toEqual([]);
	});

	it("Stone Cold, Martial Arts and a Berserker Mastery rage count as armed for Intimidate", () => {
		expect(ruleEffects(rulesOf(["stone-cold"]), "actor", {}).effects).toMatchObject({ armedIntimidate: true, dropIntimidate: 4 });
		expect(ruleEffects(rulesOf(["martial-arts"]), "actor", {}).effects.armedIntimidate).toBe(true);
		const rage = rulesOf(["berserker-mastery"]);
		expect(ruleEffects(rage, "actor", { statuses: ["enraged"], marks: ["berserk"] }).effects.armedIntimidate).toBe(true);
		expect(ruleEffects(rage, "actor", { statuses: [], marks: [] }).effects.armedIntimidate).toBeUndefined();
	});

	it("Autofire Mastery marks only with a ranged attack", () => {
		const rules = rulesOf(["autofire-mastery"]);
		expect(ruleEffects(rules, "attack", { weapon: { ranged: true } }).effects.teamMark).toBe(2);
		expect(ruleEffects(rules, "attack", { weapon: { ranged: false } }).effects.teamMark).toBeUndefined();
	});

	it("Undermine rides on a Taunt's outcome, for 1 round per Style feat (p207)", () => {
		const rules = rulesOf(["undermine"], { context: { featCount: featCountByTree([{ tree: "style" }, { tree: "style" }, { tree: "chance" }]) } });
		expect(ruleEffects(rules, "maneuver", { action: "taunt" }).effects.tauntUndermine).toBe(2);
		expect(undermineHold({ chaMod: 3, styleFeats: ruleEffects(rules, "maneuver", { action: "taunt" }).effects.tauntUndermine }).rounds).toBe(2);
	});
});
