/**
 * M104: class ability options that were notes, worked out from what the Foundry side gathers
 * (module/actions/class-options.js, module/actions/companions.js, module/actions/check-assist.js). Pure functions, no
 * Foundry globals.
 * - Bait and Switch (Con Artist, p70): from Level 9, an opponent whose Investigation or Sense Motive check against the
 *   Con Artist succeeds takes −2 on attacks and skill checks against them for the rest of the scene.
 * - Status Quo (Cleaner, p69): a Manipulate (Int) check against the highest Wisdom score of 1 special NPC, or of up to
 *   career level standard NPCs, with the Bribe, Crowd, Disposition and Language tags. A success keeps them quiet for
 *   days equal to the margin; a critical success, for good.
 * - Friends on the Force (Sleuth's It's Elementary, p48): the officers also leave once one loses 1 or more wound
 *   points, or more than half their vitality points (rounded down).
 * - Orders (Pointman, p42–43): advice to as many allies as the Charisma modifier + 1 (at least 1). While it's carried
 *   out, the Pointman and everyone on their side who can see or hear them gain synergy equal to the stage with checks
 *   in support of it. The book gives no end but the order's being carried out; an order not marked so lapses with the
 *   session it was given in, as the ability's uses do.
 * - Crowd Control (Counter-Terrorist, p71; M147): a full action; up to 10 × the Charisma score of non-combatant standard
 *   NPCs who see or hear the character follow one set of brief orders during the next round. Two characters giving the
 *   same NPCs conflicting orders for the same round spend their uses for nothing.
 */

/** The flag on a Pointman keeping their orders in force (p42). */
export const ORDERS_FLAG = "orders";

/** Bait and Switch's penalty on an opponent's attacks and checks against the Con Artist (p70). */
export const BAIT_PENALTY = 2;

/**
 * The opponents a Con Artist has baited this scene, from what they keep: entries of earlier scenes are dropped (p70).
 * @param {{uuid: string, scene: string, card?: string}[]|undefined} kept
 * @param {string} scene The scene now.
 * @returns {{uuid: string, scene: string, card?: string}[]}
 */
export const baitedThisScene = (kept, scene) => (Array.isArray(kept) ? kept : [])
	.filter((entry) => entry?.uuid && String(entry.scene) === String(scene));

/**
 * Whether an opponent takes Bait and Switch's penalty against the Con Artist now (p70).
 * @param {{uuid: string, scene: string}[]|undefined} kept
 * @param {string} scene
 * @param {string} uuid The opponent's.
 * @returns {boolean}
 */
export const isBaited = (kept, scene, uuid) => Boolean(uuid) && baitedThisScene(kept, scene).some((entry) => entry.uuid === uuid);

/**
 * Whether a card has already baited someone (one entry a card, however often it's drawn again).
 * @param {{card?: string}[]|undefined} kept
 * @param {string} card
 * @returns {boolean}
 */
export const cardBaited = (kept, card) => (Array.isArray(kept) ? kept : []).some((entry) => entry?.card === card);

/**
 * What the Con Artist keeps once an opponent's check has baited them: this scene's entries, and the new one.
 * @param {{uuid: string, scene: string, card?: string}[]|undefined} kept
 * @param {string} scene
 * @param {string} uuid
 * @param {string} card The check card's id.
 * @returns {{uuid: string, scene: string, card: string}[]}
 */
export const withBaited = (kept, scene, uuid, card) => [...baitedThisScene(kept, scene), { uuid, scene: String(scene), card }];

/** Status Quo's tags (p69): Bribe, Crowd, Disposition and Language. */
export const STATUS_QUO_TAGS = Object.freeze(["BRB", "CWD", "DSP", "LNG"]);

/**
 * Whether Status Quo may target these characters (p69): 1 special NPC alone, or standard NPCs up to the career level,
 * a crowd counting as the people it stands for.
 * @param {{special: boolean, crowd?: number}[]} targets
 * @param {number} careerLevel
 * @returns {{count: number, problem: ""|"none"|"special"|"many"}}
 */
export function statusQuoTargets(targets, careerLevel) {
	const list = targets ?? [];
	const count = list.reduce((sum, target) => sum + (target.special ? 1 : Math.max(1, Math.trunc(Number(target.crowd)) || 1)), 0);
	if (!list.length) return { count, problem: "none" };
	if (list.some((target) => target.special)) return { count, problem: list.length > 1 ? "special" : "" };
	return { count, problem: count > Math.max(1, Math.trunc(careerLevel) || 1) ? "many" : "" };
}

