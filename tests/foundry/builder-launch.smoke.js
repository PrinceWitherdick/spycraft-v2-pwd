/**
 * The character builder's launch and Finish (milestone M10, phase 5; M208): a new agent with the draft kept on the
 * user, and a player's build written at once, with no approval to wait for. A player Foundry doesn't let create actors
 * (the seeded player is a plain Player) has the GM's client create it, and the GM is told in a whisper with a button
 * to the agent's sheet. The player's side runs on the second client.
 */
import { answerDialog, describe, expect, it, makeActor, messagesSince, waitFor } from "./harness.js";
import { BUILDING, builderWindow, change, click, clickCard, find, flagOf, newMessage, redraw, setSetting } from "./helpers.js";
import { asPlayer, givePlayer, playerUser } from "./player.js";
import { BUILD_NOTICE_FLAG } from "../../module/actions/build-notice.js";
import { GM_TOOLKIT_TYPE } from "../../module/actions/gm-toolkit.js";
import { AgentBuilder, DRAFT_FLAG, newWindowId } from "../../module/apps/AgentBuilder.js";
import { NEW_AGENT_MACRO_FLAG, NEW_AGENT_SLOT } from "../../module/apps/new-agent-macro.js";
import { SETTINGS } from "../../module/settings.js";
import { SYSTEM_ID } from "../../module/system-id.js";

/**
 * Take back whatever a test left of a build on a user: the draft and the character it was given. A GM's GM Toolkit
 * isn't from a build, so it stays their character.
 */
async function clearBuild(user) {
	if (user.getFlag(SYSTEM_ID, DRAFT_FLAG)) await user.unsetFlag(SYSTEM_ID, DRAFT_FLAG);
	if (user.character && user.character.type !== GM_TOOLKIT_TYPE) await user.update({ character: null });
}

/** On the player's page: close every builder window and sheet a test opened. */
const closePlayerWindows = () => asPlayer(() => Promise.all([...foundry.applications.instances.values()]
	.filter((app) => app.id.includes("-builder-") || app.document?.documentName === "Actor")
	.map((app) => app.close())).then(() => true));

/**
 * On the player's page: open a build (their new agent, or an agent's), name it, choose a class if asked, and finish
 * it. The builder batch checks each step's requirements; this sets them aside, so a name is enough. Sent as source,
 * so it has everything it needs inside.
 * @param {{name: string, actorId?: string, cls?: string}} arg
 * @returns {Promise<{actorId: string, level: boolean, user: boolean}>} The agent written, whether its level window
 *   opened next, and whether the player could create actors themself.
 */
async function playerBuild({ name, actorId, cls }) {
	const { AgentBuilder: Builder, newWindowId: newId, windowId: agentId } = await import(`/systems/${game.system.id}/module/apps/AgentBuilder.js`);
	const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
	const wait = async (test, what) => {
		for (let tries = 0; tries < 600; tries++) {
			const value = test();
			if (value) return value;
			await sleep(100);
		}
		throw new Error(`the player's page timed out waiting for ${what}`);
	};
	const existing = actorId ? game.actors.get(actorId) : null;
	const id = existing ? agentId(existing) : newId(game.user);
	if (existing) Builder.open(existing);
	else Builder.openNew();
	const app = await wait(() => {
		const found = foundry.applications.instances.get(id);
		return found?.rendered && found.element?.querySelector("[data-action=finish]") ? found : null;
	}, "the builder");
	const input = await wait(() => app.element.querySelector("[name=name]"), "the name field");
	input.value = name;
	input.dispatchEvent(new Event("change", { bubbles: true }));
	await wait(() => app.draft.name === name, "the name to be taken");
	if (cls) {
		app.element.querySelector("[data-action=goStep][data-step=class]").click();
		const card = await wait(() => [...app.element.querySelectorAll(".spycraft-builder__card")]
			.find((entry) => entry.querySelector("a")?.textContent.trim() === cls), "the class's card");
		card.querySelector("[data-action=chooseClass]").click();
		await wait(() => app.draft.system.advancement.length === 1, "the class to be taken");
	}
	const status = app.status.bind(app);
	app.status = () => ({ ...status(), blocking: 0, confirm: [] });
	await app.render();
	app.element.querySelector("[data-action=finish]").click();
	await wait(() => !app.rendered, "the builder to close");
	const actor = existing ?? await wait(() => game.actors.find((entry) => entry.name === name), "the agent to be created");
	// A game above Level 1 opens the next level's window, which a build with a class gains.
	const level = cls ? await wait(() => foundry.applications.instances.get(agentId(actor, "level"))?.rendered, "the level window") : false;
	return { actorId: actor.id, level, user: game.user.can("ACTOR_CREATE") };
}

