/**
 * The tutorial for a group (M215, module/actions/tutorial-group.js), with a GC and one player on two real browsers: who
 * plays whom, a coach for each, the briefing sent, chapters that open for both at once, a secret roll the player learns
 * nothing from, guards who roll Initiative together, and the world left as it was found. Two players at once can only be
 * checked by hand.
 */
import { addStatus } from "../../module/actions/conditions.js";
import { transmitBriefing } from "../../module/actions/briefing.js";
import { currentBoard } from "../../module/actions/intel-phase.js";
import { SETTINGS } from "../../module/settings.js";
import { answerDialog, describe, expect, it, stage, waitFor } from "./harness.js";
import { click, flagOf, releaseTargets, setSetting, setting } from "./helpers.js";
import { PLAYER_ID, asPlayer, playerUser } from "./player.js";
import { worldNow } from "./tutorial-world.js";

const PLAYED = { timeout: 300_000 };
const { openTutorialGroup, clearTutorial } = game.system.api;

const run = () => setting(SETTINGS.tutorialRun);
const agent = () => game.actors.find((actor) => flagOf(actor, "tutorial")?.user === PLAYER_ID) ?? null;
const guards = () => game.scenes.get(run().scene).tokens.filter((token) => flagOf(token.actor, "tutorial")?.part === "guard");

/** The player's coach: where it is and what's on it, or null while there's none. */
const theirs = () => asPlayer(async () => {
	const { live } = await import(`/systems/${game.system.id}/module/actions/tutorial-world.js`);
	const coach = live.run?.coach;
	return coach ? { ...coach.progress, open: Boolean(coach.element), said: coach.element?.textContent ?? "" } : null;
});

/** Wait for the player's coach to be as described. */
const theirsIs = (is, message) => waitFor(async () => {
	const now = await theirs();
	return now && is(now) ? now : null;
}, { message, timeout: 30_000 });

/** Press a button on the player's coach. */
const theyPress = (action) => asPlayer(async (name) => {
	const { live } = await import(`/systems/${game.system.id}/module/actions/tutorial-world.js`);
	live.run.coach.element.querySelector(`[data-action=${name}]`).click();
	return true;
}, action);

/** Whether the player's card has a Next, rather than something to do. */
const theirNext = () => asPlayer(async () => {
	const { live } = await import(`/systems/${game.system.id}/module/actions/tutorial-world.js`);
	return Boolean(live.run.coach.element.querySelector("[data-action=next]"));
});

/** The player presses past cards until their place is as described. */
async function theyPressUntil(is, message) {
	for (let card = 0; card < 40; card++) {
		const now = await theirs();
		if (is(now)) return;
		stage(`the player's card "${now.due[0] ?? now.step}"`);
		await theyPress(now.due.length ? "dismiss" : await theirNext() ? "next" : "skip");
		await theirsIs((later) => later.step !== now.step || later.due.length !== now.due.length, `the player to leave "${now.step}"`);
	}
	throw new Error(`the player never came to ${message}`);
}

const theyGoTo = (step) => theyPressUntil((now) => now.step === step, `"${step}"`);

/** The GC does the same. */
async function goTo(coach, step) {
	for (let card = 0; card < 40 && coach.progress.step !== step; card++) {
		const { step: at, due } = coach.progress;
		stage(`the GC's card "${due[0] ?? at}"`);
		const button = due.length ? "dismiss" : coach.element.querySelector("[data-action=next]") ? "next" : "skip";
		await click(coach.element, `[data-action=${button}]`);
		await waitFor(() => coach.progress.step !== at || coach.progress.due.length !== due.length, { message: `the GC to leave "${at}"` });
	}
	expect(coach.progress.step).toBe(step);
}

/** Wait for a chapter to open for both. */
async function opens(coach, chapter) {
	await waitFor(() => coach.progress.chapter === chapter, { message: `"${chapter}" to open for the GC`, timeout: 30_000 });
	await theirsIs((now) => now.chapter === chapter && now.open, `"${chapter}" to open for the player`);
}

/** Run the body with a group's run set up, and take it away whatever became of it. */
async function withGroup(body) {
	releaseTargets();
	await clearTutorial();
	await setSetting(SETTINGS.gcActionDice, 5);
	const before = worldNow();
	let page = null;
	try {
		stage("starting");
		// The harness presses Play with the player ticked, and the player's page takes the first agent offered.
		const coach = await openTutorialGroup();
		expect(coach?.element, "the GC's coach").toBeTruthy();
		await theirsIs((now) => now.open, "the player's coach");
		await waitFor(() => canvas.ready && canvas.scene.id === run().scene, { message: "the map", timeout: 40_000 });
		page = run().page;
		await body(coach);
	} finally {
		releaseTargets();
		await clearTutorial();
	}
	await waitFor(async () => !(await theirs()), { message: "the player's coach put away" });
	await waitFor(() => JSON.stringify(worldNow().users) === JSON.stringify(before.users), { message: "the players as they were" });
	await waitFor(() => !currentBoard().transmissions.some((record) => record.page === page), { message: "the briefing off the Intel Phase's board" });
	expect(worldNow()).toEqual(before);
}

