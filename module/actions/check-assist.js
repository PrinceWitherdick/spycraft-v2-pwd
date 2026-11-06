import { t } from "../i18n.js";
import { assistanceRules } from "../rules/check-time.js";
import { playerAgents } from "./action-dice.js";
import { teamCheckModifiers } from "../rules/standing.js";
import { actorToken, distanceBetween } from "./scene.js";
import { perceivesActor } from "./senses.js";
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

/**
 * What teammates' `teamCheck` rules give a character's check (module/rules/standing.js teamCheckModifiers): Follow My
 * Lead's Cha modifier as insight with Falsify/Disguise while the Faceman is present, which reads as the Faceman seeing
 * or hearing them (p36), and Cleaning Crew's synergy with Blend within 30 ft. of the Cleaner (p69). A teammate is as
 * teammatesOf has it; without both characters' tokens on the scene, neither counts.
 * @param {Actor} actor The roller.
 * @param {string} skill
 * @param {string|null} check The check's "skill.key".
 * @returns {{label: string, name: string, type: string, value: number}[]}
 */
export function teamCheckBonuses(actor, skill, check) {
	const offers = [];
	const own = canvas?.ready ? actorToken(actor) : null;
	for (const member of teammatesOf(actor)) {
		const mate = member?.documentName === "Actor" ? member : member?.actor;
		const rules = (mate?.system?.rules ?? []).filter((rule) => rule.kind === "effect" && rule.key === "teamCheck" && rule.team);
		if (!rules.length) continue;
		const token = member?.documentName === "Actor" ? null : member;
		const feet = own && token ? distanceBetween(own.object ?? own, token.object ?? token) : null;
		// Without both tokens on the scene, nobody can say the holder is there.
		const perceives = Boolean(own && token) && perceivesActor(mate, actor);
		for (const rule of rules) offers.push({ name: rule.name ?? "", value: rule.value, team: rule.team, feet, perceives });
	}
	return teamCheckModifiers(offers, { skill, check });
}
