import { postCheckCard } from "../chat/check-card.js";
import { SKILLS } from "../config.js";
import { checkTitle, parseDc, signed, t, unitText, warn } from "../i18n.js";
import {
	TAKE_ERROR_LIMIT, assembleCheck, assembleKnowledgeCheck, automaticSynergy, canTake, capTooLow, checkModeFor, checkTime, focusesThatCount
} from "../rules/checks.js";
import {
	BRIBE_SKILLS, CROSS_CHECK_TIME, INVESTMENT_SIZE_MULTIPLIERS, PRICED_LEVELS, crossCheckFor, investmentCharge, investmentMultiplier, retryCheck, retryReadyAt,
	retryWait, tagsCrossCheck, withoutTags
} from "../rules/check-fields.js";
import { checksFor, findCheck, improvisedAttributes, startingCheck } from "../rules/checks-table.js";
import { doublesDice } from "../rules/classes.js";
import { ACTIONS, COVER_LEVELS, dispositionSide } from "../rules/combat.js";
import { checkConditions, conditionCosts, rageIntimidateMods, steadyModifiers, underwaterPenalty } from "../rules/conditions.js";
import { checkGearEffect, kitFor, takesGear } from "../rules/gear.js";
import { GROUP_ROLE_RULES } from "../rules/group-checks.js";
import { synergyBonus } from "../rules/modifiers.js";
import { ANIMAL_CHECKS, checkNoCritical } from "../rules/npc.js";
import { ALL_THUMBS_ERROR, ALL_THUMBS_TAGS, villainCheck } from "../rules/npc-qualities.js";
import { KNOWLEDGE_KINDS, KNOWLEDGE_GROUP_KINDS, KNOWLEDGE_SKILL, knowledgeRanks, parseKnowledgeCheck } from "../rules/knowledge.js";
import { bonusWith } from "../rules/skills.js";
import { cakewalkError, campaignCheck, campaignDcShift } from "../rules/campaign-qualities.js";
import { HONORABLE, composeDc } from "../rules/check-card.js";
import { narrowedError } from "../rules/core-tables.js";
import { DISPOSITIONS } from "../rules/disposition.js";
import { templatePath } from "../system-id.js";
import { personalShiftToward } from "../data-models/campaign-fields.js";
import { refundRollerDice, rollerDice, spendRollerDiceWith } from "./action-dice.js";
import { activeCampaign } from "./campaign.js";
import { catchPhraseOffer, checkCampaignModifiers, honorableOffer, personalFor, takesPersonalShifts } from "./campaign-play.js";
import { dispositionFor, targetedNpc } from "./disposition.js";
import { checkQualityEffects } from "./npc-situation.js";
import { interestDialog, interestPlan, interestsTaken } from "./interests.js";
import {
	actorRules, currentStance, firstRound, rollRules, rollerContext, ruleToggles, ruleUsesUpdate, spendRuleUses, targetContext, tickedRules,
	usesLeftFor, withoutApplied
} from "./feat-rules.js";
import { stanceBarsCheck } from "../rules/style-moves.js";
import { recordingCap } from "../rules/surveillance.js";
import { assistRules, withoutBarredAssist } from "./check-assist.js";
import { checkItemChoices, checkItemContext, checkItemOptions } from "./check-item.js";
import { showOfferedBoxes } from "./rule-boxes.js";
import { favorWaives, honorablePenalized } from "../rules/standing.js";
import { freeCheckTime, halfCheckTime, oneTimeCut, ruleTimes } from "../rules/check-time.js";
import { appliedNames, boxRef, ruleEffects } from "../rules/feat-rules.js";
import { attributeChoices } from "../rules/team-marks.js";
import { SUCCEED_OVER, freeBoostReaches, skipCheckReaches } from "../rules/sure-success.js";
import { senseModifier } from "./map-reading.js";
import { effectsAiming, effectsToward } from "./conditions.js";
import { sharedInterests } from "../rules/interests.js";
import { heldGoalDice } from "./membership.js";
import { attemptsAt, lastFailure } from "./check-fields.js";
import { actorToken, sceneCharacters, targetedActor } from "./scene.js";
import { fillModeNote, fillReadout, guideRows, onDialogChange, wireAdvancedFold, wireCheckOptions, wireModifierGuide, wireQuickDialog } from "./check-dialog.js";
import { checkOptionsShown, crossCheckOffered } from "../rules/check-options.js";
import { errorCostBy, keptNatural, ruleCardNumbers } from "../rules/check-feats.js";
import { timeComplexity } from "../rules/workshop.js";
import { conflictRuleContext } from "./vehicle-feats.js";
import { screenWidth, spycraftDialog } from "../dialogs.js";
import { cashCommit, hasCash } from "./cash.js";

/**
 * Rolling a skill or Knowledge check for an agent or NPC: ask what the roll
 * needs, put the modifiers together, spend any Hail Mary dice, roll, and post
 * the check card. An NPC's skills come from its Competence and the skilled
 * quality (module/rules/npc.js), and its dice from the GC's pool.
 */

/** The choice meaning "no scripted check": the skill with one of its attributes (p90). */
const UNTYPED = "";

/**
 * The attributes an untyped check with a skill may use: the skill's own first, then every other, since the GC may call
 * for any skill and attribute together (p89–90; module/rules/checks-table.js improvisedAttributes).
 * @param {string} skill
 * @returns {string[]}
 */
const untypedAttributes = (skill) => improvisedAttributes(SKILLS[skill].attributes);

/** Focus choice for a focus skill check made without the right focus. */
const NO_FOCUS = "";

/** The group roles that gain synergy during a cooperative or directed check, which Student raises (p27, p93–94). */
const GROUP_SYNERGY_ROLES = Object.freeze(["leader", "helper", "tutor", "watcher"]);

/**
 * @typedef {object} CheckSituation
 * @property {number|null} [dc]   The DC the patient, restraint or load sets, used when none was typed.
 * @property {(typed: number|null) => number|null} [adjustDc] Works out the DC from the one typed (or the GC's), such
 *   as a Chapter 2 table's base DC or its modifiers to the DC typed. It comes before any situation's `dc`.
 * @property {number} [timeDc]    The Complexity DC a check with no DC of its own reads its time at on Table 2.8, such
 *   as a Disable or Sabotage check's item (M84).
 * @property {number} [investmentDc] The Complexity DC Table 2.8 reads time and money at when the situation's `dc` is
 *   lower than the item's, as Weapon Focus makes it (p178; M84). Only while that `dc` stands.
 * @property {number} [addedDc]   Added to whatever DC the check ends up with, now or set later on the card, such as a
 *   Balance error's +5 on the same surface (p108), or an organization's Image (Table 6.20, p394).
 * @property {string} [pendingDc] A notice for the user when the check goes out with no DC yet, such as what the card
 *   will add to the DC the GC sets.
 * @property {number} [error]     Error range the situation adds (combat, Table 2.34, a restraint). A cut stops at 1.
 * @property {number} [errorToZero] Error range the situation adds whose cut may reach 0: a favored contact's range, set
 *   by Table 2.35 and the Contacts feats' own floors (p146, p203; F-092).
 * @property {number} [modifier]  A check modifier the situation gives, such as Table 2.31's for a request (M27). It's
 *   unnamed, so it stacks; a labelled or typed one goes in `modifiers`.
 * @property {{label: string, name?: string, type?: string, value: number}[]} [modifiers] Modifiers with a label (and the
 *   rule's name, and a type when they don't stack with others of it), which stack with the check's own as feats' do,
 *   such as Stone Cold's and Backhand's to an Intimidate check (p68, p207).
 * @property {number} [cap]       What it does to the result cap, such as Table 2.25's to a Hide check (p163).
 * @property {number} [capMax]    The highest the result cap may be, such as a recording's Perception result for the
 *   Examine Media checks on it (p288).
 * @property {number} [threat]    Threat range it adds, such as a bluff's at a gambling table (p166).
 * @property {number} [synergy]   A synergy bonus it gives, such as a crowd's Size Rating to Stealth (Mingling Basics, p197).
 * @property {string} [reason]    A line for the card saying where the DC came from.
 * @property {object} [state]     More for the card's state, such as its `apply` part.
 * @property {boolean} [multitasking] The check is made multi-tasking whatever the dialog says, with its penalties (p100),
 *   such as a pilot's Maneuver checks in a round they fired by multi-tasking (module/actions/vehicles.js).
 * @property {boolean} [retryHandled] The situation counts the check's retries itself (a social check's, Therapy's).
 * @property {number} [retryError] What those retries add to the error range, kept apart from `error` because Persistent
 *   takes it away (p22).
 * @property {boolean} [retryFromCards] Its count waits for the GC to apply a failure, so the scene's failed cards at the
 *   same target count too, the larger of the two standing (a social check's, p136; F-306).
 * @property {ChatMessage|null} [rolledInstead] The card of a check made in place of this one (a StandIn), which
 *   ends the roll: rollSkillCheck returns it, and no later situation runs.
 * @property {() => Promise<boolean>} [commit] What to do once nothing can call the roll off any more, such as paying a
 *   Challenge's money; false calls it off then (after saying why).
 * @property {() => Promise<void>} [undo] Takes back what `commit` did, when a later commit calls the roll off after all
 *   (module/actions/cash.js cashCommit).
 * @property {{count: number, unit: string}} [time] The check's time where the situation sets it, in place of the
 *   table's (an Influence check's pace, p134).
 */

/**
 * @typedef {object} SituationContext What a situation is given besides the roller.
 * @property {Actor|null} aimedAt   The character targeted, if any.
 * @property {Actor} patient        Whoever is targeted, or the roller.
 * @property {number|null} typedDc  The DC typed in the dialog, or the GC's.
 * @property {object|null} insteadOf The Bribe-tagged check a Bribe check is made in place of (p103).
 * @property {StandIn|null} standIn The check this one is made in place of, whose situation it takes.
 * @property {object|null} complexTask
 * @property {string} attribute
 * @property {string} skill
 * @property {string} check
 * @property {object} form          The roll dialog's values.
 * @property {RollRequest|null} request
 * @property {{fails: boolean, name: string, gear: number}} gear What the check's gear choice came to (p103).
 * @property {object|null} cardExtra What the roll adds to its card, such as a link to the spin-out card that asked for
 *   it (module/actions/vehicles.js).
 * @property {object} [ruleEffects] What the roller's feats', abilities' and origin's rules do to the check
 *   (module/rules/feat-rules.js EFFECTS), such as a Suit's free bribe.
 * @property {string[]} [tags] The check's tags as the roller's rules leave them (withoutTags), such as Stealth without
 *   Flat-Footed under Mingling Basics (p197).
 * @property {ReturnType<typeof rollRules>} [featRules] The roller's rules as they apply to the check, with the names of
 *   those applied (appliedNames).
 * @property {boolean} [quick] A check rolled without a dialog (rollQuickCheck), which has only `aimedAt`, `opponent`,
 *   `typedDc`, `skill`, `check`, `attribute`, `featRules` and `ruleEffects` besides: a situation that counts there asks
 *   nothing.
 * @property {Actor|null} [opponent] A contest's other side's roller, whom the check is against though nobody aimed it
 *   (rollQuickCheck).
 * @property {boolean} [preview] The check's bonus read before it's rolled (previewCheck: the roll dialog's odds, a group's
 *   team roller), given what a quick check is: a situation registered `preview` answers at once and asks nothing.
 */

/**
 * @typedef {object} StandIn A check made in place of another, such as a bluff or a cheat in place of a Gambling
 *   check (p166): the dialog offers only the check asked for, and the other check's situation sets it up.
 * @property {string} key    The "skill.check" it stands in for.
 * @property {object} [data] What that check's situation already asked, to set it up without asking again.
 */

/**
 * What sets some checks' DC, modifiers and error range from the situation, by "skill.check": the patient of a Medicine
 * check, the restraint an Escape is against, the load on a Forced March (module/actions/check-results.js), the rows
 * picked from a Chapter 2 table (module/actions/dc-tables.js). A check may have several; each is given the roller and a
 * SituationContext, and returns a CheckSituation, null for nothing, or false to call the roll off (after saying why).
 * Those under skillChecks(skill) ("skill.*") count for every check with the skill, typed or untyped, and those under
 * ANY_CHECK for every typed check, or every check at all when registered `untyped`. Each is given the check's
 * "skill.check", or null for an untyped check.
 * @typedef {(actor: Actor, context: SituationContext, key: string|null) => Promise<CheckSituation|null|false>|CheckSituation|null|false} Situation
 * @type {Map<string, {situation: Situation, everyRoll: boolean, quick: boolean, untyped: boolean, preview: boolean, order: number}[]>}
 */
const SITUATIONS = new Map();

/** situationEntries's lists, by skill, check and stand-in; cleared as a situation is registered. */
const SITUATION_ENTRIES = new Map();

/** The key of a situation that counts for every check (registerCheckSituation). */
export const ANY_CHECK = "*";

/**
 * The key of a situation that counts for every check with a skill, an untyped one too, such as Stone Cold's bonus with
 * Intimidate checks (p207).
 * @param {string} skill
 * @returns {string} "skill.*".
 */
export const skillChecks = (skill) => `${skill}.*`;

/**
 * Checks made as another before their dialog, by "skill.check": each is given the roller and who the check is aimed at,
 * and returns the other check's card (or null when it was called off), or undefined to go on with this one.
 * @type {Map<string, (actor: Actor, context: {aimedAt: Actor|null, patient: Actor}) => Promise<ChatMessage|null|undefined>>}
 */
const INSTEAD = new Map();

/**
 * Make a check asked for by name as another check, before its dialog, when the situation says so: a Medicine check on
 * a construct made as Mechanics (p449; M115). The situation should also catch a check picked in the dialog instead.
 * @param {string} key "skill.check".
 * @param {(actor: Actor, context: {aimedAt: Actor|null, patient: Actor}) => Promise<ChatMessage|null|undefined>} instead
 */
export function registerCheckInstead(key, instead) {
	INSTEAD.set(key, instead);
}

/**
 * Add something that sets a check's DC, modifiers or card from the situation.
 * @param {string} key "skill.check", skillChecks(skill) for every check with a skill, or ANY_CHECK for every check.
 * @param {Situation} situation
 * @param {object} [options]
 * @param {boolean} [options.everyRoll=false] It counts for a group check helper's and a Dramatic Conflict's rolls
 *   too, which otherwise keep their own situation.
 * @param {boolean} [options.quick=false] It counts for a check rolled without a dialog too (rollQuickCheck).
 * @param {boolean} [options.untyped=false] Under ANY_CHECK, it counts for untyped checks too (given a null key).
 * @param {boolean} [options.preview=false] It counts in the bonus a check is previewed at (previewCheck: the roll
 *   dialog's odds, a group's team roller): it must then answer at once, not with a promise, and ask nothing.
 * @param {number} [options.order=0] Lower runs first, and its DC comes first; one that calls the roll off stops those after.
 */
export function registerCheckSituation(key, situation, { everyRoll = false, quick = false, untyped = false, preview = false, order = 0 } = {}) {
	const entries = [...(SITUATIONS.get(key) ?? []), { situation, everyRoll, quick, untyped, preview, order }];
	SITUATIONS.set(key, entries.sort((a, b) => a.order - b.order));
	SITUATION_ENTRIES.clear();
}

/**
 * Put a check's situations together: the first DC set, each DC adjustment in turn, the modifiers listed, the unnamed
 * modifier, error ranges and caps added up, the reasons joined, and the card's state merged.
 * @param {CheckSituation[]} parts In order.
 * @returns {Required<Omit<CheckSituation, "dc"|"pendingDc">> & {dc: number|null, pendingDc: string[]}}
 */
function mergeSituations(parts) {
	const sum = (name) => parts.reduce((total, part) => total + (part[name] ?? 0), 0);
	return {
		dc: parts.find((part) => part.dc !== undefined && part.dc !== null)?.dc ?? null,
		adjustDc: (typed) => parts.reduce((dc, part) => (part.adjustDc ? part.adjustDc(dc) : dc), typed),
		modifiers: parts.flatMap((part) => part.modifiers ?? []).filter((modifier) => modifier.value),
		pendingDc: parts.map((part) => part.pendingDc).filter(Boolean),
		timeDc: parts.find((part) => Number.isFinite(part.timeDc))?.timeDc ?? null,
		investmentDc: parts.find((part) => Number.isFinite(part.investmentDc))?.investmentDc ?? null,
		addedDc: sum("addedDc"),
		modifier: sum("modifier"),
		error: sum("error"),
		errorToZero: sum("errorToZero"),
		cap: sum("cap"),
		// The lowest a situation lets the result cap be, such as a recording's Perception result (p288).
		capMax: parts.reduce((low, part) => (Number.isFinite(part.capMax) ? Math.min(low ?? Infinity, part.capMax) : low), null),
		threat: sum("threat"),
		// Synergy a situation gives, such as a crowd's Size Rating to Stealth (Mingling Basics, p197): only the best counts.
		synergy: Math.max(0, ...parts.map((part) => part.synergy ?? 0)),
		reason: parts.map((part) => part.reason).filter(Boolean).join(" · "),
		state: Object.assign({}, ...parts.map((part) => part.state ?? {})),
		multitasking: parts.some((part) => part.multitasking),
		retryHandled: parts.some((part) => part.retryHandled),
		retryError: sum("retryError"),
		retryFromCards: parts.some((part) => part.retryFromCards),
		commits: parts.filter((part) => part.commit).map((part) => ({ commit: part.commit, undo: part.undo ?? null })),
		// An earlier critical success's result, kept without rolling (module/actions/kept-results.js, M116).
		kept: parts.find((part) => part.kept)?.kept ?? null,
		// The check's time where the situation sets it, such as an Influence check's pace (p134; F-096).
		time: parts.find((part) => part.time?.unit)?.time ?? null
	};
}

/**
 * Which of a check's situations a roll takes (checkSituation): every one for a roll from the dialog; only those that
 * count on every roll for a group check helper's and a Dramatic Conflict's, which keep their own situation; and only
 * the quick ones for a check rolled without a dialog.
 * @type {Record<"all"|"everyRoll"|"quick", (entry: {everyRoll: boolean, quick: boolean}) => boolean>}
 */
const SITUATIONS_TAKEN = Object.freeze({
	all: () => true,
	everyRoll: (entry) => entry.everyRoll,
	quick: (entry) => entry.quick
});

/**
 * A check's situations in order, each with the key it's given: the check's own, those for every check with its skill,
 * and those for every check (an untyped check's only those registered `untyped`). A check made in place of another (a
 * StandIn) takes that one's; runs each for every check once, for the check it stands in for or, failing that, its own;
 * and of its own and its skill's takes only those that count on every roll or without a dialog, such as its tags' and
 * lingering effects.
 * @param {string} skill
 * @param {string|null} check The check's key, or null for an untyped check.
 * @param {string|null|undefined} standIn The "skill.check" it stands in for.
 * @returns {{situation: Situation, everyRoll: boolean, quick: boolean, preview: boolean, order: number, key: string|null,
 *   fallback?: string|null}[]}
 */
function situationEntries(skill, check, standIn) {
	const memo = `${skill}|${check ?? ""}|${standIn ?? ""}`;
	let entries = SITUATION_ENTRIES.get(memo);
	if (!entries) SITUATION_ENTRIES.set(memo, entries = Object.freeze(gatherSituations(skill, check, standIn)));
	return entries;
}

/**
 * situationEntries's lists, worked out: they change only as situations are registered.
 * @param {string} skill
 * @param {string|null} check
 * @param {string|null|undefined} standIn
 * @returns {ReturnType<typeof situationEntries>}
 */
function gatherSituations(skill, check, standIn) {
	const key = check ? `${skill}.${check}` : null;
	const keyed = (entries, entryKey, more = {}) => (entries ?? []).map((entry) => ({ ...entry, key: entryKey, ...more }));
	const own = [...(key ? keyed(SITUATIONS.get(key), key) : []), ...keyed(SITUATIONS.get(skillChecks(skill)), key)];
	const everyCheck = (SITUATIONS.get(ANY_CHECK) ?? []).filter((entry) => key || entry.untyped);
	const entries = standIn
		? [...keyed(SITUATIONS.get(standIn), standIn), ...keyed(everyCheck, standIn, { fallback: key }), ...own.filter((entry) => entry.everyRoll || entry.quick)]
		: [...own, ...keyed(everyCheck, key)];
	return entries.sort((a, b) => a.order - b.order);
}

/**
 * Run a check's situations in order (situationEntries), then put them together with the parts its caller brings
 * (rollSkillCheck's `parts`).
 * @param {Actor} actor
 * @param {string} skill
 * @param {string|null} check The check's key, or null for an untyped check.
 * @param {SituationContext} context
 * @param {keyof SITUATIONS_TAKEN} taken Which situations the roll takes.
 * @param {CheckSituation[]} [extra=[]] Parts the caller brings, after the situations'.
 * @returns {Promise<ReturnType<typeof mergeSituations>|{rolledInstead: ChatMessage|null}|null|false>} False when one
 *   calls the roll off; null with nothing to put together.
 */
