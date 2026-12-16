/**
 * B6 of the live test's fixes: when in a fight something may be done, and how often (docs/plans/live-test-findings.md,
 * module/rules/fight-timing.js). Each rule is read from the packs where it's data. Page numbers are PDF pages.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
	countStartRefusal, firstStandardRound, nextActionOpen, openingRound, overrunMoment, roundUnderWay, staleCard
} from "../../module/rules/fight-timing.js";
import { actionBudget, refundCharge, roundEndReset, spendAction, turnStartReset } from "../../module/rules/initiative.js";
import { synchronizedRefusal } from "../../module/rules/teamwork.js";
import { matchWhen } from "../../module/rules/feat-conditions.js";
import { rulesOf } from "./feats/feat-data.js";

const pack = (path) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../packs/src/${path}.json`, import.meta.url)), "utf8"));
const classRule = (name, id) => pack(`classes/${name}`).system.abilities.flatMap((ability) => ability.rules ?? []).find((rule) => rule.id === id);

describe("the start of the Initiative Count (p178–191; F-111)", () => {
	const at = { started: true, ownTurn: true, round: 3, turnStarted: 3, actions: 0, countActions: 0, taken: [], key: "followUpShot" };

	it("is the character's own count, before anything else they do in it", () => {
		expect(countStartRefusal(at)).toBe("");
		expect(countStartRefusal({ ...at, ownTurn: false })).toBe("notYourTurn");
		expect(countStartRefusal({ ...at, actions: 1 })).toBe("late");
		// Actions taken off the count earlier in the round don't count against its start.
		expect(countStartRefusal({ ...at, actions: 2, countActions: 2 })).toBe("");
	});

	it("is once a count, and a second count-start action may follow the first's final attack (Hail of Fire, p184)", () => {
		expect(countStartRefusal({ ...at, actions: 1, countActions: 1, taken: ["followUpShot"] })).toBe("already");
		expect(countStartRefusal({ ...at, actions: 1, countActions: 1, taken: ["followUpShot"], key: "hailOfFire" })).toBe("");
		expect(countStartRefusal({ ...at, actions: 2, countActions: 1, taken: ["followUpShot"], key: "hailOfFire" })).toBe("late");
	});

	it("leaves anyone free out of a fight, and a count whose start isn't recorded yet", () => {
		expect(countStartRefusal({ ...at, started: false, ownTurn: false })).toBe("");
		expect(countStartRefusal({ ...at, turnStarted: 2, actions: 4 })).toBe("");
	});

	it("marks where the count starts as it comes round", () => {
		const record = { counted: false, readyRound: null, anticipated: [], refreshRound: null, refreshSpoiled: false };
		expect(turnStartReset({ ...record, actions: 2, countActions: 0, countStarts: ["followUpShot"] }, 3).fields)
			.toMatchObject({ countActions: 2, countStarts: [] });
		expect(turnStartReset({ ...record, counted: true, actions: 0, countActions: 0 }, 3).fields).toEqual({});
	});

	it("is what every count-start final attack and its second shot are marked with", () => {
		const keys = ["followUpShot", "hailOfFire", "dartingWeapon", "flashingWeapon", "twoHitCombo", "warriorsGrace", "twoWeapon", "twoWeaponMore"];
		const rules = rulesOf(["follow-up-shot", "hail-of-fire", "darting-weapon", "flashing-weapon", "two-hit-combo", "warrior-s-grace",
			"two-weapon-basics", "two-weapon-mastery"]);
		for (const key of keys) expect(rules.find((rule) => rule.kind === "action" && rule.key === key), key).toMatchObject({ ownCount: true, countStart: true });
		for (const npc of ["assassin", "swordsman"]) {
			const rules = pack(`npcs/${npc}`).items.flatMap((item) => item.system.rules ?? []);
			expect(rules.find((rule) => rule.key === "dartingWeapon" && rule.kind === "action"), npc).toMatchObject({ countStart: true });
		}
	});
});

describe("on your Initiative Count (F-140, F-221)", () => {
	it("holds Trigger-Happy to the Triggerman's own count (p85)", () => {
		expect(classRule("triggerman", "final")).toMatchObject({ key: "triggerHappy", ownCount: true, uses: { per: "round", max: 1 } });
	});

	it("holds Combat Expertise to the holder's count, and its penalty to the +6 the dodge bonus can reach (p174)", () => {
		const [trade] = rulesOf(["combat-expertise"], { context: { bdb: 10 } }).filter((rule) => rule.kind === "action");
		expect(trade).toMatchObject({ ownCount: true, input: { max: 6 } });
		const [low] = rulesOf(["combat-expertise"], { context: { bdb: 4 } }).filter((rule) => rule.kind === "action");
		expect(low.input.max).toBe(4);
	});
});

describe("the start of a round (p39, p72; F-281)", () => {
	it("lasts until anyone in the fight acts", () => {
		expect(roundUnderWay([{ id: "a", spent: 0, actions: 0 }, { id: "b", spent: 0, actions: 0 }])).toBe(false);
		expect(roundUnderWay([{ id: "a", spent: 0, actions: 0 }, { id: "b", spent: 1, actions: 1 }])).toBe(true);
		expect(roundUnderWay([{ id: "a", actions: 1 }])).toBe(true);
		// First Strike's idle characters, their half actions marked spent, haven't acted.
		expect(roundUnderWay([{ id: "a", spent: 2, actions: 0 }], { except: ["a"] })).toBe(false);
	});

	it("is when Synchronized is declared, not only before the Hacker acts", () => {
		expect(synchronizedRefusal({ started: true, spent: 0, actions: 0, late: false })).toBe("");
		expect(synchronizedRefusal({ started: true, spent: 0, actions: 0, late: true })).toBe("spycraft.teamwork.syncLate");
		expect(synchronizedRefusal({ started: true, spent: 1, actions: 1, late: true })).toBe("spycraft.teamwork.syncActed");
	});
});

describe("the surprise round and the first standard round (p71, p46; F-311, F-282)", () => {
	it("counts the round after an opening surprise round as the first standard round", () => {
		expect(firstStandardRound({ surpriseRound: 1 })).toBe(2);
		expect(firstStandardRound({ surpriseRound: null })).toBe(1);
		// A later Ambush's surprise round doesn't move it.
		expect(firstStandardRound({ recorded: 2, surpriseRound: 5 })).toBe(2);
		expect(firstStandardRound({ recorded: 1, surpriseRound: 5 })).toBe(1);
	});

	it("is either of them, and any surprise round", () => {
		expect(openingRound({ round: 1, surprise: true, firstStandard: 2 })).toBe(true);
		expect(openingRound({ round: 2, firstStandard: 2 })).toBe(true);
		expect(openingRound({ round: 3, firstStandard: 2 })).toBe(false);
		expect(openingRound({ round: 1, firstStandard: 1 })).toBe(true);
		expect(openingRound({ round: 2, firstStandard: 1 })).toBe(false);
		expect(openingRound({ round: 5, surprise: true, firstStandard: 1 })).toBe(true);
	});

	it("holds Overrun to the opening round's start, in a Terrain feat's terrain", () => {
		expect(classRule("scout", "overrun")).toMatchObject({ opening: true, coveredTerrain: true });
		const premade = pack("agents/jungle-commando").items.flatMap((item) => item.system.abilities ?? []).flatMap((ability) => ability.rules ?? [])
			.find((rule) => rule.key === "overrun");
		expect(premade).toMatchObject({ opening: true, coveredTerrain: true });
	});
});

describe("what answers an attack card (p68, p184; F-114, F-252)", () => {
	const charge = { combat: "c", round: 3, combatant: "x", spent: 1, actions: 1, after: 2 };

	it("does so in the card's round of its fight", () => {
		expect(staleCard(charge, { id: "c", round: 3, started: true })).toBe(false);
		expect(staleCard(charge, { id: "c", round: 4, started: true })).toBe(true);
		expect(staleCard(charge, null)).toBe(true);
		expect(staleCard(null, null)).toBe(false);
		expect(staleCard({}, { id: "c", round: 4, started: true })).toBe(false);
	});

	it("does so in the turn the attack was made: every reaction in the book answers at once (p174, p179, p184, p189, p192)", () => {
		const inTurn = { ...charge, turnOf: "x" };
		expect(staleCard(inTurn, { id: "c", round: 3, started: true, turnOf: "x" })).toBe(false);
		expect(staleCard(inTurn, { id: "c", round: 3, started: true, turnOf: "y" })).toBe(true);
		expect(staleCard(inTurn, { id: "c", round: 3, started: true, turnOf: null })).toBe(true);
		// An attack out of turn (Striking Stance's final attack on the mover's count, p181) is answered in that turn.
		expect(staleCard({ ...charge, combatant: "z", turnOf: "x" }, { id: "c", round: 3, started: true, turnOf: "x" })).toBe(false);
		// A card from before the turn was kept on it goes by its round alone.
		expect(staleCard(charge, { id: "c", round: 3, started: true, turnOf: "y" })).toBe(false);
	});

	it("takes Strut only as the attacker's next action", () => {
		expect(nextActionOpen(charge, { round: 3, actions: 2 })).toBe(true);
		expect(nextActionOpen(charge, { round: 3, actions: 3 })).toBe(false);
		// "Your next half action" may come in the next round, while nothing's been done in it yet (p68).
		expect(nextActionOpen(charge, { round: 4, actions: 0 })).toBe(true);
		expect(nextActionOpen(charge, { round: 4, actions: 1 })).toBe(false);
		expect(nextActionOpen(charge, { round: 5, actions: 0 })).toBe(false);
		expect(nextActionOpen({ round: 3 }, { round: 3, actions: 9 })).toBe(true);
		expect(classRule("brawler", "strut")).toMatchObject({ kind: "reaction", trigger: "threat", next: true, time: "half" });
	});

	it("keeps `after` out of what a deleted card gives back", () => {
		expect(refundCharge({ spent: 2, actions: 2 }, charge)).toEqual({ spent: 1, actions: 1 });
	});
});

describe("half actions gained beyond the budget (p83, p177; F-241)", () => {
	it("add to the round's budget, even before anything is spent", () => {
		const budget = actionBudget({ extra: 1 });
		expect(budget.halves).toBe(3);
		let state = { spent: 0, actions: 0 };
		for (const time of ["half", "half", "half"]) {
			const result = spendAction({ ...state, time, budget });
			expect(result.over, time).toBe(false);
			state = result;
		}
		expect(spendAction({ ...state, time: "half", budget }).over).toBe(true);
		expect(actionBudget({ nauseated: true, extra: 1 }).halves).toBe(2);
	});

	it("last only the round", () => {
		expect(roundEndReset({ jointRound: null, readyAt: null }, 3)).toMatchObject({ extraHalves: 0 });
	});
});

describe("Horde Supremacy's damage within CQB Range, Melee Range included (p176; F-142)", () => {
	it("counts at Melee Range", () => {
		const [rule] = rulesOf(["horde-supremacy"]).filter((entry) => entry.roll === "damage");
		expect(matchWhen(rule.when, { band: "melee", odds: 2 })).toBe(true);
		expect(matchWhen(rule.when, { band: "cqb", odds: 2 })).toBe(true);
		expect(matchWhen(rule.when, { band: "beyond", odds: 2 })).toBe(false);
	});
});

describe("Overrun's moment (p46; F-282)", () => {
	it("comes only at the start of the fight's first round, a surprise round included, and never after", () => {
		expect(overrunMoment({ round: 1 })).toBe(true);
		expect(overrunMoment({ round: 1, acted: true })).toBe(false);
		// The first standard round after a surprise round is too late: the first round has gone.
		expect(overrunMoment({ round: 2 })).toBe(false);
		expect(overrunMoment({ round: 5 })).toBe(false);
	});
});
