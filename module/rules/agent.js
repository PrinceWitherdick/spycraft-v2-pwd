/**
 * Everything an agent's sheet shows that the player doesn't type in, worked
 * out from what they do: bought attributes, the level-by-level record of
 * classes, the classes' tables, origin grants, skill ranks and the Wealth
 * split. The AgentModel gathers those into plain objects and calls
 * `deriveAgent`, so the whole of Step 8 (p61–62) is testable without Foundry.
 * Page numbers are PDF page indexes (printed page + 2).
 */

import { ATTRIBUTES, SKILLS } from "../config.js";
import {
	LEVEL_ZERO_VITALITY,
	abilityKey,
	abilityLevels,
	classLevels,
	classTotals,
	coreAbilityClasses,
	formatGearPicks,
	givesAbility,
	legacyAbilities,
	skillPointsForLevel,
	tierRules,
	vitalityForLevel
} from "./classes.js";
import { crossClassKey, crossClassLegacy, crossClassProblems, foldedCrossClass } from "./cross-class.js";
import { heldBanned } from "./campaign-bans.js";
import { FRAGILE_VITALITY, NO_CAMPAIGN, cakewalkLimit, featFitsChoice, modularTrade } from "./campaign-qualities.js";
import { poolDie } from "./bonus-dice.js";
import { checkRanges, focusRanks, formatRanges } from "./checks.js";
import {
	MAX_LEVEL,
	XP_BY_LEVEL,
	actionDice,
	attributeModifier,
	maxSkillRank,
	resultCap,
	subplotLimit
} from "./core-tables.js";
import { sizeModifier } from "./combat.js";
import { SIZE_ORDER } from "./gear-codes.js";
import { conditionModifiers, losesDexForRanks, vulnerableOnlyFlatFooted, withClimbingFeats } from "./conditions.js";
import { agingModifiers, checkPointBuy, originFeatChoices } from "./creation.js";
import { abilityPickParts, classPickInput, heldPickGroups, openAbilityPicks, picksAtLevel } from "./ability-picks.js";
import { drainedLevels, forfeitFeats } from "./drain.js";
import { permanentLoss } from "./attribute-damage.js";
import { combatProfile, defenseParts, initiativeParts, injurySpeed, saveParts, skillBonuses, temporaryAttributes } from "./character.js";
import { strainOf } from "./endurance.js";
import { buildUpTracks, sizedWounds } from "./damage.js";
import { heldGear } from "./gear-rules.js";
import { thrusterSpeed } from "./athletics.js";
import {
	EFFECTS,
	apartBest,
	apartModifiers,
	classFeatCounts,
	legacyOnce,
	derivedContextOf,
	derivedModifiers,
	doubledDiceOf,
	featCountByTree,
	heldAbilities,
	heldFeats,
	heldOrigins,
	expandSourceRules,
	OWN_PICKS,
	optionPickKey,
	raiseTreeInsight,
	resolveSourceRules,
	ruleEffects,
	sourceGrants,
	sourceRules,
	withApartResistances,
	withRuleResistances
} from "./feat-rules.js";
import { deriveLoadout, withFavoredGear } from "./gear.js";
import { ownGearWarnings } from "./own-gear.js";
import { pickFeatures } from "./gear-feats.js";
import { longTermGearApplies } from "./long-term-gear.js";
import { GADGET_FLIGHT, userBurrow, withGadgetFlight } from "./gadgets.js";
import { grantNames, grantedProficiencies, stageScores, totalGrants, unmetFocusLimits, unmetForteLimits } from "./grants.js";
import { abilityClassSkills, abilityClassSkillsAt, abilityGrantArrival, isAbilityClassSkill } from "./ability-class-skills.js";
import { originPickProblems } from "./origin-options.js";
import { keyWords } from "./formula-words.js";
import { crossroadsBenefits } from "./mission.js";
import { trainingRanks } from "./resources.js";
import { checkPrerequisites, featsReferenced } from "./prerequisites.js";
import { bonusFeatSlots, boostedFacts, featCovers, fitBonusFeats, prerequisitesWithBoost, replacementFeatSlots, widenFeatSource } from "./feat-picks.js";
import {
	APPEARANCE_SKILLS,
	ORIGIN_RESULT_CAP_LIMIT,
	earmarkedSkillPoints,
	focusesEarned,
	freeFocuses,
	maxFirstProblems,
	pairedRanks,
	rankCost,
	ranksHeld,
	spendSkillPoints
} from "./skills.js";
import {
	formatPossessions,
	homeChoices,
	lifestyleBenefits,
	lifestyleHomes,
	missionCash,
	personalVehicles,
	possessionPicks,
	raisedStat,
	WEALTH_STATS,
	wealthAllocated,
	wealthScore
} from "./wealth.js";
import { abilityStartingDice } from "./teamwork.js";
import { CALIBER_SHIFTS, characterProfile, lieutenantBuildWarnings } from "./partners.js";
import { scentRange, scentSenses } from "./senses.js";
import { originInsightRaise } from "./opponent-facts.js";

/** A Medium character's base Speed, in feet (p327). */
export const BASE_SPEED = 30;

/** Every character has 2 Interests before Table 1.3 adds more (Table 1.3 notes, p29). */
export const BASE_INTERESTS = 2;

/**
 * @typedef {object} ClassInput
 * @property {string} name
 * @property {string} tier            "base", "expert" or "master".
 * @property {number} vitalityDie
 * @property {number} skillPoints     Skill points per level before Int.
 * @property {number} proficiencies   Weapon proficiencies at Career Level 1.
 * @property {string[]} classSkills
 * @property {object[]} table         One row per class level: bab, fortitude, reflex, will, defense, initiative, wealth, gear, abilities.
 * @property {string} [coreAbility]   The core ability's name, such as "Accurate" (p30).
 * @property {object[]} [requirements] An expert class's entry requirements, as parsePrerequisites returns them.
 */

/**
 * @typedef {object} AgentInput
 * @property {Record<string, {base: number, bonus: number}>} attributes
 *   `base` is the score bought at creation; `bonus` covers everything else
 *   (temporary effects, attribute damage, class abilities). Bonuses don't
 *   add skill points or focuses (p19).
 * @property {{class: string, vitality: number, attribute: string}[]} advancement
 *   One entry per Career Level, in order: the class, the vitality roll, and
 *   at Levels 4/8/12/16/20 the attribute raised.
 * @property {Record<string, ClassInput>} classes    By id; every class the agent owns.
 * @property {object[]} grants                       The Talent's and Specialty's grants.
 * @property {{id: string, name: string, rules: object[]}[]} [origins] The Talent and Specialty, for their rules.
 * @property {Record<string, {bought?: number[], ranks?: number, misc: number, focuses?: string[], fortes?: {focus: string, detail: string}[]}>} skills
 *   Only skills with ranks, a misc modifier or focuses need be listed. `bought` holds the ranks
 *   bought at each Career Level, Level 1 first (p66); `ranks` alone is read as all bought at Level 1.
 * @property {{lifestyle: number, possessions: number, spendingCash: number, liquidated?: number, grantedSold?: Record<string, number>}} wealth
 *   `liquidated` is the Wealth points given up in the field (p222), which no longer count as unspent; `grantedSold`, by
 *   statistic, the origins' and feats' points liquidated, which no longer raise it.
 * @property {number} interestsTaken
 * @property {number} [interestsGivenUp] Interests given up in play, whose slots are lost for good (p55; M139).
 * @property {{id: string, name: string, tree: string, requirements: object[], waived: boolean, held?: string}[]} [feats]
 *   The agent's feats, with their prerequisites as parsePrerequisites returns them, and how each is held (FEAT_HOLDS).
 * @property {string[]} [proficiencies]      Weapon proficiencies held.
 * @property {object[]} [gearItems]          Owned gear (gear-rules.js gearEntryOf), whose rules join the feats'.
 * @property {string[]} [proficiencyFortes]  Proficiency fortes held; they count against the same allowance.
 * @property {number} xp
 * @property {"faction"|"freelance"} [allegiance]
 * @property {import("./gear.js").OwnedGear[]} [inventory] Gear the agent owns.
 * @property {import("./gear.js").StoredGear} [gear]       Reserve, team pick, upgrade trades and Common Items.
 * @property {number} [missionCaliber=1]
 * @property {number} [peakCaliber] The highest Caliber the mission reached (p223); missionCaliber when it never fell.
 * @property {number} [caliberFellAt] When the Caliber last fell (server time, ms), 0 for never (p223).
 * @property {string[]} [conditions]  The agent's statuses (module/rules/conditions.js).
 * @property {number} [stress=0]      Stress damage built up (p341).
 * @property {number} [subdual=0]     Subdual damage built up (p341).
 * @property {{key: string, attribute?: string}[]} [injuries] Critical injuries still healing (Table 5.5, p334).
 * @property {Record<string, {temporary: number, permanent: number}>} [attributeDamage] Attribute damage (p19).
 * @property {import("./campaign-qualities.js").CampaignEffects} [campaign] The campaign qualities in play (p407–410).
 * @property {{classes: string[], trees: string[], feats: string[]}} [bans] The classes and feats the GC left out of the
 *   campaign (module/rules/campaign-bans.js; p43, p67, p210).
 * @property {string} [crossroads]    The highest Crossroads Title earned, "" for none (Table 1.16, p56).
 * @property {number} [fortuneDice=0] The dice a Pointman's Improved Fortune gave this session (p43; M94).
 * @property {number} [pickCaliber]   The mission's Caliber with big budget's or shoe string's shift, not held to I–V (p408, p410).
 * @property {number} [modularFeats=0] Modular: feats bought (positive) or feat choices given up (negative) at creation (p410).
 * @property {number} [purchasedFeats=0] Feats bought with XP under feat purchase (p409).
 * @property {number} [drained=0] Career Levels drained (p342–343): the latest that many are forfeit, the first never.
 *   A feat's `created` time orders which feats go with them, the latest first.
 * @property {number|null} [missionLevel] The Career Level when the last mission paid out (p29, p409).
 * @property {number} [cakewalkChecks=0] Checks picked for cakewalk this mission (p408).
 * @property {string} [size="M"]      The agent's Size letter (module/rules/gear-codes.js SIZES).
 * @property {number|null} [age]      Age in years, for Table 1.17's modifiers (p62–63); null when not known.
 * @property {object|null} [restrictions] The mission's Table 7.8 gear restrictions (p439, module/rules/mission.js gearRestrictionEffects).
 * @property {boolean} [burned=false] Burned or targeted for liquidation: no mission gear (p442).
 * @property {{level: number}|null} [lieutenant] A personal lieutenant, and the career level it may reach (p206; M96):
 *   32 attribute points, 1 action die, and no Wealth, mission gear, core abilities, Interests or Caliber shifts.
 * @property {(group: import("./ability-picks.js").AbilityPicks) => string} [chosenLabel] What's chosen for a class
 *   ability, in words (module/sheets/ability-pick-labels.js chosenLabel), which its rules' cards name it by (F-155).
 */

/** An agent with nothing recorded about gear yet. */
const NO_GEAR = Object.freeze({
	reserve: { picks: {}, bonusPicks: 0, items: 0, bonusItems: 0 },
	teamPick: "",
	upgradeTrades: {},
	commonItems: 0,
	missionItems: 0
});

/**
 * @param {string} key
 * @param {object} [data]
 * @returns {{key: string, data: object}}
 */
const warning = (key, data = {}) => ({ key, data });

/** A skill's name from its key, for a warning's words: "senseMotive" is "Sense Motive". */
const skillWords = (key) => keyWords(key).replace(/\b\w/g, (letter) => letter.toUpperCase()).replace(/ Of /g, " of ");

/**
 * Half a value, rounded down, when a condition calls for it (p342–344).
 * @param {boolean} half
 * @param {number} value
 * @returns {number}
 */
