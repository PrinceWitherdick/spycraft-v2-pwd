import { describe, expect, it } from "vitest";
import {
	OPPOSED_BY,
	RETRY_ERROR,
	SOCIAL_CHECKS,
	bribeDc,
	bribeMinimum,
	bribeMultiplier,
	bribeTime,
	crowdRow,
	deceptionModifiers,
	endedHolds,
	releaseEndedHolds,
	harassmentFloor,
	harassmentStress,
	HARASSMENT_HOLD_SECONDS,
	limitShift,
	milderMorale,
	moraleDc,
	moraleEffect,
	moraleGroup,
	rallyDc,
	rallyEffect,
	releaseHolds,
	requestModifiers,
	requestTargetsRow,
	socialEffect,
	worsenMorale
} from "../../module/rules/social.js";

describe("crowds (Table 2.7, p104)", () => {
	it("isn't a crowd below 10", () => {
		expect(crowdRow(9)).toBeNull();
	});

	it("reads each row's bonus, error range and minimum bribe", () => {
		expect(crowdRow(10)).toMatchObject({ rating: 1, bonus: 5, error: 0, bribe: 500 });
		expect(crowdRow(50)).toMatchObject({ rating: 2, bonus: 10, error: 0, bribe: 1500 });
		expect(crowdRow(51)).toMatchObject({ rating: 3, bonus: 15, error: 1 });
		expect(crowdRow(5000)).toMatchObject({ rating: 6, bonus: 30, error: 2, bribe: 50000 });
		expect(crowdRow(1e7)).toMatchObject({ rating: 10, bonus: 50, error: 3, bribe: 10000000 });
	});
});

describe("a bribe's time (p123, p165)", () => {
	it("adds a Streetwise Bribe's full action for each 5 off its DC (p165)", () => {
		expect(bribeTime({ skill: "streetwise", cut: 0 })).toEqual({ count: 1, unit: "full" });
		expect(bribeTime({ skill: "streetwise", cut: 5 })).toEqual({ count: 2, unit: "full" });
		expect(bribeTime({ skill: "streetwise", cut: 25 })).toEqual({ count: 6, unit: "full" });
		// With the offer's cut read by bribeDc: three further minimums.
		expect(bribeTime({ skill: "streetwise", cut: bribeDc({ dc: 20, offer: 200, minimum: 50 }).cut }).count).toBe(4);
	});

	it("keeps a Bureaucracy Bribe at 1 full action, its DC cut by money alone (p123)", () => {
		expect(bribeTime({ skill: "bureaucracy", cut: 0 })).toEqual({ count: 1, unit: "full" });
		expect(bribeTime({ skill: "bureaucracy", cut: 25 })).toEqual({ count: 1, unit: "full" });
	});
});

describe("bribes (p123–124)", () => {
	it("prices each kind of target", () => {
		expect(bribeMinimum({ special: true, wealth: 3 })).toBe(750);
		expect(bribeMinimum({ special: true, wealth: 0 })).toBe(100);
		expect(bribeMinimum({ careerLevel: 4 })).toBe(200);
		expect(bribeMinimum({ careerLevel: 4, count: 3 })).toBe(600);
		expect(bribeMinimum({ crowd: 50, careerLevel: 2 })).toBe(3000);
	});

	it("multiplies the minimum after a failure", () => {
		expect(bribeMinimum({ careerLevel: 1 }, 5)).toBe(250);
	});

	it("cuts the DC by 5 for each further minimum, at most 25", () => {
		// The book's first example: $100 × Career Level cuts 5, $300 × cuts 25.
		expect(bribeDc({ dc: 20, offer: 50, minimum: 50 })).toEqual({ dc: 30, cut: 0, short: false });
		expect(bribeDc({ dc: 20, offer: 100, minimum: 50 })).toEqual({ dc: 25, cut: 5, short: false });
		expect(bribeDc({ dc: 20, offer: 300, minimum: 50 })).toEqual({ dc: 5, cut: 25, short: false });
		expect(bribeDc({ dc: 20, offer: 5000, minimum: 50 }).cut).toBe(25);
	});

	it("fails an offer under the minimum", () => {
		expect(bribeDc({ dc: 20, offer: 40, minimum: 50 }).short).toBe(true);
	});

	it("keeps the worst multiplier until a bribe succeeds", () => {
		expect(bribeMultiplier("failure")).toBe(5);
		expect(bribeMultiplier("error", 5)).toBe(20);
		expect(bribeMultiplier("failure", 20)).toBe(20);
		expect(bribeMultiplier("criticalFailure")).toBe(50);
		expect(bribeMultiplier("success", 50)).toBe(1);
	});

	it("costs an honorable target's goodwill on a failure", () => {
		expect(socialEffect("bribe", "failure", { honorable: true }).shifts).toEqual([{ steps: -1, lasts: "mission", endsOn: "succeed" }]);
		expect(socialEffect("bribe", "criticalFailure", { honorable: true }).shifts).toEqual([{ steps: -1, lasts: null }]);
		expect(socialEffect("bribe", "failure").shifts).toEqual([]);
	});
});

