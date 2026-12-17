import { confirm } from "./check.js";
import { t } from "../i18n.js";
import { squareKey } from "../rules/grapple.js";
import {
	HOME_TURF_SKILL, certaintyWin, feintState, feintsAfterAttack, idleRoundReady, isKept, networkingOpposes, reflexBelow, sharesTraining, snakeFeintOf, withFeint,
	withKept, withSeduced, withSnakeSpent, withinThreat
} from "../rules/opponent-facts.js";
import { SYSTEM_ID } from "../system-id.js";
import { tokenSquares } from "./area.js";
import { actorRules, epochs, missionNow, rollerContext, workingFeatNames } from "./feat-rules.js";
import { ruleBaseName, ruleEffects } from "../rules/feat-rules.js";
import { actorToken } from "./scene.js";
import { meleeHurtBy } from "./standing.js";
import { currentThreatLevel } from "./threat-level.js";
import { deepEquals } from "../foundry-compat.js";

/**
 * M111: the Foundry side of module/rules/opponent-facts.js. What a character keeps about others, as flags on the
 * character, and the facts a roll's `target` context gets from them, so a rule's box is answered rather than asked:
 * - Absolute Certainty (p32): those beaten in an opposed Resolve check, kept for the scene (CERTAINTY_FLAG). A contest's
 *   winner (module/actions/contest.js) and a social check's opposing Resolve check (module/actions/social.js) add them.
 * - A Sucker Born Every Minute (p70): those targeted with Mark (p205), kept for the mission (CON_MARK_FLAG,
 *   module/actions/sizing-up.js).
 * - Long Con (p70): those seduced (SEDUCED_FLAG), added as a won seduction's change (module/actions/conflict/changes.js).
 * - Side Stance and Snake Strike (p177, p180): those Feinted this combat (FEINT_FLAG, module/actions/maneuvers.js), with
 *   the weapon Snake Strike drew for it (SNAKE_DRAW_FLAG) and whether a hit has used its die (M151).
 * - Unbeatable Stance (p182): those the roller's melee weapons have damaged this fight (module/actions/standing.js; M151).
 * - Coiled Stance (p187), Closed Stance (p186) and Old School (p211): read from the two characters as the roll is made.
 * - Intense Stance (p182): a round in the stance with no attack sets its `idleMark` for the next round (idleStanceMarks).
 * - Local Hero (p209): Networking in place of a contest's check (homeTurfSwap).
 * Each fact is worked out only when the roller holds a rule that reads it.
 */

/** The flag on a character keeping whom they beat in an opposed Resolve check, and in which scene (p32). */
const CERTAINTY_FLAG = "resolveWins";

/** The flag on a character keeping whom they targeted with Mark, and in which mission (p70, p205). */
const CON_MARK_FLAG = "conMarked";

/** The flag on a character keeping whom they've seduced (p70). */
const SEDUCED_FLAG = "seduced";

/** The flag on a character keeping whom they've Feinted, in which combat and round (p177, p180). */
const FEINT_FLAG = "feinted";

/**
 * The kind of character a target is, for the `targetType` condition (Game Hunter's animal, p45).
 * @param {Actor} actor
 * @returns {string}
 */
export function targetTypeOf(actor) {
	if (actor?.type === "npc") return actor.system?.category === "animal" ? "animal" : "character";
	return actor?.type === "agent" ? "character" : String(actor?.type ?? "");
}

/**
 * The names of the class abilities a character holds: those their rules come from (Old School, p211). Each by its own
 * name, not with what was chosen for it ("Weapon Specialist", not "Weapon Specialist (Handguns)"), so two holders who
 * chose differently, or a stat block that names no choice, still share it.
 * @param {Actor} actor
 * @returns {string[]}
 */
const abilityNames = (actor) => [...new Set(actorRules(actor).filter((rule) => rule.source === "ability").map(ruleBaseName))];

/**
 * A character's career level (p211). An NPC's is the Threat Level its statistics are read at, its Tier's shift
 * included (p454; module/rules/npc.js), as Whirling Stance reads it too.
 * @param {Actor} actor
 * @returns {number|undefined}
 */
const levelOf = (actor) => (actor?.type === "agent" || actor?.type === "npc" ? Number(actor.system?.careerLevel) : undefined);

/**
 * Whether two characters' tokens share a square, on the same square grid (Closed Stance, p186). Unknown off the map.
 * @param {Actor} a
 * @param {Actor} b
 * @returns {boolean|undefined}
 */
