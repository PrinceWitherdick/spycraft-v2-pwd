/**
 * The tutorial's mission (M214, module/actions/tutorial.js): *The Night Desk* played from its first card to its last with
 * the real windows, cards, map and fight, once going well and once badly, and the world left as it was found
 * (docs/plans/m213-m215-tutorial.md §5). Each step's ring has to find what it points at.
 */
import { addStatus } from "../../module/actions/conditions.js";
import { SETTINGS } from "../../module/settings.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { NIGHT_DESK } from "../../module/tutorial/night-desk.js";
import { answerDialog, describe, expect, it, stage, waitFor } from "./harness.js";
import {
	attackFromSheet, click, clickCard, closeGameControl, fill, flagOf, frames, openGameControl, openWindow, releaseTargets, rollGcCheck, setting,
	setSetting, tokenOf, withDice
} from "./helpers.js";
import { worldNow } from "./tutorial-world.js";

const PLAYED = { timeout: 300_000 };
const STEPS = new Map(NIGHT_DESK.chapters.flatMap(({ steps }) => steps.map((step) => [step.id, step])));
const { openTutorial, clearTutorial } = game.system.api;

const part = (name) => game.actors.find((actor) => flagOf(actor, "tutorial")?.part === name) ?? null;
const newest = (is) => game.messages.contents.findLast(is);
const checkBy = (actor) => newest((message) => { const state = flagOf(message, "check"); return state?.actor === actor.uuid && !state.initiative; });
const damageTo = (actor) => newest((message) => flagOf(message, "damage")?.target === actor.uuid);
const tracker = () => (ui.combat.popout?.rendered ? ui.combat.popout : ui.combat);

/** Whether something is ringed, soon. */
const ringed = (coach) => waitFor(() => !coach.ring.classList.contains("spycraft-coach-ring--off"), { timeout: 3000, message: "a ring" }).then(() => true, () => false);

/**
 * What a reader does at each step that waits for something.
 * @param {number} natural What the checks' d20s land on.
 */
const deeds = (natural) => {
	const target = (name) => async () => (await waitFor(() => tokenOf(part(name)), { message: `the ${name}'s token` })).setTarget(true, { releaseOthers: true });
	const press = (action) => () => click(tracker(), `[data-action=${action}]`);
	const passTo = (name) => async () => {
		for (let turn = 0; turn < 3 && game.combat.combatant?.actorId !== part(name).id; turn++) {
			const before = game.combat.turn;
			await press("nextTurn")();
			await waitFor(() => game.combat.turn !== before, { message: "the next turn" });
		}
	};
	const covert = (skill, check) => () => rollGcCheck(part("agent"), skill, check, { more: [{}], natural });
	return {
		"open-briefing": (coach) => click(coach.element, "[data-action=showMe]"),
		"read-briefing": () => foundry.applications.instances.get(`${SYSTEM_ID}-briefing`).close({ animate: false }),
		"open-sheet": (coach) => click(coach.element, "[data-action=showMe]"),
		ask: async (coach) => {
			await click(coach.element, "[data-action=showMe]");
			const app = await openWindow(`${SYSTEM_ID}-roll-request`);
			fill(app.element, { roll: "athletics|climb|con", dc: "20", popup: false });
			app.element.querySelector("button[type=submit]").click();
		},
		climb: () => withDice([[natural, 20]], () => clickCard(newest((message) => flagOf(message, "rollRequest")), "[data-request-action=roll]")
			.then(() => waitFor(() => flagOf(checkBy(part("agent")), "check"), { message: "the climb" }))),
		// The least a die can add, so it still falls short. The card stays, to boost again, until it's skipped.
		boost: async (coach) => {
			await withDice([[1, 4]], () => clickCard(checkBy(part("agent")), "[data-check-action=boost]")
				.then(() => waitFor(() => flagOf(checkBy(part("agent")), "check").boosts?.length, { message: "the boost" })));
			await frames();
			expect(coach.progress.step, "still to boost").toBe("boost");
			await click(coach.element, "[data-action=skip]");
		},
		"target-guard": target("guard"),
		hide: covert("sneak", "hide"),
		"hide-heard": covert("sneak", "hide"),
		"guard-notice": () => clickCard(checkBy(part("agent")), "[data-check-action=applyResult]"),
		"target-porter": target("porter"),
		lie: covert("bluff", "deception"),
		"porter-answer": () => clickCard(checkBy(part("agent")), "[data-card-extra=oppose]"),
		initiative: () => click(part("agent").sheet, "[data-action=rollInitiative]"),
		"guard-initiative": press("rollNPC"),
		begin: press("startCombat"),
		"your-turn": passTo("agent"),
		"target-foe": target("guard"),
		attack: () => withDice([[natural, 20]], () => attackFromSheet(part("agent"), part("agent").items.find((item) => item.type === "weapon" && item.system.ranged))),
		damage: () => clickCard(checkBy(part("agent")), "[data-check-action=damage]"),
		// The guard shrugs this one off, so that his own turn is seen.
		apply: () => withDice([[20, 20]], () => clickCard(damageTo(part("guard")), "[data-damage-action=apply]")),
		"end-turn": passTo("guard"),
		"guard-target": target("agent"),
		"guard-attack": async () => withDice([[natural, 20]], () => click(part("guard").sheet, "[data-action=rollAttack]")
			.then(() => waitFor(() => checkBy(part("guard")), { message: "the guard's attack" }))),
		"guard-damage": async () => {
			await clickCard(checkBy(part("guard")), "[data-check-action=damage]");
			await clickCard(await waitFor(() => damageTo(part("agent")), { message: "the damage to the agent" }), "[data-damage-action=apply]");
		},
		// However long the dice would take, he falls now.
		"fight-on": () => addStatus(part("guard"), "unconscious"),
		"end-fight": async () => {
			answerDialog(() => "yes");
			await press("endCombat")();
		},
		heal: (coach) => (part("agent").system.vitality.damage
			? click(part("agent").sheet, "[data-action=healVitality]") : click(coach.element, "[data-action=skip]"))
	};
};

