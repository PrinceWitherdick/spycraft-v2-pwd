import { warn } from "../i18n.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";

/**
 * Agents made before their tokens were linked by default (module/data-models/agent.js) had
 * unlinked tokens, so Initiative rolled from the sheet never reached the combatant and damage to a
 * token never reached the sheet. Once per world, on the active GM's client, link every agent's
 * prototype token, and each placed agent token that holds no changes of its own. A placed token
 * that does (damage, items or effects only it has) is left alone, since linking would lose them,
 * and the GM is told how many.
 */
export async function linkAgentTokens() {
	if (game.user !== game.users.activeGM || getSetting(SETTINGS.agentsLinked)) return;
	const agents = game.actors.filter((actor) => actor.type === "agent" && !actor.prototypeToken.actorLink);
	if (agents.length) {
		await Actor.implementation.updateDocuments(agents.map((actor) => ({ _id: actor.id, "prototypeToken.actorLink": true })));
	}
	let kept = 0;
	for (const scene of game.scenes) {
		const tokens = scene.tokens.filter((token) => !token.actorLink && token.baseActor?.type === "agent");
		const plain = tokens.filter((token) => !holdsChanges(token));
		kept += tokens.length - plain.length;
		if (plain.length) await scene.updateEmbeddedDocuments("Token", plain.map((token) => ({ _id: token.id, actorLink: true })));
	}
	await setSetting(SETTINGS.agentsLinked, true);
	if (kept) warn("spycraft.migration.agentTokensKept", { count: kept });
}

/**
 * Whether an unlinked token's delta changes anything about its actor.
 * @param {TokenDocument} token
 * @returns {boolean}
 */
function holdsChanges(token) {
	const delta = token._source.delta ?? {};
	return Object.entries(delta).some(([key, value]) => {
		if (key === "_id" || value == null) return false;
		if (Array.isArray(value)) return value.length > 0;
		if (typeof value === "object") return !foundry.utils.isEmpty(value);
		return true;
	});
}

/**
 * Agents made before their tokens saw and stood Friendly by default (module/data-models/agent.js) had core's defaults
 * for a type that isn't "character": no sight and Hostile, so a player saw a black map on a scene with token vision, and
 * a Hostile NPC counted as the agent's teammate. Once per world, on the active GM's client, every agent's prototype
 * token, and every placed agent token, that still holds both of those untouched defaults is given sight and Friendly. A
 * token with either one changed was set by hand, and is left alone.
 */
export async function sightAgentTokens() {
	if (game.user !== game.users.activeGM || getSetting(SETTINGS.agentsSighted)) return;
	const { HOSTILE, FRIENDLY } = CONST.TOKEN_DISPOSITIONS;
	const untouched = (token) => token.disposition === HOSTILE && !token.sight?.enabled;
	const fix = { "sight.enabled": true, disposition: FRIENDLY };
	const agents = game.actors.filter((actor) => actor.type === "agent" && untouched(actor.prototypeToken));
	if (agents.length) {
		await Actor.implementation.updateDocuments(agents.map((actor) => ({
			_id: actor.id, "prototypeToken.sight.enabled": true, "prototypeToken.disposition": FRIENDLY
		})));
	}
	for (const scene of game.scenes) {
		const tokens = scene.tokens.filter((token) => untouched(token) && token.baseActor?.type === "agent");
		if (tokens.length) await scene.updateEmbeddedDocuments("Token", tokens.map((token) => ({ _id: token.id, ...fix })));
	}
	await setSetting(SETTINGS.agentsSighted, true);
}
