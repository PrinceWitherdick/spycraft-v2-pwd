/**
 * Who the GC runs (module/actions/action-dice.js gcRuns, p454), and who counts as the team, with the tutorial's own
 * characters (M214): its agent plays as a player's with no player in the world, and nobody else's answer changes.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_ID } from "../module/system-id.js";

// Enough of Foundry for the module graph to load.
vi.hoisted(() => {
	const any = () => new Proxy(class {}, { get: (target, key) => (key in target || typeof key === "symbol" ? target[key] : any()), apply: () => any() });
	for (const name of ["foundry", "Hooks", "CONFIG", "CONST", "ChatMessage", "Actor", "Item", "Roll", "ui"]) globalThis[name] ??= any();
});
const { gcRuns, playedByPlayer, playerAgents, activeAgents } = await import("../module/actions/action-dice.js");

const actor = (type, { owned = false, flags = {}, partner = "" } = {}) => ({
	type, hasPlayerOwner: owned, flags: { [SYSTEM_ID]: flags }, system: { partner }, getFlag: (scope, key) => flags[key], testUserPermission: () => owned
});
const tutorial = (part) => ({ tutorial: { run: "r", part } });

const owned = actor("agent", { owned: true });
const special = actor("agent");
const solo = actor("agent", { flags: tutorial("agent") });
const grouped = actor("agent", { owned: true, flags: tutorial("agent") });
const guard = actor("npc", { flags: tutorial("guard") });
let actors;

beforeEach(() => {
	actors = [owned, special, solo, grouped, guard];
	vi.stubGlobal("game", { actors: Object.assign([...actors], { get: () => null }), users: [{ active: true, isGM: false }] });
	vi.stubGlobal("fromUuidSync", () => null);
});

describe("who the GC runs", () => {
	it("is every NPC and every agent no player owns, as before", () => {
		expect(gcRuns(actor("npc"))).toBe(true);
		expect(gcRuns(actor("npc", { owned: true }))).toBe(true);
		expect(gcRuns(special)).toBe(true);
		expect(gcRuns(owned)).toBe(false);
		expect(gcRuns(actor("vehicle"))).toBe(false);
		expect(gcRuns(null)).toBe(false);
	});

	it("isn't the tutorial's agent, but is its guard and porter", () => {
		expect(gcRuns(solo)).toBe(false);
		expect(gcRuns(grouped)).toBe(false);
		expect(gcRuns(guard)).toBe(true);
		expect(gcRuns(actor("agent", { flags: tutorial("porter") }))).toBe(true);
	});

	it("reads a character a player owns, or the tutorial's agent, as played by one", () => {
		expect([owned, special, solo, guard, undefined].map(playedByPlayer)).toEqual([true, false, true, false, false]);
	});
});

it("the tutorial's characters are never the campaign's team", () => {
	expect(playerAgents()).toEqual([owned]);
	expect(activeAgents()).toEqual([owned]);
});
