/**
 * Weapon animations through Automated Animations (module/actions/animations.js). A-A only runs when
 * the suite is started with its modules, so without them the batch has nothing to test:
 *
 *   npm run smoke -- --batch animations --modules sequencer,socketlib,autoanimations,JB2A_DnD5e
 */
import { LABEL_PREFIX, PRESET_VERSION, entryHash, presetEntries } from "../../module/rules/animation-preset.js";
import { v1Entries } from "../../module/rules/animation-preset-v1.js";
import { animateAttack, installAnimationPreset } from "../../module/actions/animations.js";
import { rollAttack } from "../../module/actions/attack.js";
import { SETTINGS } from "../../module/settings.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, giveItems, it, makeActor, stage, waitFor } from "./harness.js";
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
