/**
 * A computer's core commands (p376): what its legitimate users do without a Computers check, and what a hacker who
 * owns the system does at will. Pure functions with no Foundry dependency. Page numbers are PDF page indexes
 * (printed page + 2).
 *
 * Who may use which:
 * - the computer's owner, a legitimate user, at will;
 * - an invader who won a hack against it, with no limits (p375–376);
 * - a hack's Core Command Advantage, 1 command a pick, never a purge, a power down or a lock-out (p375);
 * - a hack's Seize Control Advantage, which runs or stops 1 program a pick, from the winner's computer or the target's,
 *   or takes 1 of the target's devices until Step 2 of the next round (p375; M159);
 * - a failed Probe check, which lets its winner run any 1 command at once (p375).
 */
import { DC_TABLES } from "./dc-tables.js";
import { complexityOf } from "./repair.js";

/**
 * Every core command (p376), with how long it takes:
 * - "full" or "half": 1 full or half action;
 * - "transfer": full rounds by the file's or program's Complexity DC (transferRounds);
 * - "purge": minutes by the foreign programs (purgeMinutes);
 * - "falsify", "research" or "device": as the Falsify/Forgery check, Table 2.33's Research time or the device's use.
 *
 * `data` marks the commands this system carries out on the computer item; the GC plays the rest. `lockOut` marks
 * those a Core Command Advantage may not use: a system purge, a power down, or a network change that locks another user
 * out. Authorize/Restrict User may still authorize under it; only restricting is barred (lockModesFor; M159).
 */
export const CORE_COMMANDS = Object.freeze({
	alterRecords: { time: "falsify", data: true, lockOut: false },
	authorizeUser: { time: "full", data: true, lockOut: false },
	changeNetwork: { time: "full", data: false, lockOut: true },
	deleteProgram: { time: "full", data: true, lockOut: false },
	executeProgram: { time: "full", data: true, lockOut: false },
	extractFile: { time: "transfer", data: true, lockOut: false },
	purge: { time: "purge", data: true, lockOut: true },
	powerDown: { time: "full", data: true, lockOut: true },
	searchSystem: { time: "research", data: true, lockOut: false },
	uploadProgram: { time: "transfer", data: true, lockOut: false },
	usePeripheral: { time: "device", data: true, lockOut: false },
	viewFile: { time: "half", data: true, lockOut: false }
});

/** The core commands a computer's owner runs beyond cleaning and powering it, as any legitimate user may (p376; M124). */
export const OWNER_EXTRAS = Object.freeze(["viewFile", "searchSystem", "usePeripheral", "alterRecords", "authorizeUser"]);

/**
 * View File's reading pace (p376; M124): 1 page a round, and 1 more for each point of the lower of Intelligence and
 * Wisdom above 10. Int 15 and Wis 12 read 3.
 * @param {number} int
 * @param {number} wis
 * @returns {number}
 */
export const pagesPerRound = (int, wis) => 1 + Math.max(0, Math.min(Number(int) || 0, Number(wis) || 0) - 10);

/** Use Peripheral: a skill check made remotely through the computer's device is at −4 (p376). */
export const REMOTE_PENALTY = -4;

/** Search System's time (p376), as Table 2.33 gives a Research check's for a computer of each scope (p139). */
export const SEARCH_TIMES = Object.freeze({
	personalComputer: Object.freeze({ formula: "1d6", times: 1, unit: "minute" }),
	businessNetwork: Object.freeze({ formula: "2d6", times: 1, unit: "minute" }),
	governmentNetwork: Object.freeze({ formula: "1d6", times: 10, unit: "minute" }),
	internet: Object.freeze({ formula: "2d6", times: 10, unit: "minute" })
});

/**
 * Whether a user Restrict User has locked out may use a computer's core commands (p376; M124).
 * @param {string[]|undefined} lockedOut The locked-out users' actors, by UUID.
 * @param {string} uuid The user's actor.
 * @returns {boolean}
 */
export const lockedOutOf = (lockedOut, uuid) => Boolean(uuid) && (lockedOut ?? []).includes(uuid);

/** Seize Control's stopping a program (p375), which isn't one of the core commands but is played beside them. */
export const STOP_PROGRAM = "stopProgram";

/** Seize Control's taking 1 device the target computer controls, until Step 2 of the next round (p375; M159). */
export const SEIZE_DEVICE = "seizeDevice";

