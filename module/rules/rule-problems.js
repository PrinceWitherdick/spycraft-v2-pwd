/**
 * What's wrong with a feat's, ability's, origin's or gear's rule, for the pack tests: the data format
 * module/rules/feat-rules.js reads, checked. Pure, with no Foundry globals. Page numbers are PDF page indexes (printed
 * page + 2).
 */

import { ATTRIBUTES, FEAT_TREES, SAVES } from "../config.js";
import { CONDITION_KEYS, weaponConditionProblems } from "./feat-conditions.js";
import {
	ACTION_COUNTS, EFFECT_KEYS, GRAPPLE_NEEDS, MODIFIER_FIELDS, MODIFIER_ROLLS, REACTION_TRIGGERS, RESISTANCE_TARGETS, USE_PERIODS, trickActionsOf
} from "./feat-rules.js";
import { MODIFIER_TYPES } from "./modifiers.js";
import { DISPOSITION_ORDER } from "./disposition.js";
import { SHIFT_KINDS } from "./stance-moves.js";
import { MOVE_ALSO } from "./conflicts.js";
import { MANEUVER_KEYS, TRICK_WIN_KEYS } from "./maneuvers.js";
import { SWEEP_TIME } from "./sweeps.js";
import { validAftermath } from "./endurance.js";
import { strikeProblems } from "./strikes.js";
import { closeCombatProblems } from "./close-combat.js";
import { HALVED_SENSES } from "./senses.js";
import { SIZES } from "./gear-codes.js";
import { TABLE_OF_OUCH } from "./damage.js";

/** The longest a sheet button's words may be: an action's or stance's text past this needs a `label`. */
const LABEL_LENGTH = 24;

/** What a rule may be (module/rules/feat-rules.js). */
const RULE_KINDS = Object.freeze(["modifier", "effect", "note", "stance", "trick", "onHit", "reaction", "action", "tradeoff"]);

/** Which weapons a trick goes with: unarmed attacks, melee weapons, ranged weapons, or grapple benefits. */
const TRICK_GROUPS = Object.freeze(["unarmed", "melee", "ranged", "grapple"]);

/** The maneuvers a reaction may make for free (Thrust Kick's Bull Rush, Weather the Storm's Tire; p187). */
const REACTION_MANEUVERS = Object.freeze(["bullRush", "tire", "trip", "grapple", "threaten"]);

/** How long an action's status or mark lasts. A mark for 1 full round lasts until the character's count comes round again (M74). */
const DURATIONS = Object.freeze(["round", "rounds", "scene", "combat", "session", "fullRound"]);

/** The saves a hit or a maneuver trick's win may call for. */
const SAVE_KEYS = Object.freeze(Object.keys(SAVES));

/**
 * Derived numbers a `derived` modifier may change, worked out with the
 * character (module/rules/agent.js, module/rules/npc.js). Armor's are the
 * worn armor's own numbers, which a feat can only bring toward 0.
 */
const DERIVED_TARGETS = Object.freeze([
	// Attribute scores while the rule holds, such as a berserker's rage: temporary, so they don't change skill points.
	...ATTRIBUTES,
	// A dodge bonus to Defense, kept apart from the rest so vulnerability, lasers and flechette reach it (p344).
	"vitality", "wounds", "speed", "defense", "dodge", "initiative", "knowledge", "actionDice",
	...SAVE_KEYS,
	// armorDefenseRaise raises the armor's Defense modifier past 0 (Armor Grace, p80; F-255).
	"drMelee", "drRanged", "armorDefense", "armorDefenseRaise", "armorAcp", "armorSpeed",
	"stressThreshold", "subdualThreshold",
	// Sneak attack dice (Ambush Basics, p195), and steps up the action die (Fortune Favors the Bold, p191).
	"sneakAttack", "actionDieStep",
	// Subplots in play at once (Trouble Magnet, p193).
	"subplots",
	...Object.keys(RESISTANCE_TARGETS)
]);

