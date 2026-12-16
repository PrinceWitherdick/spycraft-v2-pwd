/**
 * Checks made by several characters at once (p93–94): team, cooperative,
 * opposed and directed. Pure functions with no Foundry dependency. A group
 * card holds who takes part; each roll is an ordinary check card linked to it,
 * and this module sums them up. Page numbers are PDF page indexes (printed
 * page + 2).
 */

import {
	DIRECTED_SYNERGY,
	benefitsFromDirected,
	cooperativeBonus,
	helperDc,
	maxHelpers,
	rankOpposed,
	teamRollers
} from "./checks.js";
import { SIZE_ORDER } from "./gear-codes.js";
import { MODIFIER_TYPES } from "./modifiers.js";

/** A synergy bonus stops at +5 (p98), Student's rise included (p27; F-332). */
const withinSynergy = (value) => Math.min(MODIFIER_TYPES.synergy.max, value);

/**
 * How each kind of group check is set up (p93–94): the role of the one
 * participant who leads it, if any; everyone else's role; the fewest sides
 * it needs; whether the GC may take a side of their own; and whether each
 * side may use its own check.
 */
export const GROUP_MODE_RULES = Object.freeze({
	team: { lead: null, others: "member", minSides: 1, gcSide: false, ownChecks: false },
	cooperative: { lead: "leader", others: "helper", minSides: 1, gcSide: false, ownChecks: false },
	opposed: { lead: null, others: "side", minSides: 2, gcSide: true, ownChecks: true },
	directed: { lead: "tutor", others: "watcher", minSides: 1, gcSide: false, ownChecks: false },
	// A secret message: the sender and each recipient roll Innuendo against one DC and error range (p160–161). Every
	// taker makes the same check, eavesdroppers too.
	innuendo: {
		lead: "sender", others: "recipient", minSides: 2, gcSide: false, ownChecks: false,
		check: Object.freeze({ skill: "senseMotive", check: "innuendo", attribute: "cha" })
	}
});

/** The kinds of group check. */
export const GROUP_MODES = Object.freeze(Object.keys(GROUP_MODE_RULES));

/**
 * How each role rolls (p93–94). `opposed` and `cooperative` rule out taking
 * 10 or 20 (canTake); `mode` is forced on the roll, as a directed check's
 * tutor rolls in secret; `dc` is the DC it rolls against: the group's, the
 * cooperative helpers' own, or none for a side of an opposed check.
 */
export const GROUP_ROLE_RULES = Object.freeze({
	member: { opposed: false, cooperative: false, mode: null, dc: "group" },
	leader: { opposed: false, cooperative: true, mode: null, dc: "group" },
	helper: { opposed: false, cooperative: true, mode: null, dc: "helper" },
	side: { opposed: true, cooperative: false, mode: null, dc: null },
	tutor: { opposed: false, cooperative: false, mode: "secret", dc: "group" },
	watcher: { opposed: false, cooperative: false, mode: null, dc: "group" },
	// Innuendo's sender and recipients, and an NPC the GC paid to watch (p160–161).
	sender: { opposed: false, cooperative: false, mode: null, dc: "group" },
	recipient: { opposed: false, cooperative: false, mode: null, dc: "group" },
	eavesdropper: { opposed: false, cooperative: false, mode: null, dc: "group" }
});

/** Roles a participant can have. */
export const GROUP_ROLES = Object.freeze(Object.keys(GROUP_ROLE_RULES));

/** A team check needs one success ("best") or everyone's ("worst") (p93). */
export const TEAM_NEEDS = Object.freeze(["best", "worst"]);

/**
 * Whether an item is big enough for a check that's cooperative only on one of Small Size or larger (Table 2.9 †;
 * p105–107, p118, p128–130, p160): Small or more. An unknown Size doesn't bar it.
 * @param {string|null|undefined} size A Size code (N, F, D, T, S, M…).
 * @returns {boolean}
 */
export function cooperativeSizeAllows(size) {
	const index = SIZE_ORDER.indexOf(String(size ?? ""));
	return index < 0 || index >= SIZE_ORDER.indexOf("S");
}

/**
 * Checks no group rule may apply to: a Profession/Accomplishment check takes no cooperative, team or other non-standard
 * rules (p442). The Group Check window refuses them, and a teammate's Assistance and orders don't reach them.
 */
export const GROUP_BARRED_CHECKS = Object.freeze(["profession.accomplishment"]);

/** Kinds of group check an uncoordinated NPC group may not attempt (p453). */
export const UNCOORDINATED_BARRED = Object.freeze(["cooperative", "directed"]);

/**
 * Who rolls an NPC group's team check (p93, p453): the group's bonus or its
 * commander's, the higher one when one success will do and the lower when
 * everyone must succeed. A synchronized group always takes the higher and an
 * uncoordinated one the lower, whatever kind of team check it is.
 * @param {"best"|"worst"} need What the team needs.
 * @param {Iterable<string>} traits The group's qualities.
 * @returns {{need: "best"|"worst", rule: "synchronized"|"uncoordinated"|null}} `rule` names the quality that set it.
 */
