/**
 * B5 of the live test's fixes: moves and reactions on a player's page, and the turn panel
 * (docs/plans/live-test-findings.md). Each test names the finding it would have caught.
 *
 * Functions sent to the player's page (asPlayer) are sent as source: each brings what it needs in its argument and
 * imports the system's modules itself.
 */
import { rollAttack } from "../../module/actions/attack.js";
import { addStatus } from "../../module/actions/conditions.js";
import { actorRules, usesLeftFor } from "../../module/actions/feat-rules.js";
import { distanceBetween } from "../../module/actions/scene.js";
import { placeTokens } from "../../module/actions/token-moves.js";
import { FluidInitiativeApp } from "../../module/apps/FluidInitiativeApp.js";
import { cardState } from "../../module/chat/check-card.js";
import { answerDialog, describe, expect, importFromPack, it, makeActor, waitFor } from "./harness.js";
import {
	SLOW, agentWithGear, everyDie, fight, fillNext, giveFeats, linked, loc, newMessage, pause, refusedWith, tokensDrawn, viewScene, withDice
} from "./helpers.js";
import { asPlayer, givePlayer } from "./player.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

/**
 * A token's square, read fresh from the viewed scene's source: on Foundry 14 the document's own x and y follow the token
 * as it slides there.
 */
const squareAt = (token) => {
	const { x, y } = canvas.scene.tokens.get(token.id)._source;
	return { x: Math.round(x / canvas.grid.size), y: Math.round(y / canvas.grid.size) };
};

/** Wait for a move made on the player's page to reach this one. */
const reaches = (token, square) => waitFor(() => squareAt(token).x === square.x && squareAt(token).y === square.y, {
	message: `the token at ${square.x},${square.y} on the GC's page`
});

/**
 * Run a move on the player's page and note the warnings it shows: a drag of their own (`forced` false) or a move the
 * system makes for a trick or reaction (token-moves.js placeTokens).
 * @param {TokenDocument} token
 * @param {{x: number, y: number}} square
 * @param {object} [options]
 * @param {boolean} [options.forced=false]
 * @returns {Promise<{x: number, y: number, warned: string[], placed: boolean|null}>}
 */
const playerMoveTo = (token, square, { forced = false } = {}) => asPlayer(async ({ sceneId, tokenId, to, forced: system }) => {
	const scene = game.scenes.get(sceneId);
	const doc = scene.tokens.get(tokenId);
	const size = scene.grid.size;
	const warned = [];
	const warn = ui.notifications.warn;
	ui.notifications.warn = (text, ...rest) => {
		warned.push(String(text));
		return warn.call(ui.notifications, text, ...rest);
	};
	let placed = null;
	try {
		if (system) {
			const { placeTokens: place } = await import(`/systems/${game.system.id}/module/actions/token-moves.js`);
			placed = await place(scene, [{ token: doc, square: to }], "shift");
		} else await doc.move([{ x: to.x * size, y: to.y * size }]);
	} finally {
		ui.notifications.warn = warn;
	}
	return { x: Math.round(doc._source.x / size), y: Math.round(doc._source.y / size), warned, placed };
}, { sceneId: token.parent.id, tokenId: token.id, to: square, forced });

/** The player's agent and a hostile NPC beside it, on a scene the player's page shows. */
async function playerBeside(npcName = "Thug", { feats = [] } = {}) {
	const agent = await agentWithGear([]);
	if (feats.length) await giveFeats(agent, feats);
	await givePlayer(agent);
	const npc = await importFromPack("npcs", npcName);
	const scene = await viewScene([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: npc, x: 6, y: 5, disposition: HOSTILE }]);
	await scene.activate();
	await waitFor(() => asPlayer((id) => canvas.ready && canvas.scene?.id === id && canvas.tokens.placeables.length === 2, scene.id), {
		message: "the player's canvas to show the scene", timeout: 30_000
	});
	const [agentToken, npcToken] = await tokensDrawn(agent, npc);
	return { scene, agent: agentToken.actor, npc: npcToken.actor, agentToken, npcToken };
}

