import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { STRATEGIES, findStrategy } from "../../module/rules/conflict-strategies.js";
import { checkStrategy } from "../../module/rules/conflicts.js";
import {
	STAGES,
	activeHand,
	advantageMessage,
	cantTellHint,
	callToAction,
	describeTerm,
	handOrder,
	leadText,
	stageActions,
	stageOf,
	stepStrip,
	strategyCardData
} from "../../module/rules/conflict-view.js";

const en = JSON.parse(readFileSync(new URL("../../languages/en.json", import.meta.url), "utf8"));

/** A stand-in for game.i18n.format: the key, then its data. */
const format = (key, data) => (data ? `${key.split(".").at(-1)}(${Object.values(data).join(",")})` : key.split(".").at(-1));

const conflict = (step, extra = {}) => ({ status: "active", step, picked: { a: false, b: false }, ...extra });

describe("stageOf", () => {
	it("follows the round's step", () => {
		expect(stageOf(conflict("choose"))).toBe("choose");
		expect(stageOf(conflict("choose", { picked: { a: true, b: false } }))).toBe("choose");
		expect(stageOf(conflict("choose", { picked: { a: true, b: true } }))).toBe("reveal");
		expect(stageOf(conflict("roll"))).toBe("roll");
		expect(stageOf(conflict("advantages"))).toBe("advantages");
		expect(stageOf(conflict("prompts"))).toBe("checks");
		expect(stageOf(conflict("outside"))).toBe("next");
		expect(stageOf(conflict("paused"))).toBe("next");
	});

	it("is ended once the conflict is over", () => {
		expect(stageOf({ ...conflict("roll"), status: "ended" })).toBe("ended");
	});
});

describe("stepStrip", () => {
	it("marks the steps before, at and after the stage", () => {
		const strip = stepStrip("roll");
		expect(strip.map((step) => step.key)).toEqual(STAGES);
		expect(strip.map((step) => step.state)).toEqual(["done", "done", "current", "todo", "todo", "todo"]);
	});

	it("marks every step done once the conflict is over", () => {
		expect(stepStrip("ended").every((step) => step.state === "done")).toBe(true);
	});
});

