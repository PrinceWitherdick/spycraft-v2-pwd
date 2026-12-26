import { describe, expect, it } from "vitest";
import {
	CORE_COMMANDS,
	SEARCH_TIMES,
	SEARCH_TOPICS,
	SEIZE_DEVICE,
	STOP_PROGRAM,
	commandsFor,
	lockModesFor,
	offeredCommands,
	searchMinutes
} from "../../module/rules/core-commands.js";
import { barredBy, conflictBars, CALLED_OFF, heldFromOwner, sceneBarsEnded } from "../../module/rules/intel.js";
import { quickInterrogation } from "../../module/rules/conflict-endings.js";
import { moneyIncentiveBonus, moneyOffer, situationModifiers } from "../../module/rules/conflicts.js";
import { personalShiftSign } from "../../module/rules/conflict-play.js";

// M159: the other conflicts against the book (docs/plans/m157-m162.md). Page numbers are PDF pages.

describe("Seize Control (p375; M159 item 1)", () => {
	const base = { poweredDown: false, foreign: [], programs: [], stored: [], winner: [] };

	it("runs or stops a program, or takes a device", () => {
		expect(commandsFor("seize")).toEqual(["executeProgram", STOP_PROGRAM, SEIZE_DEVICE]);
	});

	it("may start a program from the winner's own computer, or one the target's owner holds idle", () => {
		expect(offeredCommands("seize", base)).toEqual([SEIZE_DEVICE]);
		expect(offeredCommands("seize", { ...base, winner: [{ id: "w" }] })).toContain("executeProgram");
		expect(offeredCommands("seize", { ...base, stored: [{ id: "s" }] })).toContain("executeProgram");
	});

	it("leaves the winner's own programs to Seize Control: a controller runs only what's resident", () => {
		expect(offeredCommands("control", { ...base, winner: [{ id: "w" }] })).not.toContain("executeProgram");
		expect(offeredCommands("control", { ...base, stored: [{ id: "s" }] })).toContain("executeProgram");
	});

	it("a device can't be seized on a computer that's off", () => {
		expect(offeredCommands("seize", { ...base, poweredDown: true })).toEqual([]);
	});
});

describe("a won system (p376; M159 item 2)", () => {
	const effects = [
		{ kind: "control", by: ["Actor.hacker"], system: "Item.box", computer: "Item.box" },
		{ kind: "backDoor", by: ["Actor.other"], system: "Item.safe" }
	];

	it("is held from its owner by the invader who won it", () => {
		expect(heldFromOwner(effects, "Item.box", ["Actor.owner"])).toMatchObject({ by: ["Actor.hacker"] });
	});

	it("is the owner's again once they hold it themselves, after a hack back", () => {
		const back = [{ kind: "control", by: ["Actor.owner"], system: "Item.box", computer: "Item.box" }];
		expect(heldFromOwner(back, "Item.box", ["Actor.owner"])).toBeNull();
		// Their organization counts as theirs.
		const org = [{ kind: "control", by: ["Actor.org"], system: "Item.box", computer: "Item.box" }];
		expect(heldFromOwner(org, "Item.box", ["Actor.owner", "Actor.org"])).toBeNull();
	});

	it("says nothing of another computer, or a back door", () => {
		expect(heldFromOwner(effects, "Item.safe", ["Actor.owner"])).toBeNull();
		expect(heldFromOwner(effects, "", ["Actor.owner"])).toBeNull();
	});
});

describe("the Core Command Advantage and Authorize/Restrict User (p375–376; M159 item 3)", () => {
	it("lets the Advantage authorize, never restrict", () => {
		expect(CORE_COMMANDS.authorizeUser.lockOut).toBe(false);
		expect(commandsFor("advantage")).toContain("authorizeUser");
		expect(lockModesFor("advantage")).toEqual(["authorize"]);
	});

	it("lets anyone else do both", () => {
		for (const grant of ["owner", "control", "probe"]) expect(lockModesFor(grant)).toEqual(["restrict", "authorize"]);
	});

	it("still keeps a purge, a power down and a network change from the Advantage", () => {
		for (const key of ["purge", "powerDown", "changeNetwork"]) expect(CORE_COMMANDS[key].lockOut, key).toBe(true);
	});
});

describe("Search System's breadth (Table 2.33, p139, p376; M159 item 5)", () => {
	it("reads the Desired Information rows' multipliers", () => {
		expect(SEARCH_TOPICS).toEqual({ general: 0.25, broad: 0.5, focused: 1, narrow: 2, obscure: 5, unique: 10 });
	});

	it("scales the source's time, rounded down", () => {
		// A government network's 1d6 × 10 minutes, rolled 3.
		expect(searchMinutes(3, "governmentNetwork", "focused")).toBe(30);
		expect(searchMinutes(3, "governmentNetwork", "unique")).toBe(300);
		expect(searchMinutes(3, "governmentNetwork", "general")).toBe(7);
		// A personal computer's 1d6 minutes, rolled 3, for general information: 3/4 of a minute, rounded down.
		expect(searchMinutes(3, "personalComputer", "general")).toBe(0);
		expect(searchMinutes(5, "internet", "broad")).toBe(25);
	});

	it("reads a topic it doesn't know as the base time, and a scope it doesn't know as none", () => {
		expect(searchMinutes(4, "businessNetwork")).toBe(4);
		expect(searchMinutes(4, "businessNetwork", "nonsense")).toBe(4);
		expect(searchMinutes(4, "library")).toBe(0);
		expect(Object.keys(SEARCH_TIMES)).toHaveLength(4);
	});
});

