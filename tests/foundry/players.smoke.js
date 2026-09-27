import { describe, expect, it, makeActor, messagesSince, sceneWithTokens, waitFor } from "./harness.js";
import { fight, pause } from "./helpers.js";
import { PLAYER_ID, asPlayer, expectPlayerClean, givePlayer, playerUser } from "./player.js";

describe("players", () => {
	it("the player is logged in beside the GM", async () => {
		expect(playerUser()?.active, "the player is active").toBe(true);
		const seen = await asPlayer(() => ({ id: game.user.id, gm: game.user.isGM, ready: game.ready }));
		expect(seen).toEqual({ id: PLAYER_ID, gm: false, ready: true });
	});

	it("a player rolls a skill check from their agent, and the GM sees the card", async () => {
		const agent = await makeActor("agent");
		await givePlayer(agent);
		const before = game.messages.size;
		await asPlayer(async (id) => {
			const actor = game.actors.get(id);
			await game.system.api.rollSkillCheck(actor, "athletics", { dc: 10 });
		}, agent.id);
		const card = await waitFor(() => messagesSince(before).find((message) => message.author?.id === PLAYER_ID), {
			message: "the player's card on the GM's client"
		});
		expect(card.speaker.actor).toBe(agent.id);
	});

	it("a player viewing one scene's combat isn't broken by another scene's turns", async () => {
		const here = await sceneWithTokens([await makeActor("npc"), await makeActor("npc")]);
		await here.activate();
		const viewed = await fight(canvas.tokens.placeables);
		await waitFor(() => asPlayer(() => ui.combat.viewed?.id).then((id) => id === viewed.id), { message: "the player to view the combat" });
		await sceneWithTokens([await makeActor("npc"), await makeActor("npc")]);
		const elsewhere = await fight(canvas.tokens.placeables);
		await elsewhere.startCombat();
		await elsewhere.nextTurn();
		await pause(500);
		await expectPlayerClean();
	});
});
