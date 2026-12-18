import { signed, t, warn } from "../i18n.js";
import { EFFECTS, armedWith, errorParts, reactionTriggered, rollFieldModifiers, ruleEffects } from "../rules/feat-rules.js";
import { ruleRangeNotes } from "../rules/check-feats.js";
import { markInForce, marksInForce, spendUses, spentRecords, useKey, usesLeft } from "../rules/feat-uses.js";
import { PERIOD_HOOK, SETTINGS, safeSetting } from "../settings.js";
import { postNote } from "../chat/cards.js";
import { registerCardControls } from "../chat/check-card.js";
import { cardOutcome } from "../rules/check-card.js";
import { gainedDieWords } from "../rules/bonus-dice.js";
import { beingPlayed } from "../rules/conflict-play.js";
import { matchWhen } from "../rules/feat-conditions.js";
import { gainCondition } from "../rules/conditions.js";
import { isBaited } from "../rules/class-options.js";
import { GRAPPLE_RECORD_FLAG, grappleRecord } from "../rules/grapple.js";
import { addStatus, addStatusFor, addStatuses, gainConditionOn, ownStatuses } from "./conditions.js";
import { onHitLanded, registerSaveConsequence, targetKind } from "./damage.js";
import { SYSTEM_ID, packId } from "../system-id.js";
import { abilityKey } from "../rules/classes.js";
import { sameActionKey } from "../rules/action-groups.js";
import { ABILITY_RULE_FIELDS, FEAT_RULE_FIELDS, ORIGIN_RULE_FIELDS } from "../rules/feat-rules.js";
import { GEAR_MARK_FIELDS, GEAR_RULE_FIELDS } from "../rules/gear-rules.js";
import { keepGrantChoices } from "../rules/grants.js";
import { GEAR_TYPES, ORIGIN_TYPES } from "../config.js";

/** The packs whose entries carry rules, which owned copies take again when they change. */
const RULE_PACKS = Object.freeze(["feats", "classes", "talents", "specialties", "weapons", "armor", "gear", "gadgets", "upgrades", "vehicles"]);
import { mapContext, rulesReadMap } from "./map-reading.js";
import { actorToken, actorsInPlay, rederiveActors, shownName, targetedActor } from "./scene.js";
import { aboardVehicleRules, camouflagedWeaponRules } from "./vehicle-qualities.js";
import { drivingOf } from "./vehicle-feats.js";
import { ambushRules } from "./ambush.js";
import { cargoNearOf } from "./guarding.js";
import { teamworkRules } from "./teamwork.js";
import { dramaticScene } from "./dramatic.js";
import { gainFor } from "./bonus-dice.js";
import { isDropCard, isSecondHit } from "./hit-triggers.js";
import { relativeFacts, targetTypeOf } from "./opponent-facts.js";
import { BLOWN_FLAG, IN_CHARACTER_FLAG } from "../rules/identities.js";
import { LAST_FIRED_FLAG, firedThisRound } from "../rules/weapon-quirks.js";
import { combatantOf, shotClock } from "./initiative.js";
import { droppedThisRound, snakeDie } from "../rules/known-boxes.js";
import { ROUND_SECONDS } from "../rules/conflicts.js";
import { roundMoveFact } from "../rules/areas.js";
import { nextActionOpen, openingRound, staleCard } from "../rules/fight-timing.js";
import { ATTACK_CHARGE_FLAG } from "./combat-actions.js";

/**
 * Feats' and class abilities' rules in play (module/rules/feat-rules.js):
 * the rules an actor holds, the period each use is counted in, the boxes a
 * roll dialog offers for the rules it can't decide, and spending uses.
 */

/**
 * What the code running now has read of the rules: each actor's actorRules, with the worked-out rules they were read
 * from, and what the situational sources read of the whole scene (perRun). Every roll and targeting readout reads the
 * rules, often once for each target and weapon, and the situational ones read the canvas and the combats, which can't
 * change before the code yields, so the memo is dropped then.
 * @type {Map<Actor|string, any>|null}
 */
let rulesMemo = null;

/** @returns {Map<Actor|string, any>} rulesMemo, started for the code running now. */
function runMemo() {
	if (!rulesMemo) {
		rulesMemo = new Map();
		queueMicrotask(() => {
			rulesMemo = null;
		});
	}
	return rulesMemo;
}

/**
 * Something a situational rule source reads of the whole scene or the combats, worked out once for the code running
 * now (rulesMemo), such as whose tokens hold team rules (module/actions/teamwork.js).
 * @param {string} key
 * @param {() => any} compute
 * @returns {any}
 */
export function perRun(key, compute) {
	const memo = runMemo();
	if (!memo.has(key)) memo.set(key, compute());
	return memo.get(key);
}

/**
 * The rules an agent's or NPC's feats, class abilities and gear bring, worked
 * out with the actor (deriveAgent, deriveNpc), and those of the vehicle
 * they're aboard (module/actions/vehicle-qualities.js), of an ambush's
 * edge (module/actions/ambush.js) and of their teammates
 * (module/actions/teamwork.js).
 * @param {Actor|null} actor
 * @returns {object[]}
 */
export function actorRules(actor) {
	const own = actor?.system?.rules ?? [];
	if (!actor) return own;
	const memo = runMemo();
	// An actor worked out again since (rederiveActors) is read again.
	const read = memo.get(actor);
	if (read?.own === own) return read.rules;
	// M94: what teammates bring, their Horde feats' and a Synchronized backing (p39, p176).
	// A carried camouflaged weapon's terrain bonus (CMF; F-063).
	const situational = [...aboardVehicleRules(actor), ...camouflagedWeaponRules(actor), ...ambushRules(actor), ...teamworkRules(actor)];
	const rules = situational.length ? [...own, ...situational] : own;
	memo.set(actor, { own, rules });
	return rules;
}

/**
 * The running Dramatic Conflict a character is on a side of, as its group's id
 * when it's one of a manhunt's pairs, or "" when there's none.
 * @param {Actor|null|undefined} actor
 * @returns {string}
 */
function conflictOf(actor) {
	if (!actor?.uuid) return "";
	const running = Object.values(safeSetting(SETTINGS.conflicts, {}))
		.filter((conflict) => beingPlayed(conflict) && Object.values(conflict.sides ?? {})
			.some((side) => side?.roller === actor.uuid || (side?.actors ?? []).includes(actor.uuid)))
		.sort((a, b) => (b.created ?? 0) - (a.created ?? 0));
	return running[0] ? running[0].group?.id ?? running[0].id : "";
}

/** @returns {string} The current mission's count alone, which epochs() also gives, without reading the rest. */
export const missionNow = () => String(safeSetting(SETTINGS.missionCount, 1));

/** @returns {number} Seconds in a round: the world's, else a combat round's (p325, p367). */
export const roundSeconds = () => Number(CONFIG.time?.roundTime) || ROUND_SECONDS;

/**
 * The current epoch of each period uses are counted in: the session's
 * number, the mission's and the scene's, the combat, its round, and the
 * conflict or Complex Task a roll belongs to.
 * @param {object} [options]
 * @param {string} [options.conflict] The Dramatic Conflict's id.
 * @param {string} [options.task] The Complex Task's card id (Long Con's uses a task, p70).
 * @param {Actor} [options.actor] Whose conflict it is, when no id is given: the running one they're in.
 * @returns {Record<string, string>}
 */
export function epochs({ conflict = "", task = "", actor = null } = {}) {
	// Actors are prepared before the world's combats and settings may be ready, so neither may throw here.
	let combat;
	try {
		combat = game.combat?.started ? game.combat : null;
	} catch {
		combat = null;
	}
	return {
		session: String(safeSetting(SETTINGS.session, 1)),
		mission: missionNow(),
		scene: String(safeSetting(SETTINGS.sceneCount, 1)),
		combat: combat?.id ?? "",
		round: combat ? `${combat.id}:${combat.round}` : "",
		conflict: conflict || conflictOf(actor),
		// A Complex Task's card, while a check is rolled for it (module/chat/task-card.js); none otherwise.
		task: task || ""
	};
}

/**
 * The ids of the world's combats that have started, viewed or not: what a feat lent for a combat lasts through
 * (module/rules/lent-feats.js lentInForce). Empty before the combats are ready.
 * @param {string} [ended] A combat being deleted, left out.
 * @returns {string[]}
 */
export function runningCombats(ended = "") {
	try {
		return (game.combats?.contents ?? []).filter((combat) => combat.started && combat.id !== ended).map((combat) => combat.id);
	} catch {
		return [];
	}
}

/**
 * How many uses an actor has left of a rule this period.
 * @param {Actor} actor
 * @param {object} [options] As for epochs, and `period` for the period's uses alone (usesLeft).
 * @returns {(rule: object) => number}
 */
export function usesLeftFor(actor, { period = false, ...options } = {}) {
	const now = epochs({ actor, ...options });
	return (rule) => usesLeft(rule, actor?.system?.featUses ?? [], now, { period });
}

/**
 * A rule's words without its name before them, as a box shows them after the name.
 * @param {string} text
 * @param {string} name
 * @returns {string}
 */
export const withoutName = (text, name) => (name && String(text ?? "").startsWith(`${name}: `) ? String(text).slice(name.length + 2) : text ?? "");

