/**
 * M147: the three class abilities M126 left as counters, the pure side (module/actions/class-extras.js,
 * module/actions/doppelganger.js):
 * - The Switcheroo (Transporter, p85): lost cargo was a decoy; Analysis (Wis) DC 15 spots it, no sooner than 1 minute
 *   after, and the real cargo takes 1 hour to fetch.
 * - Crowd Control (Counter-Terrorist, p71): up to 10 × the Charisma score of non-combatant standard NPCs follow one set
 *   of orders next round; conflicting orders to the same NPCs cancel.
 * - Doppelganger (Faceman, p37): a 1,000 Faces persona played with the target's own sheet, without gadgets, what's
 *   built in or another Faceman's copy.
 */
import { TIME_UNITS } from "./time.js";

/* -------------------------------------------- */
/*  The Switcheroo (p85)                         */
/* -------------------------------------------- */

/** The card flag of a revealed decoy: {holder, cargo, at, spotted, fetched}. */
export const SWITCHEROO_CARD = "switcheroo";

/** The check that spots the decoy, how long it can't be made, and the time the real cargo takes to fetch (p85). */
export const SWITCHEROO = Object.freeze({
	skill: "analysis",
	attribute: "wis",
	dc: 15,
	wait: TIME_UNITS.minute,
	fetch: TIME_UNITS.hour
});

/**
 * The seconds of game time before the decoy may be spotted (p85): none once a minute has passed since it was revealed.
 * @param {number} at The game clock when the Switcheroo was used, in seconds.
 * @param {number} now The game clock now.
 * @returns {number}
 */
export function switcherooWait(at, now) {
	const since = (Number(now) || 0) - (Number(at) || 0);
	return Math.max(0, Math.ceil(SWITCHEROO.wait - since));
}

/* -------------------------------------------- */
/*  Crowd Control (p71)                          */
/* -------------------------------------------- */

/** The flag on an NPC given Crowd Control's orders: {by, byName, order, combat, round, scene, card}[]. */
export const CROWD_FLAG = "crowdOrders";

/** How many NPCs each point of Charisma commands (p71). */
export const CROWD_PER_CHARISMA = 10;

/**
 * How many NPCs Crowd Control commands at once (p71): 10 × the Charisma score.
 * @param {number} charisma The score, not the modifier.
 * @returns {number}
 */
export const crowdLimit = (charisma) => CROWD_PER_CHARISMA * Math.max(0, Math.trunc(Number(charisma)) || 0);

/**
 * Whether Crowd Control may command these characters (p71): standard NPCs who aren't fighting, up to 10 × the Charisma
 * score of them, a crowd counting as the people it stands for.
 * @param {{npc: boolean, special: boolean, fighting: boolean, crowd?: number}[]} targets
 * @param {number} charisma
 * @returns {{count: number, limit: number, problem: ""|"none"|"npcsOnly"|"special"|"fighting"|"many"}}
 */
export function crowdTargets(targets, charisma) {
	const list = targets ?? [];
	const limit = crowdLimit(charisma);
	const count = list.reduce((sum, target) => sum + Math.max(1, Math.trunc(Number(target.crowd)) || 1), 0);
	const problem = !list.length ? "none"
		: list.some((target) => !target.npc) ? "npcsOnly"
			: list.some((target) => target.special) ? "special"
				: list.some((target) => target.fighting) ? "fighting"
					: count > limit ? "many" : "";
	return { count, limit, problem };
}

/**
 * When Crowd Control's orders are followed (p71): the round after the one they're given, in a started fight; outside
 * one, the scene they're given in, which the GC plays out.
 * @param {{combat?: string|null, round?: number, scene: string}} now
 * @returns {{combat: string|null, round: number|null, scene: string}}
 */
export function crowdFollowed({ combat = null, round = 0, scene }) {
	return combat ? { combat, round: (Math.trunc(Number(round)) || 0) + 1, scene: String(scene) } : { combat: null, round: null, scene: String(scene) };
}

/**
 * The orders an NPC still follows (p71): those for this round of a fight, or not yet past it, and outside a fight those
 * given this scene. Cancelled ones are left out.
 * @param {object[]|undefined} kept The NPC's CROWD_FLAG.
 * @param {{combat?: string|null, round?: number, scene: string}} now
 * @returns {object[]}
 */
export function crowdOrdersNow(kept, { combat = null, round = 0, scene }) {
	return (kept ?? []).filter((entry) => entry && !entry.cancelled && (entry.combat
		? entry.combat === combat && Number(entry.round) >= Number(round)
		: !combat && String(entry.scene) === String(scene)));
}

/**
 * The orders another character gave these NPCs that a new set would meet (p71): still to be followed, by someone else.
 * Whether they conflict is the player's to say.
 * @param {object[]|undefined} kept The NPC's CROWD_FLAG.
 * @param {string} by The new orders' giver.
 * @param {{combat?: string|null, round?: number, scene: string}} now
 * @returns {object[]}
 */
export const crowdRivals = (kept, by, now) => crowdOrdersNow(kept, now).filter((entry) => entry.by !== by);