describe("callToAction", () => {
	const sides = (a = {}, b = {}) => ({ a: { name: "Hunters", ...a }, b: { name: "Runner", ...b } });

	it("asks a side's player to pick, then waits on the other side and the GC", () => {
		expect(callToAction({ stage: "choose", isGM: false, sides: sides({ mine: true }) })).toMatchObject({ key: "spycraft.conflict.cta.pickStrategy", tone: "act", data: { name: "Hunters" } });
		expect(callToAction({ stage: "choose", isGM: false, sides: sides({ mine: true, picked: true }) })).toMatchObject({ key: "spycraft.conflict.cta.waitingOther", tone: "wait", data: { name: "Runner" } });
		expect(callToAction({ stage: "reveal", isGM: false, sides: sides({ mine: true, picked: true }, { picked: true }) }).key).toBe("spycraft.conflict.cta.waitingReveal");
	});

	it("tells the GC to reveal once both have picked, or to use the group's buttons", () => {
		const both = sides({ picked: true }, { picked: true });
		expect(callToAction({ stage: "reveal", isGM: true, sides: both }).key).toBe("spycraft.conflict.cta.revealNow");
		expect(callToAction({ stage: "reveal", isGM: true, grouped: true, sides: both }).key).toBe("spycraft.conflict.cta.useGroup");
	});

	it("offers a side's call of the other's Strategy before the reveal, and tells the GC who may still call (Driving Instincts, p194; F-085)", () => {
		expect(callToAction({ stage: "reveal", isGM: false, calls: ["b"], sides: sides({ picked: true }, { mine: true, picked: true }) }))
			.toMatchObject({ key: "spycraft.conflict.cta.callStrategy", tone: "act", data: { name: "Runner", other: "Hunters" } });
		expect(callToAction({ stage: "reveal", isGM: false, calls: ["b"], sides: sides({ mine: true, picked: true }, { picked: true }) }).key).toBe("spycraft.conflict.cta.waitingReveal");
		expect(callToAction({ stage: "reveal", isGM: true, calls: ["b"], sides: sides({ picked: true }, { picked: true }) }))
			.toMatchObject({ key: "spycraft.conflict.cta.revealAfterCall", data: { name: "Runner", other: "Hunters" } });
	});

	it("asks the GC to pick for a side no player runs", () => {
		expect(callToAction({ stage: "choose", isGM: true, sides: sides({ picked: true }, { mine: true }) })).toMatchObject({ key: "spycraft.conflict.cta.pickStrategy", data: { name: "Runner" } });
	});

	it("asks for rolls, then help, then a roll-off or resolution", () => {
		expect(callToAction({ stage: "roll", isGM: false, sides: sides({ mine: true, canRoll: true }) }).key).toBe("spycraft.conflict.cta.rollCheck");
		expect(callToAction({ stage: "roll", isGM: false, sides: sides({ mine: true, rolled: true, helpers: 1 }) }).key).toBe("spycraft.conflict.cta.rollHelp");
		expect(callToAction({ stage: "roll", isGM: false, sides: sides({ mine: true, rolled: true }) }).key).toBe("spycraft.conflict.cta.waitingRolls");
		const rolled = sides({ rolled: true }, { rolled: true });
		expect(callToAction({ stage: "roll", isGM: false, sides: rolled }).key).toBe("spycraft.conflict.cta.waitingResolve");
		expect(callToAction({ stage: "roll", isGM: true, sides: rolled }).key).toBe("spycraft.conflict.cta.resolveNow");
		expect(callToAction({ stage: "roll", isGM: true, tied: true, sides: rolled }).key).toBe("spycraft.conflict.cta.rollOffNow");
	});

	it("asks the winner for Advantages, and everyone else waits", () => {
		expect(callToAction({ stage: "advantages", isGM: false, winner: "a", advantages: 2, sides: sides({ mine: true }) })).toMatchObject({ key: "spycraft.conflict.cta.chooseAdvantages", data: { count: 2 } });
		expect(callToAction({ stage: "advantages", isGM: true, winner: "a", sides: sides() })).toMatchObject({ key: "spycraft.conflict.cta.waitingAdvantages", data: { name: "Hunters" } });
	});

	it("asks for prompted checks, then the GC settles them", () => {
		expect(callToAction({ stage: "checks", isGM: false, prompts: 1, sides: sides() }).key).toBe("spycraft.conflict.cta.makeCheck");
		expect(callToAction({ stage: "checks", isGM: true, prompts: 0, settled: false, sides: sides() }).key).toBe("spycraft.conflict.cta.waitingChecks");
		expect(callToAction({ stage: "checks", isGM: true, prompts: 0, settled: true, sides: sides() }).key).toBe("spycraft.conflict.cta.settleChecks");
	});

	it("calls a quick version's check its own, not an Advantage's (F-046)", () => {
		expect(callToAction({ stage: "checks", isGM: false, prompts: 1, quick: true, sides: sides() }).key).toBe("spycraft.conflict.cta.makeQuickCheck");
		expect(callToAction({ stage: "checks", isGM: false, prompts: 0, quick: true, sides: sides() }).key).toBe("spycraft.conflict.cta.waitingQuickCheck");
		expect(callToAction({ stage: "checks", isGM: true, prompts: 0, settled: true, quick: true, sides: sides() }).key).toBe("spycraft.conflict.cta.settleQuickCheck");
	});

	it("leaves the next round to the GC", () => {
		expect(callToAction({ stage: "next", isGM: true, sides: sides() }).key).toBe("spycraft.conflict.cta.nextRound");
		expect(callToAction({ stage: "next", isGM: true, paused: true, sides: sides() }).key).toBe("spycraft.conflict.cta.passPause");
		expect(callToAction({ stage: "next", isGM: false, sides: sides() }).key).toBe("spycraft.conflict.cta.waitingNext");
	});

	it("says who won once it's over", () => {
		expect(callToAction({ stage: "ended", isGM: false, ended: "Runner wins.", sides: sides() })).toMatchObject({ tone: "done", data: { text: "Runner wins." } });
	});
});

