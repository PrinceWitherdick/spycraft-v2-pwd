import { t } from "../i18n.js";
import { assistanceRules } from "../rules/check-time.js";
import { playerAgents } from "./action-dice.js";
import { actorToken } from "./scene.js";
import { holdersOf, sideOf } from "./team-rules.js";

/**
 * A Pointman's Assistance on a teammate's check (p42, module/rules/check-time.js): the check's dialog offers a box for
 * each stage the best Pointman on the roller's side has reached, a wider error range for a shorter time. A teammate is
 * anyone on the roller's side on the scene (module/actions/team-rules.js sideOf); an agent with no token on it counts
 * every agent a player owns. Never a Dramatic Conflict's check. That the Pointman helps one teammate at a time, and
 * takes no other non-free action meanwhile, is the GC's to watch.
 */

/**
 * The teammates a character's check may draw on: their side on the scene, or for an agent with no token there, the
 * agents players own. The character themself is left out.
 * @param {Actor} actor
 * @returns {(Token|Actor)[]}
 */
function teammatesOf(actor) {
	const token = canvas?.ready ? actorToken(actor) : null;
	const members = token ? sideOf(token) : actor.type === "agent" ? playerAgents() : [];
	return members.filter((member) => (member?.documentName === "Actor" ? member : member?.actor) !== actor);
}

/**
 * The rules a teammate's Assistance brings a check (assistanceRules), or none: the best stage on the roller's side.
 * @param {Actor} actor The roller.
 * @param {{conflict?: object|null}} context The check's rule context; a conflict's check takes none.
 * @returns {object[]}
 */
export function assistRules(actor, context) {
	if (context?.conflict) return [];
	const holders = holdersOf(teammatesOf(actor), "assistance").filter((entry) => Number(entry.value) > 0);
	if (!holders.length) return [];
	const best = holders.reduce((top, entry) => (Number(entry.value) > Number(top.value) ? entry : top));
	return assistanceRules(Number(best.value), {
		id: best.actor.id,
		name: t("spycraft.check.assistance.name", { name: best.actor.name }),
		text: (entry) => t("spycraft.check.assistance.box", { error: entry.error, fraction: t(`spycraft.check.assistance.fractions.${entry.stage}`) })
	});
}