async function checkSituation(actor, skill, check, context, taken, extra = []) {
	const parts = [];
	for (const { situation, key, fallback } of situationEntries(skill, check, context.standIn?.key).filter(SITUATIONS_TAKEN[taken])) {
		const part = (await situation(actor, context, key)) ?? (fallback !== undefined ? await situation(actor, context, fallback) : null);
		if (part === false) return false;
		// Another check was made in its place (a stand-in): the roll ends with that card.
		if (part && "rolledInstead" in part) return { rolledInstead: part.rolledInstead };
		if (part) parts.push(part);
	}
	parts.push(...extra.filter(Boolean));
	return parts.length ? mergeSituations(parts) : null;
}

/**
 * A situation's modifiers as assembleCheck's `featModifiers`: its synergy (Mingling Basics, p197), which stacks as
 * synergy does, and those it lists; its unnamed modifier too when asked, where there's no unnamed choice to take it.
 * The situation grants its synergy to the check it's in, so it counts on a passive check too (`passive`): Mingling
 * Basics names the Stealth check, which is always passive (p120, p197), where a synergy is otherwise never granted (p94).
 * @param {ReturnType<typeof mergeSituations>|null} situation
 * @param {object} [options]
 * @param {boolean} [options.unnamed=false]
 * @returns {object[]}
 */
const situationModifiers = (situation, { unnamed = false } = {}) => (situation ? [
	...(situation.synergy ? [{ label: "synergy", type: "synergy", value: situation.synergy, passive: true }] : []),
	...(situation.modifiers ?? []),
	...(unnamed && situation.modifier ? [{ label: "unnamed", value: situation.modifier }] : [])
] : []);

/**
 * The roll dialog's parts' modifiers as the read-out lists them: a part's `modifiers()`, or its `modifier()` under its
 * `label` ("Other" without one). Those of 0 are left out.
 * @param {object[]} wired The parts as their `render` returned them.
 * @returns {{label: string, value: number}[]}
 */
export const dialogPartModifiers = (wired) => wired.flatMap((part) => part.modifiers?.()
	?? [{ label: part.label ?? "unnamed", value: part.modifier?.() ?? 0 }]).filter((entry) => entry.value);

/**
 * What the situations registered `preview` do to a check's bonus before it's rolled (previewCheck), at once. One that
 * answers with a promise is passed over.
 * @param {Actor} actor
 * @param {string} skill
 * @param {string|null} check
 * @param {SituationContext} context
 * @returns {object[]} Modifiers for assembleCheck's `featModifiers`.
 */
function previewModifiers(actor, skill, check, context) {
	const parts = [];
	for (const { situation, key, preview } of situationEntries(skill, check, null)) {
		if (!preview) continue;
		const part = situation(actor, context, key);
		if (part && typeof part.then !== "function") parts.push(part);
	}
	return parts.length ? situationModifiers(mergeSituations(parts), { unnamed: true }) : [];
}

/**
 * @typedef {object} CheckDialogHelpers What a roll dialog part is handed as the dialog renders.
 * @property {Actor} actor
 * @property {string} skill
 * @property {(name: string) => HTMLElement|null} field The dialog's field by name.
 * @property {() => {check: string|null, attribute: string|null}} chosen The check and attribute chosen.
 * @property {(extra?: number) => number|null} bonus The roller's bonus with the chosen check, plus `extra`; null with none.
 * @property {() => void} refresh Update the dialog's odds and every part, as after a change made from code.
 * @property {() => object} effects The roller's rule effects that certainly apply to the chosen check (quickRules).
 * @property {string[]} extraTags Tags the check gains as it's made, such as an Innuendo sender's Hands-On (p160).
 */

/**
 * @typedef {object} CheckDialogPartInput What a roll dialog part is asked whether it shows with, and its templates' data
 *   is worked out from.
 * @property {Actor} actor
 * @property {string} skill
 * @property {object[]} checks The checks the dialog offers.
 * @property {RollRequest|null} request
 * @property {string[]} extraTags Tags the check gains as it's made.
 * @property {object|null} conflict The Dramatic Conflict it's rolled in.
 * @property {object|null} group The group check it belongs to.
 */

/**
 * @typedef {object} CheckDialogPart Something more in the skill check dialog, such as a Chapter 2 table's button.
 * @property {(input: CheckDialogPartInput) => boolean} applies Whether the dialog shows it, given the checks it offers.
 * @property {string} [template] A template under templates/, rendered where `slot` says.
 * @property {"dc"|"options"} [slot="dc"] Where its `template` is drawn: beside the DC field, or with the ticks under the
 *   skill check dialog's Advanced fold (M184).
 * @property {string} [section] A template under templates/ rendered as form groups of its own, before the DC's, such as
 *   an organization's facet a check is aimed at (module/actions/organization.js).
 * @property {(input: CheckDialogPartInput) => object} [context] The templates' data.
 * @property {string} [hint] The class of a hint line of its own under the DC.
 * @property {(root: HTMLElement, helpers: CheckDialogHelpers) => {refresh?: () => void, modifier?: () => number, label?: string, modifiers?: () => {label: string, value: number}[]}|void}
 *   [render] Wire it up each time the dialog renders. It may return what to do as the dialog changes, and the check
 *   modifier it brings, for Table 7.1's odds: `modifier()` under its `label` (a spycraft.check.modifiers key), or a
 *   list of them as `modifiers()`, so the read-out names each.
 */

/** @type {CheckDialogPart[]} */
const DIALOG_PARTS = [];

/**
 * Add a part to the skill check dialog.
 * @param {CheckDialogPart} part
 */
export function registerCheckDialogPart(part) {
	DIALOG_PARTS.push(part);
}

/**
 * @param {Actor} actor
 * @returns {Record<string, number>} Ranks in every skill, for synergy.
 */
const ranksBySkill = (actor) => Object.fromEntries(Object.entries(actor.system.skills).map(([key, skill]) => [key, skill.ranks]));

/**
 * Options for the synergy choice: every skill with enough ranks to lend a
 * bonus, those the check lists first.
 * @param {Actor} actor
 * @param {string} skill The skill being rolled, which can't lend itself synergy.
 * @param {string[]} listed
 */
function synergyOptions(actor, skill, listed) {
	const ranks = ranksBySkill(actor);
	return Object.keys(SKILLS)
		.filter((key) => key !== skill && synergyBonus(ranks[key]) > 0)
		.map((key) => ({ key, bonus: synergyBonus(ranks[key]), listed: listed.includes(key) }))
		.sort((a, b) => (b.listed - a.listed) || (b.bonus - a.bonus))
		.map(({ key, bonus, listed: isListed }) => ({
			value: key,
			label: `${t(`spycraft.skills.${key}`)} ${signed(bonus)}${isListed ? "" : ` (${t("spycraft.check.notListed")})`}`
		}));
}

/**
 * A skill's checks as choices, each with every attribute it may use, then an
 * untyped check with each attribute, the skill's own first (p89–90). Values are
 * "<prefix>check|attribute", with "" for the untyped check.
 * @param {string} skill
 * @param {string} [prefix=""] Put before each value, e.g. "stealth|" to name the skill too.
 * @param {object} [options]
 * @param {string[]} [options.only] The only checks allowed, as for an animal (p447); no untyped check then.
 * @param {{attributes: string[], source: string}|null} [options.substitutes] Attributes a `keyAttribute` effect lets
 *   stand in for any check's key attribute, and the rules' names (All According to Plan, p81; M107).
 * @returns {{value: string, label: string}[]}
 */
export function checkChoices(skill, prefix = "", { only, substitutes = null } = {}) {
	const option = (check, attribute, substitute = false) => {
		const label = `${check ? t(`spycraft.checks.${check}`) : t("spycraft.check.untyped")} (${t(`spycraft.attributesAbbr.${attribute}`)})`;
		return { value: `${prefix}${check}|${attribute}`, label: substitute ? t("spycraft.check.substitute", { label, source: substitutes.source }) : label };
	};
	const each = (check, attributes) => attributeChoices(attributes, substitutes?.attributes).map(({ attribute, substitute }) => option(check, attribute, substitute));
	const rows = checksFor(skill).filter((row) => !only || only.includes(row.key));
	return [
		...rows.flatMap((row) => each(row.key, row.attributes)),
		...(only ? [] : each(UNTYPED, untypedAttributes(skill)))
	];
}

/**
 * The attributes a character's `keyAttribute` effects let stand in for a check's key attribute now, with a use left
 * (All According to Plan, p81; M107), and the rules that give each.
 * @param {Actor} actor
 * @param {object[]} rules
 * @param {object} context The check's rule context.
 * @param {object} [epoch] As for usesLeftFor.
 * @returns {{attributes: string[], source: string, rules: object[]}|null}
 */
function keyAttributeSubstitutes(actor, rules, context, epoch) {
	const held = rules.filter((rule) => rule.kind === "effect" && rule.key === "keyAttribute");
	if (!held.length) return null;
	// A rule with uses is always asked (module/rules/feat-rules.js splitRules): those offered are the ones with a use left.
	const { offered } = ruleEffects(held, "keyAttribute", context, { usesLeft: usesLeftFor(actor, epoch) });
	const asked = offered.map((entry) => entry.rule);
	const attributes = [...new Set(asked.flatMap((rule) => [rule.value ?? []].flat()))];
	return attributes.length ? { attributes, source: appliedNames(asked), rules: asked } : null;
}

/**
 * Every check as a choice, grouped by skill: "skill|check|attribute", with an
 * untyped use of each attribute last in each group. The GC's group check and
 * roll request windows pick from these.
 * @returns {{label: string, options: {value: string, label: string}[]}[]}
 */
export function checkGroups() {
	return Object.keys(SKILLS).map((skill) => ({
		label: t(`spycraft.skills.${skill}`),
		options: checkChoices(skill, `${skill}|`)
	}));
}

/**
 * The task-based Knowledge checks as a group of choices, "knowledge|kind|int" (module/rules/knowledge.js
 * parseKnowledgeCheck): they may become opposed, directed, team or cooperative checks, where a Knowledge check for a
 * piece of information may not (p101). The Group Check window lists it after the skills.
 * @returns {{label: string, options: {value: string, label: string}[]}}
 */
export function knowledgeGroup() {
	return {
		label: t("spycraft.check.knowledge"),
		options: KNOWLEDGE_GROUP_KINDS.map((kind) => ({
			value: `${KNOWLEDGE_SKILL}|${kind}|int`,
			label: `${t(`spycraft.knowledge.kinds.${kind}`)} (${t("spycraft.attributesAbbr.int")})`
		}))
	};
}

/**
 * @param {string} value "skill|check|attribute", as from checkGroups, or a Knowledge check made for a task, as from
 *   knowledgeGroup (p101).
 * @returns {{skill: string, check: string|null, attribute: string}|null}
 */
export function parseCheck(value) {
	const [skill, check, attribute] = String(value ?? "").split("|");
	if (!SKILLS[skill] || !attribute) return parseKnowledgeCheck(value);
	return { skill, check: check || null, attribute };
}

/**
 * @param {string} value "check|attribute", as from checkChoices with no prefix; an empty check is an untyped one.
 * @returns {{check: string|null, attribute: string|null}}
 */
export function parseCheckChoice(value) {
	const [check, attribute] = String(value ?? "").split("|");
	return { check: check || null, attribute: attribute || null };
}

/**
 * What an NPC's qualities do to a check (p447–453): a bonus with the check
 * itself (fearless with Morale, strong-minded with Resist checks, an animal's
 * training with Morale), all thumbs widening the error range of checks that
 * need a tool or hands, and what the situation brings (module/actions/npc-situation.js:
 * clumsy after moving, the light, camouflage, surprise, seduction, a trained
 * animal's Morale range and its rider's cap). An agent only feels a wild
 * animal they handle.
 * @param {Actor} actor
 * @param {object|null} row
 * @param {object} [options]
 * @param {string|null} [options.conflict] The Dramatic Conflict's type.
 * @returns {{quality: number, errorIncrease: number, qualityCap: number}}
 */
function qualityChoices(actor, row, { conflict = null } = {}) {
	const situation = checkQualityEffects(actor, row, { conflict });
	if (actor.type !== "npc") return { quality: situation.bonus, errorIncrease: situation.errorIncrease, qualityCap: situation.capBonus };
	const clumsyHands = actor.system.allThumbs && (row?.tags ?? []).some((tag) => ALL_THUMBS_TAGS.includes(tag));
	return {
		quality: (actor.system.checkBonuses?.[row?.key] ?? 0) + situation.bonus,
		// A crowd's error range modifier counts with every check it makes (Table 2.7, p104).
		errorIncrease: (clumsyHands ? ALL_THUMBS_ERROR : 0) + situation.errorIncrease + (actor.system.crowdRow?.error ?? 0),
		qualityCap: situation.capBonus
	};
}

/**
 * Show a DialogV2 built from one of the templates in templates/dialogs, with
 * a button that rolls unless told otherwise.
 * @param {string} template
 * @param {object} context
 * @param {string} title
 * @param {object} [options]
 * @param {string} [options.label]  The OK button's label, "Roll" by default.
 * @param {string} [options.icon]   The window's icon.
 * @param {string} [options.okIcon] The OK button's icon, a d20 by default.
 * @param {number} [options.width=460]
 * @param {string[]} [options.classes] The window's own classes, beside the dialog's.
 * @param {boolean} [options.quick=false] Give its values as it opens, without showing it (quickForm).
 * @param {(event: Event, dialog: foundry.applications.api.DialogV2) => void} [options.render] Called each time the
 *   dialog renders, to wire up fields that depend on one another.
 * @returns {Promise<object|null>} The form's values, or null if closed.
 */
export async function formDialog(template, context, title, {
	label = t("spycraft.check.roll"), icon = "fa-solid fa-dice-d20", okIcon = "fa-solid fa-dice-d20", width = 460, classes, render, quick = false
} = {}) {
	const content = await foundry.applications.handlebars.renderTemplate(templatePath(`dialogs/${template}.hbs`), context);
	if (quick) return quickForm(content, render);
	return spycraftDialog.input({
		window: { title, icon },
		...(classes ? { classes } : {}),
		// A small screen takes what there is (M196).
		position: { width: Math.min(width, screenWidth()) },
		content,
		ok: { label, icon: okIcon },
		rejectClose: false,
		render
	});
}

/**
 * A form's values as its dialog would give them, pressed at once with nothing changed (a quick attack, M153): the
 * form is built off the page, its render wiring sets the fields that follow from others, and its values are read as
 * DialogV2.input reads them.
 * @param {string} content The form's HTML.
 * @param {Function} [render] formDialog's `render`, given a stand-in for the dialog.
 * @returns {object}
 */
function quickForm(content, render) {
	const form = document.createElement("form");
	form.innerHTML = content;
	render?.(null, { element: form, setPosition: () => {} });
	return new foundry.applications.ux.FormDataExtended(form).object;
}

/**
 * Keep a line of a form up to date: work it out again on every change and keystroke, and once now.
 * @param {HTMLElement} root The element holding the form's fields.
 * @param {string} selector The line's, within `root`.
 * @param {(root: HTMLElement) => string} summary What the line says; not asked when the form has no such line.
 * @returns {() => void} Works the line out again, as after a change made from code.
 */
export function liveSummary(root, selector, summary) {
	const update = () => {
		const line = root.querySelector(selector);
		if (line) line.textContent = summary(root) ?? "";
	};
	root.addEventListener("change", update);
	root.addEventListener("input", update);
	update();
	return update;
}

/**
 * A form's fields by name, as they stand: a checkbox's whether it's ticked, any other field's value.
 * @param {HTMLElement} root
 * @returns {Record<string, string|boolean>}
 */
export function formValues(root) {
	const values = {};
	for (const element of root.querySelectorAll("[name]")) values[element.name] = element.type === "checkbox" ? element.checked : element.value;
	return values;
}

/**
 * @param {unknown} text Plain text.
 * @returns {string} It escaped for HTML.
 */
const escape = (text) => foundry.utils.escapeHTML(String(text));

/**
 * @param {string} [hint] Plain text, escaped here.
 * @returns {string} A dialog's hint line, or nothing without a hint.
 */
const hintLine = (hint) => (hint ? `<p class="hint">${escape(hint)}</p>` : "");

/**
 * A dialog's labelled field, with a hint under it if any.
 * @param {string} label Plain text, escaped here.
 * @param {string} field The field's HTML.
 * @param {string} [hint] Plain text, escaped here.
 * @returns {string}
 */
const formGroup = (label, field, hint = "") => `<div class="form-group"><label>${escape(label)}</label>`
	+ `<div class="form-fields">${field}</div>${hintLine(hint)}</div>`;

/**
 * A drop-down's options.
 * @param {{value: string|number, label: string}[]} options Labels in plain text, escaped here.
 * @param {string|number|null} [selected] The value to select, if any.
 * @returns {string}
 */
const optionTags = (options, selected = null) => options.map((option) => `<option value="${escape(option.value)}"`
	+ `${selected !== null && String(option.value) === String(selected) ? " selected" : ""}>${escape(option.label)}</option>`).join("");

/**
 * Ask with a DialogV2 form, which gives null when closed.
 * @param {object} input
 * @param {string} input.title
 * @param {string} [input.icon]      The window's.
 * @param {string[]} [input.classes] The window's.
 * @param {string} input.content     The form's HTML.
 * @param {{label: string, icon?: string}} [input.ok]
 * @param {(event: Event, dialog: foundry.applications.api.DialogV2) => void} [input.render] Called as it renders.
 * @param {number|null} [input.closeAt] When it closes unanswered (module/queries.js answerBy).
 * @returns {Promise<object|null>} The form's values.
 */
const inputDialog = ({ title, icon, classes, content, ok, render, closeAt = null }) => spycraftDialog.input({
	window: { title, ...(icon ? { icon } : {}) }, ...(classes ? { classes } : {}), content, ...(ok ? { ok } : {}), ...(render ? { render } : {}), closeAt, rejectClose: false
});

/**
 * Ask for a whole number.
 * @param {object} input
 * @param {string} input.title
 * @param {string} [input.label]  The input's label, the title by default. Plain text, as is the hint.
 * @param {string} [input.hint]   A line of explanation above the input.
 * @param {number|string} [input.value] What the input starts with.
 * @param {number} [input.min]
 * @param {number} [input.max]
 * @param {string} [input.icon]   The window's.
 * @param {{label: string, icon?: string}} [input.ok]
 * @returns {Promise<number|null>} Null if closed or left empty.
 */
export async function askNumber({ title, label = title, hint = "", value = "", min, max, icon, ok }) {
	const limits = `${Number.isFinite(min) ? ` min="${min}"` : ""}${Number.isFinite(max) ? ` max="${max}"` : ""}`;
	const form = await inputDialog({
		title, icon, ok,
		content: `${hintLine(hint)}${formGroup(label, `<input type="number" name="value" value="${escape(value)}"${limits} step="1" autofocus>`)}`
	});
	if (form?.value === "" || form?.value == null) return null;
	const number = Number(form.value);
	return Number.isFinite(number) ? number : null;
}

/**
 * Ask for a line of text.
 * @param {object} input
 * @param {string} input.title
 * @param {string} [input.label]   The input's label, the title by default. Plain text, as is the hint.
 * @param {string} [input.hint]    A line of explanation above the input, such as what an intel note is to say.
 * @param {string} [input.icon]    The window's.
 * @param {{label: string, icon?: string}} [input.ok]
 * @param {string[]} [input.classes] The window's, such as a sheet's dialog classes (module/sheets/actor-sheets.js).
 * @param {string} [input.value]   The text it starts with.
 * @param {string} [input.required] A warning's key: the text can't be left empty, so an empty one is warned of and
 *   asked again (an order, F-284).
 * @returns {Promise<string>} The text trimmed; empty if closed.
 */
export async function askText({ title, label = title, hint = "", icon, ok, classes, value = "", required = "" }) {
	const start = value ? ` value="${foundry.utils.escapeHTML(String(value))}"` : "";
	for (;;) {
		const form = await inputDialog({
			title, icon, classes, ok,
			content: `${hintLine(hint)}${formGroup(label, `<input type="text" name="text"${start} autofocus autocomplete="off">`)}`
		});
		const text = String(form?.text ?? "").trim();
		if (text || !form || !required) return text;
		warn(required);
	}
}

/**
 * Ask a yes-or-no question.
 * @param {string} title
 * @param {string} text Plain text, escaped here.
 * @param {object} [options]
 * @param {ApplicationV2|null} [options.app] The window asking, which the dialog is drawn in front of.
 * @param {string} [options.icon] The dialog's icon class.
 * @param {number|null} [options.closeAt] When it closes unanswered (module/queries.js answerBy).
 * @returns {Promise<boolean>} False if closed.
 */
export async function confirm(title, text, { app = null, icon, closeAt = null } = {}) {
	return Boolean(await spycraftDialog.confirm({
		window: { title, ...(icon ? { icon } : {}) }, content: `<p>${foundry.utils.escapeHTML(String(text))}</p>`, rejectClose: false, closeAt
	}, app ?? undefined));
}

/**
 * Ask for one of several options from a drop-down.
 * @param {object} input
 * @param {string} input.title
 * @param {string} [input.label]  The drop-down's label, the title by default. Plain text, as are the options' labels and
 *   the hint.
 * @param {{value: string|number, label: string}[]} input.options
 * @param {string} [input.hint]
 * @param {string} [input.ok]     The OK button's label.
 * @returns {Promise<string|null>} The chosen value, or null if closed.
 */