export function npcTeamNeed(need, traits) {
	const held = new Set(traits ?? []);
	if (held.has("uncoordinated")) return { need: "worst", rule: "uncoordinated" };
	if (held.has("synchronized")) return { need: "best", rule: "synchronized" };
	return { need: TEAM_NEEDS.includes(need) ? need : "best", rule: null };
}

/**
 * A squad's commander is its leader in all things until killed (p449): a
 * group check with the squad in it takes in its commander too, and the lead
 * the squad was given goes to them.
 * @param {object} input
 * @param {string[]} input.chosen The participants' row keys.
 * @param {Record<string, string>} input.commanders Each squad's row key to its living commander's.
 * @param {string|null} [input.lead] The row chosen to lead, if the mode has a leader.
 * @returns {{chosen: string[], lead: string|null, added: string[]}} `added` lists the commanders brought in.
 */
export function withCommanders({ chosen, commanders, lead = null }) {
	const keys = [...chosen];
	const added = [];
	for (const key of chosen) {
		const commander = commanders[key];
		if (!commander || keys.includes(commander)) continue;
		keys.push(commander);
		added.push(commander);
	}
	return { chosen: keys, lead: lead && commanders[lead] ? commanders[lead] : lead, added };
}

/**
 * Whether an NPC group's qualities keep it from a kind of group check: an
 * uncoordinated one attempts no cooperative or directed checks (p453).
 * @param {string} mode One of GROUP_MODES.
 * @param {Iterable<string>} traits
 * @returns {boolean}
 */
export function npcGroupBarred(mode, traits) {
	return UNCOORDINATED_BARRED.includes(mode) && new Set(traits ?? []).has("uncoordinated");
}

/**
 * @typedef {object} Participant
 * @property {string} id
 * @property {string} name
 * @property {string} role      One of GROUP_ROLES.
 * @property {number} bonus     Their bonus with the check, before rolling.
 * @property {number} [ranks]   Ranks in the skill, for directed checks.
 * @property {number} [synergyBoost] What their rules add to each synergy bonus this check gives them (Student, p27).
 * @property {object|null} [outcome] Their check card's outcome once rolled:
 *   `{result, bonus, success, critical, criticalFailure}`.
 */

/**
 * The role each participant takes when a group check starts.
 * @param {string} mode
 * @param {string[]} ids      Everyone taking part.
 * @param {string|null} lead  The leader or tutor, for cooperative and directed checks.
 * @returns {Record<string, string>}
 */
export function assignRoles(mode, ids, lead) {
	const rules = GROUP_MODE_RULES[mode] ?? GROUP_MODE_RULES.team;
	return Object.fromEntries(ids.map((id) => [id, rules.lead && id === lead ? rules.lead : rules.others]));
}

/**
 * The DC a participant rolls against (p93): the group's, the cooperative
 * helpers' own once the leader has rolled, or none for an opposed side.
 * @param {{dc: number|null}} group
 * @param {Participant} participant
 * @param {Participant[]} participants
 * @returns {number|null}
 */
export function participantDc(group, participant, participants) {
	switch (GROUP_ROLE_RULES[participant.role]?.dc) {
		case "group": return group.dc;
		case "helper": return summarizeCooperative({ participants, dc: group.dc }).helperDc;
		default: return null;
	}
}

/**
 * Who may roll right now: in a team check only the chosen roller(s), or the one a Pointman's Lead named (p42; M138);
 * helpers once the leader has rolled; watchers never (they only watch).
 * @param {object} group
 * @param {string} group.mode
 * @param {string} [group.need]
 * @param {string|null} [group.roller] The participant a Lead chose to roll a team check.
 * @param {Participant[]} group.participants
 * @returns {Set<string>} Participant ids.
 */
export function mayRoll({ mode, need = "best", roller = null, participants }) {
	const unrolled = (list) => new Set(list.filter((p) => !p.outcome).map((p) => p.id));
	switch (mode) {
		case "team": {
			// The team picks among tied rollers, so once one of them rolls the check is made.
			if (participants.some((p) => p.outcome)) return new Set();
			const chosen = roller ? participants.filter((p) => p.id === roller) : [];
			if (chosen.length) return unrolled(chosen);
			return unrolled(teamRollers(participants, need));
		}
		case "cooperative": {
			const leader = participants.find((p) => p.role === "leader");
			if (!leader?.outcome) return unrolled(participants.filter((p) => p.role === "leader"));
			return unrolled(participants.filter((p) => p.role === "helper"));
		}
		case "directed":
			return unrolled(participants.filter((p) => p.role === "tutor"));
		default:
			return unrolled(participants);
	}
}

