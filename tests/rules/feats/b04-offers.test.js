/**
 * B4 of the live test's fixes: boxes, tricks and reactions offered where they can't apply
 * (docs/plans/live-test-findings.md). Each rule is read from the packs. Page numbers are PDF pages.
 */
import { describe, expect, it } from "vitest";
import { matchWhen } from "../../../module/rules/feat-conditions.js";
import { roundMoveFact } from "../../../module/rules/areas.js";
import { availableTricks, lentQualities, reactionTriggered, trickDeclines, weaponDescriptor } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { trickWithoutMove } from "../../../module/rules/style-moves.js";
import { rulesOf } from "./feat-data.js";

/** A weapon as an attack's rules read it. */
const weapon = (category, { sub = "", hands = 1, qualities = [] } = {}) => weaponDescriptor({ subCategory: sub, hands }, {
	category, qualityList: qualities.map((code) => ({ code }))
});

const keysFor = (rules, kind, context, action = null) => availableTricks(rules, { kind, action, context }).map((rule) => rule.key).sort();

describe("Melee Combat tricks go with their own weapon (p178–182; F-117)", () => {
	const rules = rulesOf(["axe-basics", "club-basics", "great-sword-basics", "hammer-basics", "knife-basics", "sword-basics", "staff-basics",
		"whip-basics", "fencing-basics", "flail-basics", "polearm-basics", "spear-basics"]);
	it("offers each only for the weapon it names", () => {
		expect(keysFor(rules, "melee", { weapon: weapon("edged", { sub: "KN" }) })).toEqual(["betweenTheRibs"]);
		expect(keysFor(rules, "melee", { weapon: weapon("edged", { sub: "AX" }) })).toEqual(["chop"]);
		expect(keysFor(rules, "melee", { weapon: weapon("edged", { sub: "SW", hands: 2 }) })).toEqual(["hack"]);
		expect(keysFor(rules, "melee", { weapon: weapon("edged", { sub: "SW" }) })).toEqual(["impale"]);
		expect(keysFor(rules, "melee", { weapon: weapon("edged", { sub: "SW", qualities: ["FIN"] }) })).toEqual(["remiss"]);
		expect(keysFor(rules, "melee", { weapon: weapon("exoticBlunt", { sub: "WP" }) })).toEqual(["entwine"]);
	});

	it("offers a trick that fits the weapon with or without the finesse a rule lends it, which may be declined (p180)", () => {
		const finesse = rulesOf(["finesse-basics"]);
		const sword = weapon("edged", { sub: "SW" });
		const lent = lentQualities(finesse, sword);
		expect(lent).toEqual(["FIN"]);
		const lentSword = { ...sword, qualities: [...sword.qualities, ...lent] };
		const offered = (lending) => availableTricks(rules, { kind: "melee", action: null, context: { weapon: lentSword }, lent: lending }).map((rule) => rule.key).sort();
		expect(offered(lent), "Impale without the finesse, Remiss with it").toEqual(["impale", "remiss"]);
		// A sword's own finesse isn't the player's to decline.
		expect(keysFor(rules, "melee", { weapon: weapon("edged", { sub: "SW", qualities: ["FIN"] }) })).toEqual(["remiss"]);
	});

	it("has a trick that fits only without the lent finesse decline it, and no other (Impale, p182)", () => {
		const sword = weapon("edged", { sub: "SW" });
		const lent = lentQualities(rulesOf(["finesse-basics"]), sword);
		const context = { weapon: { ...sword, qualities: [...sword.qualities, ...lent] } };
		const declines = (key) => trickDeclines(rules.find((rule) => rule.key === key), context, lent);
		expect(declines("impale")).toEqual(["FIN"]);
		expect(declines("remiss"), "Remiss fits with the finesse").toEqual([]);
		// Nothing lent, nothing to decline.
		expect(trickDeclines(rules.find((rule) => rule.key === "impale"), { weapon: sword }, [])).toEqual([]);
	});

	it("keeps every trick where nothing is known of the weapon", () => {
		expect(keysFor(rules, "melee", null)).toHaveLength(12);
	});

	it("holds Impale's damage and Fend's move to their weapons too", () => {
		const impale = rules.find((rule) => rule.key === "damagePerMargin");
		expect(impale.when.weapon).toMatchObject({ sub: "SW", hands: 1, noQuality: "FIN" });
		const fend = rules.find((rule) => rule.kind === "reaction" && rule.when?.trick === "fend");
		expect(fend.when.weapon).toMatchObject({ sub: "PA" });
	});
});