/** The fields a grapple trick may carry beyond statuses, damage, a save and Tighten the Noose (M110; module/actions/grapple.js). */
// `free`: a free action of its own, made from its action's button, not a benefit (F-175). `throwFeet`: the opponent is
// flung into an empty square up to so many feet away (Fling, p191; F-164).
const GRAPPLE_TRICK_FIELDS = Object.freeze(["coupPinned", "suffocate", "sleeper", "attributeDamage", "jointLock", "free", "throwFeet"]);

/** How long a class ability's helpers stay (module/actions/companions.js). */
const CALL_IN_LASTS = Object.freeze(["scene", "nextScene", "mission"]);

/** The packs a free pick may come from (module/actions/origin-rules.js). */
const FREE_PICK_PACKS = Object.freeze(["armor", "gear", "weapons", "gadgets"]);

/**
 * The problems of a rule's switches, each true or left out.
 * @param {object} rule
 * @param {string[]} keys
 * @returns {string[]}
 */
const trueOrAbsent = (rule, keys) => keys.filter((key) => rule[key] !== undefined && rule[key] !== true).map((key) => `${key} is true or left out`);

/**
 * Whether a list names attributes to choose among: at least one, and each an attribute key.
 * @param {unknown} choose
 * @returns {boolean}
 */
const choosesAttributes = (choose) => Array.isArray(choose) && choose.length > 0 && choose.every((key) => ATTRIBUTES.includes(key));

/**
 * What's wrong with a grapple trick's own fields (p187–191; M110): a Coup de Grace on the pinned opponent (Death Grip,
 * Back Breaker, with `time` "free" for Back Breaker's), suffocation until the pin ends (Breathtaking Hold), Sleeper Hold's
 * growing save, Bone Grind's attribute point and Joint Lock's escape penalty.
 * @param {object} rule
 * @returns {string[]}
 */
function grappleTrickProblems(rule) {
	const problems = [];
	const used = GRAPPLE_TRICK_FIELDS.filter((key) => rule[key] !== undefined);
	if (used.length && rule.group !== "grapple") problems.push(`only a grapple trick has ${used.join(", ")}`);
	problems.push(...trueOrAbsent(rule, ["coupPinned", "suffocate", "jointLock", "sleeper", "free"]));
	if ((rule.coupPinned || rule.suffocate) && rule.needs !== "opponentPinned") problems.push("a Coup de Grace or suffocation needs a pinned opponent");
	if (rule.throwFeet !== undefined && !(Number.isInteger(rule.throwFeet) && rule.throwFeet > 0)) problems.push("a throwFeet is a whole number of feet above 0");
	const damage = rule.attributeDamage;
	if (damage !== undefined && !(choosesAttributes(damage?.choose) && (damage.amount === undefined || (Number.isInteger(damage.amount) && damage.amount > 0)))) {
		problems.push("an attributeDamage chooses attributes and a whole amount");
	}
	return problems;
}

/**
 * What's wrong with a trick made with a maneuver (module/rules/maneuvers.js ManeuverTrick): what its win does, what a
 * loss spares, its bonus with the check and how often it may be used.
 * @param {object} rule
 * @returns {string[]}
 */
function maneuverTrickProblems(rule) {
	const problems = [];
	const withManeuver = (rule.actions ?? []).some((action) => MANEUVER_KEYS.includes(action));
	if ((rule.win || rule.spare || rule.modifier != null || rule.oncePerOpponent) && !withManeuver) problems.push("only a maneuver's trick has a win, spare, modifier or once-per-opponent");
	for (const key of Object.keys(rule.win ?? {})) if (!TRICK_WIN_KEYS.includes(key)) problems.push(`unknown trick win ${key}`);
	if (rule.win?.damage && rule.win.damage.from !== "unarmed") problems.push("a maneuver trick deals unarmed damage");
	if (rule.win?.save && !SAVE_KEYS.includes(rule.win.save.key)) problems.push(`unknown save ${rule.win.save.key}`);
	const self = rule.win?.self;
	if (self && (typeof self !== "object" || Array.isArray(self) || ![self.add ?? [], self.remove ?? []].every(Array.isArray))) {
		problems.push("a trick's self is {add, remove}, lists of statuses");
	}
	for (const key of Object.keys(rule.spare ?? {})) if (!["lose", "critLose"].includes(key) || !Array.isArray(rule.spare[key])) problems.push(`odd spare ${key}`);
	if (rule.modifier != null && !Number.isInteger(rule.modifier)) problems.push("a trick's modifier is a whole number");
	if (rule.oncePerOpponent != null && rule.oncePerOpponent !== "combat") problems.push(`odd once-per-opponent ${rule.oncePerOpponent}`);
	// A Threaten trick that reaches an opponent the character hasn't hurt (One Warning, p189; M77 review).
	if (rule.unhurt !== undefined && !(rule.unhurt === true && (rule.actions ?? []).includes("threaten"))) problems.push("only a Threaten's trick reaches the unhurt");
	return problems;
}

