/**
 * Applying hits at the table (M152): who may apply a damage card's hit, what a hit changed so the GC can take it back,
 * which cards are still waiting on someone, which save cards fold into a line, and an attack card turned on another
 * target. Pure functions; the Foundry side is module/actions/apply-hit.js, module/actions/hit-undo.js and
 * module/chat/waiting.js. None of this is a rule from the book: the book has the GC apply every hit (p331), and these
 * let the table share that work.
 */

/** Areas whose damage goes out from the area card to everyone caught, the target included, not from the damage card. */
export const AREA_DAMAGE = Object.freeze(new Set(["blast", "cone", "cluster"]));

/** The world setting `playersApply`: players apply none of their hits, their own (the default), or theirs as they roll damage. */
export const PLAYERS_APPLY = Object.freeze(["off", "own", "auto"]);

/** The default for `playersApply` (the combat plan's Q1). */
export const PLAYERS_APPLY_DEFAULT = "own";

/**
 * Why a user may not apply a damage card's hit to its bound target, or null when they may.
 * The GC applies anything. A player, with the setting on, applies a hit they rolled (they own the card and its attacker)
 * or one that lands on a character of theirs, and only to the card's own target: area cards, hits through cover, hits
 * aimed at a carried item, "apply to selected", halving and doubling stay the GC's.
 * @param {object} input
 * @param {string} input.setting `playersApply`.
 * @param {boolean} input.isGM
 * @param {boolean} input.ownsCard The user owns the damage card.
 * @param {boolean} input.ownsAttacker The user owns the card's attacker.
 * @param {boolean} input.ownsTarget The user owns the card's target.
 * @param {boolean} input.hasTarget The card names a target that can take damage.
 * @param {boolean} input.applied The target has taken this card's hit already.
 * @param {boolean} [input.heldInstead] A hold took the damage's place (Trick Shot, p185).
 * @param {boolean} [input.area] A blast, cone or cluster, applied from its area card.
 * @param {boolean} [input.cover] The hit must get through the target's cover first (p347).
 * @param {boolean} [input.aimItem] The hit is aimed at an item the target carries (p331).
 * @returns {string|null} A localization key under spycraft.applyHit.refused, or null.
 */
export function applyHitRefusal({ setting, isGM, ownsCard, ownsAttacker, ownsTarget, hasTarget, applied, heldInstead = false, area = false, cover = false, aimItem = false }) {
	if (!hasTarget) return "noTarget";
	if (applied) return "applied";
	if (heldInstead) return "held";
	if (isGM) return null;
	if (area || cover || aimItem) return "gcOnly";
	if (!PLAYERS_APPLY.includes(setting) || setting === "off") return "off";
	if ((ownsCard && ownsAttacker) || ownsTarget) return null;
	return "notYours";
}

/**
 * Whether a damage card applies itself as it's rolled: a player's own hit (`playersApply` "auto"), or the GC's
 * (`gcAutoApply`, M217), on a bound target they may apply it to, when it's a plain hit (plainHit). A boost is a choice
 * too, but one the setting gives up: the hit lands as rolled.
 * @param {object} input
 * @param {string} input.setting `playersApply`.
 * @param {boolean} [input.gcAuto] `gcAutoApply`.
 * @param {boolean} input.isGM
 * @param {boolean} input.mayApply applyHitRefusal gave null.
 * @returns {boolean}
 */
export function appliesItself({ setting, gcAuto = false, isGM, ...hit }) {
	return (isGM ? gcAuto : setting === "auto") && plainHit(hit);
}

/**
 * Whether a hit can be applied with nothing left to choose or work out first: no area, cover or carried item in the way,
 * no critical that could buy an injury, no acid's carried items to pick, no vengeance of Gun-Fu's.
 * @param {object} input
 * @param {boolean} input.mayApply applyHitRefusal gave null.
 * @param {boolean} [input.injuryChoice] The critical could buy a critical injury instead of wounds (p331).
 * @param {boolean} [input.acidChoice] Acid on a threat may pick carried items first (p335).
 * @param {boolean} [input.vengeance] Gun-Fu's vengeance may take the damage's place (p86).
 * @param {boolean} [input.special] It's an area's, must get through cover, or is aimed at a carried item.
 * @returns {boolean}
 */
export function plainHit({ mayApply, injuryChoice = false, acidChoice = false, vengeance = false, special = false }) {
	return Boolean(mayApply && !injuryChoice && !acidChoice && !vengeance && !special);
}

/* -------------------------------------------- */
/*  Undo                                         */
/* -------------------------------------------- */

/**
 * The values a hit's update will overwrite, read before it's written, and the values it writes.
 * @param {Record<string, unknown>} update Flat paths, such as "system.vitality.value", to their new values.
 * @param {(path: string) => unknown} read The actor's value at a path now.
 * @returns {{before: Record<string, unknown>, after: Record<string, unknown>}} Copies, safe to store on a message.
 */
