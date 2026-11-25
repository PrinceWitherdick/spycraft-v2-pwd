/**
 * Escaping detection (p120–122, p161–165): a Blend/Stealth or Sneak/Hide
 * check against each observer's Notice/Awareness, or Search/Perception when
 * they're looking, with Table 2.25's modifiers; and Sleight of Hand/Conceal
 * Action and the two Stash Item checks against the same, with Table 2.43's.
 * Each row gives the covert character's modifier and error range and the
 * observer's, as the book's "covert/observer" pairs do. The tables have the
 * Chapter 2 DC tables' shape (module/rules/dc-tables.js), and readTable reads
 * them. Pure functions with no Foundry dependency. Page numbers are PDF page
 * indexes (printed page + 2).
 */

import { succeeded } from "./check-card.js";
import { SIZE_MODIFIERS } from "./combat.js";
import { readTable } from "./dc-tables.js";
import { SIZE_ORDER } from "./gear-codes.js";
import { stashFound } from "./hiding.js";

/** The observer's two checks: Notice/Awareness when not looking, Search/Perception when looking (p120). */
export const OBSERVER_CHECKS = Object.freeze({ notice: "notice.awareness", search: "search.perception" });

/**
 * The covert checks, by "skill.check": which table they read, and whether that table's modifiers go to the
 * result cap rather than the result, as Hide's do (p163). `character` checks hide a person and grant hidden
 * (p342); the others hide an action or an item.
 */
export const COVERT_CHECKS = Object.freeze({
	"blend.stealth": { character: true, barrable: true, page: 120 },
	"sneak.hide": { character: true, barrable: true, toCap: true, page: 163 },
	"sleightOfHand.concealAction": { action: true, page: 161 },
	"sleightOfHand.stashItemPerson": { item: true, page: 162 },
	"sneak.stashItemScenery": { item: true, page: 163 }
});

/** The covert checks whose error fails them with a result of 0: Conceal Action's action, and a stash (p161–164; M116). */
export const ERRED_TO_ZERO = Object.freeze(["sleightOfHand.concealAction", "sleightOfHand.stashItemPerson", "sneak.stashItemScenery"]);

/**
 * A covert check's result as an observer meets it (p161–164; M116): an error with Conceal Action or Stash Item fails at
 * a result of 0, and so does its critical failure, which adds to the error.
 * @param {string} key The covert check's "skill.check".
 * @param {number} result Its card's result.
 * @param {string|null} tier
 * @returns {number}
 */
export const covertResult = (key, result, tier) => (ERRED_TO_ZERO.includes(key) && ["error", "criticalFailure"].includes(tier) ? 0 : result);

/**
 * Who a hidden character is still hidden from once an observer who spotted them has told others where they are, as a
 * free action (p120, p163; M116): everyone told is left out.
 * @param {string[]} from The UUIDs the character is hidden from.
 * @param {Iterable<string>} told The UUIDs of those told.
 * @returns {string[]}
 */
export function pointedOut(from, told) {
	const gone = new Set(told);
	return (from ?? []).filter((uuid) => !gone.has(uuid));
}

/** The Stealth and Hide checks whose threats, errors and critical failures follow the character through the scene (p122, p163). */
export const BARRABLE_CHECKS = Object.freeze(Object.keys(COVERT_CHECKS).filter((key) => COVERT_CHECKS[key].barrable));

/**
 * A row as the DC tables write one (module/rules/dc-tables.js), from the book's pairs: the covert character's
 * [check modifier, error range increase] are its `modifier` and `error`, the observer's its `observerModifier` and
 * `observerError`. Its `auto` is "failure" when the observer finds the covert character without a check (**),
 * "success" when nobody can (††). `per` rows count once for each unit.
 * @param {string} key
 * @param {[number, number]|null} covert
 * @param {[number, number]|null} observer
 * @param {object} [extra]
 * @returns {import("./dc-tables.js").DcTableRow}
 */
const row = (key, covert, observer, extra = {}) => ({
	key,
	...(covert ? { modifier: covert[0], error: covert[1] } : {}),
	...(observer ? { observerModifier: observer[0], observerError: observer[1] } : {}),
	...extra
});