describe("B5 moves and reactions on a player's page", () => {
	it("F-161: a player may move through a flat-footed opponent's square but not end there (p328)", async () => {
		const { agentToken, npc, npcToken } = await playerBeside();
		await addStatus(npc, "flatFooted");
		await waitFor(() => asPlayer((uuid) => fromUuidSync(uuid)?.statuses.has("flatFooted") ?? false, npc.uuid), { message: "the player's page to see it flat-footed" });
		const into = await playerMoveTo(agentToken.document, { x: 6, y: 5 });
		expect(into.warned, "ending in its square refused").toHaveLength(1);
		expect([loc("spycraft.mapReading.occupied", { name: agentToken.document.name, other: npcToken.document.name }),
			loc("spycraft.mapReading.occupiedUnseen", { name: agentToken.document.name })]).toContain(into.warned[0]);
		expect(squareAt(agentToken)).toEqual({ x: 5, y: 5 });
		const past = await playerMoveTo(agentToken.document, { x: 7, y: 5 });
		expect(past.warned, "passing through allowed").toEqual([]);
		await reaches(agentToken, { x: 7, y: 5 });
	}, SLOW);

	it("F-120, F-158: a trick's move through an opponent's square goes on a player's page; their own drag is refused as passing through", async () => {
		const { agentToken, npcToken } = await playerBeside();
		const dragged = await playerMoveTo(agentToken.document, { x: 7, y: 5 });
		expect(dragged.warned).toHaveLength(1);
		expect([loc("spycraft.mapReading.passedThrough", { name: agentToken.document.name, other: npcToken.document.name }),
			loc("spycraft.mapReading.passedThroughUnseen", { name: agentToken.document.name })], "words for passing, not ending").toContain(dragged.warned[0]);
		expect(squareAt(agentToken)).toEqual({ x: 5, y: 5 });
		// Sword Basics' far side, Leap and Shadow Walk move as the system's move (stance-moves.js, style-moves.js).
		const shifted = await playerMoveTo(agentToken.document, { x: 7, y: 5 }, { forced: true });
		expect(shifted.warned, "no veto").toEqual([]);
		expect(shifted.placed, "placeTokens says it moved").toBe(true);
		await reaches(agentToken, { x: 7, y: 5 });
	}, SLOW);

	it("F-121: the distance read right after a system move is from where the token went", async () => {
		const agent = await makeActor("agent", linked);
		const npc = await importFromPack("npcs", "Thug");
		await viewScene([{ actor: agent, x: 3, y: 5, disposition: FRIENDLY }, { actor: npc, x: 6, y: 5, disposition: HOSTILE }]);
		const [agentToken, npcToken] = await tokensDrawn(agent, npc);
		expect(distanceBetween(agentToken, npcToken)).toBe(15);
		expect(await placeTokens(canvas.scene, [{ token: agentToken.document, square: { x: 5, y: 5 } }], "leadIn")).toBe(true);
		// Read at once, while the token is still sliding there on the map.
		expect(distanceBetween(agentToken, npcToken), "adjacent once moved").toBe(5);
		expect(distanceBetween(agentToken.document, npcToken.document), "documents read alike").toBe(5);
	});

	it("F-138, F-139: Combat Instincts from a player's page strikes back at the attacker, and only once a card and round (p174)", async () => {
		const { agent, agentToken, npc } = await playerBeside("Thug", { feats: ["Combat Instincts"] });
		await asPlayer(async () => {
			ui.sidebar?.expand?.();
			await ui.sidebar?.changeTab?.("chat", "primary");
			for (const token of [...game.user.targets]) token.setTarget(false, { releaseOthers: false });
		});
		agentToken.setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		fillNext({});
		await withDice(everyDie(2), () => rollAttack(npc));
		const missed = await newMessage(count, (message) => cardState(message)?.attack, "the Thug's missed attack");
		agentToken.setTarget(false);
		const ref = agent.system.rules.find((rule) => rule.kind === "reaction" && rule.trigger === "missBy").ref;
		const press = () => asPlayer(async (id) => {
			for (let tries = 0; tries < 100; tries++) {
				const button = document.querySelector(`#chat [data-message-id="${id}"] [data-card-extra^="reaction-"]`);
				if (button) {
					button.click();
					return true;
				}
				await new Promise((resolve) => setTimeout(resolve, 50));
			}
			return false;
		}, missed.id);
		const before = game.messages.size;
		expect(await press(), "the player's button").toBe(true);
		// The player's page answers the attack dialog with its default button.
		const strike = await newMessage(before, (message) => cardState(message)?.attack && cardState(message).actor === agent.uuid, "the strike back");
		expect(cardState(strike).attack.target?.uuid, "at the Thug who missed, though the player targeted no one").toBe(npc.uuid);
		await waitFor(() => (cardState(game.messages.get(missed.id)).attack.reactionsUsed ?? []).includes(ref), { message: "the card marked used through the GC" });
		// The card drawn again has no button; a press anyway (an old copy) is refused by its uses.
		await waitFor(() => asPlayer((id) => !document.querySelector(`#chat [data-message-id="${id}"] [data-card-extra^="reaction-"]`), missed.id), {
			message: "the button gone on the player's page"
		});
		const after = game.messages.size;
		const rule = actorRules(agent).find((entry) => entry.ref === ref);
		expect(usesLeftFor(agent)(rule), "its one use this round spent").toBe(0);
		await pause(300);
		expect(game.messages.size, "no second strike").toBe(after);
	}, SLOW);
});

