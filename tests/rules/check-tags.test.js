import { describe, expect, it } from "vitest";
import { allowedActions, cardOutcome, changeCard, flatFootedDue } from "../../module/rules/check-card.js";
import {
	HANDS_ON_PENALTY,
	LANGUAGE_CAP,
	LINGERING_BARS,
	LINGERING_GROUPS,
	lingeringEffects,
	lingeringGroupOf,
	mediationBarPeriod,
	movedPast
} from "../../module/rules/check-tags.js";
import { CHECKS } from "../../module/rules/checks-table.js";

/** A card for an active check against DC 15. */
const card = (state = {}) => ({
	natural: 12, bonus: 0, cap: 30, threat: 20, error: 1, dc: 15, take: 0, mode: "active",
	boostable: true, threatCost: 1, boosts: [], threatDice: 0, errorDice: 0, ...state
});

const gm = { isGM: true, ownsRoller: false, hasOpponent: false, seesCard: true };
const owner = { isGM: false, ownsRoller: true, hasOpponent: false, seesCard: true };

describe("skill tags (p103)", () => {
	it("Hands-On is −4 with one hand, Language −20 to the result cap", () => {
		expect(HANDS_ON_PENALTY).toBe(-4);
		expect(LANGUAGE_CAP).toBe(-20);
	});

	it("Flat-Footed leaves a failure, error or critical failure flat-footed, once", () => {
		const failed = card({ natural: 10, flatFootedTag: true });
		expect(flatFootedDue(failed, cardOutcome(failed))).toBe(true);
		const passed = card({ natural: 18, flatFootedTag: true });
		expect(flatFootedDue(passed, cardOutcome(passed))).toBe(false);
		// An error counts before the GC sets the DC.
		const erred = card({ natural: 1, dc: null, flatFootedTag: true });
		expect(cardOutcome(erred).success).toBe(null);
		expect(flatFootedDue(erred, cardOutcome(erred))).toBe(true);
		// Only a check made in a fight is marked.
		const untagged = card({ natural: 10 });
		expect(flatFootedDue(untagged, cardOutcome(untagged))).toBe(false);
		const set = changeCard(failed, { type: "flatFooted" });
		expect(set.flatFootedSet).toBe(true);
		expect(changeCard(set, { type: "flatFooted" })).toBeNull();
	});

	it("offers the button to the GC, and to the roller once no error can be activated", () => {
		const failed = card({ natural: 10, flatFootedTag: true });
		expect(allowedActions(cardOutcome(failed), gm, failed)).toContain("flatFooted");
		expect(allowedActions(cardOutcome(failed), owner, failed)).toContain("flatFooted");
		const erred = card({ natural: 1, flatFootedTag: true });
		expect(allowedActions(cardOutcome(erred), owner, erred)).not.toContain("flatFooted");
	});
});

