/**
 * M160: the round at the table. What tells a user it's their move, a round that reveals and resolves by itself, the
 * Advantage picker's kept counts, helpers who sit a round out, a hand's filters, the GC's picks for an NPC side, the
 * winner's ending and one card a round. Hand-made facts: no actor or conflict stands behind them.
 */
import { describe, expect, it } from "vitest";
import {
	AUTO_COUNT,
	activeHelpers,
	autoStep,
	bestCards,
	cardShown,
	ctaSignature,
	endingUnsettled,
	groupAutoStep,
	handAdvantages,
	heldStep,
	keptCounts,
	nudges,
	pickerExtras,
	randomCard,
	untaken,
	withSection
} from "../../module/rules/conflict-table.js";
import { endingMovesFor } from "../../module/rules/conflict-endings.js";

const act = (key, data = {}) => ({ key: `spycraft.conflict.cta.${key}`, data, tone: "act", icon: "" });
const wait = (key) => ({ key: `spycraft.conflict.cta.${key}`, data: {}, tone: "wait", icon: "" });

describe("your move (item 1)", () => {
	it("nudges when a call to action becomes one asking something", () => {
		const first = nudges(new Map(), [{ id: "c1", cta: wait("waitingOther") }]);
		expect(first.nudge).toEqual([]);
		const second = nudges(first.seen, [{ id: "c1", cta: act("pickStrategy", { name: "Kevin" }) }]);
		expect(second.nudge).toEqual(["c1"]);
		// The same ask again doesn't nudge twice.
		expect(nudges(second.seen, [{ id: "c1", cta: act("pickStrategy", { name: "Kevin" }) }]).nudge).toEqual([]);
	});

	it("nudges for a new ask after another, and for the other hand's pick", () => {
		const seen = new Map([["c1", ctaSignature(act("pickStrategy", { name: "A" }))]]);
		expect(nudges(seen, [{ id: "c1", cta: act("rollCheck", { name: "A" }) }]).nudge).toEqual(["c1"]);
		expect(nudges(seen, [{ id: "c1", cta: act("pickStrategy", { name: "B" }) }]).nudge).toEqual(["c1"]);
	});

	it("a conflict first seen nudges only when fresh", () => {
		expect(nudges(new Map(), [{ id: "c1", cta: act("pickStrategy") }], { fresh: false }).nudge).toEqual([]);
		expect(nudges(new Map(), [{ id: "c1", cta: act("pickStrategy") }]).nudge).toEqual(["c1"]);
	});

	it("forgets conflicts no longer listed", () => {
		const { seen } = nudges(new Map([["gone", "x"]]), [{ id: "c1", cta: wait("waitingNext") }]);
		expect([...seen.keys()]).toEqual(["c1"]);
	});
});

describe("reveal and resolve by themselves (item 2, Q6)", () => {
	it("reveals once both have picked, resolves with every roll in", () => {
		expect(autoStep({ auto: true, stage: "reveal" })).toBe("reveal");
		expect(autoStep({ auto: true, stage: "choose" })).toBeNull();
		expect(autoStep({ auto: true, stage: "roll", rolled: true })).toBe("resolve");
		expect(autoStep({ auto: true, stage: "roll", rolled: false })).toBeNull();
	});

	it("waits on helpers and a tie, and never runs with the setting off or alongside a combat", () => {
		expect(autoStep({ auto: true, stage: "roll", rolled: true, helpersMissing: 1 })).toBeNull();
		expect(autoStep({ auto: true, stage: "roll", rolled: true, tied: true })).toBeNull();
		expect(autoStep({ auto: false, stage: "reveal" })).toBeNull();
		expect(autoStep({ auto: true, combat: true, stage: "reveal" })).toBeNull();
	});

	it("holds the reveal while a side may still call the other's Strategy (Driving Instincts, p194; F-085)", () => {
		expect(autoStep({ auto: true, stage: "reveal", calling: true })).toBeNull();
		expect(autoStep({ auto: true, stage: "roll", rolled: true, calling: true }), "only the reveal waits").toBe("resolve");
		expect(groupAutoStep(true, [{ stage: "reveal" }, { stage: "reveal", calling: true }])).toBeNull();
	});

	it("a group moves only when every pair can", () => {
		expect(groupAutoStep(true, [{ stage: "reveal" }, { stage: "reveal" }])).toBe("reveal");
		expect(groupAutoStep(true, [{ stage: "reveal" }, { stage: "choose" }])).toBeNull();
		expect(groupAutoStep(true, [{ stage: "roll", rolled: true }, { stage: "roll", rolled: true }])).toBe("resolve");
		expect(groupAutoStep(true, [{ stage: "roll", rolled: true }, { stage: "roll", rolled: false }])).toBeNull();
		expect(groupAutoStep(false, [{ stage: "reveal" }])).toBeNull();
		expect(groupAutoStep(true, [])).toBeNull();
	});

	it("a step an undo held waits for its button this round only (M162 item 2)", () => {
		expect(heldStep({ round: 2, autoHeld: { round: 2, step: "reveal" } })).toBe("reveal");
		expect(heldStep({ round: 3, autoHeld: { round: 2, step: "reveal" } })).toBe("");
		expect(heldStep({ round: 2 })).toBe("");
		expect(heldStep(null)).toBe("");
		expect(autoStep({ auto: true, stage: "reveal", held: "reveal" })).toBeNull();
		expect(autoStep({ auto: true, stage: "roll", rolled: true, held: "resolve" })).toBeNull();
		// Held the reveal, the resolve after it still runs by itself.
		expect(autoStep({ auto: true, stage: "roll", rolled: true, held: "reveal" })).toBe("resolve");
	});

	it("a group waits when any pair holds its step", () => {
		expect(groupAutoStep(true, [{ stage: "reveal" }, { stage: "reveal", held: "reveal" }])).toBeNull();
		expect(groupAutoStep(true, [{ stage: "roll", rolled: true }, { stage: "roll", rolled: true, held: "resolve" }])).toBeNull();
		expect(groupAutoStep(true, [{ stage: "roll", rolled: true, held: "reveal" }, { stage: "roll", rolled: true }])).toBe("resolve");
	});

	it("counts a few seconds first", () => {
		expect(AUTO_COUNT.reveal).toBeGreaterThan(0);
		expect(AUTO_COUNT.resolve).toBeGreaterThan(0);
	});
});