/**
 * A rule's dialog title: its short label, or its source's name, rather than its whole sentence, which a title bar cuts
 * off (Tool Shed, War Chest, Trigger-Happy; F-157). The sentence goes in the dialog's hint where there's room.
 * @param {{label?: string, name?: string, text?: string}} rule
 * @returns {string}
 */
export const ruleTitle = (rule) => rule?.label || rule?.name || rule?.text || "";

/**
 * The boxes a roll dialog shows for the rules it can't decide alone.
 * @param {Actor} actor
 * @param {{ref: string, name: string, text: string, value?: unknown, rule: object}[]} offered
 * @returns {object[]}
 */
export function ruleToggles(actor, offered, options = {}) {
	const left = usesLeftFor(actor, options);
	// An effect that's a bonus says how much, as a modifier's box does (Personal Stash's Gear check bonus, F-157).
	const valueOf = (entry) => entry.value ?? (entry.rule?.kind === "effect" && /Bonus$/.test(entry.rule.key ?? "") && typeof entry.rule.value === "number" ? entry.rule.value : undefined);
	return offered.map((entry, index) => ({
		index,
		ref: entry.ref,
		name: entry.name,
		// A rule's words that start with its own name don't say it twice ("One Hand on the Wheel: One Hand on the Wheel: …", F-087).
		text: entry.text === entry.name ? "" : withoutName(entry.text, entry.name),
		value: ((value) => (typeof value === "number" && value ? signed(value) : (typeof value === "string" ? value : "")))(valueOf(entry)),
		left: entry.rule.uses ? t("spycraft.featRules.usesLeft", { left: left(entry.rule), max: entry.rule.uses.max, per: t(`spycraft.featRules.per.${entry.rule.uses.per}`) }) : "",
		// Ticked to start with (likelyWhen, M89).
		likely: Boolean(entry.likely)
	}));
}

/**
 * The refs of the boxes ticked in a dialog.
 * @param {object} form The dialog's values.
 * @param {object[]} toggles As ruleToggles gave them.
 * @param {string} [field="featRules"] The boxes' field: another character's rules have their own, such as an attack
 *   target's cover rules (feat-toggles.hbs' toggleField).
 * @returns {Set<string>}
 */
export function tickedRules(form, toggles, field = "featRules") {
	// A dialog's values come flat ("featRules.0") or expanded ({featRules: {0: …}}).
	const nested = form?.[field] ?? {};
	const isTicked = (index) => form?.[`${field}.${index}`] === true || nested[index] === true;
	return new Set(toggles.filter((toggle) => isTicked(toggle.index)).map((toggle) => toggle.ref));
}

/**
 * Spend a use of each rule applied that has uses. Returns what was spent, each limit's record (the round's too), for
 * the card to give back if it's deleted.
 * @param {Actor} actor
 * @param {object[]} applied
 * @param {object} [options] As for epochs.
 * @returns {Promise<{ref: string, per: string, epoch: string}[]>}
 */
export async function spendRuleUses(actor, applied, options) {
	const { update, spent } = ruleUsesUpdate(actor, applied, options);
	if (Object.keys(update).length) await actor.update(update);
	return spent;
}

/**
 * What spendRuleUses would spend, without spending it: the update to the actor, for a caller to send with its other
 * changes to them in one update (module/actions/check.js), and the records it spends.
 * @param {Actor} actor
 * @param {object[]} applied
 * @param {object} [options] As for epochs.
 * @returns {{update: object, spent: {ref: string, per: string, epoch: string}[]}} An empty update when nothing is spent.
 */
export function ruleUsesUpdate(actor, applied, options) {
	const limited = (applied ?? []).filter((rule, index, all) => rule.uses && all.findIndex((other) => other.uses && useKey(other) === useKey(rule)) === index);
	if (!limited.length || !actor?.isOwner) return { update: {}, spent: [] };
	const now = epochs({ actor, ...options });
	let records = actor.system.featUses ?? [];
	for (const rule of limited) records = spendUses(records, rule, now);
	return { update: { "system.featUses": records }, spent: limited.flatMap((rule) => spentRecords(rule, now)) };
}

/**
 * Take the rules of one effect back out of those a roll applies (rollRules' `applied`), so their uses aren't spent,
 * when the effect turned out to do nothing: Persistent on a retry without penalties (p22), Favor for a Favor on a
 * bribe that wasn't harder (p33). Changes `featRules` in place.
 * @param {{applied: object[]}} featRules As rollRules gives them.
 * @param {string} key The effect's.
 */
export function withoutApplied(featRules, key) {
	featRules.applied = featRules.applied.filter((rule) => rule.key !== key);
}

/**
 * Give back uses a deleted card spent, if their period hasn't ended.
 * @param {Actor} actor
 * @param {{ref: string, per: string, epoch: string}[]} spent
 */
export async function refundRuleUses(actor, spent) {
	if (!spent?.length || !actor?.isOwner) return;
	let records = actor.system.featUses ?? [];
	for (const entry of spent) {
		records = records.map((record) => (record.ref === entry.ref && record.per === entry.per && record.epoch === entry.epoch
			? { ...record, used: Math.max(0, record.used - 1) } : record)).filter((record) => record.used > 0);
	}
	await actor.update({ "system.featUses": records });
}

/**
 * A character's rule of a kind and key with a use left, or none.
 * @param {Actor|null|undefined} actor
 * @param {string} key
 * @param {string} [kind="effect"]
 * @returns {object|null}
 */
export function ruleWithUse(actor, key, kind = "effect") {
	if (!actor) return null;
	const rules = actorRules(actor).filter((rule) => rule.kind === kind && rule.key === key);
	if (!rules.some((rule) => rule.uses)) return rules[0] ?? null;
	const left = usesLeftFor(actor);
	return rules.find((rule) => !rule.uses || left(rule) > 0) ?? null;
}

/**
 * Spend rules' uses on something; the uses go back, with a warning, if it's refused (another press got there first,
 * or the card no longer allows it).
 * @param {Actor} actor
 * @param {object|object[]} rules
 * @param {() => Promise<unknown>} act
 * @param {object} [options]
 * @param {string|null} [options.refused="spycraft.check.changeRefused"] The warning's key, or null for none.
 * @returns {Promise<boolean>} Whether it went through.
 */
export async function spendFor(actor, rules, act, { refused = "spycraft.check.changeRefused" } = {}) {
	const spent = await spendRuleUses(actor, [rules].flat());
	if (await act()) return true;
	await refundRuleUses(actor, spent);
	if (refused) warn(refused);
	return false;
}

/**
 * What a character's rules do to one roll: its modifiers, what they add to
 * the threat and error ranges and the result cap, the effects in its scope
 * if asked for, and every rule it had to ask about.
 *
 * A check aimed at another character also takes that character's `against` rules (againstRules), merged into the
 * same modifiers, ranges, cap and effects, as defenseRulesFor gives an attack its target's side. They're the
 * target's, so none of them is offered, and none is among those `applied` whose uses the roller spends.
 * @param {Actor} actor
 * @param {string} roll One of MODIFIER_ROLLS.
 * @param {object} context What the roll knows (module/rules/feat-conditions.js).
 * @param {object} [options]
 * @param {Set<string>} [options.ticked] The boxes ticked.
 * @param {string|null} [options.scope] The effects' scope to gather ("attack", "check"), or null for none.
 * @param {object} [options.base] Effects to start from.
 * @param {object[]} [options.rules] The actor's rules, when the roll has already read them (actorRules).
 * @param {Actor|null} [options.target] The character the check is aimed at, if any; the roller themself counts as none.
 * @param {object[]} [options.later] Choices the roll may yet make that settle rules this context can't (splitRules).
 * @returns {{modifiers: object[], threat: number, error: number, errorToOne: number, cap: number, effects: object, offered: object[], applied: object[],
 *   rangeNotes: ReturnType<typeof ruleRangeNotes>}}
 */
export function rollRules(actor, roll, context, { ticked = new Set(), scope = null, base = {}, rules = actorRules(actor), target = null, later = [] } = {}) {
	// A Complex Task's check counts uses a task on its card (Long Con, p70).
	const options = { ticked, later, usesLeft: usesLeftFor(actor, context?.taskId ? { task: context.taskId } : {}) };
	const parts = rollFieldModifiers(rules, roll, context, options);
	const sum = (field) => parts[field].modifiers.reduce((total, modifier) => total + (Number(modifier.value) || 0), 0);
	const effects = scope ? ruleEffects(rules, scope, context, { ...options, base }) : { effects: { ...base }, offered: [], applied: [] };
	const offered = new Map();
	for (const entry of [...Object.values(parts).flatMap((part) => part.offered), ...effects.offered]) offered.set(entry.ref, entry);
	const aimed = target && target !== actor ? againstRules(target, { ...context, roller: actor?.uuid ?? "" }) : null;
	const errors = errorParts(parts.error.modifiers);
	return {
		modifiers: aimed ? [...parts.bonus.modifiers, ...aimed.modifiers] : parts.bonus.modifiers,
		threat: sum("threat") + (aimed?.threat ?? 0),
		// A cut marked `min: 1` stops at 1 (errorParts), apart from the rest.
		error: errors.error + (aimed?.error ?? 0),
		errorToOne: errors.errorToOne,
		cap: sum("cap") + (aimed?.cap ?? 0),
		// `against` effects have keys of their own (aimedPassive, aimedTime), so they never meet the roller's.
		effects: aimed ? { ...effects.effects, ...aimed.effects } : effects.effects,
		offered: [...offered.values()],
		applied: [...Object.values(parts).flatMap((part) => part.applied), ...effects.applied],
		// The rules that moved the ranges or the cap, for the card to name, the target's among them (Silver Tongue, p207;
		// F-135).
		rangeNotes: [...ruleRangeNotes([...Object.values(parts).flatMap((part) => part.applied), ...effects.applied]), ...(aimed?.rangeNotes ?? [])]
	};
}

