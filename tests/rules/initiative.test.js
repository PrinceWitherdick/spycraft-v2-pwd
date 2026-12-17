import { describe, expect, it } from "vitest";
import {
	FLUID_EVENTS,
	actionBudget,
	alreadyRun,
	anticipate,
	anticipateStands,
	anticipatedThreat,
	attackFluid,
	compareInitiative,
	delay,
	delayFloor,
	electricalFluid,
	electricalKnockout,
	endRound,
	fluidChanges,
	groupInitiativeBonus,
	jointActionDc,
	jointActionLimit,
	limitFluid,
	massiveFluid,
	press,
	readyCount,
	refreshHealing,
	refundCharge,
	regroupGain,
	roundEndReset,
	roundSources,
	spendAction,
	staleFight,
	staticCount,
	turnStartReset,
	woundFluid
} from "../../module/rules/initiative.js";

describe("Table 5.2", () => {
	it("prices the actions and events (p326)", () => {
		expect(FLUID_EVENTS.aim.value).toBe(1);
		expect(FLUID_EVENTS.brace.value).toBe(1);
		expect(FLUID_EVENTS.calledShot.value).toBe(-5);
		expect(FLUID_EVENTS.kick.value).toBe(-2);
		expect(FLUID_EVENTS.untrained).toEqual({ value: -4, oncePerWeapon: true });
		expect(FLUID_EVENTS.triumph.value).toBe(10);
		expect(FLUID_EVENTS.criticalInjury.value).toBe(-10);
		expect(FLUID_EVENTS.failedStressSave.value).toBe(-5);
	});

	it("doesn't stack the two wound rows for one injury", () => {
		expect(woundFluid(3, false)).toEqual({ event: "loseWounds", value: -2 });
		expect(woundFluid(3, true)).toEqual({ event: "criticalWounds", value: -5 });
		expect(woundFluid(0, true)).toBeNull();
	});

	it("works out the variable ones", () => {
		expect(regroupGain(3)).toBe(8);
		expect(regroupGain(-1)).toBe(5);
		expect(massiveFluid(1)).toBe(-3);
		expect(massiveFluid(5)).toBe(0);
		expect(electricalFluid(7)).toBe(-3);
	});
});

describe("endRound", () => {
	it("holds a round's modifiers to ±10 (p326)", () => {
		expect(limitFluid([-5, -5, -5])).toBe(-10);
		expect(limitFluid([10, 1])).toBe(10);
		expect(endRound({ count: 20, modifiers: [1, 1, -5] })).toEqual({ count: 17, change: -3, reeling: false, mustPress: false, knockout: 0 });
		expect(endRound({ count: 20, modifiers: [-20] }).count).toBe(10);
	});

	it("reels a character at 0 or less and lifts the count by 20, at least to 1 (p326)", () => {
		expect(endRound({ count: 6, modifiers: [-10] })).toEqual({ count: 16, change: -10, reeling: true, mustPress: false, knockout: 0 });
		expect(endRound({ count: 3, modifiers: [-2, -1] })).toMatchObject({ count: 20, reeling: true });
	});

	it("forces a Press at 50 or more", () => {
		expect(endRound({ count: 42, modifiers: [10] })).toMatchObject({ count: 52, mustPress: true });
	});

	it("keeps the static variant between 1 and 20 + the bonus, without Press or reeling (p327)", () => {
		expect(endRound({ count: 22, modifiers: [8], bonus: 4, mode: "static" })).toEqual({ count: 24, change: 2, reeling: false, mustPress: false, knockout: 0 });
		expect(endRound({ count: 2, modifiers: [-5], bonus: 4, mode: "static" })).toMatchObject({ count: 1, reeling: false });
		expect(staticCount(30, 3)).toBe(23);
	});
});

