/**
 * module/actions/effect-expiry.js: Foundry 13's expiry of timed effects (M211), with the globals stubbed. A condition
 * lasting rounds ends at the start of the prompting character's Initiative Count, the rounds later (p348).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { expireAtTurnStart, expireByTime } from "../module/actions/effect-expiry.js";
import { SYSTEM_ID } from "../module/system-id.js";

/** An effect lasting rounds, begun at a combatant's count, in v13's shape. */
const timed = (id, rounds, start) => ({
	id,
	_source: { duration: { rounds, startTime: start.time, combat: start.combat, startRound: start.round, startTurn: start.turn } },
	flags: { [SYSTEM_ID]: { start } }
});

/** An actor whose effects can be deleted. */
const actorWith = (uuid, effects) => ({ uuid, effects, deleteEmbeddedDocuments: vi.fn(async () => []) });

function stubCore(generation, { combats = [], actors = [], worldTime = 0 } = {}) {
	vi.stubGlobal("game", {
		release: { generation },
		user: { isActiveGM: true },
		time: { worldTime },
		combats: Object.assign(combats, { get: (id) => combats.find((combat) => combat.id === id) }),
		actors,
		scenes: { get: () => null }
	});
	vi.stubGlobal("CONFIG", { time: { roundTime: 6 } });
	vi.stubGlobal("canvas", { scene: null });
}

afterEach(() => vi.unstubAllGlobals());

describe("expiry at a turn's start (p348)", () => {
	const start = { time: 0, combat: "f1", combatant: "shooter", round: 2, turn: 0 };

	function fight(round) {
		const target = actorWith("Actor.target", [timed("e1", 2, start), timed("e2", 5, start)]);
		const shooter = actorWith("Actor.shooter", []);
		const combatants = [{ id: "shooter", actor: shooter }, { id: "target", actor: target }];
		const combat = { id: "f1", started: true, round, combatants: Object.assign(combatants, { contents: combatants }), scene: { tokens: [] } };
		return { combat, target, combatants };
	}

	it("ends a condition at the prompter's count, not the bearer's", async () => {
		const { combat, target, combatants } = fight(4);
		stubCore(13, { combats: [combat] });
		await expireAtTurnStart(combat, combatants[1], { round: 4 });
		expect(target.deleteEmbeddedDocuments).not.toHaveBeenCalled();
		await expireAtTurnStart(combat, combatants[0], { round: 4 });
		expect(target.deleteEmbeddedDocuments).toHaveBeenCalledWith("ActiveEffect", ["e1"]);
	});

	it("waits for its rounds to go by", async () => {
		const { combat, target, combatants } = fight(3);
		stubCore(13, { combats: [combat] });
		await expireAtTurnStart(combat, combatants[0], { round: 3 });
		expect(target.deleteEmbeddedDocuments).not.toHaveBeenCalled();
	});

	it("leaves expiry to core on v14", async () => {
		const { combat, target, combatants } = fight(9);
		stubCore(14, { combats: [combat] });
		await expireAtTurnStart(combat, combatants[0], { round: 9 });
		expect(target.deleteEmbeddedDocuments).not.toHaveBeenCalled();
	});
});

describe("expiry by the clock", () => {
	it("ends an effect begun outside a fight once its time is up, for actors not fighting", async () => {
		const outside = { time: 100, combat: null, combatant: null, round: null, turn: null };
		const idle = actorWith("Actor.idle", Object.assign([timed("e1", 3, outside)], { size: 1 }));
		const fighting = actorWith("Actor.fighting", Object.assign([timed("e2", 1, outside)], { size: 1 }));
		const combat = { id: "f1", started: true, round: 1, combatants: [{ id: "c", actor: fighting }] };
		stubCore(13, { combats: [combat], actors: [idle, fighting], worldTime: 117 });
		await expireByTime();
		expect(idle.deleteEmbeddedDocuments).not.toHaveBeenCalled();
		game.time.worldTime = 118;
		await expireByTime();
		expect(idle.deleteEmbeddedDocuments).toHaveBeenCalledWith("ActiveEffect", ["e1"]);
		// One in a started fight is seen to at its turns.
		expect(fighting.deleteEmbeddedDocuments).not.toHaveBeenCalled();
	});

	/** An effect in v14's shape: its duration and start as core holds them. */
	const v14Timed = (id, value, units, start) => ({ id, isTemporary: true, duration: { value, units }, start });

	it("on v14 ends a rounds effect begun outside a fight, which core leaves (F-001)", async () => {
		const outside = { time: 100, combat: null, combatant: null, round: null, turn: null };
		const actor = actorWith("Actor.idle", Object.assign([v14Timed("e1", 3, "rounds", outside)], { size: 1 }));
		stubCore(14, { actors: [actor], worldTime: 117 });
		await expireByTime();
		expect(actor.deleteEmbeddedDocuments).not.toHaveBeenCalled();
		game.time.worldTime = 118;
		await expireByTime();
		expect(actor.deleteEmbeddedDocuments).toHaveBeenCalledWith("ActiveEffect", ["e1"]);
	});

	it("on v13 ends a rounds effect from a fight that is over by the clock, 6 seconds a round (F-323, p348)", async () => {
		// Stunned for 6 rounds in round 2 of a fight since deleted: 36 seconds from when it began.
		const fought = { time: 100, combat: "gone", combatant: "c", round: 2, turn: 0 };
		const actor = actorWith("Actor.thug", Object.assign([timed("e1", 6, fought)], { size: 1 }));
		stubCore(13, { actors: [actor], worldTime: 135 });
		await expireByTime();
		expect(actor.deleteEmbeddedDocuments).not.toHaveBeenCalled();
		game.time.worldTime = 3700;
		await expireByTime();
		expect(actor.deleteEmbeddedDocuments).toHaveBeenCalledWith("ActiveEffect", ["e1"]);
	});

	it("takes no failure for an effect core expired a moment before, only for one still there (F-292)", async () => {
		const outside = { time: 0, combat: null, combatant: null, round: null, turn: null };
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		const effects = Object.assign([v14Timed("e1", 1, "rounds", outside)], { size: 1, has: () => false });
		const actor = { uuid: "Actor.raced", effects, deleteEmbeddedDocuments: vi.fn(async () => {
			throw new Error("does not exist");
		}) };
		stubCore(14, { actors: [actor], worldTime: 60 });
		await expireByTime();
		expect(actor.deleteEmbeddedDocuments).toHaveBeenCalled();
		expect(error).not.toHaveBeenCalled();
		effects.has = () => true;
		await expireByTime();
		expect(error).toHaveBeenCalled();
		error.mockRestore();
	});

	it("on v14 leaves minutes, and rounds begun in a fight, to core", async () => {
		const outside = { time: 0, combat: null, combatant: null, round: null, turn: null };
		const inFight = { time: 0, combat: "f1", combatant: "c", round: 1, turn: 0 };
		const actor = actorWith("Actor.idle", Object.assign([v14Timed("e1", 1, "minutes", outside), v14Timed("e2", 1, "rounds", inFight)], { size: 2 }));
		stubCore(14, { actors: [actor], worldTime: 1000 });
		await expireByTime();
		expect(actor.deleteEmbeddedDocuments).not.toHaveBeenCalled();
	});
});