/**
 * What's wrong with a trick's M69 fields: its move before the attack (`moveFirst`, p181, p187, p189), the statuses its
 * target must have (`against`: One Finger's flat-footed, p190), and a Coup de Grace on a sprawled target
 * (`coupSprawled`: Curb Stomp, p187).
 * @param {object} rule
 * @returns {string[]}
 */
function styleTrickProblems(rule) {
	const problems = [];
	const move = rule.moveFirst;
	if (move !== undefined) {
		if (typeof move !== "object" || move === null) problems.push("moveFirst is {feet|speed, toward, through}");
		else {
			if (!move.speed && !(Number.isInteger(move.feet) && move.feet > 0 && move.feet % 5 === 0)) problems.push("a move first goes the Speed or feet, in 5s");
			if (move.toward !== undefined && !(Number.isInteger(move.toward) && move.toward > 0 && move.toward % 5 === 0)) problems.push("toward is feet, in 5s");
		}
	}
	if (rule.against !== undefined && !(Array.isArray(rule.against) && rule.against.length && rule.against.every((key) => typeof key === "string"))) {
		problems.push("against lists the statuses a target needs");
	}
	if (rule.coupSprawled !== undefined && (rule.coupSprawled !== true || !trickActionsOf(rule).includes("coupDeGrace"))) {
		problems.push("coupSprawled goes on a Coup de Grace trick");
	}
	// Clobber is a melee weapon's trick made with the Grapple action (Battering Blows, p178; M90).
	if (rule.clobber !== undefined && (rule.clobber !== true || rule.group !== "melee" || !trickActionsOf(rule).includes("grapple"))) {
		problems.push("clobber goes on a melee weapon's Grapple trick");
	}
	return problems;
}

/**
 * What's wrong with what failing a rule's save does: a condition to set (featCondition, the default) names one, and a
 * named critical injury is a Table of Ouch row (Snap!'s broken limb, p190, p334; F-174).
 * @param {object} rule
 * @returns {string[]}
 */
function saveConsequenceProblems(rule) {
	const save = rule.save;
	if (!save) return [];
	const type = save.consequence ?? "featCondition";
	// An onHit's save may stand for what its own fields do (an attributeHit's), so only a trick's must name a condition.
	if (type === "featCondition" && !save.condition && rule.kind === "trick") return ["a save's condition consequence names a condition"];
	if (type === "injury" && !TABLE_OF_OUCH.some((row) => row.key === save.injury)) return [`unknown injury ${save.injury}`];
	// Who picks a limb the injury breaks: the attacker, where the rule says "of your choice" (Snap!, p190; F-174).
	if (save.limbBy !== undefined && (save.limbBy !== "attacker" || type !== "injury")) return ["limbBy is \"attacker\", on an injury save"];
	return [];
}

/**
 * What's wrong with a trick's own fields: its weapon group, a grapple trick's needs, and what a maneuver, a style or a
 * grapple trick carries.
 * @param {object} rule
 * @returns {string[]}
 */
function trickProblems(rule) {
	const problems = [];
	if (rule.group && !TRICK_GROUPS.includes(rule.group)) problems.push(`unknown trick group ${rule.group}`);
	if (rule.needs && !GRAPPLE_NEEDS.includes(rule.needs)) problems.push(`unknown grapple need ${rule.needs}`);
	problems.push(...maneuverTrickProblems(rule), ...styleTrickProblems(rule), ...grappleTrickProblems(rule), ...saveConsequenceProblems(rule));
	return problems;
}

