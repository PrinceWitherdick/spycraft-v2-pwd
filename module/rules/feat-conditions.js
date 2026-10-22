/**
 * When a feat's or class ability's rule applies (module/rules/feat-rules.js):
 * a rule's `when` names the circumstances, and each key here reads one of
 * them from what a roll knows (its context). A reader answers true or false
 * when the context says, and undefined when it can't tell: the roll dialog
 * then offers the rule as a box for the player to tick, labelled with the
 * rule's own text. Map-reading circumstances (odds, terrain, light) are asked
 * this way when the GC turns off reading that part of the map, or there's no token.
 */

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
 * The weapon an attack or check is made with: each named property must match.
 * @param {object} expected {kind, category, proficiency, quality, hands, ranged, melee, readied, improvised, name}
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
		else if (key === "noQuality") result = weapon.qualities === undefined ? undefined : !list(value).some((code) => weapon.qualities.includes(code));
		else if (key === "name") result = weapon.name === undefined ? undefined : list(value).some((name) => String(weapon.name).toLowerCase().includes(String(name).toLowerCase()));
		else if (typeof value === "boolean") result = flag(value, weapon[key]);
		else result = oneOf(value, weapon[key]);
		if (result === false) return false;
		if (result === undefined) unknown = true;
	}
	return unknown ? undefined : true;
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
	weapon: (expected, context) => weaponMatches(expected, context.weapon),
	band: (expected, context) => oneOf(expected, context.band),
	indirect: (expected, context) => flag(expected, context.indirect),
	// The ranks the character holds in the check's skill (Well-Rounded's 0, p203).
	ranks: (expected, context) => (context.ranks === undefined ? undefined : Number(context.ranks) === Number(expected)),
	// The roller's part in a group check (module/rules/group-checks.js GROUP_ROLES), "" outside one: a directed
	// check's tutor, or the member who makes a team check for the rest (Instructor, p25).
	groupRole: (expected, context) => oneOf(expected, context.groupRole),
	// A retry of a failed check whose Retry entry costs something: wider error range or paying again (Persistent, p22).
	retry: (expected, context) => flag(expected, context.retry),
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
	stance: (expected, context) => oneOf(expected, context.stance),
	status: (expected, context) => anyIn(expected, context.statuses),
	notStatus: (expected, context) => {
		const result = anyIn(expected, context.statuses);
		return result === undefined ? undefined : !result;
	},
	moving: (expected, context) => flag(expected, context.moving),
	mounted: (expected, context) => flag(expected, context.mounted),
	underwater: (expected, context) => flag(expected, context.underwater),
	// The target: special or standard, its statuses, and whether it's flanked or adjacent.
	targetSpecial: (expected, context) => flag(expected, context.target?.special),
	targetStatus: (expected, context) => anyIn(expected, context.target?.statuses),
	flanked: (expected, context) => flag(expected, context.target?.flanked),
	adjacent: (expected, context) => flag(expected, context.target?.adjacent),
	marked: (expected, context) => anyIn(expected, context.target?.marks),
	// A mark the character holds, such as a rage an action set (module/rules/feat-rules.js).
	mark: (expected, context) => anyIn(expected, context.marks),
	// A Dramatic Conflict's type and the character's role in it.
	conflict: (expected, context) => oneOf(expected, context.conflict?.type),
	role: (expected, context) => oneOf(expected, context.conflict?.role),
	// The scene: dramatic, the surprise round, combat.
	dramatic: (expected, context) => flag(expected, context.dramatic),
	surprise: (expected, context) => flag(expected, context.surprise),
	combat: (expected, context) => flag(expected, context.combat),
	// Read from the map where the GC lets the system (module/actions/map-reading.js); asked otherwise.
	odds: (expected, context) => (context.odds === undefined ? undefined : context.odds >= Number(expected)),
	terrain: (expected, context) => oneOf(expected, context.terrain),
	light: (expected, context) => oneOf(expected, context.light),
	// Gear (module/rules/gear-rules.js): the attack is made with this item, by id (a weapon's own rules, or an upgrade's
	// on the weapon it's installed in); the round loaded is of a kind (AMMO_KINDS); the target is within so many feet,
	// or so many range increments.
	item: (expected, context) => (context.weapon === undefined ? undefined : context.weapon?.id === expected),
	ammo: (expected, context) => oneOf(expected, context.ammo),
	within: (expected, context) => (context.feet > 0 ? context.feet <= Number(expected) : undefined),
	increments: (expected, context) => (context.increments === undefined ? undefined : context.increments <= Number(expected)),
	// The character doesn't hold a feat, by name: a lesser feat's rules give way to a greater one's that covers them
	// (Armor Basics' to Armor Supremacy's).
	withoutFeat: (expected, context) => {
		if (context.feats === undefined) return undefined;
		const held = new Set(context.feats.map((name) => String(name).toLowerCase()));
		return !list(expected).some((name) => held.has(String(name).toLowerCase()));
	},
	// Always asked: whatever the rule's text says.
	ask: () => undefined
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
