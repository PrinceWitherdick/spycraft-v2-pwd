import { describe, expect, it } from "vitest";
import { FOCUS_OPTIONS } from "../../module/config.js";
import { DC_TABLES } from "../../module/rules/dc-tables.js";
import {
	INNUENDO_KEEP_SECONDS,
	COMMONALITIES,
	MEDIATION_MINUTES,
	REGIONS,
	communicationResult,
	communicationTime,
	innuendoMessage,
	innuendoReadings,
	keptInnuendo,
	keptOutcome,
	languageKey,
	languagesInForce,
	linguisticsRefusal,
	linguisticsResult,
	mediationDc,
	mediationMinutes,
	mediationResult,
	mediationSide,
	regionKey,
	speakersShare,
	sportsInjury,
	sportsShift,
	startingLanguages,
	talksMinutes
} from "../../module/rules/talk.js";

describe("regions and shared tongues (p125–126)", () => {
	it("reads every Cultures focus as one of Table 2.27's regions", () => {
		expect(FOCUS_OPTIONS.cultures.map(regionKey)).toEqual(expect.arrayContaining(REGIONS));
		expect(FOCUS_OPTIONS.cultures.map(regionKey).every(Boolean)).toBe(true);

		expect(regionKey("  northern   america ")).toBe("northernAmerica");
		expect(regionKey("Atlantis")).toBe("");
	});

	it("lets speakers share a focus, with an NPC's home region counting as one", () => {
		expect(speakersShare({ focuses: ["Western Europe"] }, { region: "westernEurope" })).toBe(true);
		expect(speakersShare({ focuses: ["Western Europe"] }, { region: "easternAsia" })).toBe(false);
		expect(speakersShare({ focuses: ["Western Europe", "Oceania"] }, { focuses: ["oceania"] })).toBe(true);
		// With nothing recorded on one side, there's no telling.
		expect(speakersShare({ focuses: ["Western Europe"] }, {})).toBeNull();
	});

	it("compares languages under the Linguistics rule, falling back on cultures when one side records none", () => {
		const ours = { focuses: ["Western Europe"], languages: ["French", "Basque"] };
		expect(speakersShare(ours, { region: "westernEurope", languages: ["German"] }, { linguistics: true })).toBe(false);
		expect(speakersShare(ours, { region: "easternAsia", languages: [" basque"] }, { linguistics: true })).toBe(true);
		expect(speakersShare(ours, { region: "westernEurope" }, { linguistics: true })).toBe(true);
		// Without the rule, languages are ignored.
		expect(speakersShare(ours, { region: "westernEurope", languages: ["German"] })).toBe(true);
	});
});

describe("Communication (p125–126)", () => {
	it("takes Table 2.27's time, a grade simpler with a threat", () => {
		expect(communicationTime("simple", "success")).toBe("half");
		expect(communicationTime("simple", "threat")).toBe("free");
		expect(communicationTime("average", "threat")).toBe("half");
		expect(communicationTime("detailed", "success")).toBe("twoFull");
		expect(communicationTime("detailed", "threat")).toBe("full");
		expect(communicationTime("monologue", "success")).toBe("monologue");
		expect(communicationTime("monologue", "threat")).toBe("monologueHalved");
	});

	it("finds a rhythm on a critical success and garbles on an error", () => {
		expect(communicationResult("criticalSuccess", "average")).toEqual({ conveyed: true, time: "full", rhythm: true, garble: null });
		expect(communicationResult("failure", "average")).toEqual({ conveyed: false, time: null, rhythm: false, garble: null });
		expect(communicationResult("error", "simple").garble).toBe("humorous");
		expect(communicationResult("criticalFailure", "simple").garble).toBe("insulting");
	});
});

