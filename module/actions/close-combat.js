import { postNote } from "../chat/cards.js";
import { cardState } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { askAnswerer, askOrRun } from "../queries.js";
import {
	CAMOUFLAGE_OFF_SECONDS, LIFELINE_ANSWER_TIME, LIFELINE_STATUS, LIFELINE_TIMEOUT, camouflageMoveBreaks, camouflageOff, contestAttacker, lifelineInTime,
	sharesSquare, withinReach
} from "../rules/close-combat.js";
import { sameSide, sizeReach } from "../rules/combat.js";
import { squareKey } from "../rules/grapple.js";
import { SYSTEM_ID } from "../system-id.js";
import { tokenSquares } from "./area.js";
import { removeStatuses } from "./conditions.js";
import { contestState } from "./contest.js";
import { actorSize, tokensAdjacent } from "./grapple.js";
import { actorToken, shownName } from "./scene.js";
import { feetBetween, placeTokens, squareOf } from "./token-moves.js";
import { spycraftDialog } from "../dialogs.js";

/**
 * M83: sneak attacks, stances and close-quarters reactions, the Foundry side (module/rules/close-combat.js). Sneak
 * attack's reach is read by module/actions/attack/damage.js and roll.js, Snake Strike's once per opponent by
 * module/actions/maneuvers.js, Tricky's and Open Stance's free maneuvers by module/actions/stance-moves.js, and Rolling
 * Basics' free Stand Up and Closed Stance's barred step by module/actions/exertion.js. Here:
 * - Lifeline's offer as a hit lands (p35), asked of the Explorer's player before the damage goes on;
 * - Open Stance's draw of the attacker into the holder's square (p191), made on the GM's client;
 * - whether a Closed Stance boxer shares a character's square (p186);
 * - Master of Camouflage's invisibility, and the moves, attacks and drawn weapons that break it for a minute (p75).
 * Page numbers are PDF pages (printed page + 2).
 */

/** The query a player's client asks the Explorer's player or the GM. */
const QUERY = `${SYSTEM_ID}.closeCombat`;

/** The actor flag Master of Camouflage's state is kept in: {on, until}. */
export const CAMOUFLAGE_FLAG = "camouflage";

/* -------------------------------------------- */
/*  Lifeline (p35)                               */
/* -------------------------------------------- */

/**
 * Whether a character holds Lifeline at all. Its rule has uses, so it's never among the effects that apply by
 * themselves (`featEffects`); its own rules say.
 * @param {Actor} actor
 * @returns {boolean}
 */
const holdsLifeline = (actor) => (actor?.system?.rules ?? []).some((rule) => rule.kind === "effect" && rule.key === "lifeline");

/**
 * A character's Lifeline rule with uses left, or null.
 * @param {Actor} actor
 * @returns {Promise<object|null>}
 */
async function lifelineRule(actor) {
	if (!holdsLifeline(actor)) return null;
	const { actorRules, usesLeftFor } = await import("./feat-rules.js");
	const rule = actorRules(actor).find((entry) => entry.kind === "effect" && entry.key === "lifeline");
	if (!rule || (rule.uses && usesLeftFor(actor)(rule) <= 0)) return null;
	return rule;
}

/**
 * Those whose Lifeline may hold a character (p35): the character's own, and for vitality an adjacent teammate's, on the
 * same side of the map.
 * @param {Actor} actor
 * @param {"vitality"|"wounds"} need
 * @returns {Promise<Actor[]>}
 */
async function lifelineHolders(actor, need) {
	const holders = [];
	if (await lifelineRule(actor)) holders.push(actor);
	const own = actorToken(actor);
	if (need !== "vitality" || !own?.parent) return holders;
	for (const token of own.parent.tokens) {
		const other = token.actor;
		if (!other || other === actor || !holdsLifeline(other) || !sameSide(token.disposition, own.disposition)) continue;
		if (!tokensAdjacent(token, own) || !(await lifelineRule(other))) continue;
		holders.push(other);
	}
	return holders;
}

/**
 * What asks for a Lifeline as a special character's hit is planned (module/rules/hits.js planSpecialHit), or null when
 * no one on the map could give one. Each Explorer able to is asked in turn, through their player, and the first to say
 * yes spends a use.
 * @param {Actor} actor The character hit.
 * @returns {((need: "vitality"|"wounds") => Promise<{by: string}|null>)|null}
 */
export function lifelineAsker(actor) {
	const own = actorToken(actor);
	const anyone = holdsLifeline(actor) || Boolean(own?.parent?.tokens.some((token) => token.actor !== actor && holdsLifeline(token.actor)));
	if (!anyone) return null;
	return async (need) => {
		for (const holder of await lifelineHolders(actor, need)) {
			const data = { action: "lifeline", holder: holder.uuid, target: actor.uuid, need };
			const yes = await askAnswerer(holder, QUERY, answer, data, {
				timeout: LIFELINE_TIMEOUT, waiting: t("spycraft.closeCombat.lifelineWaiting", { name: shownName(holder) }), fallback: false
			});
			if (yes) return { by: shownName(holder) };
		}
		return null;
	};
}