export async function chooseOption({ title, label = title, options, hint = "", ok }) {
	const form = await inputDialog({
		title, ok: ok ? { label: ok } : undefined,
		content: formGroup(label, `<select name="choice">${optionTags(options)}</select>`, hint)
	});
	return form ? String(form.choice) : null;
}

/**
 * Offer to do something in place of a check, such as starting a Complex Task, or just roll it.
 * @param {object} input
 * @param {string} input.title
 * @param {string} input.label
 * @param {{value: string, label: string}[]} input.options What may be done instead.
 * @param {string} input.roll The label of just rolling.
 * @returns {Promise<string|null|false>} The option picked; null to just roll; false when the prompt was closed, which
 *   calls the roll off (a situation returns null and false as they are).
 */
export async function offerInstead({ title, label, options, roll }) {
	const choice = await chooseOption({ title, label, options: [...options, { value: "roll", label: roll }] });
	if (choice === null) return false;
	return choice === "roll" ? null : choice;
}

/**
 * Ask which of some items to use, or take the only one. Another character's items are named with their owner.
 * @param {object} input
 * @param {string} input.title
 * @param {string} input.label  The drop-down's.
 * @param {Item[]} input.items
 * @param {Actor} input.actor   Whose own items are named plainly.
 * @returns {Promise<Item|null>} Null if closed.
 */
export async function chooseItem({ title, label, items, actor }) {
	if (items.length === 1) return items[0];
	// A vehicle a Repair check may mend is an actor, named by itself (F-216).
	const name = (item) => (item.parent === actor || item.documentName === "Actor" ? item.name : t("spycraft.repair.theirs", { item: item.name, name: item.parent.name }));
	const uuid = await chooseOption({ title, label, options: items.map((item) => ({ value: item.uuid, label: name(item) })) });
	return uuid ? items.find((item) => item.uuid === uuid) ?? null : null;
}

/**
 * Ask for several choices and numbers in one dialog.
 * @param {object} input
 * @param {string} input.title
 * @param {string} [input.icon]
 * @param {string} [input.hint]  Plain text, as are the fields' labels.
 * @param {{name: string, label: string, options?: {value: string|number, label: string}[], value?: string|number,
 *   min?: number, text?: boolean}[]} input.fields A field with `options` is a drop-down, one marked `text` a line of text,
 *   any other a number.
 * @param {string} [input.ok] The OK button's label.
 * @returns {Promise<Record<string, string>|null>} The values by name, or null if closed.
 */
export async function askFields({ title, icon, hint = "", fields, ok }) {
	const input = (field) => {
		if (field.options) return `<select name="${escape(field.name)}">${optionTags(field.options, field.value ?? "")}</select>`;
		if (field.text) return `<input type="text" name="${escape(field.name)}" value="${escape(field.value ?? "")}" autocomplete="off">`;
		return `<input type="number" name="${escape(field.name)}" value="${escape(field.value ?? "")}" step="1"`
			+ `${Number.isFinite(field.min) ? ` min="${field.min}"` : ""}>`;
	};
	const form = await inputDialog({
		title, icon, ok: ok ? { label: ok, icon: "fa-solid fa-check" } : undefined,
		content: `${hintLine(hint)}${fields.map((field) => formGroup(field.label, input(field))).join("")}`
	});
	return form ? Object.fromEntries(fields.map((field) => [field.name, String(form[field.name] ?? "")])) : null;
}

/**
 * Ask whom an ability is used on when nothing is targeted: a character the GC may have no actor for, such as one made
 * up on the spot. The name may be left blank; other fields follow it.
 * @param {object} input As askFields's, the fields after the name.
 * @param {string} input.title
 * @param {string} [input.icon]
 * @param {string} [input.hint]
 * @param {object[]} [input.fields]
 * @param {string} [input.ok]
 * @returns {Promise<Record<string, string>|null>} The values by name, the name trimmed as `whom`; null if closed.
 */
export async function askWhom({ title, icon, hint = "", fields = [], ok }) {
	const form = await askFields({ title, icon, hint, ok, fields: [{ name: "whom", label: t("spycraft.untargeted.whom"), text: true }, ...fields] });
	return form ? { ...form, whom: form.whom.trim() } : null;
}

/**
 * Ask the user to tick characters on the scene being viewed, those on a character's side ticked to start with (or
 * the other side's).
 * @param {Actor} actor Whose side it is.
 * @param {object} input As chooseMany's, but for the entries.
 * @param {boolean} [input.theirs=false] Tick those not on the character's side instead.
 * @param {boolean} [input.withActor=true] List the character's own token too.
 * @returns {Promise<{actors: Actor[], own: TokenDocument|null}|null>} The actors ticked, and the character's own
 *   token if placed; null if closed. With no one else on the scene, nothing is asked.
 */
export async function pickSides(actor, { theirs = false, withActor = true, ...input }) {
	const own = actorToken(actor);
	const side = own ? dispositionSide(own.disposition) : null;
	const tokens = sceneCharacters((token) => withActor || token.actor !== actor);
	if (!tokens.length) return { actors: [], own };
	const ours = (token) => token === own || (side !== null && dispositionSide(token.disposition) === side);
	const picked = await chooseMany({ ...input, entries: tokens.map((token) => ({ id: token.id, label: token.name, checked: ours(token) !== theirs })) });
	if (!picked) return null;
	return { actors: [...new Set(tokens.filter((token) => picked.has(token.id)).map((token) => token.actor))], own };
}
/**
 * Ask the user to tick any number of entries from a list.
 * @param {object} input
 * @param {string} input.title
 * @param {string} input.icon     The window's Font Awesome icon.
 * @param {string} [input.hint]   Plain text, as are the entries' labels.
 * @param {{id: string, label: string, checked?: boolean}[]} input.entries
 * @param {string} input.ok       The OK button's label.
 * @param {{label: string, ids: string[]}[]} [input.picks] Buttons that tick just these entries, such as the surprise
 *   picker's "every opponent" (M154).
 * @param {number|null} [input.closeAt] When it closes unanswered (module/queries.js answerBy).
 * @returns {Promise<Set<string>|null>} The ids ticked, or null if closed.
 */
export async function chooseMany({ title, icon, hint = "", entries, ok, picks = [], closeAt = null }) {
	const rows = entries.map((entry) => `<label class="checkbox"><input type="checkbox" name="${escape(entry.id)}"${entry.checked ? " checked" : ""}> `
		+ `${escape(entry.label)}</label>`).join("");
	const buttons = picks.length ? `<div class="spycraft-button-row spycraft-choose-many__picks">${picks.map((pick, index) => `<button type="button" `
		+ `data-pick="${index}">${escape(pick.label)}</button>`).join("")}</div>` : "";
	const form = await inputDialog({
		title, icon, closeAt, ok: { label: ok, icon: "fa-solid fa-check" },
		content: `${hintLine(hint)}${buttons}<div class="spycraft-choose-many">${rows}</div>`,
		render: picks.length ? (_event, dialog) => {
			const root = dialog.element;
			root.querySelector(".spycraft-choose-many__picks")?.addEventListener("click", (event) => {
				const pick = picks[Number(event.target.closest("[data-pick]")?.dataset.pick)];
				if (!pick) return;
				const ids = new Set(pick.ids);
				for (const box of root.querySelectorAll(".spycraft-choose-many input[type=checkbox]")) box.checked = ids.has(box.name);
			});
		} : undefined
	});
	return form ? new Set(entries.filter((entry) => form[entry.id]).map((entry) => entry.id)) : null;
}

/**
 * Work something out once for each check and attribute a dialog has chosen, and keep it, since every keystroke asks.
 * @template T
 * @param {() => {check: string|null, attribute: string|null}} chosen
 * @param {(check: string|null, attribute: string|null) => T} work
 * @param {() => string} [more] Whatever else the work reads, as a key, such as the dialog's synergy choice.
 * @returns {() => T} What the choice as it stands comes to.
 */
function memoByChoice(chosen, work, more = () => "") {
	const kept = new Map();
	return () => {
		const { check, attribute } = chosen();
		const key = `${check ?? ""}|${attribute ?? ""}|${more()}`;
		if (!kept.has(key)) kept.set(key, work(check, attribute));
		return kept.get(key);
	};
}

/**
 * The roll dialog's choices the read-out's bonus reads besides the check (M184), as rollSkillCheck hands them on: the
 * focus, forte, synergy, gear, Multitasking, the Interests claimed and the typed modifiers. A part the dialog doesn't
 * show is left to defaultCheck's default.
 * @param {(name: string) => HTMLElement|null} field
 * @param {RollRequest|null} request
 * @returns {{synergy: string|null|undefined, gearChoice: string, hasFocus?: boolean, interests: object, typed: object}}
 */
function previewChoices(field, request) {
	const value = (name) => field(name)?.value;
	const synergy = value("synergy") ?? "auto";
	const focus = field("focus");
	const forte = field("forte");
	return {
		synergy: synergy === "auto" ? undefined : (synergy || null),
		gearChoice: value("gearGrade") ?? "auto",
		...(focus ? { hasFocus: Boolean(focus.value) } : {}),
		// As interestPlan reads the dialog's.
		interests: { interests: value("interests"), interestUse: value("interestUse") },
		typed: {
			...(forte ? { forte: Boolean(forte.checked) } : {}),
			multitasking: Boolean(field("multitasking")?.checked),
			discretionary: requestDiscretionary(request),
			unnamed: num(value("unnamed"))
		}
	};
}

/**
 * The roll dialog's fields its check's rules read (chosenRules), as they stand: the boxes ticked, the focus, the item
 * it's made with and whether it's a retry.
 * @param {HTMLElement} root
 * @returns {Record<string, string|boolean>}
 */
function ruleFields(root) {
	const values = formValues(root);
	return Object.fromEntries(Object.entries(values).filter(([name]) => name.startsWith("featRules.") || ["focus", "madeWith", "retry"].includes(name)));
}

/**
 * Wire the roll dialog's parts (registerCheckDialogPart), its read-out of the roll with Table 7.1's odds (p399), which
 * count the check modifiers the parts bring, and its Advanced fold (M184; module/actions/check-dialog.js).
 * @param {Actor} actor
 * @param {string} skill
 * @param {CheckDialogPart[]} parts Those the dialog shows.
 * @param {string[]} extraTags Tags the check gains as it's made.
 * @param {object} preview What the read-out reads besides the dialog's choices, as previewCheck takes it: whom the check
 *   is aimed at, the Dramatic Conflict, the forced mode, and the roller's rule context (`roller`, rollerContext's), with
 *   the GC's `request`, whose modifier counts.
 * @param {object} [shown] What decides which of the fold's controls the chosen check takes (M187; checkOptionsShown):
 * @param {boolean} [shown.bribeable=false] The roll may be swapped for a Bribe at all.
 * @param {boolean} [shown.building=false] The roll sizes its own Project Investment.
 * @param {object|null} [shown.group] The group check it belongs to, which may make it a Cross-Check.
 * @param {string[]} [shown.untypedTags] The tags an untyped check carries.
 * @param {{index: number, ref: string}[]} [shown.boxes] The dialog's rule boxes (ruleToggles), shown while the chosen check
 *   asks them (module/actions/rule-boxes.js).
 * @returns {(event: Event, dialog: foundry.applications.api.DialogV2) => void}
 */
function wireCheckDialog(actor, skill, parts, extraTags, { roller, request = null, rulesFor = null, ...preview }, {
	bribeable = false, building = false, group = null, untypedTags = [], boxes = []
} = {}) {
	return (event, dialog) => {
		const root = dialog.element.querySelector(".spycraft-check-dialog");
		if (!root) return;
		const field = (name) => root.querySelector(`[name="${name}"]`);
		const chosen = () => parseCheckChoice(field("check")?.value);
		// Bumped by a part that changes the character itself (I Can Swim's rank bought, F-190), so nothing kept from before
		// it is read again.
		let epoch = 0;
		// The rules of the chosen check as the roll reads the dialog's choices (rulesFor: the boxes ticked, the focus and
		// item picked, a retry), or else those that certainly apply; and the check with them and the dialog's choices.
		const ruleChoices = () => `${epoch}|${rulesFor ? JSON.stringify(ruleFields(root)) : ""}`;
		const rulesOf = memoByChoice(chosen, (check, attribute) => (rulesFor
			? rulesFor({ ...ruleFields(root), check: field("check")?.value ?? "" })
			: quickRules(actor, skill, check ? findCheck(skill, check) : null, attribute ?? "", { aimedAt: preview.aimedAt, roller })), ruleChoices);
		const previewOf = memoByChoice(chosen, (check, attribute) => (attribute
			? previewCheck(actor, skill, check, attribute, { ...preview, ...previewChoices(field, request), featRules: rulesOf(), quiet: true }) : null),
		() => `${ruleChoices()}|${JSON.stringify(previewChoices(field, request))}`);
		const bonus = (extra = 0) => {
			const value = previewOf()?.bonus ?? null;
			return value === null ? null : value + extra;
		};
		let update = () => {};
		const helpers = { actor, skill, field, chosen, bonus, effects: () => rulesOf().effects, extraTags, refresh: () => {
			epoch++;
			update();
		} };
		// The parts listen first, so a part's own reaction to a change comes before the read-out is worked out again.
		const wired = parts.map((part) => part.render?.(root, helpers) ?? {});
		// A form built off the page (quickForm) shows nothing, so the costly bonus isn't worked out for it.
		const shown = root.isConnected;
		const fold = shown ? wireAdvancedFold(root, dialog) : { refresh: () => {} };
		// The mode the roll would be made in, and the controls the chosen check takes (M187), as rollSkillCheck reads them.
		const forced = preview.forcedMode ?? null;
		let mode = "active";
		const options = shown ? wireCheckOptions(root, () => {
			const { check } = chosen();
			const row = check ? findCheck(skill, check) : null;
			const { effects } = rulesOf();
			const kept = withoutTags(taggedRow(row, { gained: extraTags, untyped: untypedTags }), effects.dropTags);
			const crossCheck = crossCheckFor(row, effects, group);
			const madeActive = Boolean(field("crossCheck")?.checked) && crossCheckOffered(row, { forced, crossCheck });
			mode = checkModeFor(effects, { forced, crossCheck: madeActive, row });
			return checkOptionsShown(row, { forced, mode, crossCheck, tags: kept?.tags ?? [], bribeable, building });
		}) : { refresh: () => {} };
		if (shown) wireModifierGuide(root, dialog);
		update = () => {
			for (const part of wired) part.refresh?.();
			// Only the boxes the chosen check still asks (F-087, F-214): one bound to another check, or that applies by itself
			// on this one, is hidden and unticked before the read-out counts the ticks.
			if (rulesFor) showOfferedBoxes(root, boxes, rulesOf().offered);
			if (shown) {
				// Shown and hidden before the read-out and the fold's count, so a control just hidden and reset isn't counted.
				options.refresh();
				fillModeNote(root, mode, Boolean(forced));
				// The parts' modifiers, each by its name, so the read-out's parts add up to its total (F-025).
				const named = dialogPartModifiers(wired);
				const modifier = named.reduce((total, entry) => total + entry.value, 0);
				const made = previewOf();
				fillReadout(root, {
					take: Number(field("take")?.value) || 0, bonus: made ? made.bonus + modifier : null,
					modifiers: [...(made?.modifiers ?? []), ...named], dc: parseDc(field("dc")?.value),
					// The odds hold to the result cap, as the roll does (p90; F-050), and count a sure success (F-210).
					cap: made?.cap ?? null, threat: made?.threat ?? 20, error: made?.error ?? 1, autoSucceed: made?.autoSucceed ?? 0
				});
			}
			fold.refresh();
		};
		onDialogChange(root, () => update());
		update();
	};
}

/**
 * @typedef {object} RollRequest What the GC asked for, from a request card (module/chat/request-card.js).
 * @property {string} message    The request card's id.
 * @property {number|null} dc
 * @property {boolean} hideDc     The DC stays off the roll; the GC's client sets it on the card after.
 * @property {number} threat      Threat range increase.
 * @property {number} error       Error range increase.
 * @property {number} modifier    A discretionary modifier (p94).
 * @property {string|null} mode   The mode forced on the roll, if any.
 * @property {string|null} [target] The uuid of the character the GC aimed the check at, if any (F-075).
 * @property {() => boolean} [stillOpen] Whether the agent may still make it, asked once the dialog closes, since
 *   another roll for them may have come in meanwhile. It warns the user when not.
 */

/**
 * How long a retry of a failed try must still wait, as words, or "" when it may be made now (p104; M141).
 * @param {{at: number|null, seconds: number}} failed lastFailure's.
 * @returns {string}
 */
function retryWaitText(failed) {
	const wait = retryWait(retryReadyAt(failed), game.time.worldTime);
	return wait ? unitText(wait.count, wait.unit) : "";
}

/**
 * Whether a requested roll may no longer be made, now its dialog has closed.
 * @param {RollRequest|null|undefined} request
 * @returns {boolean}
 */
export const requestClosed = (request) => Boolean(request?.stillOpen && !request.stillOpen());

/**
 * What a roll dialog shows of the GC's request: the DC, which the player
 * can't change, and the adjustments.
 * @param {RollRequest|null|undefined} request
 * @returns {{dc: string, adjustments: string}|null}
 */
export function requestNote(request) {
	if (!request) return null;
	return {
		dc: request.hideDc ? t("spycraft.rollRequest.dcHidden") : String(request.dc ?? t("spycraft.check.dcUnknown")),
		adjustments: requestAdjustments(request).join(" · ")
	};
}

/**
 * The threat, error and modifier a request adds, each as a short label.
 * @param {{threat: number, error: number, modifier: number}} request
 * @returns {string[]}
 */
export const requestAdjustments = (request) => [
	request.threat ? t("spycraft.rollRequest.threatPart", { value: signed(request.threat) }) : "",
	request.error ? t("spycraft.rollRequest.errorPart", { value: signed(request.error) }) : "",
	request.modifier ? t("spycraft.rollRequest.modifierPart", { value: signed(request.modifier) }) : ""
].filter(Boolean);

/**
 * The DC a roll goes out with: the GC's for a requested roll, none while they
 * keep it hidden, or else the one typed in the dialog.
 * @param {RollRequest|null|undefined} request
 * @param {unknown} typed
 * @returns {number|null}
 */
export const requestDc = (request, typed) => (!request ? parseDc(typed) : request.hideDc ? null : request.dc ?? null);

/**
 * A roll's discretionary modifier: the GC's, for a requested roll (p94). The dialogs ask for none (M187).
 * @param {RollRequest|null|undefined} request
 * @returns {number}
 */
export const requestDiscretionary = (request) => request?.modifier ?? 0;

/**
 * The character a roll the GC asked for is aimed at: the one they named, else no one (F-075).
 * @param {RollRequest|null|undefined} request
 * @returns {Actor|null}
 */
const requestTarget = (request) => (request?.target ? fromUuidSync(request.target) ?? null : null);

/**
 * What a roll the GC asked for puts on its card: the link to the request.
 * @param {RollRequest|null|undefined} request
 * @returns {object}
 */
const requestLink = (request) => (request ? { rollRequest: { message: request.message } } : {});

/** @param {unknown} value @returns {number} A number typed into a dialog, or 0. */
export const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

/** @returns {{value: number, label: string}[]} Cover choices for a dialog, by quarters (p347). */
export const coverOptions = () => COVER_LEVELS.map((level, quarters) => ({ value: quarters, label: t(`spycraft.cover.${level}`) }));

/**
 * Roll a check's or an attack's natural d20 (p90), or stand in for it when taking 10 or 20 (p99). A rule may make it a
 * natural 20 (One in a Million, 10-Second Solution, p43, p51), and rolled twice it keeps the better and names the other
 * (`rolledTwice`; Eye for Detail, Million Dollar Skill, p73, p82; module/rules/check-feats.js keptNatural).
 * @param {object} [options]
 * @param {0|10|20} [options.take=0]
 * @param {boolean} [options.natural20=false] A natural 20 the rules make, which comes before taking 10 or 20.
 * @param {boolean} [options.twice=false]
 * @param {boolean} [options.shown=false] That natural 20 still posts a Roll of 20, as an attack's card shows its die.
 * @returns {Promise<{natural: number, roll: Roll|null, rolledTwice?: {kept: number, other: number}}>}
 */
export async function naturalD20({ take = 0, natural20 = false, twice = false, shown = false } = {}) {
	if (natural20) return { natural: 20, roll: shown ? await new Roll("20").evaluate() : null };
	if (take) return { natural: take, roll: null };
	const roll = await new Roll("1d20").evaluate();
	if (!twice) return { natural: roll.total, roll };
	const second = await new Roll("1d20").evaluate();
	const kept = keptNatural(roll.total, second.total);
	return { natural: kept.natural, roll: kept.keptSecond ? second : roll, rolledTwice: { kept: kept.natural, other: kept.other } };
}

/**
 * A skill check's natural roll as its rules have it (naturalD20), or none when no die is rolled: a skipped check (M108),
 * or an earlier critical success's result kept (M116).
 * @param {0|10|20} take
 * @param {{autoNatural20?: boolean, rollTwice?: boolean}} effects The check's rule effects.
 * @param {object} [options]
 * @param {boolean} [options.skip=false] No die is rolled.
 * @returns {Promise<{natural: number|null, roll: Roll|null, rolledTwice?: {kept: number, other: number}}>}
 */