describe("tutorial-group", () => {
	it("gives the player an agent and a coach, moves everyone to the map, and leaves the world as it was", async () => {
		await withGroup(async (coach) => {
			expect(agent()?.testUserPermission(playerUser(), "OWNER"), "their agent is theirs").toBe(true);
			expect(playerUser().character?.id, "and their character").toBe(agent().id);
			expect(agent().system.actionDice.value, "with a session's dice").toBeGreaterThan(0);
			expect(game.scenes.active.id, "the map is the active scene").toBe(run().scene);
			expect(guards(), "one guard to a player").toHaveLength(1);
			expect(coach.progress).toMatchObject({ seats: ["gc"], step: "welcome-gc" });
			expect(await theirs()).toMatchObject({ seats: ["agent"], step: "welcome-player" });
			expect(coach.element.querySelector("[data-part=table]").textContent).toContain(playerUser().name);
		});
	}, PLAYED);

	it("opens each chapter for both once both are done, and shows the GC where the player is", async () => {
		await withGroup(async (coach) => {
			await goTo(coach, "send-briefing");
			await theyGoTo("get-briefing");
			const page = fromUuidSync(run().page);
			await transmitBriefing(page);
			await waitFor(() => coach.progress.step === "gc-dice", { message: "the GC's card to end as it's sent" });
			await theirsIs((now) => now.step === "read-briefing", "the player's briefing to open");
			await asPlayer(() => foundry.applications.instances.get(`${game.system.id}-briefing`).close({ animate: false }).then(() => true));
			await click(coach.element, "[data-action=next]");
			await waitFor(() => coach.progress.step === null, { message: "the GC at the chapter's end" });
			expect(run().group.chapter, "it waits for the player").toBe("briefing");
			await waitFor(() => coach.element.querySelector("[data-part=body]").textContent.includes(playerUser().name), { message: "who it's waiting for" });
			await theyPressUntil((now) => now.step === null || now.chapter !== "briefing", "the chapter's end");
			await opens(coach, "wall");
		});
	}, PLAYED);

	it("lets the GC move on early, and bring back a coach the player put away", async () => {
		await withGroup(async (coach) => {
			await theyPress("close");
			await waitFor(async () => !(await theirs()).open, { message: "the player's coach put away" });
			await click(coach.element, `[data-action=help][data-user="${PLAYER_ID}"]`);
			await theirsIs((now) => now.open, "Help to bring it back");
			await click(coach.element, "[data-action=moveOn]");
			await opens(coach, "wall");
			await click(coach.element, "[data-action=moveOn]");
			await opens(coach, "hall");
			const [guard] = guards();
			await waitFor(() => !guard.hidden, { message: "the guard in the hall" });
		});
	}, PLAYED);

	it("ends the player's lie without telling them, or anyone who looks, how it went", async () => {
		await withGroup(async (coach) => {
			for (const chapter of ["wall", "hall", "porter"]) {
				await click(coach.element, "[data-action=moveOn]");
				await opens(coach, chapter);
			}
			await theyPress("offer");
			await theirsIs((now) => now.step === "target-porter", "the talker's card");
			await theyGoTo("lie");
			const porter = game.scenes.get(run().scene).tokens.find((token) => flagOf(token.actor, "tutorial")?.part === "porter");
			await asPlayer(async ({ actorId, tokenId }) => {
				canvas.tokens.get(tokenId)?.setTarget(true, { releaseOthers: true });
				const { rollSkillCheck } = await import(`/systems/${game.system.id}/module/actions/check.js`);
				rollSkillCheck(game.actors.get(actorId), "bluff", { check: "deception" });
				return true;
			}, { actorId: agent().id, tokenId: porter.id });
			await theirsIs((now) => now.step === "secret", "the lie's card to end");
			const { results } = await theirs();
			expect(results.lie).toBe("done");
			expect(Object.values(run().group.settled[PLAYER_ID] ?? {}), "nor in the run's record").not.toContain("failure");
		});
	}, PLAYED);

	it("puts everyone in one fight, the guards as one, and ends it for both", async () => {
		await withGroup(async (coach) => {
			for (const chapter of ["wall", "hall", "porter", "desk"]) {
				await click(coach.element, "[data-action=moveOn]");
				await opens(coach, chapter);
			}
			const fight = await waitFor(() => game.combats.find((combat) => combat.scene?.id === run().scene), { message: "the fight" });
			expect(fight.combatants.size).toBe(2);
			const [guard] = guards();
			expect(guard.actorLink, "each guard his own health").toBe(false);
			await goTo(coach, "guard-initiative");
			await fight.rollAll();
			await waitFor(() => coach.progress.step === "begin", { message: "the guards' Initiative heard" });
			await fight.startCombat();
			await waitFor(() => coach.progress.step !== "begin", { message: "the fight begun" });
			await addStatus(guard.actor, "unconscious");
			await waitFor(() => coach.progress.step === "end-fight", { message: "the GC sent to end it" });
			await theirsIs((now) => now.step === "over-now", "the player sent on");
			answerDialog(() => "yes");
			await click(ui.combat, "[data-action=endCombat]");
			await waitFor(() => coach.progress.step === "over-now", { message: "the fight over" });
			// A player who falls is offered the way back up.
			await addStatus(agent(), "unconscious");
			await theirsIs((now) => now.due.includes("fallen"), "the fallen agent's card");
			await theyPress("offer");
			await waitFor(() => !agent().statuses.has("unconscious"), { message: "the agent up again" });
		});
	}, PLAYED);

	it("takes the briefing off the Intel Phase's board when it's cleared up", async () => {
		await withGroup(async () => {
			const { page } = run();
			await transmitBriefing(fromUuidSync(page), { quiet: true });
			expect(currentBoard().transmissions.some((record) => record.page === page)).toBe(true);
			await clearTutorial();
			expect(currentBoard().transmissions.some((record) => record.page === page)).toBe(false);
		});
	}, PLAYED);
});
