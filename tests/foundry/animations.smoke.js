/**
 * Weapon animations through Automated Animations (module/actions/animations.js), and the blasts, cones and lingering
 * effects the system draws itself with Sequencer (module/actions/effects.js, M157). Both only run when the suite is
 * started with their modules, so without them the batch has nothing to test:
 *
 *   npm run smoke -- --batch animations --modules sequencer,socketlib,autoanimations,JB2A_DnD5e
 *
 * The "weapon effects" tests need Sequencer and a JB2A only, and run without autoanimations too.
 */
import { LABEL_PREFIX, PRESET_VERSION, entryHash, presetEntries } from "../../module/rules/animation-preset.js";
import { v1Entries } from "../../module/rules/animation-preset-v1.js";
import { animateAttack, animateThrow, animateZone, installAnimationPreset } from "../../module/actions/animations.js";
import { placeArea, placeBlast } from "../../module/actions/area.js";
import { effectsReady } from "../../module/actions/effects.js";
import { startFire } from "../../module/actions/hazards.js";
import { BLAST_LOOKS, CONE_LOOKS, LINGER_LOOKS } from "../../module/rules/effect-catalogue.js";
import { rollAttack } from "../../module/actions/attack.js";
import { SETTINGS } from "../../module/settings.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, stage, waitFor } from "./harness.js";
import { pause, setting, tokenOf, viewScene } from "./helpers.js";

/**
 * Watch the animations A-A starts: what it passes its "aa.preAnimationStart" hook once it has
 * picked the entry and the JB2A file. Waiting for them to finish playing keeps an effect still
 * loading from outliving its test's scene.
 * @returns {{started: object[], finished: () => Promise<void>, stop: () => void}}
 */
function watchAnimations() {
	const started = [];
	const id = Hooks.on("aa.preAnimationStart", (data) => started.push(data));
	return {
		started,
		finished: async () => {
			await waitFor(() => started.length, { message: "A-A to start an animation" });
			// A repeated animation starts each round after a pause, at most 250 ms in the preset's entries
			// (module/rules/animation-preset.js repeatDelay), so none playing for twice that means done. The first wait
			// is longer: the effect may still be loading its file when the hook fires.
			const playing = () => globalThis.Sequencer.EffectManager.effects.length > 0;
			do {
				await pause(1000);
				await waitFor(() => !playing(), { message: "the animation to finish" });
				await pause(500);
			} while (playing());
		},
		stop: () => Hooks.off("aa.preAnimationStart", id)
	};
}

/** An NPC with the weapons named, which it's proficient with (p454), facing a target on the canvas. */
async function range(weapons = []) {
	const shooter = await makeActor("npc");
	const target = await makeActor("npc");
	if (weapons.length) await giveItems(shooter, "weapons", weapons);
	await viewScene([shooter, target]);
	tokenOf(target).setTarget(true, { releaseOthers: true });
	return { shooter, target };
}

/**
 * Attack and wait for A-A to start the animation.
 * @returns {Promise<object>} What A-A passed its hook.
 */
async function animatedAttack(shooter, weaponId) {
	const watch = watchAnimations();
	try {
		stage("the attack");
		await rollAttack(shooter, { weapon: weaponId });
		stage("the animation");
		// By then A-A's chat message fallback would have run on the card, had it not been stopped.
		await watch.finished();
		expect(watch.started.length, "one animation, not a second from the card").toBe(1);
		return watch.started[0];
	} finally {
		watch.stop();
	}
}