/**
 * On the Explorer's player's client: whether to hold the character at 0, and the use it spends.
 * @param {{holder: string, target: string, need: "vitality"|"wounds"}} data
 * @returns {Promise<boolean>}
 */
async function answerLifeline({ holder: holderUuid, target: targetUuid, need }) {
	const [holder, target] = [fromUuidSync(holderUuid), fromUuidSync(targetUuid)];
	if (!holder?.isOwner || !target || !(need in LIFELINE_STATUS)) return false;
	const rule = await lifelineRule(holder);
	if (!rule) return false;
	const { usesLeftFor, spendRuleUses } = await import("./feat-rules.js");
	const left = rule.uses ? usesLeftFor(holder)(rule) : null;
	// The question closes before the hit stops waiting (LIFELINE_TIMEOUT), and a yes after that spends nothing: the hit
	// has gone on without it.
	const started = Date.now();
	const id = `${SYSTEM_ID}-lifeline-${foundry.utils.randomID()}`;
	const timer = setTimeout(() => foundry.applications.instances.get(id)?.close(), LIFELINE_ANSWER_TIME);
	let yes;
	try {
		yes = await spycraftDialog.confirm({
			id,
			window: { title: rule.name },
			content: `<p>${t(`spycraft.closeCombat.lifelineAsk.${need}`, { name: shownName(target) })}</p>`
				+ (left == null ? "" : `<p>${t("spycraft.closeCombat.lifelineLeft", { count: left })}</p>`),
			rejectClose: false
		});
	} finally {
		clearTimeout(timer);
	}
	if (!yes || !lifelineInTime(Date.now() - started)) return false;
	await spendRuleUses(holder, [rule]);
	return true;
}

/* -------------------------------------------- */
/*  Open Stance's draw (p191)                    */
/* -------------------------------------------- */

/**
 * Draw the attacker who missed into the Open Stance holder's square, before the free Grapple or Trip (p191). Refused,
 * with a warning, when the attacker stands beyond the holder's Reach. Off the map, nothing moves.
 * @param {Actor} holder
 * @param {Actor} other The attacker.
 * @returns {Promise<boolean>} Whether the maneuver may go ahead.
 */
export async function pullInto(holder, other) {
	const [own, theirs] = [actorToken(holder), actorToken(other)];
	if (!own || !theirs || own.parent !== theirs.parent) return true;
	const reach = sizeReach(actorSize(holder), own.parent.grid?.distance ?? 5);
	// Read from the tokens' documents, square to square as the grid measures, not from a token still being drawn moving.
	const feet = own.parent.grid?.type === CONST.GRID_TYPES.SQUARE ? feetBetween(own.parent, squareOf(own), squareOf(theirs)) : null;
	if (!withinReach(feet, reach)) {
		warn("spycraft.closeCombat.beyondReach", { name: theirs.name, reach });
		return false;
	}
	const moved = await askOrRun(QUERY, answer, { action: "pull", holder: holder.uuid, other: other.uuid });
	if (moved) await postNote(holder, t("spycraft.closeCombat.pulled", { name: shownName(holder), other: theirs.name }));
	return Boolean(moved);
}

/**
 * On the GM's client: put the attacker in the holder's square. Only the holder's owner may ask.
 * @param {{holder: string, other: string}} data
 * @param {User} user
 * @returns {Promise<boolean>}
 */
async function answerPull({ holder: holderUuid, other: otherUuid }, user) {
	const [holder, other] = [fromUuidSync(holderUuid), fromUuidSync(otherUuid)];
	if (!holder || !other || !holder.testUserPermission(user, "OWNER")) return false;
	const [own, theirs] = [actorToken(holder), actorToken(other)];
	if (!own || !theirs || own.parent !== theirs.parent) return true;
	await placeTokens(own.parent, [{ token: theirs, square: squareOf(own) }], "openStance");
	return true;
}

/* -------------------------------------------- */
/*  Closed Stance (p186)                         */
/* -------------------------------------------- */

/**
 * The squares a token covers with its top-left corner at a square.
 * @param {TokenDocument} token
 * @param {{x: number, y: number}} corner
 * @returns {{x: number, y: number}[]}
 */
const squaresFrom = (token, corner) => Array.from({ length: Math.max(1, Math.round(token.width ?? 1)) }, (_, dx) => (
	Array.from({ length: Math.max(1, Math.round(token.height ?? 1)) }, (__, dy) => ({ x: corner.x + dx, y: corner.y + dy }))
)).flat();

/**
 * Whether an opponent in Closed Stance shares a token's square, so the token takes no bonus 5-ft. step this round
 * (p186). Read where the round's movement began, when known. Square grids only.
 * @param {TokenDocument} token
 * @param {{x: number, y: number}|null} [from] The centre the round's movement began at, in pixels.
 * @param {{x: number, y: number}[]|null} [stops] The squares of the opponents who stop the token (p328): given, only a
 *   boxer in one of them counts, since one flat-footed, stunned and so on holds no one to a Withdraw.
 * @returns {boolean}
 */