describe("Tables 2.26 and 2.31 (p123, p135)", () => {
	it("adds a deception's rows for each side", () => {
		expect(deceptionModifiers({})).toEqual({ roller: { modifier: 0, error: 0 }, target: { modifier: 0, error: 0 } });
		expect(deceptionModifiers({ benefit: "none", risk: "deadly", nature: "trustworthy" })).toEqual({
			roller: { modifier: -16, error: 6 }, target: { modifier: -6, error: 2 }
		});
	});

	it("finds the row for the number of targets", () => {
		expect(requestTargetsRow(1, 0)).toBe(0);
		expect(requestTargetsRow(2, 0)).toBe(1);
		expect(requestTargetsRow(4, 2)).toBe(0);
		expect(requestTargetsRow(5, 2)).toBe(1);
		expect(requestTargetsRow(11, 2)).toBe(4);
	});

	it("adds a request's rows, with the time they take", () => {
		const request = requestModifiers({ check: "persuasion", count: 1, chaMod: 2, action: "major", duration: "action" });
		expect(request.roller).toEqual({ modifier: -6, error: 2 });
		expect(request.target).toEqual({ modifier: -2, error: 0 });
		expect(request.time).toEqual({ base: { dice: 1, unit: "fullActions" }, half: false, extra: [{ amount: 5, unit: "fullActions" }] });
		expect(requestModifiers({ check: "persuasion", action: "none" }).time.half).toBe(true);
	});

	it("gives Coercion Size and the weapon, and no time", () => {
		const request = requestModifiers({ check: "coercion", count: 20, action: "extreme", sizeSteps: 1 });
		expect(request.roller.modifier).toBe(-6);
		expect(request.weapon).toBe(true);
		expect(request.time.base).toBeNull();
	});
});

