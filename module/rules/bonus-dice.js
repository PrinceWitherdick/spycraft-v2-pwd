/**
 * M85: action dice that come and go. Pure functions with no Foundry dependency; the Foundry side is
 * module/actions/bonus-dice.js. Page numbers are PDF pages (printed page + 2).
 *
 * An agent's pool (`system.actionDice.value`) holds dice of one size. Two lists ride beside it:
 * - `fleeting`: how many of the pool's dice go at a fight's or a scene's end (Hot-Blooded, p73; Adrenaline Junkie,
 *   p83). They're the pool's own dice, so they're spent first, and only what's left of them is lost.
 * - `extra`: dice of another size, held apart from the pool (Bait and Switch's d4, p70; Fortune's Fool's trade, p191;
 *   Improved Fortune's die of the Pointman's size, p43). Each entry says how long it lasts.
 */

import { DIE_STEPS } from "./action-dice.js";
import { stepDie } from "./campaign-qualities.js";
import { TEAM_DICE_MAX } from "./gear-feats.js";

/** How long a bonus die lasts, shortest first: a fight ends before its scene, and a scene before its session. */
export const LASTS = Object.freeze(["combat", "scene", "session"]);

/** The most a character's starting dice may rise through Improved Fortune, however many Pointmen (p43). */
export const FORTUNE_MAX = TEAM_DICE_MAX;

/** The die Fortune Favors the Bold gives in place of one past a d12, and how many of them (p191). */
export const PAST_D12 = Object.freeze({ die: 6, count: 2 });

/** The skills whose successful check aimed at a Con Artist gives them Bait and Switch's die (p70). */
export const BAIT_SKILLS = Object.freeze(["investigation", "senseMotive"]);

/** Bait and Switch's die (p70). */
export const BAIT_DIE = 4;

/**
 * A die stepped up some sizes, and what a gain of one die becomes: Fortune Favors the Bold steps each gained die up
 * once, and one that would pass a d12 becomes 2 d6 instead (p191). Other steps (the spirited campaign quality, p410)
 * stop at a d12.
 * @param {number} die       The die before any steps.
 * @param {number} steps     Every step, Fortune Favors the Bold's included.
 * @param {number} [bold=0]  The steps that are Fortune Favors the Bold's.
 * @returns {{die: number, perGain: number}} The die gained, and how many of it each die gained gives.
 */
export function steppedDie(die, steps, bold = 0) {
	const index = DIE_STEPS.indexOf(die);
	const up = Math.max(0, steps);
	if (index >= 0 && index + up > DIE_STEPS.length - 1 && bold > 0) return { die: PAST_D12.die, perGain: PAST_D12.count };
	return { die: stepDie(die, up), perGain: 1 };
}

/**
 * @param {unknown} lasts
 * @returns {number} Its place in LASTS, or the session's for anything else.
 */
const lastsIndex = (lasts) => {
	const index = LASTS.indexOf(lasts);
	return index < 0 ? LASTS.length - 1 : index;
};

/**
 * @param {string} ending A span's end.
 * @returns {(entry: {lasts: string}) => boolean} Whether an entry goes at it.
 */
const goesAt = (ending) => (entry) => lastsIndex(entry.lasts) <= lastsIndex(ending);

/**
 * @param {{count: number}[]} entries
 * @returns {number} The dice they hold.
 */
export const diceIn = (entries) => (entries ?? []).reduce((sum, entry) => sum + Math.max(0, Number(entry?.count) || 0), 0);

/**
 * The pool's fleeting dice with more added: an entry for the same span, source and vehicle grows.
 * @param {{count: number, lasts: string, source: string, vehicle?: string}[]} fleeting
 * @param {{count: number, lasts: string, source: string, vehicle?: string}} gain `vehicle` ties the dice to one vehicle,
 *   which they're lost on leaving (Crew Dog, p193; leftVehicleDice).
 * @returns {{count: number, lasts: string, source: string, vehicle?: string}[]}
 */
export function addFleeting(fleeting, { count, lasts, source = "", vehicle = "" }) {
	const list = (fleeting ?? []).map((entry) => ({ ...entry }));
	if (!(count > 0) || lasts === "session") return list;
	const same = list.find((entry) => entry.lasts === lasts && entry.source === source && (entry.vehicle ?? "") === vehicle);
	if (same) same.count += count;
	else list.push({ count, lasts, source, ...(vehicle ? { vehicle } : {}) });
	return list;
}

/**
 * The fleeting dice left once some of the pool is spent: the first to go are spent first, a fight's before a
 * scene's, since a player spends a die that's about to go before one that lasts.
 * @param {{count: number, lasts: string, source: string}[]} fleeting
 * @param {number} spent Dice taken from the pool.
 * @returns {{count: number, lasts: string, source: string}[]}
 */
