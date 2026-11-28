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

/** Gear category letters, in the book's order (p213). */
export const CATEGORY_LETTERS = Object.freeze(Object.keys(GEAR_CATEGORIES));

/** Mission Caliber runs I to V. */
export const CALIBERS = [1, 2, 3, 4, 5];
export const MAX_CALIBER = Math.max(...CALIBERS);

/** Item types that are gear an agent picks, carries or installs (Chapter 4). */
export const GEAR_TYPES = Object.freeze(["weapon", "armor", "gear", "kit", "mechanism", "upgrade", "ammunition", "vehicle"]);

/** The pick tables' vehicle groups, Tables 4.16–4.27 (p238–246). */
export const VEHICLE_TYPES = Object.freeze([
	"personalGround", "mount", "standardGround", "heavyGround", "personalAir", "rotaryWing", "performanceAir",
	"serviceAir", "personalWater", "standardWater", "ship", "submarine"
]);

/** Where an upgrade goes: a weapon, armor or a vehicle (Tables 4.14, 4.28, 4.60–4.61). */
export const UPGRADE_TARGETS = Object.freeze(["weapon", "armor", "vehicle"]);

/** Armor slots: one armor, one helmet and one shield at a time, and any other protective gear (p286). */
export const ARMOR_SLOTS = Object.freeze(["armor", "helmet", "shield", "other"]);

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

/**
 * Focus skills whose lists are set out by kind, each kind under its own caption
 * (module/rules/focus-kinds.js): Drive's ground, air and water (p126).
 */
export const FOCUS_KINDS = Object.freeze({ drive: DRIVE_FOCUS_KINDS });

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

/**
 * What a focus takes in beyond its name, as localization keys, by skill and
 * then focus, so a typed focus of the same name elsewhere gets no note: the
 * Cultures regions (p125).
 */
export const FOCUS_NOTES = Object.freeze({
	cultures: Object.freeze({
		"Eastern Asia": "spycraft.focusNotes.easternAsia",
		"Eastern Europe": "spycraft.focusNotes.easternEurope",
		"Northern America": "spycraft.focusNotes.northernAmerica",
		"Oceania": "spycraft.focusNotes.oceania",
		"Southern Asia": "spycraft.focusNotes.southernAsia",
		"Western Asia": "spycraft.focusNotes.westernAsia"
	})
});

/** A contact's grades, lowest first (p459–461). */
export const CONTACT_GRADES = ["acquaintance", "associate", "confederate", "partner"];

/** How an agent looks: the description fields between the code name and the campaign. */
export const AGENT_LOOKS = ["gender", "age", "height", "weight", "eyes", "hair"];

/** The description step's free-text fields (p14, p62–63). */
export const AGENT_DETAILS = ["codeName", ...AGENT_LOOKS, "campaign"];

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

/**
 * How a feat is held (p173): for good, as a temporary feat a class ability or
 * resource lends, or as a virtual feat with a restriction of its own.
 */
export const FEAT_HOLDS = ["permanent", "temporary", "virtual"];

/** Class tiers (p28, p66, p87). */
export const CLASS_TIERS = ["base", "expert", "master"];

/** The item types for the two halves of an Origin, a Talent and a Specialty; an agent has one of each (p19). */
export const ORIGIN_TYPES = ["talent", "specialty"];

/**
 * The kinds the builder's Origin step filters each half by. They're ours, not the book's: a Talent by the attribute
 * it raises (or "flexible" when the player picks), a Specialty by the kind of agent it makes.
 */
export const ORIGIN_CATEGORIES = {
	talent: ["physical", "mental", "social", "flexible"],
	specialty: ["combat", "travel", "status", "expertise", "underworld"]
};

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
 * - `limit`: optional text says which part of the skill the grant must go in; `limitInto` is the total that collects
 *   it ("forteLimits" by default).
 * - `named`: a key is optional, and names what's held outright (GrantTotals' `namedInto`) rather than adding to
 *   `into`: a weapon proficiency an origin names (Burly's Unarmed, p20).
 */
export const GRANT_TYPES = {
	attribute: { keys: "attribute", value: true, into: "attributes" },
	// Insight bonuses don't stack: only the best applies (p98).
	insight: { keys: "insight", value: true, levels: true, into: "insight", add: "best" },
	// An untyped bonus to the same targets, which stacks where insight bonuses don't.
	bonus: { keys: "insight", value: true, levels: true, into: "bonus" },
	// With `levels`, the skill becomes a class skill from that Career Level (Reliable's and Rowdy's later picks, p22).
	classSkill: { keys: "skill", levels: true, into: "classSkills", add: "set" },
	resultCap: { keys: "skill", value: true, into: "resultCap" },
	threat: { keys: "skill", value: true, levels: true, into: "threat" },
	// Focus grants may be spent in any focus skill, so "any" is a pool of its own. Its text names the focus it must be,
	// or the vehicles it must cover: Financier's Science (Economy), Pilot's "any air vehicle category" (p24–28; M112).
	focus: { keys: "focusSkill", value: true, into: "focuses", anyPool: true, limit: true, limitInto: "focusLimits" },
	// A forte the origin names, such as Authority's in its Profession focus (p23): it takes none of the
	// skill's focuses. Its text says which part of the skill it must go in, such as Pilot's air vehicles.
	// "any" is a pool of fortes in any focus held, as a feat gives them (Depth of Study, p202).
	forte: { keys: "focusSkill", value: true, into: "fortes", limit: true, anyPool: true },
	// One skill's maximum rank rises by the value, not with other rises (Contract Professional, p24). A skill
	// chosen from a later Career Level is its own grant, with a value of 0 and that level as its breakpoint.
	maxRank: { keys: "skill", value: true, levels: true, into: "maxRank", add: "best" },
	// With a key, the proficiency named is held outright, beside the allowance (Burly's Unarmed, p20; M112). With none,
	// the value adds to the allowance (Orphaned's any 1, p22).
	proficiency: { value: true, into: "proficiencies", named: "proficiency", namedInto: "proficiencyGrants" },
	defense: { value: true, into: "defense" },
	speed: { value: true, into: "speed" },
	wounds: { value: true, levels: true, into: "wounds" },
	vitality: { value: true, levels: true, into: "vitality" },
	skillPoints: { value: true, levels: true, into: "skillPoints" },
	interests: { value: true, levels: true, into: "interests" },
	wealth: { value: true, levels: true, into: "wealth" },
	lifestyle: { value: true, levels: true, into: "lifestyle" },
	possessions: { value: true, levels: true, into: "possessions" },
	spendingCash: { value: true, levels: true, into: "spendingCash" },
	// Acquaintance-grade contacts, which rise at Career Levels 6, 12 and 18 and may be merged at creation (p20).
	contact: { value: true, into: "contacts" },
	actionDice: { value: true, into: "actionDice" },
	feat: { text: true, into: "feats", add: "list" },
	note: { text: true, into: "notes", add: "list" }
};