/** How a reading's `auto` settles a sighting: the observer detects the covert character, or they escape. */
const SETTLED = Object.freeze({ failure: "detect", success: "escape" });

/** The covert checks that read a table, as a DC table lists its checks. */
const checksOf = (kind) => Object.keys(COVERT_CHECKS).filter((key) => (kind === "character") === Boolean(COVERT_CHECKS[key].character));

/** The scenery rows both tables share (Tables 2.25 and 2.43), apart from the line of sight and the walls. */
const TERRAIN = Object.freeze([
	row("obscuring", null, [-6, 2]),
	row("cluttered", null, [-4, 1]),
	row("sparse", [-4, 1], null),
	row("barren", [-8, 3], null)
]);
const SOUND = Object.freeze([row("quiet", null, [-2, 0]), row("loud", [-2, 0], null)]);
const BACKDROP = Object.freeze([row("blends", null, [-2, 0]), row("clashes", [-2, 0], null)]);
const DISTRACTION = Object.freeze([
	row("minor", null, [-2, 0]),
	row("moderate", null, [-4, 1]),
	row("major", null, [-8, 3])
]);

/**
 * Table 2.25: Character Detection (p121). Each group is one choice, apart from the actions, which add up. The
 * rows for which check each side makes are worked out from the checks (modeRow), and the covert character's Size
 * from their Size (Table 5.13), so neither is picked here.
 */
export const CHARACTER_DETECTION = Object.freeze({
	key: "characterDetection",
	table: "2.25",
	page: 121,
	checks: checksOf("character"),
	opposed: true,
	groups: Object.freeze([
		{
			key: "actions", pick: "many", rows: [
				// A whisper changes nothing, but a suppressed shot with subsonic rounds counts as one (p121, p321; M119).
				row("whisper", null, null),
				row("voice", [-4, 1], null),
				row("scream", [-8, 3], null),
				row("hurled", [-4, 1], null),
				row("gunFar", [-6, 2], null),
				row("gunMid", [-8, 3], null),
				row("gunNear", [-10, 4], null),
				row("gunClose", null, null, { auto: "failure" }),
				row("autofire", [-8, 3], null)
			]
		},
		{
			key: "movement", pick: "one", rows: [
				row("halfSpeed", null, null),
				row("fullSpeed", [-4, 1], null),
				row("running", [-8, 3], null),
				row("balanceStill", [-2, 0], null),
				row("balancing", [-4, 1], null),
				row("climbSlow", [-4, 1], null),
				row("climbFast", [-8, 3], null),
				row("swimSlow", [-4, 1], null),
				row("swimFast", [-4, 1], null),
				row("water", [-6, 2], null)
			]
		},
		{ key: "distraction", pick: "one", rows: DISTRACTION },
		{ key: "terrain", pick: "one", rows: TERRAIN },
		{ key: "sound", pick: "one", rows: SOUND },
		{ key: "backdrop", pick: "one", rows: BACKDROP },
		{
			key: "sightline", pick: "one", rows: [
				row("noSight", null, [-6, 2]),
				row("wall1", null, [-4, 1]),
				row("wall6", null, [-6, 2]),
				row("wall11", null, [-8, 3]),
				row("wall24", null, [-10, 4]),
				row("wallThick", null, null, { auto: "success" })
			]
		},
		{
			// The covert character blinded and deafened who leaves their square takes -12/+4 instead (∆).
			key: "covertSenses", pick: "one", rows: [
				row("blindOrDeaf", [-4, 1], null),
				row("blindAndDeaf", [-6, 2], null, { instead: { moving: { modifier: -12, error: 4 } } })
			]
		},
		{
			key: "observerSenses", pick: "one", rows: [
				row("blindOrDeaf", null, [-6, 2]),
				row("blindAndDeaf", null, null, { auto: "success" })
			]
		},
		{
			key: "team", pick: "one", rows: [
				row("alone", null, null),
				row("pair", [-2, 0], null),
				row("group", [-4, 1], null)
			]
		}
	])
});

/**
 * Table 2.43: Action/Item Detection (p162). The action's time counts only for a concealed action, and the item's
 * Size (Table 5.13) only for a stashed one, which the actions work out.
 */