const halveIf = (half, value) => (half ? Math.floor(value / 2) : value);

/**
 * Work out an agent's derived values.
 *
 * A feat whose prerequisites are lost, or an expert class whose requirements
 * are, is kept but does nothing until they're met again (p67, p173). What it
 * no longer adds may cost another its prerequisites in turn, so the agent is
 * worked out again without them until nothing more lapses.
 * @param {AgentInput} input
 */
export function deriveAgent(input) {
	let lapsed = { feats: new Set(), classes: new Set() };
	for (;;) {
		const { derived, featSources, classSources } = deriveOnce(input, lapsed);
		const feats = derived.lapsed.feats.filter((id) => !lapsed.feats.has(id));
		const classes = derived.lapsed.classes.filter((id) => !lapsed.classes.has(id));
		if (!feats.length && !classes.length) return derived;
		// When what the newly lapsed bring is only for the rolls, working the agent out again would give the
		// same numbers and checks, and only their rules would be gone from the list.
		const refs = new Set(feats.map((id) => `feat:${id}`));
		const dropped = [...featSources.filter((source) => refs.has(source.ref)), ...classes.flatMap((id) => classSources.get(id) ?? [])];
		const everything = [...featSources, ...[...classSources.values()].flat()];
		if (onlyForRolls(dropped, derived.rules, everything)) return withoutRulesOf(derived, dropped);
		// The sets only grow, and are no bigger than the feats and classes held, so this ends.
		lapsed = { feats: new Set([...lapsed.feats, ...feats]), classes: new Set([...lapsed.classes, ...classes]) };
	}
}

/** The rule source a rule came from, by the ref sourceRules gives it (its source's ref, a slash and its id). */
const fromSource = (rule, source) => rule.ref.startsWith(`${source.ref}/`);

/**
 * Whether a rule goes into the numbers deriveOnce works out, rather than only
 * the rolls: a derived modifier, or an effect on the character (feat
 * allowances and doubled dice among them).
 * @param {object} rule As sourceRules gives it.
 * @returns {boolean}
 */
const touchesNumbers = (rule) => (rule.kind === "modifier" && rule.roll === "derived")
	|| (rule.kind === "effect" && (EFFECTS[rule.key]?.scope === "actor" || rule.key === "doubledDice"));

/**
 * Whether taking some rule sources away changes nothing deriveOnce works out
 * but the list of rules: they bring no grants and no rule that touches the
 * numbers, and no rule anywhere gives way to them by name (`when.withoutFeat`,
 * the only circumstance that reads the feats held).
 * @param {import("./feat-rules.js").RuleSource[]} dropped
 * @param {object[]} rules           The pass's, from sourceRules.
 * @param {import("./feat-rules.js").RuleSource[]} everything Every source the pass could count.
 * @returns {boolean}
 */
function onlyForRolls(dropped, rules, everything) {
	if (dropped.some((source) => source.grants.length)) return false;
	if (rules.some((rule) => touchesNumbers(rule) && dropped.some((source) => fromSource(rule, source)))) return false;
	const names = new Set(dropped.map((source) => String(source.name ?? "").toLowerCase()));
	return !everything.some((source) => source.rules.some((rule) =>
		[rule.when?.withoutFeat ?? []].flat().some((name) => names.has(String(name).toLowerCase()))));
}

/**
 * deriveAgent's result with the rules of some sources taken off its list.
 * @param {object} derived
 * @param {import("./feat-rules.js").RuleSource[]} dropped
 * @returns {object}
 */
function withoutRulesOf(derived, dropped) {
	return { ...derived, rules: derived.rules.filter((rule) => !dropped.some((source) => fromSource(rule, source))) };
}

/**
 * A personal lieutenant's rule sources without the effects that shift the mission's Caliber, which none of its options
 * does (p206; M96). Anyone else's are as they were.
 * @param {import("./feat-rules.js").RuleSource[]} sources
 * @param {import("./partners.js").CharacterProfile} profile
 * @returns {import("./feat-rules.js").RuleSource[]}
 */
function withoutCaliberShifts(sources, profile) {
	if (profile.caliberShifts) return sources;
	const shifts = (rule) => rule.kind === "effect" && CALIBER_SHIFTS.includes(rule.key);
	return sources.map((source) => (source.rules.some(shifts) ? { ...source, rules: source.rules.filter((rule) => !shifts(rule)) } : source));
}

/** How a feat is held (FEAT_HOLDS); feats from before the field are held for good. */
const heldAs = (feat) => feat.held || "permanent";

/**
 * Temporary feats the agent already holds otherwise, which add nothing (p173).
 * @param {{id: string, name: string, held?: string}[]} feats
 * @returns {Set<string>} Their ids.
 */
function duplicateTemporaryFeats(feats) {
	const same = (a, b) => a.name.toLowerCase() === b.name.toLowerCase();
	return new Set(feats.filter((feat, index) => heldAs(feat) === "temporary"
		&& feats.some((other, at) => other !== feat && same(other, feat) && (heldAs(other) !== "temporary" || at < index)))
		.map((feat) => feat.id));
}

/**
 * A Size letter moved some steps along Table 4.4's order (module/rules/gear-codes.js SIZE_ORDER), at either end at most.
 * @param {string} size
 * @param {number} steps
 * @returns {string}
 */
export function steppedSize(size, steps) {
	const index = SIZE_ORDER.indexOf(size);
	if (index < 0 || !steps) return size;
	return SIZE_ORDER[Math.min(SIZE_ORDER.length - 1, Math.max(0, index + Math.trunc(steps)))];
}

/**
 * Copies of a feat past what the book lets an agent hold, which are idle as lapsed feats are (p173, p178, p193,
 * p199–203). A feat is held once unless it's `repeatable`; a `maxTimes` caps a repeatable one (Toughness 3, Trouble
 * Magnet 2); a feat whose copies `repeatsDiffer` (Extra Gear, Weapon Focus, the Skill Mastery chain…) needs a
 * different option or pick on each. Copies count in the order they were taken. Temporary feats are left to
 * duplicateTemporaryFeats, and an unchosen copy isn't the same as another until it's chosen.
 * @param {{id: string, name: string, held?: string, repeatable?: boolean, maxTimes?: number|null, repeatsDiffer?: boolean, choice?: string, pick?: string, created?: number}[]} feats
 * @returns {Map<string, "repeated"|"tooMany"|"sameChoice">} Each idle copy's id, and why.
 */
export function repeatedFeats(feats) {
	const result = new Map();
	const byName = new Map();
	(feats ?? []).forEach((feat, index) => {
		if (heldAs(feat) === "temporary") return;
		const key = String(feat.name ?? "").toLowerCase();
		if (!byName.has(key)) byName.set(key, []);
		byName.get(key).push({ feat, index });
	});
	for (const copies of byName.values()) {
		if (copies.length < 2) continue;
		copies.sort((a, b) => (a.feat.created ?? 0) - (b.feat.created ?? 0) || a.index - b.index);
		const kept = [];
		for (const { feat } of copies) {
			const choice = `${feat.choice ?? ""}|${feat.pick ?? ""}`;
			const first = kept[0];
			let reason = null;
			if (first && !first.repeatable) reason = "repeated";
			else if (first && Number.isInteger(first.maxTimes) && kept.length >= first.maxTimes) reason = "tooMany";
			else if (first?.repeatsDiffer && choice !== "|" && kept.some((other) => `${other.choice ?? ""}|${other.pick ?? ""}` === choice)) reason = "sameChoice";
			if (reason) result.set(feat.id, reason);
			else kept.push(feat);
		}
	}
	return result;
}

/**
 * Why a feat dropped on an agent may not be gained at all (p173; Q2, M147): a feat that may not repeat and is held
 * already, or one held as often as it may be. A copy that only repeats another's option can't be known until it's
 * chosen, so repeatedFeats leaves that one idle instead. Temporary feats are never refused here.
 * @param {object[]} held The agent's feats, as repeatedFeats takes them.
 * @param {object} incoming The dropped feat, the same way.
 * @returns {"repeated"|"tooMany"|null}
 */
export function featRefusal(held, incoming) {
	if (!incoming || heldAs(incoming) === "temporary") return null;
	const reason = repeatedFeats([...(held ?? []), { ...incoming, id: "\u0000incoming", created: Infinity }]).get("\u0000incoming");
	return reason === "repeated" || reason === "tooMany" ? reason : null;
}

/** A class source's Cross-Class Ability and the option keys picked for it (p42), or null when it has none. */
function crossClassPicks(source) {
	const ability = (source.abilities ?? []).find((entry) => entry.crossClass?.length);
	if (!ability) return null;
	const key = abilityKey(ability.name);
	return { ability, chosen: (source.picks ?? []).filter((pick) => pick.ability === key).map((pick) => pick.option) };
}

/** deriveOnce's warnings for a cross-class pick taken more often than its grades allow, or held already (p42). */
function crossClassWarnings(classes, input, native) {
	const warnings = [];
	for (const cls of classes.filter((entry) => entry.level > 0)) {
		const picks = crossClassPicks(input.classes[cls.id]);
		if (!picks) continue;
		const { repeated, held: dup } = crossClassProblems(picks.ability.crossClass, picks.chosen, native);
		if (repeated.length) warnings.push(warning("spycraft.warnings.crossClassRepeated", { names: repeated.join(", ") }));
		if (dup.length) warnings.push(warning("spycraft.warnings.crossClassHeld", { names: dup.join(", ") }));
	}
	return warnings;
}

/**
 * deriveOnce's warnings for what the agent holds that the GC left out of the campaign (p43, p67, p210): a class, a
 * feat, a cross-class pick of a base class ruled out. Each is kept and still works; the GC decides what becomes of it.
 */
function banWarnings(classes, input, owned) {
	if (!["classes", "trees", "feats"].some((kind) => input.bans?.[kind]?.length)) return [];
	const taken = classes.filter((cls) => cls.level > 0);
	const crossClass = taken.flatMap((cls) => {
		const picks = crossClassPicks(input.classes[cls.id]);
		return picks ? picks.ability.crossClass.filter((entry) => picks.chosen.includes(entry.key)) : [];
	});
	const held = heldBanned(input.bans, {
		classes: taken.map((cls) => cls.name),
		// A feat lent for a while is its lender's to answer for.
		feats: owned.filter((feat) => heldAs(feat) === "permanent").map((feat) => ({ name: feat.name, tree: feat.tree })),
		crossClass
	});
	return [
		...(held.classes.length ? [warning("spycraft.warnings.classBanned", { names: held.classes.join(", ") })] : []),
		...(held.feats.length ? [warning("spycraft.warnings.featBanned", { names: held.feats.join(", ") })] : []),
		...(held.crossClass.length ? [warning("spycraft.warnings.crossClassBanned", { names: held.crossClass.join(", ") })] : [])
	];
}