const rollNatural = async (take, effects, { skip = false } = {}) => (skip ? { natural: null, roll: null }
	: naturalD20({ take, natural20: Boolean(effects.autoNatural20), twice: Boolean(effects.rollTwice) }));

/**
 * A skill's focuses in play: an agent's derived ones, which add an alternate identity's Profession focus while they're
 * in it (p211; M86), else the character's own.
 * @param {Actor} actor
 * @param {string} skill
 * @returns {string[]}
 */
const focusesOf = (actor, skill) => [...(actor.system.skills?.[skill]?.focusesInPlay ?? actor.system.skills?.[skill]?.focuses ?? [])];

/** What names the focus a character's check with a skill must be made with, registered at init (registerCheckFocus). */
const FOCUS_RESOLVERS = [];

/**
 * Register what names the one focus a character's check with a skill counts with, such as a driver's vehicle's
 * category for their Maneuver check (Table 4.71, p291; module/actions/vehicles.js). Answers at once, null for none.
 * @param {(actor: Actor, skill: string) => string|null} resolver
 */
export function registerCheckFocus(resolver) {
	FOCUS_RESOLVERS.push(resolver);
}

/**
 * The focuses a character's check with a skill may count (p100): only the one the situation names, if held (a
 * driver's vehicle's, Table 4.71, p291; F-046), else all in play. A skill that isn't a focus skill takes a focus named
 * for it from Drive: a personal vehicle is driven with Acrobatics, its focuses from Drive (Table 4.71's footnote, p110).
 * Only an agent's is judged: an NPC's stat block rarely names a focus (untrainedDriver).
 * @param {Actor} actor
 * @param {string} skill
 * @returns {{focuses: string[], required: string|null, borrowed: boolean}}
 */
function countingFocuses(actor, skill) {
	const required = FOCUS_RESOLVERS.map((resolver) => resolver(actor, skill)).find(Boolean) ?? null;
	const borrowed = Boolean(required) && !SKILLS[skill]?.focus && actor.type === "agent";
	return { focuses: focusesThatCount(focusesOf(actor, borrowed ? "drive" : skill), required), required, borrowed };
}

/**
 * @param {Actor} actor
 * @returns {Record<string, string[]>} Focuses in every focus skill, for synergy limited to some.
 */
const focusesBySkill = (actor) => Object.fromEntries(Object.entries(actor.system.skills)
	.filter(([, skill]) => skill.focuses).map(([key]) => [key, focusesOf(actor, key)]));

/**
 * The best synergy a check gets without the player choosing (p94).
 * @param {Actor} actor
 * @param {object|null} row
 * @param {string[]} [extra=[]] Skills a rule lets lend synergy too, such as Tactics to a cooperating
 *   side in a Dramatic Conflict (p365).
 * @returns {string|null}
 */
const autoSynergy = (actor, row, extra = []) => automaticSynergy(
	extra.length ? { ...(row ?? {}), synergy: [...(row?.synergy ?? []), ...extra] } : row,
	ranksBySkill(actor),
	focusesBySkill(actor)
);

/** The dialog's gear choices: the agent's own gear, none, or a kit grade. */
const gearOptions = () => [
	{ value: "auto", label: t("spycraft.check.gearAuto") },
	{ value: "0", label: t("spycraft.check.gearNone") },
	{ value: "1", label: t("spycraft.check.gearHave") },
	...[2, 3].map((grade) => ({ value: String(grade), label: t("spycraft.check.gearKit", { grade }) }))
];

/**
 * A check's row with the tags it carries as it's made: those it gains besides its row's (an Innuendo sender's Hands-On,
 * p160; M116), or an untyped check's own, such as a Dramatic Conflict's (p370–389). Null for an untyped check with none.
 * @param {object|null} row
 * @param {object} [tags]
 * @param {string[]} [tags.gained] Tags a check with a row gains.
 * @param {string[]} [tags.untyped] Tags an untyped check carries.
 * @returns {object|null}
 */
function taggedRow(row, { gained = [], untyped = [] } = {}) {
	if (!row) return untyped.length ? { tags: untyped } : null;
	return gained.length ? { ...row, tags: [...new Set([...row.tags, ...gained])] } : row;
}

/**
 * What an agent's gear and armor do to a check: a kit's modifier and cap, or
 * the no-gear penalty (p103, p215); armor's check penalty on a check with the
 * ACP tag (p103), and a helmet's on one with the Vision tag (p235).
 * @param {Actor} actor
 * @param {object|null} row The check's row as its rules leave it (withoutTags).
 * @param {string} gearChoice The dialog's gear choice, or "auto".
 * @param {string[]} [dropped=[]] Gear the feats free the check from (Bandage's First Aid Kit, p174): rollRules' `dropGear`.
 * @returns {{gear: {fails: boolean, name: string, gear: number}, kitItem: string|null, choices: {kit: number, capBonus: number, armor: number}}}
 *   `kitItem` is the owned kit the check is made with, if any: a miniature one raises the cap (p281), and a shoddy,
 *   sabotaged or faulty one widens the error range (p130, p405).
 */
function gearChoices(actor, row, gearChoice, dropped = []) {
	// An NPC's gear picks aren't items (p445), so it's taken to have what a check needs unless the GC says otherwise.
	const choice = gearChoice === "auto" && actor.type === "npc" ? "1" : gearChoice;
	// Freed of the gear, the check takes no penalty for going without it, whatever the dialog's choice says, while a kit
	// used still adds its grade (Spider Basics' climb, p198; F-129). A row may name its gear as a list.
	const freed = Boolean(row) && [row.gear, row.gearBonus].flat().some((name) => name && dropped.includes(name));
	const gear = checkGearEffect({ row, kits: actor.system.loadout?.kits ?? {}, choice, freed });
	const tagged = (tag) => Boolean(row?.tags.includes(tag));
	const armor = (tagged("ACP") ? (actor.system.armorCheckPenalty ?? 0) : 0) + (tagged("VIS") ? (actor.system.visionPenalty ?? 0) : 0);
	// A miniature kit's Result cap boost raises the kit's result cap modifier (p281).
	const withKit = actor.type === "agent" && choice !== "0" && !gear.fails && gear.gear >= 0
		&& takesGear(row);
	const kitItem = withKit ? kitFor(row, actor.system.loadout?.kits, actor.system.loadout?.kitItems) : null;
	const miniatureCap = kitItem ? actor.items.get(kitItem)?.system.miniature?.cap ?? 0 : 0;
	return { gear, kitItem, choices: { kit: gear.gear, capBonus: gear.cap + miniatureCap, armor } };
}

/**
 * Whether a shaken character's take 10 or 20 is refused (p344), warning if so.
 * @param {boolean|undefined} noTake The character's conditions bar taking 10 or 20.
 * @param {number} take 0, 10 or 20.
 * @returns {boolean}
 */
export function shakenBarsTake(noTake, take) {
	if (!take || !noTake) return false;
	warn("spycraft.check.cantTake.shaken", { take });
	return true;
}

/**
 * A character's conditions for a check with one skill: a Berserker Mastery rage leaves Intimidate open, which the
 * enraged condition's bar on Language checks would shut (p186, p343; F-271).
 * @param {Actor} actor
 * @param {object|null} mods
 * @param {string|undefined} skill
 * @returns {object|null}
 */
const rageLifted = (actor, mods, skill) => (skill === "intimidate" && actor?.system?.featEffects?.rageIntimidate ? rageIntimidateMods(mods) : mods);

/**
 * A result cap held to a situation's highest (module/rules/surveillance.js recordingCap; a recording, p288).
 * @param {number|null} cap Null for none.
 * @param {number|null|undefined} capMax
 * @returns {number|null}
 */
const cappedBy = (cap, capMax) => (Number.isFinite(capMax) ? recordingCap(cap, capMax) : cap);

/**
 * What the agent's conditions, and those of whoever the check is aimed at, do to a check (p342–344), with the
 * circumstances around them: being underwater (p351), and the light on a Vision-tagged check as the map shows it
 * (Table 5.14, module/actions/map-reading.js).
 * @param {Actor} actor
 * @param {object|null} row
 * @param {string} attribute
 * @param {object} [options]
 * @param {Actor|null} [options.aimedAt]
 * @param {object|null} [options.kept=row] The row as the roller's rules leave it (withoutTags): the penalties are read
 *   from its tags (Spider Basics' Hands-On and Vision, p198), while what a condition rules out still holds by the row's own.
 * @param {boolean} [options.senseRange=true] Whether the distance to whom it's aimed at counts in sight and hearing.
 * @param {boolean} [options.steady=false] The rules leave stress's shaken numerals out (Hard-Wired, p39).
 * @param {number|null} [options.visualIncrement] A visual range increment a fiberscope sets (p288).
 * @param {number[]} [options.ignoredVisual] Visual range increments whose penalty binoculars ignore (p214; M120).
 * @returns {{noTake: boolean, blocked: boolean, senses: ReturnType<typeof senseModifier>, choices: {conditions: number, capPenalty: number, skillRule: string|null}}}
 */
function conditionChoices(actor, row, attribute, { aimedAt = null, kept = row, senseRange = true, steady = false, visualIncrement = null, ignoredVisual = [] } = {}) {
	// Fixated, a character is blinded and deafened to all but their focus (p343), whichever side of the check they're on.
	const other = aimedAt && aimedAt !== actor ? aimedAt : null;
	// A check aimed at an invisible character is made as if blinded (p344). Hard-Wired's skills leave stress's shaken
	// numerals out (p39).
	const own = rageLifted(actor, effectsAiming(actor, other), row?.skill);
	const conditionsOf = (tags) => checkConditions(steady ? steadyModifiers(own) : own, { attribute, tags, check: row?.key ?? null, aimedAt: other ? effectsToward(other, actor) : null });
	const effect = conditionsOf(row?.tags ?? []);
	const eased = kept === row ? effect : conditionsOf(kept?.tags ?? []);
	// Underwater, every skill check but Athletics/Swim (p351).
	const underwater = row?.key === "swim" ? 0 : underwaterOf(actor);
	// The light, weather, noise and distance on a Vision- or Hearing-tagged check (Table 5.14, p352–353).
	// A fiberscope looked through sets the visual range increment (p288).
	// Binoculars in use take the 2nd and 4th visual increments' penalties off (p214).
	const senses = senseModifier(actor, { tags: kept?.tags ?? [], aimedAt: other, range: senseRange, skill: row?.skill ?? null, visualIncrement, ignoredVisual });
	return {
		noTake: effect.noTake, blocked: effect.blocked, senses,
		choices: { conditions: eased.modifier + underwater + senses.modifier, capPenalty: eased.cap, skillRule: eased.rule }
	};
}

/**
 * The attribute modifier a check or attack adds: without fatigue's and attribute damage's toll on the score when the
 * roller's rules say so (a check's `steadyCheck`, Hard-Wired, p39; an attack's `steadyAttack`, Tunnel Vision, p82;
 * module/rules/endurance.js strainOf).
 * @param {Actor} actor
 * @param {string} attribute
 * @param {boolean} [steady] Whether the rules steady it.
 * @returns {number}
 */
export function steadyAttributeMod(actor, attribute, steady) {
	const score = actor.system.attributes[attribute];
	return (steady ? score?.steadyMod ?? score?.mod : score?.mod) ?? 0;
}

/**
 * A character's underwater penalty (p351), or 0 when they aren't underwater or are at home there (aquatic, p448).
 * @param {Actor} actor
 * @returns {number}
 */
export function underwaterOf(actor) {
	if (!actor?.statuses?.has("underwater") || actor.system.traits?.includes("aquatic")) return 0;
	return underwaterPenalty(actor.system.skills?.athletics?.ranks ?? 0);
}

/**
 * Whether a cooperative check's helper's rules give the leader's check the CrossCheck tag too (Ambush Basics, p195).
 * @param {Actor|null} actor
 * @param {string} skill
 * @param {string} check
 * @returns {boolean}
 */
export function givesCrossCheck(actor, skill, check) {
	const row = actor && check ? findCheck(skill, check) : null;
	return Boolean(row) && tagsCrossCheck(quickRules(actor, skill, row, row.attributes[0]).effects, row);
}

/**
 * What the roller's rules and statuses do to a check's error range and the price of its threat (changes `assembled` in
 * place): a threat that costs fewer dice, never below 0 (Ambush Supremacy, Grand Skill Mastery, Home Turf, p195, p202,
 * p209), and a Black Cat's curse, 2 more error range and with Tough Luck 1 die more a threat (p191, p193).
 * @param {{threatCost: number, error: number}} assembled
 * @param {{effects: object}} featRules
 * @param {Actor} actor
 */
function ruleCosts(assembled, featRules, actor) {
	const costs = conditionCosts(actor.system.conditionEffects);
	const change = costs.threatCost - (Number(featRules.effects.threatCostCut) || 0);
	if (change) assembled.threatCost = Math.max(0, assembled.threatCost + change);
	assembled.error += costs.error;
}

/**
 * A character's own bonus with a skill and attribute, from the sheet's bonuses (the best one without that attribute's).
 * @param {Actor} actor
 * @param {string} skill
 * @param {string} [attribute]
 * @returns {number|null} Null without any bonus with the skill.
 */
export const skillBonusWith = (actor, skill, attribute) => bonusWith(actor.system.skills?.[skill]?.bonuses, attribute);

/**
 * Whether a contest's roller sets their result to the other side's + 1 (Crusade p33, Master Thief p40; M108): asked
 * when a `declareResult` rule with a use left fits the check, since a contest's check has no dialog.
 * @param {ReturnType<typeof rollRules>} featRules The quick check's, which offer no rule without a use left (splitRules).
 * @returns {Promise<object|null>} The rule taken, or null.
 */
async function askDeclare(featRules) {
	// Only those made for opposed checks; Long Con's are for a Complex Task's or a conflict's (p70).
	const entry = featRules.offered.find((offer) => offer.rule?.key === "declareResult" && offer.rule.when?.opposed === true);
	if (!entry) return null;
	return (await confirm(entry.name, t("spycraft.sureSuccess.declareAsk", { name: entry.name }))) ? entry.rule : null;
}

/**
 * The rules of a check made with no dialog: only those that certainly apply, since nobody is asked.
 * @param {Actor} actor
 * @param {string} skill
 * @param {object|null} row
 * @param {string} attribute
 * @param {object} [options] As for defaultCheck.
 * @param {Actor|null} [options.aimedAt] Whom the check is aimed at, whose `against` rules count too.
 * @param {boolean} [options.opposed] A contest's opposed check (M108).
 * @param {Actor|null} [options.opponent] The contest's other side's roller, read as the check's target (M111).
 * @param {object|null} [options.roller] What the rules read of the roller, when it's already worked out (rollerContext).
 * @returns {ReturnType<typeof rollRules>}
 */
function quickRules(actor, skill, row, attribute, { tags = [], action = "", aimedAt = null, opposed = undefined, opponent = null, roller = null } = {}) {
	const tagged = taggedRow(row, { untyped: tags });
	// A contest's opposed check, with the ranks in the skill (Master Thief's 4, p40; M108).
	const contest = opposed ? { opposed: true, ranks: actor.system.skills?.[skill]?.ranks } : {};
	// Whom it's against, the contest's other side among them, as the rules read them (Absolute Certainty, p32; M111).
	const against = opponent ?? aimedAt;
	const target = against && against !== actor ? { target: targetContext(against, actor) } : {};
	// The other side's `against` rules count as the aimed-at character's do: Silver Tongue's wider error range on the Sense
	// Motive resisting its holder's Taunt (p207; F-093).
	return rollRules(actor, "skill", { ...(roller ?? rollerContext(actor)), skill, check: row?.key ?? "", attribute, tags: tagged?.tags ?? [], action, ...contest, ...target },
		{ scope: "check", target: against });
}

/**
 * What moved a check's or attack's ranges, for its card to name (F-135): the rules' changes (ruleRangeNotes) and a Black
 * Cat's curse on the roller, 2 more error range (p191).
 * @param {Actor} actor
 * @param {{rangeNotes?: object[]}} featRules As rollRules gives them.
 * @returns {{name: string, part: string, value: number}[]}
 */
export function cardRangeNotes(actor, featRules) {
	const cursed = conditionCosts(actor?.system?.conditionEffects).error;
	return [...(featRules?.rangeNotes ?? []), ...(cursed ? [{ name: t("spycraft.conditions.blackCat"), part: "error", value: cursed }] : [])];
}

/** The time a stash made with Stash It or Wired for Sound takes: a full action (p41, p50; F-207). */
const STASH_FULL_TIME = Object.freeze({ count: 1, unit: "full" });

/**
 * What a check's rules put on its card: the result it succeeds up to anyway (All Over the World and its kin,
 * p33), the natural roll it counts a lower one as (Practice Makes Perfect, p202), and whether its boosts roll 2
 * dice a die (p65): a core ability such as astute or dexterous (module/rules/classes.js) or a rule. The dialog's box for
 * it went in M187, since these cover every source.
 * @param {Actor} actor
 * @param {object} featRules As rollRules gives them.
 * @param {object} check
 * @param {string} check.attribute
 * @param {string} check.skill
 * @param {string|null} [check.check]
 * @returns {{autoSucceed?: number, naturalFloor?: number, errorCost?: number, synergyMax?: number, anyError?: boolean,
 *   boostCap?: number, challengeBonus?: number, moreAdvantages?: number, autoSucceedDc?: number, perDie: number}}
 */
function ruleCardFields(actor, featRules, { attribute, skill, check = null }) {
	const notes = cardRangeNotes(actor, featRules);
	const numbers = ruleCardNumbers(featRules.effects);
	return {
		...numbers,
		...errorCostBy(numbers.errorCost, featRules.applied),
		...(notes.length ? { rangeNotes: notes } : {}),
		perDie: featRules.effects.doubleBoost || doublesDice(actor.system.doubledDice, { attribute, skill, check, firstRound: firstRound() }) ? 2 : 1
	};
}

/**
 * What every check takes from its roller and their rules, rolled from its dialog or not (defaultCheck, rollSkillCheck):
 * its row as the rules leave its tags, the gear and armor, the conditions and the circumstances around them, an NPC's
 * qualities, the mode, and the rules' modifiers, ranges and cap.
 * @param {Actor} actor
 * @param {object|null} row The check's Table 2.9 row, or null for an untyped check.
 * @param {object|null} tagged The row with the tags it carries as it's made (taggedRow).
 * @param {string} attribute
 * @param {ReturnType<typeof rollRules>} featRules
 * @param {object} [options]
 * @param {string} [options.gearChoice="auto"] The dialog's gear choice.
 * @param {Actor|null} [options.aimedAt]
 * @param {boolean} [options.senseRange=true] As for conditionChoices.
 * @param {string|null} [options.conflict] The Dramatic Conflict's type.
 * @param {object} [options.mode] What checkModeFor reads besides the effects and the row: the forced mode, a Cross-Check
 *   made actively, and any mode chosen (the roll dialog chooses none since M187).
 * @returns {{kept: object|null, gear: ReturnType<typeof gearChoices>, conditions: ReturnType<typeof conditionChoices>,
 *   choices: object}} The row as the rules leave it, what the gear and conditions came to, and the choices as
 *   assembleCheck takes them, for the caller to add to.
 */
function baseCheckChoices(actor, row, tagged, attribute, featRules, { gearChoice = "auto", aimedAt = null, senseRange = true, conflict = null, mode = {} } = {}) {
	const { effects } = featRules;
	// The check's tags as the roller's rules leave them (Spider Basics, Mingling, p197–198).
	const kept = withoutTags(tagged, effects.dropTags);
	const gear = gearChoices(actor, kept, gearChoice, effects.dropGear);
	// The roller's conditions and the aimed-at character's: a Language check aimed at a deafened character has its result
	// cap 20 lower (p342).
	const conditions = conditionChoices(actor, tagged, attribute, {
		aimedAt, kept, senseRange, steady: Boolean(effects.steadyCheck), visualIncrement: effects.visualIncrement,
		ignoredVisual: effects.ignoredVisualIncrements ?? []
	});
	const quality = qualityChoices(actor, tagged, { conflict });
	return {
		kept, gear, conditions,
		choices: {
			mode: checkModeFor(effects, { row, ...mode }),
			// It's All Relative halves a missing focus's costs with a vehicle the roller has the feel of (p83; M99).
			focusEase: Boolean(effects.focusEase),
			// A feat may raise the check's synergy maximum (Always Get Your Man, Escape and Evasion Training, p208).
			synergyMax: effects.synergyMax ?? 0,
			// Or lift its result cap (The Dice are Hot, p191).
			noCap: Boolean(effects.noCap),
			...gear.choices,
			...conditions.choices,
			...quality,
			// The kit's, the NPC's qualities' (a trained animal's rider's, p447) and the rules' changes to the result cap and
			// the error range add up.
			capBonus: gear.choices.capBonus + quality.qualityCap + featRules.cap,
			featModifiers: featRules.modifiers,
			// Unfair Advantage's +1 to each insight bonus (p203; M111).
			insightUp: Number(actor.system.featEffects?.insightUp) || 0,
			threatIncrease: featRules.threat,
			errorIncrease: quality.errorIncrease + featRules.error,
			// A rule's cut that stops at 1 (Mark of a Professional, the Skill Masteries, p32–53, p202; F-184).
			errorToOne: featRules.errorToOne ?? 0
		}
	};
}

