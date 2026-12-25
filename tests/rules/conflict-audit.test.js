// The Dramatic Conflicts audit of 2026-12 (docs/ROADMAP.md M212): each conflict read against its chapter again.
import { describe, expect, it } from "vitest";
import { cardOutcome } from "../../module/rules/check-card.js";
import { resolveCheck } from "../../module/rules/checks.js";
import { QUICK_VERSIONS } from "../../module/rules/conflict-endings.js";
import { findStrategy } from "../../module/rules/conflict-strategies.js";
import { describeTerm } from "../../module/rules/conflict-view.js";
import {
	MANHUNT_SPENDING,
	demandFavor,
	heldAbilities,
	interrogationStartingLead,
	oneSpendingBand,
	situationModifiers,
	takesPart,
	termMet,
	worseDuress
} from "../../module/rules/conflicts.js";
import { hackingSoftware, hackingSoftwareKind } from "../../module/rules/electronics.js";
import { CALLED_OFF, barredBy, conflictBars } from "../../module/rules/intel.js";
import { enginePowered } from "../../module/rules/vehicle-qualities.js";
import { trappedIn } from "../../module/rules/vehicles.js";

describe("a threat in a Dramatic Conflict's opposed check (p365, p90)", () => {
	const roll = { natural: 20, bonus: 15, cap: 25, threat: 20, error: 1 };

	it("lifts the result cap on any other check", () => {
		expect(resolveCheck(roll).result).toBe(35);
	});

	it("doesn't lift it on a conflict round's check, where threats do nothing", () => {
		expect(resolveCheck({ ...roll, threatLiftsCap: false }).result).toBe(25);
		const card = { ...roll, dc: null, take: 0, mode: "active", boostable: true, threatCost: 1, boosts: [], threatDice: 0, errorDice: 0 };
		expect(cardOutcome({ ...card, conflict: { id: "c", round: 1, side: "a", prompt: null } }).result).toBe(25);
		// A check the conflict calls for (a Crisis) is a check like any other.
		expect(cardOutcome({ ...card, conflict: { id: "c", round: 1, side: "a", prompt: "p" } }).result).toBe(35);
	});
});

describe("an interrogation's duress and repeat (Table 6.11, p383–384)", () => {
	it("never lowers the duress an act finds", () => {
		expect(worseDuress("none", "actViolence")).toBe("actViolence");
		expect(worseDuress("threatTorture", "actViolence")).toBe("actViolence");
		expect(worseDuress("actTorture", "actViolence")).toBe("actTorture");
		expect(worseDuress("actKilling", "actViolence")).toBe("actKilling");
		expect(worseDuress("actViolence", "actTorture")).toBe("actTorture");
	});

	it("takes 2 off once for a Prey cracked before, at least 1", () => {
		expect(interrogationStartingLead("moderate", true)).toBe(3);
		expect(interrogationStartingLead("none", true)).toBe(1);
	});
});

describe("a manhunt's publicity and spending (p384–388)", () => {
	const parties = { predator: ["Actor.hunter"], prey: ["Actor.fox"] };

	it("gives a hunt called off for publicity the Prey's escape for the scene too", () => {
		const bars = conflictBars("manhunt", "prey", parties, CALLED_OFF, { scene: 4 });
		expect(bars).toHaveLength(2);
		expect(bars[0]).toMatchObject({ any: true, against: ["Actor.hunter"] });
		expect(bars[1]).toMatchObject({ scene: 4, by: ["Actor.fox"] });
		// Another hunter can't find the Prey this scene.
		expect(barredBy(bars, "manhunt", { predator: ["Actor.other"], prey: ["Actor.fox"] }, { scene: 4 })).toBe(bars[1]);
		expect(conflictBars("manhunt", "prey", parties, "spycraft.conflict.leadDecides", { scene: 4 })).toHaveLength(1);
		expect(conflictBars("seduction", "prey", parties)).toHaveLength(1);
	});

	it("counts one money-spent band at most", () => {
		expect(oneSpendingBand({ spentThousands: 1, spentFiftyThousandsPlus: 1 }, "spentThousands")).toMatchObject({ spentThousands: 1, spentFiftyThousandsPlus: 0 });
		expect(oneSpendingBand({ spentThousands: 1, spentTensOfThousands: 1, hated: 1 })).toEqual({ spentThousands: 0, spentTensOfThousands: 1, hated: 1 });
		const conflict = { type: "manhunt", predator: "a", sides: { a: {}, b: {} }, setup: { modifiers: { spentThousands: 1, spentTensOfThousands: 1 } } };
		const rows = situationModifiers(conflict, "prey").filter((row) => MANHUNT_SPENDING.includes(row.label));
		expect(rows).toEqual([{ label: "spentTensOfThousands", value: -4, error: 0 }]);
	});
});