/** deriveOnce's Career Levels, one at a time, since vitality, skill points and entry rules depend on order (p66), with the class skills of a level (`levelClassSkills`). */
function careerLevels({ advancement, classOf, campaign, levelGrants, grants, abilitySkills, allClassSkillsFrom, mod, intModAt }, warnings) {
	const increaseLevels = campaign.levels.attributes;
	// Each level's skill points buy ranks at the prices of the class that gave them (p66): its
	// class skills, the origin's, and every skill under Jack-of-all-trades (p409).
	const originPoints = [0, ...levelGrants.map((totals) => totals.skillPoints)];
	// The origin's class skills as of each level: one picked at a later Career Level prices only that level's points and
	// after (Reliable, p22).
	const levelClassSkills = (cls, index = advancement.length - 1) => (campaign.allClassSkills ? Object.keys(SKILLS)
		: [...new Set([...(cls?.classSkills ?? []), ...(levelGrants[index] ?? grants).classSkills])]);
	const running = new Map();
	const flagged = new Set();
	let unrolled = 0;
	const levels = advancement.map((entry, index) => {
		const level = index + 1;
		const first = index === 0;
		const cls = classOf(entry.class);
		const row = {
			careerLevel: level,
			classId: entry.class,
			roll: entry.vitality,
			first,
			increase: increaseLevels.includes(level),
			attribute: entry.attribute,
			// Origin skill points arrive with the level they're counted at (e.g. 1 more each level, p20).
			originSkillPoints: originPoints[level] - originPoints[level - 1],
			// With a class ability's for every class (the Virtuoso's, p87); its own class's come below, by class level.
			classSkills: campaign.allClassSkills ? levelClassSkills(cls, index)
				: [...new Set([...levelClassSkills(cls, index), ...abilityClassSkillsAt(abilitySkills, { careerLevel: level, classId: "" })])],
			// Skills whose maximum rank the origin raises by this level (Contract Professional, p24).
			maxBonus: levelGrants[index].maxRank
		};
		if (!cls) {
			if (!flagged.has(entry.class)) warnings.push(warning("spycraft.warnings.missingClass", { level }));
			flagged.add(entry.class);
			return { ...row, missing: true, vitality: null, skillPoints: row.originSkillPoints };
		}
		const classLevel = (running.get(entry.class) ?? 0) + 1;
		running.set(entry.class, classLevel);
		// Those a class ability gives, for its class's levels from the level it came at (Versatility, p41).
		if (!campaign.allClassSkills) row.classSkills = [...new Set([...row.classSkills, ...abilityClassSkillsAt(abilitySkills, { careerLevel: level, classId: entry.class, classLevel })])];
		// Every skill is a class skill for this class's levels from an ability's class level on (Evolved Mind, p80).
		if (classLevel >= (allClassSkillsFrom.get(entry.class) ?? Infinity)) row.classSkills = Object.keys(SKILLS);

		const rules = tierRules(cls.tier);
		if (classLevel === 1 && level < rules.minCareerLevel) {
			warnings.push(warning("spycraft.warnings.classTooEarly", { name: cls.name, level: rules.minCareerLevel }));
		}
		if (classLevel === rules.maxLevel + 1) {
			warnings.push(warning("spycraft.warnings.classOverMax", { name: cls.name, max: rules.maxLevel }));
		}
		if (first && !rules.canBeFirst) warnings.push(warning("spycraft.warnings.firstClassNotBase"));

		const vitality = vitalityForLevel({
			die: cls.vitalityDie, roll: entry.vitality, conMod: mod("con"), first,
			// Fragile: a fixed few points a level after the first (p409).
			fixed: campaign.fragile ? FRAGILE_VITALITY[cls.vitalityDie] ?? null : null
		});
		if (vitality === null) unrolled++;
		return {
			...row,
			className: cls.name,
			classLevel,
			die: cls.vitalityDie,
			vitality,
			skillPoints: skillPointsForLevel({ perLevel: cls.skillPoints, intMod: intModAt(level), first }) + row.originSkillPoints
		};
	});
	if (unrolled) warnings.push(warning("spycraft.warnings.vitalityUnrolled", { count: unrolled }));
	return { levels, levelClassSkills };
}

/** deriveOnce's skills as the sheet lists them (Chapter 2), and the focuses and fortes held past those each skill earns. */
function skillEntries({ input, training, held, ownRanks, currentClassSkills, cheapRanks, insight, grants, originCaps, levelEffects, lifestyle, maxRanks, mod, conditions, spending, careerLevel }) {
	let focusOverflow = 0;
	// Fortes beyond those granted that the skill's own focuses don't cover, which a feat's free fortes may (Depth of Study, p202).
	let forteOverflow = 0;
	const skills = Object.fromEntries(Object.entries(SKILLS).map(([key, config]) => {
		const { misc = 0, focuses = [], fortes = [] } = input.skills[key] ?? {};
		const trained = training.ranks[key] ?? 0;
		const ranks = held[key] + trained;
		const isClass = currentClassSkills.has(key);
		// The next rank's price. Well-Rounded's cheap ranks count those bought, as spendSkillPoints charges them, not
		// Talented's paired ones (p203).
		const cost = rankCost(isClass, (ownRanks[key] ?? 0) + 1, cheapRanks);
		// Unfair Advantage raises an origin's insight bonus with the skill by 1 (p203; M111).
		const skillInsight = insight(key) + originInsightRaise(grants.insight[key] ?? 0, levelEffects.insightUp);
		const appearance = APPEARANCE_SKILLS.includes(key) ? lifestyle.appearance : 0;
		const threatIncrease = grants.threat[key] ?? 0;
		// A focus skill with no focus at all is untrained whatever its ranks, and
		// counts only half of them, as the roll does (p100).
		const focus = config.focus ? focusRanks(ranks, focuses.length > 0) : { ranks, untrained: ranks === 0 };
		const flat = focus.ranks + skillInsight + misc + appearance;
		const untrained = focus.untrained;
		const ranges = formatRanges(checkRanges({ threatIncrease, untrained }));
		const baseCap = resultCap(ranks);
		// The origin's rise stops at 60 (p21); a feat's, such as Talented's, has no such limit (p203; F-192).
		const originCap = originCaps[key] ?? 0;
		const featCap = (grants.resultCap[key] ?? 0) - originCap;
		const skillMax = maxRanks + (grants.maxRank[key] ?? 0);
		const skill = {
			ranks,
			// Of them, the ranks Skill training lends for the mission (p284), and those Talented's pair gives (p203).
			trained,
			paired: held[key] - ownRanks[key],
			maxRanks: skillMax,
			classSkill: isClass,
			cost,
			// The parts of the bonus beyond ranks, attribute and misc, which the roll dialog lists.
			insight: skillInsight,
			// Whose it is, named on the card and the dialog in place of "Origin" (F-167).
			...(skillInsight && grantNames(grants, key) ? { insightName: grantNames(grants, key) } : {}),
			appearance,
			threatIncrease,
			bonuses: skillBonuses({ attributes: config.attributes, flat, mod, conditions }),
			// An origin raises the cap to at most 60, and never lowers one already there (p21).
			resultCap: (originCap > 0 ? Math.max(baseCap, Math.min(ORIGIN_RESULT_CAP_LIMIT, baseCap + originCap)) : baseCap) + Math.max(0, featCap),
			threatRange: ranges.threat,
			untrained,
			errorRange: ranges.error,
			overMax: ranks > skillMax || spending.overMax.includes(key)
		};
		if (config.focus) {
			const earned = focusesEarned(ranks, careerLevel) + (grants.focuses[key] ?? 0);
			// Fortes the origin gives take none of the skill's focuses (p20).
			const fortesGranted = grants.fortes[key] ?? 0;
			const extraFortes = Math.max(0, fortes.length - fortesGranted);
			const used = focuses.length + extraFortes;
			focusOverflow += Math.max(0, used - earned);
			forteOverflow += Math.min(extraFortes, Math.max(0, used - earned));
			Object.assign(skill, {
				// Fortes past what the skill earned, which a feat's free fortes may cover (fortesFree, set below).
				fortesOver: Math.min(extraFortes, Math.max(0, used - earned)),
				focusesEarned: earned,
				focusesUsed: used,
				fortesGranted,
				fortesOpen: Math.max(0, fortesGranted - fortes.length),
				// Which part of the skill the origin's fortes must go in, such as Pilot's air vehicles.
				forteLimits: grants.forteLimits[key] ?? []
			});
		}
		return [key, skill];
	}));
	return { skills, focusOverflow, forteOverflow };
}

/** deriveOnce's check of each feat held: its prerequisites, its tree, and the class bonus feat it may fill (p67, p173). */
function featCheckResults({ results, slots, fitted, campaign, lapsed, forfeit, duplicates, repeats }) {
	return Object.fromEntries(results.map(({ feat, counted, others, waived, result: found, base, boosted }) => {
		// A feat that needs Intense Study's higher career level and found no pick of it stays unmet.
		const slot = slots[fitted.fills[feat.id]];
		const result = boosted && !slot ? base : found;
		// A virtual feat meets prerequisites, but its restriction passes to the feat it qualifies (p173).
		const virtual = counted.filter((other) => other.held === "virtual");
		const without = virtual.length && result.met ? checkPrerequisites(feat.requirements, { ...others, careerLevel: others.careerLevel + (boosted && slot ? slot.careerLevel : 0), feats: counted.filter((other) => other.held !== "virtual") }) : null;
		const restrictedBy = without && !without.met ? featsReferenced(feat.requirements, virtual).map(({ name }) => name) : [];
		// A feat choice limited to a tree takes that tree's feats, or those of a tree a quality opens (p408–410).
		return [feat.id, {
			...result, waived, outsideTree: !featFitsChoice(campaign, feat.tree, feat.choiceTree ?? ""),
			lapsed: lapsed.feats.has(feat.id) || forfeit.has(feat.id) || (!waived && !result.met), duplicate: duplicates.has(feat.id), restrictedBy,
			...(repeats.has(feat.id) ? { repeat: repeats.get(feat.id) } : {}),
			// The class bonus feat it may fill, by its class's name (the Hacker's Bonus Feat).
			...(slot ? { bonus: slot.className || slot.name } : {}),
			...(forfeit.has(feat.id) ? { drained: true } : {})
		}];
	}));
}

/** deriveOnce's check of each class's entry requirements (p66–67), marked on the class, and the class ability choices still open (M209). */
function classStanding({ classes, classOf, facts, lapsed, proficienciesHeld }, warnings) {
	for (const cls of classes) {
		const source = classOf(cls.id);
		if (!tierRules(cls.tier).hasPrerequisites || !source.requirements?.length) continue;
		// What the class itself adds can't count toward entering it (p66), nor can temporary or virtual feats (p173).
		const own = classTotals([{ table: source.table, level: cls.level }]);
		cls.requirements = checkPrerequisites(source.requirements, {
			...facts, bab: facts.bab - own.bab, defense: facts.defense - own.defense,
			feats: facts.feats.filter((feat) => feat.held === "permanent")
		});
		// Once in the class, losing a requirement costs its abilities but not its numbers (p67).
		cls.lapsed = cls.level > 0 && (lapsed.classes.has(cls.id) || !cls.requirements.met);
		if (cls.lapsed) warnings.push(warning("spycraft.warnings.classPrerequisites", { name: cls.name }));
	}
	// Class ability choices still open (Fight On, Perfect Killer, Weapon Specialist…; M209), in classes held and working.
	// A core ability the class doesn't give this agent asks for nothing (p30).
	let openPicks = 0;
	const openNames = [];
	for (const cls of classes) {
		if (!(cls.level > 0) || cls.lapsed) continue;
		const source = classOf(cls.id);
		const open = openAbilityPicks(heldPickGroups(classPickInput(source, cls.level, proficienciesHeld), cls.abilities.map((ability) => ability.key)));
		openPicks += open.open;
		openNames.push(...open.names.map((name) => `${name} (${cls.name})`));
	}
	if (openPicks) warnings.push(warning("spycraft.warnings.abilityPicksOpen", { count: openPicks, names: openNames.join(", ") }));
	// A proficiency picked for an ability that the agent doesn't hold does nothing (Weapon Specialist, p51; F-289).
	const held = new Set(proficienciesHeld);
	for (const cls of classes) {
		if (!(cls.level > 0)) continue;
		const source = classOf(cls.id);
		for (const ability of (source.abilities ?? []).filter((entry) => entry.picks?.kind === "proficiency")) {
			const own = (source.picks ?? []).filter((pick) => pick.ability === optionPickKey(abilityKey(ability.name), OWN_PICKS) && pick.option);
			const unheld = own.map((pick) => pick.option).filter((key) => !held.has(key));
			if (unheld.length) warnings.push(warning("spycraft.warnings.abilityProficiencyUnheld", { name: ability.name, proficiencies: unheld.join(", ") }));
		}
	}
}

