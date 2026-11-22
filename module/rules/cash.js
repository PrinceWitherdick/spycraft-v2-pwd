/**
 * Money in the field (p219–222, p164–165): an agent's cash on hand this
 * mission, kept as a ledger on top of what Spending Cash brings, and what
 * Streetwise's Haggle and Gambling checks do to it. Pure functions with no
 * Foundry dependency. Page numbers are PDF page indexes (printed page + 2).
 */

import { FOCUSED, RATTLED } from "./check-tags.js";

/**
 * @typedef {object} LedgerEntry
 * @property {string} id
 * @property {string} mission The mission's number when it was written.
 * @property {number} amount  Dollars, positive for money in, negative for money out.
 * @property {string} reason
 */

/**
 * The entries that count, and to keep: this mission's only, so the ledger doesn't grow without end.
 * @param {LedgerEntry[]} entries
 * @param {string} mission
 * @returns {LedgerEntry[]}
 */
export const missionEntries = (entries, mission) => (entries ?? []).filter((entry) => entry.mission === mission);

/**
 * The cash on hand from a mission's Spending Cash ($100 × Spending Cash²) and its entries (p219), already
 * narrowed to the mission (missionEntries). Money left over doesn't carry into the next mission, which brings its
 * own Spending Cash (p224).
 * @param {number} start The mission's Spending Cash in dollars.
 * @param {LedgerEntry[]} entries This mission's entries.
 * @returns {number}
 */
export const cashOnHand = (start, entries) => (entries ?? []).reduce((sum, entry) => sum + entry.amount, start);

/**
 * An agent's cash this mission (p219–222, p224): what Spending Cash brings, this mission's entries and what's on
 * hand after them.
 * @param {number} start   The mission's Spending Cash in dollars.
 * @param {LedgerEntry[]} ledger Every entry written.
 * @param {string} mission The mission's number now.
 * @returns {{start: number, onHand: number, entries: LedgerEntry[]}}
 */
export function missionLedger(start, ledger, mission) {
	const entries = missionEntries(ledger, mission);
	return { start, onHand: cashOnHand(start, entries), entries };
}

/**
 * Whether an agent can pay an amount from cash on hand.
 * @param {number} onHand
 * @param {number} amount Dollars to pay.
 * @returns {boolean}
 */
export const canPay = (onHand, amount) => amount <= onHand;

/* -------------------------------------------- */
/*  Haggling (Table 2.46)                        */
/* -------------------------------------------- */

/**
 * Table 2.46: Haggling Results (p167), by how far the buyer's Haggle result beats the seller's (negative when the
 * seller wins): the price as a percentage of street value. The book's "by less than 3" rows leave a win by 3 out;
 * it takes the row below 4–5, as the next row starts at 4.
 */
export const HAGGLING = Object.freeze([
	{ min: 10, percent: 50 },
	{ min: 6, percent: 60 },
	{ min: 4, percent: 80 },
	{ min: 1, percent: 90 },
	{ min: 0, percent: 100 },
	{ min: -3, percent: 110 },
	{ min: -5, percent: 125 },
	{ min: -9, percent: 166 },
	{ min: -Infinity, percent: 200 }
]);

/**
 * The price a Haggle check settles on, as a percentage of street value (Table 2.46, p167).
 * @param {number} buyer  The buyer's Haggle result.
 * @param {number} seller The seller's Haggle result.
 * @returns {number}
 */
export function hagglePercent(buyer, seller) {
	const margin = buyer - seller;
	return HAGGLING.find((row) => margin >= row.min).percent;
}

/**
 * What the haggler's threat, critical, error or critical failure does to the final price (p165): a threat
 * doubles it for a seller and halves it for a buyer, a critical makes it 4 times or a quarter; an error and a
 * critical failure do the reverse. Halving and quartering round down.
 * @param {number} price
 * @param {"seller"|"buyer"} side The haggler's side.
 * @param {string|null} tier resultTier's for the haggler's check.
 * @returns {number}
 */
export function haggleTierPrice(price, side, tier) {
	const factor = { threat: 2, criticalSuccess: 4, error: 1 / 2, criticalFailure: 1 / 4 }[tier] ?? 1;
	const forSide = side === "seller" ? factor : 1 / factor;
	return Math.floor(price * forSide);
}