describe("what social checks do (p121–141)", () => {
	it("shifts with a quick or slow Influence check", () => {
		expect(socialEffect("influence", "success").shifts).toEqual([{ steps: 1, lasts: "scene" }]);
		expect(socialEffect("influence", "success", { pace: "slow" }).shifts).toEqual([{ steps: 1, lasts: "mission" }]);
		const critical = socialEffect("influence", "criticalSuccess", { pace: "slow" });
		expect(critical.shifts).toEqual([{ steps: 2, lasts: "mission" }]);
		expect(critical.options[0]).toMatchObject({ dice: 3, payer: "roller", shifts: [{ steps: 1, lasts: null }] });
		expect(socialEffect("influence", "error").range).toEqual({ value: 2, endsOn: "succeed" });
		expect(socialEffect("influence", "criticalFailure").options.map((option) => option.dice)).toEqual([2, 3]);
	});

	it("holds a Deception's critical shifts until the next one goes the other way", () => {
		expect(socialEffect("deception", "criticalSuccess").shifts).toEqual([{ steps: 1, lasts: "scene", endsOn: "fail" }]);
		expect(socialEffect("deception", "criticalFailure").shifts).toEqual([{ steps: -1, lasts: "scene", endsOn: "succeed" }]);
		expect(socialEffect("deception", "threat").range).toEqual({ value: -1, endsOn: "fail" });
	});

	it("worsens a Coercion target whatever happens", () => {
		expect(socialEffect("coercion", "failure").shifts).toEqual([{ steps: -1, lasts: "scene" }]);
		expect(socialEffect("coercion", "success").shifts).toEqual([{ steps: -1, lasts: "scene" }]);
		expect(socialEffect("coercion", "criticalSuccess").shifts).toEqual([{ steps: -2, lasts: null }]);
	});

	it("bars a critical failure for the scene or mission by Table 2.31's modifier", () => {
		expect(socialEffect("persuasion", "criticalFailure", { tableModifier: -6 }).bar).toBe("scene");
		expect(socialEffect("persuasion", "criticalFailure", { tableModifier: -4 }).bar).toBe("mission");
		expect(socialEffect("coercion", "criticalFailure", { tableModifier: -10 }).bar).toBe("scene");
	});

	it("leaves a dominated target worse off once the shift ends", () => {
		expect(socialEffect("domination", "success").shifts).toEqual([{ steps: 1, lasts: "scene", after: -1 }]);
		expect(socialEffect("domination", "success", { pace: "slow" }).shifts).toEqual([{ steps: 1, lasts: "mission", after: -2 }]);
		expect(socialEffect("domination", "failure").shifts).toEqual([{ steps: -1, lasts: "mission" }]);
		// The book's examples: Neutral, then Intrigued until it ends, then Aloof (quick) or Unfriendly (slow).
		expect(releaseHolds("intrigued", [{ steps: 1, after: -1 }])).toBe("aloof");
		expect(releaseHolds("intrigued", [{ steps: 1, after: -2 }])).toBe("unfriendly");
	});

	it("undoes held shifts", () => {
		expect(releaseHolds("friendly", [{ steps: 1 }])).toBe("intrigued");
		expect(releaseHolds("aloof", [{ steps: -1 }])).toBe("neutral");
	});

	it("knows which holds a later check ends", () => {
		const holds = [{ check: "deception", endsOn: "fail" }, { check: "deception", endsOn: "succeed" }, { check: "bribe", endsOn: "succeed" }];
		expect(endedHolds(holds, "deception", false)).toEqual([true, false, false]);
		expect(endedHolds(holds, "bribe", true)).toEqual([false, false, true]);
	});

	it("lets the ended holds go, undoing their shifts", () => {
		const current = { grade: "friendly", holds: [{ check: "sports", endsOn: "fail", steps: 1 }, { check: "sports", endsOn: "succeed", steps: 1 }] };
		expect(releaseEndedHolds(current, "sports", false)).toEqual({
			entry: { grade: "intrigued", holds: [{ check: "sports", endsOn: "succeed", steps: 1 }] }, ended: true
		});
		expect(releaseEndedHolds({ grade: "neutral" }, "sports", true)).toEqual({ entry: { grade: "neutral", holds: [] }, ended: false });
	});

	it("keeps Influence, Domination and Slander within their limits", () => {
		expect(limitShift("influence", "friendly", 2)).toBe(1);
		expect(limitShift("influence", "supportive", 1)).toBe(0);
		expect(limitShift("domination", "intrigued", 2)).toBe(1);
		expect(limitShift("slander", "unfriendly", -2)).toBe(-1);
		expect(limitShift("coercion", "hostile", -2)).toBe(-2);
	});

	it("slanders for the mission", () => {
		expect(socialEffect("slander", "success").shifts).toEqual([{ steps: -1, lasts: "mission" }]);
		expect(socialEffect("slander", "criticalSuccess").shifts).toEqual([{ steps: -2, lasts: "mission" }]);
		expect(socialEffect("slander", "criticalFailure").bar).toBe("mission");
	});
});

describe("Harassment (p140)", () => {
	it("deals stress by the key attribute", () => {
		expect(harassmentStress("success", 2)).toEqual({ formula: "1d6 + 2", least: 1 });
		expect(harassmentStress("criticalSuccess", -1)).toEqual({ formula: "2d6 - 2", least: 3 });
		expect(harassmentStress("failure", 2)).toBeNull();
	});

	it("holds its stress for 3 days after the last check", () => {
		expect(harassmentFloor({ stress: 5, at: 0 }, 100)).toBe(5);
		expect(harassmentFloor({ stress: 5, at: 0 }, HARASSMENT_HOLD_SECONDS)).toBe(0);
		expect(harassmentFloor(null, 0)).toBe(0);
	});
});