/**
 * deriveAgent with some feats and classes known to have lapsed.
 * @param {AgentInput} input
 * @param {{feats: Set<string>, classes: Set<string>}} lapsed Their ids.
 * @returns {{derived: object, featSources: import("./feat-rules.js").RuleSource[], classSources: Map<string, import("./feat-rules.js").RuleSource[]>}}
 *   deriveAgent's result, and the rule sources it counted: the feats' and gear's, and each class's abilities, lapsed or not.
 */
function deriveOnce(input, lapsed) {
	const warnings = [];
	const campaign = input.campaign ?? NO_CAMPAIGN;
	// What sets the character's build apart from an agent's: a personal lieutenant's (p206; M96).
	const profile = characterProfile(input.lieutenant);
	const increaseLevels = campaign.levels.attributes;
	const recorded = input.advancement.slice(0, MAX_LEVEL);
	// A drain forfeits the latest levels, never the first (p342–343); the record keeps them for their recovery.
	const drained = drainedLevels(recorded.length, input.drained ?? 0);
	const advancement = recorded.slice(0, recorded.length - drained);
	const careerLevel = advancement.length;
	const classOf = (id) => input.classes[id];
	// Weapon proficiencies the origin names are held outright, beside those picked, and one named twice brings a forte
	// in it (p20; M112).
	const granted = grantedProficiencies(input.grants ?? []);
	const proficienciesHeld = [...new Set([...(input.proficiencies ?? []), ...granted.held])];

	// Permanent attribute damage lowers the lasting score, though not the skill points it gave (p19).
	const lastingLoss = permanentLoss(input.attributeDamage);

	// Attributes: bought score, then the Talent, age, then Career Level increases (p17–19, p62–63).
	const bought = Object.fromEntries(ATTRIBUTES.map((key) => [key, input.attributes[key].base]));
	// Classes, their levels and abilities held (p30–31, p66).
	const byClass = classLevels(advancement);
	// A personal lieutenant gains no core abilities (p206).
	const cores = profile.coreAbilities ? coreAbilityClasses(advancement, (id) => classOf(id)?.tier) : new Set();
	const classes = Object.entries(input.classes).map(([id, cls]) => {
		const level = byClass.get(id) ?? 0;
		const core = cores.has(id);
		// A class's core ability is held only from the first base class and the first expert class taken (p30), so a
		// later class's is left out of what it lists, as well as of its rules (M209).
		const gives = givesAbility(cls.coreAbility, core);
		return {
			id,
			name: cls.name,
			tier: cls.tier,
			level,
			core,
			// Each ability's key finds its description on the class (abilityKey).
			abilities: abilityLevels((cls.table ?? []).slice(0, level)).filter((ability) => gives(ability.key))
		};
	});
	// Abilities held from a class's own levels, which a cross-class pick of the same doesn't add again (p42).
	const native = new Set(classes.filter((cls) => cls.level > 0).flatMap((cls) => cls.abilities.map((ability) => crossClassKey(cls.name, ability.key))));
	// A cross-class pick of a legacy ability counts as the class it emulates, so its numeral adds to the same ability from
	// the other classes, and real levels in the emulated class take over once they give as much (p31, p42–43; M112).
	const crossLegacy = crossClassLegacy(classes.map((cls) => ({ ...cls, definitions: classOf(cls.id).abilities ?? [], picks: classOf(cls.id).picks ?? [] })), native);
	const legacy = legacyAbilities([...classes.map(({ name, level, id }) => ({ name, level, table: classOf(id).table ?? [] })), ...crossLegacy]);
	const folded = foldedCrossClass(crossLegacy, classes.filter((cls) => cls.level > 0).flatMap((cls) => cls.abilities.map((ability) => ability.key)));
	const owned = input.feats ?? [];
	// The Career Level each feat was taken at (`takenAt`), from which what it does to ranks bought counts (Talented,
	// Well-Rounded, p203; F-196). One taken as the agent was made, or before the level was kept, counts from Level 1.
	const takenAtLevel = new Map(owned.map((feat) => [`feat:${feat.id}`, Math.max(1, Number(feat.takenAt) || 1)]));
	const takenFrom = (ref) => takenAtLevel.get(String(ref ?? "").split("/")[0]) ?? 1;
	const duplicates = duplicateTemporaryFeats(owned);
	// A feat held more often than its page allows, or a copy that repeats another's option (p173; M138).
	const repeats = repeatedFeats(owned);
	if (repeats.size) warnings.push(warning("spycraft.warnings.featRepeated", { names: [...new Set(owned.filter((feat) => repeats.has(feat.id)).map((feat) => feat.name))].join(", ") }));
	// Feats and the class abilities held bring grants and rules (module/rules/feat-rules.js), but not those that
	// have lapsed, a temporary feat already held, or a copy past what may be held.
	const idle = new Set([...lapsed.feats, ...duplicates, ...repeats.keys()]);
	// A drained class's own level as recorded, whose choices the drain holds (F-290).
	const recordedLevels = drained ? classLevels(recorded) : byClass;
	const classSources = new Map(classes.map((cls) => [cls.id, withoutCaliberShifts(classAbilitySources(input, cls, legacy, native, folded, proficienciesHeld, recordedLevels.get(cls.id) ?? cls.level), profile)]));
	warnings.push(...crossClassWarnings(classes, input, native));
	warnings.push(...banWarnings(classes, input, owned));
	// Glib Explanation and Statesman extend a Basic Skill feat, and its Skill Mastery feats, to another skill (p68, p78).
	const covers = featCovers(classes.filter(({ id }) => !lapsed.classes.has(id)).flatMap(({ id }) => classSources.get(id)));
	const featSources = withoutCaliberShifts(ruleSources(input, idle, proficienciesHeld).map((source) => widenFeatSource(source, covers)), profile);
	// A legacy ability shared by two classes comes once, at its added-up stage (p31; F-310).
	const sourcesOf = (list) => [...featSources, ...legacyOnce(list.flatMap(({ id }) => classSources.get(id)), legacy)];
	const sources = sourcesOf(classes.filter(({ id }) => !lapsed.classes.has(id)));
	// Feats' changes to attribute scores while their circumstances hold (a rage), as temporary changes are.
	// The rules as far as the Career Level alone works them out; the full set comes once the numbers are known, below.
	// The sources' rules as far as they stand whatever the numbers, expanded once for both passes that resolve them.
	const expanded = expandSourceRules(sources);
	const levelRules = resolveSourceRules(expanded, { careerLevel });
	const levelEffects = ruleEffects(levelRules, "actor", {}).effects;
	// Conditions (p342–344) and critical injuries (Table 5.5, p334) change scores and numbers below.
	// A held status's own numbers on top (a doubled Cheap Shot's, an Atemi's; M65). Dying doesn't knock out an agent
	// with Must Complete the Mission (p69), and Guts shrugs off fatigued's numbers (p176; M73).
	const conditions = conditionModifiers(input.conditions ?? [], input.conditionAdds ?? [], {
		awake: Boolean(levelEffects.consciousAtZero), shrugFatigue: Boolean(levelEffects.shrugFatigue)
	});
	const temporary = temporaryAttributes(conditions, input.injuries, input.attributeDamage);
	// What fatigue and attribute damage take off each score, which Hard-Wired's and Tunnel Vision's rolls ignore (p39, p82).
	const strain = strainOf(conditions, input.attributeDamage, { shrugFatigue: Boolean(levelEffects.shrugFatigue) });
	const allClassSkillsFrom = classSkillsEverywhere(levelRules);
	const raised = derivedModifiers(levelRules, { statuses: input.conditions ?? [], marks: input.marks ?? [] });
	for (const key of ATTRIBUTES) temporary[key] += raised[key] ?? 0;
	const featGrants = sourceGrants(sources, { careerLevel, startingDice: profile.dice ?? actionDice(careerLevel).count });
	// A class ability's class skills price only its class's levels from when they came (p32, p41, p66), so they're kept
	// apart from the origin's and the feats', which count for every level (module/rules/ability-class-skills.js).
	const abilitySkills = abilityClassSkills(featGrants, input.classes, advancement);
	const allGrants = [...(input.grants ?? []), ...featGrants.filter((grant) => !isAbilityClassSkill(grant))];
	// The origin's grants, with the feats' and abilities', at each Career Level; the last are the agent's now.
	const levelGrants = advancement.map((entry, index) => totalGrants(allGrants, index + 1, { scores: bought }));
	const grants = levelGrants.at(-1) ?? totalGrants(allGrants, careerLevel, { scores: bought });
	// The origin's own, which its panel lists.
	const originGrants = totalGrants(input.grants ?? [], careerLevel, { scores: bought });
	// Age is part of who the agent is from the start, so its modifiers count from Level 1 as the Talent's do.
	const aging = agingModifiers(input.age);
	const increaseAt = advancement.map((entry, index) =>
		(increaseLevels.includes(index + 1) && ATTRIBUTES.includes(entry.attribute) ? entry.attribute : null));
	/** The lasting score at a Career Level, which is what skill points and focuses use (p19). */
	const lastingScore = (key, level) => bought[key] + (grants.attributes[key] ?? 0) + (aging[key] ?? 0)
		+ increaseAt.slice(0, level).filter((raised) => raised === key).length;
	// Gear that replaces scores while it's worn (a diving hardsuit's joints, p286).
	const replaced = levelEffects.attributeSet ?? {};
	const attributes = Object.fromEntries(ATTRIBUTES.map((key) => {
		const permanent = lastingScore(key, careerLevel) + input.attributes[key].bonus - lastingLoss[key];
		const value = (Number.isFinite(replaced[key]) ? replaced[key] : permanent) + temporary[key];
		// A score that replaces the lasting one takes no permanent damage off.
		const steady = value + strain.temporary[key] + (Number.isFinite(replaced[key]) ? 0 : strain.permanent[key]);
		// The record sheet keeps the score before conditions and injuries beside the temporary one (p501).
		return [key, {
			value, mod: attributeModifier(value), steady, steadyMod: attributeModifier(steady), permanent, permanentMod: attributeModifier(permanent),
			talent: grants.attributes[key] ?? 0, aging: aging[key] ?? 0, conditions: temporary[key]
		}];
	}));
	const mod = (key) => attributes[key].mod;
	const intModAt = (level) => attributeModifier(lastingScore("int", level));

	// Modular trades feats for attribute points at creation, 2 a feat (p410).
	const modular = modularTrade(campaign, input.modularFeats ?? 0);
	// A personal lieutenant's scores are bought with 32 points (p206).
	const pointBuy = checkPointBuy(bought, profile.pointBuy ?? campaign.pointBuy + modular.points);
	if (pointBuy.invalid.length) warnings.push(warning("spycraft.warnings.pointBuyRange", { count: pointBuy.invalid.length }));
	if (pointBuy.remaining < 0) warnings.push(warning("spycraft.warnings.pointBuyOver", pointBuy));
	// Small screen: no starting score above 18, the Talent included (p410).
	const overStart = campaign.maxStartingScore == null ? 0
		: ATTRIBUTES.filter((key) => bought[key] + (grants.attributes[key] ?? 0) > campaign.maxStartingScore).length;
	if (overStart) warnings.push(warning("spycraft.warnings.startingScoreOver", { max: campaign.maxStartingScore }));
	// A tie for the lowest or highest score is the player's to settle (p19), so the Talent's or Specialty's waits on it.
	if (grants.unchosen || grants.ties) warnings.push(warning("spycraft.warnings.grantsUnchosen", { count: grants.unchosen + grants.ties }));
	const increasesUnchosen = advancement.filter((entry, index) =>
		increaseLevels.includes(index + 1) && !increaseAt[index]).length;
	if (increasesUnchosen) warnings.push(warning("spycraft.warnings.increaseUnchosen", { count: increasesUnchosen }));

	const { levels, levelClassSkills } = careerLevels({ advancement, classOf, campaign, levelGrants, grants, abilitySkills, allClassSkillsFrom, mod, intModAt }, warnings);

	// Classes' summed table rows (p66).
	const totals = classTotals(classes.map(({ id, level }) => ({ table: classOf(id).table, level })));

	// Step 8: derived values (p61–62).
	// Origin bonuses to a target: the best insight bonus plus any untyped ones.
	const insight = (target) => (grants.insight[target] ?? 0) + (grants.bonus[target] ?? 0);
	const vitalityMax = careerLevel === 0
		? LEVEL_ZERO_VITALITY
		: levels.reduce((sum, row) => sum + (row.vitality ?? 0), 0) + grants.vitality;

	// Wealth (p217–219).
	// Origin bonuses to Lifestyle and Possessions raise the statistic itself (p20–28), and feats such as Silver Spoon, Pack Rat
	// and Home Sweet Home raise it to 10 at most (p199).
	// Granted points liquidated in the field are gone for good (p222; F-059).
	const wealthGrant = (key) => Math.max(0, (grants[key] ?? 0) - (input.wealth.grantedSold?.[key] ?? 0));
	const wealthStat = (key) => raisedStat((input.wealth[key] ?? 0) + wealthGrant(key));
	const lifestyleRow = lifestyleBenefits(wealthStat("lifestyle"));
	// Feats that raise the appearance modifier whatever the circumstances (The Look's +1, p205).
	const appearanceUp = levelEffects.appearanceBonus ?? 0;
	const lifestyle = appearanceUp ? { ...lifestyleRow, appearance: (lifestyleRow.appearance ?? 0) + appearanceUp } : lifestyleRow;
	// Big budget adds 4 to every player character's Wealth (p408).
	// A personal lieutenant gains no Wealth (p206).
	const wealthTotal = profile.wealth ?? wealthScore(totals.wealth + grants.wealth, mod("cha")) + campaign.startingWealth;
	const allocated = wealthAllocated(input.wealth);
	// Points liquidated in the field are gone until levels earn them back (p222).
	const unspentWealth = wealthTotal - allocated - (input.wealth.liquidated ?? 0);
	if (unspentWealth < 0) warnings.push(warning("spycraft.warnings.wealthOver", { total: wealthTotal }));
	// At Lifestyle 5 or 10, the homes of lower Lifestyles kept in place of its own: any two or three, no two the same,
	// none a Lifestyle that grants options itself (Table 4.1 *, p218; M120).
	// Only the homes the Lifestyle has a choice of are read: those chosen at another Lifestyle have no select to clear.
	const homes = lifestyleHomes(wealthStat("lifestyle"), homeChoices(wealthStat("lifestyle"), input.wealth.homes));
	if (homes.invalid.length) warnings.push(warning("spycraft.warnings.lifestyleHomes", { count: homes.invalid.length, allowed: homes.allowed }));

	// The starting action dice (p63). Bleak and spirited change every player character's dice (p408, p410); a
	// Crossroads Title adds some (p56).
	const dice = actionDice(careerLevel);
	const crossroads = crossroadsBenefits(campaign.noCrossroads ? "" : input.crossroads ?? "");
	const diceCount = Math.max(0, dice.count + grants.actionDice + crossroads.dice + campaign.sessionDice);
	// What abilities count as the starting action dice: an origin or Crossroads Title changes it, a campaign
	// quality doesn't (p31, p408), and a Pointman's Improved Fortune does, 3 at most (p43; M94).
	const abilityDice = profile.dice ?? abilityStartingDice(dice.count + grants.actionDice + crossroads.dice, input.fortuneDice ?? 0);

	// Gear (Chapter 4): picks, Possessions, weight, armor and kits. Size scales what the agent carries (p219).
	// Test Subject's hulking makes the agent a Size larger than the one typed in (p27, p450; M138).
	const size = steppedSize(input.size || "M", Number(levelEffects.sizeSteps) || 0);
	const sizeMod = sizeModifier(size);
	// What feats and abilities add to the picks, Possessions, Reserve and Housings (module/rules/gear-feats.js, p39–80, p199).
	const featPicks = pickFeatures(ruleEffects(levelRules, "picks", {}).effects, careerLevel);
	const loadout = deriveLoadout({
		inventory: input.inventory ?? [],
		stored: input.gear ?? NO_GEAR,
		classPicks: totals.gear,
		// Power Lifting raises the Strength that counts for encumbrance only (p118).
		strength: attributes.str.value + (input.exertion?.strength ?? 0),
		size,
		wisdom: attributes.wis.value,
		wisMod: mod("wis"),
		chaMod: mod("cha"),
		allegiance: input.allegiance ?? "faction",
		missionCaliber: input.missionCaliber ?? 1,
		possessions: wealthStat("possessions"),
		lifestyle: wealthStat("lifestyle"),
		pickCaliber: input.pickCaliber ?? input.missionCaliber ?? 1,
		peakCaliber: input.peakCaliber ?? input.missionCaliber ?? 1,
		caliberFellAt: input.caliberFellAt ?? 0,
		toolLimits: input.toolLimits ?? null,
		restrictions: input.restrictions ?? null,
		burned: Boolean(input.burned),
		noMissionGear: !profile.missionGear,
		featPicks,
		startingDice: abilityDice,
		extraMechanisms: Number(levelEffects.extraMechanisms) || 0,
		// Underwater, a worn diving hardsuit counts 8 lbs. (p286).
		underwater: (input.conditions ?? []).includes("underwater"),
		longTerm: longTermGearApplies({ setting: input.longTermGear, allegiance: input.allegiance ?? "faction" }) ? { netWorth: Number(input.netWorth) || 0 } : null
	});
	warnings.push(...loadout.warnings);
	const { protection } = loadout;

	// Skills (Chapter 2), bought level by level (p66, p89).
	const maxRanks = maxSkillRank(careerLevel);
	const boughtRanks = Object.fromEntries(Object.keys(SKILLS).map((key) => {
		const { bought, ranks = 0 } = input.skills[key] ?? {};
		return [key, bought ?? (ranks ? [ranks] : [])];
	}));
	// Talented's pairs: a rank bought in one skill gives one in the other, neither past its maximum (p203).
	// Each pair counts the ranks bought from the Career Level its feat was taken at (F-196).
	const ownRanks = ranksHeld(boughtRanks, careerLevel);
	const pairs = levelRules.filter((rule) => rule.kind === "effect" && rule.key === "pairedSkills" && Array.isArray(rule.value))
		.flatMap((rule) => rule.value.map(([a, b]) => [a, b, takenFrom(rule.ref)]));
	const boughtSince = (key, level) => (boughtRanks[key] ?? []).slice(Math.max(0, level - 1), careerLevel).reduce((sum, ranks) => sum + (ranks || 0), 0);
	const held = pairedRanks(ownRanks, pairs, (key) => maxRanks + (grants.maxRank[key] ?? 0), boughtSince);
	// Well-Rounded's first ranks at 1 point each, even cross-class (p203), for the ranks bought once it's held.
	const cheapRanks = Math.max(0, Number(levelEffects.cheapRanks) || 0);
	const cheapFrom = Math.min(Infinity, ...levelRules.filter((rule) => rule.kind === "effect" && rule.key === "cheapRanks").map((rule) => takenFrom(rule.ref)));
	// Skill training lends ranks for the mission, none past 4, one resource at a time (p284). They count toward the
	// skills' bonuses and caps, not toward what the agent has bought or the prerequisites ranks meet.
	const training = input.training
		? trainingRanks({ allocation: input.training.allocation, power: input.training.power, held })
		: { ranks: {}, warnings: [] };
	for (const key of training.warnings) warnings.push(warning(`spycraft.training.${key}`));
	if ((input.training?.count ?? 0) > 1) warnings.push(warning("spycraft.training.oneAtATime"));
	const spending = spendSkillPoints({
		levels: levels.map((row) => ({ budget: row.skillPoints, classSkills: row.classSkills, maxBonus: row.maxBonus })),
		// The ranks bought at drained levels wait for their recovery rather than go stale (p343).
		bought: drained ? Object.fromEntries(Object.entries(boughtRanks).map(([key, list]) => [key, list.slice(0, careerLevel)])) : boughtRanks,
		// Points no level owns, 1 rank a point (Training, Evolved Mind, Hyperconscious, p80, p203).
		bonus: Math.max(0, Number(levelEffects.bonusSkillPoints) || 0),
		earmarked: earmarkedSkillPoints(levelRules),
		cheapRanks,
		cheapFrom: Number.isFinite(cheapFrom) ? cheapFrom : 1
	});
	// I Can Swim: the latest level's points, and any no level owns, may wait for a check; an earlier level's must be
	// spent before the next was gained (p202).
	const banking = Boolean(levelEffects.bankSkillPoints);
	const banked = banking ? Math.max(0, spending.levels.at(-1)?.remaining ?? 0) + spending.bonus.total - spending.bonus.used : null;
	const bankedEarlier = banking ? spending.levels.slice(0, -1).flatMap((level, index) => (level.remaining > 0 ? [index + 1] : [])) : [];
	if (bankedEarlier.length) warnings.push(warning("spycraft.warnings.bankedUnspent", { levels: bankedEarlier.join(", ") }));
	// Skills each level raises to their maximum before any other (Unlocked Potential, p203).
	const maxFirstLevels = maxFirstProblems(levels.map((row) => ({ maxBonus: row.maxBonus })), boughtRanks,
		levelEffects.maxFirst ?? []);
	if (maxFirstLevels.length) warnings.push(warning("spycraft.warnings.maxFirst", { levels: maxFirstLevels.join(", ") }));
	levels.forEach((row, index) => Object.assign(row, { skillSpent: spending.levels[index].spent, skillRemaining: spending.levels[index].remaining }));
	// The class skills of the level being gained now, which is where new ranks go.
	const currentClassSkills = new Set(levels.at(-1)?.classSkills ?? levelClassSkills(null));
	const entries = skillEntries({ input, training, held, ownRanks, currentClassSkills, cheapRanks, insight, grants, originCaps: originGrants.resultCap, levelEffects, lifestyle, maxRanks, mod, conditions, spending, careerLevel });
	const { skills, forteOverflow } = entries;
	let { focusOverflow } = entries;
	const { budget: skillPoints, spent } = spending;
	if (spending.overspent.length) warnings.push(warning("spycraft.warnings.skillPointsOver", { levels: spending.overspent.join(", ") }));
	// Each skill over by name, with its own maximum, which an origin or feat may raise (Unlocked Potential, p203; F-188).
	const overMax = Object.entries(skills).filter(([, skill]) => skill.overMax);
	if (overMax.length) {
		warnings.push(warning("spycraft.warnings.ranksOverMax", {
			max: maxRanks, skills: overMax.map(([key, skill]) => `${skillWords(key)} (${skill.maxRanks})`).join(", ")
		}));
	}
	if (spending.stale) warnings.push(warning("spycraft.warnings.ranksStale", { count: spending.stale }));
	if (spending.waiting) warnings.push(warning("spycraft.warnings.ranksWaiting", { count: spending.waiting }));
	// Fortes a feat gives in any focus held take none of the focuses (Depth of Study, p202).
	focusOverflow -= Math.min(forteOverflow, grants.fortes.any ?? 0);
	// Each skill's fortes those free ones cover, in skill order, so its count reads what it earned (F-189).
	let fortesFree = grants.fortes.any ?? 0;
	for (const skill of Object.values(skills)) {
		if (!skill.fortesOver) continue;
		const covered = Math.min(skill.fortesOver, fortesFree);
		fortesFree -= covered;
		Object.assign(skill, { fortesFree: covered, focusesUsed: skill.focusesUsed - covered });
	}
	const fortePool = { total: grants.fortes.any ?? 0, remaining: Math.max(0, fortesFree) };
	const focusPool = freeFocuses(intModAt(1), careerLevel) + (grants.focuses.any ?? 0);
	if (focusOverflow > focusPool) warnings.push(warning("spycraft.warnings.focusesOver"));
	// A focus the origin names, or the vehicles it must cover, that no focus held is (Financier's Science (Economy),
	// Pilot's air vehicles, p24–28; M112).
	const unmetFocus = unmetFocusLimits(grants.focusLimits, Object.fromEntries(Object.keys(grants.focusLimits).map((key) => [key, input.skills[key]?.focuses ?? []])));
	if (unmetFocus.length) warnings.push(warning("spycraft.warnings.originFocusLimit", { limits: unmetFocus.map(({ skill, limit }) => `${skill[0].toUpperCase()}${skill.slice(1)} (${limit})`).join(", ") }));
	// The origin's fortes go in the focus it gives (Pilot's air vehicle focus, p26; F-331).
	const unmetForte = unmetForteLimits(originGrants, Object.fromEntries(Object.keys(originGrants.fortes).map((key) => [key, input.skills[key]?.fortes ?? []])));
	if (unmetForte.length) warnings.push(warning("spycraft.warnings.originForteLimit", { limits: unmetForte.map(({ skill, limit }) => `${skill[0].toUpperCase()}${skill.slice(1)} (${limit})`).join(", ") }));
	// Test Subject's NPC qualities still to pick, or picked wrongly (p27; M112).
	for (const origin of input.origins ?? []) {
		const { open, problems } = originPickProblems(origin);
		if (open) warnings.push(warning("spycraft.warnings.originPicksOpen", { name: origin.name, count: open }));
		if (problems) warnings.push(warning("spycraft.warnings.originPicksBad", { name: origin.name }));
	}

	// Allowances from Table 1.3 (p29) and the origin.
	const reached = (list) => list.filter((level) => level <= careerLevel).length;
	const firstClass = levels[0] && !levels[0].missing ? classOf(levels[0].classId) : null;
	// Campaign qualities may speed these up or slow them down (p409–410).
	const proficiencies = (firstClass?.proficiencies ?? 0) + reached(campaign.levels.proficiencies) + grants.proficiencies;
	// Those the origin gives count toward nothing, even when ticked by hand as well (p20; M112).
	const proficienciesTaken = (input.proficiencies ?? []).filter((key) => !granted.held.includes(key)).length
		+ (input.proficiencyFortes ?? []).filter((key) => !granted.fortes.includes(key)).length;
	if (proficienciesTaken > proficiencies) warnings.push(warning("spycraft.warnings.proficienciesOver", { allowed: proficiencies }));
	// A personal lieutenant has no Interests (p206).
	// An Interest given up loses its slot for good (p55; M139).
	const interests = profile.interests ?? Math.max(0, BASE_INTERESTS + reached(campaign.levels.interests) + grants.interests - (input.interestsGivenUp ?? 0));
	if (input.interestsTaken > interests) warnings.push(warning("spycraft.warnings.interestsOver", { allowed: interests }));
	// A personal lieutenant's level follows its holder's, and it never takes Animal Partner or Personal Lieutenant (p206).
	if (profile.lieutenant) warnings.push(...lieutenantBuildWarnings({ careerLevel, allowed: profile.level, feats: owned }));
	// Modular's feats bought or given up at creation, and feat purchase's bought after missions (p409–410).
	// Class abilities give bonus feats, and lend temporary ones for a mission on top (p35, p37, p50).
	// Feats the class abilities add (Bonus Feat, Fight On's and the like, p31), from their written rules. A class
	// whose requirements lapse keeps the feats it gave (p67), so they still count.
	const classFeatRules = lapsed.classes.size ? sourceRules(sourcesOf(classes), { careerLevel }) : levelRules;
	const fromClasses = classFeatCounts(classFeatRules);
	const feats = Math.max(0, reached(campaign.levels.feats) + grants.feats.length + fromClasses.bonus + modular.feats
		+ (input.purchasedFeats ?? 0));
	// What the feats and class abilities grant, apart from the origin's (originGrants).
	const featOnly = totalGrants(featGrants, careerLevel, { scores: bought });
	// A feat granted by name, the Specialty's or a class ability's, is the agent's whatever its prerequisites (p23).
	const named = (text) => !/^any /i.test(text);
	const namedFeats = grants.feats.filter(named);
	const grantedByName = new Set(namedFeats.map((text) => text.toLowerCase()));
	// A feat a class ability names comes on top of the agent's choices; the origin's are counted in `feats` already.
	// Temporary and virtual feats marked as such come from abilities and resources, not the choices (p173).
	const chosenFeats = owned.filter((feat) => heldAs(feat) === "permanent"
		&& (!feat.waived || grantedByName.has(feat.name.toLowerCase())));
	// A drain forfeits the feats the lost levels gave, the latest taken first (p342).
	const forfeit = drained ? forfeitFeats(chosenFeats.filter((feat) => !grantedByName.has(feat.name.toLowerCase())),
		feats + fromClasses.temporary - chosenFeats.filter((feat) => grantedByName.has(feat.name.toLowerCase())).length) : new Set();
	const featsTaken = chosenFeats.length - forfeit.size;
	if (featsTaken > feats + fromClasses.temporary) {
		warnings.push(warning("spycraft.warnings.featsOver", { taken: featsTaken, allowed: feats + fromClasses.temporary }));
	}
	const ownedNames = new Set(owned.map((feat) => feat.name.toLowerCase()));
	// A feat the origin names is the Specialty's; one a class ability names (Expert Sharpshooter's, p82) is the class's.
	const missing = (texts) => texts.filter((text) => named(text) && !ownedNames.has(text.toLowerCase()));
	const missingOriginFeats = missing(originGrants.feats);
	const missingClassFeats = missing(featOnly.feats);
	if (missingOriginFeats.length) warnings.push(warning("spycraft.warnings.originFeatMissing", { names: missingOriginFeats.join(", ") }));
	if (missingClassFeats.length) warnings.push(warning("spycraft.warnings.classFeatMissing", { names: missingClassFeats.join(", ") }));
	// Feats a class ability names for one of their options, such as CSI's skill masteries for Examiner (p72, p77).
	const featOptions = unmetFeatOptions(featGrants, owned);
	if (featOptions.length) {
		warnings.push(warning("spycraft.warnings.featOptionNamed", { names: featOptions.map(({ name, option }) => `${name} (${option})`).join(", ") }));
	}
	// Routine: no Crossroads Subplots, so no Title to earn (p410).
	if (campaign.noCrossroads && input.crossroads) warnings.push(warning("spycraft.warnings.noCrossroads"));
	// Levels come between missions: 1, or 2 under fast growth (p29, p409).
	if (input.missionLevel != null && careerLevel > input.missionLevel + campaign.levelsBetweenMissions) {
		warnings.push(warning("spycraft.warnings.levelsBetweenMissions", { count: campaign.levelsBetweenMissions }));
	}
	// Cakewalk's picks: no more checks than the Int modifier (p408).
	if ((input.cakewalkChecks ?? 0) > cakewalkLimit(campaign, mod("int"))) {
		warnings.push(warning("spycraft.warnings.cakewalkOver", { max: cakewalkLimit(campaign, mod("int")) }));
	}
	if (campaign.allegiance && campaign.allegiance !== "hybrid" && input.allegiance && input.allegiance !== campaign.allegiance) {
		warnings.push(warning("spycraft.warnings.allegianceCampaign", { allegiance: campaign.allegiance }));
	}
	const nextXp = XP_BY_LEVEL[careerLevel + 1] == null ? null : Math.floor(XP_BY_LEVEL[careerLevel + 1] * campaign.xpScale);

	// Feats' and abilities' rules, their formulas worked out with the agent's numbers, and what they add to the
	// derived numbers whatever the roll (Toughness's vitality, Armor Basics with its armor type).
	// Great Fortitude, Lightning Reflexes and Iron Will raise the base save itself (p176), so their bonus is the base's,
	// not an origin's insight (M209).
	const saveBase = Object.fromEntries(["fortitude", "reflex", "will"].map((key) => [key, (totals[key] ?? 0) + (featOnly.bonus[key] ?? 0)]));
	const rules = resolveSourceRules(expanded, {
		careerLevel,
		markValue: input.markValues ?? {},
		startingDice: abilityDice,
		mod: Object.fromEntries(ATTRIBUTES.map((key) => [key, mod(key)])),
		score: Object.fromEntries(ATTRIBUTES.map((key) => [key, attributes[key].value])),
		ranks: held,
		bab: totals.bab,
		bdb: totals.defense,
		// A save's base bonus: the classes', and what feats add to it (Great Fortitude, p176).
		base: saveBase,
		featCount: featCountByTree(input.feats),
		// The Lifestyle appearance modifier (Bloodstain Resistant, p203) and the action dice held (The Dice are Hot, p191).
		appearance: lifestyle.appearance,
		actionDice: input.actionDiceHeld ?? 0
	});
	const activeFeats = owned.filter((feat) => !idle.has(feat.id));
	const derivedContext = derivedContextOf(input, rules, { armor: protection.armorType || "none", obviousArmor: protection.obvious, feats: activeFeats });
	const derivedBy = derivedModifiers(rules, derivedContext);
	// An NPC quality's benefit (Test Subject, p27) doesn't combine with the same benefit from gear or a class ability:
	// the better one counts (p448).
	const apartBy = apartModifiers(rules, derivedContext);
	// What the rules do to the agent whatever the roll (the "actor" effects, module/rules/feat-rules.js).
	const featEffects = ruleEffects(rules, "actor", derivedContext).effects;
	const fromRules = (key) => derivedBy[key] ?? 0;
	// Armor's own numbers: a feat brings its penalties toward 0, never past it.
	const towardZero = (value, change) => (value < 0 ? Math.min(0, value + change) : value);
	// An ability that raises the armor's Defense modifier itself goes past 0 (Armor Grace, p80; F-255).
	const armorDefense = towardZero(protection.defense, fromRules("armorDefense")) + fromRules("armorDefenseRaise");
	const armorAcp = towardZero(protection.acp, fromRules("armorAcp"));
	const armorSpeed = protection.speed === null ? null : towardZero(protection.speed, fromRules("armorSpeed"));
	// A worn diving hardsuit's thrusters, underwater (p286).
	const thrusters = thrusterSpeed(featEffects.underwaterSpeed, input.conditions ?? []);
	const resistances = withApartResistances(withRuleResistances(protection.resistances, derivedBy), apartBy);
	const ruleInsight = (target) => insight(target) + fromRules(target);
	// A save's: the feats' untyped bonus is in its base (saveBase), so only the origin's is counted here.
	const saveInsight = (target) => (grants.insight[target] ?? 0) + (originGrants.bonus[target] ?? 0) + fromRules(target);

	// Prerequisites (p67, p173), against the agent as it stands now: a feat or
	// class whose prerequisites lapse works again only once they're met.
	const facts = {
		attributes: Object.fromEntries(ATTRIBUTES.map((key) => [key, attributes[key].value])),
		bab: totals.bab,
		defense: totals.defense,
		careerLevel,
		skills: Object.fromEntries(Object.keys(SKILLS).map((key) => [key, {
			ranks: held[key],
			// A forte is part of a focus already held, so it adds no focus of its own (p100).
			focuses: [...(input.skills[key]?.focuses ?? [])]
		}])),
		proficiencies: proficienciesHeld,
		lifestyle: wealthStat("lifestyle"),
		// A feat that lapsed is still held, so it still counts for others' prerequisites.
		// Each feat's option, for a later feat that must share it (Master's Art, the Skill Mastery feats, p189, p201).
		feats: owned.map((feat) => ({ name: feat.name, tree: feat.tree, held: heldAs(feat), ...(feat.choice ? { choice: feat.choice } : {}) })),
		sneakAttack: fromRules("sneakAttack")
	};
	// The Mark feats read a tree's prerequisites 3 levels and base attack bonus higher (p192), Magic Touch the Ranged
	// Combat tree's base attack bonus 1 higher (p82).
	const prereqBoosts = featEffects.prereqBoost ?? [];
	// Class bonus feats from named trees (the Hacker's, p38), and Intense Study's, whose feats read the career level
	// 2 higher (p44): module/rules/feat-picks.js.
	const classNames = Object.fromEntries(classes.map((cls) => [cls.id, cls.name]));
	// A feat a class ability names that the agent held before the ability came is replaced by 1 feat of its tree (p173).
	const replacements = replacementFeatSlots({
		grants: featGrants, feats: owned.map((feat) => ({ id: feat.id, name: feat.name, tree: feat.tree, takenAt: feat.takenAt ?? null, held: heldAs(feat) })),
		arrival: (grant) => abilityGrantArrival(grant, input.classes, advancement), classNames
	});
	const replacedFeats = new Set(replacements.map((slot) => slot.replaces));
	const slots = [...bonusFeatSlots(classFeatRules, classNames), ...replacements];
	const boostFor = (tree) => Math.max(0, ...slots.filter((slot) => slot.trees.some((key) => featFitsChoice(campaign, tree, key))).map((slot) => slot.careerLevel));
	const results = owned.map((feat, index) => {
		// A temporary feat meets only another temporary feat's prerequisites (p173).
		const counted = facts.feats.filter((other, at) => at !== index && (heldAs(feat) === "temporary" || other.held !== "temporary"));
		const others = { ...boostedFacts(facts, feat.tree, prereqBoosts), feats: counted, choice: feat.choice || "", takenAt: feat.takenAt ?? null };
		const waived = Boolean(feat.waived) || grantedByName.has(feat.name.toLowerCase());
		// A feat a pick of Intense Study's could hold, met only at the higher career level, needs that pick.
		const boost = !waived && heldAs(feat) === "permanent" && !feat.choiceTree ? boostFor(feat.tree) : 0;
		const { result, base, boosted } = prerequisitesWithBoost(feat.requirements, others, boost);
		return { feat, counted, others, waived, result, base, boosted };
	});
	// The feats past the free choices must fit the class bonus feats' trees. A Specialty's choice (`choiceTree`) is
	// the origin's, not a class's.
	// A feat held before the class that names it never fills its own replacement's pick (p173).
	const fitting = results.filter(({ feat }) => heldAs(feat) === "permanent" && !feat.choiceTree && !forfeit.has(feat.id)
		&& !replacedFeats.has(feat.id) && (!feat.waived || grantedByName.has(feat.name.toLowerCase())));
	const fitted = fitBonusFeats({
		slots,
		feats: fitting.map(({ feat, boosted }) => ({ id: feat.id, tree: feat.tree, boosted })),
		fits: (tree, slotTree) => featFitsChoice(campaign, tree, slotTree)
	});
	const freeFeats = feats - slots.reduce((sum, slot) => sum + slot.count, 0) + fromClasses.temporary;
	const unfitted = featsTaken - Object.keys(fitted.fills).length - Math.max(0, freeFeats);
	if (featsTaken <= feats + fromClasses.temporary && unfitted > 0) {
		warnings.push(warning("spycraft.warnings.bonusFeatTrees", {
			count: unfitted, classes: [...new Set(slots.map((slot) => slot.className || slot.name))].join(", ")
		}));
	}
	const featChecks = featCheckResults({ results, slots, fitted, campaign, lapsed, forfeit, duplicates, repeats });
	const unmetFeats = Object.values(featChecks).filter((check) => check.lapsed && !check.drained).length;
	if (drained) warnings.push(warning("spycraft.warnings.drained", { levels: drained, level: careerLevel, feats: forfeit.size }));
	// A feat that offers a choice does nothing that depends on it until it's made (module/rules/feat-rules.js).
	// A feat's tie for the lowest attributes is the player's to settle too (Candidate, p210).
	const unchosen = owned.filter((feat) => feat.unchosen || grants.tiedSources.has(`feat:${feat.id}`)).length;
	if (unchosen) warnings.push(warning("spycraft.warnings.featChoice", { count: unchosen }));
	// Favored, Signature and Trademark Gear each name an item of the one before (p199; module/rules/own-gear.js).
	for (const problem of ownGearWarnings({ feats: owned, inventory: input.inventory ?? [], favoredCaliber: featPicks.favoredCaliber })) {
		warnings.push(warning(problem.key, problem.data));
	}
	if (unmetFeats) warnings.push(warning("spycraft.warnings.featPrerequisites", { count: unmetFeats }));
	const outsideTree = Object.values(featChecks).filter((check) => check.outsideTree).length;
	if (outsideTree) warnings.push(warning("spycraft.warnings.featOutsideTree", { count: outsideTree }));
	// A Specialty's open feat ("any Ranged Combat feat") must be of that tree, or of one a campaign quality opens to it
	// (p22–28, p408–410). It's filled by a held feat marked for it (`choiceTree`), or by one unmarked that fits and the
	// class bonus feats don't need: agents filled in by hand never mark one. Only once the choices are made; fewer is
	// "feats to choose".
	if (featsTaken >= feats) {
		const kept = results.filter(({ feat }) => !forfeit.has(feat.id)).map(({ feat, boosted }) => ({ ...feat, boosted }));
		for (const { name, count, filled } of originFeatChoices(originGrants.feats, kept, campaign, { slots, named: namedFeats })) {
			if (filled < count) warnings.push(warning("spycraft.warnings.originFeatTree", { tree: name }));
		}
	}
	classStanding({ classes, classOf, facts, lapsed, proficienciesHeld }, warnings);

	const derived = {
		careerLevel,
		// Levels a drain holds, and the Career Level they come back to (p342–343).
		drain: { levels: drained, recorded: recorded.length },
		attributes,
		pointBuy,
		levels,
		classes,
		bab: totals.bab,
		// Size modifies attack checks and Defense (Table 5.13, p351).
		attack: { melee: totals.bab + mod("str") + sizeMod, unarmed: totals.bab + mod("str") + sizeMod, ranged: totals.bab + mod("dex") + sizeMod },
		combat: combatProfile({
			baseAttack: totals.bab, sizeModifier: sizeMod,
			dr: {
				melee: apartBest(protection.dr.melee + fromRules("drMelee"), apartBy.drMelee),
				ranged: apartBest(protection.dr.ranged + fromRules("drRanged"), apartBy.drRanged)
			},
			resistances, armorType: protection.armorType, helmet: protection.helmet, calledShotDr: protection.calledShotDr
		}),
		// The armor check penalty applies to every Reflex save (p225).
		// Each save's insight named for whose it is (Career Agent's, a Talent's; F-167).
		saves: Object.fromEntries(Object.entries(saveParts({ base: saveBase, mod, insight: saveInsight, conditions, armor: { reflex: armorAcp } }))
			.map(([key, save]) => [key, save.insight && grantNames(grants, key, originGrants) ? { ...save, insightName: grantNames(grants, key, originGrants) } : save])),
		defense: defenseParts({
			classBonus: totals.defense, dexMod: mod("dex"), origin: grants.defense + fromRules("defense"), armor: armorDefense, conditions, size: sizeMod,
			dodge: fromRules("dodge"),
			keepDex: Boolean(featEffects.keepDex) && vulnerableOnlyFlatFooted(input.conditions ?? []),
			loseDex: losesDexForRanks(conditions, (skill) => held[skill] ?? 0)
		}),
		armorCheckPenalty: armorAcp,
		// A helmet's penalty, on checks with the Vision tag (Table 4.14 note, p235).
		visionPenalty: protection.vision,
		initiative: ((parts) => (parts.insight && grantNames(grants, "initiative") ? { ...parts, insightName: grantNames(grants, "initiative") } : parts))(
			initiativeParts({ base: totals.initiative, dexMod: mod("dex"), insight: ruleInsight("initiative"), conditions })),
		knowledge: careerLevel + mod("int") + ruleInsight("knowledge"),
		// The origin's insight bonus, and apart from it the untyped bonuses, which stack with any insight bonus (Brainy, p20).
		knowledgeInsight: grants.insight.knowledge ?? 0,
		knowledgeInsightName: (grants.namesOf?.["insight.knowledge"] ?? []).join(", "),
		knowledgeBonus: (grants.bonus.knowledge ?? 0) + fromRules("knowledge"),
		request: careerLevel + mod("cha"),
		gearCheck: careerLevel + mod("wis"),
		vitality: { max: vitalityMax + fromRules("vitality") },
		// Size scales the wounds Con gives (Table 5.13, p351); wounds an option adds come on top as written.
		wounds: { max: sizedWounds(attributes.con.value, size) + grants.wounds + fromRules("wounds") },
		// Iron Will counts Wis and Con 3 higher for the thresholds (p176).
		...buildUpTracks({
			stress: input.stress, subdual: input.subdual,
			wis: attributes.wis.value + fromRules("stressThreshold"), con: attributes.con.value + fromRules("subdualThreshold")
		}),
		// An overloaded agent can't move at all (Table 4.4, p220); some conditions halve Speed (p342–344), and each broken or
		// maimed leg costs 20 ft. (Table 5.5, p334). Underwater, a worn diving hardsuit's thrusters put their 15 ft. in place
		// of the Speed the agent's own body, armor, gear and feats make (p286); conditions still change it, as they do the
		// suit's joints' scores.
		speed: armorSpeed === null ? 0 : halveIf(conditions.speedHalf, Math.max(0, (thrusters ?? BASE_SPEED + grants.speed + armorSpeed + fromRules("speed")
			+ (input.exertion?.speed ?? 0) - (input.hampered ?? 0) - injurySpeed(input.injuries)) + conditions.speed)),
		// The thrusters' underwater Speed while they carry the agent, which needs no Swim check (p286), else null.
		thrusterSpeed: thrusters,
		// Spider Basics takes climbing's +2 off what attackers gain (p198).
		conditionEffects: withGadgetFlight(withClimbingFeats(conditions, featEffects), featEffects),
		// Sneak attack dice from feats, which the attack dialog starts from (p341).
		sneakAttack: fromRules("sneakAttack"),
		actionDice: {
			// A personal lieutenant always starts with 1 and never holds more (p206): its model holds the pool to the
			// ceiling (module/data-models/agent.js _preUpdate). Null for anyone else.
			count: profile.dice ?? diceCount + fromRules("actionDice"),
			max: profile.dice,
			// Fortune Favors the Bold steps the die up as a campaign quality does, and past a d12 each die gained is 2 d6
			// instead (p191; module/rules/bonus-dice.js).
			...poolDie(dice.die, campaign.dieSteps, fromRules("actionDieStep")),
			insight: insight("actionDice"),
			// Lady Luck's Smile: the two highest faces explode, unless the campaign stops dice exploding (p192, p408).
			explode: campaign.explode === "max" && featEffects.explodeWide ? "wide" : campaign.explode
		},
		crossroadsXp: crossroads.xp,
		surprise: insight("surprise"),
		// Sight and hearing bases and extra feet from gear and abilities (a parabolic microphone, Keen Senses; p279, p45),
		// which map reading's senseIncrements reads as an NPC's improved senses.
		senses: {
			vision: featEffects.senseVisionPerWis ? attributes.wis.value * featEffects.senseVisionPerWis : 0,
			hearing: featEffects.senseHearingPerWis ? attributes.wis.value * featEffects.senseHearingPerWis : 0,
			extra: featEffects.senseFeet ?? 0,
			// The scent range, and whether an option raised it so smell serves as eyes and ears (p352; M100).
			...scentSenses(scentRange({ wis: attributes.wis.value, perWis: featEffects.scentPerWis, extra: featEffects.senseFeet }))
		},
		gearPicks: formatGearPicks(totals.gear),
		wealth: {
			total: wealthTotal,
			allocated,
			// Lifestyle with origin bonuses, for rules that ask for it (a seduction's Strategies, p390).
			lifestyleTotal: facts.lifestyle,
			// Each statistic with its origin and feat bonuses, which is what it buys; the sheet shows the bonus beside the rank.
			statTotals: Object.fromEntries(WEALTH_STATS.map((key) => [key, wealthStat(key)])),
			// What origins and feats add to each, less what's been liquidated, before the cap of 10 (p199, p222).
			statGrants: Object.fromEntries(WEALTH_STATS.map((key) => [key, wealthGrant(key)])),
			unspent: unspentWealth,
			appearance: lifestyle.appearance,
			housing: lifestyle.housing,
			vehicle: lifestyle.vehicle,
			alternatives: lifestyle.alternatives ?? 0,
			// The homes taken from lower Lifestyles in place of its own, and the vehicles' Calibers (Table 4.1 *, p218; M120).
			homesTaken: homes.homes,
			homeOptions: homes.from,
			vehicleCalibers: personalVehicles(facts.lifestyle).calibers,
			// Favored Gear's extra ones among them (p199).
			possessionPicks: formatPossessions(withFavoredGear(possessionPicks(wealthStat("possessions")), featPicks)),
			// Origin bonuses to Spending Cash raise the statistic too (p23, p25).
			cash: missionCash(wealthStat("spendingCash"))
		},
		skills,
		// The Size the agent plays at: the one typed in, a step up with hulking (p450; M138).
		sizeCategory: size,
		// `bonus`: the points no level owns, and those used (Training, p203); `earmarked`: those for one skill each
		// (Field of Expertise, Plausible Deniability, p76, p86); `cheapRanks`: Well-Rounded's (p203); `banked`: what I Can
		// Swim leaves to spend before a check, null without it (p202).
		skillPoints: {
			budget: skillPoints, spent, remaining: skillPoints - spent, bonus: spending.bonus, earmarked: spending.earmarked,
			cheapRanks, banked
		},
		maxRanks,
		focusPool: { total: focusPool, used: Math.min(focusOverflow, focusPool), remaining: focusPool - focusOverflow },
		// The free fortes a feat gives, in any focus held (Depth of Study, p202; F-189), and those not yet taken.
		fortePool,
		allowances: {
			proficiencies: { allowed: proficiencies, taken: proficienciesTaken },
			interests: { allowed: interests, taken: input.interestsTaken },
			// `classes` of the allowed feats come from class abilities; `temporary` ones may be held beyond it for a mission.
			// `named` are those the origin and class abilities give by name, which the agent must take (p23, p31).
			// `options`: feats a class ability names for an option, not yet held with it (unmetFeatOptions).
			feats: { allowed: feats, taken: featsTaken, classes: fromClasses.bonus, temporary: fromClasses.temporary, named: namedFeats, options: featOptions,
				// `bonus`: the class bonus feats limited to trees (the Hacker's Gear or Advanced Skill feats, p38), each with
				// the feats held that fit it; `free` is the rest of the allowance.
				bonus: slots.map((slot, index) => ({ ...slot, taken: fitted.taken[index] })), free: Math.max(0, freeFeats - fromClasses.temporary) },
			// Trouble Magnet adds 1 a copy (p193).
			subplots: subplotLimit(careerLevel) + campaign.subplots + fromRules("subplots")
		},
		origin: { feats: originGrants.feats, notes: originGrants.notes, contacts: originGrants.contacts },
		// The weapon proficiencies and fortes the origin names, held outright (p20; M112), and the fortes feats give
		// (Weapon Focus, p178): module/data-models/agent.js adds them to those picked.
		proficiencyGrants: { held: granted.held, fortes: [...new Set([...granted.fortes, ...(featEffects.proficiencyFortes ?? [])])] },
		// Feats' and class abilities' rules, for the rolls (module/actions/feat-rules.js), and the notes they bring. Woodcraft
		// raises each Terrain feat's insight bonus (p46).
		rules: raiseTreeInsight(rules, (input.feats ?? []).filter((feat) => feat.tree === "terrain").map((feat) => feat.name), featEffects.terrainInsight),
		featEffects,
		// A Burrow Mechanism switched on for the agent gives them the burrow NPC quality (p280, p448), which token
		// movement reads (module/actions/exertion.js).
		burrow: userBurrow(featEffects.burrow, attributes.str.value),
		// A Flight Mechanism switched on: its flying Speed, which token movement reads (p281; module/actions/exertion.js).
		flightSpeed: featEffects.gadgetFlight ? GADGET_FLIGHT.speed : 0,
		featChecks,
		// The feats and classes that do nothing until their prerequisites are met again (p67, p173), by id.
		lapsed: {
			feats: owned.filter((feat) => featChecks[feat.id].lapsed).map((feat) => feat.id),
			classes: classes.filter((cls) => cls.lapsed).map((cls) => cls.id)
		},
		// The names of the feats that work, in the order held, for the rolls' circumstances (module/actions/feat-rules.js).
		workingFeats: owned.filter((feat) => !featChecks[feat.id].lapsed).map((feat) => feat.name),
		// What the agent brings to a prerequisite (module/rules/prerequisites.js), for feats not yet taken, and the trees
		// whose prerequisites read higher (boostedFacts, module/rules/feat-picks.js).
		prerequisiteFacts: facts,
		prerequisiteBoosts: prereqBoosts,
		// The scores a Talent's, a Specialty's and a feat's "lowest" and "highest" read (module/rules/grants.js stageScores),
		// so their sheets offer the ties those grants land among (p19, p27, p210).
		tieScores: stageScores(allGrants, careerLevel, bought),
		loadout,
		legacy,
		// Core abilities such as the Soldier's accurate roll 2 dice a die on some boosts (p65).
		doubledDice: doubledDiceOf(rules),
		// XP for the next Career Level, and whether it's been earned (levels come between missions, p29).
		// Fast and slow growth halve or double it (p409–410).
		nextLevel: {
			xp: nextXp,
			earned: nextXp != null && input.xp >= nextXp
		},
		warnings
	};
	return { derived, featSources, classSources };
}

