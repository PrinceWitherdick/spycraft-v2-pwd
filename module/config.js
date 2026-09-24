/**
 * Fixed game vocabulary. Page numbers are PDF page indexes (printed page + 2);
 * see docs/rules for the rules behind each list.
 */

/** The six attributes, in sheet order (p17). */
export const ATTRIBUTES = ["str", "dex", "con", "int", "wis", "cha"];

/**
 * The 30 skills (Table 2.9, p105). `attributes` lists the key attributes a
 * skill's checks draw on; each individual check names one of them, so a
 * two-attribute skill shows two bonuses. Focus skills need a focus for full
 * ranks to count.
 */
export const SKILLS = {
	acrobatics: { attributes: ["str", "dex"], focus: false },
	analysis: { attributes: ["int", "wis"], focus: false },
	athletics: { attributes: ["str", "con"], focus: false },
	blend: { attributes: ["dex", "cha"], focus: false },
	bluff: { attributes: ["cha"], focus: false },
	bureaucracy: { attributes: ["int", "cha"], focus: false },
	computers: { attributes: ["int"], focus: false },
	cultures: { attributes: ["int"], focus: true },
	drive: { attributes: ["dex"], focus: true },
	electronics: { attributes: ["int", "wis"], focus: false },
	falsify: { attributes: ["int", "wis"], focus: false },
	impress: { attributes: ["cha"], focus: false },
	intimidate: { attributes: ["str", "wis"], focus: false },
	investigation: { attributes: ["wis", "cha"], focus: false },
	manipulate: { attributes: ["wis", "cha"], focus: false },
	mechanics: { attributes: ["int", "wis"], focus: false },
	medicine: { attributes: ["int", "wis"], focus: false },
	networking: { attributes: ["wis", "cha"], focus: false },
	notice: { attributes: ["wis"], focus: false },
	profession: { attributes: ["cha"], focus: true },
	resolve: { attributes: ["wis", "con"], focus: false },
	science: { attributes: ["int"], focus: true },
	search: { attributes: ["int"], focus: false },
	security: { attributes: ["int"], focus: false },
	senseMotive: { attributes: ["wis", "cha"], focus: false },
	sleightOfHand: { attributes: ["dex"], focus: false },
	sneak: { attributes: ["dex", "cha"], focus: false },
	streetwise: { attributes: ["wis", "cha"], focus: false },
	survival: { attributes: ["wis", "cha"], focus: false },
	tactics: { attributes: ["wis", "cha"], focus: false }
};

/** Saving throws and the attribute each adds (p61). */
export const SAVES = { fortitude: "con", reflex: "dex", will: "wis" };

/** Gear pick categories and their letter codes on the class tables (p213). */
export const GEAR_CATEGORIES = {
	E: "electronic",
	G: "gadget",
	R: "resource",
	S: "security",
	T: "tradecraft",
	V: "vehicle",
	W: "weapon"
};

/** Mission Caliber runs I to V. */
export const CALIBERS = [1, 2, 3, 4, 5];

/**
 * The focuses each focus skill offers (Cultures p125, Drive p126, Science
 * p151). Profession focuses are free-form, and the GC may allow others, so
 * the sheet offers these as suggestions rather than a closed list.
 */
/**
 * Drive focuses by the kind of vehicle they cover, for prerequisites such as
 * "Drive focus (air)" (Drive focuses, p126).
 */
export const DRIVE_FOCUS_KINDS = Object.freeze({
	ground: ["Personal Ground Vehicles", "Standard Ground Vehicles", "Heavy Ground Vehicles", "Mounts and Animal-Drawn Vehicles"],
	air: ["Personal Aircraft", "Performance Aircraft", "Service Aircraft", "Rotary-Wing Aircraft"],
	water: ["Personal Watercraft", "Standard Watercraft", "Ships", "Submarines"]
});

