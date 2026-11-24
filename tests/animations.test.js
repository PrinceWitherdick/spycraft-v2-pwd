import { afterEach, describe, expect, it, vi } from "vitest";
import { LABEL_PREFIX, PRESET_VERSION } from "../module/rules/animation-preset.js";
import { animateAttack, animateHits, animateSweep, animateThrow, animateZone, installAnimationPreset, registerAnimations } from "../module/actions/animations.js";
import { projectile } from "../module/actions/effects.js";
import { SETTINGS } from "../module/settings.js";
import { SYSTEM_ID } from "../module/system-id.js";

// scene.js brings in the data models, which need Foundry to load.
vi.mock("../module/actions/scene.js", () => ({ actorToken: (actor) => actor?.token ?? null }));
// The Sequencer layer is tested in tests/effects.test.js; here, what it's asked to fly.
vi.mock("../module/actions/effects.js", () => ({ projectile: vi.fn(async () => {}) }));

const WORKFLOW_MARK = `${SYSTEM_ID}Workflow`;

/** A token document whose placeable is on the canvas. */
const tokenDoc = (id) => ({ object: { id } });

/** An actor with its token on the canvas. */
const actor = (id) => ({ token: tokenDoc(id) });

/**
 * Foundry's globals as the animations code reads them.
 * @param {object} [options]
 * @param {boolean} [options.active=true]  Whether Automated Animations is active.
 * @param {boolean} [options.onDamage=false] The system's "Animate weapons on" setting set to the damage roll.
 * @param {boolean} [options.diceSoNice=false]
 * @param {boolean} [options.patreon=false]  Whether the Patreon JB2A is active.
 * @param {boolean} [options.gm=true]        Whether this user is the active GM.
 * @param {number} [options.preset=0]        The preset version the world has, as version 1 recorded it.
 * @param {number} [options.aaVersion=5]     The version of A-A's menus.
 */
function installWorld({ active = true, onDamage = false, diceSoNice = false, patreon = false, gm = true, preset = 0, aaVersion = 5 } = {}) {
	const playAnimation = vi.fn(async () => {});
	const menus = { melee: [], range: [], ontoken: [] };
	const setMenu = vi.fn(async (menu, entries) => (menus[menu] = entries));
	let ids = 0;
	const readEntry = (entry) => ({ toObject: () => ({ id: `aa${++ids}`, ...structuredClone(entry) }) });
	const waitFor3DAnimationByMessageID = vi.fn(async () => {});
	const hooks = {};
	const actors = { "Actor.target": actor("target"), "Actor.other": actor("other") };
	const user = { id: "me" };
	const systemSettings = { [SETTINGS.animationPreset]: preset, [SETTINGS.animationEntries]: {}, [SETTINGS.animateOn]: onDamage ? "damage" : "attack" };
	const set = vi.fn(async (module, key, value) => (systemSettings[key] = value));
	Object.assign(globalThis, {
		game: {
			modules: new Map([
				["autoanimations", { active }],
				["dice-so-nice", { active: diceSoNice }],
				["jb2a_patreon", { active: patreon }]
			]),
			settings: {
				get: (module, key) => (module === SYSTEM_ID ? systemSettings[key] : undefined),
				set
			},
			user,
			users: { activeGM: gm ? user : { id: "gm" } },
			i18n: { localize: (key) => key, format: (key) => key },
			dice3d: { waitFor3DAnimationByMessageID }
		},
		AutomatedAnimations: {
			playAnimation,
			AutorecManager: { getMenu: (menu) => menus[menu], setMenu, getAutorecEntries: () => ({ ...menus, version: aaVersion }) },
			DataModels: { readEntry }
		},
		Hooks: { on: (name, fn) => (hooks[name] = fn), once: (name, fn) => (hooks[name] = fn) },
		Item: { implementation: class { constructor(data) { Object.assign(this, data); } } },
		canvas: { dimensions: { distance: 5 } },
		fromUuidSync: (uuid) => actors[uuid] ?? null
	});
	return { playAnimation, menus, setMenu, set, waitFor3DAnimationByMessageID, hooks, systemSettings };
}

