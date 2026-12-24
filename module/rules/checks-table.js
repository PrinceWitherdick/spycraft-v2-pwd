/**
 * Every skill check in Chapter 2 as data: key attribute, check type, time,
 * take 10/20, base error range, skill tags, cooperation, retry and synergy.
 * Pure data with no Foundry dependency. Page numbers are PDF page indexes
 * (printed page + 2).
 *
 * Source: each check's own stat block and "Cooperative / Synergy Skills /
 * Retry" entries (p108–171). Table 2.9 (p105–107) and Table 2.5 (p95–97) were
 * used as a cross-check only; where they disagree with the check description,
 * the description wins and the row says so in a comment.
 *
 * Row shape (optional keys are left out rather than set to undefined):
 * - `key`: camelCase check name. A check found under several skills (Bribe,
 *   Build, Disable, Modify, Optimize, Repair, Sabotage) shares one key.
 * - `skill`: a key of SKILLS. `attributes`: one key attribute, or two where
 *   the book says "X or Y" and the situation picks.
 * - `modes`: "active", "passive" and/or "secret" ("Active or Secret" lists both).
 * - `time`: `{ count, unit }`; `count` is null when the time varies.
 *   `perChallenge` marks a time spent per Challenge of a Complex Task.
 * - `take10` / `take20`: true, false, or "gc" when the GC must approve.
 * - `error`: top of the base error range (3 for "1–3"). Null when another
 *   check or item sets it, with `errorFrom` naming what does.
 * - `tags`: CHECK_TAGS codes. `gear` names the item a GER/GRO tag asks for,
 *   or lists the kits that serve when the book names several;
 *   a check with both tags uses `gearRequired` (GRO) and `gearBonus` (GER).
 *   `pji` is the Project Investment column (Table 2.8, p104); `pjiFree` marks one that spends time but no money
 *   (Disable and Sabotage p128–143, p158; Mathematics p156; Programming p157).
 * - `cooperative`: false, true (any number of helpers), a helper cap, "cha"
 *   (cap = leader's Charisma bonus, min 0) or "special". `cooperativeSize`
 *   limits cooperation to targets of Small Size or bigger.
 * - `criticalMinDice`: the fewest action dice that activate its critical success, when more than 1.
 * - `retry`: false, true, "gc" (GC approval) or "special" (a condition the
 *   flags below can't express). `retryRules`: "noRetryAfterCriticalFailure",
 *   "errorGrows" (+2 error range per retry), "payAgain" (costs paid again),
 *   "newEachTime" (each check is made for something new, never a retry of the last). `retryPeriod`: "mission" when the
 *   error range a retry grows resets only at the start of each mission (Influence p134 … Mediation p147), not each scene.
 * - `synergy`: SKILLS keys that may grant the synergy bonus. `synergyWhen`
 *   holds a short condition for a conditional one; `synergyFocus` limits a
 *   focus skill's synergy to the named focuses.
 * - `complex`: a Complex Task (p101). `focus`: the Science focus the check
 *   belongs to. `optional`: an optional rule from a sidebar.
 */

import { ATTRIBUTES } from "../config.js";

/**
 * Skill tag codes, in the book's order (definitions p103).
 */
export const CHECK_TAGS = Object.freeze([
	"ACP", "BRB", "CMT", "CNC", "XCK", "CWD", "DSP", "FLT", "GER", "GRO", "GSP", "HDO", "HER", "LNG", "PJI", "RMT",
	"VIS"
]);

/** Values the enumerated fields may take; the tests check every row against them. */
export const CHECK_MODES = Object.freeze(["active", "passive", "secret"]);
export const TIME_UNITS = Object.freeze(["free", "half", "full", "minute", "hour", "day", "month", "varies"]);
export const PJI_LEVELS = Object.freeze(["low", "medium", "high", "special"]);
export const RETRY_RULES = Object.freeze(["noRetryAfterCriticalFailure", "errorGrows", "payAgain", "newEachTime"]);
export const RETRY_PERIODS = Object.freeze(["scene", "mission"]);

const VARIES = { count: null, unit: "varies" };
const VARIES_PER_CHALLENGE = { count: null, unit: "varies", perChallenge: true };

// Disable and Sabotage rows carry "noRetryAfterCriticalFailure" although their
// Retry entries only warn about secret results: their critical failure says
// the item can't be disabled or sabotaged at all, and Table 2.9 marks the
// Electronics and Mechanics versions ∆.

