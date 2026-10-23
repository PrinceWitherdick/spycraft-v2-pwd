/**
 * Feats and class abilities as data (Chapter 1's abilities, Chapter 3's
 * feats). Each carries the grants an origin does (module/rules/grants.js)
 * for what's always true, and a list of rules for what depends on the
 * moment:
 *
 * - `modifier`: a bonus or penalty to a roll (`roll`: skill, knowledge,
 *   attack, damage, defense, save, initiative), or to a derived number
 *   (`roll: "derived"`, `target` one of DERIVED_TARGETS). `field` says which
 *   part of a check it changes: the bonus (default), the threat or error
 *   range, or the result cap. `type` is a named modifier type, which
 *   doesn't stack with its own kind (module/rules/modifiers.js).
 * - `effect`: a keyed change the attack, check or character reads (EFFECTS),
 *   such as a longer range increment or a cheaper Called Shot.
 * - `note`: what the system can't do, as a reminder on the sheet, and on the
 *   cards of rolls it fits.
 * - `stance` (p178): one the character may enter, one at a time; its effects
 *   are the feat's other rules with `when: {stance: key}`.
 * - `trick` (p178): an attack option the attack dialog offers for weapons of
 *   its `group`; its effects are rules with `when: {trick: key}`. A grapple
 *   trick (`group: "grapple"`) is offered among the grapple benefits when
 *   its `needs` are met, with its own statuses, damage and save
 *   (module/actions/grapple.js useGrappleTrick).
 * - `onHit`: what a hit does beyond damage, such as a save against a
 *   condition at DC 10 + the damage dealt (`@damage`).
 * - `reaction`: an attack the character may answer with, offered on the
 *   card that triggers it (`trigger`, and `side` when it's the target's).
 * - `action`: something the character does from the sheet, for its time and
 *   uses, that sets a status or a mark (a feat's own state for a while); with
 *   `input`, an amount the player chooses, kept on the mark (@markValue). It
 *   may also shift a targeted NPC's disposition (`shift`), ask the GC for a
 *   hint that gives `hint` bonus dice if refused, hand out an item
 *   (`freePick`), or have the GC roll a targeted NPC's pockets with a bonus
 *   (`pockets`); see module/actions/origin-rules.js.
 * - `tradeoff`: a penalty the player takes on an attack, up to `max`, for
 *   `damage` (per point) more damage (All-Out Attack, Bullseye, p178, p182).
 *
 * Every rule may have `when` (module/rules/feat-conditions.js), `option` (a
 * feat's or ability's choice it belongs to), `uses` ({per, max}, see
 * module/rules/feat-uses.js) and `text`, a short line in our own words that
 * the roll dialog shows when it has to ask. An action or stance whose text is longer
 * than LABEL_LENGTH has a `label` of a few words for its sheet button, which
 * shows the text on hover. Values may be formulas
 * (resolveValue). Page numbers are PDF page indexes (printed page + 2).
 */

import { CONDITION_KEYS, matchWhen } from "./feat-conditions.js";
import { MODIFIER_TYPES } from "./modifiers.js";
import { abilityKey, readAbility } from "./classes.js";
import { attackKind } from "./combat.js";
import { WEAPON_CATEGORIES } from "./weapons.js";
import { readyWeapon } from "./readiness.js";

/** The longest a sheet button's words may be: an action's text past this needs a `label`. */
export const LABEL_LENGTH = 24;

/** What a rule may be. */
export const RULE_KINDS = Object.freeze(["modifier", "effect", "note", "stance", "trick", "onHit", "reaction", "action", "tradeoff"]);

/**
 * What a grapple trick needs of the winner's standing, as GRAPPLE_BENEFITS'
 * benefits do (module/rules/grapple.js): pinned or held, the loser held or
 * pinned, holding them.
 */
export const GRAPPLE_NEEDS = Object.freeze(["selfPinned", "selfHeld", "opponentHeld", "opponentPinned", "holdingHeld", "holding", "allHeld"]);

/** Which weapons a trick goes with: unarmed attacks, melee weapons, ranged weapons, or grapple benefits. */
export const TRICK_GROUPS = Object.freeze(["unarmed", "melee", "ranged", "grapple"]);

/** What sets off a reaction, read from an attack card's outcome (reactionTriggered). */
export const REACTION_TRIGGERS = Object.freeze(["hit", "hitBy", "miss", "missBy", "threat", "critical"]);

/** How long an action's status or mark lasts. */
export const DURATIONS = Object.freeze(["round", "rounds", "scene", "combat", "session"]);

/** The rolls a modifier may change. */
export const MODIFIER_ROLLS = Object.freeze(["skill", "knowledge", "attack", "damage", "defense", "save", "initiative", "derived"]);

/** Which part of a check a modifier changes. */
export const MODIFIER_FIELDS = Object.freeze(["bonus", "threat", "error", "cap"]);

/**
 * The derived targets that raise a resistance, and the resistance each raises: stress and subdual, cold, heat and
 * falling (the Terrain trainings, p208–209), and any other type but plain lethal (a Damage resistance Mechanism, p281).
 */
export const RESISTANCE_TARGETS = Object.freeze({
	acidResistance: "acid", bangResistance: "bang", coldResistance: "cold", collisionResistance: "collision",
	contagionResistance: "contagion", electricResistance: "electric", explosiveResistance: "explosive", fallingResistance: "falling",
	fireResistance: "fire", flashResistance: "flash", heatResistance: "heat", laserResistance: "laser", vacuumResistance: "vacuum",
	stressResistance: "stress", subdualResistance: "subdual"
});

/**
 * Derived numbers a `derived` modifier may change, worked out with the
 * character (module/rules/agent.js, module/rules/npc.js). Armor's are the
 * worn armor's own numbers, which a feat can only bring toward 0.
 */
export const DERIVED_TARGETS = Object.freeze([
	// Attribute scores while the rule holds, such as a berserker's rage: temporary, so they don't change skill points.
	"str", "dex", "con", "int", "wis", "cha",
	"vitality", "wounds", "speed", "defense", "initiative", "knowledge", "actionDice",
	"fortitude", "reflex", "will",
	"drMelee", "drRanged", "armorDefense", "armorAcp", "armorSpeed",
	"stressThreshold", "subdualThreshold",
	// Sneak attack dice (Ambush Basics, p195), and steps up the action die (Fortune Favors the Bold, p191).
	"sneakAttack", "actionDieStep",
	...Object.keys(RESISTANCE_TARGETS)
]);