export function hitSnapshot(update, read) {
	const before = {};
	const after = {};
	for (const [path, value] of Object.entries(update ?? {})) {
		before[path] = copy(read(path));
		after[path] = copy(value);
	}
	return { before, after };
}

/**
 * A plain copy of a stored value; undefined stays undefined, so a field the hit created can be told apart.
 * @param {unknown} value
 * @returns {unknown}
 */
const copy = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

/**
 * Whether two stored values are the same, as JSON.
 * @param {unknown} a
 * @param {unknown} b
 * @returns {boolean}
 */
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * A record's fields as flat paths. Stored on a message, a record's dotted keys come back expanded into nested objects
 * ({"system.vitality.damage": 6} as {system: {vitality: {damage: 6}}}), so they're flattened again to the stored
 * values' paths. Arrays and empty objects are values of their own.
 * @param {Record<string, unknown>|null|undefined} fields
 * @param {string} [prefix]
 * @returns {Record<string, unknown>}
 */
export function recordPaths(fields, prefix = "") {
	const flat = {};
	for (const [key, value] of Object.entries(fields ?? {})) {
		const path = prefix ? `${prefix}.${key}` : key;
		const plain = value !== null && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length;
		if (plain) Object.assign(flat, recordPaths(value, path));
		else flat[path] = value;
	}
	return flat;
}

/**
 * The paths a hit wrote that hold something else now: something changed the actor since, so putting the old values back
 * would undo that too.
 * @param {Record<string, unknown>} after What the hit wrote, flat or as stored (recordPaths).
 * @param {(path: string) => unknown} read
 * @returns {string[]}
 */
export function changedSince(after, read) {
	return Object.entries(recordPaths(after)).filter(([path, value]) => !same(read(path), value)).map(([path]) => path);
}

/**
 * The update that puts a hit's fields back as they were. A field the hit wrote that had no value before (which a stored
 * record leaves out of `before`) goes back to null, unless a field holding it is put back already: an object the hit
 * wrote where there was null goes back whole, and nulling a path inside it too would write into that null.
 * @param {Record<string, unknown>} before Flat or as stored (recordPaths).
 * @param {Record<string, unknown>} [after] What the hit wrote.
 * @returns {Record<string, unknown>}
 */
export function restoreUpdate(before, after = {}) {
	const old = recordPaths(before);
	const within = (path) => Object.keys(old).some((parent) => path.startsWith(`${parent}.`));
	const created = Object.keys(recordPaths(after)).filter((path) => !(path in old) && !within(path));
	return Object.fromEntries([...Object.entries(old), ...created.map((path) => [path, undefined])].map(([path, value]) => [path, value ?? null]));
}

/**
 * What one undo entry records of a hit on one character.
 * @typedef {object} UndoEntry
 * @property {string} actor The character's UUID.
 * @property {string} name
 * @property {Record<string, unknown>} before The fields as they were.
 * @property {Record<string, unknown>} after The fields as the hit left them.
 * @property {string[]} added Statuses the hit gave that the character didn't have.
 * @property {string[]} removed Statuses the hit took away.
 * @property {string} [source] What dealt it: a damage card's id, or another key.
 * @property {string} [fluid] The fluid Initiative source the hit's cost went under.
 * @property {string[]} saves The save cards the hit posted.
 * @property {string} [acid] The lingering acid it started (module/actions/hazards.js).
 * @property {boolean} [burning] It set the character alight.
 */

/**
 * Why the GC may not undo a hit's report, or null when they may.
 * @param {object} input
 * @param {boolean} input.undone It was undone already.
 * @param {boolean} input.gone A character it hit no longer exists.
 * @param {boolean} input.laterHit A later hit's report on one of its characters still stands.
 * @param {string[]} input.changed Fields it wrote that hold something else now (changedSince).
 * @param {boolean} input.savesResolved One of the save cards it posted has been resolved.
 * @returns {string|null} A key under spycraft.hitUndo.refused, or null.
 */
export function undoRefusal({ undone, gone, laterHit, changed, savesResolved }) {
	if (undone) return "undone";
	if (gone) return "gone";
	if (laterHit) return "laterHit";
	if (savesResolved) return "saveResolved";
	if (changed.length) return "changed";
	return null;
}

/**
 * A damage card's applied list with one target taken off, for an undone hit.
 * @param {{uuid: string, name: string}[]} applied
 * @param {string} uuid
 * @returns {{uuid: string, name: string}[]}
 */
export const unapplied = (applied, uuid) => (applied ?? []).filter((entry) => entry.uuid !== uuid);

/* -------------------------------------------- */
/*  What's waiting                               */
/* -------------------------------------------- */

/**
 * Kinds of card the waiting list names, in the order it lists them.
 */