describe("the Advantage picker (item 3)", () => {
	it("keeps the counts, within what's offered and earned", () => {
		expect(keptCounts({ lead: 2, room: 1 }, ["lead", "room"], 3)).toEqual({ lead: 2, room: 1 });
		expect(keptCounts({ lead: 2, room: 2 }, ["lead", "room"], 3)).toEqual({ lead: 2, room: 1 });
		expect(keptCounts({ gone: 2, lead: 1.7 }, ["lead"], 3)).toEqual({ lead: 1 });
		expect(keptCounts(null, ["lead"], 2)).toEqual({});
	});

	it("shows each extra choice only while its Advantage has a count", () => {
		expect(pickerExtras({})).toEqual({ roomGrade: false, smashInstead: false, impactTarget: false, wipes: false });
		expect(pickerExtras({ room: 1, impact: 2 })).toEqual({ roomGrade: true, smashInstead: false, impactTarget: true, wipes: false });
		expect(pickerExtras({ lead: 1, silhouette: 1 })).toMatchObject({ smashInstead: true, wipes: true });
	});

	it("tells how many earned Advantages are left untaken", () => {
		expect(untaken({ lead: 1 }, 3)).toBe(2);
		expect(untaken({ lead: 3 }, 3)).toBe(0);
		expect(untaken({}, 0)).toBe(0);
	});
});

describe("helpers who sit a round out (item 4)", () => {
	it("leaves them out of the round's helpers", () => {
		expect(activeHelpers(["a", "b", "c"], ["b"])).toEqual(["a", "c"]);
		expect(activeHelpers(["a"], undefined)).toEqual(["a"]);
	});
});

describe("a hand you can read (item 6)", () => {
	const cards = [
		{ key: "x", blocked: false, advantages: ["lead", "room"], total: 2 },
		{ key: "y", blocked: true, advantages: ["impact"], total: 6 },
		{ key: "z", blocked: false, advantages: "any", total: 2 },
		{ key: "w", blocked: false, advantages: ["lead"], total: -2 }
	];

	it("lists the hand's Advantages for its filter", () => {
		expect(handAdvantages(cards)).toEqual(["lead", "room", "impact"]);
	});

	it("filters out the blocked and by Advantage", () => {
		expect(cards.filter((card) => cardShown(card, { hideBlocked: true })).map((card) => card.key)).toEqual(["x", "z", "w"]);
		expect(cards.filter((card) => cardShown(card, { advantage: "room" })).map((card) => card.key)).toEqual(["x", "z"]);
		expect(cards.filter((card) => cardShown(card, {})).length).toBe(4);
	});
});

describe("the GC's NPC hand (item 7)", () => {
	const cards = [
		{ key: "x", blocked: false, total: 2 },
		{ key: "y", blocked: true, total: 6 },
		{ key: "z", blocked: false, total: 2 },
		{ key: "w", blocked: false, total: -2 }
	];

	it("marks the legal cards with the best modifier", () => {
		expect(bestCards(cards)).toEqual(["x", "z"]);
		expect(bestCards([{ key: "y", blocked: true, total: 1 }])).toEqual([]);
	});

	it("picks at random among the legal only", () => {
		expect(randomCard(cards, () => 0)).toBe("x");
		expect(randomCard(cards, () => 0.99)).toBe("w");
		expect(randomCard([{ key: "y", blocked: true }])).toBeNull();
	});
});

describe("the winner's ending (item 8)", () => {
	it("stays unsettled until a move is taken or passed", () => {
		const ended = { type: "infiltration", status: "ended", winnerRole: "prey", ending: {} };
		const moves = endingMovesFor(ended);
		expect(moves.length).toBeGreaterThan(0);
		expect(endingUnsettled({ status: "ended", ending: {} }, moves)).toBe(true);
		expect(endingMovesFor({ ...ended, ending: { passed: true } })).toEqual([]);
		expect(endingUnsettled({ status: "ended", ending: { passed: true } }, moves)).toBe(false);
		expect(endingUnsettled({ status: "active" }, moves)).toBe(false);
	});
});

describe("one card a round (item 9)", () => {
	it("adds a section, and replaces one of the same part", () => {
		const reveal = { part: "reveal", lines: ["a"] };
		const once = withSection([reveal], { part: "result", lines: ["b"] });
		expect(once.map((entry) => entry.part)).toEqual(["reveal", "result"]);
		const again = withSection(once, { part: "result", lines: ["c"] });
		expect(again).toHaveLength(2);
		expect(again[1].lines).toEqual(["c"]);
		expect(withSection(undefined, reveal)).toEqual([reveal]);
	});
});