describe("describeTerm", () => {
	it("puts each kind of requirement in words", () => {
		expect(describeTerm({ lead: [1, 2] }, format)).toBe("lead(1,2)");
		expect(describeTerm({ stat: "acceleration", min: 5 }, format)).toBe("stat(acceleration,5)");
		expect(describeTerm({ any: [{ lead: [1, 2] }, { feat: "Daredevil" }] }, format)).toBe("lead(1,2)orfeat(Daredevil)");
		expect(describeTerm({ software: "trace" }, format)).toBe("trace");
	});
});

describe("advantageMessage", () => {
	it("prefers a conflict's own wording and carries the numbers", () => {
		const has = (key) => key === "spycraft.conflict.advantageText.chase.lead";
		expect(advantageMessage("chase", "lead", 3, has)).toEqual({
			name: "spycraft.conflict.advantages.lead",
			text: "spycraft.conflict.advantageText.chase.lead",
			data: { count: 3, amount: 2 }
		});
		expect(advantageMessage("seduction", "lead", 1, has).text).toBe("spycraft.conflict.advantageText.any.lead");
	});
});

describe("leadText", () => {
	const key = "spycraft.conflict.advantageText";
	const texts = en.spycraft.conflict.advantageText;

	it("splits the words a text opens on from the rest", () => {
		expect(leadText(`${key}.chase.crisis`, "Obstacles: everyone rolls: now.")).toEqual({ lead: "Obstacles:", rest: "everyone rolls: now." });
	});

	it("leaves a sentence with a colon in it whole", () => {
		expect(leadText(`${key}.any.silhouette`, texts.any.silhouette)).toEqual({ lead: "", rest: texts.any.silhouette });
	});

	it("finds the opening words of every text listed as having them", () => {
		const led = Object.entries(texts).flatMap(([type, entries]) => Object.entries(entries)
			.map(([name, text]) => leadText(`${key}.${type}.${name}`, text).lead)).filter(Boolean);
		expect(led.sort()).toEqual(["A test of wills:", "False clues:", "Feelings in the open:", "Loyalty and suspicion come to a head:", "Obstacles:"]);
	});
});