describe("chases (p366–369, p83)", () => {
	it("gives Smash only to an aircraft with an engine", () => {
		expect(enginePowered([{ code: "VTL" }])).toBe(true);
		expect(enginePowered([{ code: "UNP" }])).toBe(false);
		expect(enginePowered([{ code: "WND" }, { code: "VTL" }])).toBe(false);
	});

	it("opens That's Impossible! to Insane Stunt on foot or in a personal vehicle alone", () => {
		const [term] = findStrategy("chase", "thatsImpossible").requires;
		const stuntman = { abilities: ["insane stunt"], role: "predator" };
		expect(heldAbilities(term, { ...stuntman, mode: "foot" })).toEqual(["insane stunt"]);
		expect(heldAbilities(term, { ...stuntman, mode: "personal" })).toEqual(["insane stunt"]);
		expect(termMet(term, { ...stuntman, mode: "vehicle" })).toBe(false);
		expect(termMet(term, { ...stuntman, mode: "crewed" })).toBe(false);
		// That's Impossible! itself works in anything.
		expect(termMet(term, { abilities: ["that's impossible"], role: "prey", mode: "vehicle" })).toBe(true);
		const text = describeTerm(term, (key, data) => (data ? `${key}:${JSON.stringify(data)}` : key));
		expect(text).toContain("spycraft.conflict.requires.onlyIn");
	});

	it("keeps a trapped vehicle where it is for the scene it was trapped in (p369)", () => {
		expect(trappedIn({ scene: 3 }, 3)).toBe(true);
		expect(trappedIn({ scene: 3 }, 4)).toBe(false);
		expect(trappedIn(null, 3)).toBe(false);
	});
});

describe("hacking's software (p279, p373–376)", () => {
	it("reads Trace, Probe and Security from the programs running", () => {
		expect(hackingSoftwareKind("Software, Trace")).toBe("trace");
		expect(hackingSoftwareKind("Software, Anti-Virus")).toBeNull();
		expect(hackingSoftware([
			{ name: "Software, Trace", power: 6 }, { name: "Software, Trace", power: 8 }, { name: "Software, Security", power: 4 }, { name: "Software, Virus", power: 9 }
		])).toEqual({ trace: 8, probe: 0, security: 4 });
		expect(hackingSoftware()).toEqual({ trace: 0, probe: 0, security: 0 });
	});

	it("keeps hacking's tags on the quick version's checks (p373)", () => {
		expect(QUICK_VERSIONS.hacking.tags).toEqual(["CNC", "HDO", "VIS"]);
	});
});

describe("a seduction's favors (p389, p492)", () => {
	const conflict = (status) => ({ status, lead: 5, round: 2, predator: "a", duration: 3600, sides: { a: { favors: [{ penalty: -6, round: 1 }] }, b: {} } });

	it("move the Lead while the seduction runs", () => {
		expect(demandFavor(conflict("active"), "a").conflict.lead).toBe(6);
	});

	it("may be called in after it ends, with no Lead to move", () => {
		const result = demandFavor(conflict("ended"), "a");
		expect(result.conflict.lead).toBe(5);
		expect(result.conflict.sides.a.favors).toEqual([]);
		expect(result.seconds).toBe(0);
	});
});

describe("Therapy and R&R wait for a Dramatic Conflict (p145, p151)", () => {
	const running = [{ status: "active", sides: { a: { roller: "Actor.a", actors: ["Actor.a", "Actor.b"], helpers: ["Actor.b"] }, b: { roller: "", actors: ["Actor.c"] } } }];

	it("knows who takes part in one", () => {
		expect(takesPart(running, "Actor.b")).toBe(true);
		expect(takesPart(running, "Actor.c")).toBe(true);
		expect(takesPart(running, "Actor.d")).toBe(false);
		expect(takesPart([{ ...running[0], status: "ended" }], "Actor.a")).toBe(false);
		expect(takesPart(running, "")).toBe(false);
	});
});
