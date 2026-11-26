/**
 * M153: your turn. The turn panel's movement readout and the drag ruler's bands, what conditions bar, the reminders,
 * taking a Press or Delay back, hand-entered modifiers, the stand off question and the stance buttons.
 */
import { describe, expect, it } from "vitest";
import { CONDITIONS } from "../../module/rules/conditions.js";
import {
	aimLost,
	conditionBars,
	handEntered,
	moveBand,
	moveBands,
	movementLeft,
	stanceChoices,
	standOffAsked,
	turnReminders,
	turnUndoRecord,
	turnUndoRefusal,
	turnUndoUpdate
} from "../../module/rules/turn-panel.js";

const pace = { speed: 30, step: 5 };

describe("movement bands (p327–328, p361)", () => {
	it("reaches a Standard Move at Speed, two at twice, a Run at four times", () => {
		expect(moveBands(pace)).toEqual({ step: 5, standard: 30, second: 60, run: 120 });
	});

	it("runs three times Speed in full armor", () => {
		expect(moveBands({ ...pace, fullArmor: true }).run).toBe(90);
	});

	it("lets Combat Mobility's Standard Move reach twice the Speed (p174)", () => {
		expect(moveBands({ ...pace, standardReach: 2 }).standard).toBe(60);
	});

	it("names the band a move lands in", () => {
		expect(moveBand(5, pace)).toBe("step");
		expect(moveBand(30, pace)).toBe("standard");
		expect(moveBand(35, pace)).toBe("second");
		expect(moveBand(61, pace)).toBe("run");
		expect(moveBand(125, pace)).toBe("over");
	});

	it("counts a Withdraw as the second move's band", () => {
		expect(moveBand(20, { ...pace, withdrawing: true })).toBe("second");
	});
});

describe("movement left", () => {
	it("gives what's left of the Standard Move and the Run", () => {
		expect(movementLeft(10, pace)).toMatchObject({ moved: 10, band: "standard", standardLeft: 20, runLeft: 110, halves: 1 });
	});

	it("gives the second move's feet once past the first", () => {
		expect(movementLeft(40, pace)).toMatchObject({ band: "second", standardLeft: 20, halves: 2 });
	});

	it("leaves nothing of a Standard Move during a Run", () => {
		expect(movementLeft(80, pace)).toMatchObject({ band: "run", standardLeft: 0, runLeft: 40 });
	});

	it("starts with nothing moved", () => {
		expect(movementLeft(0, pace)).toMatchObject({ moved: 0, band: "step", standardLeft: 30, halves: 0 });
	});
});

describe("what conditions bar (p342–344)", () => {
	it("bars every action for a stunned character", () => {
		expect(conditionBars(CONDITIONS.stunned.effects)).toEqual([{ key: "noActions" }]);
	});

	it("leaves a held character only the grapple check", () => {
		const bars = conditionBars(CONDITIONS.held.effects);
		expect(bars.map((bar) => bar.key)).toEqual(["immobile", "attacksOnly", "barredActions"]);
		expect(bars[1].actions).toEqual(["grapple"]);
	});

	it("names an enraged character's barred actions", () => {
		expect(conditionBars(CONDITIONS.enraged.effects)).toEqual([{ key: "barredActions", actions: ["regroup", "refresh", "withdraw"] }]);
	});

	it("bars a Run while fatigued", () => {
		expect(conditionBars(CONDITIONS.fatigued.effects).map((bar) => bar.key)).toContain("noRun");
	});

	it("says nothing of a condition with no bars", () => {
		expect(conditionBars(CONDITIONS.bleeding.effects)).toEqual([]);
		expect(conditionBars(undefined)).toEqual([]);
	});
});

describe("reminders", () => {
	it("lists nothing on a quiet turn", () => {
		expect(turnReminders({})).toEqual([]);
	});

	it("puts Press first and names the taunter and Aim's target", () => {
		const list = turnReminders({ mustPress: true, readied: true, aimTarget: "Thug", taunted: "Boss", bleeding: true });
		expect(list.map((entry) => entry.key)).toEqual(["mustPress", "taunted", "readied", "aiming", "bleeding"]);
		expect(list[1].data).toEqual({ name: "Boss" });
	});

	it("says when Aim's target has moved away (p356)", () => {
		expect(turnReminders({ aimTarget: "Thug", aimLost: true })[0]).toMatchObject({ key: "aimLost", bad: true });
		expect(aimLost(5)).toBe(false);
		expect(aimLost(10)).toBe(true);
	});
});

describe("taking back a Press or Delay", () => {
	const system = { pressed: false, mustPress: true, delayed: 0, spent: 0, actions: 0 };
	const record = turnUndoRecord("press", { round: 2, turn: 3, initiative: 52, system });

	it("keeps what the Press changed", () => {
		expect(record).toEqual({ kind: "press", round: 2, turn: 3, initiative: 52, pressed: false, mustPress: true, delayed: 0, spent: 0, actions: 0 });
	});

	it("may be taken back until the character acts", () => {
		expect(turnUndoRefusal(record, { round: 2, turn: 3, spent: 0, actions: 0 })).toBeNull();
		expect(turnUndoRefusal(record, { round: 2, turn: 3, spent: 1, actions: 1 })).toBe("acted");
	});

	it("is gone once the turn or round moves on", () => {
		expect(turnUndoRefusal(record, { round: 2, turn: 4, spent: 0, actions: 0 })).toBe("moved");
		expect(turnUndoRefusal(record, { round: 3, turn: 3, spent: 0, actions: 0 })).toBe("moved");
		expect(turnUndoRefusal(null, { round: 2, turn: 3, spent: 0, actions: 0 })).toBe("none");
	});

	it("puts the count back and keeps the turn where it stood", () => {
		const { update, turn } = turnUndoUpdate(record);
		expect(update).toEqual({ initiative: 52, "system.pressed": false, "system.mustPress": true, "system.delayed": 0, "system.turnUndo": null });
		expect(turn).toBe(3);
	});
});

describe("hand-entered modifiers", () => {
	it("are the ones typed in from the panel", () => {
		expect(handEntered("hand-other-abc")).toBe(true);
		expect(handEntered("injury-abc")).toBe(false);
		expect(handEntered(undefined)).toBe(false);
	});
});

describe("the stand off question (p361)", () => {
	it("asks a player's character and not the GC's NPCs by default", () => {
		expect(standOffAsked(null, true)).toBe(true);
		expect(standOffAsked(null, false)).toBe(false);
	});

	it("follows the combatant's tick", () => {
		expect(standOffAsked(false, true)).toBe(false);
		expect(standOffAsked(true, false)).toBe(true);
	});
});

describe("stance buttons (p355, p358, p362)", () => {
	it("offers Crouch and Drop Prone standing", () => {
		expect(stanceChoices([])).toEqual(["crouch", "dropProne"]);
	});

	it("offers Stand Up and Drop Prone crouched", () => {
		expect(stanceChoices(["crouched"])).toEqual(["dropProne", "standUp"]);
	});

	it("offers only Stand Up prone", () => {
		expect(stanceChoices(["prone"])).toEqual(["standUp"]);
		expect(stanceChoices(["sprawled"])).toEqual(["dropProne", "standUp"]);
	});
});
