import { linkAgentTokens, sightAgentTokens } from "../../module/actions/link-agents.js";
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

	it("new agents' tokens see and stand Friendly, so players see the map (F-027)", async () => {
		const agent = await makeActor("agent");
		expect(agent.prototypeToken.sight.enabled, "sight on").toBe(true);
		expect(agent.prototypeToken.disposition, "Friendly").toBe(CONST.TOKEN_DISPOSITIONS.FRIENDLY);
		const kept = await makeActor("agent", { prototypeToken: { disposition: CONST.TOKEN_DISPOSITIONS.NEUTRAL, sight: { enabled: false } } });
		expect(kept.prototypeToken.disposition, "an explicit disposition is kept").toBe(CONST.TOKEN_DISPOSITIONS.NEUTRAL);
		expect(kept.prototypeToken.sight.enabled, "an explicit sight is kept").toBe(false);
		const npc = await makeActor("npc");
		expect(npc.prototypeToken.disposition, "NPCs keep core's default").not.toBe(CONST.TOKEN_DISPOSITIONS.FRIENDLY);
	});

	it("old agents' untouched tokens are given sight and Friendly once; a token set by hand is left (F-027)", async () => {
		const { HOSTILE, NEUTRAL, FRIENDLY } = CONST.TOKEN_DISPOSITIONS;
		const old = await makeActor("agent", { prototypeToken: { disposition: HOSTILE, sight: { enabled: false } } });
		const chosen = await makeActor("agent", { prototypeToken: { disposition: NEUTRAL, sight: { enabled: false } } });
		const npc = await makeActor("npc", { prototypeToken: { disposition: HOSTILE, sight: { enabled: false } } });
		const scene = await sceneWithTokens([old, npc]);
		const tokenOf = (actor) => scene.tokens.find((token) => token.actorId === actor.id);
		await game.settings.set(SYSTEM_ID, "agentsSighted", false);

		await sightAgentTokens();
		expect(old.prototypeToken.sight.enabled).toBe(true);
		expect(old.prototypeToken.disposition).toBe(FRIENDLY);
		expect(tokenOf(old).sight.enabled, "the placed token").toBe(true);
		expect(tokenOf(old).disposition).toBe(FRIENDLY);
		expect(chosen.prototypeToken.disposition, "a disposition set by hand").toBe(NEUTRAL);
		expect(npc.prototypeToken.disposition, "NPCs are left alone").toBe(HOSTILE);
		expect(tokenOf(npc).disposition).toBe(HOSTILE);
		expect(game.settings.get(SYSTEM_ID, "agentsSighted")).toBe(true);

		// Once only.
		await old.update({ "prototypeToken.disposition": HOSTILE, "prototypeToken.sight.enabled": false });
		await sightAgentTokens();
		expect(old.prototypeToken.disposition).toBe(HOSTILE);
	});
});
