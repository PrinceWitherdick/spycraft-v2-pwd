import { postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { replacementUpdate } from "../foundry-compat.js";
import { askOrRun } from "../queries.js";
import {
	SYNCHRONIZED, SYNCHRONIZED_FLAG, backable, backedThisRound, grantTemporary, synchronizedReach, synchronizedRefusal, synchronizedRise, synchronizedRule,
	teamCopies, teamCopy, temporaryGrants
} from "../rules/teamwork.js";
import { SYSTEM_ID } from "../system-id.js";
import { isPlayerOrSpecial } from "./campaign-play.js";
import { chooseMany, chooseOption } from "./check.js";
import { refuse } from "./check-results.js";
import { takeAction } from "./combat-actions.js";
import { activeMarks, perRun, registerActionPart } from "./feat-rules.js";
import { ruleBaseName } from "../rules/feat-rules.js";
import { playerAgents } from "./action-dice.js";
import { combatantOf } from "./initiative.js";
import { roundActed } from "./fight-timing.js";
import { actorToken } from "./scene.js";
import { noteByHolder, sideMembers, sideOf, teammatesInSight } from "./team-rules.js";

/**
 * M94: shoulder to shoulder, the Foundry side (module/rules/teamwork.js).
 * - Team rules (Horde Mastery, Horde Supremacy, p176): a rule marked `team` on a member of a token's side, still in the
 *   fight, comes to its other members as a rule source of theirs (teamworkRules, read as the rules are). A side is the
 *   tokens' disposition on the scene the canvas shows (module/actions/team-rules.js sideOf).
 * - Blood of Heroes (Tactician, p84), the `combatTempVitality` effect: as a fight starts, the GC's client gives the
 *   holder and each teammate in the fight who can see or hear them that much temporary vitality, the better of what
 *   they hold and the grant. Only characters with vitality take it (agents and special NPCs). The fight's end clears
 *   it. A hit's vitality damage takes it first (module/rules/hits.js).
 * - Synchronized (Hacker, p39), an action rule's `synchronized` ({stage}): in a started fight, before anyone has
 *   acted this round, they back up a teammate in the fight who can see or hear them (from its second stage, any number
 *   of them). The GC's client keeps who's backed on the combat's flag for the round and raises their counts by 5 (one
 *   still to act stops below the turn under way, so it isn't passed over), as a combatant's `roundRise`, which the
 *   round's end takes back (module/documents/combat.js). While backed, their skill checks have 2 more threat
 *   range. The Hacker's round is spent: the tracker shows no actions left, and any further one warns.
 */

const SYNCHRONIZE_QUERY = `${SYSTEM_ID}.synchronize`;

/* -------------------------------------------- */
/*  Team rules                                   */
/* -------------------------------------------- */

/**
 * A character's token on the scene the canvas shows, if any.
 * @param {Actor} actor
 * @returns {Token|null}
 */
function shownToken(actor) {
	const token = actorToken(actor);
	return token && token.parent === canvas.scene ? token.object ?? null : null;
}

/**
 * The rules an actor holds marked `team`.
 * @param {Actor|null|undefined} actor
 * @returns {object[]}
 */
function ownTeamRules(actor) {
	const rules = actor?.system?.rules;
	return Array.isArray(rules) ? rules.filter((rule) => rule.team) : [];
}

/**
 * Whose tokens on the scene the canvas shows hold team rules, with those rules, and whether any started combat backs
 * anyone with Synchronized this round: worked out once for the code running now (module/actions/feat-rules.js perRun).
 * @returns {{holders: Map<Actor, object[]>, backing: boolean}}
 */
const teamworkFacts = () => perRun("teamwork", () => {
	const placeables = globalThis.canvas?.ready && canvas.scene ? canvas.tokens.placeables : [];
	const holders = new Map();
	for (const actor of placeables.map((token) => token.actor)) {
		if (!actor || holders.has(actor)) continue;
		const rules = ownTeamRules(actor);
		if (rules.length) holders.set(actor, rules);
	}
	return { holders, backing: game.combats.some((combat) => combat.started && Object.keys(backingOf(combat)).length) };
});

/**
 * The team rules a character gains from the teammates on their side (Horde Mastery, Horde Supremacy, p176).
 * @param {Actor} actor
 * @returns {object[]}
 */
function teamRulesOf(actor) {
	if (!globalThis.canvas?.ready || !canvas.scene) return [];
	// The side is worked out only when someone else on the scene holds one.
	const { holders } = teamworkFacts();
	if (!holders.size || (holders.size === 1 && holders.has(actor))) return [];
	return sideRules(actor, holders);
}

/**
 * The team rules of those on a character's side, worked out (teamRulesOf).
 * @param {Actor} actor
 * @param {Map<Actor, object[]>} held Each holder's team rules on the scene (teamworkFacts).
 * @returns {object[]}
 */
function sideRules(actor, held) {
	const token = shownToken(actor);
	if (!token) return [];
	const holders = sideOf(token).filter((member) => member !== token && member.actor && member.actor !== actor && held.has(member.actor))
		.map((member) => ({ name: member.name, id: member.id, rules: held.get(member.actor) }));
	if (!holders.length) return [];
	const own = (actor.system?.rules ?? []).map(ruleBaseName);
	return teamCopies(holders, own).map(({ rule, holder }) => ({
		...teamCopy(rule, holder.id), name: t("spycraft.teamwork.teammates", { name: rule.name, holder: holder.name })
	}));
}
/**
 * The rule a teammate backed by Synchronized holds until the round ends (p39).
 * @param {Actor} actor
 * @returns {object[]}
 */
function backingRules(actor) {
	// Only a started combat backed this round can hold one, so the combatant is looked for only then.
	if (!teamworkFacts().backing) return [];
	const combatant = combatantOf(actor);
	const combat = combatant?.combat;
	if (!combat?.started) return [];
	const backing = backingOf(combat)[combatant.id];
	if (!backing) return [];
	return [{
		...synchronizedRule(t("spycraft.teamwork.syncThreat", { name: backing.name })),
		ref: `synchronized:${combat.id}:${combat.round}`, name: t("spycraft.teamwork.syncName", { name: backing.name }), source: "situation"
	}];
}

/**
 * The players' agents holding rules marked `teamScene`, with those rules: worked out once for the code running now.
 * @returns {[Actor, object[]][]}
 */
const sceneTeamHolders = () => perRun("sceneTeam", () => playerAgents()
	.map((agent) => [agent, (agent.system?.rules ?? []).filter((rule) => rule.teamScene)])
	.filter(([, rules]) => rules.length));

/**
 * The scene-wide team rules a player's agent gains from the other players' agents (M107): a rule marked `teamScene`
 * reaches the whole team, map or no map and fight or no fight, while its holder holds every mark its `when` names. Plan
 * of Action's pricier errors are one: they last the scene the Field Analyst's plan is made in (p73). The copy reads its
 * other conditions as the teammate's own.
 * @param {Actor} actor
 * @returns {object[]}
 */
function sceneTeamRules(actor) {
	if (actor.type !== "agent" || !actor.hasPlayerOwner) return [];
	const holders = sceneTeamHolders().filter(([holder]) => holder !== actor);
	if (!holders.length) return [];
	const own = new Set((actor.system?.rules ?? []).map((rule) => ruleBaseName(rule).toLowerCase()));
	return holders.flatMap(([holder, rules]) => {
		const marks = activeMarks(holder);
		return rules.filter((rule) => !own.has(ruleBaseName(rule).toLowerCase()) && [rule.when?.mark ?? []].flat().every((mark) => marks.includes(mark)))
			.map((rule) => {
				// The holder's marks are read here; the copy's other conditions are the teammate's own.
				const { when: _when, ...copy } = teamCopy(rule, holder.id, "teamScene");
				const { mark: _mark, ...when } = rule.when ?? {};
				return { ...copy, ...(Object.keys(when).length ? { when } : {}), name: t("spycraft.teamwork.teammates", { name: rule.name, holder: holder.name }) };
			});
	});
}

/**
 * The rules a character's teammates bring them, as a rule source's (module/actions/feat-rules.js actorRules): team rules
 * of those on their side, a Synchronized backing this round, and the players' scene-wide team rules. Read as the rules
 * are, never as the actor is prepared.
 * @param {Actor|null} actor
 * @returns {object[]}
 */
export function teamworkRules(actor) {
	if (!actor || !["agent", "npc"].includes(actor.type)) return [];
	try {
		return [...teamRulesOf(actor), ...backingRules(actor), ...sceneTeamRules(actor)];
	} catch (error) {
		// The canvas or the combats may not be ready yet.
		console.warn(error);
		return [];
	}
}

/* -------------------------------------------- */
/*  Blood of Heroes                              */
/* -------------------------------------------- */

/**
 * Whether a character has vitality to add temporary vitality to: an agent or a special NPC.
 * @param {Actor|null|undefined} actor
 * @returns {boolean}
 */
const hasVitality = (actor) => Boolean(actor?.system?.vitality) && isPlayerOrSpecial(actor);

/**
 * Blood of Heroes' temporary vitality as a fight starts (p84), and a note for each holder. GC's client.
 * @param {Combat} combat
 */
export async function grantTemporaryVitality(combat) {
	const { members, reaches } = sideMembers(combat, "combatTempVitality", { context: { combat: true } });
	const done = new Set();
	const granted = [];
	const updates = [];
	for (const [id, grant] of temporaryGrants(members, reaches)) {
		const actor = combat.combatants.get(id)?.actor;
		if (!hasVitality(actor) || done.has(actor)) continue;
		done.add(actor);
		granted.push([id, grant]);
		const temp = grantTemporary(actor.system.vitality.temp, grant.value);
		if (temp !== actor.system.vitality.temp) updates.push(actor.update({ "system.vitality.temp": temp }));
	}
	await Promise.all(updates);
	await noteByHolder(combat, granted, "spycraft.teamwork.bloodOfHeroes");
}

/**
 * The fight's end clears its temporary vitality (p84). Active GC's client.
 * @param {Combat} combat
 */
async function clearTemporaryVitality(combat) {
	if (!game.user.isActiveGM) return;
	const actors = new Set(combat.combatants.map((combatant) => combatant.actor).filter((actor) => (actor?.system?.vitality?.temp ?? 0) > 0));
	await Promise.all([...actors].map((actor) => actor.update({ "system.vitality.temp": 0 })));
}

/* -------------------------------------------- */
/*  Synchronized                                 */
/* -------------------------------------------- */

/**
 * Who a combat's Synchronized backs this round (p39), by backed combatant id.
 * @param {Combat} combat
 * @returns {Record<string, {by: string, name: string}>}
 */
const backingOf = (combat) => backedThisRound(combat.getFlag(SYSTEM_ID, SYNCHRONIZED_FLAG), combat.round);

/**
 * Who a Hacker may back up and how many (p39). Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<object|false>}
 */
async function prepareSync(actor, rule) {
	const combatant = combatantOf(actor);
	const combat = combatant?.combat;
	const backed = combat?.started ? backingOf(combat) : {};
	const refusal = synchronizedRefusal({
		started: Boolean(combat?.started), spent: combatant?.system.spent ?? 0, actions: combatant?.system.actions ?? 0,
		backing: Object.values(backed).some((entry) => entry.by === combatant?.id),
		// At the start of the round, before anyone has acted, not only before the Hacker has (p39; F-281).
		late: roundActed(combat)
	});
	if (refusal) return refuse(refusal, { name: actor.name });
	const offered = teammatesInSight(combatant);
	const free = backable(offered.map((member) => member.id), backed);
	if (!free.length) return refuse(offered.length ? "spycraft.teamwork.syncAllBacked" : "spycraft.teamwork.syncNobody", { name: actor.name });
	const reach = synchronizedReach(rule.synchronized?.stage);
	const named = free.map((id) => ({ id, label: combat.combatants.get(id)?.name ?? id }));
	let targets;
	if (reach === 1) {
		const picked = named.length === 1 ? named[0].id
			: await chooseOption({ title: t("spycraft.teamwork.syncTitle", { name: actor.name }), label: t("spycraft.teamwork.syncWho"), options: named.map((entry) => ({ value: entry.id, label: entry.label })) });
		if (!picked) return false;
		targets = [picked];
	} else {
		const picked = await chooseMany({
			title: t("spycraft.teamwork.syncTitle", { name: actor.name }), icon: "fa-solid fa-people-arrows", hint: t("spycraft.teamwork.syncManyHint"),
			entries: named.map((entry) => ({ ...entry, checked: true })), ok: t("spycraft.teamwork.syncOk")
		});
		if (!picked?.size) return false;
		targets = [...picked];
	}
	return { combat, combatant, targets };
}

/**
 * Back the teammates up: the GC's client keeps them on the combat's flag and raises their counts, and the Hacker's
 * round is spent (p39).
 * @param {Actor} actor
 * @param {object} _rule
 * @param {object} state prepareSync's.
 * @returns {Promise<boolean>}
 */
async function runSync(actor, _rule, { combat, combatant, targets }) {
	const done = await askOrRun(SYNCHRONIZE_QUERY, answerSync, { combat: combat.id, holder: combatant.id, targets });
	if (!done?.backed?.length) {
		if (done) warn("spycraft.teamwork.syncAllBacked", { name: actor.name });
		return false;
	}
	// No non-free actions this round: the whole round is spent (p39).
	await takeAction(actor, "round", { combatant });
	await postNote(actor, t("spycraft.teamwork.syncBacked", {
		name: actor.name, names: done.backed.map((id) => combat.combatants.get(id)?.name ?? "").filter(Boolean).join(", "),
		threat: SYNCHRONIZED.threat, initiative: SYNCHRONIZED.initiative
	}));
	return true;
}

/**
 * The GC's side of Synchronized (p39): back up those not backed already this round, and raise their counts.
 * @param {{combat: string, holder: string, targets: string[]}} data
 * @returns {Promise<{backed: string[]}|null>}
 */
async function answerSync({ combat: id, holder, targets }) {
	const combat = game.combats.get(id);
	const by = combat?.combatants.get(holder);
	if (!combat?.started || !by) return null;
	const round = combat.round;
	const backed = backingOf(combat);
	const fresh = backable(targets ?? [], backed).filter((target) => combat.combatants.has(target) && target !== holder);
	if (!fresh.length) return { backed: [] };
	for (const target of fresh) backed[target] = { by: holder, name: by.name };
	// Replaced whole: setFlag would merge into last round's backing and carry its teammates into this round (F-279).
	await combat.update(replacementUpdate(`flags.${SYSTEM_ID}.${SYNCHRONIZED_FLAG}`, { round, backed }));
	// The rise lasts until the round ends, which takes it back (module/documents/combat.js). One still to act this round
	// stays after the turn under way, or the turn order would pass them over. One with no count yet has none to raise,
	// and keeps none, or the round's end would count them.
	const current = combat.combatant;
	const rises = fresh.map((target) => combat.combatants.get(target)).filter((combatant) => Number.isFinite(combatant.initiative)).map((combatant) => {
		const count = combatant.initiative;
		const after = current && combat.turns.indexOf(combatant) > combat.turn;
		return { combatant, count, rise: synchronizedRise(count, { current: after ? current.initiative : null }) };
	}).filter((entry) => entry.rise > 0);
	if (rises.length) {
		await combat.keepTurn(() => combat.updateEmbeddedDocuments("Combatant", rises.map(({ combatant, count, rise }) => ({
			_id: combatant.id, initiative: count + rise, "system.roundRise": combatant.system.roundRise + rise
		})), { turnEvents: false }));
	}
	return { backed: fresh };
}

/* -------------------------------------------- */
/*  Registration                                 */
/* -------------------------------------------- */

/** Hook up Synchronized's action and query, and the fight's end. Called during init. */
export function registerTeamwork() {
	CONFIG.queries[SYNCHRONIZE_QUERY] = answerSync;
	registerActionPart({ field: "synchronized", posts: true, prepare: prepareSync, run: runSync });
	Hooks.on("deleteCombat", (combat) => clearTemporaryVitality(combat).catch((error) => console.error(error)));
}