/**
 * A target as a rule's conditions read it: special or standard, its statuses, and its kind; and with the roller, what
 * the roller knows of them (module/actions/opponent-facts.js relativeFacts; M111).
 * @param {Actor|null} actor
 * @param {Actor|null} [roller] Whoever makes the roll.
 * @param {object[]} [rules] The roller's rules, when the roll has already read them (actorRules).
 * @param {object} [options]
 * @param {string} [options.weapon] An attack's weapon id, "" unarmed: Snake Strike's die goes only with the weapon drawn
 *   for its Feint (p177; M151; module/rules/known-boxes.js snakeDie). Left out, `snakeFeinted` doesn't ask.
 * @returns {object|undefined}
 */
export function targetContext(actor, roller = null, rules = undefined, { weapon } = {}) {
	if (!actor) return undefined;
	const facts = roller ? relativeFacts(roller, actor, rules ?? actorRules(roller)) : {};
	if (weapon !== undefined && facts.snakeFeint) facts.snakeFeinted = snakeDie(facts.snakeFeint, weapon);
	return {
		special: targetKind(actor) === "special", statuses: [...(actor.statuses ?? [])],
		// Vulnerable by any condition that brings it, flat-footed or helpless among them (p344).
		vulnerable: Boolean(actor.system?.conditionEffects?.vulnerable),
		// An animal, a person, or another kind of actor (Game Hunter, p45; M111).
		type: targetTypeOf(actor),
		...facts
	};
}

/**
 * What the rules of the character a check is aimed at do to it (`against` modifiers and effects): such as Silver
 * Tongue's wider error range for Sense Motive (p207), or 100 Moves Ahead's passive Investigation (p69). Read with the
 * check's skill, key, attribute and tags (`knowledge` for a Knowledge check), and the target's own state. Only what
 * certainly applies counts, as with a target's Defense, since nobody is asked. A check takes these through rollRules'
 * `target`.
 * @param {Actor|null} target
 * @param {{skill?: string, check?: string, attribute?: string, tags?: string[], knowledge?: boolean, roller?: string}} check
 *   `roller` is the UUID of whoever makes the check, whom the target may have baited (Bait and Switch, p70; M104).
 * @param {object} [options]
 * @param {object[]} [options.rules] The target's rules, when already read (actorRules).
 * @returns {{modifiers: object[], threat: number, error: number, cap: number, effects: object, rangeNotes: ReturnType<typeof ruleRangeNotes>}}
 *   `rangeNotes` names the target's rules that moved the roller's ranges or cap, for the card (Silver Tongue, Zeroed,
 *   p198, p207; F-135).
 */
export function againstRules(target, { skill = "", check = "", attribute = "", tags = [], knowledge = false, roller = "" }, { rules = null } = {}) {
	const none = { modifiers: [], threat: 0, error: 0, cap: 0, effects: {}, rangeNotes: [] };
	if (!target) return none;
	// The target's rules are read once, for the test, their context and the roll.
	const held = rules ?? actorRules(target);
	if (!held.some((rule) => rule.roll === "against" || EFFECTS[rule.key]?.scope === "against")) return none;
	const context = { ...rollerContext(target, { rules: held }), skill, check, attribute, tags, knowledge, baited: baitedBy(target, roller) };
	const { modifiers, threat, error, cap, effects, rangeNotes } = rollRules(target, "against", context, { scope: "against", rules: held });
	return { modifiers, threat, error, cap, effects, rangeNotes };
}

/** The flag on a Con Artist keeping whom Bait and Switch has baited, and in which scene (p70; M104). */
export const BAITED_FLAG = "baited";

/**
 * Whether a Con Artist has baited a character this scene (Bait and Switch, p70; module/actions/class-options.js): that
 * character's attacks and checks against them take −2. Only a holder of the penalty keeps anyone.
 * @param {Actor|null|undefined} holder
 * @param {string|null|undefined} uuid The other character's.
 * @returns {boolean}
 */
export function baitedBy(holder, uuid) {
	if (!uuid || !holder?.system?.featEffects?.baitPenalty) return false;
	return isBaited(holder.getFlag?.(SYSTEM_ID, BAITED_FLAG), epochs().scene, uuid);
}

/**
 * Whether a combat under way is in its surprise round or its first standard round, which follows an opening surprise
 * round (Shoot First, p71; F-311).
 * @returns {boolean}
 */
export const firstRound = () => {
	const combat = game.combat;
	if (!combat?.started) return false;
	return openingRound({ round: combat.round, surprise: Boolean(combat.isSurpriseRound), firstStandard: combat.firstStandardRound ?? 1 });
};

/**
 * The weapons a character holds ready, for the `armed` condition (module/rules/feat-rules.js armedWith): drawn, never
 * held in the hands, or always readied by a feat (Knife Basics, Steel Rain, p181, p184), each saying whether it's
 * improvised (Table 5.12).
 * @param {Actor} actor
 * @param {object[]} [rules] The actor's rules (actorRules).
 * @returns {object[]}
 */
export function armedOf(actor, rules = actor ? actorRules(actor) : []) {
	return armedWith(actor?.items?.filter((item) => item.type === "weapon") ?? [], { rules, improvised: isImprovised });
}

/**
 * Whether a weapon item is marked improvised (Table 5.12).
 * @param {Item} item
 * @returns {boolean}
 */
export const isImprovised = (item) => Boolean(item.flags?.[SYSTEM_ID]?.improvised);

/**
 * An agent's class skills by class, as their latest level in each class has them (module/rules/agent.js levels): the
 * class's own and those its abilities add. None for a character without levels.
 * @param {Actor} actor
 * @returns {Record<string, string[]>}
 */
function classSkillsOf(actor) {
	const byClass = {};
	for (const row of actor?.system?.levels ?? []) {
		const name = actor.items?.get(row.classId)?.name;
		if (name && Array.isArray(row.classSkills)) byClass[name.toLowerCase()] = row.classSkills;
	}
	return byClass;
}

/**
 * What every roll's rules may read about the roller and the moment.
 * @param {Actor} actor
 * @param {object} [options]
 * @param {object[]} [options.rules] The actor's rules, when the roll has already read them (actorRules).
 * @returns {object}
 */
export function rollerContext(actor, { rules = actorRules(actor) } = {}) {
	return {
		statuses: [...(actor?.statuses ?? [])],
		stance: currentStance(actor, rules)?.key ?? "",
		marks: activeMarks(actor),
		feats: workingFeatNames(actor),
		armor: actor?.system?.combat?.armorType || "none",
		armed: armedOf(actor, rules),
		// The vehicle or mount the character drives, or null (Death Ride, Lane Dancer, p194).
		driving: drivingOf(actor),
		// The terrain, light and numerical advantage the map shows, as far as the GC lets it (module/actions/map-reading.js).
		...(rulesReadMap(rules) ? mapContext(actor) : {}),
		combat: Boolean(game.combat?.started),
		// The round a Tactician made their critical moment counts the other way (Seize the Moment, p84; M107).
		dramatic: dramaticScene(),
		// Each class's class skills for the character at their latest level in it, by the class's name in lower case, which a
		// rule's `classSkillOf` reads (Crusade's Advocate class skills, By Any Means' among them, p32–33; F-259).
		classSkills: classSkillsOf(actor),
		// The character's fields of expertise, which a rule's `field` condition reads with the check's skill and focus
		// (Field of Expertise, p86; M98). None for a character without one.
		fields: [...(actor?.system?.featEffects?.expertField ?? [])],
		// Using one of their cover identities, an alternate identity among them (Superior Documentation, p211; M111).
		coverIdentity: coverIdentityInUse(actor),
		// The guns they fired this round, which an integral suppressor's `against` rule reads (p303; M119).
		fired: shotsThisRound(actor),
		// An opponent they dropped this round, not yet spent on Stare Down's free Threaten (p68; M151): unknown out of a fight.
		dropped: droppedOf(actor),
		// The round's movement so far, "none", "half" (Standard Moves), "full" (a Run) or "withdraw", unknown out of a fight
		// (Mobile Defense, Mobile Offense, p177; F-141).
		roundMove: roundMoveOf(actor),
		// A Transporter's cargo within 15 ft. on the map (You Better Think Again, p85; F-127).
		cargoNear: cargoNearOf(actor)
	};
}

/**
 * The movement a character's combatant has taken this round (module/rules/areas.js moveKind), unknown outside a
 * started fight.
 * @param {Actor|null|undefined} actor
 * @returns {string|undefined}
 */
function roundMoveOf(actor) {
	const combatant = actor ? combatantOf(actor) : null;
	return combatant?.combat?.started ? roundMoveFact(combatant.system) : undefined;
}

/**
 * Whether a character dropped an opponent this round and hasn't spent it on Stare Down (p68; M151), unknown outside a
 * started fight.
 * @param {Actor|null|undefined} actor
 * @returns {boolean|undefined}
 */
