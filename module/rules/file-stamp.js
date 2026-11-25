/**
 * The stamp on the agent file's card (docs/plans/m148-m154-agent-file.md): the agent's state in a word or two, the
 * first that holds. Pure: no Foundry globals.
 */

/** The stamps that read as good standing. */
const GOOD = new Set(["active", "freelance"]);

/**
 * Dead, then at 0 wounds or fewer (p333), then a build waiting for the GC's approval, then how they serve (p49).
 * @param {{dead?: boolean, wounds: number, pending?: boolean, allegiance?: string}} agent
 * @returns {{key: "deceased"|"critical"|"pending"|"freelance"|"active", good: boolean}}
 */
export function fileStamp({ dead = false, wounds, pending = false, allegiance }) {
	const key = dead ? "deceased"
		: wounds <= 0 ? "critical"
			: pending ? "pending"
				: allegiance === "freelance" ? "freelance" : "active";
	return { key, good: GOOD.has(key) };
}
