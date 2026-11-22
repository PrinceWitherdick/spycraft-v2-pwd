import { postNote } from "../chat/cards.js";
import { registerCardFields } from "../chat/check-card.js";
import { t } from "../i18n.js";
import { combatantOf } from "./initiative.js";
import { assistanceRules } from "../rules/check-time.js";
import { playerAgents } from "./action-dice.js";
import { ANY_CHECK, registerCheckSituation } from "./check.js";
import { ORDERS_FLAG, ordersReaching } from "../rules/class-options.js";
import { GROUP_BARRED_CHECKS } from "../rules/group-checks.js";
import { teamCheckModifiers } from "../rules/standing.js";
import { SETTINGS, safeSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { actorToken, distanceBetween } from "./scene.js";
import { perceivesActor } from "./senses.js";
import { holdersOf, sideOf } from "./team-rules.js";

/**
 * A Pointman's Assistance on a teammate's check (p42, module/rules/check-time.js): the check's dialog offers a box for
 * each stage the best Pointman on the roller's side has reached, a wider error range for a shorter time. A teammate is
 * anyone on the roller's side on the scene (module/actions/team-rules.js sideOf); an agent with no token on it counts
 * every agent a player owns. Never a Dramatic Conflict's check. That the Pointman helps one teammate at a time, and
 * takes no other non-free action meanwhile, is the GC's to watch.
 *
 * A Pointman's orders in force (Orders, p42–43; M104) offer a synergy box too, in any check (orderRules).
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
 * Whether no group rule may reach a check (a Profession/Accomplishment check, p442; M116).
 * @param {string|undefined} skill
 * @param {string|undefined} check The check's key within its skill.
 * @returns {boolean}
 */
export const assistBarred = (skill, check) => GROUP_BARRED_CHECKS.includes(`${skill}.${check}`);

/** The sources of the boxes assistRules offers. */
const ASSIST_SOURCES = new Set(["assistance", "orders"]);

/**
 * A check's rules without the boxes assistRules offered, once the dialog's choice turns out to be a check no group
 * rule may reach: the dialog offers them before the player picks the check.
 * @param {object[]} rules
 * @param {string} skill
 * @param {string|undefined} check
 * @returns {object[]}
 */
export const withoutBarredAssist = (rules, skill, check) => (assistBarred(skill, check) ? rules.filter((rule) => !ASSIST_SOURCES.has(rule.source)) : rules);

/**
 * The rules a teammate's Assistance brings a check (assistanceRules), or none: the best stage on the roller's side.
 * @param {Actor} actor The roller.
 * @param {{conflict?: object|null, skill?: string, check?: string}} context The check's rule context; a conflict's check
 *   takes none, nor one no group rule may reach (a Profession/Accomplishment check, p442; M116).
 * @returns {object[]}
 */
export function assistRules(actor, context) {
	if (assistBarred(context?.skill, context?.check)) return [];
	const orders = orderRules(actor);
	if (context?.conflict) return orders;
	// A Pointman assisting another teammate this round helps no one else (p42; M138).
	const holders = holdersOf(teammatesOf(actor), "assistance").filter((entry) => Number(entry.value) > 0 && !assistingOther(entry.actor, actor));
	if (!holders.length) return orders;
	const best = holders.reduce((top, entry) => (Number(entry.value) > Number(top.value) ? entry : top));
	return [...assistanceRules(Number(best.value), {
		id: best.actor.id,
		uuid: best.actor.uuid,
		name: t("spycraft.check.assistance.name", { name: best.actor.name }),
		text: (entry) => t("spycraft.check.assistance.box", { error: entry.error, fraction: t(`spycraft.check.assistance.fractions.${entry.stage}`) })
	}), ...orders];
}


/**
 * The boxes a Pointman's orders offer a check (Orders, p42–43; M104): the Pointman's own, and those of a teammate the
 * roller can see or hear (or either has no token on the scene), each a synergy bonus of the order's stage, which the
 * player ticks when the check supports it. Any check, a Dramatic Conflict's too.
 * @param {Actor} actor The roller.
 * @returns {object[]} Resolved rules, as module/rules/feat-rules.js sourceRules gives them.
 */
export function orderRules(actor) {
	const rules = [];
	const session = String(safeSetting(SETTINGS.session, 1));
	for (const member of [actor, ...teammatesOf(actor)]) {
		const mate = member?.documentName === "Actor" ? member : member?.actor;
		const kept = mate?.getFlag?.(SYSTEM_ID, ORDERS_FLAG);
		if (!kept?.length) continue;
		const own = mate === actor;
		for (const order of ordersReaching(kept, { own, perceives: own || perceivesActor(actor, mate), session })) {
			const box = `order-${order.id}`;
			rules.push({
				kind: "modifier", roll: "skill", type: "synergy", value: Number(order.bonus), when: { ask: true }, box, source: "orders",
				id: box, ref: `orders:${mate.id}/${order.id}`, name: t("spycraft.classOptions.orders.name", { name: mate.name }),
				text: t("spycraft.classOptions.orders.box", { order: order.text, bonus: Number(order.bonus) })
			});
		}
	}
	return rules;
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
	// No team rule reaches a Profession/Accomplishment check (p442; M116).
	if (GROUP_BARRED_CHECKS.includes(check)) return [];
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

/* -------------------------------------------- */
/*  Assisting in a fight (p42; M138)             */
/* -------------------------------------------- */

/** The combat flag naming who assists whom this round: {round, helping: {combatantId: helped actor uuid}}. */
const ASSISTING_FLAG = "assisting";

/**
 * Whom a holder assists this round in their fight, by actor uuid, or null.
 * @param {Actor} holder
 * @returns {string|null}
 */
function helpingNow(holder) {
	const combatant = combatantOf(holder);
	const combat = combatant?.combat;
	const kept = combat?.started ? combat.getFlag(SYSTEM_ID, ASSISTING_FLAG) : null;
	return kept && kept.round === combat.round ? kept.helping?.[combatant.id] ?? null : null;
}

/**
 * Whether a Pointman assists someone other than this roller this round (p42: one teammate at a time).
 * @param {Actor} holder
 * @param {Actor} roller
 * @returns {boolean}
 */
const assistingOther = (holder, roller) => {
	const helped = helpingNow(holder);
	return Boolean(helped) && helped !== roller.uuid;
};

/**
 * The Pointman whose Assistance a new skill card took, for the active GM to mark them assisting (registerCardFields).
 * @param {Actor} _actor
 * @param {object} _state
 * @param {import("../chat/check-card.js").CardFieldContext} context
 * @returns {object}
 */
function assistedFields(_actor, _state, context) {
	const rule = (context?.featRules?.applied ?? []).find((entry) => entry.source === "assistance" && entry.holder);
	return rule ? { assistedBy: rule.holder } : {};
}

/**
 * On the active GM's client: a check that took a Pointman's Assistance in a started fight marks them assisting that
 * teammate for the round, and their round goes on it, since they take no other non-free action (p42; M138).
 * @param {ChatMessage} message
 */
async function markAssisting(message) {
	if (!game.users.activeGM?.isSelf) return;
	const state = message.flags?.[SYSTEM_ID]?.check;
	if (!state?.assistedBy) return;
	const holder = fromUuidSync(state.assistedBy);
	const combatant = holder ? combatantOf(holder) : null;
	const combat = combatant?.combat;
	if (!combat?.started || helpingNow(holder) === state.actor) return;
	const kept = combat.getFlag(SYSTEM_ID, ASSISTING_FLAG);
	const helping = kept?.round === combat.round ? { ...(kept.helping ?? {}) } : {};
	helping[combatant.id] = state.actor;
	await combat.setFlag(SYSTEM_ID, ASSISTING_FLAG, { round: combat.round, helping });
	const { takeAction } = await import("./combat-actions.js");
	await takeAction(holder, "round", { combatant });
	const roller = fromUuidSync(state.actor ?? "");
	await postNote(holder, t("spycraft.check.assistance.busy", { name: holder.name, teammate: roller?.name ?? "—" }));
}

/** Called during init. */
export function registerCheckAssist() {
	registerCardFields(assistedFields);
	Hooks.on("createChatMessage", (message) => void markAssisting(message));
	// What teammates bring any check, typed or not, rolled from its dialog or not, and in its odds (p36, p69).
	registerCheckSituation(ANY_CHECK, (actor, { skill, check }) => {
		const modifiers = teamCheckBonuses(actor, skill, check ? `${skill}.${check}` : null);
		return modifiers.length ? { modifiers } : null;
	}, { everyRoll: true, quick: true, untyped: true, preview: true });
}
