/**
 * M162: the record, undo and teaching. A conflict's history of rounds and the GC's nudges, the Lead's path and its last
 * move, what turned the conflict for the ending card, what an undone step leaves behind and when it's refused, Enter's
 * main action, and the sides of a hand read outside a conflict. Hand-made facts: no actor or conflict stands behind them.
 */
import { describe, expect, it } from "vitest";
import {
	LEFTOVERS,
	UNDOABLE,
	entersMain,
	hasRoundRecord,
	historyStrip,
	lastMove,
	lastStep,
	slideMs,
	slidePosition,
	leadPath,
	mainAction,
	practiceSides,
	roundRecord,
	turningAdvantages,
	withReset,
	undoLeftovers,
	undoRefusal,
	withNudge,
	withRecord
} from "../../module/rules/conflict-record.js";

/** A round as the conflict holds it once its Advantages are applied. */
const played = (overrides = {}) => ({
	round: 2,
	lead: 3,
	roundLead: 5,
	strategies: { a: "hardTurn", b: "floorIt" },
	results: { a: { result: 21 }, b: { result: 14 } },
	outcome: { winner: "a", margin: 7, advantages: 2 },
	applied: { choices: { lead: 2 } },
	...overrides
});

describe("round history (item 1)", () => {
	it("records a round's Strategies, results, winner, margin, Advantages and Lead from and to", () => {
		expect(roundRecord(played())).toEqual({
			kind: "round", round: 2, strategies: { a: "hardTurn", b: "floorIt" }, results: { a: 21, b: 14 },
			winner: "a", margin: 7, advantages: { lead: 2 }, from: 5, to: 3, noContest: false
		});
	});

	it("a round nobody won is a no contest with no Advantages", () => {
		const record = roundRecord(played({ outcome: null, applied: null, lead: 5 }));
		expect(record).toMatchObject({ winner: "", margin: 0, advantages: {}, noContest: true, from: 5, to: 5 });
	});

	it("a round with no Strategies revealed isn't recorded", () => {
		expect(roundRecord(played({ strategies: { a: "", b: "" } }))).toBeNull();
		expect(roundRecord(null)).toBeNull();
	});

	it("keeps one record a round, a later one in its place", () => {
		const first = roundRecord(played());
		const again = { ...first, to: 2 };
		const history = withRecord(withRecord([], first), again);
		expect(history).toEqual([again]);
		expect(withRecord(history, roundRecord(played({ round: 3 })))).toHaveLength(2);
		expect(withRecord(undefined, null)).toEqual([]);
	});

	it("says whether a round's record is in the history already", () => {
		const history = withRecord([{ kind: "nudge", round: 3, from: 4, to: 5 }], roundRecord(played()));
		expect(hasRoundRecord(history, 2)).toBe(true);
		expect(hasRoundRecord(history, 3)).toBe(false);
		expect(hasRoundRecord(undefined, 2)).toBe(false);
	});

	it("logs the GC's nudges, folding clicks in a round into one move", () => {
		let history = withNudge([], { round: 2, from: 4, to: 5 });
		history = withNudge(history, { round: 2, from: 5, to: 6 });
		expect(history).toEqual([{ kind: "nudge", round: 2, from: 4, to: 6 }]);
		// Back where it was: no nudge at all.
		expect(withNudge(withNudge([], { round: 2, from: 4, to: 5 }), { round: 2, from: 5, to: 4 })).toEqual([]);
		// A nudge that doesn't move it isn't one.
		expect(withNudge([], { round: 1, from: 4, to: 4 })).toEqual([]);
	});

	it("traces the Lead's path from where it started", () => {
		const history = [
			{ kind: "round", round: 1, from: 5, to: 4 },
			{ kind: "nudge", round: 1, from: 4, to: 6 },
			{ kind: "round", round: 2, from: 6, to: 6 },
			{ kind: "round", round: 3, from: 6, to: 9 }
		];
		expect(leadPath(history, 5)).toEqual([5, 4, 6, 9]);
		expect(leadPath(history)).toEqual([5, 4, 6, 9]);
		expect(leadPath([], null)).toEqual([]);
		expect(leadPath([], 5)).toEqual([5]);
	});

	it("says which way the Lead last moved", () => {
		expect(lastMove([{ from: 5, to: 3 }, { from: 3, to: 3 }])).toBe(-1);
		expect(lastMove([{ from: 5, to: 3 }, { from: 3, to: 7 }])).toBe(1);
		expect(lastMove([])).toBe(0);
		expect(lastStep([{ from: 5, to: 3 }, { from: 3, to: 7 }, { from: 7, to: 7 }])).toEqual({ from: 3, to: 7 });
		expect(lastStep([])).toBe(null);
	});

	it("slides the Lead's tile", () => {
		expect(slideMs({ from: 5, to: 6 })).toBe(525);
		expect(slideMs({ from: 0, to: 10 })).toBe(1000);
		const slide = { from: 2, to: 6, started: 100 };
		expect(slidePosition(slide, 100)).toBe(2);
		expect(slidePosition(slide, 100 + slideMs(slide) / 2)).toBe(5.5);
		expect(slidePosition(slide, 5000)).toBe(6);
	});

	it("the strip lists every entry with its move", () => {
		expect(historyStrip([{ kind: "round", round: 1, from: 5, to: 4 }, { kind: "nudge", round: 1, from: 4, to: 4 }])).toEqual([
			{ index: 0, kind: "round", round: 1, move: -1 },
			{ index: 1, kind: "nudge", round: 1, move: 0 }
		]);
	});
});