export function spendFleeting(fleeting, spent) {
	let left = Math.max(0, Number(spent) || 0);
	const order = spendingOrder(fleeting);
	for (const { entry } of order) {
		const take = Math.min(left, entry.count);
		entry.count -= take;
		left -= take;
	}
	return order.sort((a, b) => a.index - b.index).map(({ entry }) => entry).filter((entry) => entry.count > 0);
}

/**
 * The fleeting dice copied, in the order a spend takes them (spendFleeting).
 * @param {{count: number, lasts: string, source: string}[]} fleeting
 * @returns {{entry: {count: number, lasts: string, source: string}, index: number}[]}
 */
const spendingOrder = (fleeting) => (fleeting ?? []).map((entry, index) => ({ entry: { ...entry }, index }))
	.sort((a, b) => lastsIndex(a.entry.lasts) - lastsIndex(b.entry.lasts) || a.index - b.index);

/**
 * The fleeting dice a spend takes from the pool (spendFleeting), in the order it takes them.
 * @param {{count: number, lasts: string, source: string}[]} fleeting
 * @param {number} spent Dice taken from the pool.
 * @returns {{count: number, lasts: string, source: string}[]}
 */
export function fleetingTaken(fleeting, spent) {
	let left = Math.max(0, Number(spent) || 0);
	const taken = [];
	for (const { entry } of spendingOrder(fleeting)) {
		const take = Math.min(left, entry.count);
		if (take > 0) taken.push({ ...entry, count: take });
		left -= take;
	}
	return taken;
}

/**
 * The fleeting dice once spent dice are handed back: the last spent come back first, so the pool's lasting dice
 * return before the fleeting ones a spend took, and those return as they were, to go when they would have.
 * @param {{count: number, lasts: string, source: string}[]} fleeting The pool's fleeting dice now.
 * @param {{spent: number, taken: {count: number, lasts: string, source: string}[]}} spend The spend refunded:
 *   how many dice it took, and its fleeting ones (fleetingTaken).
 * @param {number} refunded Dice handed back.
 * @returns {{count: number, lasts: string, source: string}[]}
 */
export function refundFleeting(fleeting, { spent, taken }, refunded) {
	const lasting = Math.max(0, (Number(spent) || 0) - diceIn(taken));
	let left = Math.min(diceIn(taken), Math.max(0, (Number(refunded) || 0) - lasting));
	let list = (fleeting ?? []).map((entry) => ({ ...entry }));
	for (const entry of [...(taken ?? [])].reverse()) {
		const back = Math.min(left, entry.count);
		if (back > 0) list = addFleeting(list, { ...entry, count: back });
		left -= back;
	}
	return list;
}

/**
 * The fleeting dice, no more than the pool holds: a pool lowered by hand takes them with it.
 * @param {{count: number, lasts: string, source: string}[]} fleeting
 * @param {number} pool
 * @returns {{count: number, lasts: string, source: string}[]}
 */
export function fitFleeting(fleeting, pool) {
	const over = diceIn(fleeting) - Math.max(0, Number(pool) || 0);
	return over > 0 ? spendFleeting(fleeting, over) : (fleeting ?? []).filter((entry) => entry.count > 0);
}

/**
 * An agent's dice held to the most they may ever hold, the pool's first and then those held apart in order: a personal
 * lieutenant's 1 die (p206; M96). Past the ceiling, gains are lost.
 * @param {{value: number, extra?: {count: number}[]}} dice
 * @param {number|null|undefined} max The ceiling; none when it isn't a finite number.
 * @returns {{value: number, extra: object[]|undefined}} `extra` as given when it's undefined.
 */
export function capDice({ value, extra }, max) {
	if (!Number.isFinite(max)) return { value, extra };
	const pool = Math.min(Math.max(0, Number(value) || 0), Math.max(0, max));
	if (!extra) return { value: pool, extra };
	let room = Math.max(0, max) - pool;
	const kept = extra.map((entry) => {
		const count = Math.min(Math.max(0, Number(entry.count) || 0), room);
		room -= count;
		return { ...entry, count };
	}).filter((entry) => entry.count > 0);
	return { value: pool, extra: kept };
}

/**
 * What a span's end takes from the pool: a fight's end its own dice, a scene's end the fight's and the scene's
 * (a fight never outlasts its scene).
 * @param {{count: number, lasts: string, source: string}[]} fleeting
 * @param {number} pool
 * @param {"combat"|"scene"} ending
 * @returns {{lost: number, fleeting: {count: number, lasts: string, source: string}[], sources: string[]}}
 */
