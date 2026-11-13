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