/**
 * Put a check together from its choices (module/rules/checks.js assembleCheck), the attribute modifier steadied as the
 * rules say (Hard-Wired, p39).
 * @param {Actor} actor
 * @param {string} skill
 * @param {object|null} row
 * @param {string} attribute
 * @param {ReturnType<typeof rollRules>} featRules
 * @param {object} choices
 * @returns {ReturnType<typeof assembleCheck>}
 */
const assembleWith = (actor, skill, row, attribute, featRules, choices) => assembleCheck({
	skill: { ...actor.system.skills[skill], focusSkill: SKILLS[skill].focus },
	attributeMod: steadyAttributeMod(actor, attribute, featRules.effects.steadyCheck),
	check: row ?? {},
	ranksBySkill: ranksBySkill(actor),
	choices
});

/**
 * What follows a check's assembly, rolled from its dialog or not (changes `assembled` in place): a henchman or mastermind
 * it's aimed at threatens less often and costs more to activate (p449–450), then the roller's rules and statuses price
 * its threat and widen its error range (ruleCosts).
 * @param {object} assembled
 * @param {ReturnType<typeof rollRules>} featRules
 * @param {Actor} actor
 * @param {Actor|null} aimedAt
 * @returns {ReturnType<typeof againstVillain>} For the card's note.
 */
function settleCosts(assembled, featRules, actor, aimedAt) {
	const villain = againstVillain(assembled, aimedAt, actor);
	ruleCosts(assembled, featRules, actor);
	return villain;
}

/**
 * Hold a check's result cap to its situation's highest (a recording's, p288), whatever lifts it, and refuse the check
 * with a cap below 5, which bars it until the cap rises again (p90), warning if so. Changes `assembled` in place.
 * @param {{cap: number|null}} assembled
 * @param {number|null|undefined} capMax
 * @returns {boolean} Whether it's refused.
 */
function capRefused(assembled, capMax) {
	assembled.cap = cappedBy(assembled.cap, capMax);
	if (!capTooLow(assembled.cap)) return false;
	warn("spycraft.check.capTooLow", { cap: assembled.cap });
	return true;
}

/**
 * Refuse a roll with a warning.
 * @param {string} key
 * @param {object} [data]
 * @returns {null} What a roll that isn't made gives.
 */
function refuseRoll(key, data) {
	warn(key, data);
	return null;
}

/**
 * Update an actor, unless the update changes nothing.
 * @param {Actor} actor
 * @param {object} update
 */
async function updateIfAny(actor, update) {
	if (Object.keys(update).length) await actor.update(update);
}

/**
 * A check put together with the usual choices and no dialog: the focus if the
 * character has one, the best listed synergy, their own gear and armor, their
 * conditions and an NPC's qualities. Group checks pick a team's roller by it
 * (p93), contests roll it (rollQuickCheck), and the roll dialog's odds read it (previewCheck).
 * @param {Actor} actor
 * @param {string} skill
 * @param {object|null} row The check's Table 2.9 row, or null for an untyped check.
 * @param {string} attribute
 * @param {object} [options]
 * @param {string[]} [options.tags] Tags an untyped check carries, such as a stand off's Vision (p362).
 * @param {string} [options.action]
 * @param {object} [options.featRules] The check's rules, as quickRules gives them.
 * @param {Actor|null} [options.aimedAt] Whom the check is against: their conditions, and how far off they stand.
 * @param {boolean} [options.senseRange=true] Whether that distance counts (rollQuickCheck's).
 * @param {{type?: string, synergy?: string[], modifier?: number}|null} [options.conflict] The Dramatic Conflict it's rolled
 *   in: its type, for an NPC's qualities, the skills that may lend synergy besides the check's own (p365), and its
 *   Strategy's and situation's modifier.
 * @param {string|null} [options.forcedMode] The mode the GC or a group forces (p91, p93).
 * @param {number} [options.capBonus=0] More to the result cap, such as a situation's.
 * @param {object[]} [options.modifiers=[]] More modifiers, stacked with the rules' (a situation's, situationModifiers).
 * @param {string|null} [options.synergy] The skill lending synergy, null for none; left out, the best the check lists
 *   (the roll dialog's Synergy choice, p99).
 * @param {string} [options.gearChoice="auto"] The roll dialog's gear choice.
 * @param {{discretionary?: number, unnamed?: number, forte?: boolean, multitasking?: boolean, interest?: number}} [options.typed]
 *   The roll dialog's typed modifiers and choices, as rollSkillCheck hands them on (p98).
 * @param {boolean} [options.hasFocus] Whether the focus counts (the roll dialog's Focus); left out, whether the character
 *   has one. An alternate identity's Profession focus counts while the agent is in it (p211; M86).
 * @param {{error: number, threat: number}|null} [options.baseRanges] The ranges the check starts from, where they aren't
 *   a skill check's (rollQuickCheck's).
 * @returns {object} As assembleCheck.
 */
export function defaultCheck(actor, skill, row, attribute, {
	tags = [], action = "", featRules = quickRules(actor, skill, row, attribute, { tags, action }), aimedAt = null, senseRange = true,
	conflict = null, forcedMode = null, capBonus = 0, modifiers = [], synergy, gearChoice = "auto", typed = {},
	hasFocus = countingFocuses(actor, skill).focuses.length > 0, baseRanges = null
} = {}) {
	// A focus taken from Drive, for a personal vehicle's Acrobatics (Table 4.71's footnote, p110; F-046).
	const { borrowed } = countingFocuses(actor, skill);
	const base = baseCheckChoices(actor, row, taggedRow(row, { untyped: tags }), attribute, featRules, {
		gearChoice, aimedAt, senseRange, conflict: conflict?.type ?? null, mode: { forced: forcedMode }
	});
	return assembleWith(actor, skill, row, attribute, featRules, {
		...base.choices,
		...typed,
		baseRanges,
		hasFocus,
		borrowedFocus: borrowed,
		// For Multitasking's penalty.
		resolveRanks: actor.system.skills.resolve?.ranks ?? 0,
		synergy: synergy === undefined ? autoSynergy(actor, row, conflict?.synergy ?? []) : synergy,
		// A conflict's Strategy and situation (p365–390), as the rolled check counts them, so the roll dialog's read-out
		// shows the whole bonus (F-045).
		conflict: conflict?.modifier ?? 0,
		capBonus: base.choices.capBonus + capBonus,
		featModifiers: [...base.choices.featModifiers, ...modifiers, ...conflictCalled(conflict)]
	});
}

/**
 * A called Strategy's penalty on a side's check, named on its own line rather than lumped into the conflict's
 * modifier (Driving Instincts, p194–195; F-085).
 * @param {{called?: number}|null|undefined} conflict
 * @returns {object[]}
 */
const conflictCalled = (conflict) => (conflict?.called ? [{ label: "conflict", name: t("spycraft.conflict.modifiers.called"), value: conflict.called }] : []);

/**
 * What a henchman or mastermind the check is aimed at does to it (p449–450): the threat range narrows and a critical
 * success costs more dice. Changes `assembled` in place.
 * @param {{threat: number, threatCost: number}} assembled
 * @param {Actor|null|undefined} aimedAt
 * @param {Actor} actor The roller, who isn't aimed at themself.
 * @returns {{rank: string, cut: number, extraCost: number}|null} For the card's note; null when nothing changed.
 */
function againstVillain(assembled, aimedAt, actor) {
	if (!aimedAt || aimedAt === actor || aimedAt.type !== "npc") return null;
	const changed = villainCheck(assembled, aimedAt.system.criticalDefense);
	if (!changed.cut && !changed.extraCost) return null;
	assembled.threat = changed.threat;
	assembled.threatCost = changed.threatCost;
	return { rank: aimedAt.system.villain, cut: changed.cut, extraCost: changed.extraCost };
}

/**
 * Roll a check put together as defaultCheck does, with no dialog, and post
 * its card, which action dice may still boost. Contests (p98), Initiative
 * actions and a Triumph's Morale checks roll this way. Nobody takes 10 or 20
 * here (p93).
 * @param {Actor} actor
 * @param {object} input
 * @param {string} input.skill
 * @param {string|null} [input.check] The Table 2.9 check's key, or null for an untyped check.
 * @param {string} input.attribute
 * @param {string[]} [input.tags] Tags an untyped check carries.
 * @param {{label: string, value: number}[]} [input.modifiers] More modifiers, applied.
 * @param {number|null} [input.dc]
 * @param {string} [input.reason]
 * @param {object} [input.extra] Merged into the card's state.
 * @param {string} [input.action] The action the check is made for (a key of ACTIONS, or a contest's own such as
 *   "feintResist"), which feats may name; an ACTIONS key brings its error range (Table 5.15, p354–355).
 * @param {number} [input.errorIncrease=0] More error range, such as Table 2.31 gives a target resisting a request.
 * @param {{error: number, threat: number}|null} [input.baseRanges] The ranges the check starts from in place of a skill
 *   check's, such as a squeeze's or swallow's in a grapple (p451). What widens or narrows them is added on top.
 * @param {Actor|null} [input.aimedAt] Whom the check is against, for the situations that count here: an earlier
 *   threat or error against the same character (module/actions/check-tags.js).
 * @param {boolean} [input.senseRange=true] Whether the distance to them counts in sight and hearing increments; not
 *   where the check's own table counts it (Table 2.43's 30 ft. at a time).
 * @param {Actor|null} [input.opponent] A contest's other side, whom the rules read as the target (M111).
 * @param {boolean} [input.opposed=false] An opposed check outside a contest, such as a social check's opposition (M111).
 * @param {number|null} [input.otherResult] An opposed check's other side's result, rolled already (a social check's
 *   opposition): Crusade and Master Thief may set this one's result 1 over it (p33, p40; F-259).
 * @returns {Promise<ChatMessage|null>} Null when it isn't rolled.
 */
export async function rollQuickCheck(actor, {
	skill, check = null, attribute, tags = [], modifiers = [], dc = null, reason = "", extra = {}, action = "", errorIncrease = 0,
	aimedAt = null, senseRange = true, opponent = null, opposed = false, otherResult = null, baseRanges = null
}) {
	if (!actor.system.skills?.[skill]) return refuseRoll("spycraft.contest.noSkill", { name: actor.name });
	const row = check ? findCheck(skill, check) : null;
	// A paralyzed character makes no Str or Dex checks, nor a bound one any with the Grasp or Hands-On tags (p342–344).
	if (checkConditions(rageLifted(actor, actor.system.conditionEffects, skill), { attribute, tags: row?.tags ?? tags, check: row?.key ?? check }).blocked) {
		return refuseRoll("spycraft.check.conditionBlocked", { name: actor.name });
	}
	// The rules of the character it's aimed at count too, such as Face in the Crowd's to an observer (p68).
	const featRules = quickRules(actor, skill, row, attribute, { tags, action, aimedAt, opposed: Boolean(extra?.contest) || opposed, opponent });
	// The situations that count without a dialog, such as an earlier threat or error lingering (p148, p151, p160), or
	// Stone Cold's drops on an Intimidate check (p207).
	const situation = await checkSituation(actor, skill, row?.key ?? null, {
		aimedAt, opponent, quick: true, typedDc: dc, skill, check: row?.key ?? null, attribute, featRules, ruleEffects: featRules.effects,
		tags: taggedRow(row, { untyped: tags })?.tags ?? []
	}, "quick");
	if (situation === false) return null;
	// An earlier critical success's result, kept without a roll (p148–170; M116).
	const kept = situation?.kept ?? null;
	// Crusade and Master Thief set a contest's result to the other side's + 1 (p33, p40; M108). A contest's check has no
	// dialog, so it's asked here, and the use spent once it's rolled. So does an opposing check whose other side is rolled
	// already (a social check's opposition, F-259): its result is set from that one's, which stands as the card's DC.
	const declaring = extra?.contest || (opposed && otherResult != null) ? await askDeclare(featRules) : null;
	if (declaring && !extra?.contest && otherResult != null) dc = otherResult;
	const assembled = defaultCheck(actor, skill, row, attribute, {
		tags, action, featRules, aimedAt, senseRange, capBonus: situation?.cap ?? 0, modifiers: situationModifiers(situation), baseRanges
	});
	const applied = [...modifiers, ...(situation?.modifier ? [{ label: "unnamed", value: situation.modifier }] : [])]
		.filter((modifier) => modifier.value);
	// The action's own error range comes with it (Table 5.15, p354–355; M150): a Feint's, a Diversion's, a Joint Action's.
	const added = errorIncrease + (ACTIONS[action]?.error ?? 0) + (situation?.error ?? 0);
	// A check aimed at a henchman or mastermind threatens less often, and costs more to activate (p449–450).
	const villain = settleCosts(assembled, featRules, actor, aimedAt);
	if (capRefused(assembled, situation?.capMax)) return null;
	const { natural, roll, rolledTwice } = await rollNatural(0, featRules.effects, { skip: Boolean(kept) });
	const declaredUses = declaring ? await spendRuleUses(actor, [declaring]) : [];
	return postCheckCard(actor, {
		actor: actor.uuid,
		skill,
		check,
		attribute,
		focus: "",
		...(declaring ? { declared: true, ...(declaredUses.length ? { ruleUses: declaredUses } : {}) } : {}),
		...(rolledTwice ? { rolledTwice } : {}),
		...assembled,
		bonus: assembled.bonus + applied.reduce((sum, modifier) => sum + modifier.value, 0),
		// A cut (a Morale threat's -1) stops at 1, as on a check rolled from the sheet.
		error: Math.max(0, (added < 0 ? narrowedError(assembled.error, -added) : assembled.error + added) + (situation?.errorToZero ?? 0)),
		modifiers: [...assembled.modifiers, ...applied.map((modifier) => ({ ...modifier, applied: true }))],
		hailMaryCost: 0,
		natural,
		take: 0,
		dc: composeDc(dc, { addedDc: situation?.addedDc }),
		...(situation?.addedDc ? { addedDc: situation.addedDc } : {}),
		...ruleCardFields(actor, featRules, { attribute, skill, check }),
		noCritical: checkNoCritical(actor),
		reason: [reason, situation?.reason].filter(Boolean).join(" · "),
		...(villain ? { villain } : {}),
		...(kept ? { kept } : {}),
		...(situation?.state ?? {}),
		...extra
	}, roll, { context: { featRules, ruleContext: null, ticked: new Set(), quick: true, usesLeft: usesLeftFor(actor) } });
}

/**
 * An agent's bonus with a check before rolling, as defaultCheck puts it together, with what the situations registered
 * `preview` bring, such as Stone Cold's drops or a teammate's Cleaning Crew (p69, p207).
 * @param {Actor} actor
 * @param {string} skill
 * @param {string|null} checkKey
 * @param {string} attribute
 * @param {object} [options] As for defaultCheck, such as the roll dialog's target and rules.
 * @param {{interests?: string, interestUse?: string}|null} [options.interests] The roll dialog's Interests claimed, as
 *   interestPlan reads them.
 * @param {number} [options.shared=0] The Interests the targeted NPC shares.
 * @param {boolean} [options.quiet=false] Warn of nothing, as a read-out worked out on every change mustn't.
 * @returns {{bonus: number, ranks: number, modifiers: object[], cap: number|null, threat: number, error: number, autoSucceed: number}}
 *   The modifiers, result cap and ranges are the assembled check's; `autoSucceed` the highest DC it succeeds against
 *   anyway, 0 for none.
 */
export function previewCheck(actor, skill, checkKey, attribute, options = {}) {
	const row = checkKey ? findCheck(skill, checkKey) : null;
	const { tags = [], action = "", aimedAt = null, interests = null, shared = 0, quiet = false } = options;
	const featRules = options.featRules ?? quickRules(actor, skill, row, attribute, { tags, action });
	const checkTags = taggedRow(row, { untyped: tags })?.tags ?? [];
	const modifiers = previewModifiers(actor, skill, row?.key ?? null, {
		aimedAt, quick: true, preview: true, typedDc: null, skill, check: row?.key ?? null, attribute, featRules, ruleEffects: featRules.effects,
		tags: checkTags
	});
	const interest = interests ? interestPlan(actor, interests, { shared, tags: checkTags, quiet }).check : 0;
	const typed = interest ? { ...options.typed, interest } : options.typed;
	const assembled = defaultCheck(actor, skill, row, attribute, { ...options, featRules, modifiers, ...(typed ? { typed } : {}) });
	// The DC it succeeds up to anyway, as the card reads it (All Over the World and its kin, p33; F-210).
	const card = ruleCardNumbers(featRules.effects);
	return {
		bonus: assembled.bonus, ranks: actor.system.skills[skill].ranks, modifiers: assembled.modifiers, cap: assembled.cap ?? null,
		threat: assembled.threat ?? 20, error: assembled.error ?? 1, autoSucceed: Math.max(card.autoSucceed ?? 0, card.autoSucceedDc ?? 0)
	};
}

/**
 * An untyped check with a skill made with a focus, as the roll dialog previews it (previewCheck), its rules read with
 * the skill's ranks and that focus: a field of expertise's bonus counts with the key focus or the related Profession
 * focus (p86; F-244, F-246).
 * @param {Actor} actor
 * @param {string} skill
 * @param {string} attribute
 * @param {string|undefined} focus Undefined for a skill without focuses; "" for none.
 * @param {object} [known] What's already read: the actor's rules (actorRules) and rollerContext's.
 * @returns {ReturnType<typeof previewCheck>}
 */
export function focusedCheck(actor, skill, attribute, focus, { rules = actorRules(actor), roller = rollerContext(actor, { rules }) } = {}) {
	const featRules = rollRules(actor, "skill", {
		...roller, skill, check: "", attribute, tags: [], ranks: actor.system.skills[skill]?.ranks ?? 0, ...(focus !== undefined ? { focus } : {})
	}, { scope: "check", rules });
	return previewCheck(actor, skill, null, attribute, { featRules, quiet: true, ...(focus !== undefined ? { hasFocus: Boolean(focus) } : {}) });
}

/**
 * Each skill's bonus with each key attribute as the agent sheet shows it, worked out as the roll dialog first reads it
 * (previewCheck): an untyped check with the skill, the focus the dialog starts on (the first held) and the roller's
 * rules that certainly apply, so the sheet, the read-out and the card agree (F-162's kin: Electronics Familiarity,
 * Hard-Wired, Well-Rounded's cap, Field of Expertise; F-191, F-206, F-244). A rule for one check alone (a "when"
 * naming the check) isn't on the sheet.
 * @param {Actor} actor
 * @returns {Record<string, {bonuses: {attribute: string, total: number}[], resultCap: number|null, threat: number, error: number}>}
 */
export function sheetSkillTotals(actor) {
	const rules = actorRules(actor);
	const roller = rollerContext(actor, { rules });
	return Object.fromEntries(Object.entries(SKILLS).filter(([key]) => actor.system.skills?.[key]).map(([key, config]) => {
		const data = actor.system.skills[key];
		const focus = config.focus ? (focusesOf(actor, key)[0] ?? NO_FOCUS) : undefined;
		const made = config.attributes.map((attribute) => ({ attribute, check: focusedCheck(actor, key, attribute, focus, { rules, roller }) }));
		const first = made[0]?.check;
		return [key, {
			bonuses: made.map(({ attribute, check }) => ({ attribute, total: check.bonus })),
			resultCap: first?.cap ?? data.resultCap ?? null, threat: first?.threat ?? 20, error: first?.error ?? 1
		}];
	}));
}

/**
 * A preview's bonus and ranks alone, for a group check's entry, which keeps no modifiers.
 * @param {ReturnType<typeof previewCheck>} preview
 * @returns {{bonus: number, ranks: number}}
 */
export const bonusAndRanks = ({ bonus, ranks }) => ({ bonus, ranks });

/**
 * A group check's entry's bonus and ranks for a character, before anything is asked: a skill check's preview, or a
 * task-based Knowledge check's bonus (p101), with the career level standing for ranks (module/rules/knowledge.js
 * knowledgeRanks).
 * @param {Actor} actor
 * @param {{skill: string, check: string|null, attribute: string}} entry
 * @returns {{bonus: number, ranks: number}}
 */
export function groupEntryNumbers(actor, entry) {
	if (entry.skill === KNOWLEDGE_SKILL) return { bonus: knowledgeCheck(actor, { kind: entry.check }).assembled.bonus, ranks: knowledgeRanks(actor.system.careerLevel) };
	return bonusAndRanks(previewCheck(actor, entry.skill, entry.check, entry.attribute));
}