const ROWS = [
	// Acrobatics (p108–111)
	{
		key: "balance", skill: "acrobatics", attributes: ["dex"], modes: ["active"],
		time: { count: 1, unit: "half" }, take10: true, take20: true, error: 1,
		tags: ["ACP", "FLT", "HER", "VIS"],
		cooperative: false, retry: false, synergy: ["athletics", "resolve", "sneak"], page: 108
	},
	{
		key: "falling", skill: "acrobatics", attributes: ["dex"], modes: ["active"],
		time: { count: 1, unit: "free" }, take10: false, take20: false, error: 3,
		tags: ["ACP", "VIS"],
		cooperative: false, retry: false, synergy: ["athletics", "sneak", "survival"], page: 108
	},
	{
		key: "jump", skill: "acrobatics", attributes: ["str"], modes: ["active"],
		time: { count: 1, unit: "half" }, take10: true, take20: false, error: 1,
		tags: ["ACP", "FLT", "VIS"],
		cooperative: false, retry: "gc", synergy: ["athletics", "sneak", "survival"], page: 109
	},
	{
		key: "maneuverPersonalVehicle", skill: "acrobatics", attributes: ["dex"], modes: ["active"],
		time: { count: 1, unit: "half" }, take10: "gc", take20: false, error: 1,
		tags: ["ACP", "FLT", "GRO", "HDO", "VIS"], gear: "Vehicle",
		cooperative: false, retry: "gc", synergy: ["drive", "senseMotive", "streetwise"],
		synergyWhen: { streetwise: "in a city" }, page: 110
	},
	{
		key: "skydiving", skill: "acrobatics", attributes: ["dex"], modes: ["active"],
		time: VARIES, take10: false, take20: false, error: 3,
		tags: ["ACP", "FLT", "GRO", "HDO", "VIS"], gear: "Parachute",
		cooperative: false, retry: false, synergy: ["athletics", "resolve", "survival"], page: 110
	},
	{
		key: "tumble", skill: "acrobatics", attributes: ["dex"], modes: ["active"],
		time: { count: 1, unit: "half" }, take10: false, take20: false, error: 1,
		tags: ["ACP", "FLT", "VIS"],
		cooperative: false, retry: false, synergy: ["athletics", "blend", "sneak"], page: 111
	},

	// Analysis (p112–114)
	{
		key: "appraise", skill: "analysis", attributes: ["int"], modes: ["secret"],
		time: { count: 1, unit: "minute" }, take10: true, take20: true, error: 1,
		tags: ["GER", "HDO", "VIS"], gear: "Appraisal Kit",
		cooperative: 5, retry: false, synergy: ["falsify", "investigation", "streetwise"],
		synergyWhen: { streetwise: "black-market goods" }, page: 112
	},
	{
		key: "authenticate", skill: "analysis", attributes: ["int"], modes: ["secret"],
		time: { count: 1, unit: "minute" }, take10: true, take20: true, error: 1,
		tags: ["GER", "HDO", "VIS"], gear: "Authentication Kit",
		cooperative: 5, retry: false, synergy: ["falsify", "investigation", "science"],
		synergyFocus: { science: ["Chemistry"] }, page: 112
	},
	{
		key: "decipher", skill: "analysis", attributes: ["int"], modes: ["active"],
		time: VARIES_PER_CHALLENGE, take10: false, take20: false, error: null, errorFrom: "code",
		tags: ["CMT", "CNC", "GER", "VIS"], gear: "Computer",
		cooperative: "cha", retry: true, retryRules: ["noRetryAfterCriticalFailure"],
		synergy: ["computers", "investigation", "science"],
		synergyWhen: { computers: "using a computer" }, synergyFocus: { science: ["Mathematics"] },
		complex: true, page: 113
	},
	{
		// Retry needs a successful image-enhancing check first.
		key: "examineMedia", skill: "analysis", attributes: ["wis"], modes: ["secret"],
		time: { count: 1, unit: "hour" }, take10: false, take20: false, error: 1,
		tags: ["CNC", "VIS"],
		cooperative: 5, retry: "special", synergy: ["computers", "investigation", "senseMotive"],
		synergyWhen: { senseMotive: "people on the media" }, page: 113
	},
	{
		key: "forensics", skill: "analysis", attributes: ["wis"], modes: ["active"],
		time: { count: 1, unit: "hour", perChallenge: true }, take10: false, take20: false, error: 1,
		tags: ["CMT", "CNC", "GER", "VIS"], gear: "Forensics Kit",
		cooperative: 5, retry: true, retryRules: ["noRetryAfterCriticalFailure"],
		synergy: ["investigation", "medicine", "science", "search", "senseMotive"],
		synergyWhen: { medicine: "biological evidence", science: "chemical evidence or gear remnants" },
		synergyFocus: { science: ["Chemistry", "Fabrication"] },
		complex: true, page: 114
	},

	// Athletics (p115–119)
	{
		key: "bind", skill: "athletics", attributes: ["str"], modes: ["secret"],
		time: { count: 1, unit: "full" }, take10: true, take20: true, error: 1,
		tags: ["XCK", "HDO", "GRO"], gear: "Bindings",
		cooperative: false, retry: true, synergy: ["notice", "sleightOfHand", "survival"], page: 115
	},
	{
		key: "climb", skill: "athletics", attributes: ["con"], modes: ["active"],
		time: { count: 1, unit: "half" }, take10: false, take20: false, error: 1,
		tags: ["ACP", "FLT", "GER", "HDO", "VIS"], gear: "Climbing Kit",
		cooperative: false, retry: false, synergy: ["mechanics", "resolve", "survival"],
		synergyWhen: { mechanics: "with climbing gear" }, page: 115
	},
	{
		key: "escape", skill: "athletics", attributes: ["str"], modes: ["active"],
		time: VARIES, take10: true, take20: true, error: 1,
		tags: [],
		cooperative: false, retry: true, retryRules: ["noRetryAfterCriticalFailure"],
		synergy: ["acrobatics", "bluff", "sleightOfHand"],
		synergyWhen: { bluff: "slipping away unseen" }, page: 116
	},
	{
		key: "forcedMarch", skill: "athletics", attributes: ["con"], modes: ["active"],
		time: { count: 1, unit: "hour" }, take10: false, take20: false, error: 1,
		tags: [],
		cooperative: false, retry: true, synergy: ["resolve", "survival", "tactics"], page: 116
	},
	{
		// Table 2.9 allows take 10 with GC approval; the description gives none.
		key: "maneuverFoot", skill: "athletics", attributes: ["str"], modes: ["active"],
		time: { count: 1, unit: "half" }, take10: false, take20: false, error: 1,
		tags: ["ACP", "VIS"],
		cooperative: false, retry: "gc", synergy: ["acrobatics", "streetwise", "survival"],
		synergyWhen: { streetwise: "in a city", survival: "in the wild" }, page: 117
	},
	{
		key: "powerLifting", skill: "athletics", attributes: ["str"], modes: ["active"],
		time: { count: 1, unit: "free" }, take10: false, take20: false, error: 2,
		tags: ["FLT"],
		cooperative: false, retry: true, synergy: ["resolve"], page: 118
	},
	{
		// Table 2.9 gives 8 helpers; the description gives 7.
		key: "smash", skill: "athletics", attributes: ["str"], modes: ["active"],
		time: { count: 1, unit: "half" }, take10: true, take20: true, error: 1,
		tags: ["GSP"],
		cooperative: 7, cooperativeSize: true, retry: true, retryRules: ["noRetryAfterCriticalFailure"],
		synergy: ["resolve"], page: 118
	},
	{
		key: "speedPush", skill: "athletics", attributes: ["con"], modes: ["active"],
		time: { count: 1, unit: "free" }, take10: false, take20: false, error: 2,
		tags: ["ACP", "FLT"],
		cooperative: false, retry: true, synergy: ["resolve"], page: 119
	},
	{
		// GRO names no single item: the gear depends on the sport.
		key: "sports", skill: "athletics", attributes: ["str", "con"], modes: ["active"],
		time: VARIES, take10: false, take20: false, error: 1,
		tags: ["ACP", "GRO", "HDO", "VIS"],
		cooperative: true, retry: false, synergy: ["resolve", "senseMotive", "tactics"], page: 119
	},
	{
		key: "swim", skill: "athletics", attributes: ["con"], modes: ["active"],
		time: { count: 1, unit: "half" }, take10: true, take20: true, error: 1,
		tags: ["ACP", "FLT"],
		cooperative: false, retry: false, synergy: ["resolve", "survival"], page: 119
	},

	// Blend (p120)
	{
		key: "stealth", skill: "blend", attributes: ["dex", "cha"], modes: ["passive"],
		time: { count: 1, unit: "free" }, take10: false, take20: false, error: 1,
		tags: ["ACP", "DSP", "FLT"],
		cooperative: false, retry: false, synergy: [], page: 120
	},

	// Bluff (p122)
	{
		key: "deception", skill: "bluff", attributes: ["cha"], modes: ["secret"],
		time: { count: 1, unit: "full" }, take10: true, take20: true, error: 1,
		tags: ["BRB", "CWD", "DSP", "LNG"],
		cooperative: "cha", retry: false,
		synergy: ["bureaucracy", "cultures", "impress", "intimidate", "senseMotive", "streetwise"],
		synergyWhen: {
			bureaucracy: "corporate or government setting", cultures: "in a focus region",
			impress: "a friendly approach", intimidate: "a hostile approach", streetwise: "in a city"
		},
		page: 122
	},

	// Bureaucracy (p123)
	{
		key: "bribe", skill: "bureaucracy", attributes: ["cha"], modes: ["active"],
		time: { count: 1, unit: "full" }, take10: false, take20: false, error: null, errorFrom: "original",
		tags: ["CWD", "DSP"],
		cooperative: false, retry: true, synergy: ["impress", "networking", "science"],
		synergyFocus: { science: ["Economy"] }, page: 123
	},

	// Computers (p124)
	{
		key: "optimize", skill: "computers", attributes: ["int"], modes: ["active"],
		time: VARIES, take10: "gc", take20: "gc", error: 1,
		tags: ["GRO", "HDO", "PJI"], gear: "Electronics Kit", pji: "low",
		cooperative: 1, retry: true, synergy: ["electronics", "science"],
		synergyFocus: { science: ["Programming", "Super-Science"] }, page: 124
	},

	// Cultures (p125–126)
	{
		// Table 2.9 allows take 10 with GC approval; the description gives none.
		key: "communication", skill: "cultures", attributes: ["int"], modes: ["secret"],
		time: VARIES, take10: false, take20: false, error: 2,
		tags: ["DSP", "HER"],
		cooperative: false, retry: false, synergy: ["impress", "networking", "senseMotive"], page: 125
	},
	{
		// From an optional sidebar rule for tracking languages separately.
		key: "linguistics", skill: "cultures", attributes: ["int"], modes: ["active"],
		time: { count: 1, unit: "free" }, take10: false, take20: false, error: 1,
		tags: [],
		cooperative: false, retry: false, synergy: [], optional: true, page: 126
	},

	// Drive (p127)
	{
		key: "maneuverVehicle", skill: "drive", attributes: ["dex"], modes: ["active"],
		time: { count: 1, unit: "half" }, take10: "gc", take20: false, error: 1,
		tags: ["GRO", "HDO", "VIS"], gear: "Vehicle",
		cooperative: false, retry: "gc", synergy: ["intimidate", "notice", "senseMotive", "streetwise"],
		synergyWhen: { streetwise: "in a city" }, page: 127
	},

	// Electronics (p128–130)
	{
		key: "build", skill: "electronics", attributes: ["int"], modes: ["active"],
		time: VARIES_PER_CHALLENGE, take10: false, take20: false, error: 1,
		tags: ["CMT", "CNC", "GER", "HDO", "VIS", "PJI"], gear: "Electronics Kit", pji: "medium",
		cooperative: "cha", cooperativeSize: true, retry: true, retryRules: ["payAgain"],
		synergy: ["computers", "science", "security"],
		synergyWhen: { security: "security devices" }, synergyFocus: { science: ["Super-Science"] },
		complex: true, page: 128
	},
	{
		key: "disable", skill: "electronics", attributes: ["int"], modes: ["secret"],
		time: VARIES, take10: false, take20: false, error: 1,
		tags: ["CNC", "XCK", "GER", "GSP", "HDO", "PJI", "VIS"], gear: "Electronics Kit", pji: "low", pjiFree: true,
		cooperative: "cha", cooperativeSize: true, retry: true, retryRules: ["noRetryAfterCriticalFailure"],
		synergy: ["computers", "science", "security"],
		synergyWhen: { security: "security devices" }, synergyFocus: { science: ["Super-Science"] },
		page: 128
	},
	{
		// Retry: a damaged upgrade is fixed or bought again first (Table 2.9 ††).
		key: "modify", skill: "electronics", attributes: ["wis"], modes: ["active"],
		time: VARIES_PER_CHALLENGE, take10: false, take20: false, error: 1,
		tags: ["CMT", "CNC", "GER", "GRO", "HDO", "PJI", "VIS"],
		gearRequired: "Upgrade", gearBonus: "Electronics Kit", pji: "low",
		cooperative: "cha", cooperativeSize: true, retry: true, retryRules: ["payAgain"],
		synergy: ["analysis", "computers", "science", "security"],
		synergyWhen: { security: "security devices" }, synergyFocus: { science: ["Super-Science"] },
		complex: true, page: 129
	},
	{
		key: "optimize", skill: "electronics", attributes: ["int"], modes: ["active"],
		time: VARIES, take10: "gc", take20: "gc", error: 1,
		tags: ["GRO", "HDO", "PJI"], gear: "Electronics Kit", pji: "low",
		cooperative: 1, retry: true, synergy: ["computers", "science"],
		synergyFocus: { science: ["Fabrication", "Super-Science"] }, page: 129
	},
	{
		key: "repair", skill: "electronics", attributes: ["int"], modes: ["active"],
		time: VARIES, take10: false, take20: false, error: 1,
		tags: ["CNC", "GER", "HDO", "PJI", "VIS"], gear: "Electronics Kit", pji: "medium",
		cooperative: "cha", cooperativeSize: true, retry: true, retryRules: ["noRetryAfterCriticalFailure"],
		synergy: ["computers", "science", "security"],
		synergyWhen: { security: "security devices" }, synergyFocus: { science: ["Super-Science"] },
		page: 129
	},
	{
		key: "sabotage", skill: "electronics", attributes: ["wis"], modes: ["secret"],
		time: VARIES, take10: false, take20: false, error: 1,
		tags: ["CNC", "XCK", "GER", "GSP", "HDO", "PJI", "VIS"], gear: "Electronics Kit", pji: "low", pjiFree: true,
		cooperative: "cha", cooperativeSize: true, retry: true, retryRules: ["noRetryAfterCriticalFailure"],
		synergy: ["analysis", "computers", "science", "security"],
		synergyWhen: { security: "security devices" }, synergyFocus: { science: ["Super-Science"] },
		page: 130
	},

	// Falsify (p131–132)
	{
		key: "coverUp", skill: "falsify", attributes: ["wis"], modes: ["secret"],
		time: { count: 1, unit: "minute" }, take10: false, take20: false, error: null, errorFrom: "mystery",
		tags: ["CNC", "GER", "VIS"], gear: "Cleaner Kit",
		cooperative: 5, retry: true, synergy: ["bluff", "streetwise", "survival"],
		synergyWhen: { streetwise: "in a city", survival: "in the wild" }, page: 131
	},
	{
		key: "disguise", skill: "falsify", attributes: ["wis"], modes: ["secret"],
		time: VARIES, take10: true, take20: true, error: 1,
		tags: ["XCK", "GER", "HDO", "VIS"], gear: "Disguise Kit",
		cooperative: "cha", retry: true, synergy: ["blend", "bluff", "bureaucracy", "sneak", "streetwise"],
		synergyWhen: { bureaucracy: "corporate or government setting", streetwise: "in a city" }, page: 131
	},
	{
		key: "forgery", skill: "falsify", attributes: ["int"], modes: ["secret"],
		time: VARIES, take10: false, take20: false, error: 1,
		tags: ["CNC", "XCK", "GER", "HDO", "VIS"], gear: "Forgery Kit",
		cooperative: "cha", retry: true,
		synergy: ["analysis", "bureaucracy", "cultures", "electronics", "mechanics", "science", "streetwise"],
		synergyWhen: {
			bureaucracy: "corporate or government item", cultures: "item from a focus region",
			electronics: "fake electronic device", mechanics: "fake mechanical device",
			science: "fake item of that focus", streetwise: "item from a city"
		},
		page: 132
	},

	// Impress (p134–135)
	{
		key: "influence", skill: "impress", attributes: ["cha"], modes: ["secret"],
		time: VARIES, take10: true, take20: true, error: 1,
		tags: ["BRB", "DSP", "LNG", "RMT"],
		cooperative: "cha", retry: true, retryRules: ["errorGrows"], retryPeriod: "mission",
		synergy: ["bureaucracy", "cultures", "senseMotive", "streetwise"],
		synergyWhen: {
			bureaucracy: "corporate or government target", cultures: "target from a focus region",
			streetwise: "urban target"
		},
		page: 134
	},
	{
		key: "performance", skill: "impress", attributes: ["cha"], modes: ["secret"],
		time: VARIES, take10: false, take20: false, error: 1,
		tags: ["BRB", "CNC", "CWD", "DSP", "LNG", "RMT"],
		cooperative: "cha", retry: true, retryRules: ["errorGrows"], retryPeriod: "mission",
		synergy: ["bureaucracy", "cultures", "streetwise"],
		synergyWhen: {
			bureaucracy: "corporate or government crowd", cultures: "crowd from a focus region",
			streetwise: "urban crowd"
		},
		page: 134
	},
	{
		key: "persuasion", skill: "impress", attributes: ["cha"], modes: ["active"],
		time: VARIES, take10: true, take20: true, error: 1,
		tags: ["BRB", "CWD", "DSP", "LNG", "RMT"],
		cooperative: "cha", retry: true, retryRules: ["errorGrows"], retryPeriod: "mission",
		synergy: ["bureaucracy", "cultures", "resolve", "streetwise"],
		synergyWhen: {
			bureaucracy: "corporate or government target", cultures: "target from a focus region",
			streetwise: "urban target"
		},
		page: 135
	},

	// Intimidate (p136)
	{
		key: "coercion", skill: "intimidate", attributes: ["str", "wis"], modes: ["active"],
		time: { count: 1, unit: "full" }, take10: false, take20: false, error: 2,
		tags: ["DSP", "GER", "LNG"], gear: "Weapon",
		cooperative: "cha", retry: true, retryRules: ["errorGrows"], retryPeriod: "mission",
		synergy: ["bureaucracy", "cultures", "manipulate", "resolve", "streetwise"],
		synergyWhen: {
			bureaucracy: "corporate or government target", cultures: "target from a focus region",
			streetwise: "urban target"
		},
		page: 136
	},
	{
		key: "domination", skill: "intimidate", attributes: ["str", "wis"], modes: ["secret"],
		time: VARIES, take10: true, take20: true, error: 1,
		tags: ["DSP"],
		cooperative: "cha", retry: true, retryRules: ["errorGrows"], retryPeriod: "mission",
		synergy: ["bureaucracy", "cultures", "manipulate", "resolve", "streetwise"],
		synergyWhen: {
			bureaucracy: "corporate or government target", cultures: "target from a focus region",
			streetwise: "urban target"
		},
		page: 136
	},

	// Investigation (p138–139)
	{
		key: "canvassArea", skill: "investigation", attributes: ["cha"], modes: ["secret"],
		time: VARIES, take10: true, take20: true, error: 1,
		tags: ["LNG"],
		cooperative: 5, retry: true, retryRules: ["noRetryAfterCriticalFailure"],
		synergy: ["bureaucracy", "cultures", "impress", "networking", "senseMotive", "streetwise"],
		synergyWhen: {
			bureaucracy: "corporate or government setting", cultures: "in a focus region", streetwise: "in a city"
		},
		page: 138
	},
	{
		key: "detectSearch", skill: "investigation", attributes: ["wis"], modes: ["secret"],
		time: VARIES, take10: true, take20: true, error: 1,
		tags: ["VIS"],
		cooperative: 5, retry: true, retryRules: ["errorGrows"], retryPeriod: "mission", synergy: ["analysis", "notice", "search"], page: 139
	},
	{
		key: "research", skill: "investigation", attributes: ["wis"], modes: ["secret"],
		time: VARIES, take10: false, take20: false, error: 1,
		tags: ["CNC", "LNG", "VIS"],
		cooperative: 5, retry: false, synergy: ["analysis", "computers", "investigation", "notice", "search"],
		synergyWhen: { computers: "using a computer" }, page: 139
	},

	// Manipulate (p140)
	{
		key: "harassment", skill: "manipulate", attributes: ["wis", "cha"], modes: ["active"],
		time: { count: 1, unit: "day" }, take10: true, take20: true, error: 1,
		tags: ["RMT"],
		cooperative: "cha", retry: false, synergy: ["bureaucracy", "cultures", "falsify", "streetwise"],
		synergyWhen: {
			bureaucracy: "corporate or government target", cultures: "target from a focus region",
			falsify: "using physical props", streetwise: "urban target"
		},
		page: 140
	},
	{
		// Table 2.9 lists it as active; the description says secret.
		key: "slander", skill: "manipulate", attributes: ["wis", "cha"], modes: ["secret"],
		time: { count: 1, unit: "hour" }, take10: true, take20: true, error: 1,
		tags: ["BRB", "CWD", "LNG", "RMT"],
		cooperative: "cha", retry: true, retryRules: ["errorGrows"], retryPeriod: "mission",
		synergy: ["impress", "networking", "senseMotive"], page: 140
	},

	// Mechanics (p141–143)
	{
		key: "build", skill: "mechanics", attributes: ["int"], modes: ["active"],
		time: VARIES_PER_CHALLENGE, take10: false, take20: false, error: 1,
		tags: ["CMT", "CNC", "GER", "HDO", "VIS", "PJI"], gear: "Mechanics Kit", pji: "medium",
		cooperative: "cha", cooperativeSize: true, retry: true, retryRules: ["payAgain"],
		synergy: ["drive", "science", "security"],
		synergyWhen: { drive: "vehicles", security: "security devices" }, synergyFocus: { science: ["Fabrication"] },
		complex: true, page: 141
	},
	{
		key: "disable", skill: "mechanics", attributes: ["int"], modes: ["secret"],
		time: VARIES, take10: false, take20: false, error: 1,
		tags: ["CNC", "XCK", "GER", "GSP", "HDO", "PJI", "VIS"], gear: "Mechanics Kit", pji: "low", pjiFree: true,
		cooperative: "cha", cooperativeSize: true, retry: true, retryRules: ["noRetryAfterCriticalFailure"],
		synergy: ["drive", "science"],
		synergyWhen: { drive: "vehicles" }, synergyFocus: { science: ["Fabrication"] }, page: 141
	},
	{
		// Retry: a damaged upgrade is fixed or bought again first (Table 2.9 ††).
		key: "modify", skill: "mechanics", attributes: ["wis"], modes: ["active"],
		time: VARIES_PER_CHALLENGE, take10: false, take20: false, error: 1,
		tags: ["CMT", "CNC", "GRO", "GER", "HDO", "PJI", "VIS"],
		gearRequired: "Upgrade", gearBonus: "Mechanics Kit", pji: "low",
		cooperative: "cha", cooperativeSize: true, retry: true, retryRules: ["payAgain"],
		synergy: ["analysis", "drive", "science"],
		synergyWhen: { drive: "vehicles" }, synergyFocus: { science: ["Fabrication"] },
		complex: true, page: 142
	},
	{
		key: "optimize", skill: "mechanics", attributes: ["int"], modes: ["active"],
		time: VARIES, take10: "gc", take20: "gc", error: 1,
		tags: ["GRO", "HDO", "PJI"], gear: "Mechanics Kit", pji: "low",
		cooperative: 1, retry: true, synergy: ["computers", "science"],
		synergyFocus: { science: ["Fabrication", "Super-Science"] }, page: 142
	},
	{
		key: "repair", skill: "mechanics", attributes: ["int"], modes: ["active"],
		time: VARIES, take10: false, take20: false, error: 1,
		tags: ["CNC", "GER", "HDO", "PJI", "VIS"], gear: "Mechanics Kit", pji: "medium",
		cooperative: "cha", cooperativeSize: true, retry: true, retryRules: ["noRetryAfterCriticalFailure"],
		synergy: ["drive", "science", "security"],
		synergyWhen: { drive: "vehicles", security: "security devices" }, synergyFocus: { science: ["Fabrication"] },
		page: 143
	},
	{
		key: "sabotage", skill: "mechanics", attributes: ["wis"], modes: ["secret"],
		time: VARIES, take10: false, take20: false, error: 1,
		tags: ["CNC", "XCK", "GER", "GSP", "HDO", "PJI", "VIS"], gear: "Mechanics Kit", pji: "low", pjiFree: true,
		cooperative: "cha", cooperativeSize: true, retry: true, retryRules: ["noRetryAfterCriticalFailure"],
		synergy: ["analysis", "drive", "science"],
		synergyWhen: { drive: "vehicles" }, synergyFocus: { science: ["Fabrication"] }, page: 143
	},

	// Medicine (p143–145)
	{
		key: "firstAid", skill: "medicine", attributes: ["wis"], modes: ["active"],
		time: { count: 1, unit: "minute" }, take10: false, take20: false, error: 1,
		tags: ["CNC", "GRO", "HDO", "VIS"], gear: "First Aid Kit",
		cooperative: 1, retry: false, synergy: ["science", "search", "survival"],
		synergyFocus: { science: ["Pharmacology"] }, page: 143
	},
	{
		key: "stabilize", skill: "medicine", attributes: ["wis"], modes: ["active"],
		time: { count: 1, unit: "full" }, take10: false, take20: false, error: 2,
		tags: ["CNC", "GRO", "HDO", "VIS"], gear: "First Aid Kit",
		cooperative: 1, retry: true, synergy: ["resolve", "science", "search", "survival"],
		synergyFocus: { science: ["Pharmacology"] }, page: 144
	},
	{
		key: "surgery", skill: "medicine", attributes: ["int"], modes: ["active"],
		time: { count: 8, unit: "hour" }, take10: false, take20: false, error: 4,
		tags: ["CNC", "GRO", "HDO", "VIS"], gear: "Surgery Kit",
		cooperative: 1, retry: false, synergy: ["notice", "science", "search"],
		synergyFocus: { science: ["Chemistry", "Genetics"] }, page: 144
	},
	{
		key: "therapy", skill: "medicine", attributes: ["wis"], modes: ["active"],
		time: { count: 4, unit: "hour" }, take10: false, take20: false, error: 1,
		tags: ["CNC", "DSP"],
		cooperative: false, retry: true, retryRules: ["errorGrows"],
		synergy: ["manipulate", "science", "senseMotive"],
		synergyFocus: { science: ["Pharmacology"] }, page: 145
	},
	{
		// Retry at most once an hour.
		key: "treatment", skill: "medicine", attributes: ["wis"], modes: ["active"],
		time: { count: 5, unit: "minute" }, take10: false, take20: false, error: 1,
		tags: ["GER", "HDO", "VIS"], gear: "First Aid Kit",
		cooperative: "cha", retry: "special", synergy: ["notice", "resolve", "science", "senseMotive"],
		synergyFocus: { science: ["Pharmacology"] }, page: 145
	},

	// Networking (p146–147)
	{
		// Retry at most once a scene.
		key: "contact", skill: "networking", attributes: ["cha"], modes: ["active"],
		time: VARIES, take10: false, take20: false, error: 1,
		tags: [],
		cooperative: false, retry: "special", synergy: ["bureaucracy", "cultures", "streetwise", "survival"],
		synergyWhen: {
			bureaucracy: "corporate or government contact", cultures: "contact from a focus region",
			streetwise: "urban contact", survival: "wilderness contact"
		},
		page: 146
	},
	{
		key: "endorsement", skill: "networking", attributes: ["wis", "cha"], modes: ["secret"],
		time: { count: 1, unit: "hour" }, take10: true, take20: true, error: 1,
		tags: ["BRB", "CWD", "DSP", "LNG", "RMT"],
		cooperative: "cha", retry: true, retryRules: ["errorGrows"], retryPeriod: "mission",
		synergy: ["impress", "manipulate", "senseMotive"], page: 146
	},
	{
		// Table 2.5 leaves Resolve out of the synergy list; the description has it.
		key: "mediation", skill: "networking", attributes: ["wis", "cha"], modes: ["active"],
		time: VARIES, take10: false, take20: false, error: 2,
		tags: ["BRB", "CWD", "DSP", "LNG", "RMT"],
		cooperative: "cha", retry: true, retryRules: ["errorGrows"], retryPeriod: "mission",
		synergy: ["bureaucracy", "resolve", "senseMotive", "streetwise", "tactics"],
		synergyWhen: { bureaucracy: "corporate or government parties", streetwise: "urban parties" },
		page: 147
	},

	// Notice (p148)
	{
		key: "awareness", skill: "notice", attributes: ["wis"], modes: ["passive"],
		time: { count: 1, unit: "free" }, take10: false, take20: false, error: 1,
		tags: ["HER", "VIS"],
		cooperative: false, retry: false, synergy: [], page: 148
	},

	// Profession (p148)
	{
		key: "accomplishment", skill: "profession", attributes: ["cha"], modes: ["active"],
		time: { count: 1, unit: "free" }, take10: false, take20: false, error: 2,
		tags: [],
		cooperative: false, retry: false, synergy: ["bureaucracy", "streetwise"],
		synergyWhen: { bureaucracy: "agency-backed agent", streetwise: "freelance agent" },
		// Its critical success can't be activated with 1 die (p148).
		criticalMinDice: 2, page: 148
	},

	// Resolve (p149–151)
	{
		// Table 2.9 lists it as active; the description says passive.
		key: "concentration", skill: "resolve", attributes: ["con"], modes: ["passive"],
		time: { count: 1, unit: "free" }, take10: false, take20: false, error: 1,
		tags: [],
		cooperative: false, retry: false, synergy: [], page: 149
	},
	{
		key: "morale", skill: "resolve", attributes: ["wis"], modes: ["passive"],
		time: { count: 1, unit: "free" }, take10: false, take20: false, error: 1,
		tags: ["CWD"],
		cooperative: false, retry: false, synergy: [], page: 149
	},
	{
		// Table 2.9 says not cooperative; the description allows Cha-bonus helpers.
		key: "rAndR", skill: "resolve", attributes: ["con"], modes: ["active"],
		time: { count: 1, unit: "hour" }, take10: false, take20: false, error: 1,
		tags: ["BRB", "CNC"],
		cooperative: "cha", retry: false, synergy: [], page: 151
	},
	{
		key: "resistImpress", skill: "resolve", attributes: ["wis"], modes: ["passive"],
		time: { count: 1, unit: "free" }, take10: false, take20: false, error: 1,
		tags: [],
		cooperative: false, retry: false, synergy: [], page: 151
	},
	{
		key: "resistIntimidate", skill: "resolve", attributes: ["wis"], modes: ["passive"],
		time: { count: 1, unit: "free" }, take10: false, take20: false, error: 1,
		tags: [],
		cooperative: false, retry: false, synergy: [], page: 151
	},

	// Science (p151–157). Chemistry and Fabrication run on the Mechanics check
	// they stand in for, which sets their cooperation, retry and investment.
	{
		key: "chemistry", skill: "science", attributes: ["int"], modes: ["active", "secret"],
		time: VARIES, take10: false, take20: false, error: 1,
		tags: ["CMT", "CNC", "GER", "HDO", "PJI", "VIS"], gear: "Demolitions Kit", pji: "special",
		cooperative: "special", retry: "special", synergy: ["analysis", "medicine", "science"],
		synergyFocus: { science: ["Mathematics"] }, complex: true, focus: "Chemistry", page: 151
	},
	{
		key: "economy", skill: "science", attributes: ["int"], modes: ["active"],
		time: { count: 1, unit: "month" }, take10: true, take20: true, error: 1,
		tags: [],
		cooperative: "cha", retry: true, retryRules: ["payAgain"], synergy: ["bureaucracy", "networking", "profession"],
		focus: "Economy", page: 152
	},
	{
		key: "engineering", skill: "science", attributes: ["int"], modes: ["active"],
		time: VARIES, take10: false, take20: false, error: 1,
		tags: ["CMT", "CNC", "GER", "HDO", "VIS"], gear: "Architect's Kit",
		cooperative: "cha", retry: true, retryRules: ["payAgain"], synergy: ["electronics", "mechanics", "science"],
		synergyFocus: { science: ["Fabrication"] }, complex: true, focus: "Engineering", page: 153
	},
	{
		key: "fabrication", skill: "science", attributes: ["int"], modes: ["active", "secret"],
		time: VARIES, take10: false, take20: false, error: 1,
		tags: ["CMT", "CNC", "GER", "HDO", "PJI", "VIS"], gear: "Construction Kit", pji: "special",
		cooperative: "special", retry: "special", synergy: ["electronics", "mechanics", "science"],
		synergyFocus: { science: ["Engineering"] }, complex: true, focus: "Fabrication", page: 154
	},
	{
		key: "genetics", skill: "science", attributes: ["int"], modes: ["active"],
		time: VARIES_PER_CHALLENGE, take10: false, take20: false, error: 2,
		tags: ["CMT", "CNC", "HDO", "PJI"], pji: "high",
		cooperative: "cha", retry: true, retryRules: ["errorGrows"], synergy: ["medicine", "science"],
		synergyFocus: { science: ["Chemistry", "Pharmacology"] }, complex: true, focus: "Genetics", page: 154
	},
	{
		// Retry: each retry or new Challenge raises the error range by 1.
		key: "mathematics", skill: "science", attributes: ["int"], modes: ["active"],
		time: VARIES_PER_CHALLENGE, take10: false, take20: false, error: 2,
		tags: ["CMT", "CNC", "GER", "PJI", "VIS"], gear: "Computer", pji: "high", pjiFree: true,
		cooperative: "cha", retry: "special", synergy: ["analysis", "computers", "manipulate", "science"],
		synergyFocus: { science: ["Super-Science"] }, complex: true, focus: "Mathematics", page: 154
	},
	{
		// Table 2.9 gives the time as plain "Varies"; the description says per Challenge.
		key: "pharmacology", skill: "science", attributes: ["int"], modes: ["active"],
		time: VARIES_PER_CHALLENGE, take10: false, take20: false, error: 1,
		tags: ["CMT", "CNC", "HDO", "PJI"], pji: "low",
		cooperative: "cha", retry: true, retryRules: ["errorGrows"], synergy: ["medicine", "science"],
		synergyFocus: { science: ["Chemistry", "Genetics"] }, complex: true, focus: "Pharmacology", page: 156
	},
	{
		// Cooperation follows Mechanics/Build.
		key: "programming", skill: "science", attributes: ["int"], modes: ["active"],
		time: VARIES_PER_CHALLENGE, take10: false, take20: false, error: 1,
		tags: ["CMT", "CNC", "GER", "HDO", "PJI"], gear: "Computer", pji: "medium", pjiFree: true,
		cooperative: "special", retry: true, synergy: ["analysis", "computers", "science"],
		synergyFocus: { science: ["Mathematics", "Super-Science"] }, complex: true, focus: "Programming", page: 157
	},
	{
		// Table 2.9 gives a base error range of 1; the description gives 1–2.
		key: "superScience", skill: "science", attributes: ["int"], modes: ["active"],
		time: VARIES_PER_CHALLENGE, take10: false, take20: false, error: 2,
		tags: ["CMT", "CNC", "HDO", "PJI"], pji: "high",
		cooperative: "cha", retry: true, retryRules: ["errorGrows"],
		synergy: ["computers", "electronics", "mechanics", "science"],
		synergyFocus: { science: ["Fabrication", "Mathematics"] }, complex: true, focus: "Super-Science", page: 157
	},

	// Search (p158)
	{
		key: "perception", skill: "search", attributes: ["int"], modes: ["active"],
		time: { count: 1, unit: "full" }, take10: false, take20: false, error: 1,
		tags: ["HER", "VIS"],
		cooperative: false, retry: false, synergy: [], page: 158
	},

	// Security (p158–159). The book lists an "Electronics or Mechanics Kit",
	// whichever suits the device; locks need a lockpicking kit and bombs a
	// demolitions kit instead.
	{
		key: "disable", skill: "security", attributes: ["int"], modes: ["secret"],
		time: VARIES, take10: false, take20: false, error: 1,
		tags: ["CNC", "XCK", "GER", "GSP", "HDO", "PJI", "VIS"],
		gear: ["Electronics Kit", "Mechanics Kit", "Lockpicking Kit", "Demolitions Kit"], pji: "low", pjiFree: true,
		cooperative: "cha", cooperativeSize: true, retry: true, retryRules: ["noRetryAfterCriticalFailure"],
		synergy: ["computers", "electronics", "mechanics", "science"],
		synergyWhen: {
			computers: "computerized devices", electronics: "electronic devices", mechanics: "mechanical devices",
			science: "explosives or security weapons"
		},
		synergyFocus: { science: ["Chemistry", "Fabrication"] }, page: 158
	},
	{
		key: "hotwire", skill: "security", attributes: ["int"], modes: ["active"],
		time: { count: 4, unit: "full" }, take10: true, take20: true, error: 1,
		tags: ["HDO"],
		cooperative: false, retry: true, retryRules: ["errorGrows"],
		synergy: ["computers", "electronics", "mechanics", "streetwise"],
		synergyWhen: {
			computers: "computerized ignition", electronics: "electronic ignition", mechanics: "mechanical ignition"
		},
		page: 159
	},
	{
		key: "installation", skill: "security", attributes: ["int"], modes: ["active"],
		time: VARIES, take10: false, take20: false, error: 1,
		tags: ["CNC", "GER", "HDO", "PJI", "VIS"], gear: ["Electronics Kit", "Mechanics Kit"], pji: "medium",
		cooperative: "cha", cooperativeSize: true, retry: true,
		synergy: ["computers", "electronics", "mechanics", "science"],
		synergyWhen: {
			computers: "computerized devices", electronics: "electronic devices", mechanics: "mechanical devices",
			science: "security weapons"
		},
		synergyFocus: { science: ["Fabrication"] }, page: 159
	},

	// Sense Motive (p160–161)
	{
		key: "detectLie", skill: "senseMotive", attributes: ["wis"], modes: ["passive"],
		time: { count: 1, unit: "free" }, take10: false, take20: false, error: 1,
		tags: ["HER", "VIS"],
		cooperative: false, retry: false, synergy: [], page: 160
	},
	{
		// Sending a message adds Hands-On. Retry: sender yes, receiver no.
		key: "innuendo", skill: "senseMotive", attributes: ["cha"], modes: ["secret"],
		time: VARIES, take10: "gc", take20: false, error: 1,
		tags: ["DSP", "LNG", "VIS"],
		cooperative: false, retry: "special", synergy: ["blend", "impress", "networking"], page: 160
	},
	{
		key: "resistManipulate", skill: "senseMotive", attributes: ["wis"], modes: ["passive"],
		time: { count: 1, unit: "free" }, take10: false, take20: false, error: 1,
		tags: [],
		cooperative: false, retry: false, synergy: [], page: 161
	},

	// Sleight of Hand (p161)
	{
		// Helpers only when two or more characters share the concealed action.
		key: "concealAction", skill: "sleightOfHand", attributes: ["dex"], modes: ["secret"],
		time: { count: 1, unit: "free" }, take10: false, take20: false, error: 2,
		tags: [],
		cooperative: "cha", retry: true, retryRules: ["errorGrows"], synergy: ["blend", "bluff", "impress"], page: 161
	},
	{
		key: "stashItemPerson", skill: "sleightOfHand", attributes: ["dex"], modes: ["active"],
		time: { count: 1, unit: "half" }, take10: false, take20: false, error: 1,
		tags: ["HDO"],
		cooperative: false, retry: false, synergy: ["blend", "bluff", "search"], page: 161
	},

	// Sneak (p163)
	{
		key: "hide", skill: "sneak", attributes: ["dex", "cha"], modes: ["active"],
		time: { count: 1, unit: "full" }, take10: false, take20: false, error: 1,
		tags: ["ACP", "FLT"],
		cooperative: false, retry: false, synergy: [], page: 163
	},
	{
		key: "stashItemScenery", skill: "sneak", attributes: ["dex"], modes: ["active"],
		time: { count: 1, unit: "half" }, take10: false, take20: false, error: 1,
		tags: ["HDO"],
		cooperative: false, retry: false, synergy: ["blend", "bluff", "search"], page: 163
	},

	// Streetwise (p164–166)
	{
		// Table 2.9 marks retry "Special"; the description says no (one per team per scene).
		key: "blackMarket", skill: "streetwise", attributes: ["cha"], modes: ["secret"],
		time: VARIES, take10: true, take20: true, error: 1,
		tags: ["BRB", "LNG"],
		cooperative: 5, retry: false, synergy: ["cultures", "investigation", "networking"],
		synergyWhen: { cultures: "in a focus region" }, page: 164
	},
	{
		key: "bribe", skill: "streetwise", attributes: ["cha"], modes: ["active"],
		time: { count: 1, unit: "full" }, take10: false, take20: false, error: null, errorFrom: "original",
		tags: ["CWD", "DSP"],
		cooperative: false, retry: true, synergy: ["impress", "networking", "resolve", "science"],
		synergyFocus: { science: ["Economy"] }, page: 165
	},
	{
		key: "gambling", skill: "streetwise", attributes: ["wis", "cha"], modes: ["active"],
		time: VARIES, take10: false, take20: false, error: 1,
		tags: [],
		// Each Gambling check is one round of play, not a retry of the last (p165).
		cooperative: false, retry: false, retryRules: ["newEachTime"], synergy: ["bluff", "science", "senseMotive"],
		synergyWhen: { bluff: "competitive game", senseMotive: "competitive game" },
		synergyFocus: { science: ["Mathematics"] }, page: 165
	},
	{
		key: "haggle", skill: "streetwise", attributes: ["wis"], modes: ["active"],
		time: { count: 1, unit: "minute" }, take10: true, take20: true, error: 1,
		tags: ["DSP", "LNG"],
		cooperative: false, retry: false, synergy: ["analysis", "networking", "senseMotive"], page: 166
	},

	// Survival (p167–169)
	{
		key: "animalTraining", skill: "survival", attributes: ["cha"], modes: ["active"],
		time: VARIES, take10: true, take20: true, error: 1,
		tags: [],
		cooperative: 5, retry: true, retryRules: ["noRetryAfterCriticalFailure"],
		synergy: ["impress", "resolve", "senseMotive"], page: 167
	},
	{
		key: "foraging", skill: "survival", attributes: ["wis"], modes: ["active"],
		time: { count: 4, unit: "hour" }, take10: true, take20: true, error: 1,
		tags: [],
		cooperative: 5, retry: false, synergy: ["cultures", "notice", "search"],
		synergyWhen: { cultures: "in a focus region" }, page: 168
	},
	{
		key: "forecastWeather", skill: "survival", attributes: ["wis"], modes: ["secret"],
		time: { count: 1, unit: "full" }, take10: false, take20: false, error: 3,
		tags: [],
		cooperative: false, retry: false, synergy: ["cultures", "science"],
		synergyWhen: { cultures: "in a focus region" }, synergyFocus: { science: ["Mathematics"] }, page: 168
	},
	{
		key: "maneuverAnimal", skill: "survival", attributes: ["cha"], modes: ["active"],
		time: { count: 1, unit: "half" }, take10: "gc", take20: false, error: 1,
		tags: ["ACP", "GRO", "HDO", "VIS"], gear: "Mount",
		cooperative: false, retry: "gc", synergy: ["impress", "resolve", "senseMotive"], page: 168
	},
	{
		// Retry only after more searching; three misses in a row lose the trail.
		key: "tracking", skill: "survival", attributes: ["wis"], modes: ["secret"],
		time: VARIES, take10: false, take20: false, error: 1,
		tags: ["VIS"],
		cooperative: "cha", retry: "special",
		synergy: ["athletics", "bureaucracy", "cultures", "falsify", "notice", "search", "streetwise"],
		synergyWhen: {
			bureaucracy: "corporate or government setting", cultures: "in a focus region", streetwise: "in a city"
		},
		page: 169
	},

	// Tactics (p170–171)
	{
		// Table 2.5 attaches conditions to Blend and Falsify; the description doesn't.
		key: "ambush", skill: "tactics", attributes: ["wis"], modes: ["secret"],
		time: VARIES, take10: "gc", take20: "gc", error: 1,
		tags: ["VIS"],
		cooperative: 5, retry: false, synergy: ["blend", "falsify", "senseMotive", "sneak", "streetwise", "survival"],
		synergyWhen: { streetwise: "in a city", survival: "in the wild" }, page: 170
	},
	{
		// Table 2.9 also allows take 20 with GC approval; the description doesn't.
		key: "maneuverCrewedVehicle", skill: "tactics", attributes: ["cha"], modes: ["active"],
		time: { count: 1, unit: "half" }, take10: "gc", take20: false, error: 1,
		tags: ["GRO"], gear: "Vehicle",
		cooperative: false, retry: "gc", synergy: ["intimidate", "networking", "resolve"], page: 170
	},
	{
		key: "rally", skill: "tactics", attributes: ["cha"], modes: ["active"],
		time: { count: 1, unit: "full" }, take10: true, take20: false, error: 1,
		tags: ["CWD", "DSP"],
		cooperative: false, retry: true, synergy: ["impress", "intimidate", "resolve"], page: 171
	}
];