/** The hand-written rule data of a class's ability (module/data-models/items.js). */
export const ABILITY_RULE_FIELDS = Object.freeze(["grants", "rules", "options", "slots"]);

/** The hand-written rule data of a feat. */
export const FEAT_RULE_FIELDS = Object.freeze(["grants", "rules", "options", "pickKind", "repeatable", "rulesVersion"]);

/**
 * The hand-written rule data of a Talent or Specialty, beside its grants: an owned copy's grants hold the player's
 * choices, so they're brought up to date apart (module/actions/feat-rules.js rulesUpdate).
 */
export const ORIGIN_RULE_FIELDS = Object.freeze(["rules", "rulesVersion"]);

/** Where a rule's `uses` are counted: module/rules/feat-uses.js. */
export const USE_PERIODS = Object.freeze(["round", "scene", "combat", "session", "mission", "conflict"]);

/**
 * The keyed changes an `effect` may make, and how several add up: "sum",
 * "max" (the best), "min", "product" (multipliers), "any" (a switch), "set"
 * (every value, once) or "last" (one value; the last source's wins).
 * `scope` says what reads it.
 */
export const EFFECTS = Object.freeze({
	// Attacks (module/actions/attack.js), alongside the ammunition's own effects.
	rangeScale: { scope: "attack", merge: "product" },
	rangeIncrements: { scope: "attack", merge: "sum" },
	halveDodgeSize: { scope: "attack", merge: "any" },
	critCost: { scope: "attack", merge: "sum" },
	coverStep: { scope: "attack", merge: "sum" },
	halveSizeDefense: { scope: "attack", merge: "any" },
	calledShotPenalty: { scope: "attack", merge: "sum" },
	bouncePenalty: { scope: "attack", merge: "sum" },
	cheapShotPenalty: { scope: "attack", merge: "sum" },
	// Tricks that cost the attack nothing, neither their penalty nor their wider error range: ["burst", "twoShotBurst"]
	// (Autofire Mastery, p182), ["cheapShot"] (Caustic's verbal Cheap Shot at Charisma, p20).
	freeTricks: { scope: "attack", merge: "set" },
	noIntoMeleePenalty: { scope: "attack", merge: "any" },
	noOutOfMeleePenalty: { scope: "attack", merge: "any" },
	aimBonus: { scope: "attack", merge: "sum" },
	flankBonus: { scope: "attack", merge: "sum" },
	sneakDice: { scope: "attack", merge: "sum" },
	deviationTwice: { scope: "attack", merge: "any" },
	reduceDcBonus: { scope: "attack", merge: "sum" },
	saveDcBonus: { scope: "attack", merge: "sum" },
	baseDamage: { scope: "attack", merge: "last" },
	// Qualities the weapon gains, written as a stat block does: "AP (2)", "TKD", "FIN".
	addQualities: { scope: "attack", merge: "set" },
	halveDodge: { scope: "attack", merge: "any" },
	// Damage of its own with every hit, such as Menacing Stance's 2 stress: {formula, types}.
	followUpDamage: { scope: "attack", merge: "last" },
	rangeAdd: { scope: "attack", merge: "sum" },
	noImprovisedPenalty: { scope: "attack", merge: "any" },
	freeConvert: { scope: "attack", merge: "any" },
	noReachPenalty: { scope: "attack", merge: "any" },
	noMassiveFluid: { scope: "attack", merge: "any" },
	noKickFluid: { scope: "attack", merge: "any" },
	missFlatFooted: { scope: "attack", merge: "any" },
	autofireStep: { scope: "attack", merge: "min" },
	// A weapon that may fire in Burst mode though it has none (Revolver Basics, Steel Rain, p184).
	burstMode: { scope: "attack", merge: "any" },
	// A weapon other than a hurled one that may Bounce (Flamethrower Basics, p183).
	bounceMode: { scope: "attack", merge: "any" },
	// The shots an attack uses, scaled and rounded up (Flamethrower Basics' ½, Rock and Roll!'s 2 a volley, p183–184).
	shotScale: { scope: "attack", merge: "product" },
	// Taken off the −4 for firing a 2-handed weapon with 1 hand (Rock and Roll!, p184).
	oneHandPenalty: { scope: "attack", merge: "sum" },
	strafeStep: { scope: "attack", merge: "min" },
	damagePerDie: { scope: "attack", merge: "sum" },
	// Unarmed damage in place of 1d4 (Martial Arts' 1d6, p188), damage types in place of the weapon's (Atemi's subdual,
	// p190), and a multiplier on the damage (Turning Punch's triple, p187).
	unarmedDamage: { scope: "attack", merge: "last" },
	damageTypes: { scope: "attack", merge: "set" },
	damageScale: { scope: "attack", merge: "product" },
	// Initiative (module/actions/initiative.js): roll twice and keep the better.
	initiativeTwice: { scope: "actor", merge: "any" },
	// Movement (module/actions/exertion.js): a Run that reaches further, or doesn't leave the runner
	// flat-footed (Mobile Defense, p177); standing up that doesn't (Rolling Basics, p189).
	runScale: { scope: "actor", merge: "product" },
	runFooting: { scope: "actor", merge: "any" },
	standUpFooting: { scope: "actor", merge: "any" },
	// Checks (module/actions/check.js): gear a check no longer needs (Bandage's First Aid Kit).
	dropGear: { scope: "check", merge: "set" },
	// The character (module/rules/agent.js, the action code).
	classSkill: { scope: "actor", merge: "set" },
	// How far the character's CQB Range reaches, in feet (Marksmanship Supremacy, p184).
	cqbRange: { scope: "actor", merge: "max" },
	// Action dice that explode on their two highest faces (Lady Luck's Smile, p192), and a lone boosting die
	// that comes back on a natural 1 (Better Luck Next Time, p191).
	explodeWide: { scope: "actor", merge: "any" },
	refundOnOne: { scope: "actor", merge: "any" },
	// A tree's prerequisites read the base attack bonus and career level higher: {tree, value} (the Mark feats, p192).
	prereqBoost: { scope: "actor", merge: "set" },
	// Each boosting die rolls twice on this check (Card Shark's Gambling, p203).
	doubleBoost: { scope: "check", merge: "any" },
	// Points of sneak attack damage per die (Deadly Precision, p196).
	sneakPerDie: { scope: "attack", merge: "sum" },
	// A natural roll below this counts as it, unless it's an error (Practice Makes Perfect's 10, p202).
	naturalFloor: { scope: "check", merge: "max" },
	// A retry free of its Retry entry's penalties: no wider error range, nothing paid again (Persistent, p22).
	freeRetry: { scope: "check", merge: "any" },
	// A Bribe check made at the minimum Bribe value, which isn't paid (Suit, p27).
	freeBribe: { scope: "check", merge: "any" },
	// Added to each synergy bonus the character gains from a cooperative or directed check's helpers or tutor (Student, p27).
	synergyBoost: { scope: "actor", merge: "sum" },
	// A Request check that costs no action dice, in these gear categories (CATEGORY_LETTERS), or any when the list is
	// empty (Veteran, Contract Professional, Geek, p23–25). Read by the Request dialog (module/actions/gear.js).
	freeRequest: { scope: "request", merge: "set" },
	// A percentage more money from Reputation, Net Worth, a Reserve pick or a Reserve Common Item cashed in (Financier,
	// p25). Read by module/actions/wealth.js and the Request for money (module/actions/gear.js).
	cashInBonus: { scope: "actor", merge: "sum" },
	// Dramatic Conflicts (module/actions/conflict.js), for the conflicts and roles `when` names: the starting Lead moved,
	// every Strategy open whatever its requirements, chase ratings counted higher (p194, p210–211).
	leadShift: { scope: "actor", merge: "sum" },
	anyStrategy: { scope: "actor", merge: "any" },
	strategyRatings: { scope: "actor", merge: "sum" },
	// Feats a class ability adds to the allowance, kept or lent for the mission (Bonus Feat, Smooth Operator, p33, p35).
	bonusFeats: { scope: "actor", merge: "sum" },
	temporaryFeats: { scope: "actor", merge: "sum" },
	// Boosts that roll 2 dice a die (p65): {attack}, {attributes} or {checks}, as doublesDice reads them.
	doubledDice: { scope: "actor", merge: "set" },
	// A failed check without an error succeeds if the DC is at most these class levels + 20 (All Over the World, p33).
	autoSucceed: { scope: "check", merge: "sum" },
	// A Reflex save against damage: none on a success (1), half on a failure (2) (Evasion, p39).
	evasion: { scope: "actor", merge: "max" },
	// Crash damage cut by 1 a die on a failed Reflex save, to no less than 1 a die (Bail Out!, p193; module/rules/vehicles.js).
	bailOut: { scope: "actor", merge: "any" },
	// Minutes of air an item holds: a sealed suit's or a SCUBA tank's (module/rules/sealed.js, p286–287).
	airSupply: { scope: "item", merge: "max" },
	// The roll is an automatic natural 20 (One in a Million, 10-Second Solution, p43, p51).
	autoNatural20: { scope: "check", merge: "any" },
	attackNatural20: { scope: "attack", merge: "any" },
	// Gear (module/rules/gear-rules.js). With a weapon: Recoil taken off (an extended collapsible stock, p303), range
	// increments whose penalty an aimed shot ignores (a telescopic sight, p321), and the target's dodge bonus lost
	// (a duckbill with shot, p318).
	recoilCut: { scope: "attack", merge: "sum" },
	ignoredIncrements: { scope: "attack", merge: "set" },
	noDodge: { scope: "attack", merge: "any" },
	// An anti-aircraft weapon's attack takes an aircraft's Acceleration lead out of its Defense (AIR, p303).
	antiAircraft: { scope: "attack", merge: "any" },
	// Hurled weapons (module/actions/weapon-handling.js, p306–307): the Standard Attacks one half action allows (darts'
	// 2, shuriken's 3), no Strength modifier to damage, sneak attack damage of 1 point a die, statuses a hit gives
	// (a net's held), a hit that trips (a bola), and an attack made at a square, never a character (caltrops).
	flurry: { scope: "attack", merge: "max" },
	noStrengthDamage: { scope: "attack", merge: "any" },
	sneakFlat: { scope: "attack", merge: "any" },
	hitStatus: { scope: "attack", merge: "set" },
	hitTrip: { scope: "attack", merge: "any" },
	squareOnly: { scope: "attack", merge: "any" },
	// A gadget's Attack Mechanism fired as a cone blast, which spreads from the attacker (module/actions/gadgets.js, p281).
	coneBlast: { scope: "attack", merge: "any" },
	// What an upgrade does to the weapon it's installed in (upgradedWeapon): qualities gained and lost, keen, hook and
	// inaccurate raised by so much (or gained at it), Recoil changed by points, a percentage (at least 1) or a
	// multiple, the error range, fire modes added, rail and optics locations added, the range increment's feet added,
	// scaled (to the nearest 5 ft.), set or held to a minimum, its Size set, and the Precision, Reworked Action and
	// Rugged upgrades, whose effect depends on the qualities already there (p317–321).
	gainQualities: { scope: "item", merge: "set" },
	loseQualities: { scope: "item", merge: "set" },
	keenStep: { scope: "item", merge: "sum" },
	hookStep: { scope: "item", merge: "sum" },
	inaccurateStep: { scope: "item", merge: "sum" },
	recoilChange: { scope: "item", merge: "sum" },
	recoilPercent: { scope: "item", merge: "sum" },
	recoilScale: { scope: "item", merge: "product" },
	errorChange: { scope: "item", merge: "sum" },
	addFireModes: { scope: "item", merge: "set" },
	extraRail: { scope: "item", merge: "sum" },
	extraOptics: { scope: "item", merge: "sum" },
	incrementAdd: { scope: "item", merge: "sum" },
	incrementScale: { scope: "item", merge: "product" },
	incrementSet: { scope: "item", merge: "last" },
	incrementMin: { scope: "item", merge: "max" },
	sizeSet: { scope: "item", merge: "last" },
	precision: { scope: "item", merge: "sum" },
	reworkedAction: { scope: "item", merge: "sum" },
	ruggedUpgrade: { scope: "item", merge: "any" },
	// A speedloader: a revolver fully reloaded in one Reload (p321).
	speedloader: { scope: "item", merge: "any" },
	// What a vehicle upgrade does to its vehicle (module/rules/vehicle-upgrades.js upgradedVehicle, p298–299): the
	// Acceleration and Turning Ratings (a ground vehicle's only, for groundTurning), top MPH by a percentage, fuel range in hours, the Damage save bonus by points
	// or a percentage, firmpoints added, a hidden turret's hardpoints (p283), the Turning a punctured tire costs
	// (run-flat), race tires, and an acceleration boost to trigger.
	vehicleAcceleration: { scope: "item", merge: "sum" },
	vehicleTurning: { scope: "item", merge: "sum" },
	groundTurning: { scope: "item", merge: "sum" },
	vehicleTopPercent: { scope: "item", merge: "sum" },
	vehicleFuelHours: { scope: "item", merge: "sum" },
	vehicleSave: { scope: "item", merge: "sum" },
	vehicleSavePercent: { scope: "item", merge: "sum" },
	firmpoints: { scope: "item", merge: "sum" },
	hiddenHardpoints: { scope: "item", merge: "sum" },
	tireTurning: { scope: "item", merge: "min" },
	raceTires: { scope: "item", merge: "any" },
	accelerationBoost: { scope: "item", merge: "any" },
	// The action dice it costs to activate an error on the check, beyond the usual 1 (a dependable, unreliable or
	// forgiving vehicle's Maneuver checks, p294–297).
	errorCost: { scope: "check", merge: "sum" }
});