/**
 * What's wrong with a stance's own fields. What a stance does to the character's numbers and conditions while held is
 * a rule with a `stance` condition, such as the sprawlProne effect. What it limits, the movement and checks made in it,
 * are the stance's own fields, read with the stance by module/rules/style-moves.js: `speedMax`, and since M69 no Run in
 * it (Guard and Open Stance, p190–191), bonus 5-ft. steps a round (Coiled Stance's 2, p187), and the checks it rules
 * out (Guard Stance's Acrobatics/Tumble).
 * @param {object} rule
 * @returns {string[]}
 */
function stanceProblems(rule) {
	const problems = [];
	// The attacks a stance keeps (p178, p185), and what ends it in place of the book's statuses (Prone Stance, p190).
	if (rule.attacks && !["melee", "unarmed"].includes(rule.attacks)) problems.push(`unknown stance attacks ${rule.attacks}`);
	if (rule.endsOn && !Array.isArray(rule.endsOn)) problems.push("a stance's endsOn is a list of statuses");
	if (rule.sprawlProne !== undefined) problems.push("sprawlProne is an effect with a stance condition");
	problems.push(...trueOrAbsent(rule, ["noRun"]));
	if (rule.steps !== undefined && !(Number.isInteger(rule.steps) && rule.steps > 1)) problems.push("a stance's steps are a whole number past 1");
	if (rule.bars !== undefined && !(Array.isArray(rule.bars) && rule.bars.length && rule.bars.every((key) => typeof key === "string"))) {
		problems.push("a stance's bars are skill or check keys");
	}
	return problems;
}

/**
 * What's wrong with an action's free pick: the item an origin hands out without
 * a Request check or a pick spent (p20). It names an entry by `name` and
 * `caliber`, or lets the player choose a weapon by `kind` (or armor, kind
 * "armor") up to `maxCaliber`.
 * @param {object} pick
 * @returns {string[]}
 */
function freePickProblems(pick) {
	const problems = [];
	// One pack, or several (Wildcard Gear's gear, weapons and gadgets, p41; M107).
	const packs = [pick.packs ?? pick.pack].flat();
	for (const pack of packs) if (!FREE_PICK_PACKS.includes(pack)) problems.push(`unknown free pick pack ${pack}`);
	// What's chosen among (M107): gear pick categories, named items, a kit's grade.
	const among = pick.kind || pick.categories || pick.names || pick.kitGrade;
	if (!pick.name && !among) problems.push("a free pick names an item or a kind to choose from");
	if (pick.name && !(Number(pick.caliber) >= 1) && !pick.atMission) problems.push("a named free pick needs its caliber");
	// A formula, such as the stage (Armor Use, p51), is worked out as the rule is; the mission's Caliber as it's taken.
	if (among && !pick.upToMission && !pick.kitGrade && !(Number(pick.maxCaliber) >= 1) && !String(pick.maxCaliber ?? "").startsWith("@")) problems.push("a chosen free pick needs a maximum caliber");
	if ((pick.kind === "armor") !== (pick.pack === "armor") && pick.kind) problems.push("armor comes from the armor pack, and only armor");
	for (const size of [pick.maxSize ?? []].flat()) if (!(size in SIZES)) problems.push(`unknown free pick size ${size}`);
	return problems;
}

/**
 * What's wrong with an action's parts that hold counts (module/rules/feat-rules.js ACTION_COUNTS): those it needs, and
 * each a number or a formula.
 * @param {object} rule
 * @returns {string[]}
 */
function actionCountProblems(rule) {
	const problems = [];
	for (const [part, { counts, needs }] of Object.entries(ACTION_COUNTS)) {
		const held = rule[part];
		if (held === undefined) continue;
		if (needs && counts.some((count) => held?.[count] == null)) problems.push(needs);
		for (const count of counts) {
			const value = held?.[count];
			if (value != null && !["number", "string"].includes(typeof value)) problems.push(`${part}.${count} is a number or a formula`);
		}
	}
	return problems;
}