/**
 * The feats a class ability names for one of their options (a `feat` grant's `featOption`: CSI's skill masteries
 * for Examiner, the Inventor's for Techie, p72, p77) that no feat held of that name has chosen. Each grant needs a
 * feat of its own, so two grants of one feat for the same option need two.
 * @param {object[]} grants From sourceGrants.
 * @param {{name: string, choice?: string}[]} feats The feats owned.
 * @returns {{name: string, option: string}[]}
 */
export function unmetFeatOptions(grants, feats) {
	const left = [...(feats ?? [])];
	const unmet = [];
	for (const grant of grants ?? []) {
		if (grant.type !== "feat" || !grant.featOption || !grant.text) continue;
		const index = left.findIndex((feat) => feat.name.toLowerCase() === grant.text.toLowerCase() && feat.choice === grant.featOption);
		if (index >= 0) left.splice(index, 1);
		else unmet.push({ name: grant.text, option: grant.featOption });
	}
	return unmet;
}

/**
 * The option a class ability names for a feat being taken (unmetFeatOptions: CSI's Examiner, p72), when the feat
 * offers it and hasn't chosen one.
 * @param {{name: string, option: string}[]} options From unmetFeatOptions.
 * @param {{name: string, system: {choice?: string, options?: {key: string}[]}}} feat The feat's data.
 * @returns {string} The option's key, or "".
 */
