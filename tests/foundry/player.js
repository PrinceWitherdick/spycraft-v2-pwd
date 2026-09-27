/**
 * The smoke suite's second client: a player logged in beside the GM (scripts/smoke.js). Tests run
 * on the GM's page and reach the player's through asPlayer(), for flows that go through
 * CONFIG.queries or depend on who is logged in.
 */

import { waitFor } from "./harness.js";

/** The seeded player's user id (scripts/smoke.js). */
export const PLAYER_ID = "smokePlayer00001";

/** The player's User document, as the GM sees it. */
export const playerUser = () => game.users.get(PLAYER_ID);

/**
 * Run a function on the player's page and return its result. The function is sent as source, so
 * it can't use the GM page's variables: pass what it needs as `arg`, and have it return plain data.
 * Inside it, `game` is the player's; import the system's modules with
 * `await import(\`/systems/${game.system.id}/module/...\`)`. Fails if the player's page logged an
 * error meanwhile.
 * @template T
 * @param {(arg: any) => T|Promise<T>} body
 * @param {any} [arg]
 * @returns {Promise<T>}
 */
export async function asPlayer(body, arg = null) {
	if (typeof window.smokePlayer !== "function") throw new Error("no player client: run the suite with scripts/smoke.js");
	const result = await window.smokePlayer(body.toString(), arg);
	await expectPlayerClean();
	return result;
}

/** Fail if the player's page has logged an error since the last check. */
export async function expectPlayerClean() {
	const errors = await window.smokePlayerErrors?.() ?? [];
	if (errors.length) throw new Error(`the player's page logged:\n${errors.join("\n")}`);
}

/**
 * Give the player ownership of an actor, and wait until their page has it: the update reaches
 * the GM's page first.
 * @param {Actor} actor
 */
export async function givePlayer(actor) {
	await actor.update({ [`ownership.${PLAYER_ID}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER });
	if (typeof window.smokePlayer !== "function") return;
	await waitFor(() => asPlayer((id) => game.actors.get(id)?.isOwner ?? false, actor.id), { message: "the player's page to own the actor" });
}
