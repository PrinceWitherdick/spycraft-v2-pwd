import { describe, expect, it } from "vitest";
import { SKILLS } from "../../module/config.js";
import { findCheck } from "../../module/rules/checks-table.js";
import {
	DISPOSITIONS,
	DISPOSITION_ORDER,
	automaticShiftAllowed,
	FONDNESS_CHECKS,
	INTIMACY_CHECKS,
	SHIFT_CHECKS,
	dispositionCheck,
	dispositionSteps,
	endSceneDisposition,
	joinsCombat,
	loyaltyChoice,
	missionAfter,
	moveDisposition,
	undoHeldShift,
	newMissionDisposition,
	shiftDisposition,
	snitchKnowledge,
	softenedShift,
	strongestDisposition
} from "../../module/rules/disposition.js";

describe("Table 7.14 (p459)", () => {
	it("runs Helpful to Adversarial through Neutral", () => {
		expect(DISPOSITION_ORDER).toEqual(["helpful", "supportive", "friendly", "intrigued", "neutral", "aloof", "unfriendly", "hostile", "adversarial"]);
	});

	it("counts as shifting checks those p459 lists and those whose own text shifts one (p134–147)", () => {
		// p459: Influence, Persuasion, Domination, Slander, Endorsement (and Seduction, a Dramatic Conflict).
		const listed = ["impress.influence", "impress.persuasion", "intimidate.domination", "manipulate.slander", "networking.endorsement"];
		// The check descriptions: the same without Persuasion, and with Performance for a crowd.
		const written = ["impress.influence", "impress.performance", "intimidate.domination", "manipulate.slander", "networking.endorsement"];
		expect([...SHIFT_CHECKS].sort()).toEqual([...new Set([...listed, ...written])].sort());
		// Not every check a disposition changes.
		for (const key of ["intimidate.coercion", "bluff.deception", "streetwise.haggle"]) expect(SHIFT_CHECKS).not.toContain(key);
	});

	it("names only real checks", () => {
		for (const key of [...INTIMACY_CHECKS, ...FONDNESS_CHECKS, ...SHIFT_CHECKS]) {
			const [skill, check] = key.split(".");
			expect(SKILLS, key).toHaveProperty(skill);
			expect(findCheck(skill, check), key).toBeTruthy();
		}
	});

	it("changes Intimacy and Fondness checks", () => {
		expect(dispositionCheck("bluff", "deception", "friendly")).toEqual({ column: "intimacy", modifier: -4, threat: 0, error: 1 });
		expect(dispositionCheck("impress", "persuasion", "friendly")).toEqual({ column: "fondness", modifier: 2, threat: 1, error: 0 });
		expect(dispositionCheck("impress", "persuasion", "hostile")).toEqual({ column: "fondness", modifier: -4, threat: 0, error: 2 });
		expect(dispositionCheck("impress", "persuasion", "supportive", { bonus: 1 }).modifier).toBe(5);
		expect(dispositionCheck("impress", "persuasion", "aloof", { bonus: 1 }).modifier).toBe(-1);
		expect(dispositionCheck("notice", "awareness", "helpful")).toBeNull();
	});
});

describe("shifting (p459)", () => {
	it("moves no more than 2 grades from the mission's start", () => {
		expect(shiftDisposition({ grade: "neutral", steps: 1 })).toEqual({ grade: "intrigued", limited: false });
		expect(shiftDisposition({ grade: "intrigued", start: "neutral", steps: 2 })).toEqual({ grade: "friendly", limited: true });
		expect(shiftDisposition({ grade: "neutral", start: "neutral", steps: -3 })).toEqual({ grade: "unfriendly", limited: true });
		expect(shiftDisposition({ grade: "helpful", steps: 1 })).toEqual({ grade: "helpful", limited: false });
		expect(dispositionSteps("neutral", "friendly")).toBe(2);
	});

	it("records a move's start and how long its grades last", () => {
		const first = moveDisposition({ actor: "a", grade: "neutral", start: "" }, { steps: 1, lasts: "scene" });
		expect(first).toEqual({ entry: { actor: "a", grade: "intrigued", start: "neutral", scene: 1 }, moved: 1, limited: false });
		const second = moveDisposition(first.entry, { steps: 3, lasts: "mission" });
		expect(second).toEqual({ entry: { actor: "a", grade: "friendly", start: "neutral", scene: 1, temporary: 1 }, moved: 1, limited: true });
	});

	it("sets a grade outright past the limit, as the GC may", () => {
		expect(moveDisposition({ grade: "neutral", start: "neutral" }, { to: "helpful" })).toEqual({
			entry: { grade: "helpful", start: "neutral", temporary: 0, scene: 0 }, moved: 4, limited: false
		});
	});
});