/**
 * A Haggle's final price (p164–167).
 * @param {object} input
 * @param {number} input.streetValue
 * @param {"buyer"|"seller"} input.side The haggler's side.
 * @param {number} input.result         The haggler's result.
 * @param {number} input.opposed        The other side's Haggle result.
 * @param {string|null} [input.tier]    The haggler's tier.
 * @returns {{percent: number, price: number}}
 */
export function hagglePrice({ streetValue, side, result, opposed, tier = null }) {
	const percent = side === "buyer" ? hagglePercent(result, opposed) : hagglePercent(opposed, result);
	return { percent, price: haggleTierPrice(Math.round(streetValue * percent / 100), side, tier) };
}

/** Haggling over a lot costs 1 for each item beyond the first (p165). */
export const lotPenalty = (items) => -Math.max(0, Math.trunc(items) - 1);

/**
 * The team Impress check's penalty before selling Restricted items (p167; M140): −5 for each Caliber of the
 * highest-Caliber restricted item in the lot, and −5 at least. 0 when nothing restricted is sold.
 * @param {number} caliber The highest Caliber among the restricted items; 0 for none.
 * @returns {number}
 */
export function restrictedPenalty(caliber) {
	const value = Math.trunc(Number(caliber)) || 0;
	return value > 0 ? -5 * value : 0;
}

/**
 * The trust check's penalty for a lot that does hold restricted items, of no Caliber on record: −5 at least (p167).
 * @param {number} caliber
 * @returns {number}
 */
export const restrictedLotPenalty = (caliber) => Math.min(-5, restrictedPenalty(caliber));

/* -------------------------------------------- */
/*  Gambling (Table 2.45)                        */
/* -------------------------------------------- */

/**
 * Table 2.45: Gambling Checks (p166). Each game's key attribute, a round's time, the player's error range
 * increase, the payout and the critical payout, as multiples of the bet. Poker's pay by the other players at the
 * table; the starred criticals pay more for more action dice.
 */
export const GAMES = Object.freeze({
	billiards: { house: false, attribute: "cha", time: [20, "minute"], error: 0, payout: 1, critical: 2 },
	cheminDeFer: { house: false, attribute: "cha", time: [5, "minute"], error: 1, payout: 1, critical: 8 },
	poker: { house: false, attribute: "cha", time: [5, "minute"], error: 3, payout: "players", critical: "players2", criticalDice: [2, 4, 8] },
	baccarat: { house: true, attribute: "wis", time: [5, "minute"], error: 0, payout: 1, critical: 8 },
	blackjack: { house: true, attribute: "wis", time: [1, "minute"], error: 1, payout: 1, critical: 2.5 },
	boule: { house: true, attribute: "wis", time: [2, "minute"], error: 1, payout: 1, critical: 7 },
	craps: { house: true, attribute: "wis", time: [5, "round"], error: 1, payout: 1, critical: 5, criticalBets: [8, 17, 35] },
	horseRacing: { house: true, attribute: "wis", time: [20, "minute"], error: 2, payout: 1, critical: 5, criticalBets: [10, 20, 30] },
	roulette: { house: true, attribute: "wis", time: [2, "minute"], error: 2, payout: 1, critical: 2, criticalBets: [8, 17, 35] }
});

/** A no-limit poker game raises everyone's result cap by 20 and error range by 4 (p166). */
export const NO_LIMIT = Object.freeze({ cap: 20, error: 4 });

/** The House's cut of a competitive game's payout (p165). */
export const HOUSE_RENT = 0.05;

/**
 * The House in a house game (p165): Streetwise/Gambling bonus of the Threat Level + 15, result cap 20 higher,
 * error range 1.
 * @param {number} threatLevel
 * @returns {{bonus: number, cap: number, error: number}}
 */
export function houseGambler(threatLevel) {
	const bonus = (Math.trunc(threatLevel) || 0) + 15;
	return { bonus, cap: bonus + 20, error: 1 };
}

/**
 * What a round of Gambling pays a winner, on top of getting the bet back (Table 2.45, p165–166). A critical's
 * starred games pay more for 2, 3 or 4 action dice; poker's pays 2, 4 or 8 times its critical for them. A
 * competitive game's House takes 5% of the payout, rounded down.
 * @param {string} game  A key of GAMES.
 * @param {number} bet
 * @param {object} [options]
 * @param {boolean} [options.critical=false]
 * @param {number} [options.dice=1]   Action dice spent on the critical.
 * @param {number} [options.players=1] Other players at a poker table.
 * @returns {number} Dollars won.
 */