describe("lingering threats and errors (p108–170)", () => {
	it("names only checks in the table", () => {
		const keys = new Set(CHECKS.map((row) => `${row.skill}.${row.key}`));
		for (const group of Object.values(LINGERING_GROUPS)) for (const key of group.checks) expect(keys.has(key)).toBe(true);
		expect(lingeringGroupOf("search.perception")).toBe("alert");
		expect(lingeringGroupOf("acrobatics.jump")).toBe(null);
	});

	it("Balance: a threat's −1 error range lasts to a failure, an error's +5 DC to a success (p108)", () => {
		const balance = LINGERING_GROUPS.balance;
		expect(lingeringEffects(balance, ["threat", "success"])).toMatchObject({ from: ["threat"], error: -1, dc: 0 });
		expect(lingeringEffects(balance, ["threat", "failure"]).from).toEqual([]);
		expect(lingeringEffects(balance, ["error", "failure"])).toMatchObject({ from: ["error"], dc: 5 });
		expect(lingeringEffects(balance, ["error", "success"]).from).toEqual([]);
		// A second threat replaces the first rather than stacking.
		expect(lingeringEffects(balance, ["threat", "threat"]).error).toBe(-1);
	});

	it("Climb: a threat helps the next check only, an error lasts the scene (p116)", () => {
		const climb = LINGERING_GROUPS.climb;
		expect(lingeringEffects(climb, ["threat"]).error).toBe(-1);
		expect(lingeringEffects(climb, ["threat", "success"]).from).toEqual([]);
		expect(lingeringEffects(climb, ["error", "success", "success"]).dc).toBe(5);
	});

	it("Maneuver: a threat for the next check, a critical success until a failure (p110, p117, p128, p169, p170)", () => {
		const maneuver = LINGERING_GROUPS.maneuverVehicle;
		expect(lingeringEffects(maneuver, ["threat", "success"]).from).toEqual([]);
		expect(lingeringEffects(maneuver, ["criticalSuccess", "success"])).toMatchObject({ error: -1 });
		expect(lingeringEffects(maneuver, ["criticalSuccess", "failure"]).from).toEqual([]);
	});

	it("Awareness and Perception share +5 cap and −1 error range, or −5 and +1; a critical failure bars both (p148, p158)", () => {
		const alert = LINGERING_GROUPS.alert;
		expect(lingeringEffects(alert, ["threat"])).toMatchObject({ cap: 5, error: -1 });
		expect(lingeringEffects(alert, ["error"])).toMatchObject({ cap: -5, error: 1 });
		expect(lingeringEffects(alert, ["error", "success"]).from).toEqual([]);
		expect(lingeringEffects(alert, ["criticalFailure"]).barred).toBe(true);
	});

	it("Resist checks: a threat's −2 and a critical failure's −4 and +1 last until one succeeds (p151, p161)", () => {
		const resist = LINGERING_GROUPS.resist;
		expect(lingeringEffects(resist, ["threat"]).error).toBe(-2);
		expect(lingeringEffects(resist, ["criticalFailure", "failure"])).toMatchObject({ modifier: -4, error: 1 });
		expect(lingeringEffects(resist, ["criticalFailure", "success"]).from).toEqual([]);
	});

	it("Authenticate, Examine Media and Research: a critical failure's +3 until a success (p112, p114, p140)", () => {
		for (const name of ["authenticate", "examineMedia", "research"]) {
			expect(lingeringEffects(LINGERING_GROUPS[name], ["criticalFailure", "failure"]).error).toBe(3);
			expect(lingeringEffects(LINGERING_GROUPS[name], ["criticalFailure", "success"]).error).toBe(0);
		}
	});

	it("Canvass Area lasts the mission in its area, and its critical failure bars the area (p139)", () => {
		const canvass = LINGERING_GROUPS.canvassArea;
		expect(canvass).toMatchObject({ scope: "area", period: "mission" });
		expect(lingeringEffects(canvass, ["error"]).error).toBe(2);
		expect(lingeringEffects(canvass, ["criticalFailure"]).barred).toBe(true);
	});

	it("a Mediation critical failure bars the target for the scene at Table 2.36's −4 or less, else the mission (p147)", () => {
		expect(mediationBarPeriod(-4)).toBe("scene");
		expect(mediationBarPeriod(-2)).toBe("mission");
		// Read from the failed card's own Table 2.36 picks.
		const lasts = (row) => LINGERING_BARS.mediation.lasts({ dcTable: { name: "mediation", picks: [{ group: "dispute", row }] } });
		expect(lasts("moderate")).toBe("scene");
		expect(lasts("minor")).toBe("mission");
		expect(LINGERING_BARS.mediation.lasts({})).toBe("mission");
	});
});

describe("a Stealth or Hide threat's edge ends past 30 ft. (p122, p163; M141)", () => {
	const group = LINGERING_GROUPS.stealth;

	it("keeps the threat's +5 cap and −1 error range while the character stays within 30 ft.", () => {
		const effects = lingeringEffects(group, [{ tier: "threat", moved: false }]);
		expect(effects.from).toEqual(["threat"]);
		expect([effects.cap, effects.error]).toEqual([5, -1]);
	});

	it("drops it once they've moved more than 30 ft. from where it was scored", () => {
		expect(movedPast(group.tiers.threat, 35)).toBe(true);
		expect(movedPast(group.tiers.threat, 30)).toBe(false);
		expect(movedPast(group.tiers.threat, null)).toBe(false);
		// An error's penalty has no reach, so moving doesn't end it.
		expect(movedPast(group.tiers.error, 100)).toBe(false);
		expect(lingeringEffects(group, [{ tier: "threat", moved: true }]).from).toEqual([]);
		// An older threat it replaced goes with it, and the success still ends an error.
		expect(lingeringEffects(group, ["threat", { tier: "threat", moved: true }]).from).toEqual([]);
		expect(lingeringEffects(group, ["error", { tier: "threat", moved: true }]).from).toEqual([]);
	});
});