/** rollSkillCheck's first step: the checks the skill offers this character, who it's aimed at, the rules that may apply and the dialog's parts. */
async function checkOffers(state) {
	const { skill, actor, commanded, group, conflict, request, preselect, preselectAttribute, standIn, fresh,
		complexTask, presetItem, insteadOf, extraTags, presetAimedAt } = state;
	const config = SKILLS[skill];
	const data = actor.system.skills[skill];
	if (!config || !data) return { result: null };
	if (data.available === false) return { result: refuseRoll("spycraft.npc.animalCantUse", { skill: t(`spycraft.skills.${skill}`) }) };
	// An animal makes only some checks (p447), and those its trainer commands.
	const only = actor.system.animal && !commanded ? ANIMAL_CHECKS : undefined;
	const checks = checksFor(skill).filter((row) => !only || only.includes(row.key));
	// A group check's role may rule out taking 10 or 20, or force the mode (p93–94). A conflict's round is an opposed check (p365).
	const role = GROUP_ROLE_RULES[group?.role ?? conflict?.role] ?? (conflict && !conflict.prompt ? GROUP_ROLE_RULES.side : null);
	const noTake = Boolean(role?.opposed || role?.cooperative);
	// The GC may ask for a roll in a given mode (p91).
	const forceMode = request?.mode || role?.mode || null;

	// A group check may name no scripted check (""), which is the untyped choice.
	// Asked for only an attribute, it starts on a check made with that attribute (startingCheck); an animal, offered no
	// untyped check, starts on its first.
	const preselected = preselect === UNTYPED ? null
		: startingCheck(checks, { check: preselect, attribute: only ? undefined : preselectAttribute });
	// A driver's Maneuver check is made with their vehicle's focus, or none if they lack it; one they hold in another
	// category isn't offered, as it does nothing (Table 4.71, p291, p100; F-046).
	const { focuses, required: requiredFocus, borrowed: borrowedFocus } = countingFocuses(actor, skill);
	// The focus the dialog starts on: the check's own if the character has it, else their first (Field of Expertise, p86; M98).
	const focusChoice = requiredFocus ? (focuses[0] ?? NO_FOCUS)
		: focuses.includes(preselected?.focus) ? preselected.focus : (focuses[0] ?? NO_FOCUS);
	// Each forte by its focus and the part of it studied (p100); only one counts, so the dialog asks only whether one does.
	const fortes = [...(data.fortes ?? [])].map((forte) => [forte.focus, forte.detail].filter(Boolean).join(": "));
	const dice = rollerDice(actor);
	const allowedAttributes = preselected?.attributes ?? untypedAttributes(skill);
	const choiceAttribute = allowedAttributes.includes(preselectAttribute) ? preselectAttribute : allowedAttributes[0];
	// A check the GC asked for is aimed at the one they named, or no one, whoever the player has targeted since (F-075).
	const requestedAt = requestTarget(request);
	// A check an agent aims at a targeted NPC reads its disposition (p459); villains have none.
	// A check its caller aims at no one (`aimedAt: false`, a conflict's with no opponent targeted) reads no target at all.
	const noOne = presetAimedAt === false;
	const npc = actor.type !== "agent" || noOne ? null : request ? (requestedAt?.type === "npc" ? requestedAt : null) : targetedNpc();
	const disposed = npc && !npc.system.dispositionImmune ? npc : null;
	const grade = disposed?.system.dispositionToward(actor.id);
	// Any character targeted: black and white, shifts a player character or villain took instead (p408, p460). The
	// roller targeting themself aims the check at no one else.
	// A Complex Task that examines a character aims its Challenges at them, whoever is targeted (F-230).
	const aimedAt = request ? requestedAt : noOne ? null : presetAimedAt ?? targetedActor();
	const other = aimedAt && aimedAt !== actor ? aimedAt : null;
	// A check asked for by name that's made as another before anything is asked: a construct's healing (p449; M115).
	if (!standIn && preselected && preselect === preselected.key) {
		const instead = await INSTEAD.get(`${skill}.${preselected.key}`)?.(actor, { aimedAt, patient: aimedAt ?? actor });
		if (instead !== undefined) return { result: instead };
	}
	// Interests the agent shares with a targeted NPC may help win it over (p55).
	const shared = disposed ? sharedInterests(actor.system.interestsInPlay ?? [], disposed.system.interests) : [];
	const personalLevel = takesPersonalShifts(other) ? personalShiftToward(other.system, actor.id) : 0;
	const target = disposed ? { name: disposed.name, grade: t(`spycraft.disposition.grades.${grade}`) }
		: personalLevel ? { name: other.name, grade: t("spycraft.disposition.personalLevel", { level: signed(personalLevel) }) } : null;
	const campaign = activeCampaign();
	const dcShift = campaignDcShift(campaign, { medicine: skill === "medicine" });
	// The last failed try at the skill this scene, which this may retry. A check made in place of another isn't a retry
	// (nor is one made for something new each time, lastFailure).
	// A stand-in, or a check the rules call for afresh (catching yourself in a fall, p116), is never a retry.
	const failed = standIn || fresh ? null : lastFailure(actor, skill);
	// Whether a retry waits out the failed try's time (p104; M141): a Retry entry that sets its own terms, and a Complex
	// Task's Challenges, which keep their own time, aren't held to it.
	const retryWaits = Boolean(failed) && !complexTask && !failed.task && findCheck(skill, failed.check)?.retry !== "special";
	const waitHint = retryWaits ? retryWaitText(failed) : "";
	// Feats', class abilities' and origins' rules (module/actions/feat-rules.js): those the dialog can't decide are boxes.
	// Whether it's a retry is known once the dialog says (Persistent, p22); with no failure to retry, it isn't.
	// The items it may be made with (Favored Gear, Clean and Polished, Field Test, Assembly; module/actions/check-item.js).
	// Until the dialog says which, it's made with none, so their rules ask nothing.
	const madeWithChoices = checkItemChoices(actor);
	const presetItemId = typeof presetItem === "string" ? presetItem : presetItem?.id ?? "";
	const held = actorRules(actor);
	// What the rules read of the roller, worked out once for the dialog's odds too.
	const roller = rollerContext(actor, { rules: held });
	const ruleContext = {
		...roller, skill, item: null, target: other ? targetContext(other, actor) : undefined,
		ranks: data.ranks,
		// A focus skill's focus, the dialog's first choice until it says (Field of Expertise, p86; M98).
		focus: config.focus ? focusChoice : undefined,
		// The conflict's type, the roller's role and what the check answers, or null outside one (Lane Dancer, p194).
		...conflictRuleContext(conflict),
		// A tutor's directed check, the member making a team check (Instructor, p25).
		groupRole: group?.role ?? "",
		retry: failed ? undefined : false,
		// No combat action: a Threaten, Trip or Feint is rolled by its own button (module/actions/maneuvers.js), so a rule for
		// one isn't asked here (CQB Basics' Threaten, Provoke's Taunt, F-087).
		action: "",
		// Whether it's opposed, as a group's or a conflict's part says; asked otherwise (Mark of a Professional, p202).
		opposed: role ? Boolean(role.opposed) : undefined,
		// A targeted NPC's disposition toward the roller (Charmer, Hard Core, p204–205); asked with none targeted.
		disposition: grade,
		// A Complex Task's Challenge or pressure check, and its card, whose uses a task count there (Long Con, p70).
		complexTask: complexTask?.kind ?? "",
		taskId: complexTask?.message ?? ""
	};
	const taskEpoch = complexTask?.message ? { task: complexTask.message } : {};
	// The uses left of the roller's rules, a Complex Task's among them (Long Con, p70).
	const usesLeft = usesLeftFor(actor, taskEpoch);
	// A teammate's Assistance comes as boxes of their own (p42).
	const rules = [...held, ...assistRules(actor, { ...ruleContext, check: preselected?.key ?? "" })];
	const earlyRules = rollRules(actor, "skill", ruleContext, { scope: "check", rules });
	const featToggles = ruleToggles(actor, earlyRules.offered, taskEpoch);

	const checkChoice = `${preselected?.key ?? UNTYPED}|${choiceAttribute}`;
	// All According to Plan's Intelligence in place of any check's key attribute, while a use is left (p81; M107).
	const substitutes = keyAttributeSubstitutes(actor, rules, ruleContext, taskEpoch);
	const checkOptions = checkChoices(skill, "", { only, substitutes });
	// The GC's request names the one check to make, if this character may make it; so does a check made in place of
	// another.
	const requested = request ? checkOptions.filter((option) => option.value === checkChoice)
		: standIn ? checkOptions.filter((option) => option.value.startsWith(`${preselected?.key}|`)) : [];
	// The skill checks table's fields (p103–104): a retry of this scene's failed try, a Bribe in place of a
	// Bribe-tagged check, a Cross-Check made actively, and the Size of what a Project Investment builds.
	const aimedUuid = other?.uuid ?? "";
	const offered = checks.filter((row) => (!request && !standIn) || row.key === preselected?.key);
	// Whether the roll may be swapped for a Bribe at all; the dialog shows the choice only on a Bribe-tagged check (M187).
	const swappable = !request && !group && !conflict && !insteadOf && !standIn;
	const bribeable = swappable && offered.some((row) => row.tags.includes("BRB"));
	// A task that sets its own investment has already sized its DC.
	const building = !complexTask?.investment && offered.some((row) => PRICED_LEVELS.includes(row.pji));
	// More for the dialog from elsewhere, such as a Chapter 2 table to set the DC from (module/actions/dc-tables.js), or
	// the organization a check is aimed at (module/actions/organization.js).
	// Tags the check gains as it's made here, such as an Innuendo sender's Hands-On (p160; M116).
	const gained = [...new Set(extraTags ?? [])];
	const partInput = { actor, skill, checks: offered, request: request ?? null, extraTags: gained, conflict: conflict ?? null, group: group ?? null };
	const dialogParts = DIALOG_PARTS.filter((part) => part.applies(partInput));
	const renderPart = (template, part) => (template
		? foundry.applications.handlebars.renderTemplate(templatePath(template), part.context?.(partInput) ?? {}) : "");
	const partFields = await Promise.all(dialogParts.map(async (part) => {
		const drawn = await renderPart(part.template, part);
		const options = part.slot === "options";
		return { fields: options ? "" : drawn, options: options ? drawn : "", section: await renderPart(part.section, part), hint: part.hint ?? "" };
	}));
	return { config, data, role, noTake, forceMode, preselected, focuses, focusChoice, borrowedFocus, fortes, dice,
		disposed, grade, aimedAt, other, shared, target, campaign, dcShift, failed, retryWaits, waitHint, madeWithChoices,
		presetItemId, held, roller, ruleContext, taskEpoch, usesLeft, rules, earlyRules, featToggles, checkChoice,
		substitutes, checkOptions, requested, aimedUuid, offered, swappable, bribeable, building, gained, dialogParts,
		partFields };
}

/** rollSkillCheck's second step: the check dialog. */
async function askCheck(state) {
	const { request, target, dcShift, requested, checkOptions, checkChoice, presetDc, noTake, forceMode, config, focuses,
		focusChoice, borrowedFocus, fortes, actor, skill, preselected, madeWithChoices, presetItemId, data, dice, shared, group, conflict,
		featToggles, failed, aimedUuid, waitHint, bribeable, offered, earlyRules, building, partFields, dialogParts, gained,
		aimedAt, roller, swappable, complexTask, presetTags, quick } = state;
	const form = await formDialog("check", {
		request: requestNote(request),
		target,
		campaignDc: !dcShift.change ? ""
			: dcShift.minimum === null ? t("spycraft.campaign.dcShift", { change: signed(dcShift.change) })
				: t("spycraft.campaign.dcShiftFloor", { change: signed(dcShift.change), minimum: dcShift.minimum }),
		checkOptions: requested.length ? requested : checkOptions,
		checkChoice,
		dc: presetDc ?? "",
		noTake,
		forceMode,
		forceModeHint: !forceMode ? ""
			: request?.mode ? t("spycraft.rollRequest.modeForced", { mode: t(`spycraft.check.modes.${forceMode}`) })
				: t("spycraft.group.directedSecret"),
		focusSkill: config.focus,
		focusOptions: [...focuses.map((focus) => ({ value: focus, label: focus })), { value: NO_FOCUS, label: t("spycraft.check.noFocus") }],
		focusChoice,
		// Only one forte counts on a check (p100).
		forteHint: fortes.length ? t("spycraft.check.forteHint", { fortes: fortes.join(", ") }) : "",
		synergyOptions: [
			{ value: "auto", label: t("spycraft.check.synergyAuto") },
			{ value: "", label: t("spycraft.check.synergyNone") },
			...synergyOptions(actor, skill, preselected?.synergy ?? [])
		],
		gearOptions: gearOptions(),
		madeWithOptions: madeWithChoices.length ? checkItemOptions(madeWithChoices) : null,
		madeWithChoice: madeWithChoices.some((item) => item.id === presetItemId) ? presetItemId : "",
		// One unnamed modifier stands above the Advanced fold (M184); the guide says what the game counts itself (M187).
		guideRows: guideRows("check"),
		takeOptions: { 0: "spycraft.check.rollDie", 10: "spycraft.check.take10", 20: "spycraft.check.take20" },
		// A personal vehicle driven without its Drive focus is untrained too (p110; F-046).
		untrained: data.ranks === 0 || config.focus || (borrowedFocus && !focuses.length),
		dice: t("spycraft.check.diceLeft", { value: dice.value, die: dice.die }),
		interests: interestDialog(actor, { shared }),
		// An opposed check rolled on its own, for goal dice that serve opposed checks (megalomania, p391).
		opposedBox: !group && !conflict && heldGoalDice(actor).length > 0,
		featToggles,
		// Ticked when the last failure was this check against this target; the count is the chosen check's.
		retry: failed ? {
			checked: failed.target === aimedUuid && (!preselected || failed.check === preselected.key),
			hint: [
				t("spycraft.check.retry.hint", { check: checkTitle(skill, failed.check), tier: t(`spycraft.check.retry.tiers.${failed.tier}`) }),
				// Not until the failed try's time has passed (p104; M141).
				...(waitHint ? [t("spycraft.check.retry.wait", { time: waitHint })] : [])
			].join(" ")
		} : null,
		bribeOptions: bribeable ? [
			{ value: "", label: t("spycraft.check.bribeInsteadNone") },
			...BRIBE_SKILLS.map((key) => ({ value: key, label: t("spycraft.check.bribeInsteadWith", { skill: t(`spycraft.skills.${key}`) }) }))
		] : null,
		crossCheck: !forceMode && offered.some((entry) => crossCheckFor(entry, earlyRules.effects, group)),
		sizeOptions: building ? ["M", ...Object.keys(INVESTMENT_SIZE_MULTIPLIERS)].map((size) => ({
			value: size, label: size === "M" ? t("spycraft.investment.sizeNone") : t(`spycraft.sizes.${size}`)
		})) : null,
		dialogParts: partFields
	}, t("spycraft.check.title", { skill: t(`spycraft.skills.${skill}`) }), {
		quick,
		render: wireCheckDialog(actor, skill, dialogParts, gained, {
			aimedAt, conflict: conflict ?? null, forcedMode: forceMode, roller, request: request ?? null, shared: shared.length,
			// The rules as the roll reads the dialog's choices (chosenRules), so the read-out counts the boxes ticked, the
			// focus and item picked and the conflict's context as the card does (F-099).
			rulesFor: (values) => chosenRules(state, values).featRules
		}, { bribeable: swappable, building: !complexTask?.investment, group: group ?? null, untypedTags: [conflict?.tags, complexTask?.tags, presetTags].find((tags) => tags?.length) ?? [], boxes: featToggles })
	});
	if (!form || requestClosed(request)) return { result: null };
	return { form };
}

/**
 * The rules of the check the dialog's choices make: the check and attribute chosen, its tags, a retry of this scene's
 * failed tries, the item it's made with and the focus picked, and the boxes ticked. The roll reads them so (checkChosen),
 * and so does the dialog's read-out as the choices stand (wireCheckDialog), so the dialog, its odds and the card count
 * the same rules (F-099, F-086, F-129, F-244).
 * @param {object} state rollSkillCheck's, as checkOffers leaves it.
 * @param {object} form The dialog's values, as they stand or as given.
 * @returns {{row: object|null, attribute: string, tagged: object|null, attempts: {failures: number, criticalFailure: boolean},
 *   madeWith: Item|null, checkContext: object, ticked: Set<string>, featRules: ReturnType<typeof rollRules>}}
 */
function chosenRules(state, form) {
	const { actor, skill, gained, conflict, complexTask, presetTags, madeWithChoices, config, rules, ruleContext, featToggles,
		aimedAt, aimedUuid } = state;
	const { check: checkKey, attribute } = parseCheckChoice(form.check);
	const row = checkKey ? findCheck(skill, checkKey) : null;
	// An untyped check a Dramatic Conflict calls for carries the conflict's tags (p370–389), a Complex Task's Challenge
	// its own (a streamlined manhunt's, p384), and one an ability calls for its own (Status Quo's, p69; M104).
	const tagged = taggedRow(row, { gained, untyped: [conflict?.tags, complexTask?.tags, presetTags].find((tags) => tags?.length) ?? [] });
	// A retry of this scene's failed tries at the check, against the same target (p104).
	const attempts = form.retry && row ? attemptsAt(actor, skill, row.key, aimedUuid) : { failures: 0, criticalFailure: false };
	// The item it's made with, as the dialog's Made with picks it.
	const madeWith = madeWithChoices.find((item) => item.id === form.madeWith) ?? null;
	// The focus the dialog picked, for the field of expertise's rules (p86; M98).
	const itemContext = { item: checkItemContext(madeWith), ...(config.focus ? { focus: form.focus || NO_FOCUS } : {}) };
	// A teammate's Assistance and orders were offered before the check was picked; a Profession/Accomplishment check
	// takes neither (p442).
	const checkRules = withoutBarredAssist(rules, skill, row?.key);
	// The chosen check as its rules, and its card's re-rolls, read it.
	const checkContext = { ...ruleContext, ...itemContext, check: row?.key ?? "", attribute };
	// A retry, whose Retry entry's penalties Persistent may take away (p22). The rules of the character it's aimed at
	// count too, such as Silver Tongue's or 100 Moves Ahead's (p69, p207). Only one option ticked cuts the time (p31).
	const ticked = tickedRules(form, featToggles);
	const featRules = rollRules(actor, "skill", { ...checkContext, tags: tagged?.tags ?? [], retry: attempts.failures > 0 },
		{ ticked: oneTimeCut(ticked, checkRules, boxRef), scope: "check", target: aimedAt, rules: checkRules });
	return { row, attribute, tagged, attempts, madeWith, checkContext, ticked, featRules };
}