function droppedOf(actor) {
	const combatant = actor ? combatantOf(actor) : null;
	return droppedThisRound(combatant?.system, combatant?.combat?.started ? combatant.combat.round : null);
}

/**
 * The shots a character fired this round, each {item, subsonic}, from their weapons' last shots (M119).
 * @param {Actor|null|undefined} actor
 * @returns {{item: string, subsonic: boolean}[]}
 */
export function shotsThisRound(actor) {
	const now = shotClock(actor);
	return (actor?.items ?? []).filter((item) => item.type === "weapon" && firedThisRound(item.flags?.[SYSTEM_ID]?.[LAST_FIRED_FLAG], now))
		.map((item) => ({ item: item.id, subsonic: Boolean(item.flags[SYSTEM_ID][LAST_FIRED_FLAG].subsonic) }));
}

/**
 * Whether a character is using one of their cover identities (p211; M111): the item IN_CHARACTER_FLAG names is a cover
 * identity they own that isn't blown (module/actions/identities.js).
 * @param {Actor|null|undefined} actor
 * @returns {boolean}
 */
export function coverIdentityInUse(actor) {
	const id = actor?.getFlag?.(SYSTEM_ID, IN_CHARACTER_FLAG);
	const item = id ? actor.items?.get?.(id) : null;
	return Boolean(item && item.system?.pickKind === "coverIdentity" && !item.flags?.[SYSTEM_ID]?.[BLOWN_FLAG]);
}

/**
 * Give back the uses a deleted card spent, on the client of whoever deleted it.
 * @param {ChatMessage} message
 * @param {object} _options
 * @param {string} userId
 */
async function onCardDeleted(message, _options, userId) {
	if (userId !== game.user.id) return;
	const state = message.flags?.[SYSTEM_ID]?.check;
	if (!state?.ruleUses?.length) return;
	const actor = fromUuidSync(state.actor ?? "");
	if (actor) await refundRuleUses(actor, state.ruleUses);
}

/** Called during init. */
export function registerFeatRules() {
	Hooks.on("deleteChatMessage", onCardDeleted);
	// Flat-footed or helpless drops a character back to their normal stance (p178).
	Hooks.on("createActiveEffect", (effect, _options, userId) => onStatusGained(effect, userId));
	registerCardControls(reactionControls);
	registerSaveConsequence("featCondition", resolveFeatCondition);
	onHitLanded(adrenalineDie);
	// A mark runs out with its period, so the characters holding one are worked out again as a period ends.
	Hooks.on(PERIOD_HOOK, rederiveMarked);
	Hooks.on("updateCombat", (_combat, changed) => {
		if ("round" in changed || "started" in changed) rederiveMarked();
	});
	Hooks.on("deleteCombat", rederiveMarked);
}

/** Work out again the characters holding marks (a rage's raised attributes), on this client. */
function rederiveMarked() {
	rederiveActors(actorsInPlay().filter((actor) => (actor.system?.marks?.length ?? 0) > 0));
}

/**
 * The update that brings an owned feat or class up to its compendium entry's
 * rules, or null if it's current: a feat takes the entry's grants and rules,
 * a class each ability's, matched by key. The choices made on the copy
 * (a feat's option and pick, a class's picks) stay. Gear takes its entry's
 * rules and the marks its table prints (GEAR_MARK_FIELDS).
 * @param {Item} item
 * @param {object} source The compendium entry's data.
 * @returns {object|null}
 */
export function rulesUpdate(item, source) {
	const theirs = source.system?.rulesVersion ?? 0;
	if (!theirs || theirs <= (item.system.rulesVersion ?? 0)) return null;
	// A Talent or Specialty takes its rules, and its grants with the choices made on the copy kept.
	if (ORIGIN_TYPES.includes(item.type)) {
		return {
			...Object.fromEntries(ORIGIN_RULE_FIELDS.map((key) => [`system.${key}`, foundry.utils.deepClone(source.system[key])])),
			"system.grants": keepGrantChoices(item.system.toObject().grants, source.system.grants)
		};
	}
	// A feat takes its grants and rules, gear its rules (module/rules/gear-rules.js).
	const gear = GEAR_TYPES.includes(item.type);
	const fields = item.type === "feat" ? FEAT_RULE_FIELDS : gear ? GEAR_RULE_FIELDS : null;
	if (fields) {
		const update = Object.fromEntries(fields.map((key) => [`system.${key}`, foundry.utils.deepClone(source.system[key])]));
		// A feat's grants keep the choices made on the copy, such as which tied attribute Candidate raises (p210).
		if (item.type === "feat") update["system.grants"] = keepGrantChoices(item.system.toObject().grants, source.system.grants);
		// Gear takes the marks its table prints too, where its type has them: armor's trauma plates, and what only
		// Reputation or Net Worth buys (p227, p235; M120).
		if (gear) for (const key of GEAR_MARK_FIELDS) if (key in source.system) update[`system.${key}`] = Boolean(source.system[key]);
		return update;
	}
	const byKey = new Map((source.system.abilities ?? []).map((ability) => [abilityKey(ability.name), ability]));
	const abilities = item.system.toObject().abilities.map((ability) => {
		const match = byKey.get(abilityKey(ability.name));
		return match ? { ...ability, ...Object.fromEntries(ABILITY_RULE_FIELDS.map((key) => [key, foundry.utils.deepClone(match[key])])) } : ability;
	});
	return { "system.abilities": abilities, "system.rulesVersion": theirs };
}

/**
 * Bring every world actor's feats, classes, origins and gear up to the compendium's rules,
 * once the world is ready. Owned copies are taken from the compendium, so
 * they'd otherwise keep the data they had when they were dropped. GM only.
 */
export async function syncRules() {
	if (!game.user.isGM || game.user !== game.users.activeGM) return;
	// The compendium's versions from its index, so only the entries a copy lags behind are loaded.
	const entries = new Map();
	// Copies with no link back are found by name: sample NPCs imported before the npcs pack linked its items to their
	// sources (scripts/parse/npcs.js) carry none, for their feats, Specialty and Talent. Agents' Talents and Specialties
	// are matched by name too; an agent's own unlinked feats are left alone. A copy that points anywhere else, such as
	// a homebrew world item of the same name dropped on the actor, is the GC's own and is never matched.
	const byName = new Map();
	const packs = RULE_PACKS.map((name) => game.packs.get(packId(name))).filter(Boolean);
	const indexes = await Promise.all(packs.map((pack) => pack.getIndex({ fields: ["system.rulesVersion"] })));
	packs.forEach((pack, at) => {
		for (const entry of indexes[at]) {
			entries.set(entry.uuid, { pack, entry });
			if (ORIGIN_TYPES.includes(entry.type) || entry.type === "feat") byName.set(`${entry.type}:${entry.name.toLowerCase()}`, entry.uuid);
		}
	});
	const unlinked = (item) => !item._stats?.compendiumSource && !item._stats?.duplicateSource
		&& (ORIGIN_TYPES.includes(item.type) || (item.type === "feat" && item.parent?.type === "npc"));
	const sourceOf = (item) => (entries.has(item._stats?.compendiumSource ?? "") ? item._stats.compendiumSource
		: unlinked(item) ? byName.get(`${item.type}:${item.name.toLowerCase()}`) ?? "" : "");
	const behind = (item) => ["feat", "class", ...ORIGIN_TYPES, ...GEAR_TYPES].includes(item.type)
		&& (entries.get(sourceOf(item))?.entry.system?.rulesVersion ?? 0) > (item.system.rulesVersion ?? 0);
	const items = game.actors.contents.flatMap((actor) => actor.items.filter(behind));
	if (!items.length) return;
	const wanted = new Map();
	for (const item of items) {
		const { pack, entry } = entries.get(sourceOf(item));
		wanted.set(pack, (wanted.get(pack) ?? new Set()).add(entry._id));
	}
	const sources = new Map();
	const loaded = await Promise.all([...wanted].map(([pack, ids]) => pack.getDocuments({ _id__in: [...ids] })));
	for (const doc of loaded.flat()) sources.set(doc.uuid, doc.toObject());
	const updates = new Map();
	for (const item of items) {
		const update = rulesUpdate(item, sources.get(sourceOf(item)) ?? {});
		if (update) updates.set(item.parent, [...(updates.get(item.parent) ?? []), { _id: item.id, ...update }]);
	}
	await Promise.all([...updates].map(([actor, changes]) => actor.updateEmbeddedDocuments("Item", changes)));
	const changed = [...updates.values()].reduce((sum, changes) => sum + changes.length, 0);
	if (changed) console.info(`${SYSTEM_ID} | brought ${changed} feats, classes, origins and gear up to the compendium's rules`);
}

/* -------------------------------------------- */
/*  Stances (p178)                               */
/* -------------------------------------------- */

/**
 * The stance rule a character is in, if any.
 * @param {Actor|null} actor
 * @param {object[]} [rules] The actor's rules, when already read (actorRules).
 * @returns {object|null}
 */
export function currentStance(actor, rules = null) {
	const ref = actor?.system?.stance;
	return ref ? (rules ?? actorRules(actor)).find((rule) => rule.kind === "stance" && rule.ref === ref) ?? null : null;
}

/**
 * Enter a feat's stance, leaving any other (p178): a half action in combat.
 * @param {Actor} actor
 * @param {string} ref The stance rule's ref.
 */