function sharedSquareOf(a, b) {
	const own = actorToken(a);
	const theirs = actorToken(b);
	if (!own || theirs?.parent !== own.parent || own.parent?.grid?.type !== CONST.GRID_TYPES.SQUARE) return undefined;
	const keys = new Set(tokenSquares(own).map(squareKey));
	return tokenSquares(theirs).some((square) => keys.has(squareKey(square)));
}

/** @param {Actor} actor @returns {number|undefined} The Reflex save bonus. */
const reflexOf = (actor) => {
	const total = actor?.system?.saves?.reflex?.total;
	return Number.isFinite(total) ? total : undefined;
};

/**
 * What a roller knows about the character a roll is against, fact by fact: the `when` conditions that read each
 * (module/rules/feat-conditions.js), and the context entries it works out, only for a roller holding such a rule.
 * @type {{conditions: string[], read: (roller: Actor, target: Actor, now: object) => object}[]}
 */
const FACTS = [
	// Absolute Certainty: beaten in an opposed Resolve check this scene (p32).
	{ conditions: ["targetBeaten"], read: (roller, target, now) => ({ beaten: isKept(roller.getFlag?.(SYSTEM_ID, CERTAINTY_FLAG), now.scene, target.uuid) }) },
	// A Sucker Born Every Minute: targeted with Mark this mission (p70).
	{ conditions: ["targetMarked"], read: (roller, target, now) => ({ conMarked: isKept(roller.getFlag?.(SYSTEM_ID, CON_MARK_FLAG), now.mission, target.uuid) }) },
	// Long Con: seduced (p70).
	{ conditions: ["targetSeduced"], read: (roller, target) => ({ seduced: (roller.getFlag?.(SYSTEM_ID, SEDUCED_FLAG) ?? []).includes(target.uuid) }) },
	// Side Stance and Snake Strike: Feinted this combat (p177, p180).
	{
		conditions: ["targetFeinted"],
		read: (roller, target) => {
			const combat = game.combat?.started ? game.combat : null;
			const now = { uuid: target.uuid, combat: combat?.id ?? "", round: combat?.round ?? 0 };
			const kept = roller.getFlag?.(SYSTEM_ID, FEINT_FLAG);
			const state = feintState(kept, now);
			// M151: the weapon Snake Strike drew and whether a hit has used its die; an attack reads it with its own weapon
			// (module/rules/known-boxes.js snakeDie), which `snakeFeinted` stands in for elsewhere.
			const snake = snakeFeintOf(kept, now);
			return { feinted: state.feinted, snakeFeinted: snake.snake && !snake.spent, snakeFeint: snake };
		}
	},
	// Unbeatable Stance: damaged by one of the roller's melee weapons in this fight (p182; M151), unknown outside one.
	{ conditions: ["targetMeleeHurt"], read: (roller, target) => ({ meleeHurt: meleeHurtBy(roller, target) }) },
	// Coiled Stance: the target's Reflex bonus below the roller's (p187).
	{ conditions: ["targetReflexBelow"], read: (roller, target) => ({ reflexBelow: reflexBelow(reflexOf(target), reflexOf(roller)) }) },
	// Closed Stance: the two share a square (p186).
	{ conditions: ["sharedSquare"], read: (roller, target) => ({ sharedSquare: sharedSquareOf(roller, target) }) },
	// Old School: shared training, and a level no higher than the mission's Threat Level as NPCs are built at (p211, p425).
	{
		conditions: ["sharesTraining", "targetWithinThreat"],
		read: (roller, target) => ({
			sharesTraining: sharesTraining({ abilities: abilityNames(roller), feats: workingFeatNames(roller) },
				{ abilities: abilityNames(target), feats: workingFeatNames(target) }),
			withinThreat: withinThreat(levelOf(target), currentThreatLevel())
		})
	}
];

/**
 * What a roller knows about the character a roll is against, for the conditions of module/rules/feat-conditions.js: each
 * worked out only when the roller's rules read it.
 * @param {Actor} roller
 * @param {Actor} target
 * @param {object[]} [rules] The roller's rules (actorRules).
 * @returns {object}
 */
export function relativeFacts(roller, target, rules = actorRules(roller)) {
	if (!roller || !target || roller === target) return {};
	const keys = new Set(rules.flatMap((rule) => Object.keys(rule.when ?? {})));
	const read = FACTS.filter(({ conditions }) => conditions.some((key) => keys.has(key)));
	if (!read.length) return {};
	const now = epochs();
	return Object.assign({}, ...read.map((fact) => fact.read(roller, target, now)));
}

