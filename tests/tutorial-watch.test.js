/**
 * The tutorial's listener (module/tutorial/watch.js) against stand-ins for Foundry's hooks and documents: which hook
 * says what, whose it counts, and what it learns without a word. tests/foundry/tutorial-signals.smoke.js has the real ones.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { SIGNALS } from "../module/rules/tutorial.js";
import { INTEL_FILES_HOOK } from "../module/settings.js";
import { SYSTEM_ID } from "../module/system-id.js";

const detection = vi.hoisted(() => ({ sides: { escaped: [], spotted: [], waiting: true } }));
vi.mock("../module/actions/detection.js", () => ({ detectionSides: () => detection.sides }));
vi.mock("../module/chat/check-card.js", async () => {
	const { SYSTEM_ID: id } = await import("../module/system-id.js");
	return { cardState: (message) => message?.flags?.[id]?.check ?? null };
});
const { watchTutorial } = await import("../module/tutorial/watch.js");

let hooks;
let heard;
let actors;
let watch;
const fire = (hook, ...args) => { for (const listener of [...(hooks.get(hook) ?? [])]) listener(...args); };
const names = () => heard.splice(0).map((entry) => entry.signal);

const character = (uuid, part = null) => ({ uuid, documentName: "Actor", part, statuses: new Set(), system: { vitality: { value: 5 }, wounds: { value: 10 } } });
const message = (id, flags) => ({ id, flags: { [SYSTEM_ID]: flags } });
const check = (more = {}) => ({
	actor: "agent", skill: "athletics", check: "climb", natural: 10, modifiers: [], bonus: 0, dc: 20, threat: 20, error: 1, threatCost: 1, errorCost: 1,
	mode: "active", boostable: true, boosts: [], threatDice: 0, errorDice: 0, ...more
});
/** Put a card in the chat log, or change it, and tell the hook. */
const post = (card) => {
	const isNew = !game.messages.has(card.id);
	game.messages.set(card.id, card);
	fire(isNew ? "createChatMessage" : "updateChatMessage", card);
};
/** A map that gives its values, as Foundry's collections do. */
class Documents extends Map {
	[Symbol.iterator]() { return this.values(); }
}

const start = (windows = {}) => {
	watch = watchTutorial({ partOf: (actor) => actor?.part ?? null, actors: () => actors.filter((actor) => actor.part), windows, onSignal: (signal) => heard.push(signal) });
};

beforeEach(() => {
	hooks = new Map();
	heard = [];
	actors = [character("agent", "agent"), character("guard", "guard"), character("other")];
	detection.sides = { escaped: [], spotted: [], waiting: true };
	vi.stubGlobal("Hooks", {
		on: (hook, listener) => { hooks.set(hook, [...(hooks.get(hook) ?? []), listener]); return listener; },
		off: (hook, listener) => hooks.set(hook, hooks.get(hook).filter((each) => each !== listener))
	});
	vi.stubGlobal("fromUuidSync", (uuid) => actors.find((actor) => actor.uuid === uuid) ?? null);
	vi.stubGlobal("game", { messages: new Documents(), combats: new Documents(), user: { targets: new Set() } });
});
afterEach(() => vi.unstubAllGlobals());