/**
 * An NPC's orders once a new set is given: the new one added, and when it conflicts with others, every set those
 * givers gave for the same round cancelled, the new one too (p71: all of those uses are spent, and cancel out).
 * @param {object[]|undefined} kept
 * @param {object} entry The new orders.
 * @param {{conflicts: string[]}} options The givers whose orders the new set conflicts with.
 * @returns {object[]}
 */
export function withCrowdOrders(kept, entry, { conflicts = [] } = {}) {
	const clash = new Set(conflicts);
	const same = (other) => (other.combat ?? null) === (entry.combat ?? null) && (entry.combat ? other.round === entry.round : String(other.scene) === String(entry.scene));
	const cancelled = clash.size > 0;
	return [
		...(kept ?? []).filter(Boolean).map((other) => (cancelled && clash.has(other.by) && same(other) ? { ...other, cancelled: true } : other)),
		{ ...entry, ...(cancelled ? { cancelled: true } : {}) }
	];
}

/* -------------------------------------------- */
/*  Doppelganger (p37)                           */
/* -------------------------------------------- */

/** The flag on a Doppelganger's copy: {faceman, source, persona, mission}. */
export const DOPPELGANGER_FLAG = "doppelganger";

/** The fields an owned item points with at the item it's installed in, loaded into or housed in. */
const ATTACHED = Object.freeze(["installedIn", "weapon", "housing", "includedWith"]);

/** The item flag of what's built into a character: an augmented item or a natural attack (Test Subject, p27, p448). */
const FITTED = "fitted";

/**
 * The items a Doppelganger leaves off the copy (p37): gadgets, being Mechanisms, the Housings they're in and the items
 * built into them (a miniature gear pick, a Proteus's second Housing); what's built into the character, augmented or a
 * natural attack (the `fitted` flag); and whatever is installed in, loaded into or housed in any of those. The Faceman
 * who has the same built in may keep it, which is the GC's to give back.
 * @param {{_id: string, type: string, system?: object, flags?: object}[]} items An actor's items as data.
 * @param {string} systemId
 * @returns {Set<string>} Their ids.
 */
export function doppelgangerDropped(items, systemId) {
	const list = items ?? [];
	const ids = new Set(list.map((item) => item._id));
	const dropped = new Set(list.filter((item) => item.flags?.[systemId]?.[FITTED]).map((item) => item._id));
	for (const item of list.filter((entry) => entry.type === "mechanism")) {
		dropped.add(item._id);
		const { housing, choice } = item.system ?? {};
		if (housing && ids.has(housing)) dropped.add(housing);
		if (choice && ids.has(choice)) dropped.add(choice);
	}
	let grew = true;
	while (grew) {
		grew = false;
		for (const item of list) {
			if (dropped.has(item._id)) continue;
			if (ATTACHED.some((field) => dropped.has(item.system?.[field]))) {
				dropped.add(item._id);
				grew = true;
			}
		}
	}
	return dropped;
}

/**
 * Why a character can't be copied (p37), or "": another species (an animal), or another Faceman's copy, whose
 * Doppelganger can't be copied.
 * @param {{category?: string, copy?: boolean}} target
 * @returns {""|"species"|"copy"}
 */
export function doppelgangerBar({ category = "", copy = false } = {}) {
	if (copy) return "copy";
	return category === "animal" ? "species" : "";
}

/**
 * Whether the persona's level is held to the Faceman's class level (p37): the target's career level is the higher.
 * What the higher levels give is the GC's to strike from the copy.
 * @param {number} targetLevel An agent's career level, or an NPC's Threat Level.
 * @param {number} classLevel The Faceman's class level.
 * @returns {boolean}
 */
export const doppelgangerCapped = (targetLevel, classLevel) => (Number(targetLevel) || 0) > (Number(classLevel) || 0);

/**
 * The copy's data (p37): the target's own sheet, without gadgets or what's built in (doppelgangerDropped), the target's active effects (their conditions, not
 * their sheet) or the system's flags on them, and with its own.
 * @param {object} data The target's toObject().
 * @param {object} input
 * @param {string} input.systemId
 * @param {object} input.flag The copy's DOPPELGANGER_FLAG.
 * @param {string} input.name The copy's name in the actors list.
 * @param {string} [input.tokenName] Its tokens' name, the target's own by default, so the persona looks like them.
 * @param {object} input.ownership
 * @returns {object}
 */
export function doppelgangerData(data, { systemId, flag, name, tokenName = data?.name ?? name, ownership }) {
	const { _id, folder: _folder, sort: _sort, _stats, ...rest } = data ?? {};
	const flags = { ...(rest.flags ?? {}) };
	delete flags[systemId];
	const dropped = doppelgangerDropped(rest.items ?? [], systemId);
	return {
		...rest,
		name,
		ownership,
		items: (rest.items ?? []).filter((item) => !dropped.has(item._id)),
		effects: [],
		prototypeToken: { ...(rest.prototypeToken ?? {}), name: tokenName, actorLink: true },
		flags: { ...flags, [systemId]: { [DOPPELGANGER_FLAG]: flag } }
	};
}
