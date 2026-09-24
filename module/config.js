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