/** The options the system passes A-A for a weapon of no known kind, at a Medium character's reach, all targets hit. */
const baseOptions = (targets) => ({ targets, playOnMiss: true, hitTargets: targets, extraNames: [], reach: 0, [WORKFLOW_MARK]: true });

/** Let the fire-and-forget animation run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
	for (const key of ["game", "AutomatedAnimations", "Hooks", "Item", "canvas", "fromUuidSync"]) delete globalThis[key];
});

describe("animateAttack", () => {
	it("plays the weapon from the attacker's token to the targets", async () => {
		const { playAnimation } = installWorld();
		const weapon = { name: "Mystery gun" };
		animateAttack(actor("shooter"), weapon, [{ id: "target" }, undefined]);
		await settle();
		expect(playAnimation).toHaveBeenCalledWith({ id: "shooter" }, weapon, baseOptions([{ id: "target" }]));
	});

	it("names the weapon's kind for A-A to fall back on", async () => {
		const { playAnimation } = installWorld();
		animateAttack(actor("shooter"), { name: "Glock 17, 9mm", system: { category: "servicePistol" } }, []);
		await settle();
		expect(playAnimation.mock.calls[0][2].extraNames).toEqual([`${LABEL_PREFIX} Pistol`]);
	});

	it("repeats a ranged animation for each round of a burst, up to 6", async () => {
		const { playAnimation } = installWorld();
		animateAttack(actor("shooter"), { name: "MP5" }, [], { rounds: 1 });
		animateAttack(actor("shooter"), { name: "MP5" }, [], { rounds: 3 });
		animateAttack(actor("shooter"), { name: "M249" }, [], { rounds: 20 });
		await settle();
		expect(playAnimation.mock.calls.map((call) => call[2].overrideRepeat)).toEqual([undefined, 3, 6]);
	});

	it("gives A-A the reach past the first square, in squares", async () => {
		const { playAnimation } = installWorld();
		animateAttack(actor("shooter"), { name: "Halberd" }, [], { reach: 10 });
		await settle();
		expect(playAnimation.mock.calls[0][2].reach).toBe(1);
	});

	it("names an unarmed attack as the dialog does", async () => {
		const { playAnimation } = installWorld();
		animateAttack(actor("shooter"), null, []);
		await settle();
		expect(playAnimation.mock.calls[0][1]).toMatchObject({ name: "spycraft.attack.unarmed", type: "weapon" });
		expect(playAnimation.mock.calls[0][2].extraNames).toEqual([`${LABEL_PREFIX} Unarmed`]);
	});

	it("waits for Dice So Nice to land the card's roll", async () => {
		const { playAnimation, waitFor3DAnimationByMessageID } = installWorld({ diceSoNice: true });
		animateAttack(actor("shooter"), { name: "Pistol" }, [], { message: { id: "card", rolls: [{}] } });
		await settle();
		expect(waitFor3DAnimationByMessageID).toHaveBeenCalledWith("card");
		expect(playAnimation).toHaveBeenCalledOnce();
	});

	it("sends a shot past the targets it missed", async () => {
		const { playAnimation } = installWorld();
		const hit = { id: "a", actor: { uuid: "Actor.a" } };
		const missed = { id: "b", actor: { uuid: "Actor.b" } };
		animateAttack(actor("shooter"), { name: "Pistol" }, [hit, missed], { hits: ["Actor.a"] });
		animateAttack(actor("shooter"), { name: "Pistol" }, [missed], { hits: [] });
		await settle();
		expect(playAnimation.mock.calls[0][2]).toMatchObject({ playOnMiss: true, hitTargets: [hit] });
		expect(playAnimation.mock.calls[1][2].hitTargets).toEqual([]);
	});

	it("leaves a hit's animation to the damage roll when the setting says so", async () => {
		const { playAnimation } = installWorld({ onDamage: true });
		animateAttack(actor("shooter"), { name: "Pistol" }, []);
		animateAttack(actor("shooter"), { name: "Pistol" }, [], { damage: false });
		await settle();
		expect(playAnimation).toHaveBeenCalledOnce();
	});

	it("does nothing without the module, or without the attacker on the canvas", async () => {
		const { playAnimation } = installWorld({ active: false });
		animateAttack(actor("shooter"), { name: "Pistol" }, []);
		await settle();
		installWorld();
		animateAttack({ token: { object: null } }, { name: "Pistol" }, []);
		await settle();
		expect(playAnimation).not.toHaveBeenCalled();
		expect(globalThis.AutomatedAnimations.playAnimation).not.toHaveBeenCalled();
	});

	it("logs a failure instead of throwing it", async () => {
		const { playAnimation } = installWorld();
		playAnimation.mockRejectedValueOnce(new Error("no Sequencer"));
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		animateAttack(actor("shooter"), { name: "Pistol" }, []);
		await settle();
		expect(error).toHaveBeenCalledOnce();
		error.mockRestore();
	});
});

describe("animateHits", () => {
	it("plays on the targets hit when the setting says to animate on damage", async () => {
		const { playAnimation } = installWorld({ onDamage: true });
		animateHits(actor("shooter"), { name: "Pistol" }, ["Actor.target", "Actor.gone"], null);
		await settle();
		expect(playAnimation.mock.calls[0][2].targets).toEqual([{ id: "target" }]);
	});

	it("waits for the attack roll's animation otherwise", async () => {
		const { playAnimation } = installWorld();
		animateHits(actor("shooter"), { name: "Pistol" }, ["Actor.target"], null);
		await settle();
		expect(playAnimation).not.toHaveBeenCalled();
	});
});

describe("A-A's chat message fallback", () => {
	it("is stopped on the system's cards, but not on the system's own workflows or other messages", () => {
		const { hooks } = installWorld();
		registerAnimations();
		const run = (data) => {
			hooks["AutomatedAnimations-WorkflowStart"](data, {});
			return Boolean(data.stopWorkflow);
		};
		expect(run({ workflow: { flags: { [SYSTEM_ID]: { check: {} } } } })).toBe(true);
		expect(run({ workflow: null, [WORKFLOW_MARK]: true })).toBe(false);
		expect(run({ workflow: { flags: { core: {} } } })).toBe(false);
	});
});

describe("installAnimationPreset", () => {
	const labels = (menus) => Object.values(menus).flat().map((entry) => entry.label);

	it("adds the system's entries to A-A's menus once A-A is ready, and records what it added", async () => {
		const { hooks, menus, set } = installWorld();
		registerAnimations();
		await hooks["aa.initialize"]();
		expect(labels(menus)).toContain(`${LABEL_PREFIX} Pistol`);
		const pistol = menus.range.find((entry) => entry.label === `${LABEL_PREFIX} Pistol`);
		expect(pistol.id).toMatch(/^aa/);
		expect(pistol.metaData).toMatchObject({ name: LABEL_PREFIX, version: PRESET_VERSION });
		expect(pistol.metaData.hash).toBeTruthy();
		const [, key, record] = set.mock.calls[0];
		expect(key).toBe(SETTINGS.animationEntries);
		expect(record.version).toBe(PRESET_VERSION);
		expect(record.labels).toEqual(expect.arrayContaining(labels(menus)));
	});

	it("picks the Patreon JB2A's grenade when it's there", async () => {
		const { menus } = installWorld({ patreon: true });
		await installAnimationPreset();
		const grenade = menus.range.find((entry) => entry.label === `${LABEL_PREFIX} Grenade`);
		expect(grenade.primary.video.animation).toBe("grenade");
	});

	it("leaves a world that has the set, other GMs and players, and worlds without A-A alone", async () => {
		for (const world of [{ gm: false }, { active: false }]) {
			const { setMenu } = installWorld(world);
			await installAnimationPreset();
			expect(setMenu, JSON.stringify(world)).not.toHaveBeenCalled();
		}
		const { setMenu, systemSettings } = installWorld();
		systemSettings[SETTINGS.animationEntries] = { version: PRESET_VERSION, labels: [] };
		await installAnimationPreset();
		expect(setMenu).not.toHaveBeenCalled();
	});

	it("adds nothing, and records nothing, to menus of a version it wasn't written for", async () => {
		const { setMenu, set } = installWorld({ aaVersion: 6 });
		const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
		await installAnimationPreset();
		expect(setMenu).not.toHaveBeenCalled();
		expect(set).not.toHaveBeenCalled();
		expect(warning).toHaveBeenCalledOnce();
		warning.mockRestore();
	});

	it("logs a failed write and tries again next time", async () => {
		const { setMenu, set } = installWorld();
		setMenu.mockRejectedValueOnce(new Error("bad menu"));
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		await installAnimationPreset();
		expect(error).toHaveBeenCalledOnce();
		expect(set).not.toHaveBeenCalled();
		error.mockRestore();
	});
});

describe("what A-A can't aim at (M157)", () => {
	/** An actor whose token stands at a point. */
	const thrower = () => ({ token: { object: { id: "thrower", center: { x: 50, y: 50 } } } });

	afterEach(() => projectile.mockClear());

	it("flies a charge thrown at a spot to that spot, as the weapon's kind", async () => {
		installWorld();
		globalThis.canvas.scene = { id: "here" };
		const grenade = { name: "Grenade, fragmentation", system: { category: "hurled", subCategory: "HG", damage: "4d10 explosive" } };
		animateThrow(thrower(), grenade, { x: 400, y: 300, scene: "here" });
		await settle();
		expect(projectile).toHaveBeenCalledWith({ x: 50, y: 50 }, [{ x: 400, y: 300 }], "jb2a.throwable.throw.bomb.01.black");
	});

	it("flies nothing to a spot on another scene", async () => {
		installWorld();
		globalThis.canvas.scene = { id: "here" };
		animateThrow(thrower(), null, { x: 400, y: 300, scene: "elsewhere" });
		await settle();
		expect(projectile).not.toHaveBeenCalled();
	});

	it("fires Suppressive Fire's rounds into its square", async () => {
		installWorld();
		Object.assign(globalThis.canvas, { ready: true, grid: { size: 100, getCenterPoint: ({ i, j }) => ({ x: j * 100 + 50, y: i * 100 + 50 }) } });
		animateZone(thrower(), { name: "M249", system: { category: "saw" } }, { i: 2, j: 3 }, 5);
		await settle();
		const [from, points, path] = projectile.mock.calls[0];
		expect(from).toEqual({ x: 50, y: 50 });
		expect(points).toHaveLength(5);
		for (const point of points) expect(Math.hypot(point.x - 350, point.y - 250)).toBeLessThanOrEqual(35);
		expect(path).toBe("jb2a.bullet.02.orange");
	});

	it("sweeps a Strafe's rounds through the empty squares between its targets", async () => {
		installWorld();
		const strafed = [{ token: { center: { x: 100, y: 0 } }, square: 1 }, { token: { center: { x: 400, y: 0 } }, square: 4 }];
		animateSweep(thrower(), { name: "MP5", system: { category: "lightSmg" } }, strafed);
		animateSweep(thrower(), null, [{ token: { center: { x: 100, y: 0 } }, square: 1 }, { token: { center: { x: 200, y: 0 } }, square: 2 }]);
		await settle();
		expect(projectile).toHaveBeenCalledTimes(1);
		expect(projectile.mock.calls[0][1]).toEqual([{ x: 200, y: 0 }, { x: 300, y: 0 }]);
	});
});
