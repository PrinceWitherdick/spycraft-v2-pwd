/**
 * M89: cover that's better than it looks, the Foundry side (pure parts in module/rules/cover-feats.js).
 *
 * - A character's cover (coverParts): a hostage they hold, their side's cover, walls and the vehicle they ride (p347),
 *   as the attack dialog, the targeting readout, blast saves and Superior Cover all read it.
 * - Aquatic Training's and Home Turf's rises (p208–209) are `coverRise` effects in the `cover` scope, with a `when` like
 *   any rule's. coverRulesOf reads them: those that apply count, and those it can't decide are boxes in the attack
 *   dialog (the target's) and the Reflex save dialog (the character's own rules, read with the save's scope). A likely
 *   one starts ticked, and readouts that ask nobody count it.
 * - Superior Cover (p177): hunkering down reads the character's cover now for the DR it offers. The GC's client
 *   reads it again as tokens move and statuses change, and ends the DR once no cover is left.
 */
import { SYSTEM_ID } from "../system-id.js";
import { t } from "../i18n.js";
import { postNote } from "../chat/cards.js";
import { COVER } from "../rules/combat.js";
import { HUNKER_MARK, hunkerHolds, raisedCover, stackedCover } from "../rules/cover-feats.js";
import { EFFECTS, ruleEffects } from "../rules/feat-rules.js";
import { hasCondition } from "./conditions.js";
import { activeMarks, actorRules, registerActionPart, rollerContext } from "./feat-rules.js";
import { grappleOf } from "./grapple.js";
import { wallCover } from "./map-reading.js";
import { actorToken } from "./scene.js";
import { opponentsOf, sideCoverParts } from "./team-rules.js";
import { aboardCoverOf } from "./vehicle-qualities.js";
import { deletionUpdate } from "../foundry-compat.js";

/** Where Superior Cover keeps the cover it read and where the token stood (p177). */
const HUNKER_FLAG = "hunker";

/** The effects' scope that changes a character's cover (coverRise, M89). */
export const COVER_SCOPE = "cover";

/** No cover from a character's side. */
const NO_SIDE_COVER = Object.freeze({ steps: 0, ignored: 0, other: 0, personal: 0, scenery: 0 });

/**
 * A character's cover from a hostage they hold, their side, walls and the vehicle they ride (p344, p347, p295–296):
 * the best personal cover and the best scenery cover, added together.
 * @param {Actor|null} actor
 * @param {Token|null} token The character's token on the canvas.
 * @param {object} [options]
 * @param {number} [options.walls=0] The walls' cover between them and the attacker or blast, in quarters.
 * @param {Token[]} [options.side] sideOf(token), when already read.
 * @param {Function} [options.holders] cachedHolders(), shared by many targets, so each side's holders are read once.
 * @param {boolean} [options.halveShield=false] The attacker counts a hostage as ¼ cover, not ½ (halveShieldCover).
 * @returns {{hostage: number, side: {steps: number, ignored: number, other: number, personal: number, scenery: number},
 *   personal: number, scenery: number, steps: number}} In quarters.
 */
export function coverParts(actor, token, { walls = 0, side = undefined, holders = undefined, halveShield = false } = {}) {
	// A pinned character is a hostage, ½ cover for whoever holds them (p344).
	const holding = actor ? grappleOf(actor).holding.some((uuid) => hasCondition(fromUuidSync(uuid), "pinned")) : false;
	const hostage = holding ? (halveShield ? 1 : 2) : 0;
	// Their side may give them cover wherever they stand (Horde Basics, Portable Cover, p176, p51).
	const sideCover = token ? sideCoverParts(token, side, holders) : NO_SIDE_COVER;
	// Personal cover in the square and scenery cover between add up, at most total cover (p347).
	const stacked = stackedCover({ hostage, sidePersonal: sideCover.personal, sideScenery: sideCover.scenery, walls, aboard: aboardCoverOf(actor) });
	return { hostage, side: sideCover, ...stacked };
}

/**
 * The rules that make a character's cover better (`cover` effects: Aquatic Training, Home Turf, p208–209), as the
 * moment reads them. With `ticked`, the asked ones apply when ticked, as after a dialog; without, the likely ones do,
 * as readouts that ask nobody take them.
 * @param {Actor|null|undefined} actor
 * @param {object} [options]
 * @param {Set<string>|null} [options.ticked] The boxes ticked.
 * @returns {{rises: number, offered: import("../rules/feat-rules.js").OfferedRule[]}} How many rises apply, and the
 *   rules a dialog asks about.
 */
export function coverRulesOf(actor, { ticked = null } = {}) {
	const rules = actor ? actorRules(actor) : [];
	if (!rules.some((rule) => rule.kind === "effect" && EFFECTS[rule.key]?.scope === COVER_SCOPE)) return { rises: 0, offered: [] };
	const context = rollerContext(actor, { rules });
	let read = ruleEffects(rules, COVER_SCOPE, context, { ticked: ticked ?? new Set() });
	const offered = read.offered;
	if (!ticked && offered.some((entry) => entry.likely)) {
		read = ruleEffects(rules, COVER_SCOPE, context, { ticked: new Set(offered.filter((entry) => entry.likely).map((entry) => entry.ref)) });
	}
	return { rises: Number(read.effects.coverRise) || 0, offered };
}

