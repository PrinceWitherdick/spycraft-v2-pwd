import { afterEach, describe, expect, it, vi } from "vitest";
import {
	EFFECT_FLAG, burst, calmViewer, cone, effectsReady, flash, impact, linger, move, onToken, playArea, projectile, refreshLingering, registerEffects, shot,
	swing
} from "../module/actions/effects.js";
import { BLAST_LOOKS, BULLET_IMPACT, CONE_LOOKS, LINGER_LOOKS, MOTIONS, MUZZLE_FLASH } from "../module/rules/effect-catalogue.js";
import { SETTINGS } from "../module/settings.js";
import { SYSTEM_ID } from "../module/system-id.js";

/**
 * A stand-in for Sequencer's Sequence that records each section and the calls made on it, by method name.
 * @returns {{Sequence: Function, played: object[][]}}
 */
function fakeSequencer() {
	const played = [];
	const section = (kind) => {
		const record = { kind, calls: {} };
		const proxy = new Proxy(record, {
			get(target, name) {
				if (name === "then") return undefined;
				if (name in target) return target[name];
				return (...args) => {
					(target.calls[name] ??= []).push(args);
					return proxy;
				};
			}
		});
		return { record, proxy };
	};
	class Sequence {
		constructor() {
			this.sections = [];
		}

		effect() {
			const { record, proxy } = section("effect");
			this.sections.push(record);
			return proxy;
		}

		canvasPan() {
			const { record, proxy } = section("canvasPan");
			this.sections.push(record);
			return proxy;
		}

		async play() {
			played.push(this.sections);
		}
	}
	return { Sequence, played };
}

/**
 * Foundry's globals as effects.js reads them.
 * @param {object} [options]
 * @param {boolean} [options.sequencer=true]
 * @param {boolean} [options.jb2a=true]
 * @param {boolean} [options.photosensitive=false]
 * @param {boolean} [options.motion=true]  The viewer's "Shake and Flash" setting.
 * @param {boolean} [options.lingering=true]
 * @param {boolean} [options.gm=true]      Whether this user is the active GM.
 */
function installWorld({ sequencer = true, jb2a = true, photosensitive = false, motion = true, lingering = true, gm = true } = {}) {
	const { Sequence, played } = fakeSequencer();
	const hooks = {};
	const user = { id: "me" };
	// A Foundry Collection iterates its values.
	const regions = new Map();
	regions[Symbol.iterator] = () => regions.values();
	const scene = { id: "scene", grid: { size: 100 }, regions };
	const ended = [];
	const effects = [];
	Object.assign(globalThis, {
		Sequence,
		Sequencer: { EffectManager: { effects, endEffects: vi.fn(async ({ name }) => ended.push(name)) } },
		game: {
			modules: new Map([["sequencer", { active: sequencer }], ["JB2A_DnD5e", { active: jb2a }]]),
			settings: {
				get: (module, key) => {
					if (module === "core" && key === "photosensitiveMode") return photosensitive;
					return { [SETTINGS.effectsMotion]: motion, [SETTINGS.lingeringEffects]: lingering }[key];
				}
			},
			user,
			users: { activeGM: gm ? user : { id: "gm" } }
		},
		canvas: { ready: true, scene, grid: { size: 100 } },
		Hooks: { on: (name, fn) => (hooks[name] = fn) }
	});
	return { played, hooks, scene, ended, effects };
}

/** A Region document as effects.js reads it. */
function region(scene, { id = "r1", shapes, flags = {} }) {
	return {
		id, name: "Area", parent: scene, shapes, flags: { [SYSTEM_ID]: flags },
		getFlag: (module, key) => (module === SYSTEM_ID ? flags[key] : undefined)
	};
}

/** The effect sections of a played sequence. */
const effectsOf = (sections) => sections.filter((entry) => entry.kind === "effect");

/** The first argument of each call to a method across sections. */
const argsOf = (sections, method) => sections.flatMap((entry) => (entry.calls[method] ?? []).map((args) => args[0]));

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
	for (const key of ["Sequence", "Sequencer", "game", "canvas", "Hooks"]) delete globalThis[key];
});

describe("effectsReady", () => {
	it("needs Sequencer and a JB2A module", () => {
		installWorld();
		expect(effectsReady()).toBe(true);
		installWorld({ jb2a: false });
		expect(effectsReady()).toBe(false);
		installWorld({ sequencer: false });
		expect(effectsReady()).toBe(false);
	});

	it("plays nothing without them", async () => {
		const { played } = installWorld({ jb2a: false });
		await burst({ x: 0, y: 0 }, 2, "explosion");
		await projectile({ x: 0, y: 0 }, [{ x: 1, y: 1 }], "jb2a.bullet.01.orange");
		expect(played).toEqual([]);
	});
});