export const ITEM_DETECTION = Object.freeze({
	key: "itemDetection",
	table: "2.43",
	page: 162,
	checks: checksOf("item"),
	opposed: true,
	groups: Object.freeze([
		{
			key: "action", pick: "one", onlyAction: true, rows: [
				row("free", null, [-4, 1]),
				row("half", null, null),
				row("full", [-4, 1], null),
				row("minute", [-6, 2], null),
				row("minutes", [-8, 3], null),
				row("longer", [-10, 4], null)
			]
		},
		{ key: "terrain", pick: "one", rows: TERRAIN },
		{ key: "sound", pick: "one", rows: SOUND },
		{ key: "backdrop", pick: "one", rows: BACKDROP },
		{
			key: "sightline", pick: "one", rows: [
				row("noSight", null, [-10, 2]),
				row("wall1", null, [-4, 1]),
				row("wall6", null, [-6, 2]),
				row("wall11", null, [-8, 3]),
				row("wall24", null, [-10, 4]),
				row("wallThick", null, null, { auto: "success" })
			]
		},
		{ key: "distance", pick: "count", rows: [row("per30", null, [-2, 0], { per: true })] },
		{
			// The book prints "+/–2" for a deafened observer; the observer's side is the only one that makes sense.
			key: "observerSenses", pick: "one", rows: [
				row("deaf", null, [-2, 0]),
				row("blind", null, [-6, 2]),
				row("blindAndDeaf", null, null, { auto: "success" })
			]
		},
		{ key: "distraction", pick: "one", rows: DISTRACTION }
	])
});

/**
 * The table a covert check reads.
 * @param {string} key "skill.check".
 * @returns {typeof CHARACTER_DETECTION|null}
 */
export function detectionTable(key) {
	const covert = COVERT_CHECKS[key];
	if (!covert) return null;
	return covert.character ? CHARACTER_DETECTION : ITEM_DETECTION;
}

/**
 * The groups of a covert check's table it may pick from: a concealed action's time only for Conceal Action.
 * @param {string} key
 * @returns {object[]}
 */
export function detectionGroups(key) {
	const table = detectionTable(key);
	if (!table) return [];
	return table.groups.filter((group) => !group.onlyAction || COVERT_CHECKS[key].action);
}

/**
 * Table 2.25's first two rows: passive Stealth against a looking observer is -4/+1 for the covert character, and
 * active Hide against one who isn't looking is -4/+1 for the observer (p121).
 * @param {string} covertKey "skill.check".
 * @param {"notice"|"search"} observer
 * @returns {{covert: [number, number], observer: [number, number]}|null}
 */
export function modeRow(covertKey, observer) {
	if (covertKey === "blend.stealth" && observer === "search") return { covert: [-4, 1], observer: [0, 0] };
	if (covertKey === "sneak.hide" && observer === "notice") return { covert: [0, 0], observer: [-4, 1] };
	return null;
}

/**
 * The Size modifier to hiding (Table 5.13, p351): a person's own Size with Stealth and Hide, an item's when
 * stashing it.
 * @param {string} [size="M"]
 * @returns {number}
 */
export const sizeHideModifier = (size = "M") => SIZE_MODIFIERS[size]?.hide ?? 0;

/**
 * Read the rows picked from a covert check's table, as readTable reads a DC table: the covert character's
 * `modifier` and `error`, the observer's `observer` modifier and error, and `auto` when a row settles the sighting
 * without a check (a detecting row wins over an escaping one: a gunshot within 50 ft. is heard through any wall).
 * @param {string} covertKey "skill.check".
 * @param {import("./dc-tables.js").TablePick[]} picks
 * @param {object} [options]
 * @param {boolean} [options.moving=false] The covert character leaves their square (Table 2.25's ∆).
 * @param {import("./dc-tables.js").RowChange[]} [options.changes] The covert character's feats' changes to the rows
 *   (the `tableRows` effect, p197): Table 2.25 is "characterDetection", Table 2.43 "itemDetection".
 * @returns {import("./dc-tables.js").TableReading|null} Null for a check that isn't covert.
 */