/**
 * The cooperative helpers' DC and their total contribution to the leader
 * (p93). The helper DC comes from the leader's result before helpers add to it. A leader's synergyBoost adds to the
 * synergy, when there is some (Student, p27).
 * @param {object} options
 * @param {Participant[]} options.participants
 * @param {number|null} options.dc          The task's DC, if it has one.
 * @param {boolean|number|string} [options.cooperative=true] The check's Table 2.9 entry.
 * @param {number} [options.leaderChaMod=0]
 * @param {string|null} [options.size=null] The Size of the item worked on, for a check that's cooperative only on one
 *   of Small Size or larger (`cooperativeSize`, Table 2.9 †); null when the check doesn't care.
 */
export function summarizeCooperative({ participants, dc, cooperative = true, leaderChaMod = 0, size = null }) {
	const leader = participants.find((p) => p.role === "leader") ?? null;
	const helpers = participants.filter((p) => p.role === "helper");
	const rolled = helpers.filter((p) => p.outcome);
	const bonus = cooperativeBonus(rolled.map((p) => ({
		success: Boolean(p.outcome.success),
		critical: Boolean(p.outcome.critical),
		criticalFailure: Boolean(p.outcome.criticalFailure)
	})));
	if (bonus.synergy > 0) bonus.synergy = withinSynergy(bonus.synergy + (leader?.synergyBoost ?? 0));
	// Smash, Build, Disable, Modify, Repair, Sabotage and Installation take helpers only on an item of Small Size or more.
	const sizeBarred = size != null && !cooperativeSizeAllows(size);
	const most = sizeBarred ? 0 : maxHelpers(cooperative, leaderChaMod);
	return {
		leader,
		helperDc: leader?.outcome ? helperDc({ dc, leaderResult: leader.outcome.baseResult ?? leader.outcome.result }) : null,
		maxHelpers: most,
		tooMany: helpers.length > (most ?? Infinity),
		...(sizeBarred ? { tooSmall: true } : {}),
		...bonus
	};
}

/**
 * The places in an opposed check among those who've rolled (p93), and
 * whether the winner's Triumph stands: only the winning side may score one
 * (p99).
 * @param {Participant[]} participants
 * @param {object} [options]
 * @param {boolean} [options.breakTies=true]
 */
export function summarizeOpposed(participants, { breakTies = true } = {}) {
	const sides = participants.filter((p) => p.outcome).map((p) => ({
		id: p.id, name: p.name, result: p.outcome.result, bonus: p.outcome.bonus ?? p.bonus, rollOff: p.rollOff
	}));
	const places = rankOpposed(sides, { breakTies });
	const complete = sides.length === participants.length;
	// A tie that bonuses can't break needs a d20 roll-off (p93).
	const tiedFirst = places.length > 0 && places[0].length > 1;
	const needsRollOff = complete && breakTies && tiedFirst;
	// A race can end level; then there's no single winner.
	return { places, complete, needsRollOff, winner: complete && !tiedFirst ? places[0][0].id : null };
}

/**
 * Who gains from a directed check (p94): watchers whose ranks are 4 or more
 * below the tutor's, once the tutor succeeds. Each gains the benefit, and a watcher's synergyBoost on top (Student, p27).
 * @param {Participant[]} participants
 * @returns {{tutor: Participant|null, succeeded: boolean|null, critical: boolean, benefit: number, watchers: {id: string, name: string, benefits: boolean, bonus: number}[]}}
 */
export function summarizeDirected(participants) {
	const tutor = participants.find((p) => p.role === "tutor") ?? null;
	const succeeded = tutor?.outcome ? tutor.outcome.success : null;
	return {
		tutor,
		succeeded,
		critical: Boolean(tutor?.outcome?.critical),
		benefit: DIRECTED_SYNERGY,
		watchers: participants.filter((p) => p.role === "watcher").map((p) => ({
			id: p.id,
			name: p.name,
			benefits: Boolean(tutor) && benefitsFromDirected(tutor.ranks ?? 0, p.ranks ?? 0),
			bonus: withinSynergy(DIRECTED_SYNERGY + (p.synergyBoost ?? 0))
		}))
	};
}

/**
 * How long a directed check's synergy lasts (p94): to the scene's end or the tutor's ranks in minutes, whichever comes
 * first; a critical success to the end of the next scene or twice the ranks in minutes.
 * @param {object} input
 * @param {number} input.ranks  The tutor's ranks in the skill.
 * @param {boolean} input.critical
 * @param {number} input.scene  The scene's number now.
 * @param {number} input.now    Game time now, in seconds.
 * @returns {{scene: number, until: number}} The last scene it lasts through, and the game time it ends.
 */
export function directedLasts({ ranks, critical, scene, now }) {
	return { scene: scene + (critical ? 1 : 0), until: now + (critical ? 2 : 1) * Math.max(0, ranks) * 60 };
}

/**
 * Whether a kept directed synergy still holds (directedLasts).
 * @param {{scene: number, until: number}|null|undefined} kept
 * @param {{scene: number, now: number}} at
 * @returns {boolean}
 */
export const directedHolds = (kept, { scene, now }) => Boolean(kept) && scene <= kept.scene && now <= kept.until;