/** Every key an effect may use. */
export const EFFECT_KEYS = Object.freeze(Object.keys(EFFECTS));

/* -------------------------------------------- */
/*  What class abilities add up to              */
/* -------------------------------------------- */

/**
 * The feats the class abilities add to the allowance: kept, and lent for the
 * mission (p31).
 * @param {object[]} rules From sourceRules.
 * @returns {{bonus: number, temporary: number}}
 */
export function classFeatCounts(rules) {
	const { bonusFeats = 0, temporaryFeats = 0 } = ruleEffects(rules, "actor", {}).effects;
	return { bonus: bonusFeats, temporary: temporaryFeats };
}

/**
 * Which boosts roll 2 dice a die, from the core abilities held (p65): the
 * shape doublesDice (module/rules/classes.js) reads.
 * @param {object[]} rules From sourceRules.
 * @returns {import("./classes.js").DoubledDice}
 */
export function doubledDiceOf(rules) {
	const result = { abilities: [], attack: false, attributes: [], checks: [], damage: [], firstRound: false };
	for (const rule of rules ?? []) {
		if (rule.kind !== "effect" || rule.key !== "doubledDice") continue;
		result.damage.push(...(rule.value?.damage ?? []));
		if (rule.value?.firstRound) result.firstRound = true;
		result.abilities.push(abilityKey(rule.name));
		if (rule.value?.attack) result.attack = true;
		result.attributes.push(...(rule.value?.attributes ?? []));
		result.checks.push(...(rule.value?.checks ?? []));
	}
	return {
		abilities: [...new Set(result.abilities)], attack: result.attack, attributes: [...new Set(result.attributes)], checks: [...new Set(result.checks)],
		damage: [...new Set(result.damage)], firstRound: result.firstRound
	};
}