describe("Press, Delay and Ready", () => {
	it("presses from 25 or more, once a round (p360's example)", () => {
		expect(press({ count: 30 })).toEqual({ allowed: true, count: 10, reason: null });
		expect(press({ count: 24 }).reason).toBe("count");
		expect(press({ count: 30, pressed: true }).reason).toBe("pressed");
		expect(press({ count: 30, mode: "static" }).reason).toBe("static");
	});

	it("delays within the bonus + 10 and not below 5 (p358's example)", () => {
		expect(delayFloor({ count: 22, bonus: 5 })).toBe(7);
		expect(delay({ count: 22, bonus: 5, to: 10 })).toEqual({ allowed: true, count: 10, steps: 12 });
		expect(delay({ count: 22, bonus: 5, to: 6 }).allowed).toBe(false);
		expect(delayFloor({ count: 8, bonus: 5 })).toBe(5);
		// Having delayed 12 steps to 10 already, 3 are left.
		expect(delay({ count: 10, bonus: 5, delayed: 12, to: 7 }).allowed).toBe(true);
		expect(delay({ count: 10, bonus: 5, delayed: 12, to: 6 }).allowed).toBe(false);
	});

	it("drops a readied character only to a lower trigger count (p361)", () => {
		expect(readyCount(22, 14)).toBe(14);
		expect(readyCount(10, 14)).toBe(10);
	});
});

describe("compareInitiative", () => {
	it("orders by count, then Initiative bonus, then roll-off (p325)", () => {
		const list = [
			{ id: "a", count: 15, bonus: 2, rollOff: 5 },
			{ id: "b", count: 18, bonus: 0 },
			{ id: "c", count: 15, bonus: 4 },
			{ id: "d", count: 15, bonus: 2, rollOff: 12 },
			{ id: "e", count: null }
		];
		expect(list.sort(compareInitiative).map((entry) => entry.id)).toEqual(["b", "c", "d", "a", "e"]);
	});

	it("puts those who delayed to a count first at it (p358)", () => {
		const list = [{ id: "a", count: 10, bonus: 6 }, { id: "b", count: 10, bonus: 1, delayed: true }];
		expect(list.sort(compareInitiative).map((entry) => entry.id)).toEqual(["b", "a"]);
	});

	it("puts a Joint Action's members right after its leader (p360)", () => {
		const leader = { count: 12, bonus: 3, rollOff: 9 };
		const list = [
			{ id: "follower", ...leader, joint: 1 },
			{ id: "fast", count: 18 },
			{ id: "leader", ...leader, joint: 0 },
			{ id: "slow", count: 11, bonus: 9 }
		];
		expect(list.sort(compareInitiative).map((entry) => entry.id)).toEqual(["fast", "leader", "follower", "slow"]);
	});
});

describe("the round's actions", () => {
	it("gives 2 half actions, 1 more after a Press, none while reeling and 1 while nauseated (p325, p342–344, p360)", () => {
		expect(actionBudget()).toEqual({ halves: 2, oneAction: false, surpriseActions: 0 });
		expect(actionBudget({ pressed: true }).halves).toBe(3);
		expect(actionBudget({ reeling: true }).halves).toBe(0);
		expect(actionBudget({ reeling: true, pressed: true }).halves).toBe(1);
		expect(actionBudget({ nauseated: true, pressed: true }).halves).toBe(1);
		expect(actionBudget({ surprise: true })).toEqual({ halves: 2, oneAction: true, surpriseActions: 1 });
	});

	it("counts half, full and full-round actions against it, and says when it's over", () => {
		const budget = actionBudget();
		expect(spendAction({ spent: 0, time: "half", budget })).toEqual({ spent: 1, actions: 1, over: false });
		expect(spendAction({ spent: 1, actions: 1, time: "full", budget }).over).toBe(true);
		expect(spendAction({ spent: 0, time: "free", budget }).spent).toBe(0);
		// A full-round action needs the round untouched.
		expect(spendAction({ spent: 1, actions: 1, time: "round", budget }).over).toBe(true);
		// A surprise round's single action, even a free one, is all there is.
		expect(spendAction({ spent: 0, actions: 1, time: "free", budget: actionBudget({ surprise: true }) }).over).toBe(true);
	});

	it("gives an Ambush critical success's ambushers 2 free or half actions in the surprise round (p170)", () => {
		const budget = actionBudget({ surprise: true, surpriseActions: 2 });
		expect(budget).toEqual({ halves: 2, oneAction: false, surpriseActions: 2 });
		// Outside the surprise round the edge changes nothing.
		expect(actionBudget({ surpriseActions: 2 })).toEqual({ halves: 2, oneAction: false, surpriseActions: 0 });
		expect(spendAction({ spent: 0, actions: 0, time: "half", budget }).over).toBe(false);
		expect(spendAction({ spent: 1, actions: 1, time: "half", budget }).over).toBe(false);
		expect(spendAction({ spent: 0, actions: 1, time: "free", budget }).over).toBe(false);
		// A third, or a full action beside another, is past it.
		expect(spendAction({ spent: 1, actions: 2, time: "free", budget }).over).toBe(true);
		expect(spendAction({ spent: 1, actions: 1, time: "full", budget }).over).toBe(true);
		expect(spendAction({ spent: 2, actions: 1, time: "free", budget }).over).toBe(true);
		// One full action alone is still the standard surprise round's.
		expect(spendAction({ spent: 0, actions: 0, time: "full", budget }).over).toBe(false);
	});
});