export const FOCUS_OPTIONS = {
	cultures: [
		"Central America", "Eastern Asia", "Eastern Europe", "Northern Africa", "Northern America", "Oceania",
		"South America", "Southern Africa", "Southern Asia", "Western Asia", "Western Europe"
	],
	drive: Object.values(DRIVE_FOCUS_KINDS).flat(),
	profession: [],
	science: [
		"Chemistry", "Economy", "Engineering", "Fabrication", "Genetics", "Mathematics", "Pharmacology",
		"Programming", "Super-Science"
	]
};

/** The 16 weapon proficiencies (p30). */
export const PROFICIENCIES = [
	"blunt", "edged", "exoticBlunt", "exoticEdged", "exoticHurled", "explosives", "guided", "handgun",
	"hurled", "indirectFire", "rifle", "shotgun", "submachineGun", "tactical", "unarmed", "vehicleWeapon"
];

/** The 13 feat trees, in book order (p173). */
export const FEAT_TREES = [
	"basicCombat", "meleeCombat", "rangedCombat", "unarmedCombat", "chance", "chase", "covert", "gear", "basicSkill",
	"advancedSkill", "style", "terrain", "tradecraft"
];

/** Class tiers (p28, p66, p87). */
export const CLASS_TIERS = ["base", "expert", "master"];

/** The item types for the two halves of an Origin, a Talent and a Specialty; an agent has one of each (p19). */
export const ORIGIN_TYPES = ["talent", "specialty"];

/** Vitality dice a class may roll per level (p30). */
export const VITALITY_DICE = [6, 8, 10, 12];

/**
 * What an insight bonus from an origin can apply to, besides a single skill
 * (Table 1.2, p21). Action dice and surprise only show on the sheet until
 * the roll engine arrives in M2.
 */
export const INSIGHT_TARGETS = ["fortitude", "reflex", "will", "initiative", "knowledge", "actionDice", "surprise"];

/**
 * The kinds of benefit a Talent or Specialty grants (p19–28), and what each
 * one needs filled in:
 * - `keys`: what the grant applies to. A key of "any" (or, for attributes,
 *   "lowest" or "highest") leaves the choice to the player, on the item.
 * - `value`: the size of the bonus.
 * - `levels`: whether it grows at Career Level breakpoints.
 * - `text`: free text, for a feat's name or an ability the sheet only lists.
 * - `into`: the total it adds to (GrantTotals in module/rules/grants.js).
 * - `add`: how: "sum" by default; "best" where only the highest counts;
 *   "set" to collect keys; "list" to collect text.
 * - `anyPool`: a key of "any" is a pool of its own rather than a choice.
 */
export const GRANT_TYPES = {
	attribute: { keys: "attribute", value: true, into: "attributes" },
	// Insight bonuses don't stack: only the best applies (p98).
	insight: { keys: "insight", value: true, levels: true, into: "insight", add: "best" },
	// An untyped bonus to the same targets, which stacks where insight bonuses don't.
	bonus: { keys: "insight", value: true, levels: true, into: "bonus" },
	classSkill: { keys: "skill", into: "classSkills", add: "set" },
	resultCap: { keys: "skill", value: true, into: "resultCap" },
	threat: { keys: "skill", value: true, levels: true, into: "threat" },
	// Focus grants may be spent in any focus skill, so "any" is a pool of its own.
	focus: { keys: "focusSkill", value: true, into: "focuses", anyPool: true },
	proficiency: { value: true, into: "proficiencies" },
	defense: { value: true, into: "defense" },
	speed: { value: true, into: "speed" },
	wounds: { value: true, levels: true, into: "wounds" },
	vitality: { value: true, levels: true, into: "vitality" },
	skillPoints: { value: true, levels: true, into: "skillPoints" },
	interests: { value: true, levels: true, into: "interests" },
	wealth: { value: true, levels: true, into: "wealth" },
	lifestyle: { value: true, levels: true, into: "lifestyle" },
	possessions: { value: true, levels: true, into: "possessions" },
	actionDice: { value: true, into: "actionDice" },
	feat: { text: true, into: "feats", add: "list" },
	note: { text: true, into: "notes", add: "list" }
};
