/**
 * M94: shoulder to shoulder. Pure parts; module/actions/teamwork.js is the Foundry side.
 *
 * - Blood of Heroes (Tactician, p84): as each combat begins, the Tactician and every teammate who can see or hear them
 *   gain temporary vitality equal to the class level. The book says nothing more of temporary vitality, so the system
 *   reads it as d20 games do: a hit's vitality damage takes it first, healing doesn't bring it back, and a second grant
 *   doesn't add to the first (the better counts). It goes when the combat ends.
 * - Horde Mastery and Horde Supremacy (p176): what "you and each of your teammates" gain while the side has a 2-to-1
 *   advantage reaches every member of the holder's side, as Horde Basics' cover already does: a team rule (`team: true`)
 *   on the holder is copied to each teammate. A teammate holding the same feat keeps their own, and two holders give a
 *   teammate one copy.
 * - Synchronized (Hacker, p39): at the start of a round, before anyone acts, they back up 1 teammate who can see or
 *   hear them (any number from its second stage, Level 20). Until the round ends, the teammate's threat range with skill
 *   checks is 2 higher and their Initiative Count 5 higher. The Hacker takes no non-free actions that round, and nobody
 *   is backed by 2 Synchronized at once.
 * - Improved Fortune (Pointman, p43): the dice it adds to a teammate's session count toward that teammate's class
 *   abilities that count starting action dice, 3 at most.
 *
 * Page numbers are PDF page indexes (printed page + 2).
 */

import { FORTUNE_MAX } from "./bonus-dice.js";
import { sideBonuses } from "./team.js";
import { ruleBaseName } from "./feat-rules.js";

/* -------------------------------------------- */
/*  Temporary vitality                           */
/* -------------------------------------------- */

/**
 * What a character's temporary vitality is after a grant (p84): grants don't add up, so the better one counts.
 * @param {number} current Temporary vitality held now.
 * @param {number} granted What the grant gives.
 * @returns {number}
 */
export function grantTemporary(current, granted) {
	return Math.max(0, Math.trunc(Number(current) || 0), Math.trunc(Number(granted) || 0));
}

/**
 * How much of a hit's vitality damage temporary vitality takes first (p84). Damage that goes straight to wounds (a
 * critical hit's, p331) never meets it.
 * @param {number} temporary Temporary vitality held.
 * @param {number} amount The damage that would take vitality.
 * @param {object} [options]
 * @param {boolean} [options.toWounds=false] The damage goes to wounds.
 * @returns {{temporary: number, amount: number, absorbed: number}} What's left of each, and what it took.
 */
export function absorbTemporary(temporary, amount, { toWounds = false } = {}) {
	const held = Math.max(0, Math.trunc(Number(temporary) || 0));
	const damage = Math.max(0, Number(amount) || 0);
	if (toWounds || !held || !damage) return { temporary: held, amount: damage, absorbed: 0 };
	const absorbed = Math.min(held, damage);
	return { temporary: held - absorbed, amount: damage - absorbed, absorbed };
}

/**
 * Who gains Blood of Heroes' temporary vitality as a combat begins (p84), and how much: each holder gives it to
 * themself and the teammates `reaches` says can see or hear them, as Stratagem's side bonus does (sideBonuses), but
 * only to members still able to act. A member reached by several holders gains the best.
 * @param {{id: string, side: number, value: number, able: boolean}[]} members Every combatant, with their side and
 *   their own Blood of Heroes' value (0 without it).
 * @param {(holder: string, member: string) => boolean} [reaches]
 * @returns {Map<string, {value: number, from: string}>} By member id.
 */
export const temporaryGrants = (members, reaches) => sideBonuses((members ?? []).filter((member) => member.able), reaches);

/* -------------------------------------------- */
/*  Team rules                                   */
/* -------------------------------------------- */

/**
 * The team rules a member gains from their teammates (Horde Mastery, Horde Supremacy, p176): each holder's rules marked
 * `team`, once a feat, and none of a feat the member holds themself.
 * @param {{name: string, id: string, rules: object[]}[]} holders The member's teammates, with their rules.
 * @param {Iterable<string>} ownNames The names of the member's own feats and abilities.
 * @returns {{rule: object, holder: {name: string, id: string}}[]}
 */
export function teamCopies(holders, ownNames) {
	const own = new Set([...(ownNames ?? [])].map((name) => String(name).toLowerCase()));
	const taken = new Set();
	const copies = [];
	for (const holder of holders ?? []) {
		const fresh = new Set();
		for (const rule of holder.rules ?? []) {
			if (!rule?.team) continue;
			// The feat's own name, whatever its holder chose for it (F-155).
			const name = String(ruleBaseName(rule)).toLowerCase();
			if (own.has(name) || taken.has(name)) continue;
			fresh.add(name);
			copies.push({ rule, holder: { name: holder.name, id: holder.id } });
		}
		for (const name of fresh) taken.add(name);
	}
	return copies;
}

