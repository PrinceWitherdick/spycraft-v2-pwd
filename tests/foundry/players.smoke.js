import { describe, expect, it, makeActor, messagesSince, waitFor } from "./harness.js";
import { PLAYER_ID, asPlayer, givePlayer, playerUser } from "./player.js";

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
});
