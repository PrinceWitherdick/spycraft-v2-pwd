/**
 * When a feat's or class ability's rule applies (module/rules/feat-rules.js):
 * a rule's `when` names the circumstances, and each key here reads one of
 * them from what a roll knows (its context). A reader answers true or false
 * when the context says, and undefined when it can't tell: the roll dialog
 * then offers the rule as a box for the player to tick, labelled with the
 * rule's own text. Map-reading circumstances (odds, terrain, light) are asked
 * this way when the GC turns off reading that part of the map, or there's no token.
 */
import { inField } from "./expertise.js";
import { SIZE_ORDER } from "./gear-codes.js";

/** @param {unknown} value @returns {unknown[]} */
const list = (value) => (Array.isArray(value) ? value : [value]);

/**
 * Whether a context value is one of the expected ones; undefined if the context doesn't say.
 * @param {unknown} expected
 * @param {unknown} actual
 * @returns {boolean|undefined}
 */
const oneOf = (expected, actual) => (actual === undefined ? undefined : list(expected).includes(actual));

/**
 * Whether a context boolean matches; undefined if the context doesn't say.
 * @param {boolean} expected
 * @param {boolean|undefined} actual
 * @returns {boolean|undefined}
 */
const flag = (expected, actual) => (actual === undefined ? undefined : Boolean(actual) === Boolean(expected));

/**
 * Whether any expected entry is in a context list; undefined if the context doesn't say.
 * @param {unknown} expected
 * @param {Iterable<unknown>|undefined} actual
 * @returns {boolean|undefined}
 */
const anyIn = (expected, actual) => {
	if (actual === undefined) return undefined;
	const set = new Set(actual);
	return list(expected).some((entry) => set.has(entry));
};

/**
 * Whether a weapon's Size is the given one or smaller; an unknown Size ("") counts. Undefined if the weapon doesn't say.
 * @param {string} max A Size letter (Table 5.13).
 * @param {string|undefined} size
 * @returns {boolean|undefined}
 */
const sizeAtMost = (max, size) => {
	if (size === undefined) return undefined;
	const order = SIZE_ORDER.indexOf(size);
	return order < 0 || order <= SIZE_ORDER.indexOf(max);
};

/**
 * The weapon an attack or check is made with: each named property must match. `not` holds a weapon condition that must
 * not match, `any` a list of them one of which must, and `maxSize` the biggest Size letter that counts (Smartgun's
 * Medium or smaller non-tactical weapon, assembled or under test, p78).
 * @param {object} expected {kind, category, proficiency, quality, noQuality, hands, ranged, melee, readied, improvised,
 *   name, assembled, underTest, maxSize, not, any, mode}
 * @param {object|undefined} weapon
 * @returns {boolean|undefined}
 */
function weaponMatches(expected, weapon) {
	if (weapon === undefined) return undefined;
	if (weapon === null) return false;
	let unknown = false;
	for (const [key, value] of Object.entries(expected ?? {})) {
		let result;
		if (key === "quality") result = anyIn(value, weapon.qualities);
		// It may fire in one of these modes (Two-Shot Burst's Single-Shot or Burst, p182; F-107).
		else if (key === "mode") result = anyIn(value, weapon.modes);
		else if (key === "noQuality") result = weapon.qualities === undefined ? undefined : !list(value).some((code) => weapon.qualities.includes(code));
		else if (key === "not") {
			const inner = weaponMatches(value, weapon);
			result = inner === undefined ? undefined : !inner;
		} else if (key === "any") {
			const results = list(value).map((entry) => weaponMatches(entry, weapon));
			result = results.includes(true) ? true : results.includes(undefined) ? undefined : false;
		} else if (key === "maxSize") result = sizeAtMost(value, weapon.size);
		// The one item a Possession pick names, by id (Signature Gear's, F-153): "" when the pick names none, so its name decides.
		else if (key === "pickedItem") result = !value ? true : weapon.id === undefined ? undefined : weapon.id === value;
		else if (key === "name") result = weapon.name === undefined ? undefined : list(value).some((name) => String(weapon.name).toLowerCase().includes(String(name).toLowerCase()));
		else if (typeof value === "boolean") result = flag(value, weapon[key]);
		else result = oneOf(value, weapon[key]);
		if (result === false) return false;
		if (result === undefined) unknown = true;
	}
	return unknown ? undefined : true;
}