/* -------------------------------------------- */
/*  Weapons                                     */
/* -------------------------------------------- */

/**
 * A weapon as the `weapon` and `armed` conditions read it (module/rules/feat-conditions.js).
 * @param {object} weapon A weapon's system data, or the parts of it below.
 * @param {string} [weapon.category="unarmed"]
 * @param {string} [weapon.subCategory=""] Its type code, such as "AX" (axe) or "HG" (hand grenade).
 * @param {number} [weapon.hands=0]
 * @param {{code: string}[]} [weapon.qualityList=[]]
 * @param {string} [name=""]
 * @param {string|null} [id=null] The owned weapon's id, which a gear rule's `item` condition reads; null unarmed.
 * @returns {object}
 */
export function weaponDescriptor({ category = "unarmed", subCategory = "", hands = 0, qualityList = [] } = {}, name = "", id = null) {
	const kind = attackKind(category);
	return {
		id, kind, category, sub: subCategory ?? "", proficiency: WEAPON_CATEGORIES[category]?.proficiency ?? "", name, hands: hands ?? 0,
		qualities: (qualityList ?? []).map((quality) => quality.code), ranged: kind !== "melee" && kind !== "unarmed", melee: kind === "melee" || kind === "unarmed"
	};
}

/**
 * The weapons a character holds ready, for the `armed` condition: those drawn, and
 * those never held in the hands, such as natural attacks (module/rules/readiness.js, p358).
 * @param {{id?: string, name: string, system: object}[]} weapons Weapon items.
 * @returns {object[]}
 */
export function armedWith(weapons) {
	return (weapons ?? []).filter((weapon) => readyWeapon(weapon.system ?? {})).map((weapon) => weaponDescriptor(weapon.system ?? {}, weapon.name ?? "", weapon.id ?? null));
}

/* -------------------------------------------- */
/*  Formulas                                    */
/* -------------------------------------------- */

/**
 * A value from a formula context by path, such as "mod.dex"; 0 if it's missing.
 * @param {object} context
 * @param {string} path
 * @returns {number}
 */
function lookup(context, path) {
	const value = path.split(".").reduce((node, part) => (node == null ? undefined : node[part]), context);
	const number = Number(value);
	return Number.isFinite(number) ? number : 0;
}

/**
 * Evaluate plain arithmetic: numbers, + − * /, parentheses, and the
 * functions floor, ceil, min and max. No names, no code.
 * @param {string} text
 * @returns {number}
 */
function evaluate(text) {
	const tokens = String(text).replace(/−/g, "-").match(/\d+(?:\.\d+)?|[a-z]+|[-+*/(),]/gi) ?? [];
	let index = 0;
	const peek = () => tokens[index];
	const take = () => tokens[index++];
	const FUNCTIONS = { floor: Math.floor, ceil: Math.ceil, min: Math.min, max: Math.max };
	function primary() {
		const token = take();
		if (token === "(") {
			const value = sum();
			take();
			return value;
		}
		if (token === "-") return -primary();
		if (token === "+") return primary();
		if (FUNCTIONS[token]) {
			take();
			const args = [sum()];
			while (peek() === ",") {
				take();
				args.push(sum());
			}
			take();
			return FUNCTIONS[token](...args);
		}
		const number = Number(token);
		return Number.isFinite(number) ? number : 0;
	}
	function product() {
		let value = primary();
		while (peek() === "*" || peek() === "/") {
			const operator = take();
			const right = primary();
			value = operator === "*" ? value * right : (right ? value / right : 0);
		}
		return value;
	}
	function sum() {
		let value = product();
		while (peek() === "+" || peek() === "-") {
			const operator = take();
			const right = product();
			value = operator === "+" ? value + right : value - right;
		}
		return value;
	}
	return tokens.length ? sum() : 0;
}