export function namedFeatOption(options, feat) {
	if (feat.system.choice) return "";
	const named = (options ?? []).find((entry) => entry.name.toLowerCase() === feat.name.toLowerCase());
	return named && (feat.system.options ?? []).some((option) => option.key === named.option) ? named.option : "";
}

/**
 * The classes whose levels count every skill as a class skill, and from which class level (Evolved Mind, p80): an
 * ability's `allClassSkills` effect, its class read from the rule's ref ("ability:<classId>:<key>/<id>").
 * @param {object[]} rules From sourceRules.
 * @returns {Map<string, number>}
 */
function classSkillsEverywhere(rules) {
	const from = new Map();
	for (const rule of rules ?? []) {
		if (rule.kind !== "effect" || rule.key !== "allClassSkills" || rule.source !== "ability") continue;
		const classId = String(rule.ref).split(":")[1];
		const level = Math.max(1, Number(rule.value) || 1);
		from.set(classId, Math.min(from.get(classId) ?? Infinity, level));
	}
	return from;
}

/**
 * The feats and gear an agent holds, as rule sources (module/rules/feat-rules.js).
 * @param {object} input deriveAgent's.
 * @param {Set<string>} idle Feats that bring nothing, by id.
 * @returns {import("./feat-rules.js").RuleSource[]}
 */