export async function enterStance(actor, ref) {
	const stance = actorRules(actor).find((rule) => rule.kind === "stance" && rule.ref === ref);
	if (!stance || !actor.isOwner) return;
	await actor.update({ "system.stance": ref });
	const { takeAction } = await import("./combat-actions.js");
	await takeAction(actor, "half");
	// What entering it gives at once, such as Power Stance's Strength on the count (p180).
	const { stanceEntered } = await import("./stance-moves.js");
	await stanceEntered(actor, stance);
	await postNote(actor, t("spycraft.featRules.enteredStance", { name: actor.name, stance: stance.text }));
}

/**
 * The buttons a sheet shows for some of a character's rules: a stance's, to take or leave it, and an action's,
 * with its uses left (p178). A button shows the rule's short `label` when it has one, and its full text on hover.
 * @param {Actor} actor
 * @param {object[]} rules
 * @returns {{action: string, ref: string, label: string, hint: string, icon: string, active?: boolean, uses?: string, disabled?: boolean,
 *   same?: string, left?: number, max?: number}[]}
 */
export function ruleButtons(actor, rules) {
	const left = usesLeftFor(actor);
	const periodLeft = usesLeftFor(actor, { period: true });
	// Bonus dice named as the agent will get them, a step larger with Fortune Favors the Bold (Fortunate, p191; F-132).
	const gain = (rule) => (actor.type === "agent" && rule.bonusDice?.die ? gainFor(actor, { die: rule.bonusDice.die, count: 1 }) : null);
	const words = (rule) => {
		const label = rule.label || rule.text;
		const hint = rule.label ? rule.text : rule.name;
		const gained = gain(rule);
		return gained ? { label: gainedDieWords(label, rule.bonusDice.die, gained), hint: gainedDieWords(hint, rule.bonusDice.die, gained) } : { label, hint };
	};
	return [
		...rules.filter((rule) => rule.kind === "stance").map((rule) => ({
			action: "featStance", ref: rule.ref, ...words(rule), icon: "fa-solid fa-person-rays", active: actor.system.stance === rule.ref
		})),
		// One that ends a status shows only while it's held (calming a rage, ending a Mental Leap; M73), and a free-action
		// grapple trick only while the character holds someone (Sleeper Hold, p187; F-175).
		...rules.filter((rule) => rule.kind === "action" && (!rule.ends || actor.statuses?.has(rule.ends)) && (!rule.grappleTrick || holdsSomeone(actor)))
			.map((rule) => Object.defineProperty({
			action: "featAction", ref: rule.ref, ...words(rule), icon: "fa-solid fa-bolt",
			// The period's uses, while one spent this round alone holds it back (Contempt's once a round, p176; M74).
			uses: rule.uses ? `${periodLeft(rule)}/${rule.uses.max}` : "", disabled: rule.uses ? left(rule) <= 0 : false,
			// What it keeps on the character, beside its uses (Safe House's safe houses held, p211; F-169).
			held: heldBy(actor, rule),
			// Its count as numbers, for two sources' copies to add up.
			...(rule.uses ? { left: periodLeft(rule), max: rule.uses.max } : {})
		}, "same", {
			// What makes it the same action as another source's, for the Field tab to show once (Witty's and Playboy's
			// charm, p23, p26; module/rules/action-groups.js). Worked out only when read, as only that tab does; not
			// enumerable, so a copy of the button or a redraw's comparison of it doesn't work it out.
			get: () => sameActionKey(rule)
		})),
		// A trick that moves before its attack moves first, then opens the attack (Leap, Spear Charge, p181, p189; M69).
		...rules.filter((rule) => rule.kind === "trick" && rule.moveFirst).map((rule) => ({
			action: "featMove", ref: rule.ref, ...words(rule), icon: "fa-solid fa-person-running"
		}))
	];
}

/**
 * What an action keeps on the character, as its part says (ActionPart's `held`), or null.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {{text: string, hint: string}|null}
 */
function heldBy(actor, rule) {
	const part = ACTION_PARTS.find((entry) => entry.held && (entry.applies ?? ((r) => Boolean(r[entry.field])))(rule));
	return part?.held(actor, rule) ?? null;
}

/**
 * Whether a character holds anyone in a grapple, by their grapple record (module/actions/grapple.js).
 * @param {Actor} actor
 * @returns {boolean}
 */
const holdsSomeone = (actor) => grappleRecord(actor?.getFlag?.(SYSTEM_ID, GRAPPLE_RECORD_FLAG)).holding.length > 0;

/**
 * Drop back to the normal stance.
 * @param {Actor} actor
 * @param {object} [options]
 * @param {boolean} [options.quiet=false]
 */
export async function leaveStance(actor, { quiet = false } = {}) {
	const stance = currentStance(actor);
	if (!actor?.isOwner || !actor.system.stance) return;
	await actor.update({ "system.stance": "" });
	if (!quiet && stance) await postNote(actor, t("spycraft.featRules.leftStance", { name: actor.name, stance: stance.text }));
}

/**
 * Some statuses end a stance: helpless, prone and sprawled, or the stance's own
 * `endsOn` (p178, p185, p190). Runs on the client of whoever added the status.
 * @param {ActiveEffect} effect
 * @param {string} userId
 */
async function onStatusGained(effect, userId) {
	const actor = effect.parent;
	if (userId !== game.user.id || !(actor instanceof Actor) || !actor.system?.stance) return;
	const { stanceEnds } = await import("../rules/stance-moves.js");
	const ending = stanceEnds(currentStance(actor));
	if ([...(effect.statuses ?? [])].some((id) => ending.includes(id))) await leaveStance(actor);
}

/* -------------------------------------------- */
/*  Actions and marks                            */
/* -------------------------------------------- */

/**
 * The marks a character holds now: those set in the period that's still current.
 * @param {Actor|null} actor
 * @returns {string[]}
 */
export const activeMarks = (actor) => marksInForce(actor?.system?.marks, epochs());

/**
 * The names of the feats a character holds that work: an agent's lapsed feats (p173) are left out, as deriveAgent
 * (module/rules/agent.js) works them out. An NPC's feats all work.
 * @param {Actor} actor
 * @returns {string[]}
 */
export function workingFeatNames(actor) {
	return actor?.system?.workingFeats ?? actor?.items?.filter((item) => item.type === "feat").map((item) => item.name) ?? [];
}

/**
 * Take a feat's or class ability's action (module/rules/feat-rules.js): spend
 * its use and its time, then set its status for its rounds, or its mark for
 * the period, and post what it does.
 * @param {Actor} actor
 * @param {string} ref The action rule's ref.
 * @returns {Promise<boolean>}
 */