/**
 * Status Quo's DC: the highest of the targets' Wisdom scores (p69).
 * @param {number[]} wisdom
 * @returns {number}
 */
export const statusQuoDc = (wisdom) => Math.max(0, ...(wisdom ?? []).map((score) => Math.trunc(Number(score)) || 0));

/**
 * What a Status Quo check does (p69): nothing on a failure; on a success the targets take the event as normal for days
 * equal to the result less the DC; on a critical success they overlook it entirely.
 * @param {{success: boolean|null, critical?: boolean, result: number}} outcome
 * @param {number|null} dc
 * @returns {{days: number}|{overlooked: true}|null}
 */
export function statusQuoReading(outcome, dc) {
	if (!outcome?.success || dc == null) return null;
	if (outcome.critical) return { overlooked: true };
	return { days: Math.max(0, Math.trunc(Number(outcome.result) - Number(dc)) || 0) };
}

/**
 * Whether characters called in leave as their vitality or wounds change (Friends on the Force, p48): once one loses 1
 * or more wound points, or more than half their vitality points (rounded down). A standard NPC has neither, so this
 * reads only one the GC made special.
 * @param {{woundsBefore: number, wounds: number, vitality: number, vitalityMax: number}} track Wounds and vitality lost.
 * @returns {boolean}
 */
export function woundedOut({ woundsBefore = 0, wounds = 0, vitality = 0, vitalityMax = 0 }) {
	if ((Number(wounds) || 0) > (Number(woundsBefore) || 0)) return true;
	const max = Math.max(0, Math.trunc(Number(vitalityMax)) || 0);
	return max > 0 && (Number(vitality) || 0) > Math.floor(max / 2);
}

/**
 * @typedef {object} Order A Pointman's order (p42).
 * @property {string} id
 * @property {string} text What the order is, as the player gives it.
 * @property {string[]} allies The UUIDs of the allies advised.
 * @property {number} bonus The synergy bonus: the ability's stage.
 * @property {string} [session] The session it was given in; it lapses once that's over.
 */

/**
 * How many allies Orders may advise (p42): the Charisma modifier + 1, at least 1.
 * @param {number} cha The Charisma modifier.
 * @returns {number}
 */
export const orderAllies = (cha) => Math.max(1, (Math.trunc(Number(cha)) || 0) + 1);

/**
 * The orders a Pointman keeps, each well formed, and with a session given, those still in force in it.
 * @param {Order[]|undefined} kept
 * @param {string} [session] The current session.
 * @returns {Order[]}
 */
export const ordersOf = (kept, session) => (Array.isArray(kept) ? kept : [])
	.filter((order) => order?.id && Number(order.bonus) > 0 && (session === undefined || !order.session || String(order.session) === String(session)));

/**
 * What the Pointman keeps with a new order, dropping those lapsed with an earlier session.
 * @param {Order[]|undefined} kept
 * @param {Order} order
 * @returns {Order[]}
 */
export const withOrder = (kept, order) => [...ordersOf(kept, order.session).filter((entry) => entry.id !== order.id), order];

/**
 * What the Pointman keeps once an order is carried out.
 * @param {Order[]|undefined} kept
 * @param {string} id
 * @returns {Order[]}
 */
export const withoutOrder = (kept, id) => ordersOf(kept).filter((entry) => entry.id !== id);

/**
 * The orders a character's check may draw on (p42–43): all the Pointman's own, and for anyone else who can see or hear
 * the Pointman, those given to allies. An order given to nobody else helps only the Pointman, who needn't say it aloud.
 * @param {Order[]|undefined} kept The Pointman's.
 * @param {{own: boolean, perceives: boolean, session?: string}} roller Whether the roller is the Pointman, and can see or
 *   hear them, and the current session.
 * @returns {Order[]}
 */
export const ordersReaching = (kept, { own, perceives, session }) => ordersOf(kept, session)
	.filter((order) => own || (perceives && (order.allies ?? []).length > 0));

/* -------------------------------------------- */
/*  M109: Diplomatic Solution (p79)              */
/* -------------------------------------------- */

/** The flag on a standard NPC a Politico talked down (Diplomatic Solution, p79): {by, until}. */
export const PLACATED_FLAG = "placated";