export function stepPinned(token, from = null, stops = null) {
	const scene = token?.parent;
	if (!scene?.grid || scene.grid.type !== CONST.GRID_TYPES.SQUARE) return false;
	// An opponent: on the other side, and not a neutral token (as module/actions/exertion.js stoppingSquares reads it).
	const boxers = scene.tokens.filter((other) => other !== token && other.disposition !== token.disposition
		&& other.disposition !== CONST.TOKEN_DISPOSITIONS.NEUTRAL && other.actor?.system?.featEffects?.pinStep);
	if (!boxers.length) return false;
	const size = scene.grid.size;
	const own = from
		? squaresFrom(token, { x: Math.round(from.x / size - (token.width ?? 1) / 2), y: Math.round(from.y / size - (token.height ?? 1) / 2) })
		: tokenSquares(token);
	const keys = own.map(squareKey);
	const holding = stops ? stops.map(squareKey) : null;
	return boxers.some((other) => sharesSquare({ own: keys, boxer: tokenSquares(other).map(squareKey), stops: holding }));
}

/* -------------------------------------------- */
/*  Master of Camouflage (p75)                   */
/* -------------------------------------------- */

/**
 * Whether Master of Camouflage may make a character invisible now: not within a minute of breaking it (p75).
 * @param {Actor} actor
 * @returns {boolean}
 */
export const camouflageReady = (actor) => !camouflageOff(actor?.getFlag?.(SYSTEM_ID, CAMOUFLAGE_FLAG)?.until, game.time.worldTime);

/**
 * Master of Camouflage made the character invisible, so a move, an attack or a drawn weapon takes it away (p75).
 * @param {Actor} actor
 */
export async function noteCamouflaged(actor) {
	if (actor?.isOwner) await actor.setFlag(SYSTEM_ID, CAMOUFLAGE_FLAG, { on: true, until: null });
}

/**
 * Whether a character holds Master of Camouflage.
 * @param {Actor} actor
 * @returns {Promise<boolean>}
 */
async function holdsCamouflage(actor) {
	if (!actor?.system?.rules) return false;
	const { actorRules } = await import("./feat-rules.js");
	return actorRules(actor).some((rule) => rule.kind === "effect" && rule.key === "camouflageInvisible");
}

/**
 * Break Master of Camouflage for a minute (p75): the invisibility it gave goes, and it gives none until the minute is
 * up. Active GM.
 * @param {Actor} actor
 * @param {"move"|"attack"|"draw"} why
 */
export async function breakCamouflage(actor, why) {
	if (!game.user.isActiveGM || !actor || !(await holdsCamouflage(actor))) return;
	const held = actor.getFlag(SYSTEM_ID, CAMOUFLAGE_FLAG) ?? {};
	const until = game.time.worldTime + CAMOUFLAGE_OFF_SECONDS;
	if (held.on && actor.statuses.has("invisible")) {
		await removeStatuses(actor, ["invisible"]);
		await postNote(actor, t(`spycraft.closeCombat.camouflageBroken.${why}`, { name: shownName(actor) }));
	}
	await actor.setFlag(SYSTEM_ID, CAMOUFLAGE_FLAG, { on: false, until });
}

/**
 * The moves that break it: faster than ½ the character's Speed this round, rounded up (p75). Active GM.
 * @param {Combatant} combatant
 * @param {object} changes
 */
async function onCombatantMoved(combatant, changes) {
	const travelled = changes?.system?.travelled;
	if (!game.user.isActiveGM || travelled === undefined) return;
	const actor = combatant.actor;
	if (actor && camouflageMoveBreaks(travelled, actor.system?.speed ?? 0)) await breakCamouflage(actor, "move");
}

/* -------------------------------------------- */
/*  The query                                    */
/* -------------------------------------------- */

/**
 * The query's handler: a Lifeline asked of its player, or Open Stance's draw made by the GM.
 * @param {object} data
 * @param {{user?: User}} [context]
 * @returns {Promise<boolean>}
 */
async function answer(data, { user = game.user } = {}) {
	if (data?.action === "lifeline") return answerLifeline(data);
	if (data?.action === "pull") return answerPull(data, user);
	return false;
}

/** Hook up the query and what breaks Master of Camouflage. Called during init. */
export function registerCloseCombat() {
	CONFIG.queries[QUERY] = answer;
	// An attack card breaks it for its maker, as does a contest that's an attack action (a Grapple, a Disarm, a Taunt,
	// Threaten or Trip), and a drawn weapon for its holder (p75).
	Hooks.on("createChatMessage", (message) => {
		if (!game.user.isActiveGM) return;
		const state = cardState(message);
		const uuid = state?.attack ? state.actor : contestAttacker(contestState(message));
		if (!uuid) return;
		breakCamouflage(fromUuidSync(uuid), "attack").catch((error) => console.error(error));
	});
	Hooks.on("updateItem", (item, changes) => {
		if (!game.user.isActiveGM || changes?.system?.ready !== "drawn" || !(item.parent instanceof Actor)) return;
		breakCamouflage(item.parent, "draw").catch((error) => console.error(error));
	});
	Hooks.on("updateCombatant", (combatant, changes) => {
		onCombatantMoved(combatant, changes).catch((error) => console.error(error));
	});
}