/**
 * A rule's value. A number stands as it is; a formula names what it depends
 * on with @, such as "@numeral", "@classLevel", "@careerLevel",
 * "@startingDice", "@mod.dex", "@ranks.tactics", "@base.fortitude",
 * "@featCount.chase" or "@cell.uses". Division rounds down at the end unless
 * the formula says ceil(). A dice formula keeps its dice: "{@numeral}d6"
 * works out the braces and returns "2d6".
 * @param {number|string|null|undefined} value
 * @param {object} [context]
 * @returns {number|string|boolean}
 */
export function resolveValue(value, context = {}) {
	if (typeof value === "number") return value;
	// A switch, such as an effect that's simply on; a list or object, such as qualities to add.
	if (typeof value === "boolean" || (value !== null && typeof value === "object")) return value;
	if (value == null || value === "") return 0;
	const named = String(value).replace(/@([a-zA-Z]+(?:\.[a-zA-Z]+)?)/g, (_, path) => String(lookup(context, path)));
	if (/\d\s*d\s*\d|\}d\d/i.test(named)) {
		return named.replace(/\{([^}]*)\}/g, (_, inner) => String(Math.max(0, Math.floor(evaluate(inner))))).replace(/\s+/g, "");
	}
	return Math.floor(evaluate(named));
}

/**
 * What a class table's cell says beyond the ability's name: its uses
 * ("2/session") and bonus ("+1d6", "+2").
 * @param {string} text e.g. "Mental leap 1/session", "Ranged sneak attack +1d6"
 * @returns {{uses: number, per: string, bonus: number|string}}
 */
export function readCell(text) {
	const plain = String(text ?? "").replace(/\s*\([^)]*\)/g, "");
	const uses = /(\d+)\/(session|mission|scene|round|combat)\b/i.exec(plain);
	const dice = /[+](\d+d\d+)\s*$/i.exec(plain);
	const bonus = /[+](\d+)\s*$/.exec(plain);
	return {
		uses: uses ? Number(uses[1]) : 0,
		per: uses ? uses[2].toLowerCase() : "",
		bonus: dice ? dice[1] : bonus ? Number(bonus[1]) : 0
	};
}

/* -------------------------------------------- */
/*  What a character holds                      */
/* -------------------------------------------- */

/**
 * @typedef {object} RuleSource
 * @property {string} ref     "feat:<id>", "ability:<classId>:<key>", "origin:<id>" or "gear:<id>" (module/rules/gear-rules.js).
 * @property {string} name
 * @property {"feat"|"ability"|"origin"|"gear"} source
 * @property {object[]} grants
 * @property {object[]} rules
 * @property {string[]} options The options chosen, if the source has any.
 * @property {string} [pick]    What a feat's choice names (a skill, proficiency, weapon…).
 * @property {object} context   Its own part of the formula context: numeral, classLevel, cell.
 */

/**
 * A class ability as a rule source.
 * @param {string} ref
 * @param {{name: string, grants?: object[], rules?: object[]}} definition Its written data.
 * @param {object} held
 * @param {string[]} [held.options] The options picked.
 * @param {number} held.numeral    The stage held.
 * @param {number} held.classLevel
 * @param {number} held.gained     How many times it was gained.
 * @param {object} held.cell       readCell's, from the table entry.
 * @param {Record<string, number>} held.optionCount
 * @returns {RuleSource}
 */
export function abilitySource(ref, definition, { options = [], ...context }) {
	return { ref, name: definition.name, source: "ability", grants: definition.grants ?? [], rules: definition.rules ?? [], options, context };
}

/**
 * The class abilities a character holds, each with what it brings: the
 * latest stage's cell, the legacy stage (p31), and the class level.
 * @param {object} input
 * @param {{id: string, name: string, level: number, abilities: {key: string, text: string, levels: number[]}[]}[]} input.classes
 *   The character's classes, with abilityLevels up to their level.
 * @param {Record<string, {name: string, grants?: object[], rules?: object[], options?: object[]}[]>} input.sources
 *   Each class's ability list, by class id.
 * @param {Record<string, {stage: number}>} [input.legacy] legacyAbilities' result.
 * @param {Record<string, {ability: string, option: string}[]>} [input.picks] The options chosen, by class id.
 * @returns {RuleSource[]}
 */
export function heldAbilities({ classes, sources, legacy = {}, picks = {} }) {
	const held = [];
	for (const cls of classes ?? []) {
		if (!(cls.level > 0)) continue;
		const list = sources?.[cls.id] ?? [];
		for (const ability of cls.abilities ?? []) {
			const definition = list.find((entry) => abilityKey(entry.name) === ability.key);
			if (!definition) continue;
			const stage = legacy[ability.key]?.stage ?? readAbility(ability.text).numeral;
			const chosen = (picks[cls.id] ?? []).filter((entry) => entry.ability === ability.key).map((entry) => entry.option);
			// How many times each option was picked, for abilities picked anew each time they're gained (Fight On, p51).
			const optionCount = chosen.reduce((counts, option) => ({ ...counts, [option]: (counts[option] ?? 0) + 1 }), {});
			held.push(abilitySource(`ability:${cls.id}:${ability.key}`, definition, {
				options: chosen, numeral: stage, classLevel: cls.level, gained: ability.levels.length, cell: readCell(ability.text), optionCount
			}));
		}
	}
	return held;
}

/**
 * The feats a character holds as rule sources.
 * @param {{id: string, name: string, grants?: object[], rules?: object[], choice?: string, pick?: string}[]} feats
 * @returns {RuleSource[]}
 */
export function heldFeats(feats) {
	return (feats ?? []).map((feat) => ({
		ref: `feat:${feat.id}`,
		name: feat.name,
		source: "feat",
		grants: feat.grants ?? [],
		rules: feat.rules ?? [],
		options: feat.choice ? [feat.choice] : [],
		pick: feat.pick ?? "",
		context: {}
	}));
}

/**
 * A character's Talent and Specialty as rule sources (p19–28): their rules
 * only, since their grants are added up with the origin's own
 * (module/rules/grants.js).
 * @param {{id: string, name: string, rules?: object[]}[]} origins
 * @returns {RuleSource[]}
 */