export async function useFeatAction(actor, ref) {
	const rule = actorRules(actor).find((entry) => entry.kind === "action" && entry.ref === ref);
	if (!rule || !actor.isOwner) return false;
	if (rule.uses && usesLeftFor(actor)(rule) <= 0) {
		ui.notifications.warn(t("spycraft.featRules.noUses", { name: rule.text }));
		return false;
	}
	// Its circumstances, when they're known to fail: a 2-to-1 advantage the map doesn't show (Fire-Team Supremacy,
	// p176), a handgun not in hand (Trigger-Happy, p85). What can't be told is the player's to judge.
	// The targeted character counts too: Contempt's final attack is on a standard character (p176; M74).
	const aimed = targetedActor();
	const actionContext = { ...rollerContext(actor), ...(aimed && aimed !== actor ? { target: targetContext(aimed, actor) } : {}) };
	if (rule.when && matchWhen(rule.when, actionContext) === false) {
		ui.notifications.warn(t("spycraft.featRules.notNow", { name: rule.name, text: rule.text }));
		return false;
	}
	// Only in the Intel Phase: Custom 'Ware's loading, Field Test's picks (p37, p77; M93).
	if (rule.intelPhase) {
		const { inIntelPhase } = await import("./campaign.js");
		if (!inIntelPhase()) {
			// The name alone: the rule's words say "In the Intel Phase" again (F-285).
			ui.notifications.warn(t("spycraft.featRules.intelOnly", { name: rule.name }));
			return false;
		}
	}
	// What the rule's own fields do (ACTION_PARTS), asked first, so a refusal spends nothing.
	const parts = [];
	for (const applied of ACTION_PARTS.filter((entry) => (entry.applies ?? ((r) => Boolean(r[entry.field])))(rule))) {
		// With nothing targeted, a part that acts on the target may act on a character the GC has no actor for instead.
		const part = !aimed && applied.untargeted && (applied.untargeted.applies?.(rule) ?? true) ? untargetedPart(applied) : applied;
		const state = part.prepare ? await part.prepare(actor, rule) : true;
		if (state === false) return false;
		parts.push({ part, state });
	}
	// An amount the player picks, such as Combat Expertise's penalty (p174), up to the action's limit: asked first, so closing
	// the prompt spends nothing.
	let value = 0;
	if (rule.input) {
		const max = Math.max(0, Number(rule.input.max) || 0);
		// A part may say where the amount starts, such as the cover Superior Cover reads (p177; M89); else the most.
		const start = parts.map(({ state }) => state?.inputValue).find((entry) => Number.isFinite(entry));
		const { askNumber } = await import("./check.js");
		const picked = await askNumber({
			title: rule.text, label: `${rule.input.text ?? rule.text} (0–${max})`,
			value: Math.max(0, Math.min(max, start ?? max)), min: 0, max,
			icon: "fa-solid fa-bolt", ok: { label: t("spycraft.featRules.take"), icon: "fa-solid fa-check" }
		});
		if (picked === null) return false;
		value = Math.max(0, Math.min(max, Math.trunc(picked)));
		// An amount the action needs some of: Superior Cover needs cover to hunker behind (p177).
		if (value < (Number(rule.input.min) || 0)) {
			ui.notifications.warn(t("spycraft.featRules.notNow", { name: rule.name, text: rule.text }));
			return false;
		}
	}
	// Action dice the action costs (Trigger-Happy's 1, p85), then what its parts cost (War Chest's dice, p79), paid
	// before its use is spent; a payment that fails gives back those made before it.
	const dice = Math.max(0, Number(rule.dice) || 0);
	const paid = [];
	const refundPaid = async () => {
		for (const { part, state } of paid.reverse()) await part.refund?.(actor, rule, state);
		if (dice) {
			const { refundRollerDice } = await import("./action-dice.js");
			await refundRollerDice(actor, dice);
		}
	};
	if (dice) {
		const { spendRollerDice } = await import("./action-dice.js");
		if ((await spendRollerDice(actor, dice)) === false) return false;
	}
	for (const entry of parts.filter(({ part }) => part.pay)) {
		if ((await entry.part.pay(actor, rule, entry.state)) === false) {
			await refundPaid();
			return false;
		}
		paid.push(entry);
	}
	// A part that spends the use itself does so where it's checked (a conflict move, on the GC's client; M157).
	const spent = parts.some(({ part }) => part.spendsUse) ? [] : await spendRuleUses(actor, [rule]);
	// A part may make the action a final attack in place of its extra half action (Tempo's Surge of Speed, p83; M74).
	const asFinal = Boolean(rule.finalAttack) || parts.some(({ state }) => state?.finalAttack);
	// Its mark goes on first, so a penalty it carries counts on its own final attack too (Darting Weapon's −2, p180; M74).
	const marksBefore = actor.system.marks ?? [];
	if (rule.mark) {
		const now = epochs();
		// 1 full round lasts the combat until the character's count comes round in a later round, which ends it (M74).
		const fullRound = rule.duration === "fullRound";
		const wanted = fullRound ? "combat" : rule.duration === "scene" || rule.duration === "combat" || rule.duration === "session" ? rule.duration : "round";
		// Outside a fight, what lasts a combat or a round lasts the scene.
		const per = now[wanted] ? wanted : "scene";
		const round = fullRound && per === "combat" ? game.combat.round : null;
		const marks = marksBefore.filter((mark) => mark.key !== rule.mark && markInForce(mark, now));
		await actor.update({ "system.marks": [...marks, { key: rule.mark, ref, per, until: now[per], value, round }] });
	}
	// A final attack the action gives (Fire-Team Supremacy, Mobile Offense, p176–177): the attack dialog opens for it
	// before the action does anything else, and closing it gives back the use, what was paid and the mark.
	if (asFinal) {
		const weapon = await finalWeapon(actor, rule);
		// The rule's key goes with it, so what the rule says of its own final attack is known (Opportunist's half damage,
		// p177; M151).
		const message = weapon === false ? null : await featFinalAttack(actor, { weapon, finalRule: rule.key ?? "" });
		if (!message) {
			await refundRuleUses(actor, spent);
			await refundPaid();
			if (rule.mark) await actor.update({ "system.marks": marksBefore });
			return false;
		}
	}
	if (rule.time && rule.time !== "free") {
		const { takeAction } = await import("./combat-actions.js");
		await takeAction(actor, rule.time);
	}
	// An extra half action this round, such as Surge of Speed's (p177), unless it was spent on a final attack. It's added
	// to the round's budget, so one taken before anything was spent isn't lost (F-241).
	if (rule.extraHalf && !(asFinal && !rule.finalAttack)) {
		const { combatantOf } = await import("./initiative.js");
		const combatant = combatantOf(actor);
		if (combatant?.combat?.started && combatant.isOwner) await combatant.update({ "system.extraHalves": (combatant.system.extraHalves ?? 0) + 1 });
	}
	// What follows the status when it ends, however it ends: a rage's exhaustion (p185; module/actions/endurance.js).
	if (rule.status) await setRuleStatus(actor, rule);
	// Parts that post cards of their own (a hint, a free pick) stand in for the "used" note, and go first.
	const posts = ({ part }) => Boolean(part.posts);
	const posting = parts.filter(posts);
	if (!posting.length && !asFinal) await postNote(actor, t("spycraft.featRules.usedAction", { name: actor.name, action: rule.text }));
	for (const { part, state } of [...posting, ...parts.filter((entry) => !posts(entry))]) {
		const result = await part.run(actor, rule, state);
		// A part whose dialog was closed with nothing made gives everything back (Nimble's Acrobatics check, p79; F-254).
		if (part.undoneOnClose && !result) {
			await refundRuleUses(actor, spent);
			await refundPaid();
			return false;
		}
	}
	return true;
}

/**
 * Set an action's status for its rounds, with what follows it (a rage's exhaustion, p185). One held already that a second
 * time turns worse brings the worse one for the new rounds: a character enraged a second time is frenzied (p343;
 * F-272). The status held lasts at least as long, so the worse one never outlasts what it stands on, and what follows
 * it still counts from when it began.
 * @param {Actor} actor
 * @param {object} rule
 */
async function setRuleStatus(actor, rule) {
	const worse = gainCondition(ownStatuses(actor), rule.status).add.filter((id) => id !== rule.status);
	const rounds = rule.rounds ? (await new Roll(String(rule.rounds)).evaluate()).total : 0;
	const options = { ...(rounds ? { rounds } : {}), prompter: actor };
	await addStatus(actor, rule.status, { ...options, flags: rule.after ? { after: rule.after } : null });
	if (!worse.length) return;
	const added = await addStatuses(actor, worse, options);
	if (added.length) {
		await postNote(actor, t("spycraft.endurance.worsened", {
			name: actor.name, status: t(`spycraft.conditions.${rule.status}`), worse: added.map((id) => t(`spycraft.conditions.${id}`)).join(", ")
		}));
	}
}

/**
 * Open the attack dialog for a final attack a feat or ability gives (p331), with its target picked already: an action's,
 * a reaction's, a maneuver's follow-up or a note's button.
 * @param {Actor} actor
 * @param {object} [options]
 * @param {string|null} [options.weapon] The weapon's id (finalWeapon); null leaves it to the dialog.
 * @param {{penalty: number, penaltyName: string}|null} [options.penalty] A penalty on it (a critical Trip's −4, p363).
 * @param {string} [options.finalRule=""] The key of the action rule whose button opened it, "" for any other (M151):
 *   a rule bound to it reads it (`finalRule`, Opportunist's half damage, p177).
 * @param {boolean} [options.club=false] A shotgun clubs with it, as the attack it answers did (p179, p185).
 * @returns {Promise<ChatMessage|null>} The attack card, or null when the dialog was closed.
 */
export async function featFinalAttack(actor, { weapon = null, penalty = null, finalRule = "", club = false } = {}) {
	const { rollAttack } = await import("./attack.js");
	return rollAttack(actor, { weapon, preset: { action: "finalAttack", finalFrom: "feat", finalRule, ...penalty, ...(club ? { club: true } : {}) } });
}

/**
 * The weapon a final attack from an action is made with: a ready one that meets the rule's `armed` condition (a
 * handgun for Trigger-Happy, p85), asked when there's more than one, or unarmed when the rule allows it and none is ready.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<string|null|false>} The weapon's id, null unarmed, false when the player closed the choice.
 */
export async function finalWeapon(actor, rule) {
	const { finalChoices, offHandWeapons } = await import("../rules/strikes.js");
	let ready = armedOf(actor)
		.filter((weapon) => !rule.when?.armed || matchWhen({ armed: rule.when.armed }, { armed: [weapon] }) === true);
	let unarmed = !rule.when?.armed;
	// The weapons the action names (Darting Weapon's melee or hurled, Two-Hit Combo's unarmed, p180, p190; M74).
	if (rule.finalKinds) ({ weapons: ready, unarmed } = finalChoices(ready, rule.finalKinds));
	// Two-Weapon Basics: whichever of two 1-handed weapons was attacked with less this round (p178).
	if (rule.otherWeapon) {
		const { combatantOf } = await import("./initiative.js");
		ready = offHandWeapons(ready, combatantOf(actor)?.system.weaponAttacks ?? []);
		unarmed = false;
		if (!ready.length) {
			warn("spycraft.strikes.twoWeapons", { name: actor.name });
			return false;
		}
	}
	const choices = [...ready.map((weapon) => ({ value: weapon.id, label: weapon.name })),
		...(unarmed ? [{ value: "", label: t("spycraft.attack.unarmed") }] : [])];
	if (!choices.length && rule.finalKinds) {
		warn("spycraft.strikes.noFinalWeapon", { name: actor.name, action: rule.text });
		return false;
	}
	if (choices.length <= 1) return choices[0]?.value || null;
	const { chooseOption } = await import("./check.js");
	const picked = await chooseOption({ title: ruleTitle(rule), label: t("spycraft.featRules.finalWeapon"), options: choices, hint: rule.text });
	return picked === null || picked === undefined ? false : picked || null;
}