describe("Initiative actions", () => {
	it("sizes a Joint Action by Charisma and prices it by teammates (p360's example)", () => {
		// Cha 13 (+1) takes 2 along; 1 partner is DC 10.
		expect(jointActionLimit(1)).toBe(2);
		expect(jointActionLimit(-2)).toBe(1);
		expect(jointActionDc(1)).toBe(10);
		expect(jointActionDc(3)).toBe(30);
		// A synchronized NPC group: 5 per teammate (p453).
		expect(jointActionDc(3, { synchronized: true })).toBe(15);
	});

	it("works out Anticipate against an opponent (p356)", () => {
		expect(anticipate(3, 6)).toEqual({ dc: 16, dodge: 3, threatCut: 3 });
		expect(anticipate(-1, 2)).toEqual({ dc: 12, dodge: 1, threatCut: 0 });
		expect(anticipatedThreat(18, 3)).toBe(20);
		expect(anticipatedThreat(15, 2)).toBe(17);
		// A threat range already past 20 stays there.
		expect(anticipatedThreat(21, 2)).toBe(21);
	});

	it("keeps an Anticipate until the character's count comes round again (p356)", () => {
		expect(anticipateStands({ taken: 2, round: 2, counted: true })).toBe(true);
		expect(anticipateStands({ taken: 2, round: 3, counted: false })).toBe(true);
		expect(anticipateStands({ taken: 2, round: 3, counted: true })).toBe(false);
		expect(anticipateStands({ taken: 2, round: 4, counted: false })).toBe(false);
	});

	it("heals with Refresh's action die (p361)", () => {
		expect(refreshHealing({ kind: "standard", die: 4 })).toEqual({ sceneDamage: -4 });
		expect(refreshHealing({ kind: "special", die: 5 })).toEqual({ vitality: 5 });
		expect(refreshHealing({ kind: "special", die: 5, choice: "wounds" })).toEqual({ wounds: 2 });
	});

	it("uses the group's best bonus for one Initiative check (p325)", () => {
		expect(groupInitiativeBonus([2, 5, 3])).toBe(5);
		expect(groupInitiativeBonus([])).toBe(0);
	});

	it("knocks out for the minutes below 0 when electricity would reel (p337's example)", () => {
		expect(electricalKnockout(-3)).toBe(3);
		expect(electricalKnockout(0)).toBe(1);
		expect(endRound({ count: 4, modifiers: [-7], electrical: true })).toMatchObject({ reeling: false, knockout: 3 });
		expect(endRound({ count: 10, modifiers: [-7], electrical: true })).toMatchObject({ reeling: false, knockout: 0 });
	});
});