/**
 * Whether any of a character's rules reads a condition.
 * @param {Actor} actor
 * @param {string} condition
 * @returns {boolean}
 */
const readsCondition = (actor, condition) => actorRules(actor).some((rule) => rule.when?.[condition] !== undefined);

/* -------------------------------------------- */
/*  Keeping who was beaten, Marked, seduced     */
/* -------------------------------------------- */

/**
 * Keep whom a character beat in an opposed Resolve check, for the scene (Absolute Certainty, p32), when they hold a rule
 * that reads it. GM's client, which settles contests and opposing checks.
 * @param {Actor|null} winner
 * @param {Actor|null} loser
 * @param {string} skill The winner's check's skill.
 * @returns {Promise<boolean>} Whether it was kept.
 */
export async function recordCertainty(winner, loser, skill) {
	if (!winner || !loser || !certaintyWin({ skill, winner: winner.uuid, loser: loser.uuid }) || !readsCondition(winner, "targetBeaten")) return false;
	await winner.setFlag(SYSTEM_ID, CERTAINTY_FLAG, withKept(winner.getFlag(SYSTEM_ID, CERTAINTY_FLAG), epochs().scene, loser.uuid));
	return true;
}

/**
 * Keep whom a character targeted with Mark, for the mission (A Sucker Born Every Minute, p70).
 * @param {Actor} actor
 * @param {Actor} target
 */
export async function recordConMark(actor, target) {
	if (!actor?.isOwner || !target || !readsCondition(actor, "targetMarked")) return;
	await actor.setFlag(SYSTEM_ID, CON_MARK_FLAG, withKept(actor.getFlag(SYSTEM_ID, CON_MARK_FLAG), missionNow(), target.uuid));
}

/**
 * Whether a character's rules care whom they've seduced (Long Con, p70): a won seduction then leaves a change to keep it.
 * @param {Actor} actor
 * @returns {boolean}
 */
export const keepsSeduced = (actor) => readsCondition(actor, "targetSeduced");

/**
 * Keep someone a character has seduced (Long Con, p70). GM's client, as a conflict's change is applied.
 * @param {Actor} actor
 * @param {string} uuid
 */
export async function recordSeduced(actor, uuid) {
	if (!actor || !uuid) return false;
	await actor.setFlag(SYSTEM_ID, SEDUCED_FLAG, withSeduced(actor.getFlag(SYSTEM_ID, SEDUCED_FLAG), uuid));
	return true;
}

/* -------------------------------------------- */
/*  Feints (p177, p180)                         */
/* -------------------------------------------- */

/**
 * Keep an opponent a character won a Feint against, in this combat and round (p359), when their rules read it. GM's
 * client, which resolves maneuvers.
 * @param {Actor|null} actor
 * @param {Actor|null} target
 * @param {{snake?: boolean}} [options] Made with Snake Strike's free Feint (p177).
 */
export async function recordFeint(actor, target, { snake = false } = {}) {
	const combat = game.combat?.started ? game.combat : null;
	if (!actor || !target || !combat || !readsCondition(actor, "targetFeinted")) return;
	// The weapon Snake Strike drew this round, if its free draw was taken (M151).
	const drawn = snake ? actor.getFlag(SYSTEM_ID, SNAKE_DRAW_FLAG) : null;
	const weapon = drawn?.combat === combat.id && drawn.round === combat.round ? drawn.weapon ?? "" : "";
	await actor.setFlag(SYSTEM_ID, FEINT_FLAG, withFeint(actor.getFlag(SYSTEM_ID, FEINT_FLAG), { uuid: target.uuid, combat: combat.id, round: combat.round, snake, weapon }));
}

/** The flag on a character keeping the weapon Snake Strike's free draw readied, and in which combat and round (M151). */
const SNAKE_DRAW_FLAG = "snakeDraw";

/**
 * Keep the weapon a cheaper action that keeps its draw drew (`keepsDraw`: Snake Strike's free Feint draws one as part
 * of it, p177; M151, F-143), for the Feint's win this round. The drawer's client.
 * @param {Actor} actor
 * @param {object} rule The `actionTime` rule taken.
 * @param {string|null|undefined} weapon The weapon's id.
 */