/**
 * What one of an action rule's fields does beyond spending its use and time (module/actions/origin-rules.js,
 * module/actions/disposition.js). Parts prepare in the order they were registered, before anything is spent.
 * @typedef {object} ActionPart
 * @property {string} field The rule field that brings it in.
 * @property {(rule: object) => boolean} [applies] Whether the rule has it; by default, whether `rule[field]` is set.
 * @property {(actor: Actor, rule: object) => unknown} [prepare] Its state for `run`, or false to refuse the action. It
 *   spends nothing, so a later refusal costs nothing. Without one, the state is true.
 * @property {(actor: Actor, rule: object, state: unknown) => Promise<unknown>} [pay] What it costs, once every part has
 *   prepared; false refuses the action, and what was paid before is refunded.
 * @property {(actor: Actor, rule: object, state: unknown) => Promise<unknown>} [refund] Gives back what `pay` spent,
 *   when a later payment fails or a final attack is closed.
 * @property {(actor: Actor, rule: object, state: unknown) => Promise<unknown>} run Once the action is taken.
 * @property {boolean} [posts] It posts a card of its own, in place of the "used" note.
 * @property {boolean} [spendsUse] It spends the rule's use itself, so useFeatAction doesn't.
 * @property {boolean} [undoneOnClose] Its `run` opens a dialog, and nothing it gives back (closed) gives back the use and
 *   what was paid (Nimble's Acrobatics check, p79; F-254). Only a posting part with no status or mark to undo.
 * @property {UntargetedPart} [untargeted] What it does with nothing targeted, when it acts on the targeted character.
 * @property {(actor: Actor, rule: object) => ({text: string, hint: string}|null)} [held] What the action keeps on the
 *   character, said beside its uses on the sheets (ruleButtons): Safe House's safe houses held this mission (F-169).
 */

/**
 * What an action part does with nothing targeted: the character may be one the GC has no actor for, such as one made up
 * on the spot, so the player names them (askWhom) and a note tells the GC what to apply. Its `prepare` and `run` stand in
 * for the part's, and its note for the "used" one.
 * @typedef {object} UntargetedPart
 * @property {(rule: object) => boolean} [applies] Whether the rule acts on the target; by default, it does.
 * @property {(actor: Actor, rule: object) => unknown} prepare As ActionPart's, spending nothing.
 * @property {(actor: Actor, rule: object, state: unknown) => Promise<unknown>} run As ActionPart's; it posts the note.
 */

/**
 * A part as it acts with nothing targeted: what it pays and refunds stays its own.
 * @param {ActionPart} part
 * @returns {ActionPart}
 */
const untargetedPart = (part) => ({ ...part, prepare: part.untargeted.prepare, run: part.untargeted.run, posts: true });

/** @type {ActionPart[]} */
const ACTION_PARTS = [];

/**
 * Add what an action rule's field does (ActionPart). Called during init.
 * @param {ActionPart} part
 */
export function registerActionPart(part) {
	ACTION_PARTS.push(part);
}

/* -------------------------------------------- */
/*  Hits and reactions                            */
/* -------------------------------------------- */

/** Knock Out's 1d4 minutes, at 10 rounds a minute (p187). */
const KNOCK_OUT_ROUNDS = "1d4 * 10";

/**
 * Whether a Knock Out's hit knocks the target out (p187): a standard character dealt more than their Con score.
 * @param {Actor} target
 * @param {number} damage
 * @returns {boolean}
 */
const knockedOut = (target, damage) => target.system.damageKind === "standard" && damage > (target.system.attributes?.con?.value ?? Infinity);

/**
 * What a hit's onHit rules do to the target before its saves, in order. Each part runs for every rule it `applies` to,
 * or for the first alone when `once`.
 * @type {{applies: (rule: object) => boolean, once?: boolean, run: (target: Actor, entry: object, damage: number, attacker: string) => Promise<void>}[]}
 */
const HIT_PARTS = [
	// Statuses a hit gives outright, such as a Coup de Grace's knockout (p358).
	// Its rounds run to the attacker's count (p348).
	{ applies: (rule) => Boolean(rule.status), run: (target, entry, _damage, attacker) => addStatusFor(target, entry.status, entry.rounds, null, { prompter: attacker || null }) },
	// A Cheap Shot's weakness (p357).
	{
		applies: (rule) => Boolean(rule.cheapShot),
		run: async (target, entry) => (await import("./cheap-shot.js")).landCheapShot(target, entry.cheapShot, entry.attacker, {
			doubled: Boolean(entry.doubled), crippling: Boolean(entry.crippling), repeat: Boolean(entry.repeat)
		})
	},
	// An Atemi's temporary point off Str, Dex or Wis until the scene ends (p190).
	// Named for the attacker whose pick it is, from the hit's own attacker where the rule doesn't carry one (F-165).
	{
		applies: (rule) => Boolean(rule.attributeHit),
		run: async (target, entry, _damage, attacker) => {
			const hitter = attacker ? fromUuidSync(attacker) : null;
			const named = entry.attacker || (hitter ? shownName(hitter) : "");
			return (await import("./hit-triggers.js")).attributeHit(target, { ...entry, attacker: named });
		}
	},
	// Knock Out: more damage than a standard character's Constitution knocks them out for 1d4 minutes (p187).
	{
		applies: (rule) => Boolean(rule.knockOut), once: true,
		run: async (target, entry, damage, attacker) => {
			if (!knockedOut(target, damage)) return;
			await addStatusFor(target, "unconscious", KNOCK_OUT_ROUNDS, null, { prompter: attacker || null });
			await postNote(target, t("spycraft.featRules.knockedOut", { name: target.name }));
		}
	},
	// Brush: the target's Initiative Count drops by the damage (p191).
	{
		applies: (rule) => rule.initiativeLoss === "damage",
		run: async (target, entry, damage) => (await import("./initiative.js"))
			.setFluid(target, `brush.${foundry.utils.randomID()}`, [{ event: "other", value: -damage, label: entry.name, byOthers: true }])
	},
	// A push away from the attacker, or 1d4 subdual where it's blocked (p180, p185, p187, p190).
	{ applies: (rule) => rule.push > 0, run: async (target, entry, damage, attacker) => (await import("./stance-moves.js")).pushFromHit(target, entry, attacker) }
];

/**
 * The saves a hit forces (onHit rules), put to the target once its damage is
 * known: each a save card whose Apply button gives the condition.
 * @param {Actor} target
 * @param {object[]} onHit The attack's onHit rules, as its card keeps them.
 * @param {number} damage What the hit dealt.
 */
export async function forceHitSaves(target, onHit, damage, attacker = "") {
	if (!onHit?.length || !(damage > 0)) return;
	for (const part of HIT_PARTS) {
		const entries = onHit.filter(part.applies);
		for (const entry of part.once ? entries.slice(0, 1) : entries) await part.run(target, entry, damage, attacker);
	}
	const { rollHitSaves } = await import("./save.js");
	await rollHitSaves(target, onHit, damage, attacker);
}

/**
 * Adrenaline Junkie (p83): losing wounds to an opponent's attack, a fall or an explosion gives 1 action die, once per
 * hit, within the rule's uses a session. The die is the scene's; the card says it goes if unspent.
 * @param {Actor} actor
 * @param {{types?: string[], attack?: boolean}} hit
 * @param {{wounds: number}} lost
 */
async function adrenalineDie(actor, hit, lost) {
	if (!(lost.wounds > 0) || !actor?.isOwner) return;
	if (!hit.attack && !(hit.types ?? []).some((type) => type === "falling" || type === "explosive")) return;
	const rule = actorRules(actor).find((entry) => entry.kind === "effect" && entry.key === "adrenalineDie"
		&& (!entry.when || matchWhen(entry.when, rollerContext(actor)) !== false));
	if (!rule || (rule.uses && usesLeftFor(actor)(rule) <= 0)) return;
	await spendRuleUses(actor, [rule]);
	const { giveRollerDice } = await import("./action-dice.js");
	await giveRollerDice(actor, 1, { lasts: "scene", source: rule.name });
	await postNote(actor, t("spycraft.featRules.adrenalineDie", { name: actor.name, rule: rule.name }));
}

/**
 * A failed save against a feat's hit: the condition it names, for its rounds if any.
 * @param {Actor} actor
 * @param {{condition: string, rounds?: string, name?: string}} consequence
 * @param {{lines: string[]}} context
 */
async function resolveFeatCondition(actor, consequence, { lines }) {
	if (!consequence.condition) return;
	const rounds = consequence.rounds ? (await new Roll(String(consequence.rounds)).evaluate()).total : undefined;
	// Its rounds run to the count of the attacker whose hit forced the save (p348; rollHitSaves names them).
	if (rounds) await addStatus(actor, consequence.condition, { rounds, prompter: consequence.prompter ?? null });
	else await gainConditionOn(actor, consequence.condition);
	lines.push(t("spycraft.damage.nowCondition", { condition: t(`spycraft.conditions.${consequence.condition}`) }));
}

/**
 * The reaction buttons an attack card offers: the attacker's (a final attack
 * after a hit, a kill…) and the target's (Combat Instincts after a miss),
 * each until it's used.
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {{action: string, icon: string, label: string, run: () => Promise<unknown>}[]}
 */