export function readDetection(covertKey, picks, { moving = false, changes = [] } = {}) {
	const table = detectionTable(covertKey);
	if (!table) return null;
	return readTable({ ...table, groups: detectionGroups(covertKey) }, picks, { circumstances: moving ? ["moving"] : [], changes });
}

/**
 * The Size an item stashed on a character counts as, so many categories smaller (Concealed Carry, p195), never below
 * the smallest.
 * @param {string} size
 * @param {number} steps
 * @returns {string}
 */
export function stashedSize(size, steps) {
	const index = SIZE_ORDER.indexOf(size);
	if (index < 0 || !(steps > 0)) return size;
	return SIZE_ORDER[Math.max(0, index - Math.trunc(steps))];
}

/**
 * How many Size categories smaller than the character an item must be (p161–162; M141): one stashed on a person at
 * least 1 smaller than that person, one a Conceal Action involves at least 2 smaller than the one acting.
 */
export const STASH_STEPS = Object.freeze({ "sleightOfHand.stashItemPerson": 1, "sleightOfHand.concealAction": 2 });

/**
 * Whether an item is small enough for a stash on a person or a Conceal Action (p161–162; M141): at least `steps` Size
 * categories smaller than the character, by its real Size. Concealed Carry's smaller Size counts only when someone
 * frisks its owner (p195), not here.
 * @param {string} itemSize
 * @param {string} carrierSize
 * @param {number} steps
 * @returns {boolean}
 */
export function stashFits(itemSize, carrierSize, steps) {
	const item = SIZE_ORDER.indexOf(itemSize);
	const carrier = SIZE_ORDER.indexOf(carrierSize || "M");
	if (item < 0 || carrier < 0) return false;
	return item <= carrier - Math.max(0, Math.trunc(steps) || 0);
}

/**
 * The Sizes of item that fit a stash or Conceal Action (stashFits), smallest first.
 * @param {string} carrierSize
 * @param {number} steps
 * @returns {string[]}
 */
export const stashSizes = (carrierSize, steps) => SIZE_ORDER.filter((size) => stashFits(size, carrierSize, steps));

/**
 * How a detection reading settles the sighting without a check, if it does. A shooter who fired tracers this round is
 * found by every Notice or Search check made to locate them (p323; M119), whatever the table says.
 * @param {import("./dc-tables.js").TableReading|null} reading As readDetection gives it.
 * @param {object} [options]
 * @param {boolean} [options.revealed=false] The covert character has the revealedShooter status.
 * @returns {"detect"|"escape"|null}
 */
export const detectionAuto = (reading, { revealed = false } = {}) => (revealed ? "detect" : SETTLED[reading?.auto] ?? null);

/* -------------------------------------------- */
/*  How loud a shot is (M119)                    */
/* -------------------------------------------- */

/** Table 2.25's gunfire rows by the distance to the observer, nearest first (p121): within 50 ft. a shot is heard outright. */
const GUNFIRE_BANDS = Object.freeze([
	{ feet: 50, row: "gunClose" },
	{ feet: 500, row: "gunNear" },
	{ feet: 1000, row: "gunMid" },
	{ feet: 2500, row: "gunFar" }
]);

/**
 * The Table 2.25 action row a covert character's shot this round counts as (p121, p321): a fitted suppressor makes it
 * as loud as speaking in a normal voice, or a whisper with subsonic rounds; subsonic rounds alone are a scream; any
 * other shot is a gunshot at the observer's distance. Beyond 2,500 ft. a shot adds no row.
 * @param {object} shot
 * @param {boolean} [shot.suppressed=false] Fired through a suppressor upgrade.
 * @param {boolean} [shot.subsonic=false]   Subsonic rounds (module/rules/weapon-quirks.js subsonicRound).
 * @param {number} [shot.feet]              The distance to the nearest observer; unknown counts as within 50 ft.
 * @returns {string|null} A key of the actions group, or null.
 */
export function gunfireRow({ suppressed = false, subsonic = false, feet } = {}) {
	if (suppressed) return subsonic ? "whisper" : "voice";
	if (subsonic) return "scream";
	const distance = Number.isFinite(Number(feet)) && feet !== null ? Number(feet) : 0;
	return GUNFIRE_BANDS.find((band) => distance <= band.feet)?.row ?? null;
}