/** The flag on a Politico listing who they may never talk down again, and the scene they last tried (p79). */
export const DIPLOMACY_FLAG = "diplomacy";

/** Diplomatic Solution's DC before the targets' best Will save (p79). */
export const DIPLOMACY_DC_BASE = 10;

/**
 * Whether Diplomatic Solution may target these characters (p79): standard NPCs only, up to the career level × the
 * Charisma modifier of them, a crowd counting as the people in it.
 * @param {{special: boolean, crowd?: number}[]} targets
 * @param {{careerLevel: number, chaMod: number}} holder
 * @returns {{count: number, limit: number, problem: ""|"none"|"special"|"many"}}
 */
export function diplomacyTargets(targets, { careerLevel, chaMod }) {
	const list = targets ?? [];
	const limit = Math.max(0, Math.trunc(Number(careerLevel)) || 0) * Math.max(0, Math.trunc(Number(chaMod)) || 0);
	const count = list.reduce((sum, target) => sum + Math.max(1, Math.trunc(Number(target.crowd)) || 1), 0);
	if (!list.length) return { count, limit, problem: "none" };
	if (list.some((target) => target.special)) return { count, limit, problem: "special" };
	return { count, limit, problem: count > limit ? "many" : "" };
}

/**
 * Diplomatic Solution's DC: 10 + the highest Will save among the targets (p79).
 * @param {number[]} wills Each target's Will save total.
 * @returns {number}
 */
export const diplomacyDc = (wills) => DIPLOMACY_DC_BASE + Math.max(0, ...(wills ?? []).map((will) => Math.trunc(Number(will)) || 0));

/**
 * How many targets a Diplomatic Solution check talks down (p79): twice the margin it beat the DC by, none on a
 * failure.
 * @param {{success: boolean|null, result: number}} outcome
 * @param {number|null} dc
 * @returns {number}
 */
export function placatedCount(outcome, dc) {
	if (!outcome?.success || dc == null) return 0;
	return Math.max(0, 2 * Math.trunc(Number(outcome.result) - Number(dc)) || 0);
}

/**
 * Which targets are talked down, in the order they were picked (p79): each whose people still fit in the count.
 * @param {{uuid: string, crowd?: number}[]} targets
 * @param {number} count placatedCount's.
 * @returns {string[]} Their uuids.
 */
export function placatedTargets(targets, count) {
	let left = Math.max(0, Math.trunc(Number(count)) || 0);
	const picked = [];
	for (const target of targets ?? []) {
		const people = Math.max(1, Math.trunc(Number(target.crowd)) || 1);
		if (people > left) continue;
		left -= people;
		picked.push(target.uuid);
	}
	return picked;
}

/**
 * Whether a character's placated flag still holds at this moment of the game clock (p79): until the class level's
 * minutes are up, and not broken by an attack.
 * @param {{until: number, broken?: boolean}|null|undefined} flag
 * @param {number} now The game clock, in seconds.
 * @returns {boolean}
 */
export const placatedNow = (flag, now) => Boolean(flag) && !flag.broken && Number(flag.until) > Number(now);

/**
 * Whether every opponent in a fight is talked down, so the combat ends (p79).
 * @param {boolean[]} opponents Whether each opponent is placated.
 * @returns {boolean}
 */
export const everyonePlacated = (opponents) => (opponents ?? []).length > 0 && opponents.every(Boolean);

/* -------------------------------------------- */
/*  Crowd Control (p71; M147)                    */
/* -------------------------------------------- */

/** The flag on an NPC holding the crowd orders it was given (p71): [{id, by, byName, text, combat, round, at, cancelled}]. */
export const CROWD_FLAG = "crowdOrders";

/** How many non-combatant standard NPCs Crowd Control reaches per point of Charisma score (p71). */
export const CROWD_PER_CHA = 10;

/** A round's length on the game clock, in seconds (p328), which orders given outside a fight are followed within. */
export const CROWD_ROUND_SECONDS = 6;

/**
 * How many NPCs Crowd Control may order (p71): 10 × the Charisma score.
 * @param {number} cha The Charisma score.
 * @returns {number}
 */
export const crowdLimit = (cha) => CROWD_PER_CHA * Math.max(0, Math.trunc(Number(cha)) || 0);