export async function recordSnakeDraw(actor, rule, weapon) {
	const combat = game.combat?.started ? game.combat : null;
	if (!rule?.keepsDraw || !weapon || !combat || !actor?.isOwner) return;
	await actor.setFlag(SYSTEM_ID, SNAKE_DRAW_FLAG, { weapon, combat: combat.id, round: combat.round });
}

/**
 * Mark Snake Strike's die on an opponent used by an attack card's hit, or given back when a boost turns the hit around
 * (p177; M151). The GM's client, from module/actions/hit-triggers.js syncHitCard.
 * @param {Actor|null} actor
 * @param {string} uuid The opponent's.
 * @param {boolean} spent
 */
export async function markSnakeSpent(actor, uuid, spent) {
	const kept = actor?.getFlag?.(SYSTEM_ID, FEINT_FLAG);
	if (!Array.isArray(kept) || !uuid) return;
	const after = withSnakeSpent(kept, uuid, spent);
	if (!deepEquals(kept, after)) await actor.setFlag(SYSTEM_ID, FEINT_FLAG, after);
}

/**
 * An attack on an opponent uses up a Feint won on them, as Side Stance's next attack (p180). The attacker's client.
 * @param {Actor} actor
 * @param {Actor|null} target
 */
export async function feintAttackMade(actor, target) {
	const kept = actor?.getFlag?.(SYSTEM_ID, FEINT_FLAG);
	if (!target || !actor.isOwner || !Array.isArray(kept) || !kept.some((entry) => entry.uuid === target.uuid && !entry.used)) return;
	await actor.setFlag(SYSTEM_ID, FEINT_FLAG, feintsAfterAttack(kept, target.uuid));
}

/* -------------------------------------------- */
/*  Intense Stance (p182)                       */
/* -------------------------------------------- */

/**
 * As a round ends, a character who held a stance with an `idleMark` and made no attack check in it gains that mark for
 * the next round (Intense Stance's +2, p182). GM's client, from the round's end (module/documents/combat.js).
 * @param {Actor} actor
 * @param {Combatant} combatant
 * @param {Combat} combat
 * @returns {Promise<string|null>} A line for the round's summary.
 */
export async function idleStanceMarks(actor, combatant, combat) {
	// Only a character with such a stance has their stance read, which takes their whole roller context.
	const idle = actorRules(actor).filter((entry) => entry.kind === "stance" && entry.idleMark);
	if (!idle.length) return null;
	const stance = rollerContext(actor).stance;
	const rule = stance ? idle.find((entry) => entry.key === stance) : null;
	if (!rule || !idleRoundReady(Boolean(combatant.system?.attacked))) return null;
	const until = `${combat.id}:${combat.round + 1}`;
	const marks = (actor.system.marks ?? []).filter((mark) => mark.key !== rule.idleMark);
	await actor.update({ "system.marks": [...marks, { key: rule.idleMark, ref: rule.ref, per: "round", until, value: 0, round: null }] });
	return t("spycraft.opponentFacts.idleReady", { name: actor.name, stance: rule.text });
}

/* -------------------------------------------- */
/*  Local Hero (p209)                           */
/* -------------------------------------------- */

/**
 * Networking in place of a contest's check against a check aimed at the character, on home turf (Local Hero, p209):
 * asked, since it's the player's choice, when the other side's check is one of the five and the `homeTurfOppose` effect
 * holds (its mark is in force).
 * @param {Actor} actor The side's roller.
 * @param {string} otherSkill The other side's check's skill.
 * @returns {Promise<{skill: string, check: null, attribute: string, tags: string[]}|null>}
 */
export async function homeTurfSwap(actor, otherSkill) {
	if (!otherSkill || !actor?.system?.skills?.[HOME_TURF_SKILL]) return null;
	const rules = actorRules(actor);
	if (!rules.some((rule) => rule.key === "homeTurfOppose")) return null;
	const effects = ruleEffects(rules, "check", rollerContext(actor, { rules })).effects;
	if (!effects.homeTurfOppose || !networkingOpposes(otherSkill, effects.homeTurfOppose)) return null;
	const yes = await confirm(t("spycraft.opponentFacts.homeTurf.title"), t("spycraft.opponentFacts.homeTurf.ask", { skill: t(`spycraft.skills.${otherSkill}`) }));
	if (!yes) return null;
	// Networking's better key attribute (Wis or Cha, Table 2.1).
	const mod = (key) => Number(actor.system.attributes?.[key]?.mod) || 0;
	return { skill: HOME_TURF_SKILL, check: null, attribute: mod("cha") > mod("wis") ? "cha" : "wis", tags: [] };
}