describe("Morale (Table 2.38, p149–150)", () => {
	it("adds the trigger, the last effect and the leader", () => {
		expect(moraleDc({ trigger: "outnumbered2" })).toEqual({ dc: 20, error: 1 });
		expect(moraleDc({ trigger: "triumph", recent: "rout", leader: "hostile" })).toEqual({ dc: 65, error: 8 });
		expect(moraleDc({ trigger: "outnumbered", recent: "success", leader: "helpful" })).toEqual({ dc: -10, error: 0 });
		expect(moraleDc({ trigger: "halfDown", recent: "extraction" })).toEqual({ dc: 20, error: 1 });
	});

	it("names the effect by how far the check fell short", () => {
		expect(moraleEffect(1).key).toBe("reservation");
		expect(moraleEffect(6).key).toBe("extraction");
		expect(moraleEffect(15).key).toBe("retreat");
		expect(moraleEffect(16)).toMatchObject({ key: "rout", dice: 2, stress: "2d6" });
		expect(moraleEffect(40).key).toBe("surrender");
	});

	it("groups the mildest effects as a withdrawal", () => {
		expect(moraleGroup("reservation")).toBe("withdrawal");
		expect(moraleGroup("rout")).toBe("rout");
	});

	it("worsens a withdrawal to a retreat", () => {
		expect(worsenMorale("extraction")).toBe("retreat");
		expect(worsenMorale("reservation")).toBe("retreat");
		expect(worsenMorale("rout")).toBe("surrender");
		expect(worsenMorale("surrender")).toBe("surrender");
		expect(milderMorale("surrender", "retreat")).toBe("retreat");
	});
});

describe("Rally (Table 2.49, p171)", () => {
	it("sets the DC from the crowd and its effect", () => {
		expect(rallyDc({ bonus: 10, effect: "extraction" })).toEqual({ dc: 20, error: 0 });
		expect(rallyDc({ bonus: 10, effect: "surrender" })).toEqual({ dc: 40, error: 3 });
	});

	it("cuts the bonus Morale check's DC by half the margin, or all of it on a threat", () => {
		expect(rallyEffect("success", 7)).toEqual({ kind: "bonusCheck", cut: 3 });
		expect(rallyEffect("threat", 7)).toEqual({ kind: "bonusCheck", cut: 7 });
		expect(rallyEffect("success", -1)).toEqual({ kind: "none" });
		expect(rallyEffect("criticalSuccess", 0)).toEqual({ kind: "shrugOff" });
		expect(rallyEffect("criticalFailure", 0)).toEqual({ kind: "worsen" });
	});
});

describe("Endorsement (p146–147)", () => {
	it("moves the first target 1 grade toward the second for the mission, 2 on a critical success", () => {
		expect(socialEffect("endorsement", "success").shifts).toEqual([{ steps: 1, lasts: "mission" }]);
		expect(socialEffect("endorsement", "threat").shifts).toEqual([{ steps: 1, lasts: "mission" }]);
		const critical = socialEffect("endorsement", "criticalSuccess");
		expect(critical.shifts).toEqual([{ steps: 2, lasts: "mission" }]);
		expect(critical.options).toEqual([{ key: "endorsementBond", dice: 3, payer: "roller", shifts: [{ steps: 1, lasts: null }] }]);
		expect(socialEffect("endorsement", "failure").shifts).toEqual([]);
	});

	it("is opposed by Resist Manipulate, raises its retries' error range by 2, and stops at Supportive", () => {
		expect(SOCIAL_CHECKS["networking.endorsement"]).toBe("endorsement");
		expect(OPPOSED_BY.endorsement).toBe("senseMotive.resistManipulate");
		expect(RETRY_ERROR.endorsement).toBe(2);
		expect(limitShift("endorsement", "friendly", 2)).toBe(1);
	});

	it("leaves its threats, errors and critical failure to the lingering results", () => {
		for (const tier of ["threat", "error", "criticalFailure"]) {
			const effect = socialEffect("endorsement", tier);
			expect(effect.range).toBe(null);
			expect(effect.bar).toBe(null);
		}
	});
});