/**
 * What's wrong with an action's own fields: what it sets, shifts, costs, hands out and calls in (module/actions/feat-rules.js
 * registerActionPart, module/actions/origin-rules.js).
 * @param {object} rule
 * @returns {string[]}
 */
function actionProblems(rule) {
	const problems = [];
	if (rule.duration && !DURATIONS.includes(rule.duration)) problems.push(`unknown duration ${rule.duration}`);
	// An automatic disposition shift is a grade or two either way (p459).
	if (rule.shift != null && ![-2, -1, 1, 2].includes(rule.shift)) problems.push(`odd shift ${rule.shift}`);
	// A shift that lasts the scene or mission, and the best grade it may reach (Doublespeak's Supportive, p35).
	if (rule.shiftLasts && !["scene", "mission"].includes(rule.shiftLasts)) problems.push(`odd shift duration ${rule.shiftLasts}`);
	if (rule.shiftCap && !DISPOSITION_ORDER.includes(rule.shiftCap)) problems.push(`unknown grade ${rule.shiftCap}`);
	// Action dice the action costs (Doublespeak's 1, p35).
	if (rule.dice != null && !(Number.isInteger(rule.dice) && rule.dice > 0)) problems.push("an action's dice are a whole number");
	// M96: what an action makes, Animal Partner's or Personal Lieutenant's (p203, p206; module/actions/partners.js).
	if (rule.partner != null && !["animal", "lieutenant"].includes(rule.partner)) problems.push(`unknown partner ${rule.partner}`);
	if (rule.hint != null && !["number", "string"].includes(typeof rule.hint)) problems.push("a hint gives a number of dice");
	if (rule.freePick) problems.push(...freePickProblems(rule.freePick));
	// M73: what follows the status the action sets or boosts with (a rage's exhaustion), a status it ends early, and a
	// score it raises for a while (Mental Leap) (module/actions/endurance.js).
	if (rule.after !== undefined && (!validAftermath(rule.after) || !(rule.status || rule.boost))) {
		problems.push("an action's after is {status, per} on one that sets a status");
	}
	if (rule.ends !== undefined && typeof rule.ends !== "string") problems.push("an action ends one status");
	if (rule.boost !== undefined && (!rule.boost.status || !(rule.boost.rounds > 0)
		|| !(rule.boost.attributes ?? []).length || rule.value == null)) problems.push("a boost needs a status, rounds, attributes and a value");
	// A temporary feat of a tree for the mission (p31), helpers called in (p44, p48, p53, p79), and the conflict a
	// move is made in (p48, p50).
	if (rule.temporaryFeat && !FEAT_TREES.includes(rule.temporaryFeat.tree)) problems.push(`unknown feat tree ${rule.temporaryFeat.tree}`);
	if (rule.callIn && (!rule.callIn.npc || !CALL_IN_LASTS.includes(rule.callIn.lasts ?? "nextScene"))) {
		problems.push("helpers called in need an NPC and how long they stay");
	}
	// The counts its parts need: Backup's friend (p37; M87), the cyclone attack's stage (p80; M88), Sources' Request
	// through informants (p47; M91), Orders' synergy (p42) and Status Quo's standard NPCs (p69; M104), and so on.
	problems.push(...actionCountProblems(rule));
	// M87: a new security detail (p79).
	if (rule.replaceDetail !== undefined && !rule.replaceDetail?.of) problems.push("a new detail names the action that brought the first");
	// M88: Quake Strike's sweep of maneuvers (p68).
	if (rule.sweep !== undefined && !MANEUVER_KEYS.includes(rule.sweep?.maneuver)) problems.push("a sweep names its maneuver");
	// Marks an action is or isn't: a lecture (p87); Total Control's Caliber rise (p211; M91); cleaning a Possession whose
	// Clean and Polished lapsed (p199; M92); an action taken only in the Intel Phase (Custom 'Ware, Field Test, p37,
	// p77), Field Test's picks under test and Assembly's build (p77; M93).
	// Sum Up's extra Intel Phase (p73; module/actions/sum-up.js).
	problems.push(...trueOrAbsent(rule, ["lecture", "caliberRise", "polish", "intelPhase", "fieldTest", "assemble", "sumUp"]));
	if (rule.conflict && !(MOVE_ALSO[rule.conflictMove]?.includes(rule.conflict))) problems.push(`no move is made in ${rule.conflict}`);
	// A move made in one role alone (Breaking Points and Hold Out, p210–211).
	if (rule.conflictRole !== undefined && !(rule.conflictMove && ["predator", "prey"].includes(rule.conflictRole))) problems.push("a move's role is the Predator or the Prey");
	// A boost to one of the character's items for a while: a computer or cover identity, for a scene or mission
	// (module/rules/gear-feats.js BOOST_PERIODS).
	if (rule.boostItem && (!["computer", "coverIdentity"].includes(rule.boostItem.kind)
		|| !["scene", "mission"].includes(rule.boostItem.per))) problems.push("a boosted item needs a kind and a period");
	if (rule.pockets != null && !(Number(rule.pockets?.bonus) > 0)) problems.push("pockets need a bonus");
	// A Black Cat's targets: how many opponents it may curse, a number or formula (p191; module/actions/black-cat.js).
	if (rule.curse != null && !["number", "string"].includes(typeof rule.curse)) problems.push("a curse names how many it targets");
	// A dodge bonus for 1 full round, against everyone or the targeted opponent, and a change to the count with it
	// (Dueling Basics, Mobile Defense, p177, p180; module/actions/stance-moves.js).
	if (rule.dodge && (!(Number(rule.dodge.value) > 0) || !["all", "target"].includes(rule.dodge.against))) {
		problems.push("a dodge needs a value and whom it's against");
	}
	if (rule.initiative != null && !Number.isInteger(rule.initiative)) problems.push("an action's initiative is a whole number");
	return problems;
}