/**
 * A team rule as a teammate holds it: its own ref, so its uses are counted apart from the holder's, and no `team`
 * (or `teamScene`) mark, so it reaches no further.
 * @param {object} rule The holder's rule, worked out.
 * @param {string} holderId
 * @param {"team"|"teamScene"} [marker="team"] The field that made it a team rule.
 * @returns {object}
 */
export function teamCopy(rule, holderId, marker = "team") {
	const { [marker]: _marker, ...rest } = rule;
	return { ...rest, ref: `team:${holderId}/${rule.ref}` };
}

/* -------------------------------------------- */
/*  Synchronized                                 */
/* -------------------------------------------- */

/** What Synchronized gives a backed teammate until the round ends (p39). */
export const SYNCHRONIZED = Object.freeze({ threat: 2, initiative: 5 });

/** The flag on a combat that keeps the round's backing: {round, backed: {[combatant id]: {by, name}}}. */
export const SYNCHRONIZED_FLAG = "synchronized";

/**
 * The backing a combat's flag holds for the round now (p39): only this round's counts.
 * @param {{round?: number, backed?: object}|null|undefined} flag
 * @param {number} round
 * @returns {Record<string, {by: string, name: string}>} By backed combatant id.
 */
export function backedThisRound(flag, round) {
	return flag && flag.round === round ? { ...(flag.backed ?? {}) } : {};
}

/**
 * Why a Hacker can't back anyone up now (p39), as a localization key, or "" when they can: only in a started combat,
 * at the start of a round, before anyone has acted in it, and not twice in a round.
 * @param {object} input
 * @param {boolean} input.started The combat has started.
 * @param {number} input.spent The Hacker's half actions spent this round.
 * @param {number} [input.actions=0] The actions they've taken this round.
 * @param {boolean} [input.backing=false] They've backed someone up this round already.
 * @param {boolean} [input.late=false] Someone in the fight has acted this round: it's no longer the round's start (F-281).
 * @returns {string}
 */
export function synchronizedRefusal({ started, spent, actions = 0, backing = false, late = false }) {
	if (!started) return "spycraft.teamwork.syncNoCombat";
	if (backing) return "spycraft.teamwork.syncAlready";
	if ((Number(spent) || 0) > 0 || (Number(actions) || 0) > 0) return "spycraft.teamwork.syncActed";
	if (late) return "spycraft.teamwork.syncLate";
	return "";
}

/**
 * How far Synchronized raises a backed teammate's count this round (p39): by 5, but a teammate still to act after the
 * turn under way stops below that turn's count, since rising past it would pass them over this round.
 * @param {number|null} count The teammate's count.
 * @param {object} [options]
 * @param {number|null} [options.current=null] The count of whoever has the turn, when the teammate acts after them.
 * @returns {number}
 */
export function synchronizedRise(count, { current = null } = {}) {
	const full = SYNCHRONIZED.initiative;
	if (!Number.isFinite(count) || !Number.isFinite(current)) return full;
	return Math.max(0, Math.min(full, current - count - 1));
}

/**
 * The teammates a Hacker may back up (p39): those offered who aren't backed by another Synchronized already.
 * @param {string[]} offered Combatant ids of the teammates who can see or hear the Hacker.
 * @param {Record<string, {by: string}>} backed This round's backing (backedThisRound).
 * @returns {string[]}
 */
export function backable(offered, backed) {
	return (offered ?? []).filter((id) => !backed?.[id]);
}

/**
 * How many teammates Synchronized backs at its stage (p38–39): 1, or any number from its second (Level 20).
 * @param {number} stage
 * @returns {number}
 */
export const synchronizedReach = (stage) => ((Number(stage) || 1) >= 2 ? Infinity : 1);

/**
 * The rule a backed teammate holds until the round ends (p39): 2 more threat range with every skill check.
 * @param {string} text Its line in the check's dialog.
 * @returns {object}
 */
export function synchronizedRule(text) {
	return { kind: "modifier", roll: "skill", field: "threat", value: SYNCHRONIZED.threat, text };
}

/* -------------------------------------------- */
/*  Improved Fortune                             */
/* -------------------------------------------- */

/**
 * What a character's class abilities count as their starting action dice (p43): their own, and the dice Improved Fortune
 * gave them this session, 3 at most.
 * @param {number} own
 * @param {number} [fortune=0]
 * @returns {number}
 */
export function abilityStartingDice(own, fortune = 0) {
	return Math.max(0, Number(own) || 0) + Math.min(FORTUNE_MAX, Math.max(0, Number(fortune) || 0));
}