/** rollSkillCheck's third step: the chosen check held to the rules, its retries, gear, conditions and situation, and the DC they leave. */
async function checkChosen(state) {
	const { form, skill, substitutes, actor, held, conflict, complexTask, cardExtra, other, aimedUuid,
		retryWaits, failed, forceMode, earlyRules, group, aimedAt, request, insteadOf, standIn, parts, campaign, disposed, shared } = state;
	// The chosen check and attribute, and its rules (chosenRules). Its row sets the mode, an untyped check's is active,
	// unless the GC or a group forces one (M187).
	const { row, attribute, tagged, attempts, madeWith, checkContext, ticked, featRules } = chosenRules(state, form);
	// An attribute picked in place of the check's own spends a use of the rule that allows it, as the card posts (p81; M107).
	const ownAttributes = row ? row.attributes : untypedAttributes(skill);
	const substituted = substitutes && !ownAttributes.includes(attribute) ? substitutes.rules.filter((rule) => [rule.value].flat().includes(attribute)) : [];
	// A construct never makes Resolve/Morale checks (p449), a group helper's or a conflict's no more than one from the
	// sheet; Morale's other exemptions are module/actions/morale.js moraleExemption's.
	if (row?.key === "morale" && actor.system.noMorale) return { result: refuseRoll("spycraft.npc.constructMorale", { name: actor.name }) };
	// A stance may rule out a check (Guard Stance's Acrobatics/Tumble, p190).
	const stance = currentStance(actor, held);
	if (stanceBarsCheck(stance, skill, row?.key ?? "")) return { result: refuseRoll("spycraft.styleMoves.stanceBarsCheck", { name: actor.name, stance: stance.text, check: checkTitle(skill, row?.key ?? null) }) };
	// A Bribe check to the same end as a Bribe-tagged check, with Bureaucracy or Streetwise (p103).
	if (form.bribeInstead && BRIBE_SKILLS.includes(form.bribeInstead)) {
		if (!row?.tags.includes("BRB")) return { result: refuseRoll("spycraft.check.bribeInsteadUntagged", { check: checkTitle(skill, row?.key ?? null) }) };
		return { result: rollSkillCheck(actor, form.bribeInstead, { check: "bribe", insteadOf: { skill, check: row.key, dc: parseDc(form.dc) }, cardExtra }) };
	}
	// Only a Crowd-tagged check targets a crowd as one (p103); any other reaches one person in it.
	if (row && other?.system?.crowdRow && !row.tags.includes("CWD")) {
		ui.notifications.info(t("spycraft.crowd.notTagged", { name: other.name, check: checkTitle(skill, row.key) }));
	}
	const refused = retryCheck(row, attempts);
	if (!refused.allowed) return { result: refuseRoll(`spycraft.check.retry.${refused.reason}`, { check: checkTitle(skill, row.key) }) };
	// Too soon: the failed try's time hasn't passed (p104; M141). The GC may overrule; a player waits. The clock may
	// have moved while the dialog was open, so the wait is read again.
	const wait = retryWaits && attempts.failures && failed.check === row.key && failed.target === aimedUuid ? retryWaitText(failed) : "";
	if (wait) {
		const data = { check: checkTitle(skill, row.key), time: wait };
		if (!game.user.isGM) return { result: refuseRoll("spycraft.check.retry.tooSoon", data) };
		if (!(await confirm(t("spycraft.check.retry.tooSoonTitle"), t("spycraft.check.retry.overrule", data)))) return { result: refuseRoll("spycraft.check.retry.tooSoon", data) };
	}
	if (refused.needsApproval) ui.notifications.info(t("spycraft.check.retry.needsApproval"));
	// A Cross-Check made actively takes triple the time (p103); the player asks for it, since it's usually secret.
	const crossCheck = Boolean(form.crossCheck) && crossCheckOffered(row, { forced: forceMode, crossCheck: crossCheckFor(row, earlyRules.effects, group) });
	const synergy = form.synergy === "auto" ? autoSynergy(actor, row, conflict?.synergy ?? []) : (form.synergy || null);
	const take = Number(form.take) || 0;
	// Persistent's take 10 on a Challenge (p32).
	const persistentTake = take === 10 && Boolean(complexTask?.persistent);
	// The gear, conditions, qualities and rules every check takes (baseCheckChoices). The GC's or a group's mode stands,
	// and a Cross-Check made actively is active.
	const { kept, gear: { gear, kitItem }, conditions, choices: base } = baseCheckChoices(actor, row, tagged, attribute, featRules, {
		gearChoice: form.gearGrade, aimedAt, conflict: conflict?.type ?? null, mode: { forced: forceMode, crossCheck }
	});
	if (gear.fails) return { result: refuseRoll("spycraft.check.gearFails", { gear: gear.name }) };
	// A shoddy, sabotaged or faulty kit adds its error range to the checks made with it (p130, p405).
	const shoddy = kitItem ? actor.items.get(kitItem)?.system.addedError ?? 0 : 0;
	// So does the item it's made with, its Field Test cut or Assembly's +2 among it (p77, p405), unless it's that kit.
	const itemError = madeWith && madeWith.id !== kitItem ? madeWith.system.addedError ?? 0 : 0;
	// A paralyzed character makes no Str or Dex checks and a bound one none with the Grasp or Hands-On tags; one who
	// may take no actions still makes passive checks (p342–344).
	if (conditions.blocked) return { result: refuseRoll("spycraft.check.conditionBlocked", { name: actor.name }) };
	// Past 10 range increments the check can't reach its target by sight or hearing (p352); the GC decides what's left.
	if (conditions.senses.out) warn("spycraft.mapReading.outOfSenses", { name: aimedAt?.name ?? "", target: actor.name, feet: conditions.senses.feet });
	if (base.mode !== "passive" && actor.system.conditionEffects?.noActions) return { result: refuseRoll("spycraft.combat.cantAct", { name: actor.name }) };
	if (shakenBarsTake(conditions.noTake, take)) return { result: null };
	// The patient, restraint or load may set the DC and add error range (M26), as may the rows picked from the check's
	// table (Chapter 2), and the features' own bonuses come in (Stone Cold's, a pose's, p148, p207). A helper or a
	// conflict's roll keeps its own, but for what counts on every roll. The caller's parts join them.
	const typedDc = requestDc(request, form.dc);
	const situation = await checkSituation(actor, skill, row?.key ?? null, {
		aimedAt, patient: aimedAt ?? actor, typedDc, insteadOf, standIn, complexTask: complexTask ?? null, attribute,
		skill, check: row?.key ?? null, form, request: request ?? null, gear, cardExtra,
		// What the roller's rules do to the check (a Suit's free bribe, p27), and the tags they leave it.
		featRules, ruleEffects: featRules.effects, tags: kept?.tags ?? []
	}, !conflict && (!group || ["leader", "member"].includes(group.role)) ? "all" : "everyRoll", parts);
	if (situation === false) return { result: null };
	if (situation && "rolledInstead" in situation) return { result: situation.rolledInstead };
	// An earlier critical success's result, kept without a roll (p148–170; M116): nothing is spent on it.
	const keptRoll = situation?.kept ?? null;
	// A situation that counts the check's retries itself (a social check's, Therapy's) gives their error range apart.
	// Persistent retries with none of the Retry entry's penalties, and spends its use only when there were some (p22).
	// A social check's count waits for the GC's Apply, so a failed card not yet applied counts too (p136; F-306).
	const situationRetry = Math.max(situation?.retryError ?? 0, situation?.retryFromCards ? refused.errorIncrease : 0);
	const freeRetry = Boolean(featRules.effects.freeRetry) && (refused.errorIncrease > 0 || refused.payAgain || situationRetry > 0);
	if (featRules.effects.freeRetry && !freeRetry) withoutApplied(featRules, "freeRetry");
	const retry = freeRetry ? { ...refused, errorIncrease: 0, payAgain: false, free: true }
		: situation?.retryHandled ? { ...refused, errorIncrease: 0 } : refused;
	const situationError = (situation?.error ?? 0) + (freeRetry ? 0 : situationRetry);
	// Campaign qualities (p408–410) and the target's disposition (p459).
	const scores = Object.fromEntries(Object.entries(actor.system.attributes).map(([key, value]) => [key, value.value]));
	const picked = actor.type === "agent" && Boolean(row) && actor.system.cakewalkChecks?.has(`${skill}.${row.key}`);
	const fromCampaign = campaignCheck(campaign, { skill, attribute, scores, picked });
	// A targeted NPC's disposition, or how a targeted player character or villain stands toward the roller (p459–460).
	// Only a Disposition-tagged check reads one, so one that loses the tag reads none (Mingling Mastery's Stealth, p197).
	const disposition = !form.useDisposition || !kept?.tags.includes("DSP") ? null
		: disposed ? dispositionFor(actor, disposed, skill, row?.key ?? null)
			: personalFor(actor, aimedAt, skill, row?.key ?? null);
	// An honorable NPC makes a bribe 15 harder, with 2 more error range (p123). Favor for a Favor bribes one without the
	// penalty, spending its use only on a target already honorable (p33, p36).
	const offeredHonor = honorableOffer(aimedAt, row?.key ?? null);
	if (featRules.effects.favorBribe && !offeredHonor?.applied) withoutApplied(featRules, "favorBribe");
	const honorable = favorWaives(offeredHonor, Boolean(featRules.effects.favorBribe));
	const penalized = honorablePenalized(honorable);
	// The GC's DC stands whatever the dialog says; with none typed, the situation's.
	const dc = (situation && !request ? situation.adjustDc(typedDc) : typedDc) ?? (request ? null : situation?.dc ?? null);
	// A Project Investment's time and money (Table 2.8), and building a Large or bigger item multiplies them and the DC (p103).
	// Some spend time but no money (Disable, Sabotage, Mathematics, Programming); a build's task sets its own.
	// Table 2.8 goes by the item's Complexity, which Weapon Focus's lower DC leaves alone (p103–104, p178; M84), while the
	// situation's DC stands.
	const complexityDc = dc != null && dc === situation?.dc && Number.isFinite(situation?.investmentDc) ? situation.investmentDc : dc;
	// A check with no DC whose time the item's Complexity still sets (Disable, Sabotage, p128–130, p141–143) reads it off
	// the situation, and Breakdown reads it 10 lower (p78; M84).
	const timeDc = timeComplexity(complexityDc ?? situation?.timeDc ?? null, featRules.effects.timeComplexity);
	const investment = complexTask?.investment ? { ...complexTask.investment, complex: true }
		: row?.pji ? {
			level: row.pji, size: form.buildSize || "M", base: complexityDc, complex: Boolean(row.complex), ...(row.pjiFree ? { free: true } : {}),
			...(timeDc != null && timeDc !== complexityDc ? { timeBase: timeDc } : {})
		} : null;
	// What the build's Size multiplies the DC by, one the GC sets later too (p103).
	const dcMultiplier = investment && !complexTask?.investment ? investmentMultiplier(investment.level, investment.size) : 1;
	// An earlier check's lingering error adds to the DC, and to one the GC sets on the card later (p108, p113, p116), as
	// does an organization's Image (Table 6.20, p394). The roller's rules may move the DC too (Equilibrium Mastery's and
	// Spider Supremacy's −5, p196, p198).
	const addedDc = (situation?.addedDc ?? 0) + (Number(featRules.effects.checkDc) || 0);
	const interests = interestPlan(actor, form, { shared: shared.length, tags: tagged?.tags ?? [] });
	return { attribute, row, substituted, tagged, attempts, crossCheck, synergy, take, persistentTake, madeWith,
		checkContext, ticked, featRules, kept, kitItem, base, shoddy, itemError, situation, keptRoll, retry, situationError,
		fromCampaign, disposition, honorable, penalized, dc, investment, dcMultiplier, addedDc, interests };
}

/** rollSkillCheck's fourth step: the bonus and ranges assembled, taking 10 or 20, and the DC as the card holds it. */
async function checkAssembled(state) {
	const { base, form, synergy, request, situation, actor, take, conflict, disposition, interests, fromCampaign,
		penalized, complexTask, group, situationError, retry, shoddy, itemError, tagged, other, aimedAt, skill, row,
		attribute, featRules, persistentTake, role, dc, cardExtra, dcMultiplier, addedDc, dcShift, honorable, borrowedFocus,
		focuses } = state;
	const choices = {
		...base,
		// An empty choice may come back as "" or null. A focus taken from Drive has no choice in the dialog: it counts if
		// held (a personal vehicle's, p110; F-046).
		hasFocus: borrowedFocus ? focuses.length > 0 : Boolean(form.focus),
		borrowedFocus: Boolean(borrowedFocus),
		forte: Boolean(form.forte),
		synergy,
		// Student's rise to a synergy bonus gained during a cooperative or directed check, leading, helping, tutoring or
		// watching (p27; F-332).
		synergyBoost: GROUP_SYNERGY_ROLES.includes(group?.role) ? Number(actor.system.featEffects?.synergyBoost) || 0 : 0,
		// The GC's discretionary modifier, from a request, within the type's range (p94). The dialog asks for no named
		// modifier of its own (M187): the game counts gear, morale and synergy, and what the player types is unnamed.
		discretionary: requestDiscretionary(request),
		unnamed: num(form.unnamed) + (situation?.modifier ?? 0),
		multitasking: Boolean(form.multitasking) || Boolean(situation?.multitasking),
		resolveRanks: actor.system.skills.resolve.ranks,
		hailMary: { untrained: Boolean(form.hailMaryUntrained), noCap: Boolean(form.hailMaryNoCap), active: Boolean(form.hailMaryActive) },
		take,
		capBonus: base.capBonus + (situation?.cap ?? 0),
		// The rules' modifiers, the target's among them, and the situation's: its synergy, which stacks as synergy does
		// (Mingling Basics, p197), and the features' own, such as a pose's Profession bonus or Stone Cold's (p148, p207).
		featModifiers: [...base.featModifiers, ...situationModifiers(situation), ...conflictCalled(conflict)],
		// A conflict's Strategy and situation (p365–390); a called Strategy's penalty is named apart (conflictCalled).
		conflict: conflict?.modifier ?? 0,
		disposition: disposition?.modifier ?? 0,
		threatIncrease: base.threatIncrease + (disposition?.threat ?? 0) + (request?.threat ?? 0) + (situation?.threat ?? 0),
		interest: interests.check,
		errorIncrease: base.errorIncrease + (conflict?.error ?? 0) + (disposition?.error ?? 0) + fromCampaign.errorIncrease
			+ (penalized ? HONORABLE.error : 0) + (request?.error ?? 0) + (complexTask?.error ?? 0) + (group?.error ?? 0)
			+ situationError + (situation?.errorToZero ?? 0) + retry.errorIncrease + shoddy + itemError
			// A crowd's error range modifier counts with checks aimed at it, which only Crowd-tagged checks may be (p103–104).
			+ (tagged?.tags?.includes("CWD") ? other?.system?.crowdRow?.error ?? 0 : 0),
		campaign: fromCampaign.choices,
		// Black and white, a catch phrase with Resist checks, and paranoid (p408–410).
		campaignModifiers: checkCampaignModifiers(actor, aimedAt, { skill, check: row?.key ?? null, surprise: Boolean(form.surprise) })
	};
	const assembled = assembleWith(actor, skill, row, attribute, featRules, choices);
	// A cakewalk pick's error range is 2 lower, never below 1 by the cut (p408).
	if (fromCampaign.cakewalk) assembled.error = cakewalkError(assembled.error);
	// A threat's lower error range against the same target never goes below 1 (p121–171).
	if (situationError < 0) assembled.error = narrowedError(assembled.error - situationError, -situationError);
	// A check aimed at a henchman or mastermind threatens less often, and costs more to activate (p449–450).
	const villain = settleCosts(assembled, featRules, actor, aimedAt);

	if (take) {
		const allowed = canTake({
			take,
			// A feat may allow taking 10 or 20 where the check's entry doesn't (Tracking Basics and Mastery, p209), as
			// Persistent does on so many of a Complex Task's Challenges (p32).
			allowed: !row || (featRules.effects.mayTake ?? []).includes(take) || row[`take${take}`] || persistentTake,
			error: assembled.error,
			tags: tagged?.tags ?? [],
			mode: assembled.mode,
			opposed: Boolean(role?.opposed),
			cooperative: Boolean(role?.cooperative),
			noTake10: fromCampaign.noTake10,
			// Well-Funded takes 10 on a Bribe whatever its error range (p200).
			take10Error: featRules.effects.take10Error ?? 0,
			take20Error: featRules.effects.take20Error ?? 0
		});
		if (!allowed.allowed) return { result: refuseRoll(`spycraft.check.cantTake.${allowed.reason}`, { take, widest: allowed.errorLimit ?? TAKE_ERROR_LIMIT }) };
		if (allowed.needsApproval) ui.notifications.info(t("spycraft.check.takeNeedsApproval", { take }));
		// Attention to Detail lifts the result cap of a check taken as 20 (p202).
		if (take === 20 && featRules.effects.take20NoCap) assembled.cap = null;
	}
	// A recording caps the Examine Media checks made on it at its Perception result, whatever lifts the cap (p288), and a
	// cap below 5 bars the check, as a Language check with no shared tongue's does (p90).
	if (capRefused(assembled, situation?.capMax)) return { result: null };
	// Long Con sets the result to the DC + 1, so it needs the DC, unless it's a conflict round's opposed check, which
	// the other side's result settles (p70).
	// Refused in the name of the rule ticked, saying what the result is set from (Master Thief and Crusade, an opposed
	// check's other result, p33, p40; F-203).
	if (featRules.effects.declareResult && dc == null && !(conflict && !conflict.prompt) && !cardExtra?.contest) {
		const declaring = featRules.applied.find((rule) => rule.key === "declareResult");
		// An option's rule names it before its words ("Master Thief: …"), its source being the ability it's picked under.
		const named = String(declaring?.text ?? "").split(":")[0].trim() || declaring?.name || "";
		return { result: refuseRoll(declaring?.when?.opposed === true ? "spycraft.sureSuccess.declareNeedsDc" : "spycraft.sureSuccess.longConNeedsDc", { name: named }) };
	}
	// The DC as the card holds it (composeDc), as the card puts one the GC sets later together: a build's Size, what's
	// added, then cakewalk and comedy of errors move every DC, and bulletproof and gritty Medicine's too (p408–409), and
	// an honorable bribe's target adds 15 (p123).
	const cardDc = composeDc(dc, { dcMultiplier, addedDc, dcShift, honorable });
	// With no DC yet, the card adds what a situation brings to the one the GC sets (an organization's Image, p394).
	if (cardDc === null) for (const notice of situation?.pendingDc ?? []) ui.notifications.info(notice);
	// Master Cracker and its kin succeed with no roll, the result the DC, up to the class level + 20 (p38, p46, p54, p83;
	// M108). Refused before anything is spent when there's no DC yet or it's too high.
	const skipMost = Number(featRules.effects.skipCheck) > 0 ? Number(featRules.effects.skipCheck) + SUCCEED_OVER : 0;
	if (skipMost && !skipCheckReaches(cardDc, skipMost)) {
		return { result: refuseRoll(cardDc == null ? "spycraft.sureSuccess.skip.needsDc" : "spycraft.sureSuccess.skip.tooHard", { dc: cardDc ?? "", most: skipMost }) };
	}
	// …I Know What I'm Doing's d10 needs a DC more than 20 over the career level (p83; F-237), refused as Insane Stunt's
	// too-high DC is, before its use is spent.
	const boostOver = featRules.effects.freeBoost ? Number(featRules.effects.freeBoostOver) || 0 : 0;
	if (!freeBoostReaches(cardDc, boostOver)) {
		return { result: refuseRoll(cardDc == null ? "spycraft.sureSuccess.freeBoost.needsDc" : "spycraft.sureSuccess.freeBoost.tooEasy", { dc: cardDc ?? "", over: boostOver }) };
	}
	return { choices, assembled, villain, cardDc, skipMost };
}

/** rollSkillCheck's last step: what the roll spends, the die, and the card. */
async function postCheck(state) {
	const { keptRoll, actor, investment, situation, skill, row, assembled, interests, take, featRules, skipMost,
		substituted, taskEpoch, checkContext, kept, attribute, config, choices, form, cardDc, gained, dcShift, dc,
		dcMultiplier, disposition, disposed, grade, persistentTake, fromCampaign, crossCheck, attempts, retry, kitItem,
		madeWith, insteadOf, standIn, other, villain, honorable, complexTask, request, group, conflict, addedDc, cardExtra,
		rules, ticked, usesLeft } = state;
	// A Hail Mary's dice pay any shaken surcharge too (p65, p344). The roller's own go with the roll's other changes to
	// them, unless a situation may yet call the roll off; then they're spent now, and handed back if it does.
	// A single check's Project Investment is spent as it's made, whatever the result (p103–104; M140): an agent pays it
	// from cash on hand once the roll is sure, and without it is refused before anything is spent. Only agents' money is
	// tracked, so an NPC's card shows the cost alone. A kept result is no new try, and spends nothing.
	const charge = keptRoll || actor.type !== "agent" ? 0 : investmentCharge(investment);
	if (charge && !hasCash(actor, charge)) return { result: null };
	const commits = [
		...(situation?.commits ?? []),
		...(charge ? [cashCommit(actor, charge, t("spycraft.investment.ledger", { check: checkTitle(skill, row.key) }))] : [])
	];
	const hailMary = assembled.hailMaryCost && !keptRoll ? await spendRollerDiceWith(actor, assembled.hailMaryCost) : { total: 0, update: {} };
	if (hailMary === false) return { result: null };
	if (commits.length) await updateIfAny(actor, hailMary.update);
	// What a situation does only once the roll is sure, such as a Challenge's money (module/actions/building.js). One that
	// calls the roll off takes back those already done, latest first: a Challenge's money and a Project Investment may
	// each be on hand but not both.
	for (const [index, { commit }] of commits.entries()) {
		if (await commit()) continue;
		for (const done of commits.slice(0, index).reverse()) await done.undo?.();
		await refundRollerDice(actor, hailMary.total);
		return { result: null };
	}
	const interestsUsed = keptRoll ? { update: {}, boost: 0 } : interestsTaken(interests, assembled.boostable);

	// A skipped check rolls no die (M108).
	const { natural, roll, rolledTwice } = await rollNatural(take, featRules.effects, { skip: Boolean(skipMost || keptRoll) });
	const catchPhrase = catchPhraseOffer(actor);
	// A feat's or ability's use is spent as its card posts, and given back if the card is deleted.
	const ruleUses = keptRoll ? { update: {}, spent: [] } : ruleUsesUpdate(actor, [...featRules.applied, ...substituted], taskEpoch);
	// One update spends the roller's dice, Interests and rules' uses.
	await updateIfAny(actor, { ...(commits.length ? {} : hailMary.update), ...interestsUsed.update, ...ruleUses.update });
	// The rules' context with the tags they leave the check, for what the card offers.
	const cardContext = { ...checkContext, tags: kept?.tags ?? [] };
	return { result: postCheckCard(actor, {
		actor: actor.uuid,
		skill,
		check: row?.key ?? null,
		attribute,
		focus: config.focus ? (choices.hasFocus ? form.focus : t("spycraft.check.noFocus")) : "",
		...assembled,
		hailMaryCost: hailMary.total,
		natural,
		...(rolledTwice ? { rolledTwice } : {}),
		take,
		dc: cardDc,
		...(keptRoll ? { kept: keptRoll } : {}),
		// Tags it gained as it was made, which the card's rules read (an Innuendo sender's Hands-On, p160).
		...(gained.length ? { extraTags: gained } : {}),
		dcShift,
		dcTyped: dc,
		...(dcMultiplier > 1 ? { dcMultiplier } : {}),
		// How long it takes: taking 10 or 20 (4× under comedy of errors, 1× for a cakewalk pick) and Priority (p99, p408, p460).
		// Quick Change makes it a free action (p36; M106).
		// Tac-Squad Basics makes it a half action (p177; M138).
		// Stash It and Wired for Sound take a full action, not Stash Item's half (p41, p50; F-207).
		time: freeCheckTime(halfCheckTime(checkTime(situation?.time ?? (featRules.effects.stashUnfound || featRules.effects.stashOnOther ? STASH_FULL_TIME : row?.time), {
			take, forte: Boolean(form.forte),
			// Only a check that keeps its Disposition tag takes the NPC's Priority (Mingling Mastery's Stealth, p197). A feat
			// that names the time takes none (Charmer, Hard Core, p204–205; F-096).
			priority: featRules.effects.timeNoPriority ? 1
				: disposition?.time ?? (kept?.tags.includes("DSP") && disposed ? DISPOSITIONS[grade].priority : 1),
			// Feats' and abilities' times: taking 10 undoubled, taking 20 in 15×, a fraction of the time (p35, p70, p202, p209),
			// and the target's, which may lengthen it (Faceless' ×3, p197).
			// Persistent's take 10 on a Challenge doesn't double the time either (p32).
			...ruleTimes(persistentTake ? { ...featRules.effects, take10NoDouble: true } : featRules.effects,
				{ take10Time: fromCampaign.take10Time, factor: crossCheck ? CROSS_CHECK_TIME : 1 })
		}), Boolean(featRules.effects.checkTimeHalf)), Boolean(featRules.effects.checkTimeFree) || Boolean(state.free)),
		...(attempts.failures ? {
			retry: {
				count: attempts.failures, error: retry.errorIncrease, approval: retry.needsApproval, payAgain: retry.payAgain,
				special: retry.special, page: row.page, ...(retry.free ? { free: true } : {})
			}
		} : {}),
		...(crossCheck ? { crossCheck: true } : {}),
		// The kit it was made with, which a Shoddy Item event may target after an error (p405).
		...(kitItem ? { kitItem } : {}),
		// The item it's made with, whose dice held apart may boost it (Favored Gear, p199; M92).
		// Its pick source too: only a Possession is the favored item, not mission gear of its name (F-153).
		...(madeWith ? { madeWith: madeWith.name, madeWithId: madeWith.id, madeWithSource: madeWith.system.pick?.source ?? "" } : {}),
		...(investment ? { investment: charge ? { ...investment, paid: charge } : investment } : {}),
		...(insteadOf ? { insteadOf: { skill: insteadOf.skill, check: insteadOf.check } } : {}),
		// A check made in place of another counts as that one for retries (p104, p166).
		...(standIn ? { standIn: standIn.key } : {}),
		...(catchPhrase ? { catchPhrase } : {}),
		...(other && ["agent", "npc"].includes(other.type) ? { target: { uuid: other.uuid, name: other.name } } : {}),
		...(villain ? { villain } : {}),
		...(honorable ? { honorable } : {}),
		...(complexTask ? {
			complexTask: {
				message: complexTask.message ?? null, subplot: complexTask.subplot ?? null, kind: complexTask.kind,
				// The game clock as a timed task's check was rolled (p102).
				...(Number.isFinite(complexTask.at) ? { at: complexTask.at } : {}),
				// Taken as 10 through Persistent, which counts against its die (p32).
				...(persistentTake ? { persistent: true } : {})
			}
		} : {}),
		// Common and rare spectacle move the Triumph (p408, p410), and comedy of errors caps the dice on an error (p408).
		triumphAt: fromCampaign.triumphAt,
		errorLimit: fromCampaign.errorLimit,
		...ruleCardFields(actor, featRules, { attribute, skill, check: row?.key ?? null }),
		// A conflict's own error range, named beside the rules' (F-168).
		...(conflict?.errorNotes?.length ? { rangeNotes: [...cardRangeNotes(actor, featRules), ...conflict.errorNotes] } : {}),
		// The highest the cap may go, which Well-Rounded's boosts don't lift past (a recording's result, p288).
		...(Number.isFinite(situation?.capMax) ? { capMax: situation.capMax } : {}),
		// Related Interests add to each boosting die (p55).
		...(interestsUsed.boost ? { interestBoost: interestsUsed.boost } : {}),
		...requestLink(request),
		// A standard NPC's threats stay threats unless it's a prodigy (p450, p454).
		noCritical: checkNoCritical(actor),
		...(group ? { group } : {}),
		...(form.opposed ? { opposed: true } : {}),
		...(ruleUses.spent.length ? { ruleUses: ruleUses.spent } : {}),
		...(conflict ? { conflict: { id: conflict.id, round: conflict.round, side: conflict.side, prompt: conflict.prompt ?? null } } : {}),
		...(addedDc ? { addedDc } : {}),
		...(situation?.reason ? { reason: situation.reason } : {}),
		...(situation?.state ?? {}),
		...(cardExtra ?? {})
	// What the features' registered fields read (registerCardFields): the re-rolls, Shill's cheaper critical, the whack,
	// False Start, Long Con, a skipped check, …I Know What I'm Doing's die and the Challenges a Complex Task needs.
	}, roll, { context: { featRules, rules, ruleContext: cardContext, ticked, quick: false, usesLeft } }) };
}