describe("round and turn resets", () => {
	const record = { jointRound: null, readyAt: null, counted: false, readyRound: null, anticipated: [], refreshRound: null, refreshSpoiled: false };

	it("clears the round's actions, exertion and Press as it ends (p325, p342, p358, p360)", () => {
		expect(roundEndReset(record, 3)).toEqual({
			attacked: false, moved: 0, travelled: 0, runHeading: null, runTurns: 0, runSharp: false, counted: false, spent: 0, actions: 0, movedHalves: 0, withdrawing: false, incidental: false,
			incidentalOwed: false, drawOpen: false, moveKind: "none", moveFrom: null, moveTo: null, lastMove: { kind: "none", from: null, to: null, last: false }, slowedMoves: 0, flightManeuver: false,
			movedLast: false, finalAttacks: 0, weaponAttacks: [], roundRise: 0, extraHalves: 0, pressed: false, delayed: 0, readyAt: null, untrained: []
		});
		expect(roundEndReset(record, 3, { counted: false })).not.toHaveProperty("pressed");
	});

	it("keeps whether the round ended on a move, for an invisible character, and counts final attacks afresh (p344)", () => {
		expect(roundEndReset({ ...record, movedLast: true }, 3)).toMatchObject({ movedLast: false, finalAttacks: 0, lastMove: { last: true } });
	});

	it("keeps the round's movement a round longer, for an explosion's saves (p338)", () => {
		const reset = roundEndReset({ ...record, moveKind: "full", moveFrom: { x: 50, y: 150 }, moveTo: { x: 350, y: 150 } }, 3);
		expect(reset).toMatchObject({
			moveKind: "none", moveFrom: null, moveTo: null, lastMove: { kind: "full", from: { x: 50, y: 150 }, to: { x: 350, y: 150 } }
		});
	});

	it("ends a Joint Action after its round, and a Ready whose trigger came (p360, p361)", () => {
		expect(roundEndReset({ ...record, jointRound: 3 }, 3)).toMatchObject({ jointLeader: "", jointRound: null });
		expect(roundEndReset({ ...record, jointRound: 4 }, 3)).not.toHaveProperty("jointRound");
		expect(roundEndReset({ ...record, readyAt: 12 }, 3)).toMatchObject({ readyAt: null, readyRound: null });
		expect(roundEndReset(record, 3)).not.toHaveProperty("readyRound");
	});

	it("ends last round's Ready and Anticipate, and pays out a Refresh, as the count comes round (p356, p361)", () => {
		expect(turnStartReset({ ...record, counted: true }, 3)).toEqual({ fields: {}, refresh: null });
		expect(turnStartReset({ ...record, readyRound: 2, anticipated: [{ opponent: "x" }] }, 3).fields)
			.toEqual({ counted: true, readyRound: null, anticipated: [] });
		expect(turnStartReset({ ...record, readyRound: 3 }, 3).fields).not.toHaveProperty("readyRound");
		expect(turnStartReset({ ...record, refreshRound: 2, refreshSpoiled: true }, 3))
			.toMatchObject({ fields: { refreshRound: null, refreshSpoiled: false }, refresh: { spoiled: true } });
		expect(turnStartReset({ ...record, refreshRound: 3 }, 3).refresh).toBe(null);
	});
});

describe("a round reached twice (M149)", () => {
	it("knows a round's end, start or turn that already ran", () => {
		expect(alreadyRun(null, 1)).toBe(false);
		expect(alreadyRun(undefined, 1)).toBe(false);
		expect(alreadyRun(2, 3)).toBe(false);
		expect(alreadyRun(3, 3)).toBe(true);
		// Stepped back a round below the one settled.
		expect(alreadyRun(3, 2)).toBe(true);
	});

	it("knows a card rolled in another round or fight", () => {
		const now = { combat: "c1", round: 2 };
		expect(staleFight(undefined, now)).toBe(false);
		expect(staleFight({ combat: "c1", round: 2 }, now)).toBe(false);
		expect(staleFight({ combat: "c1", round: 1 }, now)).toBe(true);
		expect(staleFight({ combat: "c0", round: 2 }, now)).toBe(true);
		// Rolled outside a fight, changed in one, and the other way round.
		expect(staleFight({ combat: "", round: 0 }, now)).toBe(true);
		expect(staleFight({ combat: "c1", round: 2 }, { combat: "", round: 0 })).toBe(true);
		expect(staleFight({ combat: "", round: 0 }, { combat: "", round: 0 })).toBe(false);
	});
});