export function heldOrigins(origins) {
	return (origins ?? []).filter((origin) => origin.rules?.length).map((origin) => ({
		ref: `origin:${origin.id}`,
		name: origin.name,
		source: "origin",
		grants: [],
		rules: origin.rules,
		options: [],
		pick: "",
		context: {}
	}));
}

/**
 * Whether an entry belongs to the options a source has chosen: entries with
 * no option always do.
 * @param {{option?: string}} entry
 * @param {string[]} options
 * @returns {boolean}
 */
const chosen = (entry, options) => !entry.option || options.includes(entry.option);

/**
 * A feat's pick put in place of "@pick" in an entry's keys, so Weapon Focus's
 * forte lands on the proficiency chosen.
 * @param {object} entry
 * @param {string} pick
 * @returns {object}
 */
function withPick(entry, pick) {
	if (!pick) return entry;
	return JSON.parse(JSON.stringify(entry).replace(/"@pick"/g, JSON.stringify(pick)));
}

/**
 * The grants the sources bring, as plain grants module/rules/grants.js adds
 * up: their values worked out (a formula's from the source's own numbers and
 * the character's) and their option chosen.
 * @param {RuleSource[]} sources
 * @param {object} [context] The character's part of the formula context.
 * @returns {object[]}
 */
export function sourceGrants(sources, context = {}) {
	const grants = [];
	for (const source of sources) {
		const own = { ...context, ...source.context };
		for (const grant of source.grants) {
			if (!chosen(grant, source.options) || !reached(grant, own)) continue;
			const entry = withPick(grant, source.pick);
			const value = entry.formula ? resolveValue(entry.formula, own) : entry.value;
			grants.push({ ...entry, value: typeof value === "number" ? value : 0, source: source.ref });
		}
	}
	return grants;
}

/**
 * Whether an ability's rule or grant has come into force: some start at a later stage of a legacy ability
 * (`minStage`) or a later class level (`minLevel`).
 * @param {object} entry
 * @param {object} context The source's context: numeral and classLevel.
 * @returns {boolean}
 */
const reached = (entry, context) => (!entry.minStage || (context.numeral ?? 0) >= entry.minStage) && (!entry.minLevel || (context.classLevel ?? 0) >= entry.minLevel);

/**
 * A rule without its `withoutFeat` condition, which sourceRules has settled by
 * then: rolls that don't know the feats held still apply it.
 * @param {object} rule
 * @returns {object}
 */
function withoutSettled(rule) {
	if (rule.when?.withoutFeat === undefined) return rule;
	const { withoutFeat: _settled, ...when } = rule.when;
	return { ...rule, when };
}

/**
 * The rules the sources bring, each with its source's name and a ref that
 * stays the same while the source does (for uses and the dialog's boxes),
 * its option chosen and its value worked out.
 * @param {RuleSource[]} sources
 * @param {object} [context]
 * @returns {object[]}
 */
export function sourceRules(sources, context = {}) {
	const rules = [];
	// A greater feat held takes over a lesser one's rules that say so (`when.withoutFeat`), wherever they'd apply.
	const held = new Set(sources.map((source) => String(source.name ?? "").toLowerCase()));
	const superseded = (rule) => [rule.when?.withoutFeat ?? []].flat().some((name) => held.has(String(name).toLowerCase()));
	for (const source of sources) {
		const own = { ...context, ...source.context };
		source.rules.forEach((rule, index) => {
			if (!chosen(rule, source.options) || superseded(rule) || !reached(rule, own)) return;
			const entry = withPick(withoutSettled(rule), source.pick);
			const resolved = { ...entry, ref: `${source.ref}/${entry.id ?? index}`, name: source.name, source: source.source };
			if ("value" in entry) resolved.value = resolveValue(entry.value, own);
			if (entry.uses) {
				resolved.uses = {
					per: entry.uses.per, max: Math.max(0, Number(resolveValue(entry.uses.max ?? 1, own)) || 0),
					// Uses several feats draw on together, such as every Berserker feat's rages (module/rules/feat-uses.js).
					...(entry.uses.pool ? { pool: entry.uses.pool } : {})
				};
			}
			if (entry.input) resolved.input = { ...entry.input, max: Math.max(0, Number(resolveValue(entry.input.max ?? 0, own)) || 0) };
			// The bonus action dice a refused hint gives, which may grow with the ability (Intuition, p48).
			if (entry.hint !== undefined) resolved.hint = Math.max(0, Number(resolveValue(entry.hint, own)) || 0);
			if (entry.max !== undefined) resolved.max = Math.max(0, Number(resolveValue(entry.max, own)) || 0);
			rules.push(resolved);
		});
	}
	return rules;
}

/* -------------------------------------------- */
/*  Applying rules                              */
/* -------------------------------------------- */

/**
 * @typedef {object} OfferedRule
 * @property {string} ref
 * @property {string} name   The feat's or ability's.
 * @property {string} text   What the player is asked about.
 * @property {object} rule
 */

/**
 * Split the rules that fit a roll into those that apply and those the
 * dialog has to ask about. A rule whose uses have run out doesn't apply;
 * one that's asked about applies only when ticked.
 * @param {object[]} rules
 * @param {(rule: object) => boolean} fits The rule's kind and target.
 * @param {object} context What the roll knows (module/rules/feat-conditions.js).
 * @param {object} [options]
 * @param {Set<string>} [options.ticked]       Refs of the boxes ticked.
 * @param {(rule: object) => number} [options.usesLeft] Uses left of a rule with `uses`.
 * @returns {{applied: object[], offered: OfferedRule[]}}
 */
export function splitRules(rules, fits, context, { ticked = new Set(), usesLeft = () => Infinity } = {}) {
	const applied = [];
	const offered = [];
	for (const rule of rules ?? []) {
		if (!fits(rule)) continue;
		if (rule.uses && usesLeft(rule) <= 0) continue;
		const match = matchWhen(rule.when, context);
		if (match === false) continue;
		// A rule with uses is always the player's choice, so a use isn't spent unasked.
		if (match === true && !rule.uses) applied.push(rule);
		else {
			offered.push({ ref: rule.ref, name: rule.name, text: rule.text || rule.name, rule });
			if (ticked.has(rule.ref)) applied.push(rule);
		}
	}
	return { applied, offered };
}