describe("B5 the turn panel", () => {
	it("F-243: a panel left from a fight that's over takes no presses", async () => {
		const agent = await makeActor("agent", linked);
		const npc = await importFromPack("npcs", "Thug");
		await viewScene([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: npc, x: 8, y: 5, disposition: HOSTILE }]);
		const tokens = await tokensDrawn(agent, npc);
		const combat = await fight(tokens, [20, 10]);
		await combat.startCombat();
		const combatant = combat.combatants.find((entry) => entry.actorId === agent.id);
		const app = await FluidInitiativeApp.open(combatant);
		expect(app.rendered).toBe(true);
		await combat.delete();
		await waitFor(() => !app.rendered, { message: "the panel closed with its fight" });
		const pending = combatant.system.pendingEntries.length;
		await refusedWith("spycraft.turnPanel.fightOver", { name: combatant.name }, () => FluidInitiativeApp.runAction(combatant, "aim"));
		expect(combatant.system.pendingEntries.length, "nothing counted").toBe(pending);
	});

	it("F-234: the panel opening on its own stays behind a question already asked", async () => {
		const agent = await makeActor("agent", linked);
		const npc = await importFromPack("npcs", "Thug");
		await viewScene([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: npc, x: 8, y: 5, disposition: HOSTILE }]);
		const tokens = await tokensDrawn(agent, npc);
		const combat = await fight(tokens, [20, 10]);
		const combatant = combat.combatants.find((entry) => entry.actorId === agent.id);
		let order = null;
		answerDialog(async (dialog) => {
			const panel = await FluidInitiativeApp.open(combatant, { behindDialogs: true });
			order = { dialog: Number(dialog.position.zIndex), panel: Number(panel.position.zIndex) };
			await panel.close();
			return "no";
		});
		await foundry.applications.api.DialogV2.confirm({ window: { title: "Smoke question" }, content: "<p>Pass a die?</p>" });
		expect(order, "the panel opened while the question stood").not.toBeNull();
		expect(order.dialog, "the question in front").toBeGreaterThan(order.panel);
		await combat.delete();
	});
});