/** Each of the sheet's and attack dialog's kinds with its own fields' problems. */
const MOVE_PROBLEMS = Object.freeze({ stance: stanceProblems, trick: trickProblems, action: actionProblems });

/**
 * What's wrong with a stance, trick or action: its key and text, its kind's own fields, and its sheet button.
 * @param {object} rule
 * @returns {string[]}
 */
function moveProblems(rule) {
	const problems = [];
	if (!rule.key) problems.push(`${rule.kind} needs a key`);
	if (!rule.text) problems.push(`${rule.kind} needs text`);
	problems.push(...MOVE_PROBLEMS[rule.kind](rule));
	// The mark a round in the stance with no attack check sets for the next round (Intense Stance, p182; M111).
	if (rule.idleMark !== undefined && (rule.kind !== "stance" || typeof rule.idleMark !== "string" || !rule.idleMark)) problems.push("idleMark is a stance's mark key");
	if ((rule.sweep || rule.cyclone || rule.lecture) && rule.time !== SWEEP_TIME) problems.push("a sweep, a cyclone or a lecture is a full action");
	// A trick has no sheet button.
	if (rule.kind !== "trick" && !rule.label && rule.text?.length > LABEL_LENGTH) problems.push(`a long ${rule.kind} needs a label`);
	if (rule.label?.length > LABEL_LENGTH) problems.push("a label should be a few words");
	// An action that uses a free-action grapple trick names the trick's key (module/actions/grapple.js; F-175).
	if (rule.grappleTrick !== undefined && (rule.kind !== "action" || typeof rule.grappleTrick !== "string" || !rule.grappleTrick)) {
		problems.push("grappleTrick is an action's trick key");
	}
	return problems;
}

/**
 * What's wrong with a rule, if anything, for the pack tests.
 * @param {object} rule
 * @param {object} [owner] The feat, ability or origin: its option keys.
 * @param {string[]} [owner.options]
 * @returns {string[]} Problems, empty when it's fine.
 */