function ruleSources(input, idle, proficiencies = input.proficiencies ?? []) {
	return [
		...heldFeats((input.feats ?? []).filter((feat) => !idle.has(feat.id))),
		// The Talent's and Specialty's rules (p19–28); their grants come in with `input.grants`.
		...heldOrigins(input.origins ?? []),
		// Gear in use, with its weapons' qualities (module/rules/gear-rules.js).
		// With the proficiencies a Pointman's Lead shares for the session (p42; M107).
		...heldGear(input.gearItems ?? [], { proficiencies: [...proficiencies, ...(input.lentProficiencies ?? [])] })
	];
}

/**
 * What's chosen for each of a class's abilities, in words, by ability key, as the agent's sheet names it on the
 * ability's row (F-155): only the abilities with a pick are built.
 * @param {((group: object) => string)|undefined} label deriveAgent's `chosenLabel`; none for no words.
 * @param {object} source The class, as deriveAgent's input has it.
 * @param {number} level
 * @param {{ability: string, option: string}[]} picks The picks in force.
 * @param {string[]|null} proficiencies
 * @returns {Record<string, string>}
 */
function chosenWords(label, source, level, picks, proficiencies) {
	if (!label || !picks.length) return {};
	// An option's own picks are kept under "<ability>.<option>" (optionPickKey).
	const only = new Set(picks.map((pick) => String(pick.ability).split(".")[0]));
	const parts = abilityPickParts({ ...classPickInput(source, level, proficiencies), picks, only });
	return Object.fromEntries(parts.map((part) => [part.key, label(part)]).filter(([, words]) => words));
}