describe("calmViewer", () => {
	it("follows the viewer's setting, and photosensitive mode whatever it says", () => {
		installWorld();
		expect(calmViewer()).toBe(false);
		installWorld({ motion: false });
		expect(calmViewer()).toBe(true);
		installWorld({ photosensitive: true });
		expect(calmViewer()).toBe(true);
	});
});

describe("projectile", () => {
	it("flies one projectile to each point, one after another", async () => {
		const { played } = installWorld();
		await projectile({ x: 0, y: 0 }, [{ x: 100, y: 0 }, { x: 200, y: 0 }], "jb2a.bullet.01.orange");
		const sections = effectsOf(played[0]);
		expect(argsOf(sections, "file")).toEqual(["jb2a.bullet.01.orange", "jb2a.bullet.01.orange"]);
		expect(argsOf(sections, "atLocation")).toEqual([{ x: 0, y: 0 }, { x: 0, y: 0 }]);
		expect(argsOf(sections, "stretchTo")).toEqual([{ x: 100, y: 0 }, { x: 200, y: 0 }]);
		expect(argsOf(sections, "delay")).toEqual([120]);
	});
});

describe("burst", () => {
	it("plays a blast sized to the squares it reaches, on this client only", async () => {
		const { played } = installWorld();
		await burst({ x: 500, y: 500 }, 2.5, "explosion", { maximum: 20 });
		const [blast] = effectsOf(played[0]);
		expect(blast.calls.file[0][0]).toBe(BLAST_LOOKS.explosion.path);
		expect(blast.calls.atLocation[0][0]).toEqual({ x: 500, y: 500 });
		expect(blast.calls.size[0]).toEqual([5, { gridUnits: true }]);
		expect(blast.calls.locally).toHaveLength(1);
		expect(played[0].some((entry) => entry.kind === "canvasPan")).toBe(false);
	});

	it("scorches the ground and shakes this screen for a huge one", async () => {
		const { played } = installWorld();
		await burst({ x: 0, y: 0 }, 3, "explosion", { maximum: 120 });
		expect(argsOf(played[0], "file")[0]).toBe("jb2a.scorched_earth.black");
		const pan = played[0].find((entry) => entry.kind === "canvasPan");
		expect(pan.calls.forUsers[0][0]).toEqual(["me"]);
		expect(pan.calls.shake[0][0].strength).toBeGreaterThan(0);
	});

	it("doesn't shake a photosensitive viewer, and shows them a flash/bang as smoke", async () => {
		const { played } = installWorld({ photosensitive: true });
		await burst({ x: 0, y: 0 }, 3, "explosion", { maximum: 120 });
		await burst({ x: 0, y: 0 }, 2, "flash", { maximum: 32 });
		expect(played[0].some((entry) => entry.kind === "canvasPan")).toBe(false);
		expect(argsOf(played[1], "file")).toEqual([BLAST_LOOKS.smoke.path]);
	});

	it("bounces a deviated miss from where it was aimed before it goes off", async () => {
		const { played } = installWorld();
		await burst({ x: 500, y: 500 }, 1, "explosion", { hop: { x: 300, y: 300 }, hopPath: "jb2a.throwable.throw.flask.01.orange" });
		const [hop, blast] = effectsOf(played[0]);
		expect(hop.calls.file[0][0]).toBe("jb2a.throwable.throw.flask.01.orange");
		expect(hop.calls.atLocation[0][0]).toEqual({ x: 300, y: 300 });
		expect(hop.calls.stretchTo[0][0]).toEqual({ x: 500, y: 500 });
		expect(hop.calls.waitUntilFinished).toHaveLength(1);
		expect(blast.calls.atLocation[0][0]).toEqual({ x: 500, y: 500 });
	});

	it("sets a cluster's bomblets off across its radius", async () => {
		const { played } = installWorld();
		await burst({ x: 500, y: 500 }, 2, "cluster");
		const bomblets = effectsOf(played[0]);
		expect(bomblets).toHaveLength(BLAST_LOOKS.cluster.count);
		for (const entry of bomblets) {
			const at = entry.calls.atLocation[0][0];
			expect(Math.hypot(at.x - 500, at.y - 500)).toBeLessThanOrEqual(200);
		}
	});
});