export function ruleProblems(rule, { options = [] } = {}) {
	const problems = [];
	if (!RULE_KINDS.includes(rule?.kind)) return [`unknown kind ${rule?.kind}`];
	if (rule.option && !options.includes(rule.option)) problems.push(`unknown option ${rule.option}`);
	for (const key of Object.keys(rule.when ?? {})) if (!CONDITION_KEYS.includes(key)) problems.push(`unknown condition ${key}`);
	// A weapon condition's keys, and an armed one given as an object (module/rules/feat-conditions.js weaponMatches).
	if (rule.when?.weapon !== undefined) problems.push(...weaponConditionProblems(rule.when.weapon));
	if (rule.when?.armed && typeof rule.when.armed === "object" && !Array.isArray(rule.when.armed)) problems.push(...weaponConditionProblems(rule.when.armed));
	if (["ask", "settledBy", "likely"].some((key) => rule.when?.[key] !== undefined) && !rule.text) problems.push("an asked rule needs text");
	if (rule.uses && (!USE_PERIODS.includes(rule.uses.per) || rule.uses.max == null)) problems.push("uses need a period and a max");
	if (rule.uses && !rule.text) problems.push("a rule with uses needs text");
	// A round's cap on uses counted over a longer period, shared by a roundPool (Contempt, Surge of Speed; M74).
	if (rule.uses?.round !== undefined && !(Number.isInteger(rule.uses.round) && rule.uses.round > 0 && rule.uses.per !== "round")) {
		problems.push("uses.round caps a longer period's uses, a whole number a round");
	}
	if (rule.uses?.roundPool !== undefined && !(typeof rule.uses.roundPool === "string" && rule.uses.round)) problems.push("a roundPool shares a uses.round");
	problems.push(...strikeProblems(rule));
	problems.push(...closeCombatProblems(rule));
	switch (rule.kind) {
		case "modifier":
			if (!MODIFIER_ROLLS.includes(rule.roll)) problems.push(`unknown roll ${rule.roll}`);
			if (rule.field && !MODIFIER_FIELDS.includes(rule.field)) problems.push(`unknown field ${rule.field}`);
			// A Defense modifier may be a dodge bonus, which a vulnerable character loses (p344; F-220).
			if (rule.type && !(rule.type in MODIFIER_TYPES) && !(rule.type === "dodge" && rule.roll === "defense")) problems.push(`unknown modifier type ${rule.type}`);
			// "@pick" is a gadget Mechanism's choice, made when it's requested (module/rules/gear-rules.js heldGear).
			if (rule.roll === "derived" && !DERIVED_TARGETS.includes(rule.target) && rule.target !== "@pick") problems.push(`unknown derived target ${rule.target}`);
			if (rule.value == null) problems.push("a modifier needs a value");
			// A "minimum 1" cut to the error range (module/rules/feat-rules.js errorParts; F-184).
			if (rule.min !== undefined && !(rule.min === 1 && rule.field === "error")) problems.push("only an error modifier takes min, and it's 1");
			break;
		case "effect":
			if (!EFFECT_KEYS.includes(rule.key)) problems.push(`unknown effect ${rule.key}`);
			// A re-roll's price in dice, and whether only a failure that isn't an error may take it (M68).
			if (rule.key === "reroll" && (typeof rule.value !== "object" || !(Number.isInteger(rule.value?.dice ?? 0) && (rule.value?.dice ?? 0) >= 0))) {
				problems.push("a reroll's value is {dice, failedOnly}");
			}
			if (rule.key === "reroll" && !rule.uses) problems.push("a reroll needs uses");
			// The sense penalties a feat halves (M75).
			if (rule.key === "senseHalved" && !(Array.isArray(rule.value) && rule.value.length && rule.value.every((key) => HALVED_SENSES.includes(key)))) {
				problems.push(`senseHalved names some of ${HALVED_SENSES.join(", ")}`);
			}
			// The check and bonus type a teammate's bonus reaches (M77).
			if (rule.key === "teamCheck" && !(rule.team?.type in MODIFIER_TYPES && (rule.team.skill || rule.team.check))) {
				problems.push("a teamCheck's team names a skill or check and a modifier type");
			}
			break;
		case "note":
			if (!rule.text) problems.push("a note needs text");
			break;
		case "stance":
		case "trick":
		case "action":
			problems.push(...moveProblems(rule));
			break;
		case "tradeoff":
			if (!rule.text) problems.push("a tradeoff needs text");
			if (rule.max == null) problems.push("a tradeoff needs a max");
			if (rule.trade !== undefined && rule.trade !== "sneak") problems.push(`unknown trade ${rule.trade}`);
			break;
		case "onHit":
			if (!rule.text) problems.push("an onHit needs text");
			if (rule.save && !SAVE_KEYS.includes(rule.save.key)) problems.push(`unknown save ${rule.save.key}`);
			problems.push(...saveConsequenceProblems(rule));
			// A push of so many feet, or 1d4 subdual when it's blocked (p180); `pushOnce` pushes a target once a round
			// (Hurricane Kick, p187).
			if (rule.push != null && !(Number.isInteger(rule.push) && rule.push > 0 && rule.push % 5 === 0)) problems.push("a push is feet, in 5s");
			// A temporary point off an attribute the attacker picks until the scene ends (Atemi, p190).
			if (rule.attributeHit && !choosesAttributes(rule.attributeHit.choose)) problems.push("an attributeHit chooses attributes");
			break;
		case "reaction":
			if (!Object.hasOwn(REACTION_TRIGGERS, rule.trigger)) problems.push(`unknown trigger ${rule.trigger}`);
			if (!rule.text) problems.push("a reaction needs text");
			// What pressing it does in place of a final attack (module/actions/stance-moves.js): a shift, a free maneuver,
			// or the attack's damage turned on the attacker (Hand of God, p190).
			if (rule.shift && !SHIFT_KINDS.includes(rule.shift)) problems.push(`unknown shift ${rule.shift}`);
			if (rule.maneuver && !REACTION_MANEUVERS.includes(rule.maneuver)) problems.push(`unknown maneuver ${rule.maneuver}`);
			if ((rule.shift || rule.maneuver || rule.turnDamage) && rule.attack !== false) problems.push("a shift, maneuver or turned damage makes no attack");
			// A free maneuver at an opponent the player targets, not the attack's (Glint of Madness' Threaten, p205; M138).
			if (rule.against !== undefined && !(rule.against === "chosen" && rule.maneuver)) problems.push("against: chosen is a free maneuver's");
			// The Chance feats' reactions (p192; M110; module/actions/chance.js): the hit misses (Lucky Break), a die's odd
			// roll makes it miss (Peculiar Dodge), or the attacker's die makes the target discard (Misfortune).
			for (const key of ["forceMiss", "dodgeRoll"]) {
				if (rule[key] !== undefined && (rule[key] !== true || rule.side !== "target" || rule.attack !== false)) problems.push(`${key} is the target's, and makes no attack`);
			}
			if (rule.discard !== undefined && !(Number.isInteger(rule.discard) && rule.discard > 0 && rule.attack === false && rule.trigger === "threat" && (rule.side ?? "attacker") === "attacker")) {
				problems.push("a discard is whole dice, the attacker's on a threat, and makes no attack");
			}
			// Bonus action dice it earns, taking its time (Strut, p68; module/actions/hit-triggers.js).
			if (rule.gainDice != null && !(Number.isInteger(rule.gainDice) && rule.gainDice > 0 && rule.attack === false)) problems.push("a reaction gains whole dice, and makes no attack");
			if (rule.time != null && !["free", "half", "full"].includes(rule.time)) problems.push(`odd reaction time ${rule.time}`);
			// An opponent coming near is read from the map, not an attack card: the holder's final attack (Striking Stance, p181).
			if (rule.trigger === "approach" && (rule.attack === false || rule.side)) problems.push("an approach reaction is the holder's final attack");
			if (rule.cleave !== undefined && (rule.cleave !== true || rule.attack === false)) problems.push("cleave marks a reaction's final attack");
			// Not after a miss that suffers an error (Remiss, Double Twirl, p180; F-119).
			if (rule.notError !== undefined && (rule.notError !== true || rule.trigger !== "miss")) problems.push("notError marks a miss reaction");
			break;
	}
	if (typeof rule.value === "string" && !/^[\d\s@a-zA-Z.+\-*/(),{}]+$/.test(rule.value)) problems.push(`odd formula ${rule.value}`);
	return problems;
}
