import { describe, expect, it } from "vitest";
import {
	DECOY_CHECK, DECOY_WAIT, FETCH_TIME, crowdClash, crowdLimit, crowdRound, crowdTargets, decoyWait, followsCrowdOrders
} from "../../module/rules/class-extras.js";

describe("the Switcheroo (Transporter, p85; M147)", () => {
	it("sees through the decoy with Analysis (Wis) at DC 15", () => {
		expect(DECOY_CHECK).toEqual({ skill: "analysis", attribute: "wis", dc: 15 });
	});

	it("waits a minute before the decoy can be seen through", () => {
		expect(DECOY_WAIT).toBe(60);
		expect(decoyWait(1000, 1000)).toBe(60);
		expect(decoyWait(1000, 1042)).toBe(18);
		expect(decoyWait(1000, 1060)).toBe(0);
		expect(decoyWait(1000, 5000)).toBe(0);
	});

	it("takes an hour to fetch the real cargo", () => {
		expect(FETCH_TIME).toBe(3600);
	});
});

describe("Crowd Control (Counter-Terrorist, p71; M147)", () => {
	const civilian = { special: false, nonCombatant: true, perceives: true };

	it("reaches 10 × the Charisma score, not its modifier", () => {
		expect(crowdLimit(14)).toBe(140);
		expect(crowdLimit(0)).toBe(0);
	});

	it("counts a crowd as its members", () => {
		expect(crowdTargets([civilian, { ...civilian, crowd: 30 }], 10)).toEqual({ count: 31, limit: 100, problem: "" });
		expect(crowdTargets([{ ...civilian, crowd: 101 }], 10).problem).toBe("many");
	});

	it("instructs only non-combatant standard NPCs who see or hear the user", () => {
		expect(crowdTargets([], 10).problem).toBe("none");
		expect(crowdTargets([civilian, { ...civilian, special: true }], 10).problem).toBe("special");
		expect(crowdTargets([civilian, { ...civilian, nonCombatant: false }], 10).problem).toBe("combatant");
		expect(crowdTargets([civilian, { ...civilian, perceives: false }], 10).problem).toBe("unaware");
	});

	it("is followed during the round after it's given", () => {
		expect(crowdRound({ combat: "c", round: 3, at: 10 })).toEqual({ combat: "c", round: 4, at: 10 });
		expect(crowdRound({ at: 10 })).toEqual({ combat: null, round: null, at: 10 });
		const held = { by: "a", combat: "c", round: 3 };
		expect(followsCrowdOrders(held, "c", 4)).toBe(true);
		expect(followsCrowdOrders(held, "c", 3)).toBe(false);
		expect(followsCrowdOrders({ ...held, cancelled: true }, "c", 4)).toBe(false);
	});

	it("clashes only with another Counter-Terrorist's instructions given at the same time", () => {
		const one = { by: "a", combat: "c", round: 2 };
		expect(crowdClash(one, { by: "b", combat: "c", round: 2 })).toBe(true);
		expect(crowdClash(one, { by: "a", combat: "c", round: 2 })).toBe(false);
		expect(crowdClash(one, { by: "b", combat: "c", round: 3 })).toBe(false);
		expect(crowdClash(one, { by: "b", combat: "d", round: 2 })).toBe(false);
		expect(crowdClash({ ...one, cancelled: true }, { by: "b", combat: "c", round: 2 })).toBe(false);
		expect(crowdClash({ by: "a", at: 100 }, { by: "b", at: 104 })).toBe(true);
		expect(crowdClash({ by: "a", at: 100 }, { by: "b", at: 110 })).toBe(false);
	});
});