describe("refundCharge (M149)", () => {
	const charge = { combat: "c", round: 2, combatant: "x", spent: 1, actions: 1, attacked: true, weapon: "w", finalAttack: false, untrained: "" };

	it("gives back the half actions, the action and the weapon's entry", () => {
		const record = { spent: 2, actions: 2, weaponAttacks: ["w", "v", "w"], untrained: [] };
		expect(refundCharge(record, charge)).toEqual({ spent: 1, actions: 1, weaponAttacks: ["w", "v"] });
	});

	it("unmarks the attack only when nothing else was done that round", () => {
		expect(refundCharge({ spent: 1, actions: 1, weaponAttacks: ["w"] }, charge)).toMatchObject({ attacked: false, actions: 0 });
		expect(refundCharge({ spent: 2, actions: 2 }, charge)).not.toHaveProperty("attacked");
		expect(refundCharge({ spent: 1, actions: 1 }, { ...charge, attacked: false })).not.toHaveProperty("attacked");
	});

	it("takes back a final attack and an untrained mark it made, never below nothing", () => {
		const fields = refundCharge({ spent: 0, actions: 1, finalAttacks: 1, untrained: new Set(["w", "u"]) },
			{ ...charge, spent: 0, finalAttack: true, untrained: "w" });
		expect(fields).toEqual({ actions: 0, attacked: false, finalAttacks: 0, untrained: ["u"] });
		expect(refundCharge({ spent: 0, actions: 0 }, charge)).toMatchObject({ spent: 0, actions: 0 });
	});
});

describe("attackFluid (Table 5.2, p304)", () => {
	it("costs nothing for a plain Standard Attack", () => {
		expect(attackFluid({ action: "standardAttack" })).toEqual([]);
	});

	it("charges a Kick unless a feat waives it", () => {
		expect(attackFluid({ action: "kick" })).toEqual([{ event: "kick", value: -2 }]);
		expect(attackFluid({ action: "kick", effects: { noKickFluid: true } })).toEqual([]);
	});

	it("adds a Called Shot, two hands, a tactical weapon and an untrained first use", () => {
		expect(attackFluid({ action: "standardAttack", trick: "calledShot", twoHands: true, tactical: true, untrained: true }).map((entry) => entry.value))
			.toEqual([-5, -2, -2, -4]);
	});

	it("charges the massive and manual-action qualities by their values", () => {
		expect(attackFluid({ action: "standardAttack", massive: -3, manual: 2 })).toEqual([
			{ event: "massive", value: -3 }, { event: "manualAction", value: -2 }
		]);
		expect(attackFluid({ action: "standardAttack", massive: -3, effects: { noMassiveFluid: true } })).toEqual([]);
	});
});

describe("fluidChanges", () => {
	const aim = { event: "aim", value: 1, label: "" };
	const miss = (value) => ({ event: "criticalMiss", value, label: "" });

	it("finds what a source newly gives", () => {
		expect(fluidChanges([], [aim])).toEqual({ added: [aim], removed: [] });
	});

	it("finds nothing when the entries are the same", () => {
		expect(fluidChanges([aim, miss(-2)], [miss(-2), aim])).toEqual({ added: [], removed: [] });
	});

	it("reads a changed value as one gone and one new", () => {
		expect(fluidChanges([miss(-2)], [miss(-4)])).toEqual({ added: [miss(-4)], removed: [miss(-2)] });
	});

	it("finds what a source no longer gives", () => {
		expect(fluidChanges([aim, aim], [aim])).toEqual({ added: [], removed: [aim] });
	});
});

describe("roundSources (p326, F-125)", () => {
	it("names each source once with what its entries came to", () => {
		const entries = [{ name: "Furious Stance", value: 1 }, { name: "Kick", value: -2 }, { name: "Furious Stance", value: 1 }];
		expect(roundSources(entries)).toEqual([{ name: "Furious Stance", value: 2 }, { name: "Kick", value: -2 }]);
	});

	it("leaves out a source that came to nothing", () => {
		expect(roundSources([{ name: "Aim", value: 2 }, { name: "Aim", value: -2 }, { name: "Regroup", value: 0 }])).toEqual([]);
		expect(roundSources(undefined)).toEqual([]);
	});
});