/**
 * Play the run to its end.
 * @param {number} natural
 * @returns {Promise<{shown: string[], unringed: string[], coach: object}>}
 */
async function playThrough(natural) {
	stage("starting");
	const coach = await openTutorial();
	expect(coach?.element, "the coach").toBeTruthy();
	await waitFor(() => canvas.ready && tokenOf(part("agent"))?.targetArrows && tokenOf(part("guard"))?.targetArrows, { message: "the map", timeout: 40_000 });
	const acts = deeds(natural);
	const shown = [];
	const unringed = [];
	const place = () => JSON.stringify([coach.progress.step, coach.progress.chapter, coach.progress.due, coach.progress.finished]);
	for (let card = 0; !coach.progress.finished && card < 120; card++) {
		const before = place();
		const { step: id, due } = coach.progress;
		const step = STEPS.get(id);
		stage(`the card "${due[0] ?? id}"`);
		await frames();
		if (due.length) await click(coach.element, "[data-action=dismiss]");
		else {
			shown.push(id);
			if (step.open || step.point) {
				const show = coach.element.querySelector("[data-action=showMe]");
				// Show me would open what the step is there to have the reader open, and end it.
				if (step.until?.signal !== "open" && !(await ringed(coach)) && show) show.click();
				if (step.until?.signal !== "open" && place() === before && !(await ringed(coach))) unringed.push(id);
			}
			if (place() === before) {
				if (step.until) await acts[id](coach);
				else await click(coach.element, "[data-action=next]");
			}
		}
		await waitFor(() => place() !== before, { message: `the coach to leave "${due[0] ?? id}"`, timeout: 20_000 });
	}
	return { shown, unringed, coach };
}

/** Run the body, and take the tutorial away whatever became of it. */
async function withTutorial(body) {
	releaseTargets();
	await clearTutorial();
	await setSetting(SETTINGS.gcActionDice, 5);
	try {
		await body();
	} finally {
		releaseTargets();
		await clearTutorial();
	}
}