describe("cone", () => {
	it("sprays rounds across a shrapnel cone and one jet down a fire cone", async () => {
		const { played } = installWorld();
		await cone({ x: 0, y: 0 }, 0, 300, "shrapnel");
		await cone({ x: 0, y: 0 }, 0, 300, "fire");
		expect(effectsOf(played[0])).toHaveLength(CONE_LOOKS.shrapnel.count);
		const [jet] = effectsOf(played[1]);
		expect(jet.calls.file[0][0]).toBe(CONE_LOOKS.fire.path);
		expect(jet.calls.stretchTo[0][0].x).toBeCloseTo(300);
	});
});

describe("playArea", () => {
	it("bursts a blast at Ground Zero, its size the blast's rings", async () => {
		const { played, scene } = installWorld();
		await playArea(region(scene, {
			shapes: [{ type: "polygon", points: [], origin: { x: 450, y: 450 } }],
			flags: { [EFFECT_FLAG]: { look: "fire", maximum: 16 }, rings: { increment: 2, rings: 1 } }
		}));
		const [blast] = effectsOf(played[0]);
		expect(blast.calls.file[0][0]).toBe(BLAST_LOOKS.fire.path);
		expect(blast.calls.atLocation[0][0]).toEqual({ x: 450, y: 450 });
		// Ground Zero 2 squares across and one ring of 2 more each side: 6 across.
		expect(blast.calls.size[0][0]).toBe(6);
	});

	it("bounces a deviated miss from its trail, as the weapon it was", async () => {
		const { played, scene } = installWorld();
		await playArea(region(scene, {
			shapes: [{ type: "polygon", points: [], origin: { x: 450, y: 450 } }],
			flags: { [EFFECT_FLAG]: { look: "explosion", maximum: 40, kind: "grenade" }, rings: { increment: 2, rings: 0 }, aimed: { x: 250, y: 250 } }
		}));
		const [hop] = effectsOf(played[0]);
		expect(hop.calls.file[0][0]).toBe("jb2a.throwable.throw.bomb.01.black");
		expect(hop.calls.atLocation[0][0]).toEqual({ x: 250, y: 250 });
	});

	it("plays a cone along its Region", async () => {
		const { played, scene } = installWorld();
		await playArea(region(scene, {
			shapes: [{ type: "cone", x: 100, y: 100, radius: 400, rotation: 90, angle: 90 }],
			flags: { [EFFECT_FLAG]: { look: "shrapnel", maximum: 20 } }
		}));
		const targets = argsOf(effectsOf(played[0]), "stretchTo");
		expect(targets).toHaveLength(CONE_LOOKS.shrapnel.count);
		expect(targets[3].x).toBeCloseTo(100);
		expect(targets[3].y).toBeCloseTo(500);
	});

	it("plays a cone drawn as its squares as far as its last ring (p345–347)", async () => {
		const { played, scene } = installWorld();
		await playArea(region(scene, {
			shapes: [{ type: "polygon", points: [100, 100, 200, 100, 200, 200], origin: { x: 100, y: 100 } }],
			flags: { [EFFECT_FLAG]: { look: "shrapnel", maximum: 20 }, cone: { origin: { x: 1, y: 1 }, direction: 90, increment: 2, rings: 1, fromEdge: true } }
		}));
		const targets = argsOf(effectsOf(played[0]), "stretchTo");
		expect(targets).toHaveLength(CONE_LOOKS.shrapnel.count);
		// Two increments of 2 squares, 100 pixels each, straight down from the weapon.
		expect(targets[3].x).toBeCloseTo(100);
		expect(targets[3].y).toBeCloseTo(500);
	});

	it("plays nothing for a Region without the system's effect", async () => {
		const { played, scene } = installWorld();
		await playArea(region(scene, { shapes: [{ type: "circle", x: 0, y: 0, radius: 50 }] }));
		expect(played).toEqual([]);
	});
});