/**
 * The keys a weapon condition may name: weaponDescriptor's (module/rules/feat-rules.js), what an attack or a Request adds
 * (readied, improvised, autofire), and the forms weaponMatches reads itself.
 */
const WEAPON_CONDITION_KEYS = Object.freeze([
	"id", "pickedItem", "kind", "category", "sub", "proficiency", "name", "hands", "possession", "polished", "assembled", "underTest", "size", "ranged", "melee",
	"readied", "improvised", "autofire", "quality", "noQuality", "maxSize", "not", "any", "vehicleMounted", "mode",
	// Trained in the weapon's proficiency, as an attack reads it (a flamethrower's unlit spray, p315; M146).
	"trained"
]);

/**
 * What's wrong with a `weapon` condition, or an `armed` one given as an object, for the pack tests.
 * @param {unknown} expected
 * @returns {string[]}
 */
export function weaponConditionProblems(expected) {
	if (!expected || typeof expected !== "object" || Array.isArray(expected)) return ["a weapon condition is an object"];
	const problems = [];
	for (const [key, value] of Object.entries(expected)) {
		if (!WEAPON_CONDITION_KEYS.includes(key)) problems.push(`unknown weapon condition ${key}`);
		else if (key === "maxSize" && !SIZE_ORDER.includes(value)) problems.push(`maxSize is a Size letter, not ${value}`);
		else if (key === "not") problems.push(...weaponConditionProblems(value));
		else if (key === "any") {
			if (!Array.isArray(value) || !value.length) problems.push("any lists weapon conditions");
			else problems.push(...value.flatMap(weaponConditionProblems));
		}
	}
	return problems;
}

/**
 * What each `when` key reads. `expected` is the rule's value; `context` the roll's.
 * @type {Record<string, (expected: unknown, context: object) => boolean|undefined>}
 */