export function gamblingPayout(game, bet, { critical = false, dice = 1, players = 1 } = {}) {
	const entry = GAMES[game];
	if (!entry) return 0;
	let multiple;
	if (!critical) multiple = entry.payout === "players" ? players : entry.payout;
	else if (entry.critical === "players2") multiple = 2 * players * (dice >= 2 ? entry.criticalDice[Math.min(dice, 4) - 2] : 1);
	else if (dice >= 2 && entry.criticalBets) multiple = entry.criticalBets[Math.min(dice, 4) - 2];
	else multiple = entry.critical;
	const won = Math.floor(bet * multiple);
	return entry.house ? won : won - Math.floor(won * HOUSE_RENT);
}

/**
 * What a losing Gambling round costs: the bet, and with a critical failure 3 more bets for each action die the GC
 * spends, at most 12 more unless the gambler cheated (p166).
 * @param {number} bet
 * @param {object} [options]
 * @param {number} [options.gcDice=0] Dice the GC spent on the critical failure.
 * @param {boolean} [options.cheated=false]
 * @returns {number} Dollars lost.
 */
export function gamblingLoss(bet, { gcDice = 0, cheated = false } = {}) {
	const owed = 3 * Math.max(0, Math.trunc(gcDice)) * bet;
	return bet + (cheated ? owed : Math.min(owed, 12 * bet));
}

/**
 * Bluffing or cheating at a table (p166): the gambler may widen their threat range by up to their Charisma
 * (bluffing) or Wisdom (cheating) modifier, at least 1, and their error range by as much. Each error so far
 * takes 1 off that limit, each critical failure 2.
 * @param {number} attributeMod
 * @param {{errors?: number, criticalFailures?: number}} [past] This scene, at this table.
 * @returns {number} The most the threat range may be widened; 0 means no more bluffing (or a cheat found out).
 */
export function bluffLimit(attributeMod, { errors = 0, criticalFailures = 0 } = {}) {
	return Math.max(0, Math.max(1, Math.trunc(attributeMod) || 0) - errors - 2 * criticalFailures);
}

/**
 * The ways to play a round of Gambling (p166). Bluffing, only in a competitive game, is a Bluff/Deception check in
 * place of the Gambling check, and cheating a Sleight of Hand/Conceal Action check; `limit` is the attribute whose
 * modifier caps the threat range they widen.
 */
export const PLAYS = Object.freeze({
	straight: null,
	bluff: { skill: "bluff", check: "deception", limit: "cha", competitiveOnly: true },
	cheat: { skill: "sleightOfHand", check: "concealAction", limit: "wis", competitiveOnly: false }
});

/**
 * Whether a game can be played a way: bluffing is for competitive games only (p166).
 * @param {string} game A key of GAMES.
 * @param {string} play A key of PLAYS.
 * @returns {boolean}
 */
export const canPlay = (game, play) => Boolean(GAMES[game]) && play in PLAYS && !(PLAYS[play]?.competitiveOnly && GAMES[game].house);

/**
 * bluffLimit from the gambler's earlier bluffs (or cheats) at the table this scene.
 * @param {number} attributeMod
 * @param {(string|null)[]} tiers How those checks came out.
 * @returns {number}
 */
export const playLimit = (attributeMod, tiers) => bluffLimit(attributeMod, {
	errors: tiers.filter((tier) => tier === "error").length,
	criticalFailures: tiers.filter((tier) => tier === "criticalFailure").length
});

/* -------------------------------------------- */
/*  A streak at the table (p166)                 */
/* -------------------------------------------- */

/**
 * A hot or cold streak at a gambling table, read with lingeringEffects (module/rules/check-tags.js): a threat takes 1
 * off the error range of the next Gambling checks at the same table this scene until one loses, and an error adds 2
 * until one wins (p166). A Black Market area's dealers are the lingering group of the same name.
 */
export const TABLE_STREAK = Object.freeze({ tiers: Object.freeze({ threat: FOCUSED, error: RATTLED }) });