describe("animations", () => {
	if (!game.modules.get("autoanimations")?.active) {
		it("have nothing to test without Automated Animations (run the batch with --modules)", () => {});
		return;
	}

	it("add an entry for each kind of weapon to A-A's menus", () => {
		const menus = globalThis.AutomatedAnimations.AutorecManager.getAutorecEntries();
		const labels = (menu) => menus[menu].map((entry) => entry.label);
		expect(labels("range")).toContain(`${LABEL_PREFIX} Pistol`);
		expect(labels("melee")).toContain(`${LABEL_PREFIX} Knife`);
		expect(labels("ontoken")).toContain(`${LABEL_PREFIX} Explosive`);
		expect(setting(SETTINGS.animationEntries).version).toBe(PRESET_VERSION);
	});

	it("ship entries A-A's data models take as they are", () => {
		const { validateEntry, readEntry } = globalThis.AutomatedAnimations.DataModels;
		for (const entry of presetEntries({ patreon: Boolean(game.modules.get("jb2a_patreon")?.active) })) {
			// Strict validation throws on a wrong type or value; filling it in changes nothing but the id A-A adds.
			const valid = validateEntry(entry);
			expect(entryHash(valid), entry.label).toBe(entryHash(entry));
			expect(entryHash(readEntry(entry).toObject()), entry.label).toBe(entryHash(entry));
		}
	});

	it("replace a version 1 entry no one edited, and keep one a GC edited", async () => {
		const manager = globalThis.AutomatedAnimations.AutorecManager;
		const { readEntry } = globalThis.AutomatedAnimations.DataModels;
		const before = { range: manager.getMenu("range"), melee: manager.getMenu("melee") };
		const saved = { entries: setting(SETTINGS.animationEntries), legacy: setting(SETTINGS.animationPreset) };
		try {
			const v1 = Object.fromEntries(v1Entries(false).map((entry) => [entry.label, readEntry(entry).toObject()]));
			const pistol = v1[`${LABEL_PREFIX} Pistol`];
			const knife = v1[`${LABEL_PREFIX} Knife`];
			knife.primary.video.color = "green";
			const without = (menu) => before[menu].filter((entry) => ![pistol.label, knife.label].includes(entry.label));
			await manager.setMenu("range", [...without("range"), pistol]);
			await manager.setMenu("melee", [...without("melee"), knife]);
			await game.settings.set(SYSTEM_ID, SETTINGS.animationEntries, {});
			await game.settings.set(SYSTEM_ID, SETTINGS.animationPreset, 1);
			await installAnimationPreset();
			const found = (menu, label) => manager.getMenu(menu).find((entry) => entry.label === label);
			expect(found("range", pistol.label).metaData.version).toBe(PRESET_VERSION);
			expect(found("range", pistol.label).id).toBe(pistol.id);
			expect(found("melee", knife.label).primary.video.color).toBe("green");
			expect(setting(SETTINGS.animationEntries).version).toBe(PRESET_VERSION);
		} finally {
			await manager.setMenu("range", before.range);
			await manager.setMenu("melee", before.melee);
			await game.settings.set(SYSTEM_ID, SETTINGS.animationEntries, saved.entries);
			await game.settings.set(SYSTEM_ID, SETTINGS.animationPreset, saved.legacy);
		}
	});

	it("fire a pistol's bullet at the target, found by the weapon's kind", async () => {
		const { shooter, target } = await range(["Beretta 92, 9mm P"]);
		const weapon = shooter.items.find((item) => item.type === "weapon");
		const data = await animatedAttack(shooter, weapon.id);
		expect(data.primary.video.animation).toBe("bullet");
		expect(target.id).toBeTruthy();
	});

	it("swing a knife, and fall back on a blow when unarmed", async () => {
		const { shooter } = await range(["Knife, escape"]);
		const knife = shooter.items.find((item) => item.type === "weapon");
		expect((await animatedAttack(shooter, knife.id)).primary.video.animation).toBe("dagger");
		expect((await animatedAttack(shooter, null)).primary.video.animation).toBe("unarmedstrike");
	});

	it("throw a Molotov as a flask, and a blowgun's dart by its own animation key", async () => {
		const { shooter } = await range(["Molotov cocktail (×2)", "Blowgun"]);
		const weapon = (name) => shooter.items.find((item) => item.name === name);
		expect((await animatedAttack(shooter, weapon("Molotov cocktail (×2)").id)).primary.video.animation).toBe("flask");
		const patreon = Boolean(game.modules.get("jb2a_patreon")?.active);
		expect((await animatedAttack(shooter, weapon("Blowgun").id)).primary.video.animation).toBe(patreon ? "dart" : "bolt");
	});

	it("spray a shotgun's shot", async () => {
		const { shooter } = await range(["Remington Model 870, 12 gauge (shot)"]);
		const weapon = shooter.items.find((item) => item.type === "weapon");
		const data = await animatedAttack(shooter, weapon.id);
		expect(data.primary.options.randomOffset).toBe(true);
	});

	it("send a missed shot past the target", async () => {
		const { shooter, target } = await range(["Beretta 92, 9mm P"]);
		const weapon = shooter.items.find((item) => item.type === "weapon");
		const watch = watchAnimations();
		// A-A's handler, which holds who was hit, goes to the hook before it's sanitized.
		const handlers = [];
		const id = Hooks.on("aa.preDataSanitize", (handler) => handlers.push(handler));
		try {
			animateAttack(shooter, weapon, [...game.user.targets], { hits: [] });
			await watch.finished();
			expect(handlers[0].playOnMiss).toBe(true);
			expect(handlers[0].hitTargetsId).not.toContain(tokenOf(target).id);
		} finally {
			Hooks.off("aa.preDataSanitize", id);
			watch.stop();
		}
	});

	it("repeat a burst's rounds", async () => {
		const { shooter } = await range(["German State Arsenal MP-40, 9mm P"]);
		const weapon = shooter.items.find((item) => item.type === "weapon");
		const watch = watchAnimations();
		try {
			animateAttack(shooter, weapon, [...game.user.targets], { rounds: 3 });
			await watch.finished();
			expect(watch.started[0].primary.options.repeat).toBe(3);
		} finally {
			watch.stop();
		}
	});
});