/** Authorize/Restrict User's two ways (p376). */
const LOCK_MODES = Object.freeze(["restrict", "authorize"]);

/**
 * The ways Authorize/Restrict User may be run (p375–376; M159): a Core Command Advantage may grant access but never lock
 * another user out; anyone else may do both.
 * @param {string} grant
 * @returns {string[]}
 */
export const lockModesFor = (grant) => (grant === "advantage" ? ["authorize"] : [...LOCK_MODES]);

/**
 * How broad a Search System is, as Table 2.33's Desired Information rows scale its time (p376, p139; M159), by row:
 * the multiplier on the source's time.
 */
export const SEARCH_TOPICS = Object.freeze(Object.fromEntries(DC_TABLES.research.groups.find((group) => group.key === "information").rows
	.map((row) => [row.key, row.timeFactor ?? 1])));

/**
 * The minutes a Search System takes (p376, p139; M159): the source's dice times its multiplier, times the topic's,
 * rounded down.
 * @param {number} rolled The source's dice, as rolled.
 * @param {string} scope A key of SEARCH_TIMES.
 * @param {string} [topic="focused"] A key of SEARCH_TOPICS.
 * @returns {number}
 */
export function searchMinutes(rolled, scope, topic = "focused") {
	const time = SEARCH_TIMES[scope];
	if (!time) return 0;
	return Math.floor(Math.max(0, Number(rolled) || 0) * time.times * (SEARCH_TOPICS[topic] ?? 1));
}

/** Powering a computer back up (p376), which only its owner does. */
export const POWER_UP = "powerUp";

/** The grants a hack's round gives its winner, spent from the conflict (module/actions/conflict.js). */
export const ROUND_GRANTS = Object.freeze(["advantage", "seize", "probe"]);

/**
 * The commands this system carries out that a user may run on a computer, by how they came by them.
 * @param {"owner"|"control"|"advantage"|"seize"|"probe"} grant
 * @returns {string[]}
 */
export function commandsFor(grant) {
	const data = Object.keys(CORE_COMMANDS).filter((key) => CORE_COMMANDS[key].data);
	switch (grant) {
		// The owner's own programs are run and stopped from their items, and an upload is a program put on the
		// computer from elsewhere, so the owner's commands here are the ones that clean or shut it.
		// and, as any legitimate user, views, searches, works peripherals, alters records and authorizes users (M124).
		case "owner": return ["deleteProgram", "purge", "powerDown", ...OWNER_EXTRAS];
		// A failed Probe's command isn't limited as the Advantage's is (p375).
		case "control":
		case "probe": return data;
		// Never a purge, a power down or a lock-out (p375).
		case "advantage": return data.filter((key) => !CORE_COMMANDS[key].lockOut);
		// Seize Control runs or stops 1 program, or takes 1 device (p375; M159).
		case "seize": return ["executeProgram", STOP_PROGRAM, SEIZE_DEVICE];
		default: return [];
	}
}

/**
 * The commands to offer a user on a computer as it stands: a computer that's off runs none until its owner powers it
 * up (p376), and a command with no program to act on isn't offered. A program resident in the system is one uploaded
 * to it or one its owner holds and isn't running (`stored`); Seize Control may also run one from the winner's own
 * computer (`winner`, p375; M159).
 * @param {string} grant
 * @param {{poweredDown: boolean, foreign: {running: boolean}[], programs: object[], stored?: object[], winner?: object[]}} state
 *   What the computer holds: whether it's powered down, its uploaded programs, its owner's programs running on it, its
 *   owner's idle ones, and for Seize Control the winner's own.
 * @returns {string[]}
 */
export function offeredCommands(grant, state) {
	if (state.poweredDown) return grant === "owner" ? [POWER_UP] : [];
	return commandsFor(grant).filter((key) => {
		if (key === "executeProgram") {
			return state.foreign.some((entry) => !entry.running) || (state.stored?.length ?? 0) > 0 || (grant === "seize" && (state.winner?.length ?? 0) > 0);
		}
		if (key === STOP_PROGRAM) return state.foreign.some((entry) => entry.running) || state.programs.length > 0;
		if (key === "deleteProgram") return state.foreign.length > 0 || (grant !== "owner" && state.programs.length > 0);
		return true;
	});
}