describe("Innuendo (p160–161)", () => {
	const takers = (sender, ...others) => [
		{ id: "s", role: "sender", tier: sender },
		...others.map(([id, role, tier]) => ({ id, role, tier }))
	];

	it("reads a message's DC and error range from Table 2.42, never a monologue", () => {
		expect(innuendoMessage("detailed")).toEqual({ grade: "detailed", dc: 30, error: 2 });
		expect(innuendoMessage("simple")).toEqual({ grade: "simple", dc: 15, error: 0 });
		expect(innuendoMessage("monologue")).toEqual({ grade: "simple", dc: 15, error: 0 });
	});

	it("lets recipients understand a sent message, or only notice a failed one", () => {
		const sent = innuendoReadings(takers("success", ["a", "recipient", "success"], ["b", "recipient", "failure"]));
		expect(sent.complete).toBe(true);
		expect(sent.readings).toEqual([{ id: "a", reading: "understood" }, { id: "b", reading: "missed" }]);
		const garbled = innuendoReadings(takers("error", ["a", "recipient", "threat"]));
		expect(garbled.readings).toEqual([{ id: "a", reading: "noticed" }]);
		expect(garbled.garble).toBe("humorous");
		expect(innuendoReadings(takers("criticalFailure", ["a", "recipient", "failure"])).garble).toBe("insulting");
	});

	it("lets an eavesdropping NPC understand on a success, whatever the sender rolled", () => {
		const result = innuendoReadings(takers("failure", ["n", "eavesdropper", "success"], ["m", "eavesdropper", "error"]));
		expect(result.readings).toEqual([{ id: "n", reading: "understood" }, { id: "m", reading: "missed" }]);
	});

	it("waits for the sender before reading a recipient", () => {
		const result = innuendoReadings(takers(null, ["a", "recipient", "success"]));
		expect(result.complete).toBe(false);
		expect(result.readings).toEqual([{ id: "a", reading: null }]);
	});

	it("keeps a threat's result for a minute and a critical success's for the scene, with the same people", () => {
		const earlier = [
			{ at: 100, scene: 3, takers: [{ id: "a", tier: "criticalSuccess", result: 31, bonus: 8 }, { id: "b", tier: "success", result: 20, bonus: 5 }] },
			{ at: 500, scene: 3, takers: [{ id: "a", tier: "threat", result: 26, bonus: 8 }, { id: "c", tier: "success", result: 18, bonus: 2 }] }
		];
		expect(keptInnuendo("a", earlier, { at: 500 + INNUENDO_KEEP_SECONDS, scene: 3, others: ["c"] })).toEqual({ result: 26, bonus: 8, lasts: "minute" });
		// A minute on, the threat's lapsed, but the scene's critical success holds with b.
		expect(keptInnuendo("a", earlier, { at: 600, scene: 3, others: ["c"] })).toBeNull();
		expect(keptInnuendo("a", earlier, { at: 900, scene: 3, others: ["b", "c"] })).toEqual({ result: 31, bonus: 8, lasts: "scene" });
		expect(keptInnuendo("a", earlier, { at: 900, scene: 4, others: ["b"] })).toBeNull();
		expect(keptInnuendo("b", earlier, { at: 120, scene: 3, others: ["a"] })).toBeNull();
	});

	it("reads a kept result against the new DC", () => {
		expect(keptOutcome({ result: 26, bonus: 8 }, 30).success).toBe(false);
		expect(keptOutcome({ result: 26, bonus: 8 }, 20)).toMatchObject({ success: true, threat: false, kept: true });
	});
});

describe("Mediation (p147)", () => {
	it("rolls a small side at its best bonus and a crowd at its Personnel Rating", () => {
		expect(mediationSide([{ bonus: 3 }, { bonus: 7 }, { bonus: 5 }])).toMatchObject({ people: 3, crowd: null, bonus: 7, error: 0, best: 1 });
		const crowd = mediationSide([{ bonus: 2, people: 60 }]);
		expect(crowd).toMatchObject({ people: 60, bonus: 15, error: 1, best: -1 });
		expect(crowd.crowd.rating).toBe(3);
		// Ten people one by one are a crowd too.
		expect(mediationSide(Array.from({ length: 10 }, () => ({ bonus: 9 }))).bonus).toBe(5);
	});

	it("takes 15 minutes, or a crowd's bonus in hours, halved by a threat and quartered by a critical success", () => {
		expect(mediationMinutes([{ crowd: null }, { crowd: null }])).toBe(MEDIATION_MINUTES);
		expect(mediationMinutes([{ crowd: { bonus: 10 } }, { crowd: { bonus: 5 } }])).toBe(600);
		expect(talksMinutes(15, "success")).toBe(15);
		expect(talksMinutes(15, "threat")).toBe(7);
		expect(talksMinutes(600, "criticalSuccess")).toBe(150);
	});

	it("must beat every side, a tie going to the higher bonus", () => {
		expect(mediationDc([{ result: 18, bonus: 4 }, null], 6)).toEqual({ dc: null, complete: false });
		expect(mediationDc([{ result: 18, bonus: 4 }, { result: 17, bonus: 9 }], 6)).toEqual({ dc: 18, complete: true });
		expect(mediationDc([{ result: 18, bonus: 4 }, { result: 18, bonus: 9 }], 6).dc).toBe(19);
	});

	it("brings agreement on a success, and informers on an error", () => {
		expect(mediationResult("threat", 15)).toEqual({ agreed: true, minutes: 7, notes: ["jointAction"] });
		expect(mediationResult("error", 15).notes).toEqual(["noCommonGround", "opportunist", "informsIfQuestioned"]);
		expect(mediationResult("criticalFailure", 15).notes).toContain("informsAtOnce");
	});
});