describe("Two-Shot Burst only from a firearm (p182; F-107)", () => {
	const rules = rulesOf(["autofire-basics"]);
	it("isn't offered for a hurled weapon or a grenade", () => {
		expect(keysFor(rules, "firearm", { weapon: weapon("servicePistol") })).toEqual(["twoShotBurst"]);
		expect(keysFor(rules, "hurled", { weapon: weapon("hurled", { sub: "KN" }) })).toEqual([]);
		expect(keysFor(rules, "explosive", { weapon: weapon("explosive") })).toEqual([]);
	});

	it("needs a weapon that fires in Single-Shot or Burst mode, as the book's words say", () => {
		const firing = (category, fireModes) => weaponDescriptor({ fireModes }, { category });
		expect(keysFor(rules, "firearm", { weapon: firing("servicePistol", ["S"]) })).toEqual(["twoShotBurst"]);
		expect(keysFor(rules, "firearm", { weapon: firing("saw", ["B", "F"]) })).toEqual(["twoShotBurst"]);
		expect(keysFor(rules, "firearm", { weapon: firing("vehicle", ["F"]) }), "a Gatling's Full Auto only").toEqual([]);
	});
});

describe("Unarmed Combat tricks go with their own action (p186–191; F-148)", () => {
	const rules = rulesOf(["kicking-moves", "kicking-basics", "brawling-moves"]);
	it("offers a kick's trick only with a Kick, and a Trip's never with an attack", () => {
		const standard = keysFor(rules, "unarmed", { weapon: weapon("unarmed") }, "standardAttack");
		expect(standard).not.toContain("guillotineKick");
		expect(standard).not.toContain("sweep");
		expect(keysFor(rules, "unarmed", { weapon: weapon("unarmed") }, "kick")).toContain("guillotineKick");
	});
});

describe("A trick whose move is optional stays in the Trick select (p181, p187, p189–190; F-178)", () => {
	const tricks = rulesOf(["boxing-supremacy", "spear-basics", "rolling-basics", "rolling-moves", "spirit-supremacy"])
		.filter((rule) => rule.kind === "trick" && rule.moveFirst);
	const byKey = Object.fromEntries(tricks.map((rule) => [rule.key, trickWithoutMove(rule)]));
	it("keeps Roll, Leap and Shadow Walk, whose move the book makes optional", () => {
		expect(Object.keys(byKey).sort()).toEqual(["drivingPunch", "leap", "roll", "shadowWalk", "spearCharge"]);
		expect(byKey).toMatchObject({ roll: true, leap: true, shadowWalk: true });
	});
	it("leaves Driving Punch and Spear Charge, which must move toward the target, to their buttons", () => {
		expect(byKey).toMatchObject({ drivingPunch: false, spearCharge: false });
	});
});

describe("Snap Shot and Cleave answer a drop, not any hit (p179, p184; F-113, F-118)", () => {
	it("waits for the attack's damage to knock out or kill the target", () => {
		for (const file of ["snap-shot", "cleave-basics", "cleave-mastery"]) {
			const reaction = rulesOf([file]).find((rule) => rule.kind === "reaction");
			expect(reaction.trigger, file).toBe("drop");
			expect(reactionTriggered(reaction, { success: true }, 15, {}), file).toBe(false);
			expect(reactionTriggered(reaction, { success: true }, 15, { dropped: true }), file).toBe(true);
		}
	});
});

