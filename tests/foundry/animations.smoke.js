/**
 * Weapon animations through Automated Animations (module/actions/animations.js). A-A only runs when
 * the suite is started with its modules, so without them the batch has nothing to test:
 *
 *   npm run smoke -- --batch animations --modules sequencer,socketlib,autoanimations,JB2A_DnD5e
 */
import { LABEL_PREFIX, PRESET_VERSION } from "../../module/rules/animation-preset.js";
import { animateAttack } from "../../module/actions/animations.js";
import { rollAttack } from "../../module/actions/attack.js";
import { SETTINGS } from "../../module/settings.js";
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
		expect(setting(SETTINGS.animationPreset)).toBe(PRESET_VERSION);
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