describe("Sports (p119)", () => {
	it("moves onlookers a grade on a threat or an error, until the scene ends or the next check turns", () => {
		expect(sportsShift("threat")).toEqual({ steps: 1, lasts: "scene", endsOn: "fail" });
		expect(sportsShift("error")).toEqual({ steps: -1, lasts: "scene", endsOn: "succeed" });
		expect(sportsShift("criticalSuccess")).toBeNull();
	});

	it("injures for 1d8 a die spent on a critical failure, 4d8 at most", () => {
		expect(sportsInjury("criticalFailure", 2)).toBe("2d8");
		expect(sportsInjury("criticalFailure", 7)).toBe("4d8");
		expect(sportsInjury("error", 2)).toBeNull();
	});
});

describe("Linguistics (p126)", () => {
	it("reads the Linguistics Table's rows", () => {
		expect(COMMONALITIES).toEqual(["common", "uncommon", "rare", "obscure"]);
		expect(DC_TABLES.linguistics.groups[0].rows.find((row) => row.key === "rare")).toMatchObject({ dc: 30, error: 2 });
	});

	it("starts an agent with Int bonus + 1 languages, at least one", () => {
		expect(startingLanguages(2)).toBe(3);
		expect(startingLanguages(-3)).toBe(1);
	});

	it("gets by for the scene, the mission or for good, or garbles speech", () => {
		expect(linguisticsResult("success")).toEqual({ lasts: "scene", garbled: false });
		expect(linguisticsResult("threat").lasts).toBe("mission");
		expect(linguisticsResult("criticalSuccess").lasts).toBe("forever");
		expect(linguisticsResult("failure")).toEqual({ lasts: null, garbled: false });
		expect(linguisticsResult("criticalFailure")).toEqual({ lasts: "mission", garbled: true });
	});

	it("speaks what's known and what it gets by in, while that lasts", () => {
		const tried = {
			basque: { name: "Basque", lasts: "scene", garbled: false, scene: 4, mission: 2 },
			swahili: { name: "Swahili", lasts: "mission", garbled: false, scene: 1, mission: 2 },
			navajo: { name: "Navajo", lasts: "mission", garbled: true, scene: 1, mission: 2 },
			aramaic: { name: "Aramaic", lasts: null, garbled: false, scene: 1, mission: 2 }
		};
		const now = languagesInForce({ known: ["English"], tried, scene: 4, mission: 2 });
		expect(now.speaks).toEqual(["English", "Basque", "Swahili"]);
		expect(now.garbled).toEqual([{ name: "Navajo", lasts: "mission" }]);
		expect(languagesInForce({ known: ["English"], tried, scene: 5, mission: 3 }).speaks).toEqual(["English"]);
	});

	it("allows one try at a language not known", () => {
		const tried = { basque: { name: "Basque" } };
		expect(linguisticsRefusal(" BASQUE", { known: [], tried })).toBe("tried");
		expect(linguisticsRefusal("english", { known: ["English"], tried })).toBe("known");
		expect(linguisticsRefusal("", { known: [], tried })).toBe("unnamed");
		expect(linguisticsRefusal("Croatian", { known: ["English"], tried })).toBeNull();
		expect(languageKey("  Ancient   Greek ")).toBe("ancient greek");
		expect(languageKey("St. Lucian Creole")).toBe("st lucian creole");
	});
});
