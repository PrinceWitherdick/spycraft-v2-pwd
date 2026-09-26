import { linkAgentTokens } from "../../module/actions/link-agents.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, makeActor, sceneWithTokens } from "./harness.js";

describe("migrations", () => {
	it("new agents' tokens are linked", async () => {
		const agent = await makeActor("agent");
		expect(agent.prototypeToken.actorLink).toBe(true);
		const kept = await makeActor("agent", { prototypeToken: { actorLink: false } });
		expect(kept.prototypeToken.actorLink, "an explicit choice is kept").toBe(false);
	});

	it("old agents' tokens are linked once, keeping tokens with changes of their own", async () => {
		const plain = await makeActor("agent", { prototypeToken: { actorLink: false } });
		const hurt = await makeActor("agent", { prototypeToken: { actorLink: false } });
		const npc = await makeActor("npc");
		const scene = await sceneWithTokens([plain, hurt, npc]);
		const tokenOf = (actor) => scene.tokens.find((token) => token.actorId === actor.id);
		// Damage only the token has lives in its delta, and linking would lose it.
		await tokenOf(hurt).actor.update({ "system.vitality.damage": 3 });
		await game.settings.set(SYSTEM_ID, "agentsLinked", false);

		await linkAgentTokens();
		expect(plain.prototypeToken.actorLink).toBe(true);
		expect(hurt.prototypeToken.actorLink).toBe(true);
		expect(tokenOf(plain).actorLink, "a token with no changes").toBe(true);
		expect(tokenOf(hurt).actorLink, "a token holding damage").toBe(false);
		expect(tokenOf(hurt).actor.system.vitality.damage).toBe(3);
		expect(tokenOf(npc).actorLink, "NPCs are left alone").toBe(false);
		expect(game.settings.get(SYSTEM_ID, "agentsLinked")).toBe(true);

		// Once only: an agent unlinked afterwards stays so.
		await plain.update({ "prototypeToken.actorLink": false });
		await linkAgentTokens();
		expect(plain.prototypeToken.actorLink).toBe(false);
	});
});