/**
 * @param {*} value
 * @returns {*} The same value, frozen all the way down.
 */
function deepFreeze(value) {
	if (value && (typeof value === "object") && !Object.isFrozen(value)) {
		Object.freeze(value);
		for (const inner of Object.values(value)) deepFreeze(inner);
	}
	return value;
}

/** Every skill check, grouped by skill in SKILLS order, book order within. */
export const CHECKS = deepFreeze(ROWS);

/**
 * @param {string} skill A key of SKILLS.
 * @returns {object[]} That skill's checks, in book order.
 */
export function checksFor(skill) {
	return CHECKS.filter(check => check.skill === skill);
}

/**
 * @param {string} skill A key of SKILLS.
 * @param {string} key A check key, e.g. "disable".
 * @returns {object|undefined}
 */
export function findCheck(skill, key) {
	return CHECKS.find(check => (check.skill === skill) && (check.key === key));
}

/**
 * The attributes a check with no scripted description may be made with, in the order a roll offers them: the skill's own
 * key attributes first, as an undefined check named with one of them uses it (p89), then every other, since the GC may
 * call for a check with any skill and attribute together when no scripted check fits (p89–90, "License to Improvise").
 * @param {string[]} own The skill's key attributes.
 * @returns {string[]}
 */
export function improvisedAttributes(own) {
	const first = [...new Set(own ?? [])].filter((key) => ATTRIBUTES.includes(key));
	return [...first, ...ATTRIBUTES.filter((key) => !first.includes(key))];
}

/**
 * The check a roll dialog starts on, among those offered: the one asked for by key; else, when only an attribute is
 * asked for (a skill's attribute pressed on the agent file), the first that's made with it, or the untyped check (null)
 * when none is, since an untyped check takes any of the skill's attributes (p89); else the first.
 * @param {object[]} checks The checks offered, in book order.
 * @param {{check?: string, attribute?: string}} [asked]
 * @returns {object|null|undefined} The check, null for the untyped check, undefined when none is offered.
 */
export function startingCheck(checks, { check, attribute } = {}) {
	const named = check ? checks.find((row) => row.key === check) : undefined;
	if (named) return named;
	if (!check && attribute) return checks.find((row) => row.attributes?.includes(attribute)) ?? null;
	return checks[0];
}