function reactionControls(message, state) {
	if (!state?.attack || !message.isContentVisible) return [];
	const outcome = cardOutcome(state);
	const used = new Set(state.attack.reactionsUsed ?? []);
	const controls = [];
	const offer = (actor, side) => {
		if (!actor?.isOwner) return;
		const left = usesLeftFor(actor);
		let context = null;
		for (const rule of actorRules(actor).filter((entry) => entry.kind === "reaction" && (entry.side ?? "attacker") === side)) {
			if (used.has(rule.ref)) continue;
			// Brawling Supremacy's second unarmed hit on the target this round is read from the attacker's combatant (p187).
			// A drop the attack's damage made (Glint of Madness, p205; M138).
			const card = rule.trigger === "secondHit" ? { secondHit: isSecondHit(message) } : rule.trigger === "drop" ? { dropped: isDropCard(message) } : {};
			if (!reactionTriggered(rule, outcome, state.dc, card)) continue;
			if (rule.uses && left(rule) <= 0) continue;
			// A card from a round that's over, or a next action already taken, offers nothing (F-114, F-252).
			if (reactionLate(message, rule)) continue;
			// Its own circumstances, such as not being flat-footed (Combat Instincts, p174).
			// Whether the two stood within 5 ft., for a reaction to an adjacent attacker (Shatter Weapon, p189; M74).
			context ??= {
				...rollerContext(actor), weapon: state.attack.featWeapon, action: state.attack.action, trick: state.attack.trick, band: state.attack.band,
				target: { adjacent: state.attack.target?.adjacent }
			};
			if (matchWhen(rule.when, context) === false) continue;
			// One whose registered part says it can't change the card any more shows no button (Peculiar Dodge after a
			// threat, Misfortune on a standard character, p192; F-130).
			if (REACTIONS.find((entry) => reactionApplies(entry, rule))?.available?.(message, actor, rule) === false) continue;
			controls.push({
				action: `reaction-${controls.length}`,
				icon: "fa-solid fa-reply",
				// The name once, where the words start with it (Glint of Madness, F-098).
				label: rule.text && rule.text !== rule.name ? t("spycraft.featRules.react", { name: rule.name, text: withoutName(rule.text, rule.name) }) : rule.name,
				run: () => react(message, actor, rule)
			});
		}
	};
	offer(fromUuidSync(state.actor ?? ""), "attacker");
	offer(fromUuidSync(state.attack.target?.uuid ?? ""), "target");
	return controls;
}

/**
 * Why a reaction on an attack card can't be taken any more, as a warning's key, or "" when it can: the card was made in
 * a round of a fight that's over, or a fight that's gone, and what answers it does so at once (Snap Shot's
 * "immediately", p184; F-114); or the reaction is the attacker's next action (`next`, Strut's half action, p68) and
 * they've taken another since (F-252). A card made outside a fight keeps its reactions.
 * @param {ChatMessage} message
 * @param {object} rule
 * @returns {string}
 */
function reactionLate(message, rule) {
	const charge = message.getFlag?.(SYSTEM_ID, ATTACK_CHARGE_FLAG);
	if (!charge) return "";
	const combat = game.combats.get(charge.combat) ?? null;
	// Strut's is the attacker's next half action, whenever that comes (p68); every other answers the attack at once.
	if (rule.next) {
		const attacker = combat?.started ? combat.combatants.get(charge.combatant) : null;
		if (!attacker) return "spycraft.featRules.reactionLate";
		return nextActionOpen(charge, { round: combat.round, actions: attacker.system.actions }) ? "" : "spycraft.featRules.nextAction";
	}
	const now = combat ? { id: combat.id, round: combat.round, started: combat.started, turnOf: combat.combatant?.id ?? null } : null;
	return staleCard(charge, now) ? "spycraft.featRules.reactionLate" : "";
}

/**
 * What a reaction rule's fields do in place of the plain reaction, which marks itself used on the card, spends its use
 * and opens the attack dialog for its final attack (or, with `attack: false`, posts that it was used). Registered by
 * the feature modules: module/actions/stance-moves.js, strikes.js, chance.js, style-moves.js and hit-triggers.js.
 * The first registered whose fields the rule has runs, in spycraft.js's init order. No reaction in the packs has the
 * fields of two (validateRule keeps cleave's final attack and gainDice's none apart), so that order doesn't matter yet.
 * @typedef {object} Reaction
 * @property {string[]} fields The rule fields that bring it in.
 * @property {(rule: object) => boolean} [applies] Whether the rule has it; by default, whether any of its fields is set.
 * @property {(message: ChatMessage, actor: Actor, rule: object) => boolean} [available] Whether it can still change the
 *   card; false hides its button (F-130). Without one, it's offered whenever its trigger is.
 * @property {(message: ChatMessage, actor: Actor, rule: object, context: ReactionContext) => Promise<unknown>} run
 *   Takes the reaction. It spends nothing when the reaction can't go ahead.
 */

/**
 * @typedef {object} ReactionContext
 * @property {object|null} state The attack card's state.
 * @property {() => Promise<boolean>} commit Marks the reaction used on the card and spends its use; false, spending
 *   nothing, when the card refuses it (taken meanwhile).
 * @property {() => Promise<unknown>} finish The plain reaction: `commit`, then its final attack or the "used" note.
 */

/** @type {Reaction[]} */
const REACTIONS = [];

/**
 * Whether a registered reaction takes a rule: its `applies`, or by default whether any of its fields is set.
 * @param {Reaction} entry
 * @param {object} rule
 * @returns {boolean}
 */
const reactionApplies = (entry, rule) => (entry.applies ?? ((r) => entry.fields.some((field) => Boolean(r[field]))))(rule);

/**
 * Add what a reaction rule's fields do (Reaction). Called during init.
 * @param {Reaction} reaction
 */
export function registerReaction(reaction) {
	REACTIONS.push(reaction);
}

/**
 * Answer an attack card with a reaction: mark it used on the card, spend its
 * use, and open the attack dialog for the final attack it gives, unless a
 * registered reaction (registerReaction) takes it in place of that.
 * @param {ChatMessage} message
 * @param {Actor} actor
 * @param {object} rule
 */
async function react(message, actor, rule) {
	// One at a time on this client: a second press while the first is under way, before the card is drawn again without
	// its button, starts nothing (Glint of Madness' one Threaten a drop, p205; F-095).
	const key = `${message.id}/${rule.ref}`;
	if (REACTING.has(key)) return null;
	REACTING.add(key);
	try {
		const { cardState, recordCheckChange } = await import("../chat/check-card.js");
		const current = cardState(game.messages.get(message.id) ?? message);
		if ((current?.attack?.reactionsUsed ?? []).includes(rule.ref)) return null;
		// Its uses are asked at the press, not only as the buttons are drawn: a player's card may not have been drawn
		// again since the last (Combat Instincts' once a round, p174; F-139).
		if (rule.uses && usesLeftFor(actor)(rule) <= 0) return warn("spycraft.featRules.noUses", { name: rule.text });
		// Nor once its moment has passed: the card's round is over, or the attacker has acted since (F-114, F-252).
		const late = reactionLate(message, rule);
		if (late) return warn(late, { name: rule.name ?? rule.text });
		// Marked used on the card (through the GC's client for a player, who can't update the card) before its use is
		// spent; false when the card refuses it, used meanwhile.
		const commit = async () => {
			if (!(await recordCheckChange(message, { type: "featReaction", ref: rule.ref }))) return false;
			await spendRuleUses(actor, [rule]);
			return true;
		};
		const finish = async () => {
			// Its weapon is known before anything is spent: the card's for the attacker's own (Snap Shot, Cleave, Remiss,
			// p179–184), one the target picks for theirs (Combat Instincts, p174; F-112).
			let weapon = null;
			let aim = null;
			let club = false;
			if (rule.attack !== false) {
				const { reactionAttack } = await import("../rules/strikes.js");
				// A shotgun that clubbed clubs again (p179, p185).
				({ weapon, aim, club } = reactionAttack(rule, current?.attack?.weapon?.id ?? null, armedOf(actor).map((entry) => entry.id),
					{ clubbing: Boolean(current?.attack?.weapon?.clubbing) }));
				if (weapon === undefined) weapon = await finalWeapon(actor, rule);
				if (weapon === false) {
					if (aim !== "attacker") warn("spycraft.strikes.noFinalWeapon", { name: actor.name, action: rule.text });
					return null;
				}
			}
			if (!(await commit())) return warn("spycraft.featRules.reactionTaken", { name: rule.name ?? rule.text });
			if (rule.attack === false) return postNote(actor, t("spycraft.featRules.usedAction", { name: actor.name, action: rule.text }));
			// The target's strike back goes at the attacker whose attack it answers, not at whoever this user targets
			// (Combat Instincts, p174; F-138); Remiss's and Double Twirl's at the same opponent (p180).
			if (aim === "attacker") aimAt(actorToken(fromUuidSync(current?.actor ?? "")));
			if (aim === "target") aimAt(actorToken(fromUuidSync(current?.attack?.target?.uuid ?? "")));
			return featFinalAttack(actor, { weapon, club });
		};
		const reaction = REACTIONS.find((entry) => reactionApplies(entry, rule));
		if (!reaction) return await finish();
		return await reaction.run(message, actor, rule, { state: current, commit, finish });
	} finally {
		REACTING.delete(key);
	}
}

/**
 * Make a token this user's only target, on the scene being viewed.
 * @param {TokenDocument|null} token
 */
function aimAt(token) {
	if (token?.object && canvas.scene === token.parent) token.object.setTarget(true, { releaseOthers: true, groupSelection: false });
}

/** The reactions under way on this client, by card id and rule ref (react). */
const REACTING = new Set();