/**
 * The Table 2.25 rows a covert character's shots this round add (p121): each shot's gunfire row, the loudest of them
 * only, and autofire's when a shot was a burst, Autofire or Strafe.
 * @param {{suppressed?: boolean, subsonic?: boolean, burst?: boolean}[]} shots
 * @param {number} [feet] The distance to the nearest observer.
 * @returns {{group: string, row: string}[]}
 */
export function gunfirePicks(shots, feet) {
	const order = ["gunClose", "gunNear", "gunMid", "gunFar", "scream", "voice", "whisper"];
	const rows = (shots ?? []).map((shot) => gunfireRow({ ...shot, feet })).filter(Boolean).sort((a, b) => order.indexOf(a) - order.indexOf(b));
	const picks = rows.length ? [{ group: "actions", row: rows[0] }] : [];
	if ((shots ?? []).some((shot) => shot.burst)) picks.push({ group: "actions", row: "autofire" });
	return picks;
}

/**
 * Whether the covert character (or their action or item) escapes one observer (p120, p161–163): their result must
 * be higher than the observer's. A tie or worse means the observer notices.
 * @param {number} covertResult
 * @param {number|null} observerResult Null when the table settled it without a check.
 * @param {"detect"|"escape"|null} [auto]
 * @returns {boolean}
 */
export function escapesNotice(covertResult, observerResult, auto = null) {
	if (auto === "detect") return false;
	if (auto === "escape") return true;
	return covertResult > (observerResult ?? -Infinity);
}

/**
 * How long a stationary character's run of successful Stealth or Hide checks keeps them hidden (p122, p163): 1
 * minute for the first, each further one twice the last.
 * @param {number} streak Successful checks in a row, this one included.
 * @returns {number} Minutes.
 */
export function stationaryMinutes(streak) {
	return streak >= 1 ? 2 ** (Math.trunc(streak) - 1) : 0;
}

/**
 * The run of successful Stealth and Hide checks that ends a scene's results (p122, p163): a failure starts it over.
 * @param {(string|null)[]} tiers This scene's Stealth and Hide results, oldest first.
 * @returns {number}
 */
export function successStreak(tiers) {
	let streak = 0;
	for (const tier of tiers) {
		if (!tier) continue;
		streak = succeeded(tier) ? streak + 1 : 0;
	}
	return streak;
}

/**
 * What one Notice or Search result finds among the items stashed on someone (p162): each stashed item's result is
 * compared in turn, lowest first, and the item escapes only when its result exceeds the search's. An item hidden by
 * Stash It or Wired for Sound escapes unless the search also threatens (p41, p50; module/rules/hiding.js).
 * @param {{name: string, result: number, threatOnly?: boolean}[]} items
 * @param {number} result
 * @param {object} [options]
 * @param {boolean} [options.threat=false] The search threatened, or scored a critical success.
 * @returns {{found: object[], missed: object[]}}
 */
export function stashFinds(items, result, { threat = false } = {}) {
	const sorted = [...(items ?? [])].sort((a, b) => a.result - b.result);
	return { found: sorted.filter((item) => stashFound(item, result, threat)), missed: sorted.filter((item) => !stashFound(item, result, threat)) };
}

/** The area Stealth counts heads in, in feet a side, and the people from which it's Charisma's (p120; M148). */
export const STEALTH_AREA = Object.freeze({ feet: 30, crowded: 10 });

/**
 * Stealth's key attribute (p120; M148): Dexterity in a 30-ft. square holding fewer than 10 people, Charisma in a more
 * crowded one. Mingling Basics lets Dexterity always serve (p197).
 * @param {number} people Everyone in the area, the character included.
 * @param {{alwaysDex?: boolean}} [options]
 * @returns {string[]} The attributes the check may use.
 */
export function stealthAttributes(people, { alwaysDex = false } = {}) {
	if ((Math.trunc(Number(people)) || 0) < STEALTH_AREA.crowded) return ["dex"];
	return alwaysDex ? ["cha", "dex"] : ["cha"];
}
