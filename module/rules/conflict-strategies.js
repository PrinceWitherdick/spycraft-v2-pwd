/**
 * Every Dramatic Conflict Strategy (Chapter 6, p365–390) as data. Pure data
 * with no Foundry dependency. Page numbers are PDF page indexes (printed
 * page + 2).
 *
 * Source: the strategy cards (p478–493), checked row by row against each
 * conflict's Strategies table (Tables 6.3, 6.5, 6.7, 6.9, 6.12, 6.16 and
 * 6.17). Where the two disagree, the chapter's table wins, as the rules
 * text does elsewhere, and the row says so in a comment.
 *
 * Row shape (optional keys are left out):
 * - `key`: camelCase name. A name used in two conflicts (Set Up) shares its key.
 * - `conflict`: a key of CONFLICT_TYPES (module/rules/conflicts.js).
 * - `side`: "general", "predator" or "prey". Hacking's cards say "invading
 *   user" and "system/defending user"; they're the Predator and the Prey.
 * - `modifier`: to the opposed check.
 * - `advantages`: keys of the conflict's Advantages, or "any" for a class
 *   ability's Strategy, whose winner may take any Advantage except Victory.
 * - `skill`: `[skill, attribute]` when the Strategy changes the conflict's
 *   own check. Such checks have no tags.
 * - `requires`: terms that must all hold. A term is `{lead: [min, max]}`,
 *   `{stat, min}`, `{any: [terms]}`, `{feat}`, `{ability: [keys]}` (class
 *   ability keys, as abilityKey gives them, with `uses`, each one's rule id,
 *   `onlyAs`, a role one of them opens it in alone, `onlyIn`, the chase modes
 *   one opens it in alone, and `spendOn`, "choice" for one whose use is
 *   choosing the Strategy rather than winning with it), `{software}` or
 *   `{approach}`.
 * - `time`: the round's length in seconds when the Predator picks it
 *   (interrogations and seductions). `favorTime`: a successful favor adds
 *   its own time (Table 6.17 **).
 * - `publicity`: what picking it does to a manhunt's publicity (Table 6.16 †† and ∆).
 * - `page`: the card.
 */

/** Stats a requirement may name. `approachSave` is base Will against a mental approach and base Fortitude against a physical one (Table 6.5 **). */
export const REQUIREMENT_STATS = Object.freeze([
	"acceleration", "turning", "will", "approachSave", "computer", "security", "coverIdentity", "goals", "history", "image",
	"tools", "spendingCash", "lifestyle"
]);

/** Software a hacking Strategy may need (Table 6.7). */
export const SOFTWARE = Object.freeze(["trace", "probe"]);

/** Seconds in a minute, an hour and a day, for round lengths. */
export const MINUTE = 60;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

const lead = (min, max) => ({ lead: [min, max] });
const min = (stat, value) => ({ stat, min: value });
// A Base Will requirement the interrogation Predator's clues count toward (Table 6.12 †, p383).
const cluedWill = (value) => ({ stat: "will", min: value, clues: true });
const any = (...terms) => ({ any: terms });
// A class ability's Strategy: the abilities that open it, each with the id of its rule, whose use the Strategy spends
// when it wins (p369, p374, p377–378, p386; M108), or as it's chosen (`spendOn`), and the role or chase modes an
// ability opens it in alone.
const ability = (uses, { onlyAs = null, onlyIn = null, spendOn = null } = {}) => ({
	ability: Object.keys(uses), uses, ...(onlyAs ? { onlyAs } : {}), ...(onlyIn ? { onlyIn } : {}), ...(spendOn ? { spendOn } : {})
});

/**
 * One row.
 * @param {string} conflict
 * @param {string} side
 * @param {string} key
 * @param {number} modifier
 * @param {string[]|"any"} advantages
 * @param {number} page
 * @param {object} [extra] skill, requires, time, favorTime, publicity.
 */
const row = (conflict, side, key, modifier, advantages, page, extra = {}) =>
	Object.freeze({ key, conflict, side, modifier, advantages, requires: [], ...extra, page });