describe("attacks without A-A (M163)", () => {
	const token = (id, x, y) => ({ id, center: { x, y }, w: 100 });

	it("stretches a round to each target, past those it missed, once a round", async () => {
		const { played } = installWorld();
		const hit = token("a", 450, 50);
		const missed = token("b", 450, 250);
		await shot(token("me", 50, 50), [hit, missed], "jb2a.bullet.01.orange", { hits: [hit], rounds: 3, spacing: 120 });
		const [first, second] = effectsOf(played[0]);
		expect(first.calls.stretchTo[0][0]).toBe(hit);
		expect(argsOf([first, second], "missed")).toEqual([false, true]);
		expect(first.calls.repeats[0]).toEqual([3, 120]);
		expect(first.calls.randomizeMirrorY).toHaveLength(1);
	});

	it("scatters shot and tints a spray as the row says", async () => {
		const { played } = installWorld();
		await shot(token("me", 50, 50), [token("a", 450, 50)], "jb2a.bullet.01.orange", { look: { randomOffset: true, tint: true, tintColor: "#e8a33c" } });
		const [effect] = effectsOf(played[0]);
		expect(effect.calls.stretchTo[0][1].randomOffset).toBeGreaterThan(0);
		expect(effect.calls.tint[0][0]).toBe("#e8a33c");
	});

	it("swings at the attacker toward a target in reach, sized by the attacker's token", async () => {
		const { played } = installWorld();
		const target = token("a", 150, 50);
		await swing(token("me", 50, 50), [target], "jb2a.dagger.melee.02.white", { hits: [] });
		const [effect] = effectsOf(played[0]);
		expect(effect.calls.rotateTowards[0][0]).toBe(target);
		expect(effect.calls.size[0]).toEqual([5, { gridUnits: true }]);
		expect(effect.calls.missed[0][0]).toBe(true);
		expect(effect.calls.moveTowards).toBeUndefined();
	});

	it("throws a knife at a target past reach, and moves any other swing toward it", async () => {
		const { played } = installWorld();
		const far = token("a", 450, 50);
		await swing(token("me", 50, 50), [far], "jb2a.dagger.melee.02.white", { thrownPath: "jb2a.dagger.throw.01.white" });
		await swing(token("me", 50, 50), [far], "jb2a.club.melee.01.white");
		// A reach weapon reaches further.
		await swing(token("me", 50, 50), [token("b", 250, 50)], "jb2a.halberd.melee.01.white", { reach: 1 });
		const [thrown] = effectsOf(played[0]);
		expect(thrown.calls.file[0][0]).toBe("jb2a.dagger.throw.01.white");
		expect(thrown.calls.stretchTo[0][0]).toBe(far);
		expect(effectsOf(played[1])[0].calls.moveTowards[0][0]).toBe(far);
		expect(effectsOf(played[2])[0].calls.rotateTowards).toHaveLength(1);
	});

	it("plays a stun gun's static on the token it lands on", async () => {
		const { played } = installWorld();
		const target = token("a", 150, 50);
		await onToken([target], "jb2a.static_electricity.01.blue", 1);
		expect(effectsOf(played[0])[0].calls.attachTo[0][0]).toBe(target);
	});
});