describe("Remiss and Double Twirl never follow an error (p180; F-119)", () => {
	it("answers a plain miss, not one that errs", () => {
		for (const file of ["fencing-basics", "flail-basics"]) {
			const reaction = rulesOf([file]).find((rule) => rule.kind === "reaction");
			expect(reaction.notError, file).toBe(true);
			expect(reactionTriggered(reaction, { success: false }, 15), file).toBe(true);
			expect(reactionTriggered(reaction, { success: false, error: true }, 15), file).toBe(false);
			expect(reactionTriggered(reaction, { success: false, criticalFailure: true }, 15), file).toBe(false);
		}
		expect(reactionTriggered({ trigger: "miss" }, { success: false, error: true }, 15), "a plain miss reaction still answers").toBe(true);
		expect(ruleProblems({ kind: "reaction", trigger: "hit", notError: true, text: "x" })).toContain("notError marks a miss reaction");
	});
});

describe("Bullseye goes with a ranged Standard Attack of 1 shot (p182; F-115)", () => {
	it("takes the tricks that fire no more shots, not a Burst's", () => {
		const [bullseye] = rulesOf(["bullseye"]).filter((rule) => rule.kind === "tradeoff");
		const attack = (trick) => matchWhen(bullseye.when, { action: "standardAttack", trick, weapon: { ranged: true } });
		// Called Shot, Cheap Shot and Bounce add no shots (p356–357).
		for (const trick of ["none", "calledShot", "cheapShot", "bounce"]) expect(attack(trick), trick).toBe(true);
		// A Burst fires 3 (p357), Two-Shot Burst 2 (p182).
		for (const trick of ["burst", "twoShotBurst"]) expect(attack(trick), trick).toBe(false);
		expect(matchWhen(bullseye.when, { action: "autofire", trick: "none", weapon: { ranged: true } })).toBe(false);
	});
});

describe("Mobile Defense and Mobile Offense need the round's move (p177; F-141)", () => {
	it("refuses each before its move in a fight, and asks nothing out of one", () => {
		const [defense] = rulesOf(["mobile-defense"]).filter((rule) => rule.kind === "action");
		const [offense] = rulesOf(["mobile-offense"]).filter((rule) => rule.kind === "action");
		expect(matchWhen(defense.when, { roundMove: "none" })).toBe(false);
		expect(matchWhen(defense.when, { roundMove: "half" })).toBe(true);
		expect(matchWhen(defense.when, { roundMove: "full" })).toBe(true);
		expect(matchWhen(offense.when, { roundMove: "none" })).toBe(false);
		expect(matchWhen(offense.when, { roundMove: "half" })).toBe(true);
		expect(matchWhen(offense.when, { roundMove: "full" }), "a Run isn't a Standard Move").toBe(false);
		expect(matchWhen(offense.when, {})).toBeUndefined();
	});

	it("refuses each after a Withdraw, which is neither a Standard Move nor a Run (p363)", () => {
		const [defense] = rulesOf(["mobile-defense"]).filter((rule) => rule.kind === "action");
		const [offense] = rulesOf(["mobile-offense"]).filter((rule) => rule.kind === "action");
		const withdrew = roundMoveFact({ moveKind: "full", withdrawing: true });
		expect(withdrew).toBe("withdraw");
		expect(matchWhen(defense.when, { roundMove: withdrew })).toBe(false);
		expect(matchWhen(offense.when, { roundMove: withdrew })).toBe(false);
		expect(matchWhen(defense.when, { roundMove: roundMoveFact({ moveKind: "full" }) }), "a Run").toBe(true);
		// A Withdraw taken but not yet moved is no move at all.
		expect(roundMoveFact({ moveKind: "none", withdrawing: true })).toBe("none");
		expect(roundMoveFact({ moveKind: "half" })).toBe("half");
	});
});
