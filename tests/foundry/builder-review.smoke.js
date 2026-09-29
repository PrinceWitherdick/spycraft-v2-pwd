/**
 * The character builder's launch and approval (milestone M10, phase 5): a new agent with the draft
 * kept on the user, and a player's build going to the GM, who sends it back
 * with a note or approves it (p55, p62–63). The player's side runs on the second client.
 */
import { answerDialog, describe, expect, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { BUILDING, builderWindow, change, click, clickCard, find, flagOf, loc, newMessage, redraw } from "./helpers.js";
import { asPlayer, givePlayer, playerUser } from "./player.js";
import { REVIEW_CARD_FLAG, REVIEW_FLAG, isPending, reviewOf } from "../../module/actions/build-review.js";
import { GM_TOOLKIT_TYPE } from "../../module/actions/gm-toolkit.js";
import { AgentBuilder, DRAFT_FLAG, newWindowId, windowId } from "../../module/apps/AgentBuilder.js";
import { NEW_AGENT_MACRO_FLAG, NEW_AGENT_SLOT } from "../../module/apps/new-agent-macro.js";
import { SYSTEM_ID } from "../../module/system-id.js";

/** The directory's buttons under its own, as text. */
async function directoryButtons() {
	await ui.actors.render({ force: true });
	return [...ui.actors.element.querySelectorAll(".spycraft-directory-builds button")].map((button) => button.textContent.trim());
}

/**
 * Take back whatever a test left of a build on a user: the draft, the review and the character it was
 * given. A GM's GM Toolkit isn't from a build, so it stays their character.
 */
async function clearBuild(user) {
	const flags = user.flags?.[SYSTEM_ID] ?? {};
	for (const key of [DRAFT_FLAG, REVIEW_FLAG]) if (key in flags) await user.unsetFlag(SYSTEM_ID, key);
	if (user.character && user.character.type !== GM_TOOLKIT_TYPE) await user.update({ character: null });
}

/**
 * On the player's page: open a build (their new agent, or an agent's), and look at it, withdraw it,
 * or name it and send it to the GM. The builder batch checks each step's requirements; sending sets
 * them aside, as the GM approving past them may. Sent as source, so it has everything it needs inside.
 * @param {{action: "look"|"withdraw"|"send", name?: string, actorId?: string}} arg
 */
async function playerBuild({ action, name, actorId }) {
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
	const actor = actorId ? game.actors.get(actorId) : null;
	const id = actor ? agentId(actor) : newId(game.user);
	if (actor) Builder.open(actor);
	else Builder.openNew();
	const app = await wait(() => {
		const found = foundry.applications.instances.get(id);
		return found?.rendered && found.element?.querySelector("[data-action=finish], [data-action=withdraw]") ? found : null;
	}, "the builder");
	const seen = () => ({
		name: app.draft.name,
		locked: app.locked,
		inert: Boolean(app.element.querySelector(".spycraft-builder__content[inert]")),
		banner: app.element.querySelector(".spycraft-builder__review")?.textContent.replace(/\s+/g, " ").trim() ?? "",
		withdraw: Boolean(app.element.querySelector("[data-action=withdraw]")),
		finish: app.element.querySelector("[data-action=finish]")?.textContent.trim() ?? ""
	});
	if (action === "look") {
		const state = seen();
		await app.close();
		return state;
	}
	if (action === "withdraw") {
		app.element.querySelector("[data-action=withdraw]").click();
		await wait(() => !app.locked && app.element.querySelector("[data-action=finish]"), "the build to be withdrawn");
		const state = seen();
		await app.close();
		return state;
	}
	const before = seen();
	if (name) {
		const input = await wait(() => app.element.querySelector("[name=name]"), "the name field");
		input.value = name;
		input.dispatchEvent(new Event("change", { bubbles: true }));
		await wait(() => app.draft.name === name, "the name to be taken");
	}
	const status = app.status.bind(app);
	app.status = () => ({ ...status(), blocking: 0, confirm: [] });
	await app.render();
	app.element.querySelector("[data-action=finish]").click();
	await wait(() => !app.rendered, "the builder to close");
	return before;
}

describe("builder review", () => {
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
			// With no build waiting, the directory has no buttons of the system's.
			expect(await directoryButtons()).toEqual([]);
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
			answerDialog(() => "yes");
			answerDialog(() => "yes");
			await click(reopened, "[data-action=finish]");
			const actor = await waitFor(() => game.actors.find((entry) => entry.name === "Directory Recruit"), { message: "the agent to be created", timeout: 45_000 });
			const soldier = await waitFor(() => actor.items.find((item) => item.type === "class"), { message: "the class" });
			expect(actor.system.advancement.map((entry) => entry.class)).toEqual([soldier.id]);
			expect(actor.system.careerLevel).toBe(1);
			expect(actor.system.xp).toBe(1000);
			await waitFor(() => !AgentBuilder.hasDraft(game.user), { message: "the user's draft to be cleared" });
		} finally {
			await clearBuild(game.user);
		}
	}, BUILDING);

	it("sends a player's new agent to the GM, who sends it back with a note and then approves it (p55, p62–63)", async () => {
		const player = playerUser();
		try {
			// The player sends it, and can then read it but not change it.
			const count = game.messages.size;
			const fresh = await asPlayer(playerBuild, { action: "send", name: "Player Recruit" });
			expect(fresh.finish).toBe(loc("spycraft.builder.review.send"));
			await waitFor(() => isPending(player), { message: "the build to wait for the GM" });
			expect(reviewOf(player).name).toBe("Player Recruit");
			expect(AgentBuilder.savedDraft(player)?.name).toBe("Player Recruit");
			const waiting = await asPlayer(playerBuild, { action: "look" });
			expect([waiting.locked, waiting.inert, waiting.withdraw]).toEqual([true, true, true]);
			expect(waiting.banner).toBe(loc("spycraft.builder.review.waitingLine"));

			// The GM is told in a whisper, and sees it in the directory.
			const sent = await newMessage(count, (message) => flagOf(message, REVIEW_CARD_FLAG)?.kind === "sent", "the GM's whisper");
			expect(sent.whisper).toContain(game.user.id);
			expect(await directoryButtons()).toContain(loc("spycraft.builder.review.reviewButton", { name: "Player Recruit", user: player.name }));

			// The GM opens it from the whisper and sends it back with a note.
			await clickCard(sent, "[data-review-action=open]");
			const review = await builderWindow(newWindowId(player));
			expect(review.reviewing).toBe(true);
			expect(review.title).toBe(loc("spycraft.builder.review.title", { name: "Player Recruit", user: player.name }));
			expect(find(review, "[data-action=finish]").textContent.trim()).toBe(loc("spycraft.builder.review.approve"));
			answerDialog((_dialog, element) => {
				element.querySelector("textarea[name=note]").value = "Pick an Interest the team can use.";
			});
			const beforeReturn = game.messages.size;
			await click(review, "[data-action=sendBack]");
			await waitFor(() => reviewOf(player)?.state === "returned", { message: "the build to be sent back" });
			expect(reviewOf(player).note).toBe("Pick an Interest the team can use.");
			const returned = await newMessage(beforeReturn, (message) => flagOf(message, REVIEW_CARD_FLAG)?.kind === "returned", "the player's whisper");
			expect(returned.whisper).toEqual([player.id]);

			// The player reads the note, sends it again, then withdraws it, and sends it once more.
			const back = await asPlayer(playerBuild, { action: "look" });
			expect([back.locked, back.inert]).toEqual([false, false]);
			expect(back.banner).toContain("Pick an Interest the team can use.");
			await asPlayer(playerBuild, { action: "send" });
			await waitFor(() => isPending(player), { message: "the build to be sent again" });
			const withdrawn = await asPlayer(playerBuild, { action: "withdraw" });
			expect(withdrawn.locked).toBe(false);
			expect(reviewOf(player)).toBe(null);
			await asPlayer(playerBuild, { action: "send" });
			await waitFor(() => isPending(player), { message: "the build to be sent once more" });

			// The GM approves it past what's unmet: the agent is the player's, and their character.
			const beforeApproval = game.messages.size;
			AgentBuilder.openFor(player);
			const approval = await builderWindow(newWindowId(player));
			answerDialog(() => "yes");
			answerDialog(() => "yes");
			await click(approval, "[data-action=finish]");
			const actor = await waitFor(() => game.actors.find((entry) => entry.name === "Player Recruit"), { message: "the agent to be created", timeout: 45_000 });
			expect(actor.testUserPermission(player, "OWNER")).toBe(true);
			await waitFor(() => !AgentBuilder.hasDraft(player) && !reviewOf(player), { message: "the player's build to be cleared" });
			expect(player.character?.id).toBe(actor.id);
			const approved = await newMessage(beforeApproval, (message) => flagOf(message, REVIEW_CARD_FLAG)?.kind === "approved", "the approval whisper");
			expect(flagOf(approved, REVIEW_CARD_FLAG).actor).toBe(actor.uuid);
			const owned = await asPlayer((id) => game.actors.get(id)?.isOwner ?? false, actor.id);
			expect(owned).toBe(true);
		} finally {
			await asPlayer(() => Promise.all([...foundry.applications.instances.values()].filter((app) => app.id.includes("-builder-")).map((app) => app.close())).then(() => true));
			await clearBuild(player);
		}
	}, BUILDING);

	it("sends a build on a player's own agent to the GM too, and writes it once approved", async () => {
		const player = playerUser();
		const actor = await makeActor("agent");
		await givePlayer(actor);
		await asPlayer(playerBuild, { action: "send", name: "Sheet Recruit", actorId: actor.id });
		await waitFor(() => isPending(actor), { message: "the build to wait for the GM" });
		expect(reviewOf(actor).user).toBe(player.id);
		// Nothing is written to the agent until the GM approves it.
		expect(actor.name).not.toBe("Sheet Recruit");
		const sheet = await renderSheet(actor);
		expect(find(sheet, "[data-action=openBuilder]").textContent.trim()).toBe(loc("spycraft.builder.review.open"));
		await click(sheet, "[data-action=openBuilder]");
		const review = await builderWindow(windowId(actor));
		expect(review.reviewing).toBe(true);
		answerDialog(() => "yes");
		answerDialog(() => "yes");
		await click(review, "[data-action=finish]");
		await waitFor(() => actor.name === "Sheet Recruit" && !AgentBuilder.hasDraft(actor) && !reviewOf(actor), { message: "the build to be written", timeout: 45_000 });
	}, BUILDING);
});