describe("flash and impact (M158)", () => {
	const token = (id, x, y) => ({ id, center: { x, y }, w: 100 });

	it("flashes at the end of the barrel, turned toward each target, once a round", async () => {
		const { played } = installWorld();
		await flash(token("me", 50, 50), [token("a", 450, 50)], { rounds: 3, spacing: 120 });
		const [effect] = effectsOf(played[0]);
		expect(effect.calls.file[0][0]).toBe(MUZZLE_FLASH.path);
		expect(effect.calls.atLocation[0][0]).toEqual({ x: 100, y: 50 });
		expect(effect.calls.rotateTowards[0][0]).toEqual({ x: 450, y: 50 });
		expect(effect.calls.repeats[0]).toEqual([3, 120]);
	});

	it("strikes each target hit as the round lands, and nothing with none hit", async () => {
		const { played } = installWorld();
		const hit = token("a", 450, 50);
		await impact([hit], BULLET_IMPACT);
		await impact([], BULLET_IMPACT);
		expect(played).toHaveLength(1);
		const [effect] = effectsOf(played[0]);
		expect(effect.calls.attachTo[0][0]).toBe(hit);
		expect(effect.calls.delay[0][0]).toBe(BULLET_IMPACT.delay);
		expect(effect.calls.repeats).toBeUndefined();
	});

	it("plays on this client only, and tells the others to play it for themselves", async () => {
		const { played } = installWorld();
		const emitted = [];
		globalThis.game.socket = { emit: (name, data) => emitted.push([name, data]) };
		const placed = (id, x, y) => ({ ...token(id, x, y), document: { uuid: `Scene.s.Token.${id}` } });
		await flash(placed("me", 50, 50), [placed("a", 450, 50)], { rounds: 2, spacing: 120 });
		await impact([placed("a", 450, 50)], BULLET_IMPACT);
		expect(effectsOf(played[0])[0].calls.locally).toHaveLength(1);
		expect(effectsOf(played[1])[0].calls.locally).toHaveLength(1);
		expect(emitted).toEqual([
			[`system.${SYSTEM_ID}`, { action: "flash", source: "Scene.s.Token.me", targets: ["Scene.s.Token.a"], rounds: 2, spacing: 120 }],
			[`system.${SYSTEM_ID}`, { action: "impact", targets: ["Scene.s.Token.a"], look: BULLET_IMPACT, rounds: 1, spacing: 250 }]
		]);
	});

	it("shows a viewer who wants no flashes no flash and no strike, but a light that hangs", async () => {
		const { played } = installWorld({ photosensitive: true });
		await flash(token("me", 50, 50), [token("a", 450, 50)]);
		await impact([token("a", 450, 50)], BULLET_IMPACT);
		expect(played).toHaveLength(0);
		await impact([token("a", 450, 50)], { ...BULLET_IMPACT, steady: true });
		expect(played).toHaveLength(1);
	});

	it("plays another client's flash for this viewer, unless they want none", async () => {
		const { played } = installWorld();
		let listener = null;
		globalThis.game.socket = { emit: vi.fn(), on: (name, fn) => (listener = fn) };
		const tokens = { "Scene.s.Token.me": token("me", 50, 50), "Scene.s.Token.a": token("a", 450, 50) };
		globalThis.fromUuidSync = (uuid) => (tokens[uuid] ? { object: tokens[uuid] } : null);
		registerEffects();
		listener({ action: "flash", source: "Scene.s.Token.me", targets: ["Scene.s.Token.a"], rounds: 1, spacing: 250 });
		await settle();
		expect(effectsOf(played[0])[0].calls.file[0][0]).toBe(MUZZLE_FLASH.path);
		globalThis.game.settings.get = (module, key) => (module === "core" && key === "photosensitiveMode");
		listener({ action: "impact", targets: ["Scene.s.Token.a"], look: BULLET_IMPACT, rounds: 1, spacing: 250 });
		await settle();
		expect(played).toHaveLength(1);
		delete globalThis.fromUuidSync;
	});
});

describe("move (M158)", () => {
	/** A token on a canvas with a ticker that can be stepped by hand. */
	function stage({ calm = false } = {}) {
		const world = installWorld({ motion: !calm });
		const ticks = new Set();
		const emitted = [];
		const mesh = { position: { x: 150, y: 150, set(x, y) { this.x = x; this.y = y; } } };
		const refreshed = [];
		const token = { document: { uuid: "Scene.s.Token.t" }, center: { x: 150, y: 150 }, mesh, renderFlags: { set: (flags) => refreshed.push(flags) } };
		Object.assign(globalThis.canvas, { app: { ticker: { add: (fn) => ticks.add(fn), remove: (fn) => ticks.delete(fn) } } });
		globalThis.game.socket = { emit: (name, data) => emitted.push([name, data]), on: vi.fn() };
		globalThis.fromUuidSync = (uuid) => (uuid === token.document.uuid ? { object: token } : null);
		return { ...world, ticks, emitted, mesh, refreshed, token };
	}

	afterEach(() => {
		delete globalThis.fromUuidSync;
		vi.useRealTimers();
	});

	it("tells the other clients and moves this one's picture of the token, then puts it back", () => {
		vi.useFakeTimers({ toFake: ["performance", "setTimeout", "Date"] });
		const { ticks, emitted, mesh, refreshed, token } = stage();
		move(token, "lunge", { toward: { center: { x: 550, y: 150 } } });
		expect(emitted).toEqual([[`system.${SYSTEM_ID}`, { action: "motion", uuid: token.document.uuid, motion: "lunge", toward: { x: 400, y: 0 } }]]);
		expect(ticks.size).toBe(1);
		vi.advanceTimersByTime(MOTIONS.lunge.duration / 2);
		for (const tick of ticks) tick();
		expect(mesh.position.x).toBeGreaterThan(150);
		vi.advanceTimersByTime(MOTIONS.lunge.duration);
		for (const tick of [...ticks]) tick();
		expect(ticks.size).toBe(0);
		expect(refreshed).toEqual([{ refreshPosition: true }]);
	});

	it("still tells the others, but moves nothing for a viewer who wants no shaking", () => {
		const { ticks, emitted, token } = stage({ calm: true });
		move(token, "shake");
		expect(emitted).toHaveLength(1);
		expect(ticks.size).toBe(0);
	});
});

