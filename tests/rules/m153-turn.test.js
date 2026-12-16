/**
 * M153: your turn. The turn panel's movement readout and the drag ruler's bands, what conditions bar, the reminders,
 * taking a Press or Delay back, hand-entered modifiers, the stand off question and the stance buttons.
 */
import { describe, expect, it } from "vitest";
import { CONDITIONS } from "../../module/rules/conditions.js";
import {
	TURN_FOLDS,
	aimLost,
	conditionBars,
	foldStates,
	handEntered,
	moveBand,
	moveBands,
	movementLeft,
	stanceChoices,
	standOffAsked,
	turnPanelStep,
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

describe("the turn panel opening by itself (M186)", () => {
	const turn = { combatId: "c1", mine: true, enabled: true, panelOpen: false };
	const start = { opened: [] };

	it("opens on the user's first turn of a fight", () => {
		expect(turnPanelStep(start, turn)).toEqual({ state: { opened: ["c1"] }, action: "open", cue: true });
	});

	it("does nothing on a later own turn once the panel was closed", () => {
		const { state } = turnPanelStep(start, turn);
		expect(turnPanelStep(state, turn)).toEqual({ state: { opened: ["c1"] }, action: "none", cue: true });
	});

	it("keeps an open panel up with the turns, whatever the setting", () => {
		const { state } = turnPanelStep(start, turn);
		expect(turnPanelStep(state, { ...turn, panelOpen: true }).action).toBe("follow");
		expect(turnPanelStep(start, { ...turn, panelOpen: true, enabled: false })).toEqual({ state: { opened: ["c1"] }, action: "follow", cue: true });
	});

	it("leaves another's turn alone, and doesn't count it as opened", () => {
		expect(turnPanelStep(start, { ...turn, mine: false })).toEqual({ state: { opened: [] }, action: "none", cue: false });
		expect(turnPanelStep(start, { ...turn, mine: false, panelOpen: true }).action).toBe("none");
	});

	it("opens again in a new fight", () => {
		const { state } = turnPanelStep(start, turn);
		expect(turnPanelStep(state, { ...turn, combatId: "c2" })).toEqual({ state: { opened: ["c1", "c2"] }, action: "open", cue: true });
	});

	it("doesn't open again as the turns alternate between two fights", () => {
		let { state } = turnPanelStep(start, turn);
		({ state } = turnPanelStep(state, { ...turn, combatId: "c2" }));
		expect(turnPanelStep(state, turn)).toEqual({ state: { opened: ["c1", "c2"] }, action: "none", cue: true });
		expect(turnPanelStep(state, { ...turn, combatId: "c2" }).action).toBe("none");
	});

	it("never opens with the setting off, but still cues the turn", () => {
		expect(turnPanelStep(start, { ...turn, enabled: false })).toEqual({ state: { opened: [] }, action: "none", cue: true });
	});
});

describe("the turn panel's folds (M186)", () => {
	it("are all quiet on a plain turn", () => {
		const folds = foldStates({ stance: null, readied: false, aimTarget: "", refreshing: false, mustPress: false, pendingTotal: 0 });
		expect(Object.values(folds).map((fold) => fold.state)).toEqual([null, null, null, null]);
		expect(Object.values(folds).some((fold) => fold.needed)).toBe(false);
		expect(Object.keys(foldStates())).toEqual(["move", "prepare", "abilities", "initiative"]);
		expect(Object.keys(foldStates())).toEqual([...TURN_FOLDS]);
	});

	it("say a feat's stance on Feats and abilities (F-104)", () => {
		expect(foldStates({ featStance: "Rage" }).abilities).toEqual({ state: { key: "foldState.featStance", data: { name: "Rage" } }, needed: false });
		expect(foldStates({ featStance: "" }).abilities.state).toBeNull();
	});

	it("say the stance on Move and stance", () => {
		expect(foldStates({ stance: "prone" }).move).toEqual({ state: { key: "foldState.prone" }, needed: false });
		expect(foldStates({ stance: "crouched" }).move.state).toEqual({ key: "foldState.crouched" });
	});

	it("say a Ready before an Aim before a Refresh, and hold Prepare open for a Ready", () => {
		const all = { readied: true, aimTarget: "Mook", refreshing: true };
		expect(foldStates(all).prepare).toEqual({ state: { key: "foldState.readied" }, needed: true });
		expect(foldStates({ ...all, readied: false }).prepare).toEqual({ state: { key: "foldState.aiming", data: { name: "Mook" } }, needed: false });
		expect(foldStates({ refreshing: true }).prepare).toEqual({ state: { key: "foldState.refreshing" }, needed: false });
	});

	it("say a Press owed before the round's modifiers, and hold Initiative open for it", () => {
		expect(foldStates({ mustPress: true, pendingTotal: 3 }).initiative).toEqual({ state: { key: "foldState.mustPress" }, needed: true });
		expect(foldStates({ pendingTotal: -2 }).initiative).toEqual({ state: { key: "foldState.pending", data: { total: -2 } }, needed: false });
	});
});
