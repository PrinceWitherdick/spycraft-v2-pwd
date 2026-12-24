/**
 * M161: starting and keeping conflicts. Who the new-conflict dialog puts on each side, the type's own setup it asks
 * for, a chase out of a fight, the Lead that follows the setup until the first reveal, a quiet start, ended conflicts
 * kept out of the tabs, a slow conflict's next round and the dialog's memory. Hand-made facts: no actor or conflict
 * stands behind them.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
	CLOCK_ASK,
	DIALOG_SETUP,
	QUICK_TYPES,
	QUIET_TYPES,
	SLOW_ROUND,
	asksClock,
	clearedOnNewMission,
	combatSides,
	deletedWith,
	dialogSetup,
	inTheDark,
	lastStart,
	leadFollows,
	matchesSearch,
	nextRoundDue,
	rememberStart,
	sortCandidates,
	splitEnded,
	START_CONDITIONS,
	startCondition,
	startRole
} from "../../module/rules/conflict-start.js";
import { CONFLICT_KEYS, MANHUNT_RADIUS } from "../../module/rules/conflicts.js";
import { QUICK_VERSIONS } from "../../module/rules/conflict-endings.js";

describe("sides from the map (item 1)", () => {
	it("puts controlled tokens on the Predator's side and targets on the Prey's", () => {
		const from = { controlled: ["Actor.hunter"], targeted: ["Actor.quarry"] };
		expect(startRole("Actor.hunter", from)).toBe("predator");
		expect(startRole("Actor.quarry", from)).toBe("prey");
		expect(startRole("Actor.bystander", from)).toBe("");
	});

	it("a target the GC also controls is the Prey", () => {
		expect(startRole("Actor.both", { controlled: ["Actor.both"], targeted: ["Actor.both"] })).toBe("prey");
	});

	it("lets whoever opened the dialog set a side, and the map fill only the side left empty", () => {
		const preset = { a: ["Actor.car"] };
		expect(startRole("Actor.car", { preset })).toBe("predator");
		// The Predator's side is set, so a controlled token doesn't join it; a target still goes to the Prey.
		expect(startRole("Actor.mine", { controlled: ["Actor.mine"], preset })).toBe("");
		expect(startRole("Actor.theirs", { targeted: ["Actor.theirs"], preset })).toBe("prey");
		expect(startRole("Actor.theirs", { targeted: ["Actor.theirs"], preset: { a: ["Actor.car"], b: ["Actor.van"] } })).toBe("");
	});

	it("sorts those given a side first, then those on the scene, then by name", () => {
		const sorted = sortCandidates([
			{ name: "Zed", onScene: false },
			{ name: "Abe", onScene: false },
			{ name: "Mia", onScene: true },
			{ name: "Quarry", role: "prey" },
			{ name: "Second", role: "predator2" },
			{ name: "Hunter", role: "predator" }
		]);
		expect(sorted.map((entry) => entry.name)).toEqual(["Hunter", "Second", "Quarry", "Mia", "Abe", "Zed"]);
	});

	it("searches by every word typed, whatever the case", () => {
		expect(matchesSearch("Black Sedan", "sedan")).toBe(true);
		expect(matchesSearch("Black Sedan", "BL sed")).toBe(true);
		expect(matchesSearch("Black Sedan", "red sedan")).toBe(false);
		expect(matchesSearch("Anyone", "")).toBe(true);
	});
});

describe("the type's own setup in the dialog (item 2)", () => {
	it("names fields for every type", () => {
		expect(Object.keys(DIALOG_SETUP).sort()).toEqual([...CONFLICT_KEYS].sort());
	});

	it("keeps only the type's fields, each read as its default's kind", () => {
		const defaults = { access: "external", security: 5, priorBackDoor: null };
		expect(dialogSetup("hacking", { access: "internal", security: "7", priorBackDoor: 3, smuggled: 1 }, defaults))
			.toEqual({ access: "internal", security: 7 });
		expect(dialogSetup("interrogation", { risk: "deadly", repeat: true, force: "physical" }, { force: "mental", risk: "moderate", repeat: false }))
			.toEqual({ force: "physical", risk: "deadly", repeat: true });
		// A number that isn't one stays the default.
		expect(dialogSetup("hacking", { security: "high" }, defaults)).toEqual({});
		expect(dialogSetup("seduction", { anything: 1 }, {})).toEqual({});
		expect(dialogSetup("chase", undefined, { room: "open" })).toEqual({});
	});

	it("lets the Lead follow the setup only through round 1's picks, and only from the dialog", () => {
		const fresh = { leadFollows: true, status: "active", round: 1, step: "choose" };
		expect(leadFollows(fresh)).toBe(true);
		expect(leadFollows({ ...fresh, step: "roll" })).toBe(false);
		expect(leadFollows({ ...fresh, round: 2 })).toBe(false);
		// The GC set it by hand, or the conflict didn't come from the dialog.
		expect(leadFollows({ ...fresh, leadFollows: false })).toBe(false);
		expect(leadFollows({ status: "active", round: 1, step: "choose" })).toBe(false);
	});
});

describe("quick and quiet starts (items 3, 6)", () => {
	it("offers the quick way for each type that has one, and the mismatched chase", () => {
		expect([...QUICK_TYPES].sort()).toEqual(["chase", ...Object.keys(QUICK_VERSIONS)].sort());
	});

	it("keeps only a quiet start's Prey in the dark, while it runs", () => {
		expect(QUIET_TYPES).toEqual(["manhunt"]);
		const conflict = { quiet: true, status: "active", predator: "a" };
		expect(inTheDark(conflict, "b")).toBe(true);
		expect(inTheDark(conflict, "a")).toBe(false);
		expect(inTheDark({ ...conflict, predator: "b" }, "a")).toBe(true);
		expect(inTheDark({ ...conflict, quiet: false }, "b")).toBe(false);
		expect(inTheDark({ ...conflict, status: "ended" }, "b")).toBe(false);
	});
});

describe("a chase out of a fight (item 4)", () => {
	it("puts the team and its friends against those hostile to it; neutrals sit out", () => {
		expect(combatSides([
			{ uuid: "Actor.agent", disposition: 0, players: true },
			{ uuid: "Actor.ally", disposition: 1 },
			{ uuid: "Actor.thug", disposition: -1 },
			{ uuid: "Actor.passerby", disposition: 0 },
			{ uuid: "Actor.thug", disposition: -1 },
			{ uuid: "", disposition: -1 }
		])).toEqual({ a: ["Actor.agent", "Actor.ally"], b: ["Actor.thug"] });
	});
});

describe("ended and slow conflicts (item 5)", () => {
	it("keeps running and unsettled conflicts as tabs, the rest in a list", () => {
		const list = [{ id: "run", status: "active" }, { id: "open", status: "ended" }, { id: "done", status: "ended" }];
		const { tabs, ended } = splitEnded(list, (conflict) => conflict.id === "open");
		expect(tabs.map((entry) => entry.id)).toEqual(["run", "open"]);
		expect(ended.map((entry) => entry.id)).toEqual(["done"]);
	});

	it("clears ended conflicts on New Mission unless a change still waits", () => {
		expect(clearedOnNewMission([
			{ id: "running", status: "active" },
			{ id: "clean", status: "ended", changes: [{ status: "applied" }, { status: "dismissed" }] },
			{ id: "waiting", status: "ended", changes: [{ status: "" }] },
			{ id: "bare", status: "ended" }
		])).toEqual(["clean", "bare"]);
	});

	it("deletes a group's pairs together", () => {
		const all = [{ id: "p1", group: { id: "g" } }, { id: "p2", group: { id: "g" } }, { id: "solo" }, { id: "other", group: { id: "h" } }];
		expect(deletedWith(all, all[1])).toEqual(["p1", "p2"]);
		expect(deletedWith(all, all[2])).toEqual(["solo"]);
		expect(deletedWith(all, null)).toEqual([]);
	});

	it("shows when a slow round's next is due on the game clock", () => {
		const manhunt = { status: "active", combat: "", roundStarted: 1000, duration: 4 * SLOW_ROUND };
		expect(nextRoundDue(manhunt)).toBe(1000 + 4 * SLOW_ROUND);
		// A chase's seconds aren't slow; a combat keeps the time; an ended one has no next round.
		expect(nextRoundDue({ ...manhunt, duration: 60 })).toBeNull();
		expect(nextRoundDue({ ...manhunt, combat: "c1" })).toBeNull();
		expect(nextRoundDue({ ...manhunt, status: "ended" })).toBeNull();
		expect(nextRoundDue({ ...manhunt, roundStarted: undefined })).toBeNull();
	});

	it("asks before moving the clock for a round of a day or more", () => {
		expect(asksClock({ duration: CLOCK_ASK }, true)).toBe(true);
		expect(asksClock({ duration: CLOCK_ASK - 1 }, true)).toBe(false);
		// The clock isn't moved at all, or a combat keeps it.
		expect(asksClock({ duration: CLOCK_ASK }, false)).toBe(false);
		expect(asksClock({ duration: CLOCK_ASK, combat: "c1" }, true)).toBe(false);
	});
});

describe("the dialog remembers (item 7)", () => {
	it("keeps the last labels and setup of each type", () => {
		let memory = rememberStart(undefined, { type: "manhunt", labels: { predator: "Bureau", prey: "The courier" }, setup: { radius: "country" } });
		memory = rememberStart(memory, { type: "chase", setup: { room: "tight" } });
		expect(lastStart(memory, "manhunt")).toEqual({ labels: { predator: "Bureau", prey: "The courier" }, setup: { radius: "country" } });
		expect(lastStart(memory, "chase")).toEqual({ labels: { predator: "", prey: "" }, setup: { room: "tight" } });
		expect(lastStart(memory, "hacking")).toBeNull();
		memory = rememberStart(memory, { type: "manhunt", labels: { predator: "Police" }, setup: {} });
		expect(lastStart(memory, "manhunt").labels.predator).toBe("Police");
	});
});

describe("what must hold before a conflict can start (p384–385)", () => {
	const en = JSON.parse(readFileSync(new URL("../../languages/en.json", import.meta.url), "utf8"));

	it("asks a manhunt for the Prey's whereabouts within 24 hours, narrowed to a continent or less", () => {
		expect(startCondition("manhunt")).toEqual({ key: "spycraft.conflict.starting.conditions.manhunt", data: { hours: 24 } });
		const text = en.spycraft.conflict.starting.conditions.manhunt;
		expect(text).toContain("{hours} hours");
		expect(text).toMatch(/continent/);
		// The widest search area a manhunt may start from is the continent (p385).
		expect(Object.keys(MANHUNT_RADIUS).at(-1)).toBe("continent");
	});

	it("asks the other types for nothing of the kind", () => {
		for (const type of CONFLICT_KEYS.filter((key) => key !== "manhunt")) expect(startCondition(type)).toBeNull();
		expect(Object.keys(START_CONDITIONS)).toEqual(["manhunt"]);
	});
});
