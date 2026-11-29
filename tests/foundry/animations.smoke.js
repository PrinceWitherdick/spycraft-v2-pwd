/**
 * Weapon animations through Automated Animations (module/actions/animations.js), and the blasts, cones and lingering
 * effects the system draws itself with Sequencer (module/actions/effects.js, M157). Both only run when the suite is
 * started with their modules, so without them the batch has nothing to test:
 *
 *   npm run smoke -- --batch animations --modules sequencer,socketlib,autoanimations,JB2A_DnD5e
 *
 * The "weapon effects" tests need Sequencer and a JB2A only, and run without autoanimations too. The "attacks without
 * Automated Animations" tests (M163) need Sequencer and a JB2A with A-A off, so run the batch a second time:
 *
 *   npm run smoke -- --batch animations --modules sequencer,socketlib,JB2A_DnD5e
 */
import { LABEL_PREFIX, PRESET_VERSION, entryHash, presetEntries } from "../../module/rules/animation-preset.js";
import { v1Entries } from "../../module/rules/animation-preset-v1.js";
import { aaMenus, animateAttack, installedPath, resetAnimationEntries, animateThrow, animateZone, installAnimationPreset } from "../../module/actions/animations.js";
import { placeArea, placeBlast } from "../../module/actions/area.js";
import { effectsReady, move } from "../../module/actions/effects.js";
import { startFire } from "../../module/actions/hazards.js";
import { BLAST_LOOKS, BULLET_IMPACT, CONE_LOOKS, GROUND_CRACK, HEALING_LOOK, LINGER_LOOKS, MARKS, MOTIONS, MUZZLE_FLASH, VEHICLE_LOOKS } from "../../module/rules/effect-catalogue.js";
import { rollAttack } from "../../module/actions/attack.js";
import { suppressorFitted } from "../../module/actions/weapon-quirks.js";
import { healTracks } from "../../module/actions/check-results.js";
import { addStatus, removeStatuses } from "../../module/actions/conditions.js";
import { animateGroundCrack, refreshTableEffects } from "../../module/actions/table-effects.js";
import { cardState, commitCheckChange, rewriteCheckCard } from "../../module/chat/check-card.js";
import { SETTINGS } from "../../module/settings.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, stage, waitFor } from "./harness.js";
import { everyDie, newMessage, pause, setting, tokenOf, tokensDrawn, viewScene, withDice } from "./helpers.js";

/**
 * Sequencer 4.2.3 rejects now and then when several effects of one file start together and one is torn down while
 * another is still loading ("Cannot set properties of null (setting 'volume')" in its CanvasEffect._createSprite):
 * seen with A-A's shotgun and the system's cone and bursts alike, so it isn't the system's. Those rejections, from
 * Sequencer's own CanvasEffect._initialize, are kept from the harness's error log; any other still fails its test.
 */