/**
 * The modifiers rules make to a roll, as module/rules/modifiers.js takes
 * them, with the feat's name for the card.
 * @param {object[]} rules
 * @param {string} roll One of MODIFIER_ROLLS.
 * @param {object} context
 * @param {object} [options] As for splitRules, plus `field` (default "bonus").
 * @returns {{modifiers: {label: string, name: string, type?: string, value: number|string, ref: string}[], offered: OfferedRule[], applied: object[]}}
 */
export function rollModifiers(rules, roll, context, { field = "bonus", ...options } = {}) {
	const { applied, offered } = splitRules(rules, (rule) => rule.kind === "modifier" && rule.roll === roll && (rule.field ?? "bonus") === field,
		{ ...context, roll }, options);
	return {
		modifiers: applied.map((rule) => ({ label: "feat", name: rule.name, ...(rule.type ? { type: rule.type } : {}), value: rule.value, ref: rule.ref })),
		offered: offered.map((entry) => ({ ...entry, value: entry.rule.value })),
		applied
	};
}

/**
 * Add one effect's value into a running set by its merge rule.
 * @param {object} effects
 * @param {string} key
 * @param {unknown} value
 */
function mergeEffect(effects, key, value) {
	const merge = EFFECTS[key]?.merge ?? "sum";
	const current = effects[key];
	switch (merge) {
		case "product": effects[key] = (current ?? 1) * Number(value || 1); break;
		case "max": effects[key] = Math.max(current ?? -Infinity, Number(value) || 0); break;
		case "min": effects[key] = Math.min(current ?? Infinity, Number(value) || 0); break;
		case "any": effects[key] = Boolean(current) || Boolean(value ?? true); break;
		case "set": effects[key] = [...new Set([...(current ?? []), ...(Array.isArray(value) ? value : [value])])]; break;
		case "last": effects[key] = value; break;
		default: effects[key] = (current ?? 0) + (Number(value) || 0);
	}
}

/**
 * The effects rules make in one scope, merged, on top of some already there
 * (an attack's ammunition's, for instance).
 * @param {object[]} rules
 * @param {string} scope "attack", "check" or "actor".
 * @param {object} context
 * @param {object} [options] As for splitRules, plus `base`, the effects to start from.
 * @returns {{effects: object, offered: OfferedRule[], applied: object[]}}
 */
export function ruleEffects(rules, scope, context, { base = {}, ...options } = {}) {
	const { applied, offered } = splitRules(rules, (rule) => rule.kind === "effect" && EFFECTS[rule.key]?.scope === scope, context, options);
	const effects = { ...base };
	for (const rule of applied) mergeEffect(effects, rule.key, "value" in rule ? rule.value : true);
	return { effects, offered, applied };
}

/**
 * The reminders that fit a roll: notes whose circumstances hold or can't be told.
 * @param {object[]} rules
 * @param {string|null} scope The roll's scope ("attack", "skill", "save"…), or null for the sheet's list.
 * @param {object} [context]
 * @returns {{name: string, text: string}[]}
 */
export function ruleNotes(rules, scope, context = {}) {
	return (rules ?? []).filter((rule) => rule.kind === "note" && (scope === null || !rule.scope || rule.scope === scope)
		&& (scope === null || matchWhen(rule.when, context) !== false))
		.map((rule) => ({ name: rule.name, text: rule.text ?? "" }));
}

/**
 * What `derived` modifiers add to each derived number. Only those whose
 * circumstances certainly hold count, since nobody is asked; armor's come
 * off its penalties without passing 0 (applied by the caller).
 * @param {object[]} rules
 * @param {object} context
 * @returns {Record<string, number>}
 */
export function derivedModifiers(rules, context) {
	const totals = {};
	for (const rule of rules ?? []) {
		if (rule.kind !== "modifier" || rule.roll !== "derived" || rule.uses) continue;
		if (matchWhen(rule.when, context) !== true) continue;
		const value = Number(rule.value) || 0;
		totals[rule.target] = (totals[rule.target] ?? 0) + value;
	}
	return totals;
}

/**
 * Resistances with what the `derived` modifiers add to them; one that's total ("all") stays so.
 * @param {Record<string, number|"all">} resistances
 * @param {Record<string, number>} derivedBy As derivedModifiers gives them.
 * @returns {Record<string, number|"all">}
 */
export function withRuleResistances(resistances, derivedBy) {
	const result = { ...resistances };
	for (const [key, type] of Object.entries(RESISTANCE_TARGETS)) {
		if (derivedBy[key] && result[type] !== "all") result[type] = (result[type] ?? 0) + derivedBy[key];
	}
	return result;
}

/**
 * A damage formula with each die changed by an amount, never below 1 a die
 * (Double Jab's 2 less per die rolled, p186): "2d6 + 3" by −2 is
 * "max(2, 2d6 - 4) + 3".
 * @param {string} formula
 * @param {number} change Per die.
 * @returns {string}
 */
export function perDieDamage(formula, change) {
	if (!change) return formula;
	return String(formula).replace(/(\d+)d(\d+)/g, (term, count) => {
		const total = Number(count) * change;
		return `max(${count}, ${term} ${total < 0 ? "-" : "+"} ${Math.abs(total)})`;
	});
}

/* -------------------------------------------- */
/*  Stances, tricks, reactions and actions      */
/* -------------------------------------------- */

/**
 * The weapon group an attack's kind belongs to, for its tricks.
 * @param {string} kind "unarmed", "melee", "hurled", "firearm" or "explosive".
 * @returns {string}
 */
export const trickGroup = (kind) => (kind === "unarmed" ? "unarmed" : kind === "melee" ? "melee" : "ranged");

/**
 * The attack actions a trick goes with.
 * @param {object} trick
 * @returns {string[]}
 */
export const trickActionsOf = (trick) => trick.actions ?? ["standardAttack"];

/**
 * The tricks a character's rules offer for an attack: those of the weapon's group that go with the action.
 * @param {object[]} rules
 * @param {object} attack
 * @param {string} attack.kind
 * @param {string|null} [attack.action] Null for every action.
 * @returns {object[]}
 */
export function availableTricks(rules, { kind, action = "standardAttack" }) {
	const group = trickGroup(kind);
	return (rules ?? []).filter((rule) => rule.kind === "trick" && (rule.group ?? "unarmed") === group
		&& (action === null || trickActionsOf(rule).includes(action)));
}