/**
 * The full rounds an Extract File or Upload Program takes (p376): the Complexity DC over the lower Power Rating of
 * the two computers, rounded down, at least 1.
 * @param {number} dc The file's or program's Complexity DC.
 * @param {number[]} powers The two computers' Power Ratings.
 * @returns {number}
 */
export function transferRounds(dc, powers) {
	const rated = (powers ?? []).map(Number).filter(Number.isFinite);
	const lowest = Math.max(1, rated.length ? Math.min(...rated) : 1);
	return Math.max(1, Math.floor((Number(dc) || 0) / lowest));
}

/** The Complexity DCs the GC picks from for a file or program with none (p376). */
export const COMPLEXITY_DC_RANGE = Object.freeze({ min: 10, max: 60 });

/**
 * A program's Complexity DC from its Complexity column, the highest DC printed there ("10 or 15/+0" is 15), each read
 * as an item's Complexity is (module/rules/repair.js complexityOf, so "13+(2×TL)" reads the Threat Level), held to
 * 10–60 (p376). Null when it prints none, for the GC to set.
 * @param {string} complexity
 * @param {number} [threatLevel=1]
 * @returns {number|null}
 */
export function programDc(complexity, threatLevel = 1) {
	const text = String(complexity ?? "");
	const slash = text.lastIndexOf("/");
	const dcs = (slash < 0 ? text : text.slice(0, slash)).split(/\s+or\s+/i)
		.map((choice) => complexityOf(choice, threatLevel).dc).filter((dc) => dc !== null);
	if (!dcs.length) return null;
	return Math.min(COMPLEXITY_DC_RANGE.max, Math.max(COMPLEXITY_DC_RANGE.min, Math.max(...dcs)));
}

/**
 * The minutes an Initiate System Purge takes (p376): 1, and 1 more for each foreign program on the system whose Power
 * Rating is higher than the system's.
 * @param {number} systemPower
 * @param {number[]} foreignPowers
 * @returns {number}
 */
export function purgeMinutes(systemPower, foreignPowers) {
	const power = Number(systemPower) || 0;
	return 1 + (foreignPowers ?? []).filter((value) => Number(value) > power).length;
}

/**
 * The Power Rating of a terminal an invader hacks from, by the system's (p374): 2 less, at least 1.
 * @param {number} systemPower
 * @returns {number}
 */
export const terminalPower = (systemPower) => Math.max(1, Math.trunc(Number(systemPower) || 0) - 2);

/**
 * A foreign program as it sits on a computer it was uploaded to (p376): what it is, its Power Rating, who put it
 * there, whether it's running, and whether it ever ran.
 * @param {{name: string, power: number, kind?: string|null}} program
 * @param {string} by The uploader's UUID.
 * @returns {{name: string, power: number, kind: string, by: string, running: boolean, ran: boolean}}
 */
export const foreignProgram = ({ name, power, kind }, by) => ({
	name: String(name ?? ""), power: Math.max(0, Math.trunc(Number(power) || 0)), kind: kind ?? "", by: by ?? "", running: false, ran: false
});

/**
 * Everything a purge takes off a computer (p376): the foreign programs, the viruses (foreign programming too), and the
 * back doors left in it. An uploaded Virus that was run is one program, though it's listed both among the foreign
 * programs and among the viruses it set off, so each foreign Virus that ran (or runs), stopped or not, takes one
 * infection of its name and Power out of the count: the infection stays when it stops or the computer powers down (p279).
 * @param {{foreign?: object[], viruses?: object[], power?: number}} computer
 * @returns {{minutes: number, foreign: number, viruses: number, restored: number}} Its time, what's removed (the
 *   viruses not already counted among the foreign programs), and the Power Rating the viruses had taken that comes back.
 */
export function purgeOutcome({ foreign = [], viruses = [], power = 0 }) {
	const running = foreign.filter((entry) => entry.kind === "virus" && (entry.running || entry.ran));
	const others = viruses.filter((entry) => {
		const at = running.findIndex((each) => each.name === entry.name && (each.power ?? 0) === (entry.power ?? 0));
		if (at < 0) return true;
		running.splice(at, 1);
		return false;
	});
	const powers = [...foreign.map((entry) => entry.power ?? 0), ...others.map((entry) => entry.power ?? 0)];
	return {
		minutes: purgeMinutes(power, powers),
		foreign: foreign.length,
		viruses: others.length,
		restored: viruses.reduce((sum, entry) => sum + (entry.lost ?? 0), 0)
	};
}