/**
 * Whether Crowd Control may order these NPCs (p71): standard NPCs only, none of them fighting, no more than the limit,
 * a crowd counting as the people it stands for.
 * @param {{special: boolean, fighting?: boolean, crowd?: number}[]} targets
 * @param {number} limit From crowdLimit.
 * @returns {{count: number, problem: ""|"none"|"special"|"fighting"|"many"}}
 */
export function crowdTargets(targets, limit) {
	const list = targets ?? [];
	const count = list.reduce((sum, target) => sum + Math.max(1, Math.trunc(Number(target.crowd)) || 1), 0);
	if (!list.length) return { count, problem: "none" };
	if (list.some((target) => target.special)) return { count, problem: "special" };
	if (list.some((target) => target.fighting)) return { count, problem: "fighting" };
	return { count, problem: count > Math.max(0, Math.trunc(Number(limit)) || 0) ? "many" : "" };
}

/**
 * The round crowd orders given now are followed in (p71): in a running fight the combat's next round; outside one, the
 * round after this moment of the game clock.
 * @param {{combat?: string|null, round?: number, time: number}} now
 * @returns {{combat: string|null, round: number|null, at: number}}
 */
export const crowdRound = ({ combat = null, round = 0, time }) => (combat
	? { combat, round: (Math.trunc(Number(round)) || 0) + 1, at: Number(time) || 0 }
	: { combat: null, round: null, at: Number(time) || 0 });

/**
 * Whether two orders are followed in the same round (p71): the same round of the same fight, or, outside a fight, given
 * less than a round apart.
 * @param {{combat: string|null, round: number|null, at: number}} a
 * @param {{combat: string|null, round: number|null, at: number}} b
 * @returns {boolean}
 */
export function sameCrowdRound(a, b) {
	if (a?.combat || b?.combat) return a?.combat === b?.combat && Number(a?.round) === Number(b?.round);
	return Math.abs((Number(a?.at) || 0) - (Number(b?.at) || 0)) < CROWD_ROUND_SECONDS;
}

/**
 * Whether two sets of orders say different things. The page gives no test but conflict; orders worded the same, case
 * and spacing aside, agree.
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
export const ordersConflict = (a, b) => String(a ?? "").trim().replace(/\s+/g, " ").toLowerCase()
	!== String(b ?? "").trim().replace(/\s+/g, " ").toLowerCase();

/**
 * The orders on an NPC that a new order cancels with (p71): another character's, for the same round, saying something
 * else, not cancelled already.
 * @param {object[]|null|undefined} kept The NPC's CROWD_FLAG.
 * @param {{by: string, text: string, combat: string|null, round: number|null, at: number}} order
 * @returns {object[]}
 */
export const crowdClashes = (kept, order) => (Array.isArray(kept) ? kept : [])
	.filter((entry) => entry && !entry.cancelled && entry.by !== order.by && sameCrowdRound(entry, order) && ordersConflict(entry.text, order.text));

/**
 * The orders an NPC keeps once a new one is added, those whose round may still come or be clashed with: in a fight, its
 * round not past; outside one, given within the last 2 rounds.
 * @param {object[]|null|undefined} kept
 * @param {object} order
 * @param {{combat?: string|null, round?: number, time: number}} now
 * @returns {object[]}
 */
export function withCrowdOrder(kept, order, now) {
	const live = (Array.isArray(kept) ? kept : []).filter((entry) => entry && entry.id !== order.id && (entry.combat
		? entry.combat === now.combat && Number(entry.round) >= (Number(now.round) || 0)
		: (Number(now.time) || 0) - (Number(entry.at) || 0) < 2 * CROWD_ROUND_SECONDS));
	return [...live, order];
}

/**
 * The order an NPC follows now, if any (p71): not cancelled, and in a running fight for this round of it, or outside
 * one, given within the last 2 rounds (the round it's given in, and the next).
 * @param {object[]|null|undefined} kept
 * @param {{combat?: string|null, round?: number, time: number}} now
 * @returns {object|null}
 */
export function crowdOrderNow(kept, now) {
	const live = (Array.isArray(kept) ? kept : []).filter((entry) => entry && !entry.cancelled);
	if (now.combat) return live.find((entry) => entry.combat === now.combat && Number(entry.round) === Number(now.round)) ?? null;
	return live.find((entry) => !entry.combat && (Number(now.time) || 0) - (Number(entry.at) || 0) < 2 * CROWD_ROUND_SECONDS
		&& (Number(now.time) || 0) >= (Number(entry.at) || 0)) ?? null;
}