/**
 * Ask for, then roll, one of an agent's skill checks.
 * @param {Actor} actor
 * @param {string} skill A key of SKILLS.
 * @param {object} [options]
 * @param {string} [options.check]     Preselect a check by key.
 * @param {string} [options.attribute] Preselect its attribute.
 * @param {number|null} [options.dc]   Fill in the DC.
 * @param {{message: string, role: string, error?: number, crossCheck?: boolean}} [options.group] The group check this
 *   roll belongs to, with the error range its table gives every taker (Innuendo, p160), and whether a helper's rules give
 *   the leader's secret check the CrossCheck tag (Ambush Basics, p195).
 * @param {object} [options.conflict] The Dramatic Conflict this roll belongs to (module/actions/conflict.js):
 *   `{id, round, side, prompt}` to link it, plus the `modifier` and `error` increase the round gives it. A roll
 *   without a `prompt` is the round's opposed check. `role` names a group role (a cooperating side's "helper"),
 *   `tags` the skill tags the conflict gives an untyped check (p370–389), and `synergy` skills that may lend
 *   synergy besides the check's own (Tactics for a cooperating side, p365).
 * @param {CheckSituation[]} [options.parts] What the caller's own situation does to the check, put together with the
 *   registered situations' (their modifiers, error ranges, reasons and card state): an Economy check building an
 *   organization (Table 2.39, p152; module/actions/organization.js), a Contact check calling on a contact (Table 2.35,
 *   p146; module/actions/contacts.js), a trained animal's commanded action (p449; module/actions/npc-play.js).
 * @param {boolean} [options.commanded=false] An animal's trainer commands it, so it may make a check an animal
 *   otherwise doesn't, such as entertain on command's untyped Acrobatics Diversion (p447, p449, p358).
 * @param {RollRequest} [options.request] A roll the GC asked for: its check, DC, ranges, modifier and mode are
 *   fixed, and the player picks the rest.
 * @param {{message?: string, subplot?: string, kind: "challenge"|"pressure", error?: number, investment?: object}}
 *   [options.complexTask] A Complex Task's Challenge or pressure check (module/chat/task-card.js): the task card's id,
 *   or the Subplot item's UUID whose task it is, and what its failures have added to the error range. A task that sets
 *   its own Project Investment, such as an item's build (module/actions/building.js), passes it, its DC already sized.
 *   `tags` are the skill tags an untyped Challenge carries (a streamlined manhunt's, p384).
 * @param {object} [options.cardExtra] More for the card's state, such as a link to the card that asked for it.
 * @param {{skill: string, check: string, dc: number|null}} [options.insteadOf] The Bribe-tagged check a Bribe check is
 *   made in place of (p103), with its DC, which the Bribe's own DC starts from.
 * @param {StandIn} [options.standIn] The check this one is made in place of; `check` names the one to make.
 * @param {boolean} [options.fresh=false] A new check the rules call for, never a retry of the last failure.
 * @param {Item|string|null} [options.item] The item it's made with, or its id, which the dialog's Made with starts on
 *   (module/actions/check-item.js).
 * @param {string[]|null} [options.tags] The tags an untyped check carries, when an ability gives it some (Status Quo, p69).
 * @param {Actor|null|false} [options.aimedAt] Whom the check is aimed at, in place of the character targeted: a Complex
 *   Task's subject (F-230). False aims it at no one, whoever is targeted: a conflict's check with no opponent targeted.
 * @param {boolean} [options.free=false] Made as a free action, which its card says (Nimble's Acrobatics check, p79; F-254).
 * @param {boolean} [options.quick=false] Roll the dialog's defaults without showing it: a Shift-click, or a requested roll's
 *   one press (M217).
 * @returns {Promise<ChatMessage|null>}
 */
export async function rollSkillCheck(actor, skill, {
	check: preselect, attribute: preselectAttribute, dc: presetDc = null, group, conflict, parts = [], commanded = false, request, complexTask,
	cardExtra = null, insteadOf = null, standIn = null, fresh = false, item: presetItem = null, tags: presetTags = null, extraTags = null,
	aimedAt: presetAimedAt = null,
	free = false, quick = false
} = {}) {
	const state = { actor, skill, preselect, preselectAttribute, presetDc, group, conflict, parts, commanded, request,
		complexTask, cardExtra, insteadOf, standIn, fresh, presetItem, presetTags, extraTags, presetAimedAt, free, quick };
	// Each step reads what the steps before it worked out, and may end the check with its result.
	for (const step of [checkOffers, askCheck, checkChosen, checkAssembled, postCheck]) {
		const found = await step(state);
		if ("result" in found) return found.result;
		Object.assign(state, found);
	}
	return null;
}

/**
 * A Knowledge check as it would be made (p101): its roller's rules, with the synergy skill and the boxes ticked, and the
 * check put together with them. The roll, its dialog's read-out and the agent sheet's Knowledge total all read it, so
 * they agree (F-099, F-193): with nothing chosen, it's the rules that certainly apply, such as Photographic Memory's +2.
 * @param {Actor} actor
 * @param {object} [options]
 * @param {object} [options.ruleContext] What the rules read of the roller, already worked out (rollerContext's, with
 *   `knowledge`).
 * @param {string|null} [options.synergy] The skill lending synergy.
 * @param {Set<string>} [options.ticked] The dialog's boxes ticked.
 * @param {Actor|null} [options.target] Whom the check is about, whose `against` rules count.
 * @param {RollRequest|null} [options.request] The GC's request: its modifier and ranges.
 * @param {number|string} [options.unnamed=0] The dialog's unnamed modifier.
 * @param {number} [options.interest=0] Interests claimed (p55).
 * @param {string} [options.kind] What it's for (KNOWLEDGE_KINDS), which the parts read: a directed check's synergy is
 *   for the next identical one (p94, p101). Left out, as on the sheet, no part that needs it counts.
 * @param {number} [options.error=0] More error range, such as a group check's.
 * @returns {{featRules: ReturnType<typeof rollRules>, assembled: ReturnType<typeof assembleKnowledgeCheck>}}
 */
export function knowledgeCheck(actor, { ruleContext = null, synergy = null, ticked = new Set(), target = null, request = null, unnamed = 0, interest = 0, kind = undefined, error = 0 } = {}) {
	const context = ruleContext ?? { ...rollerContext(actor), knowledge: true };
	const featRules = rollRules(actor, "knowledge", { ...context, synergy: synergy ?? "" }, { ticked, scope: "knowledge", target });
	const assemble = (more = []) => assembleKnowledgeCheck({
		careerLevel: actor.system.careerLevel,
		intMod: actor.system.attributes.int.mod,
		insight: actor.system.knowledgeInsight,
		insightName: actor.system.knowledgeInsightName ?? "",
		bonus: actor.system.knowledgeBonus ?? 0,
		synergyRanks: synergy ? actor.system.skills[synergy]?.ranks ?? 0 : 0,
		choices: {
			synergy, discretionary: requestDiscretionary(request), unnamed: num(unnamed), interest,
			featModifiers: [...featRules.modifiers, ...more],
			threatIncrease: (request?.threat ?? 0) + featRules.threat,
			errorIncrease: (request?.error ?? 0) + featRules.error + (Number(error) || 0),
			errorToOne: featRules.errorToOne ?? 0
		}
	});
	const plain = assemble();
	// What the parts registered for Knowledge checks bring, read against the check as it stands (Breakthrough, p86).
	const parts = KNOWLEDGE_PARTS.map((part) => part(actor, plain, { kind })).filter(Boolean);
	const more = parts.flatMap((part) => part.modifiers ?? []).filter((modifier) => modifier.value);
	return { featRules, assembled: more.length ? assemble(more) : plain, commits: parts.map((part) => part.commit).filter(Boolean) };
}

/**
 * What else a Knowledge check takes (registerKnowledgePart): each part is given the roller and the check as it stands,
 * and what it's for (`kind`, undefined when nothing says), and may return modifiers and a `commit` to run as it's
 * rolled, or null.
 * @type {((actor: Actor, assembled: {bonus: number}, made: {kind?: string}) => {modifiers?: object[], commit?: () => Promise<boolean>}|null)[]}
 */
const KNOWLEDGE_PARTS = [];

/**
 * Add a part to every Knowledge check, its read-out and the sheet's total (knowledgeCheck), such as a readied
 * Breakthrough (p86; module/actions/class-extras.js).
 * @param {(actor: Actor, assembled: {bonus: number}, made: {kind?: string}) => {modifiers?: object[], commit?: () => Promise<boolean>}|null} part
 */
export function registerKnowledgePart(part) {
	KNOWLEDGE_PARTS.push(part);
}

/**
 * Ask for, then roll, an agent's Knowledge check (p101). It's passive, so it
 * goes to the GC blind.
 * @param {Actor} actor
 * @param {object} [options]
 * @param {RollRequest} [options.request] A Knowledge check the GC asked for, with its DC, ranges and modifier.
 * @param {{dc: number, hint: string, extra?: object}} [options.fixed] A DC an ability sets, which the dialog doesn't show
 *   (Digital Fingerprints', p39; M101): the hint stands in its place, and `extra` goes on the card.
 * @param {{message: string, role: string, error?: number}} [options.group] The group check it belongs to (p101): a
 *   task-based Knowledge check may be an opposed, directed, team or cooperative check. Its role rules out taking 10 or
 *   20 (p93), and the group sets the DC (`dc`) and what the check is for (`kind`).
 * @param {string} [options.kind] The one thing it's for (KNOWLEDGE_KINDS), where the caller has said.
 * @param {number|null} [options.dc] The group's DC for this roller, null for none.
 * @param {boolean} [options.quick=false] Roll the dialog's defaults without showing it (M217).
 * @returns {Promise<ChatMessage|null>}
 */
export async function rollKnowledgeCheck(actor, { request, fixed = null, group = null, kind: fixedKind = null, dc: groupDc = null, quick = false } = {}) {
	// A group check's role may rule out taking 10 or 20 (p93).
	const role = group ? GROUP_ROLE_RULES[group.role] ?? null : null;
	const groupNoTake = Boolean(role?.opposed || role?.cooperative);
	const kinds = KNOWLEDGE_KINDS.includes(fixedKind) ? [fixedKind] : KNOWLEDGE_KINDS;
	const kindOf = (values) => (kinds.includes(values.kind) ? values.kind : kinds[0]);
	// Feats' and abilities' rules: a Knowledge check "with" a skill is one that skill gives synergy to.
	const ruleContext = { ...rollerContext(actor), knowledge: true };
	const early = rollRules(actor, "knowledge", ruleContext, { scope: "knowledge" });
	const featToggles = ruleToggles(actor, early.offered);
	// The check as the dialog stands, for its read-out, and as it's rolled: the same rules, boxes ticked and all (F-099).
	// A Knowledge check about a targeted character reads their rules too (Plausible Deniability, p76).
	const madeWith = (values, { quiet = false } = {}) => knowledgeCheck(actor, {
		ruleContext, synergy: values.synergy || null, ticked: tickedRules(values, featToggles), target: request ? requestTarget(request) : targetedActor(),
		request, unnamed: values.unnamed, interest: interestPlan(actor, values, { knowledge: true, quiet }).check,
		kind: kindOf(values), error: group?.error ?? 0
	});
	const form = await formDialog("knowledge", {
		featToggles,
		// Photographic Memory makes it active, so the line says so (p202; F-194).
		knowledgeHint: early.effects.knowledgeActive ? "spycraft.check.knowledgeHintActive" : "spycraft.check.knowledgeHint",
		// Photographic Memory takes 10 in 1 round or 20 in 1 minute (p202).
		takeOptions: early.effects.knowledgeTake && !groupNoTake ? { 0: "spycraft.check.rollDie", 10: "spycraft.knowledge.take.10", 20: "spycraft.knowledge.take.20" } : null,
		request: requestNote(request),
		// A group's DC isn't the roller's to change: the helpers' 15 or the leader's result less 10, or none for a side (p93).
		fixedDc: fixed ? fixed.hint : group ? (groupDc === null ? t("spycraft.check.dcUnknown") : String(groupDc)) : null,
		synergyOptions: [{ value: "", label: t("spycraft.check.synergyNone") }, ...synergyOptions(actor, null, [])],
		// A question, a route or another task: what a critical result brings (p101).
		kindOptions: kinds.map((value) => ({ value, label: t(`spycraft.knowledge.kinds.${value}`) })),
		// One unnamed modifier stands above the Advanced fold (M185); the guide says what else counts (M187).
		guideRows: guideRows("knowledge"),
		interests: interestDialog(actor, { knowledge: true })
	}, t("spycraft.check.knowledge"), {
		quick,
		// The read-out (M185): the check as it would be rolled with the dialog's choices (knowledgeCheck).
		render: (_event, dialog) => {
			const root = dialog.element.querySelector(".spycraft-check-dialog--quick");
			if (!root) return;
			const kept = new Map();
			const madeAt = (values) => {
				const key = JSON.stringify(values);
				if (!kept.has(key)) kept.set(key, madeWith(values, { quiet: true }));
				return kept.get(key);
			};
			// Off the page (quickForm) no read-out follows, but a box the check doesn't ask is unticked all the same.
			if (!root.isConnected) showOfferedBoxes(root, featToggles, madeAt(formValues(root)).featRules.offered);
			wireQuickDialog(root, dialog, {
				readout: () => {
					// Only the boxes the synergy chosen still asks: a skill feat's bonus for its own skills counts by itself once
					// one of them lends synergy (F-187; module/actions/rule-boxes.js).
					showOfferedBoxes(root, featToggles, madeAt(formValues(root)).featRules.offered);
					const values = formValues(root);
					const { assembled } = madeAt(values);
					return { take: Number(values.take) || 0, bonus: assembled.bonus, modifiers: assembled.modifiers, dc: parseDc(values.dc) };
				}
			});
		}
	});
	if (!form || requestClosed(request)) return null;

	const { featRules, assembled, commits } = madeWith(form);
	const interests = interestPlan(actor, form, { knowledge: true, quiet: true });
	// Black Cat's curse widens the error range, and with Tough Luck prices each threat higher (p191, p193).
	ruleCosts(assembled, featRules, actor);
	// Photographic Memory and Card Shark's gambling make it active, so action dice may boost it (p202–203).
	if (featRules.effects.knowledgeActive) Object.assign(assembled, { mode: "active", boostable: true });
	// A directed check is rolled in secret, one made active too (p94).
	if (role?.mode && assembled.mode === "active") assembled.mode = role.mode;
	// Overland Shortcut takes 10 with a Knowledge check to navigate (p75); Photographic Memory takes 10 or 20 (p202).
	// A shaken character takes neither (p344): Overland Shortcut's check is rolled instead.
	const noTake = actor.system.conditionEffects?.noTake;
	const chosen = featRules.effects.knowledgeTake && [10, 20].includes(Number(form.take)) ? Number(form.take) : 0;
	// Neither counts in an opposed or cooperative check, where no one takes 10 or 20 (p93).
	const take = groupNoTake ? 0 : featRules.effects.knowledgeTake10 && !noTake ? 10 : chosen;
	// Taken as the player chose, not as Overland Shortcut takes it.
	const takenAsChosen = Boolean(chosen) && take === chosen;
	if (takenAsChosen) {
		if (shakenBarsTake(noTake, take)) return null;
		const allowed = canTake({ take, allowed: true, error: assembled.error, mode: assembled.mode });
		if (!allowed.allowed) return refuseRoll(`spycraft.check.cantTake.${allowed.reason}`, { take, widest: allowed.errorLimit ?? TAKE_ERROR_LIMIT });
	}
	const { natural, roll } = await naturalD20({ take });
	// A readied Breakthrough is spent as the check is made (p86; F-246).
	for (const commit of commits) await commit();
	// One update spends the agent's Interests and rules' uses. A Knowledge check taken as 10 or 20 is never boosted
	// (p91), so an Interest's boost isn't spent on it.
	const ruleUses = ruleUsesUpdate(actor, featRules.applied);
	await updateIfAny(actor, { ...interestsTaken(interests, !take).update, ...ruleUses.update });
	// What activating its error costs, which every check's rules may raise or cut (Plan of Action's 1 more die, p72; a
	// Knowledge check errs on a 1, p101; F-316): those rules are in the checks' scope, read here for their price alone.
	const priced = rollRules(actor, "knowledge", ruleContext, { scope: "check" });
	const { errorCost, errorCostCut } = priced.effects;
	const price = ruleCardNumbers({ errorCost, errorCostCut });
	return postCheckCard(actor, {
		actor: actor.uuid,
		knowledge: true,
		...price,
		...errorCostBy(price.errorCost, priced.applied),
		knowledgeKind: kindOf(form),
		...(ruleUses.spent.length ? { ruleUses: ruleUses.spent } : {}),
		attribute: "int",
		...assembled,
		natural,
		take,
		...(take ? { boostable: false } : {}),
		// How long Photographic Memory's take 10 or 20 took (p202).
		...(takenAsChosen ? { reason: t(`spycraft.knowledge.takeTime.${take}`) } : {}),
		dc: fixed ? fixed.dc : group ? groupDc : requestDc(request, form.dc),
		...requestLink(request),
		// The group check it's part of, whose card reads it (module/chat/group-card.js).
		...(group ? { group } : {}),
		...(fixed?.extra ?? {})
	}, roll);
}