describe("tutorial", () => {
	it("is played to its end when all goes well, and leaves the world as it was", async () => {
		await withTutorial(async () => {
			const before = worldNow();
			const { shown, unringed } = await playThrough(17);
			expect(shown).toContain("over");
			expect(shown).toContain("damage");
			expect(shown).toContain("end-fight");
			expect(shown.at(-1)).toBe("onward");
			// The rounds' cards name nobody, so they're told by their fight, whichever GC's browser posts them.
			const rounds = game.messages.filter((message) => flagOf(message, "ofCombat"));
			expect(rounds.length, "the fight's own cards").toBeGreaterThan(0);
			for (const message of rounds) expect(flagOf(message, "tutorial")?.run).toBe(setting(SETTINGS.tutorialRun).id);
			expect(unringed, "steps that ringed nothing").toEqual([]);
			expect(setting(SETTINGS.gcActionDice), "the GC's dice during the run").toBeLessThan(5);
			await clearTutorial();
			expect(worldNow()).toEqual(before);
		});
	}, PLAYED);

	it("is played to its end when all goes badly, and leaves the world as it was", async () => {
		await withTutorial(async () => {
			const before = worldNow();
			const { shown } = await playThrough(3);
			for (const id of ["boost", "short", "hide-heard", "missed", "fight-on"]) expect(shown).toContain(id);
			expect(shown.at(-1)).toBe("onward");
			await clearTutorial();
			expect(worldNow()).toEqual(before);
		});
	}, PLAYED);

	it("casts a guard of the first level, armed, at the strength the fight was weighed at", async () => {
		await withTutorial(async () => {
			await openTutorial();
			const { system, items } = part("guard");
			expect(system.defense.total, "Defense").toBe(12);
			expect(system.damageSaveTotal, "Damage save").toBe(7);
			expect(items.some((item) => item.type === "weapon"), "a gun").toBe(true);
			expect(part("agent").system.actionDice.value, "her action dice").toBeGreaterThan(0);
		});
	}, PLAYED);

	it("keeps the reader's place when it's closed, and goes on from there", async () => {
		await withTutorial(async () => {
			const coach = await openTutorial();
			await click(coach.element, "[data-action=next]");
			await waitFor(() => setting(SETTINGS.tutorialRun)?.progress?.step === "open-briefing", { message: "the place stored" });
			const made = part("agent").id;
			coach.close();
			const again = await openTutorial();
			expect(again.progress.step).toBe("open-briefing");
			expect(part("agent").id, "the same agent").toBe(made);
		});
	}, PLAYED);

	it("is on Game Control's Mission page, to play, resume and clear up", async () => {
		await withTutorial(async () => {
			const control = await openGameControl("mission");
			const buttons = () => [...control.element.querySelectorAll("[data-section=learn] [data-action]")].map((button) => button.dataset.action);
			try {
				await waitFor(() => buttons().join() === "openTutorial,openTutorialGroup", { message: "to play alone or with a group" });
				await openTutorial();
				await waitFor(() => buttons().join() === "openTutorial,clearTutorial", { message: "to go on or clear up" });
				await clearTutorial();
				await waitFor(() => buttons().join() === "openTutorial,openTutorialGroup", { message: "to play again" });
			} finally {
				await closeGameControl(control);
			}
		});
	}, PLAYED);

	it("stops where it is when it's cleared up while it's being set up, and leaves the world as it was", async () => {
		await withTutorial(async () => {
			const before = worldNow();
			const opening = openTutorial();
			await waitFor(() => setting(SETTINGS.tutorialRun)?.id, { message: "the run's record" });
			await clearTutorial();
			expect(await opening).toBe(null);
			expect(worldNow()).toEqual(before);
		});
	}, PLAYED);

	it("leaves a copy the GC made of its agent, as the campaign's own", async () => {
		await withTutorial(async () => {
			await openTutorial();
			const copy = await part("agent").clone({ name: "Smoke Kept" }, { save: true, addSource: true });
			expect(flagOf(copy, "tutorial")?.run, "the run's mark").toBeFalsy();
			await clearTutorial();
			expect(game.actors.has(copy.id)).toBe(true);
			await copy.delete();
		});
	}, PLAYED);

	it("asks before putting back dice that something else has changed", async () => {
		await withTutorial(async () => {
			const coach = await openTutorial();
			coach.close();
			await setSetting(SETTINGS.gcActionDice, 9);
			answerDialog(() => "no");
			await clearTutorial();
			expect(setting(SETTINGS.gcActionDice), "kept, as asked").toBe(9);
		});
	}, PLAYED);
});
