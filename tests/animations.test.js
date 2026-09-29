import { afterEach, describe, expect, it, vi } from "vitest";
import { LABEL_PREFIX, PRESET_VERSION } from "../module/rules/animation-preset.js";
import { animateAttack, animateHits, installAnimationPreset, registerAnimations } from "../module/actions/animations.js";
import { SETTINGS } from "../module/settings.js";
import { SYSTEM_ID } from "../module/system-id.js";

// scene.js brings in the data models, which need Foundry to load.
vi.mock("../module/actions/scene.js", () => ({ actorToken: (actor) => actor?.token ?? null }));

const WORKFLOW_MARK = `${SYSTEM_ID}Workflow`;

/** A token document whose placeable is on the canvas. */
const tokenDoc = (id) => ({ object: { id } });

/** An actor with its token on the canvas. */
const actor = (id) => ({ token: tokenDoc(id) });

/**
 * Foundry's globals as the animations code reads them.
 * @param {object} [options]
 * @param {boolean} [options.active=true]  Whether Automated Animations is active.
 * @param {boolean} [options.onDamage=false] Its "Play on damage" setting.
 * @param {boolean} [options.diceSoNice=false]
 * @param {boolean} [options.patreon=false]  Whether the Patreon JB2A is active.
 * @param {boolean} [options.gm=true]        Whether this user is the active GM.
 * @param {number} [options.preset=0]        The preset version the world has.
 */
function installWorld({ active = true, onDamage = false, diceSoNice = false, patreon = false, gm = true, preset = 0 } = {}) {
	const playAnimation = vi.fn(async () => {});
	const mergeMenus = vi.fn(async () => {});
	const waitFor3DAnimationByMessageID = vi.fn(async () => {});
	const hooks = {};
	const actors = { "Actor.target": actor("target"), "Actor.other": actor("other") };
	const user = { id: "me" };
	const systemSettings = { [SETTINGS.animationPreset]: preset };
	const set = vi.fn(async (module, key, value) => (systemSettings[key] = value));
	Object.assign(globalThis, {
		game: {
			modules: new Map([
				["autoanimations", { active }],
				["dice-so-nice", { active: diceSoNice }],
				["jb2a_patreon", { active: patreon }]
			]),
			settings: {
				get: (module, key) => (module === SYSTEM_ID ? systemSettings[key] : module === "autoanimations" && key === "playonDamage" && onDamage),
				set
			},
			user,
			users: { activeGM: gm ? user : { id: "gm" } },
			i18n: { localize: (key) => key, format: (key) => key },
			dice3d: { waitFor3DAnimationByMessageID }
		},
		AutomatedAnimations: { playAnimation, AutorecManager: { mergeMenus, getAutorecEntries: () => ({ version: 6 }) } },
		Hooks: { on: (name, fn) => (hooks[name] = fn), once: (name, fn) => (hooks[name] = fn) },
		Item: { implementation: class { constructor(data) { Object.assign(this, data); } } },
		canvas: { dimensions: { distance: 5 } },
		fromUuidSync: (uuid) => actors[uuid] ?? null
	});
	return { playAnimation, mergeMenus, set, waitFor3DAnimationByMessageID, hooks };
}

/** The options the system passes A-A for a weapon of no known kind, at a Medium character's reach. */
const baseOptions = (targets) => ({ targets, playOnMiss: false, extraNames: [], reach: 0, [WORKFLOW_MARK]: true });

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

	it("leaves a hit's animation to the damage roll when A-A plays on damage", async () => {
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
	it("plays on the targets hit when A-A plays on damage", async () => {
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
	it("merges the system's entries into A-A's menus once A-A is ready, and records the version", async () => {
		const { hooks, mergeMenus, set } = installWorld();
		registerAnimations();
		await hooks["aa.initialize"]();
		expect(mergeMenus).toHaveBeenCalledOnce();
		const [menu, options] = mergeMenus.mock.calls[0];
		expect(options).toEqual({ melee: true, range: true, ontoken: true });
		expect(menu.version).toBe(6);
		expect(menu.range.map((entry) => entry.label)).toContain(`${LABEL_PREFIX} Pistol`);
		expect(set).toHaveBeenCalledWith(SYSTEM_ID, SETTINGS.animationPreset, PRESET_VERSION);
	});

	it("picks the Patreon JB2A's grenade when it's there", async () => {
		const { mergeMenus } = installWorld({ patreon: true });
		await installAnimationPreset();
		const grenade = mergeMenus.mock.calls[0][0].range.find((entry) => entry.label === `${LABEL_PREFIX} Grenade`);
		expect(grenade.primary.video.animation).toBe("grenade");
	});

	it("leaves a world that has the set, other GMs and players, and worlds without A-A alone", async () => {
		for (const world of [{ preset: PRESET_VERSION }, { gm: false }, { active: false }]) {
			const { mergeMenus } = installWorld(world);
			await installAnimationPreset();
			expect(mergeMenus, JSON.stringify(world)).not.toHaveBeenCalled();
		}
	});

	it("logs a failed merge and tries again next time", async () => {
		const { mergeMenus, set } = installWorld();
		mergeMenus.mockRejectedValueOnce(new Error("bad menu"));
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		await installAnimationPreset();
		expect(error).toHaveBeenCalledOnce();
		expect(set).not.toHaveBeenCalled();
		error.mockRestore();
	});
});