/**
 * Record every Sequencer effect that starts on this client while `act` runs, by its file, polling the effect
 * manager, then wait for the short ones to finish so none outlives the test's scene.
 * @param {() => Promise<void>} act
 * @param {object} [options]
 * @param {string} [options.until] A file to wait for.
 * @returns {Promise<{file: string, name: string|null}[]>}
 */
async function effectsDuring(act, { until = null } = {}) {
	const seen = new Map();
	const look = () => {
		for (const effect of globalThis.Sequencer.EffectManager.effects) {
			if (!seen.has(effect.id)) seen.set(effect.id, { file: String(effect.data?.file ?? ""), name: effect.data?.name ?? null });
		}
	};
	const timer = setInterval(look, 25);
	try {
		await act();
		if (until) await waitFor(() => (look(), [...seen.values()].some((entry) => entry.file.startsWith(until))), { message: `an effect playing ${until}` });
		else await pause(1500);
		// Persisted effects stay; the rest play out.
		await waitFor(() => globalThis.Sequencer.EffectManager.effects.every((effect) => effect.data?.persist), { message: "the effects to finish", timeout: 20_000 });
	} finally {
		clearInterval(timer);
		look();
	}
	return [...seen.values()];
}

/** Whether an effect's file is the Sequencer path, or one of its stretched or numbered files. */
const plays = (entries, path) => entries.some((entry) => entry.file === path || entry.file.startsWith(`${path}.`) || entry.file.includes(path.replaceAll(".", "/")));