export const CONDITION_READERS = Object.freeze({
	// The check: its skill, its key ("skill.check" or the check key), its attribute and tags.
	skill: (expected, context) => oneOf(expected, context.skill),
	check: (expected, context) => {
		let unknown = false;
		for (const entry of list(expected)) {
			const [skill, check] = String(entry).includes(".") ? String(entry).split(".") : [undefined, entry];
			// A "skill.check" entry is out once the skill is known to be another.
			if (skill !== undefined && context.skill !== undefined && skill !== context.skill) continue;
			if (context.check === undefined) unknown = true;
			else if (check === context.check) return true;
		}
		return unknown ? undefined : false;
	},
	attribute: (expected, context) => oneOf(expected, context.attribute),
	tags: (expected, context) => anyIn(expected, context.tags),
	// A Knowledge check rather than a skill check, as a target's `against` rules read it (Plausible Deniability, p76).
	knowledge: (expected, context) => flag(expected, context.knowledge),
	// A Knowledge check's synergy skill.
	synergy: (expected, context) => oneOf(expected, context.synergy),
	// What a Knowledge check is about ("Knowledge checks with Bluff"): true when its synergy skill is one of
	// them, and otherwise asked, since a topic can belong to a skill the character has no synergy from.
	topic: (expected, context) => (context.synergy && list(expected).includes(context.synergy) ? true : undefined),
	save: (expected, context) => oneOf(expected, context.save),
	// What a save is against: a damage type, a condition, an action such as coverFire.
	against: (expected, context) => anyIn(expected, context.against),
	// The attack: its action, trick and weapon, and the range band (cqb, melee, …).
	action: (expected, context) => oneOf(expected, context.action),
	trick: (expected, context) => oneOf(expected, context.trick),
	// A Cheap Shot's weakness, an attribute or "speed", once the attack is made (Caustic's at Charisma, p20; F-305).
	weakness: (expected, context) => oneOf(expected, context.weakness),
	weapon: (expected, context) => weaponMatches(expected, context.weapon),
	// The item a skill check is made with, as the check dialog's Made with picks it (module/actions/check-item.js), read
	// as a weapon is: whether it's a Possession still polished, under test or assembled. Its name is the item's whole name
	// (case aside), as an own-gear feat's pick names one Possession and its dice match (module/rules/own-gear.js
	// pickedPossession, cardDice). Null when it's made with none of them, unknown (asked) where nothing picks one.
	madeWith: (expected, context) => {
		const { name, ...rest } = expected ?? {};
		const item = context.item;
		if (name === undefined || item == null) return weaponMatches(expected, item);
		if (item.name === undefined) return weaponMatches(rest, item) === false ? false : undefined;
		const named = list(name).some((each) => String(each).trim().toLowerCase() === String(item.name).trim().toLowerCase());
		return named ? weaponMatches(rest, item) : false;
	},
	band: (expected, context) => oneOf(expected, context.band),
	indirect: (expected, context) => flag(expected, context.indirect),
	// The check is in the character's field of expertise (Field of Expertise, p86; M98; module/rules/expertise.js inField):
	// its key skill, with the focus picked for a focus skill, or the related Profession focus; "key" for the key skill
	// alone (Meticulous, p87). Read from the context's `fields` and the check's `focus`, asked while either is unknown.
	field: (expected, context) => inField(context.fields, context, { keyOnly: expected === "key" }),
	// The check's skill is a class skill of the named class for the character, its abilities' added ones too (an
	// Advocate's By Any Means skills for Crusade, p32–33; F-259): read from `classSkills`, each class's by its key (its
	// name in lower case), and asked where the character has no levels in it or the skill isn't known.
	classSkillOf: (expected, context) => {
		const skills = context.classSkills?.[String(expected).toLowerCase()];
		return skills === undefined || context.skill === undefined ? undefined : skills.includes(context.skill);
	},
	// The ranks the character holds in the check's skill (Well-Rounded's 0, p203).
	ranks: (expected, context) => (context.ranks === undefined ? undefined : Number(context.ranks) === Number(expected)),
	// At least so many ranks in the check's skill (Master Thief's 4, p40; M108).
	minRanks: (expected, context) => (context.ranks === undefined ? undefined : Number(context.ranks) >= Number(expected)),
	// The roller's part in a group check (module/rules/group-checks.js GROUP_ROLES), "" outside one: a directed
	// check's tutor, or the member who makes a team check for the rest (Instructor, p25).
	groupRole: (expected, context) => oneOf(expected, context.groupRole),
	// A retry of a failed check whose Retry entry costs something: wider error range or paying again (Persistent, p22).
	retry: (expected, context) => flag(expected, context.retry),
	// An opposed check: known for a group's or a conflict's part, asked otherwise (Mark of a Professional, p202).
	opposed: (expected, context) => flag(expected, context.opposed),
	// The character carries a weapon (module/rules/feat-rules.js armedWith): of a kind, type, proficiency or category
	// ("ranged", "firearm", "AX", "handgun", "serviceRevolver"), or matching a `weapon` condition ({sub: "SW", hands: 2}).
	armed: (expected, context) => {
		if (context.armed === undefined) return undefined;
		if (expected && typeof expected === "object" && !Array.isArray(expected)) return context.armed.some((weapon) => weaponMatches(expected, weapon) === true);
		const keys = list(expected);
		return context.armed.some((weapon) => [weapon.kind, weapon.category, weapon.sub, weapon.proficiency, weapon.ranged ? "ranged" : "melee"]
			.some((key) => keys.includes(key)));
	},
	aimed: (expected, context) => flag(expected, context.aimed),
	braced: (expected, context) => flag(expected, context.braced),
	sneak: (expected, context) => flag(expected, context.sneak),
	// The character: their armor type ("none" when unarmored), stance, statuses and movement.
	armor: (expected, context) => oneOf(expected, context.armor),
	// A Transporter's cargo stands within 15 ft. (You Better Think Again, p85; F-127).
	cargoNear: (expected, context) => flag(expected, context.cargoNear),
	// Worn armor whose Notice/Search DC is "obvious" (p227; Bloodstain Resistant, p203; F-091).
	obviousArmor: (expected, context) => flag(expected, context.obviousArmor),
	// Dressed according to the character's Lifestyle, as the agent's sheet says (Bloodstain Resistant, p203; F-091).
	dressed: (expected, context) => flag(expected, context.dressed),
	stance: (expected, context) => oneOf(expected, context.stance),
	status: (expected, context) => anyIn(expected, context.statuses),
	notStatus: (expected, context) => {
		const result = anyIn(expected, context.statuses);
		return result === undefined ? undefined : !result;
	},
	moving: (expected, context) => flag(expected, context.moving),
	// The round's movement so far in a fight: "half" for Standard Moves, "full" for a Run, "withdraw" for a Withdraw
	// (module/rules/areas.js roundMoveFact), unknown out of one (Mobile Defense's Standard Move or Run, p177; F-141).
	roundMove: (expected, context) => oneOf(expected, context.roundMove),
	mounted: (expected, context) => flag(expected, context.mounted),
	// What the character operates (module/rules/vehicle-feats.js drivingFacts, null on foot): anything (true), nothing
	// (false), or a vehicle of these categories or movements ("personalGround", "water", "mount"), or "moving" while what
	// they operate moves (Death Ride, Lane Dancer, p194), or "familiar" while it's one they picked as familiar (Vehicle
	// Familiarity, p53; undefined, so asked, when that isn't known).
	driving: (expected, context) => {
		if (context.driving === undefined) return undefined;
		if (typeof expected === "boolean") return Boolean(context.driving) === expected;
		const { type, movement, moving, familiar } = context.driving ?? {};
		if (!context.driving) return false;
		const kinds = list(expected);
		if (kinds.some((kind) => kind === type || kind === movement || (kind === "moving" && Boolean(moving)) || (kind === "familiar" && familiar === true))) return true;
		return kinds.includes("familiar") && familiar === undefined ? undefined : false;
	},
	underwater: (expected, context) => flag(expected, context.underwater),
	// The target: special or standard, its statuses, and whether it's flanked or adjacent.
	targetSpecial: (expected, context) => flag(expected, context.target?.special),
	targetStatus: (expected, context) => anyIn(expected, context.target?.statuses),
	// The target is vulnerable, by any condition (Fatal Attack, Million Dollar Skill, p69, p82).
	targetVulnerable: (expected, context) => flag(expected, context.target?.vulnerable),
	// A Defense rule's attacker holds a condition (Fleeting Shadow, p80).
	attackerStatus: (expected, context) => anyIn(expected, context.attacker?.statuses),
	// The attacker has been flat-footed at any time this round (Fleeting Shadow, p80; module/rules/guarding.js).
	attackerFlatFooted: (expected, context) => flag(expected, context.attacker?.flatFootedRound),
	// M104: the attacker, or the roller of a check against the holder, was baited by the holder this scene (Bait and
	// Switch, p70; module/rules/class-options.js).
	attackerBaited: (expected, context) => flag(expected, context.attacker?.baited),
	baited: (expected, context) => flag(expected, context.baited),
	flanked: (expected, context) => flag(expected, context.target?.flanked),
	adjacent: (expected, context) => flag(expected, context.target?.adjacent),
	// The target stands past a melee attacker's Reach by no more than this many feet (Dueling Basics' 5, p180; M74):
	// false within Reach or further out, unknown without a distance.
	beyondReach: (expected, context) => {
		const gap = context.target?.reachGap;
		return gap === undefined ? undefined : gap > 0 && gap <= Number(expected);
	},
	marked: (expected, context) => anyIn(expected, context.target?.marks),
	// M111: what the roller knows about the one the check or attack is against (module/rules/opponent-facts.js), each
	// unknown, so asked, without a target. Its kind: "animal" for an animal, "character" for any other person, or the
	// actor's type (Game Hunter, p45).
	targetType: (expected, context) => oneOf(expected, context.target?.type),
	// An opponent the roller beat in an opposed Resolve check this scene (Absolute Certainty, p32).
	targetBeaten: (expected, context) => flag(expected, context.target?.beaten),
	// Someone the roller targeted with the Mark feat this mission (A Sucker Born Every Minute, p70).
	targetMarked: (expected, context) => flag(expected, context.target?.conMarked),
	// Someone the roller has seduced (Long Con, p70).
	targetSeduced: (expected, context) => flag(expected, context.target?.seduced),
	// An opponent the roller has Feinted this combat and not attacked since (Side Stance, p180), or with "snake" one
	// Feinted this round with Snake Strike's free Feint (p177).
	targetFeinted: (expected, context) => flag(expected !== false, expected === "snake" ? context.target?.snakeFeinted : context.target?.feinted),
	// An opponent whose Reflex save bonus is lower than the roller's (Coiled Stance, p187).
	targetReflexBelow: (expected, context) => flag(expected, context.target?.reflexBelow),
	// The target stands in the roller's square (Closed Stance, p186).
	sharedSquare: (expected, context) => flag(expected, context.target?.sharedSquare),
	// A target who shares 1 class ability or 3 feats with the roller (Old School, p211), and whose career level or Threat
	// Level is at most the mission's Threat Level.
	sharesTraining: (expected, context) => flag(expected, context.target?.sharesTraining),
	targetWithinThreat: (expected, context) => flag(expected, context.target?.withinThreat),
	// The roller is using one of their cover identities (Superior Documentation, p211; module/actions/identities.js).
	coverIdentity: (expected, context) => flag(expected, context.coverIdentity),
	// A targeted NPC's disposition toward the roller (module/rules/disposition.js DISPOSITIONS), such as Charmer's
	// Neutral, Intrigued or Friendly (p204).
	disposition: (expected, context) => oneOf(expected, context.disposition),
	// A mark the character holds, such as a rage an action set (module/rules/feat-rules.js).
	mark: (expected, context) => anyIn(expected, context.marks),
	// A mark that settles a box: true while the character holds it, asked otherwise (Home Turf's, p209; M89).
	settledBy: (expected, context) => (anyIn(expected, context.marks) ? true : undefined),
	// A Dramatic Conflict's type and the character's role in it.
	// A skill check outside any conflict has `conflict: null` (module/actions/vehicle-feats.js conflictRuleContext).
	// `true` for any conflict and `false` for none (Behind Closed Doors' and Long Con's, p70, p79).
	conflict: (expected, context) => {
		if (typeof expected === "boolean") return context.conflict === undefined ? undefined : (context.conflict !== null) === expected;
		return context.conflict === null ? false : oneOf(expected, context.conflict?.type);
	},
	// A Complex Task's check: "challenge" or "pressure", "" outside one (Long Con, p70; module/chat/task-card.js), and
	// "start" for the task's Challenges as its card is posted (Long Con against the seduced; M111).
	complexTask: (expected, context) => (context.complexTask === undefined ? undefined : oneOf(expected, context.complexTask)),
	role: (expected, context) => (context.conflict === null ? false : oneOf(expected, context.conflict?.role)),
	// What a conflict check answers: "crisis" for a Crisis Advantage's, "" for the round's opposed check (Lane Dancer, p194).
	conflictPrompt: (expected, context) => (context.conflict === null ? false : oneOf(expected, context.conflict?.prompt)),
	// The scene: dramatic, the surprise round, combat.
	dramatic: (expected, context) => flag(expected, context.dramatic),
	surprise: (expected, context) => flag(expected, context.surprise),
	combat: (expected, context) => flag(expected, context.combat),
	// Read from the map where the GC lets the system (module/actions/map-reading.js); asked otherwise.
	odds: (expected, context) => (context.odds === undefined ? undefined : context.odds >= Number(expected)),
	terrain: (expected, context) => oneOf(expected, context.terrain),
	// The terrain, or anywhere while underwater: Aquatic Training's "in aquatic terrain and while underwater" (p208; F-101).
	terrainOrUnderwater: (expected, context) => (context.statuses?.includes("underwater") || context.underwater === true ? true : oneOf(expected, context.terrain)),
	// Any terrain but these: Jungle Training's non-urban terrain (p209).
	notTerrain: (expected, context) => {
		const result = oneOf(expected, context.terrain);
		return result === undefined ? undefined : !result;
	},
	light: (expected, context) => oneOf(expected, context.light),
	// Gear (module/rules/gear-rules.js): the attack is made with this item, by id (a weapon's own rules, or an upgrade's
	// on the weapon it's installed in); the round loaded is of a kind (AMMO_KINDS); the target is within so many feet,
	// or so many range increments.
	item: (expected, context) => (context.weapon === undefined ? undefined : context.weapon?.id === expected),
	ammo: (expected, context) => oneOf(expected, context.ammo),
	// The weapon is switched to its other way of working (a SPAS-12's pump action, p312; module/rules/weapon-quirks.js,
	// M81), as the weapon's data model reads its own rules.
	// The character fired the weapon this round, with subsonic rounds or not (an integral suppressor, p303; M119): read
	// from `context.fired`, each shot's {item, subsonic}.
	fired: (expected, context) => {
		if (!Array.isArray(context.fired)) return undefined;
		const { item, subsonic } = expected ?? {};
		return context.fired.some((shot) => (item === undefined || shot.item === item) && (subsonic === undefined || Boolean(shot.subsonic) === Boolean(subsonic)));
	},
	// An attack or check made with it reads the weapon's own switch (the G36's choice of sight, p310; M119).
	switched: (expected, context) => flag(expected, context.switched ?? context.weapon?.switched),
	within: (expected, context) => (context.feet > 0 ? context.feet <= Number(expected) : undefined),
	increments: (expected, context) => (context.increments === undefined ? undefined : context.increments <= Number(expected)),
	// The character doesn't hold a feat, by name: a lesser feat's rules give way to a greater one's that covers them
	// (Armor Basics' to Armor Supremacy's).
	withoutFeat: (expected, context) => {
		if (context.feats === undefined) return undefined;
		const held = new Set(context.feats.map((name) => String(name).toLowerCase()));
		return !list(expected).some((name) => held.has(String(name).toLowerCase()));
	},
	// The character holds a feat, by name: a lesser feat's rules that a greater one widens (Armor Basics' armor type
	// under Armor Mastery, p174; M80).
	withFeat: (expected, context) => {
		if (context.feats === undefined) return undefined;
		const held = new Set(context.feats.map((name) => String(name).toLowerCase()));
		return list(expected).every((name) => held.has(String(name).toLowerCase()));
	},
	// The gear category a Request or pick is for, by letter (CATEGORY_LETTERS): Priority Request's (p68, p72). M41's
	// Request check puts it in the context.
	gearCategory: (expected, context) => oneOf(expected, context.gearCategory),
	// The kind of gear a requested item is (module/rules/gear-kinds.js), as its arrival reads it (M71).
	gearKind: (expected, context) => oneOf(expected, context.gearKind),
	// M151: boxes the system can tick, each unknown (asked) where there's no fight or map to read it from
	// (module/rules/known-boxes.js). The character dropped an opponent this round and hasn't spent it (Stare Down, p68).
	dropped: (expected, context) => flag(expected, context.dropped),
	// A square beside the character is empty to step into (Circling Stance, p181).
	emptyBeside: (expected, context) => flag(expected, context.emptyBeside),
	// The action rule a feat's final attack comes from, by key, "" for any other attack (Opportunist, p177).
	finalRule: (expected, context) => (context.finalRule === undefined ? undefined : oneOf(expected, context.finalRule)),
	// What a final attack answers (module/rules/combat.js FINAL_ATTACK), "" for any other attack: the final attacks of a
	// Suppressive Fire are its only attack checks (Serviceman, p27, p363; F-325).
	finalFrom: (expected, context) => (context.finalFrom === undefined ? undefined : oneOf(expected, context.finalFrom ?? "")),
	// The target has suffered damage from the roller's melee weapons this combat (Unbeatable Stance, p182).
	targetMeleeHurt: (expected, context) => flag(expected, context.target?.meleeHurt),
	// The GC lets the system read the map's light (module/actions/map-reading.js), which a sight's note gives way to.
	mapLight: (expected, context) => flag(expected, context.mapLight),
	// Always asked: whatever the rule's text says.
	ask: () => undefined,
	// Asked too, but likely while the rule's other circumstances hold (likelyWhen): its box starts ticked, and readouts
	// that ask nobody count it. What the map suggests but can't tell, such as cover from being partly submerged
	// (Aquatic Training, p208; M89).
	likely: () => undefined
});

/** Every key a rule's `when` may use. */
export const CONDITION_KEYS = Object.freeze(Object.keys(CONDITION_READERS));

/**
 * Whether a rule's circumstances hold in a context: true, false, or
 * undefined when some of them can't be told and none is known to fail.
 * @param {object|null|undefined} when
 * @param {object} context
 * @returns {boolean|undefined}
 */
export function matchWhen(when, context = {}) {
	if (!when || !Object.keys(when).length) return true;
	let unknown = false;
	for (const [key, expected] of Object.entries(when)) {
		const reader = CONDITION_READERS[key];
		const result = reader ? reader(expected, context) : undefined;
		if (result === false) return false;
		if (result === undefined) unknown = true;
	}
	return unknown ? undefined : true;
}

/**
 * Whether an asked rule is likely to apply (its `likely` condition): every other circumstance it names holds.
 * @param {object|null|undefined} when
 * @param {object} context
 * @returns {boolean}
 */
export function likelyWhen(when, context = {}) {
	if (!when?.likely) return false;
	const { likely: _likely, ...rest } = when;
	return matchWhen(rest, context) === true;
}