/**
 * The cover a character has now against their opponents (p347), for Superior Cover: their personal cover (a hostage,
 * their side's) and the best scenery cover between them and any opponent in the fight on the map (walls, the vehicle
 * they ride, Portable Cover), with the rises that likely apply.
 * @param {Actor} actor
 * @returns {number} Quarters.
 */
export function coverNow(actor) {
	const doc = actorToken(actor);
	const token = doc?.object ?? null;
	let walls = 0;
	if (token) for (const other of opponentsOf(doc)) walls = Math.max(walls, wallCover(other, token) ?? 0);
	return ownCover(actor, token, walls);
}

/**
 * A character's cover with the walls between them and something else (coverParts), with the rises that likely apply.
 * Blast saves start from it (module/actions/area.js).
 * @param {Actor} actor
 * @param {Token|null} token The character's token on the canvas.
 * @param {number} walls The walls' cover, in quarters.
 * @param {Function} [holders] cachedHolders(), shared by many targets, so each side's holders are read once.
 * @returns {number} Quarters.
 */
export function ownCover(actor, token, walls = 0, holders = undefined) {
	return raisedCover(coverParts(actor, token, { walls, holders }).steps, coverRulesOf(actor).rises);
}

/**
 * Hunkering down (Superior Cover, p177): the cover read now offers its Reflex bonus as the DR, and is kept with where
 * the token stands so a later move can be told.
 * @param {Actor} actor
 * @returns {{read: number, inputValue: number}}
 */
function prepareHunker(actor) {
	const read = coverNow(actor);
	return { read, inputValue: COVER[read]?.reflex ?? 0 };
}

/**
 * @param {Actor} actor
 * @param {object} _rule
 * @param {{read: number}} state
 */
async function runHunker(actor, _rule, state) {
	const doc = actorToken(actor);
	await actor.setFlag(SYSTEM_ID, HUNKER_FLAG, { read: state.read, x: doc?.x ?? null, y: doc?.y ?? null });
}

/**
 * End Superior Cover's DR once the character has no cover left (p177). Run on the GC's client.
 * @param {Actor} actor
 * @returns {Promise<boolean>} Whether it ended.
 */
export async function recheckHunker(actor) {
	if (!actor?.isOwner || !activeMarks(actor).includes(HUNKER_MARK)) return false;
	const state = actor.getFlag(SYSTEM_ID, HUNKER_FLAG) ?? {};
	const doc = actorToken(actor);
	const moved = Boolean(doc && Number.isFinite(state.x) && (doc.x !== state.x || doc.y !== state.y));
	if (hunkerHolds({ read: Number(state.read) || 0, now: coverNow(actor), moved })) return false;
	await actor.update({
		"system.marks": (actor.system.marks ?? []).filter((mark) => mark.key !== HUNKER_MARK),
		...deletionUpdate(`flags.${SYSTEM_ID}.${HUNKER_FLAG}`)
	});
	await postNote(actor, t("spycraft.coverFeats.hunkerEnds", { name: actor.name }));
	return true;
}

/** Whether a recheck is running, and whether another change came while it did. */
let rechecking = false;
let recheckAgain = false;

/**
 * Read the characters on the canvas hunkered down again: once however many changes come together, and one at a time,
 * so no two reads end the same Superior Cover. A change during a read runs one more read after it.
 */
function queueRecheck() {
	if (!game.user.isActiveGM) return;
	if (rechecking) {
		recheckAgain = true;
		return;
	}
	rechecking = true;
	Promise.resolve().then(async () => {
		try {
			do {
				recheckAgain = false;
				if (!canvas.ready) break;
				const hunkered = canvas.tokens.placeables.filter((token) => token.actor && activeMarks(token.actor).includes(HUNKER_MARK));
				for (const token of hunkered) await recheckHunker(token.actor).catch((error) => console.error(error));
			} while (recheckAgain);
		} finally {
			rechecking = false;
		}
	});
}

/** The statuses whose change may take cover away: flat-footed ends Portable Cover's (p51), a pinned hostage's goes. */
const COVER_STATUSES = ["flatFooted", "pinned", "dead", "unconscious", "dying"];

export function registerCoverFeats() {
	registerActionPart({ field: "hunker", prepare: prepareHunker, run: runHunker });
	// A token's move changes the walls between it and others; it's read once the token has finished moving.
	Hooks.on("moveToken", (token) => {
		if (!game.user.isActiveGM || token.parent !== canvas.scene) return;
		Promise.resolve(token.object?.movementAnimationPromise).catch(() => null).then(queueRecheck);
	});
	for (const hook of ["createActiveEffect", "deleteActiveEffect"]) {
		Hooks.on(hook, (effect) => {
			if (COVER_STATUSES.some((status) => effect.statuses?.has(status))) queueRecheck();
		});
	}
}
