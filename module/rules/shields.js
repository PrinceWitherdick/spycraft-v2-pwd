/**
 * M146: a shield as a weapon (p287). Pure parts; module/actions/shield-bash.js is the Foundry side.
 *
 * Any shield may strike as a melee weapon: 1d4 subdual damage, an error range of 1–2, no threat range and the
 * inaccurate (–2) quality. The page names no proficiency for it, so it's attacked with as a blunt weapon (Q18). Once
 * the shield has been used to attack, its wielder loses its DR for 1 full round; its Defense bonus stays.
 */

/** A shield's statistics as it strikes (p287), as a weapon's columns. */
export const SHIELD_BASH = Object.freeze({
	category: "blunt", subCategory: "", damage: "1d4 subdual", errorThreat: "1–2/—", qualities: "INA (–2)", ammo: "", range: "", recoil: "", sizeHands: ""
});

/** The item flag on a shield that struck: the combat, round and turn of the attack (shieldDrLost). */
export const SHIELD_BASH_FLAG = "shieldBashed";

/**
 * Whether an item is a shield: armor or protective gear worn in the shield slot (Tables 4.13–4.14, p234–235).
 * @param {{type?: string, system?: {slot?: string}}|null|undefined} item
 * @returns {boolean}
 */
export const isShield = (item) => ["armor", "upgrade"].includes(item?.type) && item.system?.slot === "shield";

/**
 * A shield's data as the weapon it strikes with (p287): the bash's statistics, with the shield's own weight, Caliber and
 * where it came from. It's in hand already, being worn.
 * @param {object} system The shield's system data.
 * @returns {object} Weapon system data.
 */
export function bashingShield(system) {
	const kept = Object.fromEntries(["weight", "quantity", "caliber", "source", "streetValue", "complexity", "condition"]
		.filter((key) => system?.[key] !== undefined).map((key) => [key, system[key]]));
	return { ...kept, ...SHIELD_BASH, carried: true, ready: "drawn", upgrades: 0, installedIn: "", rules: [] };
}

/**
 * Where a fight stands, for a shield's DR: the combat's id, its round and whose turn it is (the turn's index). A bash
 * also keeps who struck (`combatant`); a clock read for it now gives that combatant's place in the order as it stands
 * (`own`), which delays and late arrivals may have moved since. A bash keeps its striker's place as it struck as `own`
 * too, which tells a bash on their own turn from one made on someone else's (a reaction).
 * @typedef {{combat: string, round: number, turn: number, combatant?: string, own?: number|null}} CombatClock
 */

/**
 * Whether a shield that struck has its DR still lost (p287): for 1 full round from the attack. A bash on the striker's
 * own turn ends at their turn in the next round, wherever it stands in the order by then; one made on someone else's
 * turn ends when that turn's place comes round again, since the striker's own turn would end it early or late. Only in
 * the fight it struck in: outside one there are no rounds to count, so nothing is lost.
 * @param {CombatClock|null|undefined} bash When it struck.
 * @param {CombatClock|null|undefined} now Now, with the striker's place now as `own` when it's known.
 * @returns {boolean}
 */
export function shieldDrLost(bash, now) {
	if (!bash?.combat || !now?.combat || bash.combat !== now.combat) return false;
	const round = Number(bash.round) || 0;
	const turn = Number(bash.turn) || 0;
	const nowRound = Number(now.round) || 0;
	const nowTurn = Number(now.turn) || 0;
	// Struck on someone else's turn: a full round by the order's places.
	const offTurn = Number.isInteger(bash.own) && bash.own >= 0 && bash.own !== turn;
	// On their own: the striker's turn as the order stands now; the bash's own index when they aren't in it any more.
	const own = !offTurn && Number.isInteger(now.own) && now.own >= 0 ? now.own : turn;
	const begun = nowRound > round || (nowRound === round && nowTurn >= turn);
	const ended = nowRound > round + 1 || (nowRound === round + 1 && nowTurn >= own);
	return begun && !ended;
}