describe("Extract File outside a hack (p376; M159 item 6)", () => {
	it("is a command this system carries out, for a controller and the Advantage", () => {
		expect(CORE_COMMANDS.extractFile.data).toBe(true);
		expect(commandsFor("control")).toContain("extractFile");
		expect(commandsFor("advantage")).toContain("extractFile");
		expect(commandsFor("owner")).not.toContain("extractFile");
	});
});

describe("a personal shift in place of a disposition (p460; M159 item 9)", () => {
	it("moves one step by the shift's sign, however many grades it carries", () => {
		expect(personalShiftSign({ steps: 3 })).toBe(1);
		expect(personalShiftSign({ steps: -2 })).toBe(-1);
		expect(personalShiftSign({ steps: 0 })).toBe(0);
		expect(personalShiftSign()).toBe(0);
	});

	it("reads a grade set outright by which side of neutral it's on", () => {
		// A seduction's end: Helpful if the Predator wins, Adversarial if the Prey does (p389).
		expect(personalShiftSign({ grade: "helpful" })).toBe(1);
		expect(personalShiftSign({ grade: "adversarial" })).toBe(-1);
		expect(personalShiftSign({ grade: "neutral" })).toBe(0);
		expect(personalShiftSign({ grade: "nonsense" })).toBe(0);
	});
});

describe("the quick interrogation (p382; M159 item 10)", () => {
	it("folds the Prey's Table 6.11 modifiers into the DC", () => {
		const setup = { situation: "imprisoned", hope: "none", duress: "actTorture", incentives: {} };
		const prey = situationModifiers({ type: "interrogation", setup, predator: "a", sides: { a: {}, b: {} } }, "prey");
		const check = prey.reduce((sum, row) => sum + row.value, 0);
		expect(check).toBe(-10);
		const quick = quickInterrogation({ bluff: 6, situation: { check: 0, error: 3 }, prey: { check } });
		expect(quick.dc).toBe(6);
		// The Predator's error range from torture still applies to their check.
		expect(quick.error).toBe(3);
	});

	it("keeps the old DC with no Prey modifiers, and never goes below 0", () => {
		expect(quickInterrogation({ bluff: 4 }).dc).toBe(14);
		expect(quickInterrogation({ bluff: -2, prey: { check: -10 } }).dc).toBe(0);
	});
});

describe("a manhunt's escaped Prey (p388; M159 item 11)", () => {
	const parties = { predator: ["Actor.hunter"], prey: ["Actor.runner"] };

	it("bars anyone from finding the Prey for the rest of the scene", () => {
		const [bar] = conflictBars("manhunt", "prey", parties, "", { scene: 4 });
		expect(bar).toEqual({ kind: "barred", conflict: "manhunt", by: ["Actor.runner"], against: ["Actor.hunter"], scene: 4 });
		expect(barredBy([bar], "manhunt", parties, { scene: 4 })).toBe(bar);
		// Anyone at all, not only the hunter who lost.
		expect(barredBy([bar], "manhunt", { predator: ["Actor.someone"], prey: ["Actor.runner"] }, { scene: 4 })).toBe(bar);
	});

	it("lapses with the scene, and bars no one else", () => {
		const [bar] = conflictBars("manhunt", "prey", parties, "", { scene: 4 });
		expect(barredBy([bar], "manhunt", parties, { scene: 5 })).toBeNull();
		expect(barredBy([bar], "manhunt", { predator: ["Actor.hunter"], prey: ["Actor.other"] }, { scene: 4 })).toBeNull();
		expect(barredBy([bar], "interrogation", parties, { scene: 4 })).toBeNull();
		expect(sceneBarsEnded([bar, { kind: "barred", conflict: "seduction" }])).toEqual([{ kind: "barred", conflict: "seduction" }]);
	});

	it("leaves a hunt called off for its publicity barring the hunter all mission, and a Predator's win barring nothing", () => {
		expect(conflictBars("manhunt", "prey", parties, CALLED_OFF, { scene: 4 })[0]).toMatchObject({ any: true });
		expect(conflictBars("manhunt", "predator", parties, "", { scene: 4 })).toEqual([]);
		// With no scene known, nothing is set.
		expect(conflictBars("manhunt", "prey", parties)).toEqual([]);
	});
});

describe("the money offer (Table 6.11 ††, p383; M159 item 12)", () => {
	it("adds a doubling for each time the offer doubles the Prey's bribe minimum", () => {
		expect(moneyOffer(500, 500)).toEqual({ doublings: 0, short: false });
		expect(moneyOffer(999, 500)).toEqual({ doublings: 0, short: false });
		expect(moneyOffer(1000, 500)).toEqual({ doublings: 1, short: false });
		expect(moneyOffer(4000, 500)).toEqual({ doublings: 3, short: false });
	});

	it("is no offer under the minimum, and reads nothing with no minimum", () => {
		expect(moneyOffer(499, 500)).toEqual({ doublings: 0, short: true });
		expect(moneyOffer(1000, 0)).toBeNull();
	});

	it("gives nothing for an offer that's short", () => {
		const setup = { situation: "imprisoned", hope: "none", duress: "none", incentives: { money: true }, moneyDoublings: 2 };
		const conflict = { type: "interrogation", setup, predator: "a", sides: { a: {}, b: {} } };
		const incentive = (fresh) => situationModifiers({ ...conflict, setup: fresh }, "predator").find((row) => row.label === "incentive")?.value ?? 0;
		expect(incentive(setup)).toBe(6);
		expect(incentive({ ...setup, moneyShort: true })).toBe(0);
	});

	it("comes to +2 and +2 a doubling, as the setup's hint says", () => {
		expect(moneyIncentiveBonus(0)).toBe(2);
		expect(moneyIncentiveBonus(2)).toBe(6);
		expect(moneyIncentiveBonus(undefined)).toBe(2);
		expect(moneyIncentiveBonus(-1)).toBe(2);
	});
});