export const WAITING_KINDS = Object.freeze(["damage", "cover", "area", "save", "contest", "refresh"]);

/**
 * A card that may be waiting on someone, as module/chat/waiting.js reads it from its flags.
 * @typedef {object} WaitingCard
 * @property {string} id The message's id.
 * @property {"damage"|"cover"|"area"|"save"|"contest"|"refresh"} kind
 * @property {number} time When it was posted.
 * @property {string} label What it's about, for the entry.
 * @property {boolean} pending It's still waiting on someone.
 * @property {boolean} [mine] It waits on this user (a contest roll, a save they may boost, a Refresh they may take).
 * @property {string[]} [who] Who hasn't rolled, for a contest.
 */

/**
 * The cards waiting in a fight, for the list at the head of the combat window. A GC sees every card posted since the
 * fight was created that still waits; a player sees only those that wait on them.
 * @param {WaitingCard[]} cards
 * @param {object} input
 * @param {boolean} input.isGM
 * @param {number} input.since When the fight was created; older cards aren't its business.
 * @param {number} [input.limit=8] The most entries shown; the list says how many more there are.
 * @returns {{entries: WaitingCard[], more: number, total: number}}
 */
export function waitingEntries(cards, { isGM, since, limit = 8 }) {
	const order = (card) => WAITING_KINDS.indexOf(card.kind);
	const shown = cards
		.filter((card) => card.pending && card.time >= since && (isGM || card.mine))
		.sort((a, b) => order(a) - order(b) || a.time - b.time);
	return { entries: shown.slice(0, limit), more: Math.max(0, shown.length - limit), total: shown.length };
}

/* -------------------------------------------- */
/*  Fewer save cards                             */
/* -------------------------------------------- */

/**
 * Whether a special character's save against an area folds into a line on the area card instead of posting a card of
 * its own (M152): it passed, and nothing on it is left for anyone to do: no threat for the roller to activate, no error
 * for the GC, and no consequence of a success to resolve. A save still worth a click stays a card (the combat plan's Q5).
 * @param {{success: boolean|null, canActivateThreat?: boolean, canActivateError?: boolean}} outcome From cardOutcome.
 * @param {{consequence?: {onSuccess?: unknown}|null}} save The card's save.
 * @returns {boolean}
 */
export function foldsSave(outcome, save) {
	return outcome?.success === true && !outcome.canActivateThreat && !outcome.canActivateError && !save?.consequence?.onSuccess;
}

/* -------------------------------------------- */
/*  The wrong target                             */
/* -------------------------------------------- */

/**
 * Why the GC may not turn an attack card on another target, or null when they may: before damage is rolled, on a
 * single-target attack against a character's Defense.
 * @param {object|null} state The attack card's state.
 * @param {{sameTarget: boolean, hasTarget: boolean}} input
 * @returns {string|null} A key under spycraft.retarget.refused, or null.
 */
export function retargetRefusal(state, { sameTarget, hasTarget }) {
	const attack = state?.attack;
	if (!attack || attack.purpose !== "attack" || state.dc == null) return "notAttack";
	if (!hasTarget) return "noTarget";
	if (sameTarget) return "sameTarget";
	if (attack.damageMessage) return "damageRolled";
	if (attack.targets || attack.aimItem || attack.missile || attack.aim || attack.indirect || attack.lockOn || state.contest) return "notSingle";
	return null;
}

/**
 * An attack card's state turned on another target (M152): its DC is the new target's Defense plus their cover, and the
 * range modifier is the new distance's, the bonus moving by the difference.
 * @param {object} state
 * @param {object} target
 * @param {string} target.uuid
 * @param {string} target.name
 * @param {number} target.defense Their Defense against this attack, as defenseFor reads it.
 * @param {number} target.cover The Defense their cover gives.
 * @param {number|null} target.range The range modifier at the new distance; null leaves the card's.
 * @param {boolean} target.adjacent Within 5 ft.
 * @returns {object}
 */
export function retargetedState(state, { uuid, name, defense, cover, range, adjacent }) {
	const modifiers = [...(state.modifiers ?? [])];
	let bonus = state.bonus ?? 0;
	if (Number.isFinite(range)) {
		const index = modifiers.findIndex((entry) => entry.label === "range");
		const old = index >= 0 ? Number(modifiers[index].value) || 0 : 0;
		bonus += range - old;
		if (index >= 0) modifiers[index] = { ...modifiers[index], value: range };
		else if (range) modifiers.push({ label: "range", value: range });
	}
	const { coverIgnored: _ignored, coverParts: _parts, ...kept } = state.attack.target ?? {};
	return {
		...state,
		bonus,
		modifiers,
		dc: defense + cover,
		attack: { ...state.attack, target: { ...kept, uuid, name, cover, adjacent: Boolean(adjacent) } }
	};
}
