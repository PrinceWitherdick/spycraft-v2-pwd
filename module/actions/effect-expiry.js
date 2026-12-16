import { keyedQueue } from "../queries.js";
import { effectDue, effectDuration, effectStart, hasCoreExpiry } from "../foundry-compat.js";

/**
 * Timed effects running out on Foundry 13 (M211). Foundry 14 expires them itself (`ActiveEffect.registry`,
 * `CONFIG.ActiveEffect.expiryAction`); Foundry 13 never does, so a condition given for 2 rounds would stay for good.
 * Here the active GM deletes them at the moments v14 would, by the same rules (module/foundry-compat.js effectDue):
 *
 * - As a combatant's turn starts (SpycraftCombat#_onStartTurn), an effect lasting rounds ends when that combatant is
 *   the one whose count it began at and its rounds have gone by: p348's span runs from the prompting character's
 *   Initiative Count to the same character's count the rounds later, wherever that count has moved. This looks at every
 *   actor on the fight's scene, since the prompter's turn ends effects on others.
 * - As the clock moves, an effect begun outside a fight, or measured in minutes or longer, ends once its time is up.
 *
 * Deleted with no options, so the system's "condition ended" handling runs as it does when v14 expires one.
 *
 * On v14 the turn starts and the minutes are core's, but a rounds effect begun outside a fight wasn't seen ended by core
 * as the clock passes its rounds (live test, F-001), so the clock half runs there too, for those effects alone. Both
 * count a round as CONFIG.time.roundTime, which the system sets to 6 seconds (F-292, F-323): at core's 0 a rounds
 * effect had no length, and ended at the clock's first step on v14 and never on v13.
 */

/** Each actor's queue of expiries, so a turn start and a clock move at once don't delete one effect twice. */
const expiryQueue = keyedQueue();

/** Whether this client is the active GM. */
const activeGM = () => Boolean(game.user?.isActiveGM);

/** Whether this client expires effects at turn starts: Foundry 13's active GM. */
const expiresHere = () => !hasCoreExpiry() && activeGM();

/**
 * Whether the clock expiry looks at an effect: every effect on v13; on v14 only a rounds effect begun outside a fight,
 * which core leaves.
 * @param {ActiveEffect} effect
 * @returns {boolean}
 */
function clockExpires(effect) {
	if (!hasCoreExpiry()) return true;
	return effectDuration(effect)?.units === "rounds" && !effectStart(effect)?.combat;
}

/**
 * Delete an actor's effects that have run out.
 * @param {Actor} actor
 * @param {object} turn As effectDue takes it; empty outside a fight.
 * @param {(effect: ActiveEffect) => boolean} [only] Which effects to look at.
 * @returns {Promise<void>}
 */
function expireOn(actor, turn, only = () => true) {
	const dueIds = () => actor.effects.filter((effect) => only(effect) && effectDue(effect, turn)).map((effect) => effect.id);
	// Queued only when something is due, and looked at again in the queue in case an earlier job deleted it.
	if (!dueIds().length) return Promise.resolve();
	return expiryQueue(actor.uuid, async () => {
		const due = dueIds();
		if (!due.length) return;
		try {
			await actor.deleteEmbeddedDocuments("ActiveEffect", due);
		} catch (error) {
			// On v14 core may have expired the same effect a moment before, now that a round has a length (F-292): only
			// one still there is a failure.
			if (due.some((id) => actor.effects.has(id))) throw error;
		}
	}).catch((error) => console.error(error));
}

/**
 * The actors whose effects a fight's turn can end: every combatant's and every token's on the fight's scene.
 * @param {Combat} combat
 * @returns {Actor[]}
 */
function fightActors(combat) {
	const actors = new Map();
	for (const combatant of combat.combatants) if (combatant.actor) actors.set(combatant.actor.uuid, combatant.actor);
	const scene = combat.scene ?? game.scenes?.get(combat.combatants.contents?.[0]?.sceneId);
	for (const token of scene?.tokens ?? []) if (token.actor) actors.set(token.actor.uuid, token.actor);
	return [...actors.values()];
}

/**
 * End the effects due as a combatant's turn starts (p348). Called from SpycraftCombat#_onStartTurn.
 * @param {Combat} combat
 * @param {Combatant} combatant Whose turn starts.
 * @param {{round: number}} context
 * @returns {Promise<void>}
 */
export async function expireAtTurnStart(combat, combatant, { round }) {
	if (!expiresHere() || !combat?.started) return;
	const turn = { combatId: combat.id, round, combatantId: combatant.id };
	// An effect whose start names no combatant ends at its bearer's count, as v14 has it.
	const bearers = new Map();
	for (const entry of combat.combatants) if (entry.actor && !bearers.has(entry.actor.uuid)) bearers.set(entry.actor.uuid, entry.id);
	await Promise.all(fightActors(combat).map((actor) => expireOn(actor, { ...turn, bearerId: bearers.get(actor.uuid) ?? null })));
}

/**
 * End the effects due by the clock on actors not in a started fight: the world's actors and the viewed scene's unlinked
 * tokens'. Those in a fight are seen to at their turns.
 * @returns {Promise<void>}
 */
export async function expireByTime() {
	if (!activeGM()) return;
	const fighting = new Set();
	for (const combat of game.combats ?? []) {
		if (!combat.started) continue;
		for (const combatant of combat.combatants) if (combatant.actor) fighting.add(combatant.actor.uuid);
	}
	const actors = [...(game.actors ?? []), ...(canvas?.scene?.tokens ?? []).filter((token) => !token.actorLink && token.actor).map((token) => token.actor)];
	await Promise.all(actors.filter((actor) => !fighting.has(actor.uuid) && actor.effects?.size).map((actor) => expireOn(actor, {}, clockExpires)));
}

/** Called during init. */
export function registerEffectExpiry() {
	Hooks.on("updateWorldTime", () => {
		expireByTime();
	});
}