/**
 * The whisper to the GMs about an agent a player built.
 * @param {number} count The messages before the build.
 * @param {Actor} actor
 * @returns {Promise<ChatMessage>}
 */
const noticeFor = (count, actor) => newMessage(count, (message) => flagOf(message, BUILD_NOTICE_FLAG)?.actor === actor.uuid, "the GM's notice");

describe("builder launch", () => {
	it("gives each player the New Agent macro in slot 1, which opens a new agent's builder", async () => {
		const macro = game.macros.find((entry) => entry.getFlag(SYSTEM_ID, NEW_AGENT_MACRO_FLAG));
		expect(Boolean(macro), "the New Agent macro").toBe(true);
		expect(macro.ownership.default, "every player may run it").toBe(CONST.DOCUMENT_OWNERSHIP_LEVELS.LIMITED);
		expect(game.user.hotbar?.[NEW_AGENT_SLOT], "not on the GC's bar").not.toBe(macro.id);
		if (typeof window.smokePlayer !== "function") return;
		try {
			const seen = await asPlayer(async ({ id, slot }) => {
				const { newWindowId: newId } = await import(`/systems/${game.system.id}/module/apps/AgentBuilder.js`);
				const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
				const wait = async (test) => {
					for (let tries = 0; tries < 600; tries++) {
						if (test()) return true;
						await sleep(100);
					}
					return false;
				};
				const inSlot = await wait(() => game.user.hotbar?.[slot] === id);
				const macro = game.macros.get(id);
				await macro?.execute();
				const opened = await wait(() => foundry.applications.instances.get(newId(game.user))?.rendered);
				await foundry.applications.instances.get(newId(game.user))?.close();
				return { inSlot, canExecute: Boolean(macro?.canExecute), opened };
			}, { id: macro.id, slot: NEW_AGENT_SLOT });
			expect(seen, "on the player's page").toEqual({ inSlot: true, canExecute: true, opened: true });
		} finally {
			await clearBuild(playerUser());
		}
	}, BUILDING);

	it("builds a new agent with the draft kept on the user, and creates the agent on Finish", async () => {
		try {
			AgentBuilder.openNew();
			const builder = await builderWindow(newWindowId(game.user));
			expect(builder.step).toBe("concept");
			// An agent not created yet starts with no name.
			expect(find(builder, "[name=name]").value).toBe("");
			await redraw(builder, () => change(find(builder, "[name=name]"), "Directory Recruit"));
			await builder.close();
			await waitFor(() => AgentBuilder.savedDraft(game.user)?.name === "Directory Recruit", { message: "the draft to be kept on the user" });
			expect(game.actors.some((actor) => actor.name === "Directory Recruit")).toBe(false);

			// Carrying on, the class's Career Level names the item Finish creates.
			AgentBuilder.openNew();
			const reopened = await builderWindow(newWindowId(game.user));
			expect(reopened.draft.name).toBe("Directory Recruit");
			await redraw(reopened, () => click(reopened, "[data-action=goStep][data-step=class]"));
			const card = [...reopened.element.querySelectorAll(".spycraft-builder__card")].find((entry) => entry.querySelector("a")?.textContent.trim() === "Soldier");
			await redraw(reopened, () => card.querySelector("[data-action=chooseClass]").click());
			// The GM finishes past what's unmet, and confirms what's left unspent.
			const count = game.messages.size;
			answerDialog(() => "yes");
			answerDialog(() => "yes");
			await click(reopened, "[data-action=finish]");
			const actor = await waitFor(() => game.actors.find((entry) => entry.name === "Directory Recruit"), { message: "the agent to be created", timeout: 45_000 });
			const soldier = await waitFor(() => actor.items.find((item) => item.type === "class"), { message: "the class" });
			expect(actor.system.advancement.map((entry) => entry.class)).toEqual([soldier.id]);
			expect(actor.system.careerLevel).toBe(1);
			expect(actor.system.xp).toBe(1000);
			await waitFor(() => !AgentBuilder.hasDraft(game.user), { message: "the user's draft to be cleared" });
			// The GM's own build tells no one.
			expect(messagesSince(count).some((message) => flagOf(message, BUILD_NOTICE_FLAG))).toBe(false);
		} finally {
			await clearBuild(game.user);
		}
	}, BUILDING);

	it("writes a player's new agent at once, made by the GM's client, and tells the GM; a game above Level 1 goes on to the next level (p29)", async () => {
		const player = playerUser();
		try {
			await setSetting(SETTINGS.startingLevel, 2);
			const count = game.messages.size;
			const built = await asPlayer(playerBuild, { name: "Player Recruit", cls: "Soldier" });
			// The seeded player may not create actors, so the GM's client made it for them.
			expect(built.user, "the player may create actors").toBe(false);
			const actor = await waitFor(() => game.actors.get(built.actorId), { message: "the agent on the GM's page" });
			expect(actor.name).toBe("Player Recruit");
			expect(actor.testUserPermission(player, "OWNER")).toBe(true);
			expect(actor.system.careerLevel).toBe(1);
			await waitFor(() => !AgentBuilder.hasDraft(player), { message: "the player's draft to be cleared" });
			expect(player.character?.id).toBe(actor.id);
			// The player goes on to Level 2 themself, in the level window that opens next.
			expect(built.level, "the level window on the player's page").toBe(true);

			// The GM is told in a whisper, whose button opens the agent's sheet.
			const notice = await noticeFor(count, actor);
			expect(notice.whisper).toContain(game.user.id);
			expect(notice.whisper).not.toContain(player.id);
			await clickCard(notice, "[data-build-notice=sheet]");
			await waitFor(() => actor.sheet.rendered, { message: "the agent's sheet" });
			await actor.sheet.close();
		} finally {
			await closePlayerWindows();
			await clearBuild(player);
		}
	}, BUILDING);

	it("makes a player's agent from the createAgent query only while they have a build kept, once for each token, and closes the GM's window on it unsaved", async () => {
		const player = playerUser();
		const answer = CONFIG.queries[`${SYSTEM_ID}.createAgent`];
		const name = "Query Recruit";
		const { NONE, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
		// Only what a build writes is taken: an ownership asked for is not.
		const data = { name, system: {}, items: [], ownership: { default: OWNER } };
		const made = () => game.actors.filter((actor) => actor.name === name);
		try {
			// No build kept, so no agent: a player can't make agents through the query at will.
			expect(await answer({ data, token: "first" }, { user: player })).toBe(null);
			expect(made().length).toBe(0);
			await player.setFlag(SYSTEM_ID, DRAFT_FLAG, JSON.stringify({ name }));
			// The GM has the same build open, with a change not yet saved.
			AgentBuilder.openNew(player);
			const builder = await builderWindow(newWindowId(player));
			await redraw(builder, () => change(find(builder, "[name=name]"), "GM's Edit"));
			// Two tries with one token, as a retry after an answer too late: one agent.
			const [id, again] = await Promise.all([answer({ data, token: "second" }, { user: player }), answer({ data, token: "second" }, { user: player })]);
			expect(again).toBe(id);
			expect(await answer({ data, token: "second" }, { user: player }), "a try once the draft is cleared").toBe(id);
			expect(made().length).toBe(1);
			const actor = game.actors.get(id);
			expect(actor.testUserPermission(player, "OWNER")).toBe(true);
			expect(actor.ownership.default).toBe(NONE);
			// The GM's window closes without keeping its change as a draft, so the build can't be finished twice.
			await waitFor(() => !builder.rendered, { message: "the GM's window to close" });
			await new Promise((resolve) => setTimeout(resolve, 2500));
			expect(AgentBuilder.hasDraft(player), "the draft kept again").toBe(false);
		} finally {
			await Actor.implementation.deleteDocuments(made().map((actor) => actor.id));
			await clearBuild(player);
		}
	}, BUILDING);

	it("writes a build on a player's own agent at once too, and tells the GM", async () => {
		const player = playerUser();
		const actor = await makeActor("agent");
		await givePlayer(actor);
		try {
			const count = game.messages.size;
			await asPlayer(playerBuild, { name: "Sheet Recruit", actorId: actor.id });
			await waitFor(() => actor.name === "Sheet Recruit" && !AgentBuilder.hasDraft(actor), { message: "the build to be written", timeout: 45_000 });
			const notice = await noticeFor(count, actor);
			expect(notice.whisper).toContain(game.user.id);
		} finally {
			await closePlayerWindows();
			await clearBuild(player);
		}
	}, BUILDING);
});