describe("listening for the coach", () => {
	it("tells a card's roll from its later changes", () => {
		start();
		post(message("m", { check: check() }));
		post(message("m", { check: check({ boosts: [10] }) }));
		post(message("m", { check: check({ boosts: [10] }) }));
		expect(names()).toEqual(["check", "boost"]);
	});

	it("learns the cards already there, so a reload hears only what's new", () => {
		game.messages.set("m", message("m", { check: check({ boosts: [2] }) }));
		start();
		expect(names()).toEqual([]);
		post(message("m", { check: check({ boosts: [2] }) }));
		expect(names()).toEqual([]);
		post(message("m", { check: check({ boosts: [2, 3] }) }));
		expect(names()).toEqual(["boost"]);
	});

	it("hears nobody outside the run", () => {
		start();
		post(message("m", { check: check({ actor: "other" }) }));
		post(message("d", { damage: { attacker: "other", target: "other", applied: [] } }));
		fire("updateActor", actors[2]);
		fire("targetToken", game.user, { actor: actors[2] }, true);
		expect(names()).toEqual([]);
	});

	it("settles a hidden character's card once it's applied and the last observer has rolled", () => {
		start();
		const hide = (applied) => message("h", { check: check({ skill: "sneak", check: "hide", dc: null, apply: { kind: "detection", applied, observers: [] } }) });
		post(hide(false));
		post(hide(true));
		expect(names()).toEqual(["check"]);
		detection.sides = { escaped: [{}], spotted: [], waiting: false };
		post(message("n", { check: check({ actor: "guard", skill: "notice", check: "awareness", dc: null, detection: { message: "h" } }) }));
		expect(heard.at(-1)).toMatchObject({ signal: "settled", who: "agent", check: "hide", outcome: "success" });
		expect(names()).toEqual(["check", "settled"]);
	});

	it("hears a request, a hit and what it's applied to", () => {
		start();
		post(message("r", { rollRequest: { kind: "skill", skill: "athletics", check: "climb", dc: 20, participants: [{ actor: "agent" }] } }));
		post(message("d", { damage: { attacker: "agent", target: "guard", applied: [] } }));
		post(message("d", { damage: { attacker: "agent", target: "guard", applied: [{ uuid: "guard" }] } }));
		expect(names()).toEqual(["request", "damage", "damageApplied"]);
	});

	it("follows its own fight from start to end", () => {
		start();
		const combat = (actor, more) => ({ id: "c", combatants: [{ id: "1", actor }], combatant: { id: "1", actor }, round: 0, ...more });
		fire("createCombat", combat(actors[0]));
		fire("updateCombat", combat(actors[0], { round: 1 }));
		fire("updateCombat", combat(actors[0], { round: 1, combatant: { id: "2", actor: actors[1] } }));
		expect(watch.standing()).toEqual([{ signal: "fightStart", round: 1 }, { signal: "turn", who: "guard", round: 1 }]);
		fire("deleteCombat", { id: "c" });
		expect(names()).toEqual(["fightStart", "round", "turn", "turn", "fightEnd"]);
		fire("updateCombat", { ...combat(actors[2], { round: 1 }), id: "x" });
		expect(names()).toEqual([]);
	});

	it("hears health and conditions, and holds a fall as standing", () => {
		start();
		actors[0].system.vitality.value = 8;
		fire("updateActor", actors[0]);
		actors[1].statuses.add("dead");
		fire("createActiveEffect", { parent: actors[1], statuses: new Set(["dead"]) });
		expect(heard.at(-1)).toEqual({ signal: "condition", who: "guard", condition: "dead" });
		expect(names()).toEqual(["healed", "down", "condition"]);
		expect(watch.standing()).toEqual([{ signal: "down", who: "guard" }]);
		fire("createActiveEffect", { parent: { documentName: "Item" }, statuses: new Set() });
		expect(names()).toEqual([]);
	});

	it("hears this user's targets, and windows opening and shutting", () => {
		let shown = false;
		start({ sheet: { element: () => (shown ? { checkVisibility: () => true } : null) } });
		fire("targetToken", { id: "someone else" }, { actor: actors[1] }, true);
		fire("targetToken", game.user, { actor: actors[1] }, true);
		shown = true;
		fire("renderApplicationV2");
		fire("renderApplicationV2");
		expect(watch.standing()).toEqual([{ signal: "open", app: "sheet" }]);
		shown = false;
		fire("closeApplicationV2");
		expect(names()).toEqual(["target", "open", "close"]);
	});

	it("asks nothing of the windows it isn't told to watch", () => {
		const other = vi.fn(() => null);
		const windows = { sheet: { element: () => ({ checkVisibility: () => true }) }, card: { element: other } };
		watch = watchTutorial({ partOf: () => null, actors: () => [], windows, apps: ["sheet"], onSignal: (signal) => heard.push(signal) });
		fire("renderApplicationV2");
		expect(watch.standing()).toEqual([{ signal: "open", app: "sheet" }]);
		expect(other).not.toHaveBeenCalled();
	});

	it("stops", () => {
		start();
		watch.stop();
		post(message("m", { check: check() }));
		expect(names()).toEqual([]);
	});

	it("says once that the briefing was sent, and knows of one sent before", () => {
		let sent = false;
		watch = watchTutorial({ partOf: () => null, actors: () => [], windows: {}, briefed: () => sent, onSignal: (signal) => heard.push(signal) });
		fire(INTEL_FILES_HOOK);
		expect(names()).toEqual([]);
		sent = true;
		fire(INTEL_FILES_HOOK);
		fire(INTEL_FILES_HOOK);
		expect(names()).toEqual(["sent"]);
		expect(watch.standing()).toContainEqual({ signal: "sent" });
	});
});

it("the in-Foundry batch waits for every signal a script may", () => {
	const batch = readFileSync(new URL("./foundry/tutorial-signals.smoke.js", import.meta.url), "utf8");
	expect(SIGNALS.filter((signal) => !batch.includes(`hear({ signal: "${signal}"`))).toEqual([]);
});