/**
 * Whether an attack card's outcome sets off a reaction.
 * @param {{trigger: string, by?: number}} reaction
 * @param {{success: boolean|null, threat?: boolean, critical?: boolean, result?: number}} outcome
 * @param {number|null} dc
 * @returns {boolean}
 */
export function reactionTriggered(reaction, outcome, dc) {
	switch (reaction.trigger) {
		case "hit": return outcome.success === true;
		// Hitting by `by` or less (Lucky Break's 1, p192).
		case "hitBy": return outcome.success === true && dc != null && outcome.result - dc <= (reaction.by ?? 1);
		case "miss": return outcome.success === false;
		// Falling short by `by` or more (Combat Instincts' 5, p174).
		case "missBy": return outcome.success === false && dc != null && dc - outcome.result >= (reaction.by ?? 5);
		case "threat": return Boolean(outcome.threat) && outcome.success !== false;
		case "critical": return Boolean(outcome.critical);
		default: return false;
	}
}

/**
 * The saves a hit forces, worked out for the damage it dealt: each onHit rule's save key, DC and what failing does.
 * @param {object[]} onHit The attack's onHit rules.
 * @param {number} damage What the hit dealt.
 * @returns {{name: string, save: string, dc: number, consequence: object}[]}
 */
export function hitSaves(onHit, damage) {
	return (onHit ?? []).filter((rule) => rule.save).map((rule) => ({
		name: rule.name,
		save: rule.save.key,
		dc: Number(resolveValue(rule.save.dc ?? "10 + @damage", { damage })) || 10,
		consequence: rule.save.consequence
			? { type: rule.save.consequence, name: rule.name }
			: { type: "featCondition", condition: rule.save.condition, rounds: rule.save.rounds ?? "", name: rule.name }
	}));
}

/* -------------------------------------------- */
/*  Checking the data                           */
/* -------------------------------------------- */

/** The packs a free pick may come from (module/actions/origin-rules.js). */
export const FREE_PICK_PACKS = Object.freeze(["gear", "weapons"]);

/**
 * What's wrong with an action's free pick: the item an origin hands out without
 * a Request check or a pick spent (p20). It names an entry by `name` and
 * `caliber`, or lets the player choose a weapon by `kind` up to `maxCaliber`.
 * @param {object} pick
 * @returns {string[]}
 */
function freePickProblems(pick) {
	const problems = [];
	if (!FREE_PICK_PACKS.includes(pick.pack)) problems.push(`unknown free pick pack ${pick.pack}`);
	if (!pick.name && !pick.kind) problems.push("a free pick names an item or a kind to choose from");
	if (pick.name && !(Number(pick.caliber) >= 1)) problems.push("a named free pick needs its caliber");
	if (pick.kind && !(Number(pick.maxCaliber) >= 1)) problems.push("a chosen free pick needs a maximum caliber");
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
	if (rule.when?.ask !== undefined && !rule.text) problems.push("an asked rule needs text");
	if (rule.uses && (!USE_PERIODS.includes(rule.uses.per) || rule.uses.max == null)) problems.push("uses need a period and a max");
	if (rule.uses && !rule.text) problems.push("a rule with uses needs text");
	switch (rule.kind) {
		case "modifier":
			if (!MODIFIER_ROLLS.includes(rule.roll)) problems.push(`unknown roll ${rule.roll}`);
			if (rule.field && !MODIFIER_FIELDS.includes(rule.field)) problems.push(`unknown field ${rule.field}`);
			if (rule.type && !(rule.type in MODIFIER_TYPES)) problems.push(`unknown modifier type ${rule.type}`);
			// "@pick" is a gadget Mechanism's choice, made when it's requested (module/rules/gear-rules.js heldGear).
			if (rule.roll === "derived" && !DERIVED_TARGETS.includes(rule.target) && rule.target !== "@pick") problems.push(`unknown derived target ${rule.target}`);
			if (rule.value == null) problems.push("a modifier needs a value");
			break;
		case "effect":
			if (!EFFECT_KEYS.includes(rule.key)) problems.push(`unknown effect ${rule.key}`);
			break;
		case "note":
			if (!rule.text) problems.push("a note needs text");
			break;
		case "stance":
		case "trick":
		case "action":
			if (!rule.key) problems.push(`${rule.kind} needs a key`);
			if (!rule.text) problems.push(`${rule.kind} needs text`);
			if (rule.kind === "trick" && rule.group && !TRICK_GROUPS.includes(rule.group)) problems.push(`unknown trick group ${rule.group}`);
			if (rule.kind === "trick" && rule.needs && !GRAPPLE_NEEDS.includes(rule.needs)) problems.push(`unknown grapple need ${rule.needs}`);
			if (rule.kind === "action" && rule.duration && !DURATIONS.includes(rule.duration)) problems.push(`unknown duration ${rule.duration}`);
			// An automatic disposition shift is a grade or two either way (p459).
			if (rule.kind === "action" && rule.shift != null && ![-2, -1, 1, 2].includes(rule.shift)) problems.push(`odd shift ${rule.shift}`);
			if (rule.kind === "action" && rule.hint != null && !["number", "string"].includes(typeof rule.hint)) problems.push("a hint gives a number of dice");
			if (rule.kind === "action" && rule.freePick) problems.push(...freePickProblems(rule.freePick));
			if (rule.kind === "action" && rule.pockets != null && !(Number(rule.pockets?.bonus) > 0)) problems.push("pockets need a bonus");
			if (["action", "stance"].includes(rule.kind) && !rule.label && rule.text?.length > LABEL_LENGTH) problems.push(`a long ${rule.kind} needs a label`);
			if (rule.label?.length > LABEL_LENGTH) problems.push("a label should be a few words");
			break;
		case "tradeoff":
			if (!rule.text) problems.push("a tradeoff needs text");
			if (rule.max == null) problems.push("a tradeoff needs a max");
			break;
		case "onHit":
			if (!rule.text) problems.push("an onHit needs text");
			if (rule.save && !["fortitude", "reflex", "will"].includes(rule.save.key)) problems.push(`unknown save ${rule.save.key}`);
			break;
		case "reaction":
			if (!REACTION_TRIGGERS.includes(rule.trigger)) problems.push(`unknown trigger ${rule.trigger}`);
			if (!rule.text) problems.push("a reaction needs text");
			break;
	}
	if (typeof rule.value === "string" && !/^[\d\s@a-zA-Z.+\-*/(),{}]+$/.test(rule.value)) problems.push(`odd formula ${rule.value}`);
	return problems;
}