describe("the story at the end (item 3)", () => {
	it("the winner's Advantages across the conflict, most first", () => {
		const history = [
			{ kind: "round", winner: "a", advantages: { lead: 1, stress: 1 } },
			{ kind: "round", winner: "b", advantages: { room: 3 } },
			{ kind: "nudge", from: 3, to: 2 },
			{ kind: "round", winner: "a", advantages: { lead: 2 } }
		];
		expect(turningAdvantages(history, "a")).toEqual([{ key: "lead", count: 2, rounds: 1 }, { key: "lead", count: 1, rounds: 1 }, { key: "stress", count: 1, rounds: 1 }]);
		expect(turningAdvantages(history, "none")).toEqual([]);
	});

	it("keeps each round's picks apart: Lead ×5 twice isn't Lead ×10 (F-046)", () => {
		const history = [
			{ kind: "round", winner: "a", advantages: { lead: 5 } },
			{ kind: "round", winner: "a", advantages: { lead: 5 } }
		];
		expect(turningAdvantages(history, "a")).toEqual([{ key: "lead", count: 5, rounds: 2 }]);
	});

	it("puts Keep tabs' reset of the Lead in the path (F-046)", () => {
		const history = withReset([{ kind: "round", winner: "a", from: 3, to: 0 }], { round: 4, from: 0, to: 1, move: "keepTabs" });
		expect(history.at(-1)).toEqual({ kind: "reset", round: 4, from: 0, to: 1, move: "keepTabs" });
		expect(leadPath(history, 3)).toEqual([3, 0, 1]);
	});
});

describe("undo the last step (item 2)", () => {
	it("takes back the round's four steps and a group's", () => {
		expect(UNDOABLE).toEqual(expect.arrayContaining(["reveal", "resolve", "advantages", "nextRound", "groupReveal", "groupResolve", "groupNext"]));
	});

	it("lists what it can't take back in order, the chat card always", () => {
		expect(undoLeftovers(["time", "stress"])).toEqual(["stress", "time", "card"]);
		expect(undoLeftovers([])).toEqual(["card"]);
		expect(undoLeftovers(["unknown"])).toEqual(["card"]);
		expect(LEFTOVERS.at(-1)).toBe("card");
	});

	it("is refused with nothing kept, across an ending, or once play has moved on", () => {
		const entry = { action: "reveal", after: { x: { round: 2, step: "roll", status: "active" } } };
		expect(undoRefusal(entry, { x: { round: 2, step: "roll", status: "active" } })).toBe("");
		expect(undoRefusal(null, {})).toBe("none");
		expect(undoRefusal(entry, { x: null })).toBe("none");
		expect(undoRefusal(entry, { x: { round: 2, step: "outside", status: "ended" } })).toBe("ended");
		expect(undoRefusal({ after: { x: { round: 2, step: "outside", status: "ended" } } }, { x: { round: 2, step: "outside", status: "ended" } })).toBe("ended");
		expect(undoRefusal(entry, { x: { round: 2, step: "advantages", status: "active" } })).toBe("moved");
		expect(undoRefusal(entry, { x: { round: 3, step: "roll", status: "active" } })).toBe("moved");
	});

	it("checks every pair of a group's step", () => {
		const entry = { action: "groupNext", after: { x: { round: 3, step: "choose", status: "active" }, y: { round: 3, step: "choose", status: "active" } } };
		expect(undoRefusal(entry, { x: { round: 3, step: "choose", status: "active" }, y: { round: 3, step: "choose", status: "active" } })).toBe("");
		expect(undoRefusal(entry, { x: { round: 3, step: "choose", status: "active" }, y: { round: 3, step: "roll", status: "active" } })).toBe("moved");
	});
});

describe("keys and narrow windows (item 6)", () => {
	it("Enter takes the step's main action when its button is there and enabled", () => {
		expect(mainAction("roll", [{ action: "rollOff" }, { action: "resolve" }])).toBe("resolve");
		expect(mainAction("reveal", [{ action: "quickVersion" }, { action: "reveal" }])).toBe("reveal");
		expect(mainAction("choose", [{ action: "reveal", disabled: true }])).toBe("");
		expect(mainAction("choose", [{ action: "reveal", disabled: true }], { enabledOnly: false })).toBe("reveal");
		expect(mainAction("next", [{ action: "startChase" }, { action: "groupNext" }])).toBe("groupNext");
		expect(mainAction("advantages", [{ action: "applyAdvantages" }])).toBe("applyAdvantages");
		expect(mainAction("ended", [{ action: "nextRound" }])).toBe("");
	});

	it("only a bare Enter outside a field or button", () => {
		expect(entersMain({ key: "Enter" }, "DIV")).toBe(true);
		expect(entersMain({ key: "Enter" }, "INPUT")).toBe(false);
		expect(entersMain({ key: "Enter" }, "button")).toBe(false);
		expect(entersMain({ key: "Enter", shiftKey: true }, "DIV")).toBe(false);
		expect(entersMain({ key: "Enter", isComposing: true }, "DIV")).toBe(false);
		expect(entersMain({ key: " " }, "DIV")).toBe(false);
	});
});

describe("my Strategies, outside a conflict (item 5)", () => {
	it("puts the agent and their vehicle on the role's side, nobody across", () => {
		expect(practiceSides("predator", "Actor.agent", "Actor.car")).toEqual({
			a: { actors: ["Actor.agent", "Actor.car"], roller: "Actor.agent" }, b: { actors: [], roller: "" }
		});
		expect(practiceSides("prey", "Actor.agent")).toEqual({ a: { actors: [], roller: "" }, b: { actors: ["Actor.agent"], roller: "Actor.agent" } });
	});
});