/**
 * A class's abilities as rule sources (module/rules/feat-rules.js): each
 * ability up to its level, with its legacy stage (p31) and the options picked.
 * @param {object} input deriveAgent's.
 * @param {{id: string, name: string, level: number, abilities: object[]}} cls deriveAgent's, with its abilities held.
 * @param {object} legacy legacyAbilities's.
 * @param {Set<string>} [native] Cross-class keys of the abilities held from classes' own levels (heldAbilities).
 * @param {Set<string>} [folded] Cross-class picks counted in a legacy ability held already (heldAbilities).
 * @param {string[]|null} [proficiencies] The proficiencies the agent holds (heldAbilities).
 * @param {number} [recordedLevel] The class's level as recorded, above `level` while drained (F-290).
 * @returns {import("./feat-rules.js").RuleSource[]}
 */
function classAbilitySources(input, { id, name, level, abilities }, legacy, native = new Set(), folded = new Set(), proficiencies = null, recordedLevel = level) {
	const source = input.classes[id];
	// A drain takes the drained levels' choices with them (p342; F-290): the picks kept to what the level held has room
	// for, the earliest first, as an undone level's are (picksAtLevel). The record keeps them for the recovery.
	const picks = recordedLevel > level ? picksAtLevel(classPickInput(source, recordedLevel, proficiencies), level) : source.picks ?? [];
	// `abilities` leaves out a core ability the class doesn't give (p30; deriveAgent's classes).
	return heldAbilities({
		classes: [{ id, name, level, table: source.table ?? [], abilities }],
		sources: { [id]: source.abilities ?? [] },
		legacy,
		picks: { [id]: picks },
		native,
		folded,
		proficiencies,
		chosen: { [id]: chosenWords(input.chosenLabel, source, level, picks, proficiencies) }
	});
}
