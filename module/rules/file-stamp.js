/**
 * The stamp on the agent file's card (docs/plans/m148-m154-agent-file.md): trouble with the agent in a word or two,
 * the first that holds. An agent in good standing gets no stamp. Pure: no Foundry globals.
 */

/**
 * Dead, then at 0 wounds or fewer (p333), then a build waiting for the GC's approval; otherwise none.
 * @param {{dead?: boolean, wounds: number, pending?: boolean}} agent
 * @returns {"deceased"|"critical"|"pending"|null}
 */
export function fileStamp({ dead = false, wounds, pending = false }) {
	if (dead) return "deceased";
	if (wounds <= 0) return "critical";
	return pending ? "pending" : null;
}