export function expireFleeting(fleeting, pool, ending) {
	const held = fitFleeting(fleeting, pool);
	const goes = goesAt(ending);
	const gone = held.filter(goes);
	return { lost: diceIn(gone), fleeting: held.filter((entry) => !goes(entry)), sources: [...new Set(gone.map((entry) => entry.source).filter(Boolean))] };
}

/**
 * Dice held apart with more added: an entry for the same die, span, source, item and vehicle grows.
 * @param {{id: string, die: number, count: number, lasts: string, source: string, item?: string}[]} extra
 * @param {{id: string, die: number, count: number, lasts: string, source: string, item?: string}} gain `id` names a new
 *   entry; `item` ties the dice to the rolls made with one favored item (Favored Gear, p199; M92).
 * @returns {{id: string, die: number, count: number, lasts: string, source: string, item?: string}[]}
 */
export function addExtra(extra, gain) {
	const list = (extra ?? []).map((entry) => ({ ...entry }));
	if (!(gain?.count > 0)) return list;
	const item = gain.item ?? "";
	// Dice tied to a vehicle, lost on leaving it (Crew Dog, p193; leftVehicleDice).
	const vehicle = gain.vehicle ?? "";
	const same = list.find((entry) => entry.die === gain.die && entry.lasts === gain.lasts && entry.source === gain.source && (entry.item ?? "") === item
		&& (entry.vehicle ?? "") === vehicle);
	if (same) same.count += gain.count;
	else list.push({ id: gain.id, die: gain.die, count: gain.count, lasts: gain.lasts ?? "session", source: gain.source ?? "", ...(item ? { item } : {}), ...(vehicle ? { vehicle } : {}) });
	return list;
}

/**
 * An agent's dice once they've left a vehicle: those tied to it are lost, in the pool and held apart (Crew Dog's die,
 * p193; F-090).
 * @param {{value: number, fleeting: object[], extra: object[]}} dice
 * @param {string} vehicle The vehicle's uuid.
 * @returns {{value: number, fleeting: object[], extra: object[], lost: number}}
 */
export function leftVehicleDice({ value, fleeting, extra }, vehicle) {
	const tied = (entry) => Boolean(vehicle) && entry.vehicle === vehicle;
	const held = fitFleeting(fleeting, value);
	const pool = diceIn(held.filter(tied));
	const apart = diceIn((extra ?? []).filter(tied));
	return {
		value: Math.max(0, (Number(value) || 0) - pool),
		fleeting: held.filter((entry) => !tied(entry)),
		extra: (extra ?? []).filter((entry) => !tied(entry)).map((entry) => ({ ...entry })),
		lost: pool + apart
	};
}

/**
 * Dice held apart with some of one entry spent, or null when it hasn't that many.
 * @param {{id: string, count: number}[]} extra
 * @param {string} id
 * @param {number} count
 * @returns {object[]|null}
 */
export function takeExtra(extra, id, count) {
	const entry = (extra ?? []).find((held) => held.id === id);
	if (!entry || !(count > 0) || entry.count < count) return null;
	return extra.map((held) => (held.id === id ? { ...held, count: held.count - count } : { ...held })).filter((held) => held.count > 0);
}

/**
 * The dice held apart that outlast a span's end, and how many went.
 * @param {{count: number, lasts: string}[]} extra
 * @param {"combat"|"scene"|"session"} ending
 * @returns {{extra: object[], lost: number}}
 */
export function expireExtra(extra, ending) {
	const goes = goesAt(ending);
	return { extra: (extra ?? []).filter((entry) => !goes(entry)).map((entry) => ({ ...entry })), lost: diceIn((extra ?? []).filter(goes)) };
}

/**
 * Where a gained die goes: into the pool when it's the pool's size, and otherwise held apart (p63). Fortune Favors
 * the Bold steps the die first (steppedDie).
 * @param {object} options
 * @param {number} options.die       The die as it's gained, before the gainer's steps.
 * @param {number} options.count
 * @param {{die: number, steps: number, bold: number}} options.pool The gainer's pool: its die, and the steps that made it.
 * @returns {{die: number, count: number, pool: boolean}}
 */
export function gainedDice({ die, count, pool }) {
	const stepped = steppedDie(die, pool.steps ?? 0, pool.bold ?? 0);
	const total = Math.max(0, count) * stepped.perGain;
	return { die: stepped.die, count: total, pool: stepped.die === pool.die };
}

/**
 * Words naming a die gained, with the die the gainer will get in place of the rule's own (F-132): Fortunate's "Extra
 * d4 action die" reads "Extra d6 action die" for a holder of Fortune Favors the Bold, which steps up each die gained
 * (p191). Only the first "d{die}" changes, so words naming another's die after it (the GC's) keep theirs, and a die
 * stepped past a d12 into 2 d6 reads "2d6".
 * @param {string} words
 * @param {number} die The rule's die.
 * @param {{die: number, count: number}} gained What 1 of the rule's dice gives (gainedDice).
 * @returns {string}
 */