describe("loyalty, combat and priority", () => {
	it("sides with the strongest feeling first, and settles for the last", () => {
		const sides = [{ id: "a", grade: "neutral" }, { id: "b", grade: "friendly" }, { id: "c", grade: "aloof" }];
		expect(loyaltyChoice(sides, [15, 9]).id).toBe("a");
		expect(loyaltyChoice(sides, [14]).id).toBe("b");
		expect(loyaltyChoice(sides, [15, 11]).id).toBe("c");
		expect(loyaltyChoice([{ id: "a", grade: "hostile" }], [5]).id).toBeNull();
		expect(loyaltyChoice([{ id: "a", grade: "hostile" }], [4]).id).toBe("a");
	});

	it("joins a fight on the disposition's roll", () => {
		expect(joinsCombat("friendly", 6)).toBe(true);
		expect(joinsCombat("friendly", 7)).toBe(false);
		expect(strongestDisposition(["intrigued", "hostile", "neutral"])).toBe("hostile");
		expect(strongestDisposition(["friendly", "unfriendly"])).toBe("friendly");
	});

	it("scales a check's time by each grade's Priority", () => {
		const priority = Object.fromEntries(Object.entries(DISPOSITIONS).map(([grade, row]) => [grade, row.priority]));
		expect(priority).toEqual({
			helpful: 1 / 4, supportive: 1 / 3, friendly: 1 / 2, intrigued: 3 / 4, neutral: 1, aloof: 1.5, unfriendly: 2, hostile: 3, adversarial: 4
		});
	});
});

describe("snitches (Table 7.15, p462)", () => {
	it("gives what the margin earns, within the NPC's Competence and role", () => {
		expect(snitchKnowledge({ margin: 34, competence: 3 })).toBe(3);
		expect(snitchKnowledge({ margin: 34, competence: 9, villain: "henchman" })).toBe(8);
		expect(snitchKnowledge({ margin: 34, competence: 9 })).toBe(3);
		expect(snitchKnowledge({ margin: 4, competence: 5 })).toBe(1);
		expect(snitchKnowledge({ margin: -1, competence: 5 })).toBe(0);
	});

	it("caps the grade by villain rank: III for others, VII for minions, X for henchmen and masterminds", () => {
		const at40 = (villain) => snitchKnowledge({ margin: 40, competence: 10, villain });
		expect([at40("standard"), at40("minion"), at40("henchman"), at40("mastermind")]).toEqual([3, 7, 9, 9]);
		expect(snitchKnowledge({ margin: 41, competence: 10, villain: "mastermind" })).toBe(10);
	});
});

describe("a social check's holds (M27)", () => {
	const holds = [
		{ check: "deception", steps: 1, lasts: "scene", endsOn: "fail", after: 0 },
		{ check: "domination", steps: 1, lasts: "mission", endsOn: "", after: -2 }
	];

	it("ends those lasting the scene as it ends", () => {
		const entry = endSceneDisposition({ grade: "friendly", scene: 0, holds });
		expect(entry.grade).toBe("intrigued");
		expect(entry.holds).toEqual([holds[1]]);
	});

	it("ends the rest with the mission, Domination's worse grade for good", () => {
		// Neutral, raised to Intrigued by the Domination, then Friendly by the Deception.
		expect(newMissionDisposition({ grade: "friendly", start: "neutral", holds }).grade).toBe("unfriendly");
	});
});

describe("automatic shifts (p459)", () => {
	it("allows one ability's shift a mission", () => {
		expect(automaticShiftAllowed(0, "3")).toBe(true);
		expect(automaticShiftAllowed(3, "3")).toBe(false);
		expect(automaticShiftAllowed(2, 3)).toBe(true);
	});
});

describe("No Hard Feelings softens Domination's aftermath (p79, p137; F-222)", () => {
	it("takes a grade off the drop below where the check found it", () => {
		expect(softenedShift({ steps: 1, lasts: "scene", after: -1 }, { cut: 1 })).toEqual({ steps: 1, lasts: "scene", after: 0 });
		expect(softenedShift({ steps: 1, lasts: "mission", after: -2 }, { cut: 1 })).toEqual({ steps: 1, lasts: "mission", after: -1 });
	});

	it("from Level 8, keeps what's left only until the mission ends", () => {
		const shift = softenedShift({ steps: 1, lasts: "mission", after: -2 }, { cut: 1, undone: true });
		expect(shift).toEqual({ steps: 1, lasts: "mission", after: -1, afterLasts: "mission" });
		// Neutral, dominated up to Intrigued: as the hold ends it drops to Aloof, for the mission only.
		const hold = { check: "domination", steps: 1, lasts: "scene", endsOn: "", after: -1, afterLasts: "mission" };
		const ended = endSceneDisposition({ grade: "intrigued", start: "neutral", scene: 0, holds: [hold] });
		expect(ended.grade).toBe("aloof");
		expect(ended.temporary).toBe(-1);
		expect(missionAfter([hold])).toBe(-1);
		expect(newMissionDisposition(ended).grade).toBe("neutral");
	});

	it("leaves a shift with no aftermath as it was", () => {
		expect(softenedShift({ steps: -2 }, { cut: 1 })).toEqual({ steps: -1, lasts: null });
	});
});

describe("True Believer's grades last its Charisma minutes (p33; F-258)", () => {
	it("are kept past a scene's end, and taken back by what still holds of them as the minutes run out", () => {
		const swayed = moveDisposition({ actor: "a", grade: "neutral", start: "" }, { steps: 2, lasts: "mission" }).entry;
		expect(swayed).toMatchObject({ grade: "friendly", temporary: 2 });
		expect(swayed.scene ?? 0, "nothing a scene's end takes back").toBe(0);
		expect(undoHeldShift(swayed, 2, "mission")).toMatchObject({ grade: "neutral", temporary: 0 });
		// A mission's end took it back already: nothing more goes.
		expect(undoHeldShift({ ...swayed, grade: "neutral", temporary: 0 }, 2, "mission")).toBeNull();
		// Only what still holds of it.
		expect(undoHeldShift({ ...swayed, grade: "intrigued", temporary: 1 }, 2, "mission")).toMatchObject({ grade: "neutral", temporary: 0 });
	});
});