const chase = (side, key, modifier, advantages, page, extra) => row("chase", side, key, modifier, advantages, page, extra);
const brainwash = (side, key, modifier, advantages, page, extra) => row("brainwashing", side, key, modifier, advantages, page, extra);
const hack = (side, key, modifier, advantages, page, extra) => row("hacking", side, key, modifier, advantages, page, extra);
const infiltrate = (side, key, modifier, advantages, page, extra) => row("infiltration", side, key, modifier, advantages, page, extra);
const interrogate = (side, key, modifier, advantages, page, extra) => row("interrogation", side, key, modifier, advantages, page, extra);
const hunt = (side, key, modifier, advantages, page, extra) => row("manhunt", side, key, modifier, advantages, page, extra);
const seduce = (side, key, modifier, advantages, page, extra) => row("seduction", side, key, modifier, advantages, page, extra);

/** The Strategies, conflict by conflict, in the tables' order. */
export const STRATEGIES = Object.freeze([
	// Chases (Table 6.3, p368). Every chase Strategy uses the side's Maneuver check.
	chase("general", "buyTime", -4, ["pause"], 480),
	chase("general", "clip", -4, ["defense", "impact"], 480, { requires: [lead(1, 2)] }),
	chase("general", "eatMyDust", -2, ["lead", "stress"], 480, { requires: [any(min("acceleration", 5), min("turning", 5))] }),
	// The cards print "Go, Go, Go!" and Parting Shot side by side and their Advantages interleave; Table 6.3's
	// order gives this one Lead and Parting Shot Attack, which fits what each Strategy is for.
	chase("general", "goGoGo", -4, ["lead", "crisis"], 480),
	chase("general", "partingShot", -2, ["attack", "crisis"], 480, { requires: [lead(8, 9)] }),
	chase("general", "quickReverse", -8, ["lead", "swap"], 480, { requires: [lead(2, 6)] }),
	chase("general", "ram", -2, ["attack", "impact"], 480, { requires: [lead(1, 4)] }),
	chase("general", "setUp", -4, ["stress", "twist"], 480),
	chase("general", "stunt", -8, ["room", "swap"], 480, {
		requires: [{ feat: "Daredevil" }, any(min("acceleration", 6), min("turning", 6))]
	}),
	chase("general", "tacticalPloy", -6, ["attack", "defense", "room"], 481, { requires: [any(min("acceleration", 8), min("turning", 8))] }),
	// Insane Stunt opens it too on foot or in a personal vehicle (p83), and The Getaway to the Prey (p85). Their uses are
	// choosing it, where the ability That's Impossible! spends one on a win (p369; F-238, F-300).
	chase("general", "thatsImpossible", 0, "any", 481, {
		requires: [ability({ "that's impossible": "thatsImpossible", "insane stunt": "insaneStunt", "the getaway": "getaway" }, {
			onlyAs: { "the getaway": "prey" },
			onlyIn: { "insane stunt": ["foot", "personal"] },
			spendOn: { "insane stunt": "choice", "the getaway": "choice" }
		})]
	}),
	chase("general", "weave", -4, ["defense", "crisis"], 481, { requires: [lead(6, 9)] }),
	// Attack Run and Close In interleave on their cards too; Table 6.3 gives Attack Run Attack and Lead.
	chase("predator", "attackRun", 0, ["attack", "lead"], 481, { requires: [min("acceleration", 5), min("turning", 4)] }),
	chase("predator", "closeIn", -2, ["pause", "stress"], 481, { requires: [min("turning", 5)] }),
	chase("predator", "cutOff", -12, ["attack", "victory"], 481, { requires: [any(min("acceleration", 7), min("turning", 7))] }),
	chase("predator", "redline", 2, ["lead"], 481, { requires: [min("acceleration", 6)] }),
	chase("predator", "shortcut", -4, ["lead", "room"], 481, { requires: [min("acceleration", 4), min("turning", 6)] }),
	chase("predator", "stalk", -4, ["defense", "stress"], 481, { requires: [any(min("acceleration", 6), min("turning", 3))] }),
	chase("prey", "carefulTiming", -2, ["lead", "pause"], 482, { requires: [min("acceleration", 5)] }),
	chase("prey", "chicken", -4, ["attack", "stress"], 482, { requires: [any(min("acceleration", 3), min("turning", 6))] }),
	// The card says "Acceleration 6+ or Turning 4+"; Table 6.3 says "and".
	chase("prey", "detour", -4, ["lead", "room"], 482, { requires: [min("acceleration", 6), min("turning", 4)] }),
	// The card says "Acceleration 4+ or Turning 5+"; Table 6.3 says "and".
	chase("prey", "doubleBack", 0, ["defense", "lead"], 482, { requires: [min("acceleration", 4), min("turning", 5)] }),
	chase("prey", "longGone", -12, ["defense", "victory"], 482, { requires: [any(min("acceleration", 7), min("turning", 7))] }),
	chase("prey", "outfox", 2, ["lead"], 482, { requires: [min("turning", 6)] }),

	// Brainwashing (Table 6.5, p371).
	brainwash("predator", "chipAway", 0, ["alterMemory", "stress"], 478, { requires: [lead(1, 3)] }),
	brainwash("predator", "falseHope", -4, ["haste", "revelation"], 478, { requires: [min("will", 4)] }),
	// The card lists Lead and Stress; Table 6.5 lists Lead and Shred, the only Strategy that offers the Shred it describes.
	brainwash("predator", "fluster", -2, ["lead", "shred"], 478, { skill: ["senseMotive", "wis"], requires: [min("will", 6)] }),
	brainwash("predator", "mindGames", -4, ["pause", "slip"], 478, { requires: [min("will", 7)] }),
	brainwash("predator", "newTactic", -6, ["crisis", "newApproach"], 478, { requires: [lead(6, 9)] }),
	brainwash("predator", "patience", -2, ["lead", "stress"], 478, { skill: ["resolve", "wis"], requires: [lead(3, 7)] }),
	brainwash("predator", "seedsOfDoubt", 0, ["lead", "splinter"], 478),
	brainwash("predator", "turnTheScrews", -8, ["haste", "lead"], 478, { skill: ["medicine", "wis"], requires: [min("will", 5)] }),
	brainwash("predator", "ultimatum", -12, ["slip", "victory"], 478, { requires: [min("will", 8)] }),
	brainwash("prey", "clingToHope", -2, ["lead", "pause"], 479, { skill: ["networking", "wis"], requires: [min("approachSave", 5)] }),
	brainwash("prey", "concede", 0, ["lead", "revelation"], 479),
	brainwash("prey", "holdFast", -2, ["lead", "pause"], 479, { requires: [min("approachSave", 7)] }),
	brainwash("prey", "lastStand", -6, ["crisis", "newApproach"], 479, { requires: [lead(1, 3)] }),
	brainwash("prey", "misdirect", -4, ["revelation", "twist"], 479, { requires: [min("approachSave", 4)] }),
	brainwash("prey", "neverSurrender", -12, ["haste", "victory"], 479, { requires: [min("approachSave", 8)] }),
	brainwash("prey", "rebel", 0, ["haste", "lead"], 479, { requires: [lead(7, 9)] }),
	brainwash("prey", "stillInTheGame", -8, ["slip", "twist"], 479, { skill: ["bluff", "cha"], requires: [lead(3, 7)] }),
	brainwash("prey", "worrisomeSmile", -4, ["lead", "stress"], 479, { skill: ["manipulate", "wis"], requires: [min("approachSave", 6)] }),

	// Hacking (Table 6.7, p374).
	hack("general", "codeSlinging", 0, ["lead"], 482),
	hack("general", "l337Moves", 2, ["lead", "stress"], 482, { requires: [min("computer", 7)] }),
	hack("general", "masterCracker", 0, "any", 482, { requires: [ability({ "master cracker": "masterCracker" })] }),
	hack("general", "phonePhreak", -4, ["lead", "trace"], 483, { skill: ["electronics", "int"], requires: [{ software: "trace" }] }),
	hack("general", "playThrough", 0, ["elude"], 483),
	hack("general", "shallWePlayAGame", -4, ["pause", "probe"], 483, {
		skill: ["tactics", "wis"], requires: [min("computer", 3), { software: "probe" }]
	}),
	hack("general", "socialEngineering", -4, ["probe", "stress"], 483, { skill: ["bureaucracy", "cha"], requires: [{ software: "probe" }] }),
	hack("predator", "indexSnatch", -6, ["extractFile", "stress"], 483, { requires: [lead(1, 4)] }),
	hack("predator", "insertPacket", -8, ["pause", "seizeControl"], 483, { requires: [lead(1, 3)] }),
	hack("predator", "kernelInterrupt", -8, ["coreCommand", "elude"], 483, { requires: [lead(1, 2)] }),
	hack("predator", "magicBullet", -12, ["trace", "victory"], 483, { requires: [min("computer", 7)] }),
	hack("predator", "trojanFileMarker", -4, ["backDoor", "lead"], 483, { skill: ["falsify", "int"], requires: [min("computer", 4)] }),
	hack("prey", "coreCounterMeasures", -8, ["coreCommand", "pause"], 484, { requires: [lead(1, 2)] }),
	hack("prey", "hardReboot", -12, ["trace", "victory"], 484, { requires: [min("computer", 7)] }),
	hack("prey", "inverseQuery", -6, ["extractFile", "lead"], 484, { requires: [lead(6, 9)] }),
	hack("prey", "securityAlert", -4, ["silhouette", "stress"], 484, { skill: ["security", "int"], requires: [min("security", 4)] }),
	hack("prey", "virusSalvo", -8, ["lead", "seizeControl"], 484, { requires: [lead(7, 9)] }),

	// Infiltration (Table 6.9, p378).
	infiltrate("predator", "afterHours", -4, ["accessPoint", "reconnaissance"], 484, { skill: ["sneak", "dex"], requires: [min("coverIdentity", 3)] }),
	infiltrate("predator", "baldFacedLie", 0, "any", 484, { requires: [ability({ "bald-faced lie": "baldFacedLie" })] }),
	infiltrate("predator", "breakIn", -6, ["raid"], 484, { skill: ["security", "int"], requires: [{ approach: "high" }, lead(1, 3)] }),
	infiltrate("predator", "changeOfPace", -4, ["extraction", "newApproach"], 484, { requires: [lead(7, 9)] }),
	infiltrate("predator", "dataRun", -8, ["accessPoint", "intelligence"], 485, { requires: [min("coverIdentity", 4)] }),
	infiltrate("predator", "haven", -4, ["fade", "pause"], 485, { requires: [min("coverIdentity", 3)] }),
	infiltrate("predator", "murderScheme", -6, ["conspiracy", "showdown"], 485, { requires: [min("coverIdentity", 5)] }),
	infiltrate("predator", "quickPeek", -2, ["extraction", "reconnaissance"], 485, { requires: [lead(4, 6)] }),
	infiltrate("predator", "riskyDeclaration", -8, ["crisis"], 485, {
		skill: ["impress", "cha"], requires: [{ approach: "high" }, min("coverIdentity", 4)]
	}),
	infiltrate("predator", "rottenApples", -2, ["lead", "conspiracy"], 485, { skill: ["manipulate", "cha"], requires: [min("coverIdentity", 6)] }),
	infiltrate("predator", "rushJob", -6, ["lead", "haste"], 485, { requires: [min("coverIdentity", 5)] }),
	infiltrate("predator", "showOfLoyalty", 0, ["lead", "transfer"], 485),
	infiltrate("predator", "stepOut", -4, ["freeTime", "lead"], 485, { requires: [min("coverIdentity", 2)] }),
	infiltrate("prey", "backgroundChecks", -6, ["lead", "shred"], 486, { requires: [min("goals", 3)] }),
	infiltrate("prey", "beforeIKillYou", 0, "any", 486, { requires: [ability({ "big brother": "bigBrother", "global search": "globalSearch" })] }),
	infiltrate("prey", "counterIntelligence", 0, ["lead"], 486),
	infiltrate("prey", "heightenedSecurity", -2, ["haste", "stress"], 486, { requires: [min("goals", 2)] }),
	// Table 6.9 (p378) prints "Lead 1–3**"; ** is its pointer to the organization's Ratings (p389), which a Lead isn't, and
	// the card (p486) prints plain "Lead 1–3". Read as the Lead alone (docs/rules/dramatic-conflicts.md).
	infiltrate("prey", "innerCircleTrial", -8, ["crisis", "stress"], 486, { skill: ["manipulate", "wis"], requires: [lead(1, 3)] }),
	infiltrate("prey", "lockdown", -4, ["lead", "pause"], 486, { skill: ["search", "int"], requires: [min("goals", 4)] }),
	infiltrate("prey", "mantrap", -6, ["crisis", "showdown"], 486, { requires: [lead(7, 9)] }),
	infiltrate("prey", "newProcedures", -8, ["newApproach", "pause"], 486, { requires: [min("goals", 6)] }),
	infiltrate("prey", "restructuring", -6, ["relocate"], 486, { requires: [min("goals", 5)] }),
	infiltrate("prey", "risingQuotas", -2, ["stress"], 487, { requires: [min("goals", 4)] }),
	infiltrate("prey", "runOfTheHouse", -4, ["convert", "revelation"], 487, {
		skill: ["impress", "cha"], requires: [{ approach: "high" }, min("goals", 3)]
	}),
	infiltrate("prey", "securitySweep", -4, ["showdown"], 487, { requires: [lead(4, 6)] }),
	// The card says "Lead 4–6"; Table 6.9 says Organization Goals Rating 5+.
	infiltrate("prey", "showOfStrength", -4, ["convert", "stress"], 487, { skill: ["bluff", "cha"], requires: [min("goals", 5)] }),

	// Interrogation (Table 6.12, p383). A general Strategy sets the round's length only when the Predator picks it.
	interrogate("general", "headFake", -2, ["lead", "slip"], 487, { skill: ["manipulate", "wis"], requires: [cluedWill(6)], time: 30 * MINUTE }),
	interrogate("general", "momentOfCrisis", -6, ["crisis"], 487, { requires: [lead(1, 3)], time: 5 * MINUTE }),
	interrogate("general", "waitingGame", 0, ["pause", "stress"], 487, { time: HOUR }),
	interrogate("general", "wereDoneHere", -12, ["stress", "victory"], 487, { requires: [cluedWill(7)], time: 15 * MINUTE }),
	interrogate("predator", "badCop", 0, ["lead", "stress"], 487, { requires: [cluedWill(4)], time: 15 * MINUTE }),
	interrogate("predator", "goad", -4, ["slip"], 488, { skill: ["investigation", "wis"], time: HOUR }),
	interrogate("predator", "goodCop", -6, ["lead", "charm"], 488, { skill: ["networking", "cha"], requires: [min("will", 5)], time: 30 * MINUTE }),
	interrogate("predator", "worseCop", -8, ["crisis", "stress"], 488, { requires: [cluedWill(8)], time: 5 * MINUTE }),
	interrogate("prey", "theFifth", -8, ["crisis", "pause"], 488, { requires: [min("will", 8)] }),
	interrogate("prey", "imNoRat", -4, ["lead"], 488, { skill: ["networking", "wis"] }),
	interrogate("prey", "nothingToSay", 0, ["lead", "stress"], 488, { requires: [min("will", 4)] }),
	interrogate("prey", "storyTime", -6, ["lead", "charm"], 488, { skill: ["bluff", "cha"], requires: [min("will", 5)] }),

	// Manhunts (Table 6.16, p388).
	hunt("general", "outOfBounds", 0, ["lead", "stress"], 488, { skill: ["survival", "wis"] }),
	hunt("general", "setUp", -4, ["twist"], 488, { requires: [lead(5, 9)] }),
	hunt("general", "takeHim", 0, "any", 489, { requires: [ability({ "master tracker": "masterTracker" })] }),
	hunt("predator", "allPointsBulletin", -4, ["lead", "twist"], 489, {
		requires: [any(min("spendingCash", 4), min("tools", 4))], publicity: 1
	}),
	hunt("predator", "checkpoints", -6, ["chase"], 489, { requires: [any(min("spendingCash", 7), min("tools", 7))], publicity: 1 }),
	hunt("predator", "deskJockey", -4, ["lead", "shred"], 489, { skill: ["analysis", "int"], requires: [lead(1, 4)] }),
	hunt("predator", "dialItBack", -2, ["pause", "publicSupport"], 489),
	hunt("predator", "gotcha", -12, ["profile", "victory"], 489, { requires: [any(min("spendingCash", 6), min("tools", 6))] }),
	hunt("predator", "intenseScrutiny", 0, ["shred", "stress"], 489, { skill: ["search", "int"], publicity: 1 }),
	hunt("predator", "legwork", 2, ["lead"], 489, { publicity: 1 }),
	hunt("predator", "mediaBlitz", -6, ["lead", "publicSupport"], 489, {
		skill: ["impress", "cha"], requires: [any(min("spendingCash", 6), min("tools", 6))], publicity: 1
	}),
	hunt("predator", "mindOfAKiller", -4, ["lead", "profile"], 490, { skill: ["manipulate", "wis"], requires: [lead(1, 5)] }),
	hunt("predator", "surveillance", -4, ["fade", "lead"], 490, { requires: [any(min("spendingCash", 5), min("tools", 5))] }),
	hunt("predator", "theUsualSuspects", -2, ["lead", "slip"], 490, {
		skill: ["intimidate", "str"], requires: [any(min("spendingCash", 3), min("tools", 3))], publicity: 1
	}),
	hunt("prey", "actCasual", 0, ["lead"], 490),
	hunt("prey", "disgrace", -8, ["outcry", "shred"], 490, { requires: [any(min("spendingCash", 5), min("tools", 5))], publicity: 1 }),
	hunt("prey", "goToGround", -2, ["pause", "stress"], 490),
	hunt("prey", "interference", -4, ["lead", "slip"], 490, { requires: [any(min("spendingCash", 4), min("tools", 4))] }),
	hunt("prey", "newFaceNewMan", -6, ["fade", "lead"], 490, { skill: ["falsify", "int"], requires: [lead(6, 9)] }),
	hunt("prey", "noWitnesses", -2, ["confront", "slip"], 490, {
		skill: ["intimidate", "str"], requires: [any(min("spendingCash", 3), min("tools", 3))]
	}),
	hunt("prey", "randomActs", -4, ["fakeOut", "stress"], 491, { skill: ["manipulate", "wis"], requires: [lead(1, 5)], publicity: -1 }),
	hunt("prey", "runForTheBorder", -8, ["chase"], 491, { requires: [any(min("spendingCash", 6), min("tools", 6))] }),
	hunt("prey", "sanitize", -2, ["fade", "pause"], 491, { skill: ["search", "int"] }),
	hunt("prey", "takeItPublic", -8, ["outcry", "twist"], 491, {
		skill: ["impress", "cha"], requires: [any(min("spendingCash", 7), min("tools", 7))]
	}),
	hunt("prey", "withoutATrace", -12, ["pause", "victory"], 491, { requires: [any(min("spendingCash", 7), min("tools", 7))] }),

	// Seduction (Table 6.17, p390). The Predator's Strategy sets the round's length.
	seduce("general", "callMe", 0, ["lead", "pause"], 491, { time: DAY }),
	seduce("general", "loveIsBlind", -4, ["twist"], 491, { requires: [lead(4, 6)], time: HOUR }),
	seduce("general", "showOfGoodFaith", -6, ["favor", "lead"], 491, { requires: [lead(3, 5)], time: 10 * MINUTE, favorTime: true }),
	seduce("predator", "compromisingPosition", -6, ["crisis", "stress"], 491, {
		requires: [any(min("spendingCash", 5), min("image", 4))], time: DAY
	}),
	seduce("predator", "extraIncentive", 0, ["lead"], 492, { requires: [any(min("spendingCash", 4), min("image", 6))], time: 10 * MINUTE }),
	seduce("predator", "hardSell", -4, ["stress", "favor"], 492, { requires: [lead(1, 4)], time: MINUTE, favorTime: true }),
	seduce("predator", "sealTheDeal", -12, ["victory"], 492, { requires: [any(min("spendingCash", 7), min("image", 6))], time: HOUR }),
	seduce("predator", "weHadSomeGoodTimes", -8, ["favor", "halt"], 492, { requires: [lead(6, 9)], time: 4 * HOUR, favorTime: true }),
	seduce("predator", "wineAndDine", -6, ["charm", "lead"], 492, { requires: [any(min("spendingCash", 4), min("image", 3))], time: 2 * HOUR }),
	seduce("prey", "iJustCant", -12, ["victory"], 492, { requires: [any(min("lifestyle", 7), min("history", 6))] }),
	seduce("prey", "inTooDeep", -8, ["stress", "swap"], 492, { requires: [lead(1, 3)] }),
	seduce("prey", "itsNotRight", -6, ["lead", "disappoint"], 492, { requires: [any(min("lifestyle", 4), min("history", 3))] }),
	seduce("prey", "itsNotYouItsMe", -6, ["crisis", "favor"], 492, { requires: [any(min("lifestyle", 4), min("history", 5))], favorTime: true }),
	seduce("prey", "peopleWillTalk", 0, ["lead"], 493, { requires: [any(min("lifestyle", 6), min("history", 4))] }),
	seduce("prey", "tellMeMore", -4, ["stress", "favor"], 493, { requires: [lead(6, 9)], favorTime: true })
]);

/**
 * A conflict's Strategies.
 * @param {string} conflict
 * @returns {object[]}
 */
export function strategiesFor(conflict) {
	return STRATEGIES.filter((strategy) => strategy.conflict === conflict);
}

/**
 * One Strategy.
 * @param {string} conflict
 * @param {string} key
 * @returns {object|null}
 */
export function findStrategy(conflict, key) {
	return STRATEGIES.find((strategy) => strategy.conflict === conflict && strategy.key === key) ?? null;
}