window.addEventListener("unhandledrejection", (event) => {
	const reason = event.reason;
	// The same race shows as "reading 'texture'" in _applyDistanceScaling: both are the sprite gone mid-_initialize.
	const stack = String(reason?.stack ?? "");
	if (/properties of null/.test(String(reason?.message ?? reason)) && /sequencer\.js/.test(stack) && /CanvasEffect\._initialize/.test(stack)) {
		event.preventDefault();
		event.stopImmediatePropagation();
	}
});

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
	// Targeting a token before its arrows are drawn trips core's arrow animation (helpers.js tokensDrawn).
	await tokensDrawn(shooter, target);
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

	it("ship entries A-A takes as they are", () => {
		const models = globalThis.AutomatedAnimations.DataModels;
		const patreon = Boolean(game.modules.get("jb2a_patreon")?.active);
		if (models?.validateEntry) {
			for (const entry of presetEntries({ patreon })) {
				// Strict validation throws on a wrong type or value; filling it in changes nothing but the id A-A adds.
				expect(entryHash(models.validateEntry(entry)), entry.label).toBe(entryHash(entry));
				expect(entryHash(models.readEntry(entry).toObject()), entry.label).toBe(entryHash(entry));
			}
			return;
		}
		// A-A 7.1 has no data models: what it stores is what was shipped, each stamped with that hash.
		const stored = new Map(Object.values(globalThis.AutomatedAnimations.AutorecManager.getAutorecEntries()).flat().filter((entry) => entry?.label).map((entry) => [entry.label, entry]));
		for (const entry of presetEntries({ patreon, hasPath: installedPath })) {
			expect(stored.get(entry.label)?.metaData?.hash, entry.label).toBe(entryHash(entry));
		}
	});

	it("replace a version 1 entry no one edited, and keep one a GC edited", async () => {
		const store = aaMenus(globalThis.AutomatedAnimations);
		const readEntry = (entry) => ({ toObject: () => store.normalize(entry) });
		const manager = { getMenu: store.get, setMenu: store.set };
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

	it("put back the system's entries as shipped when the GC resets them (M161)", async () => {
		const store = aaMenus(globalThis.AutomatedAnimations);
		const label = `${LABEL_PREFIX} Pistol`;
		const before = { range: store.get("range"), melee: store.get("melee") };
		const saved = setting(SETTINGS.animationEntries);
		try {
			const pistol = before.range.find((entry) => entry.label === label);
			await store.set("range", before.range.map((entry) => (entry.label === label ? { ...entry, primary: { ...entry.primary, video: { ...entry.primary.video, color: "green" } } } : entry)));
			await store.set("melee", before.melee.filter((entry) => entry.label !== `${LABEL_PREFIX} Knife`));
			expect(await resetAnimationEntries({ ask: false })).toBe(true);
			const reset = store.get("range").find((entry) => entry.label === label);
			expect(reset.primary.video.color).toBe(pistol.primary.video.color);
			expect(reset.id).toBe(pistol.id);
			expect(store.get("melee").some((entry) => entry.label === `${LABEL_PREFIX} Knife`), "the deleted one back").toBe(true);
		} finally {
			await store.set("range", before.range);
			await store.set("melee", before.melee);
			await game.settings.set(SYSTEM_ID, SETTINGS.animationEntries, saved);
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
		// Only an agent's weapon has a round loaded (module/actions/ammo.js ammoProfile); the attack code passes `shot`.
		const watch = watchAnimations();
		try {
			animateAttack(shooter, weapon, [...game.user.targets], { shot: true });
			await watch.finished();
			expect(watch.started[0].primary.options.randomOffset).toBe(true);
		} finally {
			watch.stop();
		}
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

	it("fly a tracer round's own track, not ball's (M159)", async () => {
		const { shooter } = await range(["Beretta 92, 9mm P"]);
		const weapon = shooter.items.find((item) => item.type === "weapon");
		const fired = async (ammo) => {
			const watch = watchAnimations();
			try {
				animateAttack(shooter, weapon, [...game.user.targets], { ammo });
				await watch.finished();
				return watch.started[0];
			} finally {
				watch.stop();
			}
		};
		const tracer = await fired("tracer");
		const ball = await fired("standard");
		expect(tracer.primary.video.customPath).toBe("jb2a.bullet.03.blue");
		expect(ball.primary.video.animation).toBe("bullet");
		expect(ball.primary.video.customPath ?? "").not.toBe("jb2a.bullet.03.blue");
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
 * @returns {Promise<{file: string, name: string|null, missed: boolean}[]>}
 */
async function effectsDuring(act, { until = null } = {}) {
	const seen = new Map();
	const look = () => {
		for (const effect of globalThis.Sequencer.EffectManager.effects) {
			if (!seen.has(effect.id)) seen.set(effect.id, { file: String(effect.data?.file ?? ""), name: effect.data?.name ?? null, missed: Boolean(effect.data?.missed) });
		}
	};
	const timer = setInterval(look, 25);
	try {
		await act();
		if (until) await waitFor(() => (look(), [...seen.values()].some((entry) => entry.file.startsWith(until))), { message: `an effect playing ${until}` });
		else await pause(1500);
		// Persisted effects stay; the rest play out. A sequence's next effect can start a moment after the last one ends,
		// so it's done only when none has played for a while.
		const quiet = () => globalThis.Sequencer.EffectManager.effects.every((effect) => effect.data?.persist);
		do {
			await waitFor(quiet, { message: "the effects to finish", timeout: 20_000 });
			await pause(800);
			look();
		} while (!quiet());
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

	it("flash a pistol's muzzle and strike the target it hit (M158)", async () => {
		const { shooter, target } = await range(["Beretta 92, 9mm P"]);
		const weapon = shooter.items.find((item) => item.type === "weapon");
		const seen = await effectsDuring(async () => animateAttack(shooter, weapon, [tokenOf(target)], { hits: [tokenOf(target).actor.uuid] }), { until: BULLET_IMPACT.path });
		expect(plays(seen, MUZZLE_FLASH.path), "the flash").toBe(true);
		expect(plays(seen, BULLET_IMPACT.path), "the strike").toBe(true);
	});

	it("fire no flash through a fitted suppressor, nor strike a target missed (M158)", async () => {
		const { shooter, target } = await range(["Beretta 92, 9mm P"]);
		const weapon = shooter.items.find((item) => item.type === "weapon");
		const [suppressor] = await giveItems(shooter, "upgrades", ["Suppressor, handgun (removable)"]);
		await suppressor.update({ "system.installedIn": weapon.id, "system.condition": "intact" });
		expect(suppressorFitted(shooter, weapon), "fitted").toBe(true);
		const seen = await effectsDuring(async () => animateAttack(shooter, weapon, [tokenOf(target)], { hits: [], suppressed: suppressorFitted(shooter, weapon) }));
		expect(plays(seen, MUZZLE_FLASH.path), "no flash").toBe(false);
		expect(plays(seen, BULLET_IMPACT.path), "no strike").toBe(false);
	});

	it("lunge a knife fighter's picture toward the target and put it back, without moving the token (M158)", async () => {
		const { shooter, target } = await range();
		const token = tokenOf(shooter);
		const start = { x: token.document.x, y: token.document.y };
		let furthest = 0;
		const timer = setInterval(() => {
			furthest = Math.max(furthest, Math.hypot(token.mesh.position.x - token.center.x, token.mesh.position.y - token.center.y));
		}, 10);
		try {
			move(token, "lunge", { toward: tokenOf(target) });
			await pause(MOTIONS.lunge.duration + 300);
		} finally {
			clearInterval(timer);
		}
		expect(furthest, "it moved").toBeGreaterThan(1);
		expect(Math.hypot(token.mesh.position.x - token.center.x, token.mesh.position.y - token.center.y), "and came back").toBeLessThan(0.5);
		expect({ x: token.document.x, y: token.document.y }).toEqual(start);
	});

	it("mark a critical hit's target as it's activated, and an attacker's error (M158)", async () => {
		const { shooter, target } = await range(["Beretta 92, 9mm P"]);
		const weapon = shooter.items.find((item) => item.type === "weapon");
		const count = game.messages.size;
		await withDice(everyDie(20), () => rollAttack(shooter, { weapon: weapon.id }));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		// A standard NPC's threats can't be activated (p331); the GC lets this one's.
		await rewriteCheckCard(card, { ...cardState(card), noCritical: false });
		const marked = await effectsDuring(async () => {
			expect(await commitCheckChange(game.messages.get(card.id), { type: "threat", dice: cardState(game.messages.get(card.id)).threatCost }), "the critical").toBe(true);
		}, { until: MARKS.critical.path });
		expect(plays(marked, MARKS.critical.path)).toBe(true);
		stage("an error");
		const before = game.messages.size;
		await withDice(everyDie(1), () => rollAttack(shooter, { weapon: weapon.id }));
		const erred = await newMessage(before, (message) => cardState(message)?.attack, "the second attack card");
		const errors = await effectsDuring(async () => {
			expect(await commitCheckChange(erred, { type: "error", dice: 1 }), "the error").toBe(true);
		}, { until: MARKS.error.path });
		expect(plays(errors, MARKS.error.path)).toBe(true);
		expect(target.id).toBeTruthy();
	});
});

describe("attacks without Automated Animations (M163)", () => {
	if (game.modules.get("autoanimations")?.active || !effectsReady()) {
		it("need Sequencer and a JB2A without Automated Animations (run the batch with --modules sequencer,socketlib,JB2A_DnD5e)", () => {});
		return;
	}

	/** Attack with a weapon (or unarmed) and record the effects that start. */
	const attackEffects = (shooter, weaponId, until) => effectsDuring(() => rollAttack(shooter, { weapon: weaponId }), { until });

	it("fire a pistol's bullet at the target, found by the weapon's kind", async () => {
		const { shooter } = await range(["Beretta 92, 9mm P"]);
		const weapon = shooter.items.find((item) => item.type === "weapon");
		const seen = await attackEffects(shooter, weapon.id, "jb2a.bullet");
		expect(plays(seen, "jb2a.bullet.01.orange")).toBe(true);
		expect(plays(seen, MUZZLE_FLASH.path), "with its flash").toBe(true);
	});

	it("swing a knife, and fall back on a blow when unarmed", async () => {
		const { shooter } = await range(["Knife, escape"]);
		const knife = shooter.items.find((item) => item.type === "weapon");
		// Within reach it swings; past it, a knife is thrown (the scene's tokens may stand apart).
		const knifeSeen = await attackEffects(shooter, knife.id, "jb2a.dagger");
		expect(plays(knifeSeen, "jb2a.dagger.melee.02.white") || plays(knifeSeen, "jb2a.dagger.throw.01.white")).toBe(true);
		expect(plays(await attackEffects(shooter, null, "jb2a.unarmed_strike"), "jb2a.unarmed_strike.physical.01.blue")).toBe(true);
	});

	it("send a missed shot past the target", async () => {
		const { shooter, target } = await range(["Beretta 92, 9mm P"]);
		const weapon = shooter.items.find((item) => item.type === "weapon");
		const seen = await effectsDuring(async () => animateAttack(shooter, weapon, [tokenOf(target)], { hits: [] }), { until: "jb2a.bullet" });
		const bullets = seen.filter((entry) => entry.file.includes("bullet"));
		expect(bullets.length).toBeGreaterThan(0);
		expect(bullets.every((entry) => entry.missed)).toBe(true);
	});

	it("repeat a burst's rounds", async () => {
		const { shooter, target } = await range(["German State Arsenal MP-40, 9mm P"]);
		const weapon = shooter.items.find((item) => item.type === "weapon");
		const seen = await effectsDuring(async () => animateAttack(shooter, weapon, [tokenOf(target)], { rounds: 3 }), { until: "jb2a.bullet" });
		expect(seen.filter((entry) => entry.file.includes("bullet")).length).toBeGreaterThanOrEqual(3);
	});

	it("fly a tracer round's own track, not ball's (M159)", async () => {
		const { shooter, target } = await range(["Beretta 92, 9mm P"]);
		const weapon = shooter.items.find((item) => item.type === "weapon");
		const tracer = await effectsDuring(async () => animateAttack(shooter, weapon, [tokenOf(target)], { ammo: "tracer" }), { until: "jb2a.bullet" });
		const ball = await effectsDuring(async () => animateAttack(shooter, weapon, [tokenOf(target)]), { until: "jb2a.bullet" });
		expect(plays(tracer, "jb2a.bullet.03.blue")).toBe(true);
		expect(plays(ball, "jb2a.bullet.03.blue")).toBe(false);
		expect(plays(ball, "jb2a.bullet.01.orange")).toBe(true);
	});
});

describe("everything else that animates (M162)", () => {
	if (!effectsReady()) {
		it("has nothing to test without Sequencer and a JB2A (run the batch with --modules)", () => {});
		return;
	}

	/** The named effects playing now. */
	const named = (name) => globalThis.Sequencer.EffectManager.effects.filter((effect) => effect.data?.name === name);
	const lasting = (what, id) => `${SYSTEM_ID}-last-${what}-${id}`;

	// First: run after the wreck's test, whose scene is deleted just after its persisted smoke ends, Sequencer made no
	// effect for this light at all (2026-11-28), which looks like its persisted effects waiting on the deleted scene.
	it("blink a timed charge's square while it counts down, and stop when it goes off", async () => {
		const { shooter } = await range();
		const point = { x: tokenOf(shooter).center.x + 300, y: tokenOf(shooter).center.y };
		const card = await ChatMessage.implementation.create({
			content: "<p>Smoke charge</p>", whisper: [game.user.id],
			flags: { [SYSTEM_ID]: { charge: { actor: shooter.uuid, weapon: { id: "", name: "Smoke charge" }, scene: canvas.scene.id, point, trigger: "timer", timerRounds: 2, status: "armed", damage: { formula: "", types: [] } } } }
		});
		try {
			// After the batch's earlier tests, Sequencer now and then tears the light down while it's still loading (the
			// "setting 'volume'" race filtered above); the GM's next scene draw starts it again, as refreshTableEffects does.
			const lit = () => named(lasting("charge", card.id)).length === 1;
			await waitFor(lit, { message: "the blinking light", timeout: 3000 }).catch(() => refreshTableEffects());
			await waitFor(lit, { message: "the blinking light" });
			await card.update({ [`flags.${SYSTEM_ID}.charge.status`]: "triggered" });
			await waitFor(() => !named(lasting("charge", card.id)).length, { message: "the light to go out" });
		} finally {
			await card.delete();
		}
	});

	it("glow on a patient as they heal", async () => {
		const patient = await makeActor("agent");
		await viewScene([patient]);
		await tokensDrawn(patient);
		await patient.update(patient.system.healthUpdate("vitality", Math.max(0, patient.system.vitality.max - 5)));
		const seen = await effectsDuring(() => healTracks(patient, { vitality: 3 }, []), { until: HEALING_LOOK.path });
		expect(plays(seen, HEALING_LOOK.path)).toBe(true);
	});

	it("keep stars on a stunned token and flames on a burning one while it lasts, and end them with it", async () => {
		const { target } = await range();
		const token = tokenOf(target);
		await addStatus(target, "stunned");
		await addStatus(target, "burning");
		await waitFor(() => named(lasting("cond-stunned", token.id)).length === 1, { message: "the stars" });
		await waitFor(() => named(lasting("cond-burning", token.id)).length === 1, { message: "the flames" });
		expect(named(lasting("cond-stunned", token.id))[0].data.persist, "kept on the scene").toBe(true);
		await removeStatuses(target, ["stunned"]);
		await waitFor(() => !named(lasting("cond-stunned", token.id)).length, { message: "the stars to go with the stun" });
		expect(named(lasting("cond-burning", token.id)).length, "the flames stay").toBe(1);
		await token.document.delete();
		await waitFor(() => !named(lasting("cond-burning", token.id)).length, { message: "the flames to go with the token" });
	});

	it("fire a gadget's laser as a beam and its electricity as an arc", async () => {
		const { shooter, target } = await range();
		const gadget = (damage) => new Item.implementation({ name: "Smoke gadget", type: "weapon", system: { category: "gadget", damage } });
		const aa = game.modules.get("autoanimations")?.active;
		if (aa) {
			const watch = watchAnimations();
			try {
				animateAttack(shooter, gadget("3d6 laser"), [tokenOf(target)]);
				await watch.finished();
				expect(watch.started[0].primary.video.customPath).toBe("jb2a.lasershot.red");
			} finally {
				watch.stop();
			}
			return;
		}
		expect(plays(await effectsDuring(async () => animateAttack(shooter, gadget("3d6 laser"), [tokenOf(target)]), { until: "jb2a.lasershot" }), "jb2a.lasershot.red")).toBe(true);
		expect(plays(await effectsDuring(async () => animateAttack(shooter, gadget("3d6 electric"), [tokenOf(target)]), { until: "jb2a.electric_arc" }), "jb2a.electric_arc.01")).toBe(true);
	});

	it("burst on a vehicle hit, blow up a destroyed one and leave its wreck smoking until it's repaired", async () => {
		const vehicle = await makeActor("vehicle");
		await viewScene([vehicle]);
		await tokensDrawn(vehicle);
		const token = tokenOf(vehicle);
		const hit = await effectsDuring(() => vehicle.update({ "system.failedSaves": 1 }), { until: VEHICLE_LOOKS.hit.path });
		expect(plays(hit, VEHICLE_LOOKS.hit.path)).toBe(true);
		await vehicle.update({ "system.failedSaves": 40 });
		expect(vehicle.system.state).toBe("destroyed");
		await waitFor(() => named(lasting("wreck", token.id)).length === 1, { message: "the wreck's smoke" });
		await vehicle.update({ "system.failedSaves": 0 });
		await waitFor(() => !named(lasting("wreck", token.id)).length, { message: "the smoke to clear" });
	});

	it("crack the ground where a character lands", async () => {
		const { shooter } = await range();
		const seen = await effectsDuring(async () => animateGroundCrack(shooter), { until: "jb2a.impact.ground_crack" });
		expect(plays(seen, GROUND_CRACK.path)).toBe(true);
	});
});