describe("linger", () => {
	const fire = (scene) => region(scene, {
		id: "fire1",
		shapes: [{ type: "rectangle", x: 0, y: 0, width: 200, height: 100 }],
		flags: { hazards: { kind: "fire", name: "Fire" } }
	});

	it("loops flames in each of a fire's squares, persisted under the Region's name, after ending the old ones", async () => {
		const { played, scene, ended } = installWorld();
		await linger(fire(scene));
		expect(ended).toEqual([`${SYSTEM_ID}-linger-fire1`]);
		const flames = effectsOf(played[0]);
		expect(flames).toHaveLength(2);
		expect(argsOf(flames, "file")).toEqual([LINGER_LOOKS.fire.path, LINGER_LOOKS.fire.path]);
		expect(argsOf(flames, "name")).toEqual([`${SYSTEM_ID}-linger-fire1`, `${SYSTEM_ID}-linger-fire1`]);
		expect(flames[0].calls.persist).toHaveLength(1);
	});

	it("tints a gas cloud, and lets smoke drift as plumes", async () => {
		const { played, scene } = installWorld();
		const cloud = (smoke) => region(scene, { shapes: [{ type: "circle", x: 0, y: 0, radius: 250 }], flags: { hazards: { kind: "gas", smoke } } });
		await linger(cloud(""));
		await linger(cloud("moderate"));
		expect(argsOf(played[0], "tint")).toEqual([LINGER_LOOKS.gas.tint]);
		expect(argsOf(played[1], "file")).toEqual([LINGER_LOOKS.smoke.path]);
		expect(argsOf(played[1], "size")).toEqual([5]);
	});

	it("is the active GM's alone, and off with the world's setting", async () => {
		let world = installWorld({ gm: false });
		await linger(fire(world.scene));
		expect(world.played).toEqual([]);
		expect(world.ended).toEqual([]);
		world = installWorld({ lingering: false });
		await linger(fire(world.scene));
		expect(world.played).toEqual([]);
		// What was showing goes.
		expect(world.ended).toHaveLength(1);
	});

	it("ends the effects of a Region that's gone, and starts those of one that has none", async () => {
		const { played, scene, ended, effects } = installWorld();
		const burning = fire(scene);
		scene.regions.set(burning.id, burning);
		effects.push({ data: { name: `${SYSTEM_ID}-linger-gone` } }, { data: { name: "someone-else" } });
		await refreshLingering();
		expect(ended).toContain(`${SYSTEM_ID}-linger-gone`);
		expect(ended).not.toContain("someone-else");
		expect(played).toHaveLength(1);
	});
});

describe("registerEffects", () => {
	it("plays a new area once on each client, and lingers only for a hazard", async () => {
		const { played, hooks, scene, ended } = installWorld();
		registerEffects();
		const blast = region(scene, {
			shapes: [{ type: "polygon", points: [], origin: { x: 50, y: 50 } }],
			flags: { [EFFECT_FLAG]: { look: "explosion", maximum: 20 }, rings: { increment: 1, rings: 0 } }
		});
		hooks.createRegion(blast);
		await settle();
		expect(played).toHaveLength(1);
		// Moving it later plays nothing.
		hooks.updateRegion(blast, { shapes: [] });
		await settle();
		expect(played).toHaveLength(1);
		expect(ended).toEqual([]);
	});

	it("lets a smoke grenade's cloud out with a puff, then keeps it drifting until its Region goes", async () => {
		const { played, hooks, scene, ended } = installWorld();
		registerEffects();
		const cloud = region(scene, { id: "smoke1", shapes: [{ type: "circle", x: 0, y: 0, radius: 150 }], flags: { hazards: { kind: "gas", smoke: "moderate" } } });
		hooks.createRegion(cloud);
		await settle();
		const files = played.flatMap((sections) => argsOf(sections, "file"));
		expect(files).toContain(BLAST_LOOKS.smoke.path);
		expect(files).toContain(LINGER_LOOKS.smoke.path);
		hooks.deleteRegion(cloud);
		await settle();
		expect(ended.at(-1)).toBe(`${SYSTEM_ID}-linger-smoke1`);
	});

	it("plays nothing for a Region on another scene", async () => {
		const { played, hooks, scene } = installWorld();
		registerEffects();
		const elsewhere = region({ ...scene, id: "other" }, { shapes: [{ type: "circle", x: 0, y: 0, radius: 50 }], flags: { [EFFECT_FLAG]: { look: "explosion" } } });
		hooks.createRegion(elsewhere);
		await settle();
		expect(played).toEqual([]);
	});
});