export function gainedDieWords(words, die, gained) {
	if (!words) return words ?? "";
	if (!gained || (gained.die === die && gained.count === 1)) return words;
	const named = gained.count === 1 ? `d${gained.die}` : `${gained.count}d${gained.die}`;
	return String(words).replace(new RegExp(`\\bd${die}\\b`), named);
}

/**
 * The card line's key for dice gained: "gains 1 action die" or "gains 2 action dice", and "each" when more than one
 * gained them (Fortunate's 1 die, p191; Seize the Moment's 2 each, p84; F-132).
 * @param {number} names How many gained them.
 * @param {number} count The dice each gained.
 * @returns {string}
 */
export function gainedLineKey(names, count) {
	if (names > 1) return count === 1 ? "spycraft.classDice.gainedDie" : "spycraft.classDice.gained";
	return count === 1 ? "spycraft.classDice.gainedOne" : "spycraft.classDice.gainedOneMany";
}

/**
 * Improved Fortune's dice for each teammate (p43): every Pointman's 1 (2 from Level 20), of the die their career level
 * sets, 3 at most in all. The largest dice count first.
 * @param {{count: number, die: number}[]} holders Each Pointman's dice.
 * @returns {{die: number, count: number}[]} By die, largest first.
 */
export function fortuneDice(holders) {
	let left = FORTUNE_MAX;
	const byDie = new Map();
	for (const holder of [...(holders ?? [])].sort((a, b) => b.die - a.die)) {
		const count = Math.min(left, Math.max(0, Number(holder.count) || 0));
		if (!count) continue;
		byDie.set(holder.die, (byDie.get(holder.die) ?? 0) + count);
		left -= count;
	}
	return [...byDie].map(([die, count]) => ({ die, count }));
}

/**
 * Whether a check card earns Bait and Switch's die for the character it's aimed at (p70): an Investigation or Sense
 * Motive check by someone else that succeeds. A check without a DC hasn't succeeded yet. It's aimed at its target, or
 * at whom a check rolled against someone without targeting them names (an opposing Detect Lie).
 * @param {{skill?: string, actor?: string, target?: {uuid: string}, against?: string}} state The check card's.
 * @param {{success: boolean|null}} outcome
 * @param {string} holder The Con Artist's UUID.
 * @param {object} [options]
 * @param {boolean} [options.allied=false] The roller is on the Con Artist's side: only an opponent's success counts (F-293).
 * @returns {boolean}
 */
export function baitEarned(state, outcome, holder, { allied = false } = {}) {
	return Boolean(holder) && !allied && BAIT_SKILLS.includes(state?.skill) && (state?.target?.uuid ?? state?.against) === holder && state?.actor !== holder
		&& !state?.attack && outcome?.success === true;
}

/**
 * Whether Fortune's Fool may trade on a check card (p191): the holder rolled it, an opponent spent dice to activate its
 * error, and the holder hasn't traded on it yet.
 * @param {{actor?: string, errorDice?: number}} state
 * @param {string} holder
 * @param {string} card     The card's message id.
 * @param {string[]} traded The cards the holder has traded on.
 * @returns {boolean}
 */
export function foolMayTrade(state, holder, card, traded) {
	return Boolean(holder) && state?.actor === holder && (Number(state?.errorDice) || 0) > 0 && !(traded ?? []).includes(card);
}

/**
 * Whether a Grunt may pass a die to a teammate as a fight starts (p73): someone else on the team, in the fight, who
 * hasn't taken one from a Grunt in this fight.
 * @param {object} options
 * @param {string} options.giver
 * @param {string} options.taker
 * @param {string[]} options.fighting The UUIDs of the characters in the fight.
 * @param {string[]} options.taken    Those who've taken one already this fight.
 * @returns {boolean}
 */
export function mayPassStartDie({ giver, taker, fighting, taken }) {
	return Boolean(taker) && taker !== giver && (fighting ?? []).includes(taker) && !(taken ?? []).includes(taker);
}

/**
 * An agent's pool die (p63): their career level's, stepped by the campaign (p408, p410) and by Fortune Favors the Bold
 * (p191), with what each die gained becomes and the steps, for dice of other sizes gained later (gainedDice).
 * @param {number} die       The career level's die.
 * @param {number} campaign  The campaign quality's steps.
 * @param {number} bold      Fortune Favors the Bold's steps.
 * @returns {{die: number, perGain: number, steps: number, bold: number}}
 */
export function poolDie(die, campaign, bold) {
	const steps = (Number(campaign) || 0) + (Number(bold) || 0);
	return { ...steppedDie(die, steps, Number(bold) || 0), steps, bold: Number(bold) || 0 };
}