describe("strategyCardData", () => {
	it("lists requirements without a verdict when nothing is checked", () => {
		const card = strategyCardData(findStrategy("chase", "clip"));
		expect(card).toMatchObject({ key: "clip", conflict: "chase", modifier: -4, advantages: ["defense", "impact"], blocked: false, unknown: false });
		expect(card.requires).toEqual([{ term: { lead: [1, 2] }, status: "neutral" }]);
	});

	it("rules out a card whose requirement fails, and gives the reason", () => {
		const row = findStrategy("chase", "clip");
		const card = strategyCardData(row, checkStrategy(row, { lead: 5 }));
		expect(card.blocked).toBe(true);
		expect(card.reason).toEqual({ lead: [1, 2] });
		expect(card.requires[0].status).toBe("unmet");
	});

	it("draws a card opened whatever its requirements (Bail Out!, p193) without a failing requirement, and says what opened it (F-088)", () => {
		const row = findStrategy("chase", "longGone");
		const verdict = checkStrategy(row, { lead: 8, stats: { acceleration: 5, turning: 3 } });
		expect(verdict.met).toBe(false);
		const card = strategyCardData(row, { ...verdict, met: true, opened: "bailOut" });
		expect(card.blocked).toBe(false);
		expect(card.reason).toBe(null);
		expect(card.opened).toBe("bailOut");
		expect(card.requires.some((entry) => entry.status === "unmet")).toBe(false);
		expect(strategyCardData(row, verdict).opened, "nothing opened").toBe("");
	});

	it("gives a lock's reason on a card the lock rules out, not a requirement (Ghost in the Machine, p39; p70; F-209)", () => {
		const row = findStrategy("chase", "clip");
		const card = strategyCardData(row, { ...checkStrategy(row, { lead: 1 }), met: false, barred: "different" });
		expect(card.blocked).toBe(true);
		expect(card.barred).toBe("different");
		expect(card.reason).toBe(null);
		expect(strategyCardData(row, { ...checkStrategy(row, { lead: 1 }), barred: "" }).barred).toBe("");
	});

	it("says what isn't known for a requirement it can't check", () => {
		const row = findStrategy("chase", "cutOff");
		const hint = (facts) => {
			const card = strategyCardData(row, checkStrategy(row, facts));
			expect(card.unknown).toBe(true);
			return cantTellHint(card.requires[0].missing, card.unknown, format);
		};
		expect(hint({ lead: 2 })).toBe("cantTellPlay(acceleration, turning)");
		// Turning 4 fails its half, so only Acceleration is in question.
		expect(hint({ lead: 2, stats: { turning: 4 } })).toBe("cantTellPlay(acceleration)");
		const known = strategyCardData(row, checkStrategy(row, { lead: 2, stats: { turning: 7 } }));
		expect(known.requires[0]).not.toHaveProperty("missing");
		expect(cantTellHint(known.requires[0].missing, true, format)).toBe("");
	});

	it("promises nothing for an uncertain requirement on a card another rules out", () => {
		const row = findStrategy("chase", "stunt");
		const card = strategyCardData(row, checkStrategy(row, { lead: 5, feats: [] }));
		const missing = card.requires.flatMap((entry) => entry.missing ?? []);
		expect(card.blocked).toBe(true);
		expect(cantTellHint(missing, card.unknown, format)).toBe("cantTell(acceleration, turning)");
	});

	it("has a word for every requirement that can't be told", () => {
		const known = (key) => key.split(".").reduce((value, part) => value?.[part], en);
		const say = (key, data) => {
			expect(typeof known(key), key).toBe("string");
			return data ? known(key).replace(/\{(\w+)\}/g, (_, name) => data[name]) : known(key);
		};
		let hints = 0;
		for (const row of STRATEGIES) {
			for (const { missing } of checkStrategy(row, { lead: 5 }).terms) {
				if (!missing) continue;
				hints++;
				expect(cantTellHint(missing, true, say)).toMatch(/^Can't tell\. Not known for this side: [^{}]+\. /);
			}
		}
		expect(hints).toBeGreaterThan(20);
	});

	it("keeps a class ability's open Advantage", () => {
		expect(strategyCardData(findStrategy("chase", "thatsImpossible")).advantages).toBe("any");
	});
});

describe("handOrder", () => {
	it("puts playable cards first, then unknown, then blocked, keeping the table's order", () => {
		const cards = [
			{ key: "x", blocked: true }, { key: "y", unknown: true }, { key: "z" }, { key: "w", blocked: true }, { key: "v" }
		];
		expect(handOrder(cards).map((card) => card.key)).toEqual(["z", "v", "y", "x", "w"]);
	});
});

describe("stageActions", () => {
	const actions = (facts) => stageActions({ isGM: true, ...facts }).map((button) => button.action);

	it("gives players no buttons", () => {
		expect(stageActions({ stage: "reveal", isGM: false })).toEqual([]);
	});

	it("reveals once both sides have picked", () => {
		expect(stageActions({ stage: "choose", isGM: true })).toEqual([
			{ action: "reveal", icon: "fa-solid fa-eye", label: "spycraft.conflict.reveal", disabled: true, tooltip: "spycraft.conflict.revealHint" }
		]);
		expect(stageActions({ stage: "reveal", isGM: true })[0].disabled).toBe(false);
	});

	it("rolls off a tie before resolving", () => {
		expect(actions({ stage: "roll" })).toEqual(["resolve"]);
		expect(actions({ stage: "roll", tied: true })).toEqual(["rollOff", "resolve"]);
	});

	it("settles the checks once each has an answer", () => {
		expect(actions({ stage: "checks" })).toEqual([]);
		expect(actions({ stage: "checks", settled: true })).toEqual(["resolvePrompts"]);
	});

	it("starts a chase while the Advantages' checks are still out", () => {
		expect(actions({ stage: "checks", chase: true })).toEqual(["startChase"]);
		expect(actions({ stage: "checks", chase: true, settled: true })).toEqual(["startChase", "resolvePrompts"]);
	});

	it("starts a chase, then moves on or passes a Pause", () => {
		expect(actions({ stage: "next", chase: true })).toEqual(["startChase", "nextRound"]);
		expect(stageActions({ stage: "next", isGM: true, paused: true })[0].label).toBe("spycraft.conflict.passPause");
	});

	it("leaves a grouped pair's reveal, resolve and next round to its group", () => {
		expect(actions({ stage: "reveal", grouped: true })).toEqual([]);
		expect(actions({ stage: "roll", grouped: true, tied: true })).toEqual(["rollOff"]);
		expect(actions({ stage: "next", grouped: true })).toEqual([]);
		expect(actions({ stage: "ended" })).toEqual([]);
	});

	it("offers the quick version before the first round's reveal (p373, p382, p384)", () => {
		expect(actions({ stage: "choose", quick: true })).toEqual(["quickVersion", "reveal"]);
		expect(actions({ stage: "reveal", quick: true, grouped: true })).toEqual(["quickVersion"]);
	});

	it("offers a mismatched chase its single opposed check (p366)", () => {
		// and no rounds to reveal.
		expect(actions({ stage: "choose", mismatched: true })).toEqual(["singleCheck"]);
	});

	it("waits on a quick version's task, with no buttons (p373, p384)", () => {
		expect(stageOf({ status: "active", step: "quick" })).toBe("quick");
		expect(actions({ stage: "quick" })).toEqual([]);
		expect(callToAction({ stage: "quick", isGM: true, sides: {} }).key).toBe("spycraft.conflict.cta.waitingQuick");
		expect(stepStrip("quick").find((entry) => entry.state === "current").key).toBe("roll");
	});

	it("offers a finished chase's winner its ending moves (p369)", () => {
		expect(actions({ stage: "ended", endings: ["surprise", "impact"] })).toEqual(["endSurprise", "endImpact"]);
		expect(actions({ stage: "ended", endings: ["crisis"] })).toEqual(["endCrisis"]);
		expect(stageActions({ stage: "ended", isGM: true, endings: ["crisis"] })[0]).toMatchObject({
			label: "spycraft.conflict.endingMoves.crisis", tooltip: "spycraft.conflict.endingMoves.crisisHint"
		});
		expect(stageActions({ stage: "ended", isGM: false, endings: ["crisis"] })).toEqual([]);
	});

	it("offers the leap aboard after an Impact between vehicles (p369)", () => {
		expect(actions({ stage: "next", leap: true })).toEqual(["leapAboard", "nextRound"]);
		expect(actions({ stage: "checks", leap: true })).toEqual(["leapAboard"]);
		expect(actions({ stage: "ended", leap: true, endings: ["surprise"] })).toEqual(["endSurprise", "leapAboard"]);
	});
});

describe("activeHand", () => {
	const round = { id: "c1", round: 2 };
	const sides = [{ key: "a", picked: true, mine: true }, { key: "b", picked: false, mine: false }];

	it("keeps the hand the user chose this round", () => {
		expect(activeHand(sides, { id: "c1", round: 2, side: "a" }, round)).toBe("a");
	});

	it("forgets a choice from another round or conflict", () => {
		expect(activeHand(sides, { id: "c1", round: 1, side: "a" }, round)).toBe("b");
		expect(activeHand(sides, { id: "c2", round: 2, side: "a" }, round)).toBe("b");
	});

	it("prefers the user's own side still to pick, then any still to pick, then the first", () => {
		expect(activeHand([{ key: "a", picked: false, mine: false }, { key: "b", picked: false, mine: true }], null, round)).toBe("b");
		expect(activeHand([{ key: "a", picked: true, mine: true }, { key: "b", picked: true, mine: true }], null, round)).toBe("a");
		expect(activeHand([], null, round)).toBeNull();
	});
});