describe("weapon effects", () => {
	if (!effectsReady()) {
		it("have nothing to test without Sequencer and a JB2A (run the batch with --modules)", () => {});
		return;
	}

	it("fly a grenade thrown at an empty square to that square", async () => {
		const { shooter } = await range(["Grenade, fragmentation (×3)"]);
		const grenade = shooter.items.find((item) => item.type === "weapon");
		const spot = { x: tokenOf(shooter).center.x + 400, y: tokenOf(shooter).center.y, scene: canvas.scene.id };
		const seen = await effectsDuring(async () => animateThrow(shooter, grenade, spot), { until: "jb2a.throwable.throw.bomb" });
		expect(plays(seen, "jb2a.throwable.throw.bomb.01.black")).toBe(true);
	});

	it("burst a blast where its Region goes down, and not again when it's moved", async () => {
		const { shooter, target } = await range();
		const at = tokenOf(target).center;
		answerDialog(() => undefined);
		const seen = await effectsDuring(() => placeArea({
			actor: shooter, area: { kind: "blast", increment: 2, feet: 10 }, damage: { formula: "4d10", types: ["explosive"], ap: null, qualities: [] },
			amount: 20, name: "Smoke grenade burst", point: at, fixed: true
		}), { until: "jb2a.explosion" });
		expect(plays(seen, BLAST_LOOKS.explosion.path), "the explosion").toBe(true);
		expect(plays(seen, "jb2a.scorched_earth.black"), "a grenade leaves no scorch").toBe(false);
		const region = canvas.scene.regions.find((entry) => entry.name === "Smoke grenade burst");
		expect(region.getFlag(SYSTEM_ID, "effect")).toMatchObject({ look: "explosion", maximum: 40 });
		stage("moving it");
		const shape = region.toObject().shapes[0];
		const again = await effectsDuring(() => region.update({ shapes: [{
			...shape, points: shape.points.map((value) => value + 200), origin: { x: shape.origin.x + 200, y: shape.origin.y + 200 }
		}] }));
		expect(plays(again, BLAST_LOOKS.explosion.path), "no second blast").toBe(false);
	});

	it("leave scorched earth after a huge blast, as a demolished building's or a hazard's does", async () => {
		await range();
		answerDialog(() => undefined);
		const seen = await effectsDuring(() => placeBlast({ name: "Smoke bomb", point: canvas.scene.dimensions.sceneRect.center, formula: "20d6", increment: 2 }),
			{ until: "jb2a.scorched_earth" });
		expect(plays(seen, "jb2a.scorched_earth.black")).toBe(true);
	});

	it("spray a beehive round's cone along its Region", async () => {
		const { shooter, target } = await range();
		answerDialog(() => undefined);
		const seen = await effectsDuring(() => placeArea({
			actor: shooter, area: { kind: "cone", increment: 1, feet: 5 }, damage: { types: ["lethal"], ap: null, qualities: [] },
			amount: 10, name: "Smoke beehive", point: tokenOf(target).center, fixed: true
		}), { until: CONE_LOOKS.shrapnel.path });
		expect(seen.filter((entry) => entry.file.includes("bullet")).length).toBeGreaterThanOrEqual(CONE_LOOKS.shrapnel.count);
	});

	it("fire Suppressive Fire's rounds into its square", async () => {
		const { shooter } = await range(["German State Arsenal MP-40, 9mm P"]);
		const weapon = shooter.items.find((item) => item.type === "weapon");
		const square = canvas.grid.getOffset({ x: tokenOf(shooter).center.x + 300, y: tokenOf(shooter).center.y });
		const seen = await effectsDuring(async () => animateZone(shooter, weapon, square, 5), { until: "jb2a.bullet" });
		expect(seen.filter((entry) => entry.file.includes("bullet")).length).toBe(5);
	});

	it("keep flames on a fire while its Region lasts, and end them with it", async () => {
		const { shooter } = await range();
		const center = tokenOf(shooter).center;
		const square = { x: Math.floor(center.x / 100) + 3, y: Math.floor(center.y / 100) };
		answerDialog(() => undefined);
		await startFire({ scene: canvas.scene, name: "Smoke blaze", squares: [square], damage: 4 });
		const region = await waitFor(() => canvas.scene.regions.find((entry) => entry.name === "Smoke blaze"), { message: "the fire's Region" });
		const name = `${SYSTEM_ID}-linger-${region.id}`;
		const named = () => globalThis.Sequencer.EffectManager.effects.filter((effect) => effect.data?.name === name);
		await waitFor(() => named().length === 1, { message: "the fire's flames" });
		expect(named()[0].data.persist, "kept on the scene").toBe(true);
		expect(LINGER_LOOKS.fire.perSquare).toBe(true);
		await region.delete();
		await waitFor(() => !named().length, { message: "the flames to go with the Region" });
	});
});
