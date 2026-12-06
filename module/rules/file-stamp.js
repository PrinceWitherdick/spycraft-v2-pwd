/**
 * The stamp on the agent file's card (docs/plans/m148-m154-agent-file.md): trouble with the agent in a word or two,
 * the first that holds. An agent in good standing gets no stamp. Pure: no Foundry globals.
 */

/**
 * Dead, then at 0 wounds or fewer (p333); otherwise none.
 * @param {{dead?: boolean, wounds: number}} agent
 * @returns {"deceased"|"critical"|null}
 */
export function fileStamp({ dead = false, wounds }) {
	if (dead) return "deceased";
	return wounds <= 0 ? "critical" : null;
}
