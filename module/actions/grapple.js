import { postNote } from "../chat/cards.js";
import { damageCardState, postDamageCard, registerDamageControls } from "../chat/damage-card.js";
import { formatList, t, warn } from "../i18n.js";
import { ANSWER_TIMEOUT, askActiveGm, askAnswerer } from "../queries.js";
import { DAMAGE_KINDS } from "../rules/damage.js";
import {
	GRAPPLE,
	GRAPPLE_RECORD_FLAG,
	anyoneHeld,
	availableBenefits,
	benefitCount,
	benefitEffect,
	benefitNeedsMet,
	canGrapple,
	exitSquares,
	flingSquares,
	freeNeighbours,
	freeTrickOpponents,
	grappleGroup,
	grappleModifiers,
	grappleRecord,
	grapplerLimit,
	grapplingWith,
	headButtFlash,
	inGrapple,
	joinBlock,
	moveReach,
	releaseHold,
	sameCount,
	squareKey,
	startOutcome,
	takeHold,
	withModifier,
	withoutGone
} from "../rules/grapple.js";
import { attackKind } from "../rules/combat.js";
import { NATURAL_KIND_FLAG, naturalGrappleRanges } from "../rules/npc-qualities.js";
import { ROUNDS_PER_MINUTE } from "../rules/areas.js";
import { atemiLoss } from "../rules/hit-triggers.js";
import { SLEEPER_HOLD, clobberPenalty, clobberWeaponHits, sleeperMinutes, sleeperUse } from "../rules/holds.js";
import { nearSquare } from "../rules/movement.js";
import { SYSTEM_ID } from "../system-id.js";
import { tokenSquares } from "./area.js";
import { standardDamage } from "./attack.js";
import { chooseOption } from "./check.js";
import { takeAction } from "./combat-actions.js";
import { actorRules, registerActionPart } from "./feat-rules.js";
import { addStatuses, hasCondition, heldByAnother, removeStatuses } from "./conditions.js";
import { contestsOf, postContest, registerContestKind } from "./contest.js";
import { combatantOf } from "./initiative.js";
import { moveWalled, readsMap } from "./map-reading.js";
import { actorToken, goneActorUuid, shownName } from "./scene.js";
import { drawnWeapons, dropWeapon as dropReady, handHeld } from "./readiness.js";
import { manipulateGear, registerGrappleGear } from "./grapple-gear.js";
import { endNoose, endPinSuffocation, spreadByTouch, startNoose, startSuffocation } from "./hazards.js";
import { barClobbered, shotHoldOf } from "./holds.js";
import { pickSquare } from "./suppression.js";
import { blockedAround, feetBetween, placeTokens, squareCenter, squareOf, takenSquares } from "./token-moves.js";

/**
 * Grapples (p359–360). The attack dialog's Grapple action posts a contest
 * card (module/actions/contest.js) for the opposed Athletics (Str) checks.
 * Others who act on the same Initiative Count may join the grappler's side
 * from the card and help with a cooperative check, and anyone may join a hold
 * already going. The GM resolves it: starting a grapple holds the target and
 * steps the grapplers into its square, or pushes them back; a later check wins
 * its winner grapple benefits, which the GM picks for them and the system
 * applies (statuses, damage cards, releasing a hold, and the tokens' moves).
 * Who holds whom is kept in a flag on each actor, and ends when the held
 * status goes.
 */

/** Actor flag holding a character's grapple record (module/rules/grapple.js). */
const RECORD_FLAG = GRAPPLE_RECORD_FLAG;

/** How much wider a Proficiency action's checks' error range is without the proficiency (p354; M150). */
const UNTRAINED_ERROR = 2;

/** GM query for a character joining a hold already going (p359). */
const JOIN_QUERY = `${SYSTEM_ID}.grappleJoin`;

/** Query opening a Death Grip or Back Breaker Coup de Grace on the winner's player's client (p190–191; M110). */
const COUP_QUERY = `${SYSTEM_ID}.grappleCoup`;

/** Query asking the winner's player which grapple benefit to take, on their own client (p359–360; F-032). */
const BENEFIT_QUERY = `${SYSTEM_ID}.grappleBenefit`;

/** Query: use a free-action grapple trick on an opponent held now, on the active GC's client (F-175). */
const FREE_TRICK_QUERY = `${SYSTEM_ID}.grappleFreeTrick`;

/** Grapple checks being resolved, which end their holds themselves rather than by the held status going. */
let resolving = 0;

/**
 * @param {Actor} actor
 * @returns {import("../rules/grapple.js").GrappleRecord}
 */
export const grappleOf = (actor) => withoutGone(storedGrapple(actor), (uuid) => !fromUuidSync(uuid));

/**
 * A character's grapple record as saved, with anyone in it who's since gone (grappleOf leaves them out).
 * @param {Actor} actor
 * @returns {import("../rules/grapple.js").GrappleRecord}
 */
const storedGrapple = (actor) => grappleRecord(actor?.getFlag(SYSTEM_ID, RECORD_FLAG));

/**
 * Take off the vulnerable status that holding someone in a grapple (p359) or
 * standing off (p361) gave a character, once neither still does.
 * @param {Actor} actor
 * @param {object} [options]
 * @param {string|null} [options.endingStandOff] The card of a stand off that's ending, which no longer counts.
 */
export async function dropVulnerable(actor, { endingStandOff = null } = {}) {
	if (grappleOf(actor).holding.length) return;
	if (contestsOf(actor.uuid, "standOff").some((message) => message.id !== endingStandOff)) return;
	await removeStatuses(actor, ["vulnerable"]);
}

/**
 * Save a character's grapple record.
 * @param {Actor} actor
 * @param {import("../rules/grapple.js").GrappleRecord} record
 */
function saveRecord(actor, record) {
	return actor.update({ [`flags.${SYSTEM_ID}.${RECORD_FLAG}`]: record });
}

/**
 * A character's Size letter.
 * @param {Actor} actor
 * @returns {string}
 */
export const actorSize = (actor) => actor.system.sizeCategory || actor.system.size || "M";

/**
 * A character's name as their token shows it.
 * @param {Actor} actor
 * @returns {string}
 */

/**
 * Whether a character's check against an opponent is for a second one, or
 * while holding 2, which costs −4 (p359).
 * @param {import("../rules/grapple.js").GrappleRecord} record
 * @param {string} opponent
 * @returns {boolean}
 */
const secondOpponent = (record, opponent) => (record.holding.includes(opponent) ? record.holding.length >= GRAPPLE.maxHeld : record.holding.length > 0);

/**
 * One character's place on a grapple's contest card, with the modifiers on
 * their own Athletics check against an opponent (p359–360).
 * @param {Actor} actor
 * @param {Actor} opponent
 * @param {object} [options]
 * @param {string} [options.name]
 * @param {boolean} [options.convert=false]
 * @returns {{uuid: string, name: string, modifiers: {label: string, value: number}[]}}
 */
function memberOf(actor, opponent, { name = shownName(actor), convert = false } = {}) {
	const record = grappleOf(actor);
	return {
		uuid: actor.uuid,
		name,
		modifiers: grappleModifiers({
			size: actorSize(actor), opponentSize: actorSize(opponent), second: secondOpponent(record, opponent.uuid),
			muting: record.muting === opponent.uuid, convert,
			// Joint Lock: escaping the one who locked them costs −4 (p190; M110).
			jointLocked: record.jointLockedBy.includes(opponent.uuid)
		})
	};
}

/**
 * The others holding a character, besides one.
 * @param {Actor} held
 * @param {Actor} except
 * @returns {Actor[]}
 */
const otherHolders = (held, except) => grappleOf(held).heldBy.filter((uuid) => uuid !== except.uuid).map((uuid) => fromUuidSync(uuid)).filter(Boolean);

/**
 * Start a grapple, or make a grapple check in one already going, against the
 * user's target (p359): an unarmed character or one with a 1-handed weapon,
 * adjacent, and the target at most 1 Size category bigger. A target someone
 * else holds may be joined instead.
 * @param {Actor} actor
 * @param {object} input
 * @param {{token: Token, actor: Actor}|null} input.target
 * @param {Item|null} input.weapon
 * @param {boolean} [input.convert=false] Converting Injure or Use Weapon damage (p347).
 * @param {number|null} [input.distance] Feet to the target.
 * @param {number} [input.reach=5]
 * @param {boolean} [input.anyHands=false] The weapon may grapple however many hands it takes (a garrote, p305; M90).
 * @returns {Promise<ChatMessage|boolean|null>} The contest card, true when the character joined a hold, or null.
 */
export async function startGrapple(actor, { target, weapon, convert = false, distance = null, reach = 5, anyHands = false, untrained = false }) {
	if (!target) return void warn("spycraft.grapple.noTarget");
	if (weapon && weapon.system.hands !== 1 && !anyHands) return void warn("spycraft.grapple.hands");
	if (outOfGrapple(actor, target, { distance, reach })) return null;
	const record = grappleOf(actor);
	const ongoing = grapplingWith(record, target.actor.uuid);
	// Someone else holds the target: join their hold, or grapple the target alone, in Initiative order (p359).
	if (!ongoing && grappleOf(target.actor).heldBy.length) {
		const choice = await chooseOption({
			title: t("spycraft.grapple.joinOrAlone", { target: target.token.name }),
			options: [{ value: "join", label: t("spycraft.grapple.joinHelp") }, { value: "alone", label: t("spycraft.grapple.joinAlone", { target: target.token.name }) }]
		});
		if (!choice) return null;
		if (choice === "join") return joinHold(actor, target.actor, target.token.name);
	}
	// No one holds more than 2 (p359).
	if (!ongoing && record.holding.length >= GRAPPLE.maxHeld) return void warn("spycraft.grapple.holdingTwo");
	return postGrapple(actor, target.actor, { name: target.token.name, weapon, convert, untrained });
}

/**
 * Warn when a target is out of a grapple's reach (p359): further than the character's Reach, or more than 1 Size
 * category bigger.
 * @param {Actor} actor
 * @param {{token: Token, actor: Actor}} target
 * @param {{distance: number|null, reach: number}} input Feet to the target, when known, and the character's Reach.
 * @returns {boolean} True when it is.
 */
function outOfGrapple(actor, target, { distance, reach }) {
	const problem = distance != null && distance > reach ? "notAdjacent" : canGrapple(actorSize(actor), actorSize(target.actor)) ? null : "tooBig";
	if (problem) warn(`spycraft.grapple.${problem}`, { name: target.token.name });
	return Boolean(problem);
}

/**
 * The sides of a grapple check between a character and an opponent (p359). In a grapple already, everyone holding the
 * one held is part of each check, helping their side's roller.
 * @param {Actor} actor
 * @param {Actor} target
 * @param {object} [options]
 * @param {string} [options.name]   The target's name.
 * @param {boolean} [options.convert=false]
 * @param {{label: string, value: number}[]} [options.modifiers] More on the character's own check (Clobber's penalty).
 * @returns {import("./contest.js").ContestSide[]}
 */
function checkSides(actor, target, { name = shownName(target), convert = false, modifiers = [] } = {}) {
	const record = grappleOf(actor);
	const self = memberOf(actor, target, { convert });
	self.modifiers = [...self.modifiers, ...modifiers];
	const other = memberOf(target, actor, { name });
	const ours = [self];
	const theirs = [other];
	if (record.holding.includes(target.uuid)) ours.push(...otherHolders(target, actor).map((holder) => memberOf(holder, target)));
	else if (record.heldBy.includes(target.uuid)) theirs.push(...otherHolders(actor, target).map((holder) => memberOf(holder, actor)));
	return [
		{ key: "a", name: self.name, members: ours, modifiers: self.modifiers },
		{ key: "b", name: other.name, members: theirs, modifiers: other.modifiers }
	];
}

/**
 * The phase a grapple check between two characters is in (p359): starting one, or in a hold already.
 * @param {Actor} actor
 * @param {Actor} target
 * @returns {"start"|"hold"}
 */
const checkPhase = (actor, target) => (grapplingWith(grappleOf(actor), target.uuid) ? "hold" : "start");

/**
 * Post a grapple's contest card.
 * @param {Actor} actor
 * @param {Actor} target
 * @param {object} [options]
 * @param {string} [options.name]   The target's name.
 * @param {Item|null} [options.weapon]
 * @param {boolean} [options.convert=false]
 * @returns {Promise<ChatMessage>}
 */
function postGrapple(actor, target, { name = shownName(target), weapon = null, convert = false, untrained = false } = {}) {
	return postContest({
		kind: "grapple",
		phase: checkPhase(actor, target),
		weapon: weapon?.id ?? null,
		convert: Boolean(convert),
		// Grapple is a Proficiency action: made without the proficiency, its checks' error range is 2 wider (p354; M150).
		untrained: untrained ? [actor.uuid] : [],
		sides: checkSides(actor, target, { name, convert })
	});
}

/**
 * Whether two tokens stand beside each other or share a square. Without both tokens on one scene, the table says.
 * @param {TokenDocument|null} a
 * @param {TokenDocument|null} b
 * @returns {boolean}
 */
export function tokensAdjacent(a, b) {
	if (!a || !b || a.parent !== b.parent || !a.parent?.grid) return true;
	const theirs = tokenSquares(b);
	return tokenSquares(a).some((square) => theirs.some((other) => nearSquare(square, other)));
}

/**
 * A combatant's Initiative Count and Joint Action, for sameCount.
 * @param {Combatant} combatant
 * @returns {{id: string, initiative: number|null, jointLeader: string, jointRound: number|null}}
 */
const countOf = (combatant) => ({
	id: combatant.id, initiative: combatant.initiative, jointLeader: combatant.system.jointLeader, jointRound: combatant.system.jointRound
});

/**
 * Why a character may not join others grappling a target (joinBlock), if they may not.
 * @param {Actor} joiner
 * @param {Actor} target
 * @param {object} input
 * @param {Actor[]} input.grapplers Those grappling the target already, or starting to.
 * @param {Actor|null} [input.leader] Who starts the grapple, whose Initiative Count the joiner must act on.
 * @returns {string|null}
 */
function joinProblem(joiner, target, { grapplers, leader = null }) {
	const ours = leader && combatantOf(joiner);
	const theirs = leader && combatantOf(leader);
	const combat = ours?.combat;
	const together = !combat?.started || theirs?.combat !== combat || sameCount(countOf(ours), countOf(theirs), combat.round);
	return joinBlock({
		canGrapple: canGrapple(actorSize(joiner), actorSize(target)),
		adjacent: tokensAdjacent(actorToken(joiner), actorToken(target)),
		sameCount: together,
		holding: grappleOf(joiner).holding.length,
		count: grapplers.length,
		limit: grapplerLimit([...grapplers, joiner].map(actorSize), actorSize(target))
	});
}

/**
 * Join a hold already going (p359): move into the target's square with a full action, and from then on help with
 * each of the grapple's checks.
 * @param {Actor} actor
 * @param {Actor} target
 * @param {string} name The target's name.
 * @returns {Promise<boolean|null>} True once joined.
 */
async function joinHold(actor, target, name) {
	const data = { joiner: actor.uuid, target: target.uuid };
	const answer = game.user.isGM ? await onJoinQuery(data, { user: game.user }) : await askActiveGm(JOIN_QUERY, data);
	if (answer === true) return true;
	if (answer) warn(`spycraft.grapple.joinRefused.${answer}`, { name: shownName(actor), target: name });
	return null;
}

/**
 * The GM's side of joining a hold: check it, take hold, and step the joiner into the target's square.
 * @param {{joiner: string, target: string}} data
 * @param {{user: User}} context
 * @returns {Promise<true|string>} True once joined, else why it was refused.
 */
async function onJoinQuery({ joiner: joinerId, target: targetId }, { user }) {
	const joiner = fromUuidSync(joinerId);
	const target = fromUuidSync(targetId);
	if (!joiner || !target || !(user.isGM || joiner.testUserPermission(user, "OWNER"))) return "gone";
	const holders = grappleOf(target).heldBy.map((uuid) => fromUuidSync(uuid)).filter(Boolean);
	if (!holders.length) return "notHeld";
	const problem = joinProblem(joiner, target, { grapplers: holders });
	if (problem) return problem;
	const lines = await holdTogether([joiner], target);
	await postNote(joiner, [t("spycraft.grapple.joinedHold", { name: shownName(joiner), target: shownName(target) }), ...lines].join(" "));
	return true;
}

/**
 * Grapplers take hold of a target (p359): each holds them and is vulnerable while they do, touch passes contagious
 * diseases each way (p337), and their tokens step into the target's square.
 * @param {Actor[]} grapplers
 * @param {Actor} target
 * @returns {Promise<string[]>} Lines for the card.
 */
async function holdTogether(grapplers, target) {
	const lines = [];
	await addStatuses(target, ["held"]);
	for (const grappler of grapplers) {
		await addStatuses(grappler, ["vulnerable"]);
		const held = takeHold(grappleOf(grappler), grappleOf(target), { holder: grappler.uuid, held: target.uuid });
		lines.push(...(await spreadByTouch(grappler, target)));
		// Garrote Basics: whoever a readied garrote takes hold of is mute while held (p180; M90).
		if (grappler.system.featEffects?.garroteMutes) {
			held.holder = { ...held.holder, garroting: [...new Set([...held.holder.garroting, target.uuid])] };
			await addStatuses(target, ["mute"]);
			lines.push(t("spycraft.holds.garroted", { name: shownName(grappler), target: shownName(target) }));
		}
		await saveRecord(grappler, held.holder);
		await saveRecord(target, held.held);
	}
	await stepIn(grapplers, target);
	return lines;
}

/**
 * The scene a grapple's tokens move on, when the GC lets the system read grapples from the map: a square grid.
 * @param {TokenDocument|null} token
 * @returns {Scene|null}
 */
function grappleScene(token) {
	const scene = token?.parent;
	return readsMap("grapples") && scene?.grid?.type === CONST.GRID_TYPES.SQUARE ? scene : null;
}

/**
 * Grapplers step into their target's square (p359), the square of its footprint nearest each.
 * @param {Actor[]} grapplers
 * @param {Actor} target
 */
async function stepIn(grapplers, target) {
	const into = actorToken(target);
	const scene = grappleScene(into);
	if (!scene) return;
	const squares = tokenSquares(into);
	const moves = grapplers.map((actor) => actorToken(actor)).filter((token) => token?.parent === scene).map((token) => {
		const from = squareOf(token);
		const reach = (square) => Math.max(Math.abs(square.x - from.x), Math.abs(square.y - from.y));
		return { token, square: squares.reduce((best, square) => (reach(square) < reach(best) ? square : best)) };
	});
	await placeTokens(scene, moves, "grapple");
}

/**
 * The damage a benefit deals (p359–360), or null. Unarmed and weapon damage
 * is worked out as a Standard Attack's (module/actions/attack.js), so knuckles,
 * conditions, AP, keen and the weapon's qualities count as they do there.
 * @param {import("../rules/grapple.js").BenefitEffect} effect
 * @param {Actor} winner
 * @param {Actor} loser
 * @param {Item|null} weapon The winner's 1-handed weapon in the grapple, if any.
 * @returns {{formula: string, types: string[], label: string}|null} With the rest of standardDamage's fields for weapons.
 */
function benefitDamage(effect, winner, loser, weapon) {
	const dealt = (item, extra = 0) => {
		// The book's standard damage, the character's feats' certain damage in it, as a cyclone's has (p359; F-256).
		const damage = standardDamage(winner, item, { feats: true, action: "grapple" });
		if (!damage.formula) return null;
		// Unarmed damage, which Head Butt may follow with flash (p187; F-160).
		return { ...damage, formula: withModifier(damage.formula, extra), label: item?.name ?? t("spycraft.attack.unarmed"), ...(item ? {} : { unarmed: true }) };
	};
	const unarmed = () => dealt(null, effect.extra ?? 0);
	const withWeapon = (item) => dealt(item);
	switch (effect.damage) {
		case "flat":
			return { formula: withModifier(effect.flat, effect.strength ?? 0), types: effect.types ?? ["lethal"], label: t("spycraft.grapple.title.hold") };
		case "unarmed":
			return unarmed();
		case "weapon":
			return (weapon && withWeapon(weapon)) ?? unarmed();
		case "opponentWeapon": {
			const theirs = loser.items.find((item) => item.type === "weapon" && item.system.hands === 1);
			return theirs ? withWeapon(theirs) : null;
		}
		default:
			return null;
	}
}

/**
 * End a hold between two characters, and the holder's vulnerability once they
 * hold no one (p359).
 * @param {Actor} a
 * @param {Actor} b
 */
async function release(a, b) {
	const before = { a: grappleOf(a), b: grappleOf(b) };
	const freed = releaseHold(before.a, before.b, { a: a.uuid, b: b.uuid });
	await saveRecord(a, freed.a);
	await saveRecord(b, freed.b);
	for (const [actor, was, record] of [[a, before.a, freed.a], [b, before.b, freed.b]]) {
		const other = actor === a ? b : a;
		if (was.holding.length && !record.holding.length) await dropVulnerable(actor);
		// A Trick Shot hold uses the same held status, which stays until it's broken (p185; M90).
		if (was.heldBy.length && !record.heldBy.length) await removeStatuses(actor, shotHoldOf(actor) ? ["pinned"] : ["held", "pinned"]);
		// A hand over the mouth or a garrote's hold ends with the hold (p360, p180).
		if ((was.muting && !record.muting) || was.garroting.length > record.garroting.length) await removeStatuses(other, ["mute"]);
		// So does Tighten the Noose's choking (p181; M90).
		await endNoose(other, actor.uuid);
	}
}

/**
 * Ask which benefit the winner takes, on whichever client answers for them (BENEFIT_QUERY): the benefits open to
 * them, and the grapple tricks their feats allow instead (p178).
 * @param {{options: string[], name: string, count: number, of: number, tricks: {ref: string, text: string, name: string}[]}} data
 * @returns {Promise<string|null>}
 */
async function chooseBenefit({ options = [], name, count, of, tricks = [] }) {
	const choice = await chooseOption({
		title: t("spycraft.grapple.chooseBenefit", { name, count, of }),
		options: [
			{ value: "", label: t("spycraft.grapple.noBenefit") },
			...options.map((key) => ({ value: key, label: t(`spycraft.grapple.benefits.${key}`) })),
			// Feats' grapple tricks the winner's standing allows (p178).
			...tricks.map((rule) => ({ value: `trick:${rule.ref}`, label: `${rule.text} (${rule.name})` }))
		],
		hint: t("spycraft.grapple.benefitHint")
	});
	return choice || null;
}

/**
 * Let the winner take their benefits, one at a time (p359–360), and apply each.
 * @param {object} input
 * @param {Actor} input.winner
 * @param {Actor} input.loser
 * @param {string} input.winnerName
 * @param {string} input.loserName
 * @param {number} input.count
 * @param {Item|null} input.weapon
 * @param {boolean} input.convert
 * @param {string} input.source The contest card's id.
 * @param {boolean} [input.threat=false] The winner's check scored a threat (Tighten the Noose, p181; M90).
 * @returns {Promise<string[]>} Lines for the card.
 */
async function takeBenefits({ winner, loser, winnerName, loserName, count, weapon, convert, source, threat = false }) {
	const lines = [];
	for (let index = 1; index <= count; index++) {
		const record = grappleOf(winner);
		const group = grappleGroup(winner.uuid, recordOf);
		const opponents = opponentsOf(winner, group);
		const standing = {
			selfHeld: hasCondition(winner, "held"),
			selfPinned: winner.statuses.has("pinned"),
			opponentHeld: hasCondition(loser, "held"),
			opponentPinned: loser.statuses.has("pinned"),
			holding: record.holding.includes(loser.uuid),
			allHeld: opponents.length > 0 && opponents.every((actor) => hasCondition(actor, "held")),
			allPinned: opponents.length > 0 && opponents.every((actor) => actor.statuses.has("pinned")),
			threat
		};
		const options = availableBenefits(standing);
		const met = benefitNeedsMet(standing);
		// A trick that's a free action of its own isn't a benefit's to spend (Sleeper Hold, p187; F-175).
		const tricks = actorRules(winner).filter((rule) => rule.kind === "trick" && rule.group === "grapple" && !rule.free && (!rule.needs || met[rule.needs]));
		// The winner chooses (p359–360): their player, on their own page when logged in, or the GC (F-032).
		const asked = { options, name: winnerName, count: index, of: count, tricks: tricks.map(({ ref, text, name }) => ({ ref, text, name })) };
		const answer = await askAnswerer(winner, BENEFIT_QUERY, chooseBenefit, asked, {
			timeout: ANSWER_TIMEOUT, waiting: t("spycraft.grapple.benefitWaiting", { name: winnerName }), fallback: null
		});
		// Only a benefit or trick that was offered is taken.
		const key = typeof answer === "string" && (options.includes(answer) || tricks.some((rule) => `trick:${rule.ref}` === answer)) ? answer : null;
		if (!key) continue;
		if (key.startsWith("trick:")) {
			const rule = tricks.find((entry) => `trick:${entry.ref}` === key);
			if (rule) lines.push(...(await useGrappleTrick(rule, { winner, loser, winnerName, loserName, weapon, source })));
			continue;
		}
		const effect = benefitEffect(key, { strMod: winner.system.attributes.str.mod });
		await changeStatuses(winner, loser, effect);
		if (effect.releases) await release(winner, loser);
		if (effect.mutes) await saveRecord(winner, { ...grappleOf(winner), muting: loser.uuid });
		// Manipulate Opponent's Gear picks the piece and does it, and says so (p359).
		if (key === "manipulateGear") {
			const done = await manipulateGear({ winner, loser, winnerName, loserName });
			lines.push(...(done.length ? done : [t(`spycraft.grapple.did.${key}`, { name: winnerName, target: loserName })]));
			continue;
		}
		lines.push(t(`spycraft.grapple.did.${key}`, { name: winnerName, target: loserName }));
		// What the benefit does on the map (p359–360).
		if (effect.escapes) lines.push(...(await escapeHold(winner, winnerName, { group, leader: record.heldBy[0] ?? null })));
		if (effect.moves) lines.push(...(await moveGrapple(winner, winnerName, opponents.filter((actor) => hasCondition(actor, "held")), moveReach(standing))));
		if (effect.throws) lines.push(...(await throwOpponent(loser, loserName)));
		if (effect.second) lines.push(...(await grappleSecond(winner, winnerName, group)));
		// Disarm drops a weapon in the grapple's square; Draw Weapon puts one in hand, dropping what was held (p359).
		if (key === "disarm") lines.push(...(await dropWeapon(loser, loserName)));
		if (key === "drawWeapon") lines.push(...(await drawWeapon(winner, winnerName)));
		const damage = benefitDamage(effect, winner, loser, weapon);
		if (effect.damage !== "none" && !damage) lines.push(t("spycraft.grapple.noWeapon", { target: loserName }));
		if (!damage) continue;
		// Converting Injure or Use Weapon damage took its penalty on the check (p360).
		let types = damage.types;
		if (convert && ["injure", "useWeapon"].includes(key) && types.length === 1 && DAMAGE_KINDS[types[0]]?.convert) {
			types = [types[0] === "subdual" ? "lethal" : "subdual"];
		}
		await postBenefitDamage({ winner, loser, winnerName, loserName, source }, { ...damage, types }, t(`spycraft.grapple.benefits.${key}`));
	}
	return lines;
}

/**
 * The statuses a benefit, grapple trick or maneuver trick gives and takes away, on the winner (`self`) and the loser
 * (`opponent`).
 * @param {Actor} winner
 * @param {Actor} loser
 * @param {{self?: {add?: string[], remove?: string[]}, opponent?: {add?: string[], remove?: string[]}}} effect
 */
export async function changeStatuses(winner, loser, { self, opponent }) {
	await addStatuses(winner, self?.add ?? []);
	await removeStatuses(winner, self?.remove ?? []);
	await addStatuses(loser, opponent?.add ?? []);
	await removeStatuses(loser, opponent?.remove ?? []);
}

/**
 * Roll a benefit's or grapple trick's damage and post its card.
 * @param {{winner: Actor, loser: Actor, winnerName: string, loserName: string, source: string}} sides
 * @param {{formula: string, types: string[], label: string}} damage As benefitDamage gives it.
 * @param {string} title
 * @returns {Promise<number>} The damage rolled.
 */
async function postBenefitDamage({ winner, loser, winnerName, loserName, source }, damage, title) {
	const roll = await new Roll(damage.formula).evaluate();
	const total = Math.max(1, roll.total);
	await postDamageCard(winner, {
		attacker: winner.uuid, attackerName: winnerName, target: loser.uuid, targetName: loserName,
		weapon: `${title} (${damage.label})`,
		formula: damage.formula, hits: [{ total, boosted: false }], types: damage.types, against: damage.against ?? "melee",
		ap: damage.ap ?? null, qualities: damage.qualities ?? [], keen: damage.keen ?? 0, drMultiplier: damage.drMultiplier ?? 1,
		strength: winner.system.attributes.str.value, muscle: damage.muscle ?? true, source,
		// Unarmed damage in its own types, which Head Butt may follow with flash (p187; F-160).
		...(damage.unarmed && !damage.types.includes("flash") ? { unarmed: true } : {})
	}, [roll]);
	return total;
}

/* -------------------------------------------- */
/*  Head Butt (p187; F-160)                      */
/* -------------------------------------------- */

/** The damage cards whose Head Butt is under way on this client. */
const HEAD_BUTTING = new Set();

/** What ends the source a Head Butt's flash card keeps. */
const HEAD_BUTT_SOURCE = "-headButt";

/** The source a Head Butt's flash card keeps, by the card it follows, so it comes once. */
const headButtSource = (message) => `${message.id}${HEAD_BUTT_SOURCE}`;

/**
 * A Head Butt's flash card posted: the card it follows is drawn again on every client, so its button goes (F-160).
 * @param {ChatMessage} message
 */
function onHeadButtPosted(message) {
	const source = damageCardState(message)?.source ?? "";
	if (!source.endsWith(HEAD_BUTT_SOURCE)) return;
	const followed = game.messages.get(source.slice(0, -HEAD_BUTT_SOURCE.length));
	if (followed) ui.chat?.updateMessage?.(followed);
}

/**
 * Head Butt's button on a card of unarmed damage to an opponent its attacker holds or pins, for the attacker's owners,
 * until its flash is dealt: twice the damage rolled, as flash, on top of it (p187).
 * @param {object} state
 * @param {ChatMessage} message
 * @returns {object[]}
 */
function headButtControls(state, message) {
	const attacker = state.attacker ? fromUuidSync(state.attacker) : null;
	if (!attacker?.isOwner) return [];
	const amount = headButtFlash(state, { times: Number(attacker.system.featEffects?.headButt) || 0, holding: grappleOf(attacker).holding });
	if (!amount || game.messages.some((other) => damageCardState(other)?.source === headButtSource(message))) return [];
	const name = headButtName(attacker);
	return [{
		action: "headButt", icon: "fa-solid fa-burst", label: t("spycraft.grapple.headButt", { name, amount }),
		run: () => dealHeadButt(message, attacker, amount)
	}];
}

/** The words Head Butt's rule gives itself. */
const headButtName = (actor) => actorRules(actor).find((rule) => rule.kind === "effect" && rule.key === "headButt")?.text || t("spycraft.grapple.headButtName");

/**
 * Post Head Butt's flash damage, twice the card's, to the opponent held (p187).
 * @param {ChatMessage} message The unarmed damage's card.
 * @param {Actor} attacker
 * @param {number} amount
 */
async function dealHeadButt(message, attacker, amount) {
	const state = damageCardState(message);
	if (!state || HEAD_BUTTING.has(message.id) || game.messages.some((other) => damageCardState(other)?.source === headButtSource(message))) return;
	HEAD_BUTTING.add(message.id);
	try {
		const roll = await new Roll(String(amount)).evaluate();
		await postDamageCard(attacker, {
			attacker: attacker.uuid, attackerName: state.attackerName || shownName(attacker), target: state.target, targetName: state.targetName,
			weapon: headButtName(attacker), formula: String(amount), hits: [{ total: amount, boosted: false }], types: ["flash"], against: "melee",
			strength: attacker.system.attributes?.str?.value ?? 10, source: headButtSource(message)
		}, [roll]);
	} finally {
		HEAD_BUTTING.delete(message.id);
	}
}

/**
 * Deal a trick's damage, so many times over, as its own damage card: a character's standard unarmed damage or their
 * weapon's, as a grapple or maneuver trick deals it (Body Slam, Hip Toss, Double Hurl, Torpedo, p187–191), or a Bull
 * Rush stopped short (p356).
 * @param {Actor} winner Whose damage it is.
 * @param {Actor} loser
 * @param {object} input
 * @param {string} input.title
 * @param {"unarmed"|"weapon"} [input.from="unarmed"]
 * @param {Item|null} [input.weapon] The weapon, for damage from it.
 * @param {number} [input.times=1]
 * @param {string[]} [input.types] In place of the damage's own (Body Slam's subdual).
 * @param {{winner: string, loser: string}} [input.names] The names the card shows, when the caller has them.
 * @param {string} [input.source] Kept on the card, so the damage isn't dealt twice.
 * @param {string[]} [input.qualities] Quality codes the damage gains (Clobber's takedown, p178; M90).
 * @returns {Promise<number>} The damage rolled, 0 when there's none.
 */
export async function dealTrickDamage(winner, loser, {
	title, from = "unarmed", weapon = null, times = 1, types = null, names = null, source = foundry.utils.randomID(), qualities = []
}) {
	const damage = benefitDamage({ damage: from }, winner, loser, weapon);
	if (!damage) return 0;
	const formula = times > 1 ? `(${damage.formula}) * ${times}` : damage.formula;
	return postBenefitDamage({ winner, loser, winnerName: names?.winner ?? shownName(winner), loserName: names?.loser ?? shownName(loser), source }, {
		...damage, formula, types: types?.length ? [...types] : damage.types, qualities: [...new Set([...(damage.qualities ?? []), ...qualities])]
	}, title);
}

/**
 * Use a feat's grapple trick in place of a benefit (p178): its statuses, its
 * damage (unarmed or the weapon's, so many times over, in its own types), and
 * the save it forces, with what it leaves to the table as a line.
 * @param {object} rule The trick's rule (module/rules/feat-rules.js).
 * @param {{winner: Actor, loser: Actor, winnerName: string, loserName: string, weapon: Item|null, source: string}} input
 * @returns {Promise<string[]>} Lines for the card.
 */
async function useGrappleTrick(rule, { winner, loser, winnerName, loserName, weapon, source }) {
	const lines = [t("spycraft.grapple.trickUsed", { name: winnerName, trick: rule.text, target: loserName })];
	if (rule.summary) lines.push(rule.summary);
	await changeStatuses(winner, loser, rule);
	if (rule.releases) await release(winner, loser);
	// Fling: the opponent lands in an empty square up to its feet away, picked on the map as a Throw's is (p191; F-164).
	if (rule.throwFeet) lines.push(...(await flingOpponent(loser, loserName, rule.throwFeet)));
	const dealt = rule.damage ? await dealTrickDamage(winner, loser, {
		title: rule.text, from: rule.damage.from ?? "unarmed", weapon, times: Number(rule.damage.times) || 1, types: rule.damage.types ?? null,
		names: { winner: winnerName, loser: loserName }, source
	}) : 0;
	if (rule.save) {
		const { rollHitSaves } = await import("./save.js");
		await rollHitSaves(loser, [rule], dealt, winner?.uuid ?? "");
	}
	// Tighten the Noose: the held opponent's breath runs short at once, until the hold ends (p181; M90).
	if (rule.noose) lines.push(...(await startNoose(loser, winner.uuid, loserName)));
	// Breathtaking Hold: the pinned opponent suffocates until released, out of the pin, or dead (p190; M110).
	if (rule.suffocate) lines.push(...(await startSuffocation(loser, winner.uuid, loserName)));
	if (rule.sleeper) lines.push(...(await sleeperHold(rule, { winner, loser, loserName })));
	if (rule.attributeDamage) lines.push(...(await grindAttribute(rule, { loser, loserName })));
	// Joint Lock: the opponent's checks to escape this holder take −4 while the hold lasts (p190; M110).
	if (rule.jointLock) {
		const record = grappleOf(loser);
		await saveRecord(loser, { ...record, jointLockedBy: [...new Set([...record.jointLockedBy, winner.uuid])] });
		lines.push(t("spycraft.grapple.jointLocked", { name: winnerName, target: loserName, penalty: GRAPPLE.jointLock }));
	}
	// Death Grip and Back Breaker: a Coup de Grace on the opponent pinned, Back Breaker's as a free action (p190–191; M110).
	if (rule.coupPinned) coupOnPinned(rule, { winner, loser, weapon });
	return lines;
}

/* -------------------------------------------- */
/*  Free-action grapple tricks (F-175)           */
/* -------------------------------------------- */

/**
 * A free-action grapple trick a character holds, by the key an action names.
 * @param {Actor} actor
 * @param {string} key
 * @returns {object|undefined}
 */
const freeTrickOf = (actor, key) => actorRules(actor).find((rule) => rule.kind === "trick" && rule.group === "grapple" && rule.free && rule.key === key);

/**
 * The opponents a character holds whom a free-action trick may be used on now (module/rules/grapple.js).
 * @param {Actor} actor
 * @param {object} trick
 * @returns {Actor[]}
 */
function freeTrickTargets(actor, trick) {
	const held = grappleOf(actor).holding.map((uuid) => fromUuidSync(uuid)).filter(Boolean);
	const open = freeTrickOpponents(trick.needs, held.map((opponent) => ({ uuid: opponent.uuid, held: hasCondition(opponent, "held"), pinned: opponent.statuses.has("pinned") })), {
		held: hasCondition(actor, "held"), pinned: actor.statuses.has("pinned")
	});
	return held.filter((opponent) => open.includes(opponent.uuid));
}

/**
 * Before a free-action grapple trick's action (the action's `grappleTrick` names the trick): the opponent it's used on,
 * one held now as the trick needs, asked for when there are more (Sleeper Hold, Breathtaking Hold, Back Breaker; p187,
 * p190, p191). Nothing is spent when there's none.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<{trick: string, target: string}|false>}
 */
async function prepareFreeTrick(actor, rule) {
	const trick = freeTrickOf(actor, rule.grappleTrick);
	const targets = trick ? freeTrickTargets(actor, trick) : [];
	if (!targets.length) {
		warn("spycraft.grapple.freeTrickNone", { name: shownName(actor), trick: trick?.text ?? rule.text });
		return false;
	}
	const target = targets.length === 1 ? targets[0].uuid : await chooseOption({
		title: trick.text, options: targets.map((opponent) => ({ value: opponent.uuid, label: shownName(opponent) }))
	});
	return target ? { trick: trick.key, target } : false;
}

/**
 * Use the trick, on the active GC's client, who may change the opponent (F-175).
 * @param {Actor} actor
 * @param {object} _rule
 * @param {{trick: string, target: string}} state
 */
async function runFreeTrick(actor, _rule, state) {
	const data = { actor: actor.uuid, ...state };
	if (game.user.isGM) return onFreeTrick(data, { user: game.user });
	return askActiveGm(FREE_TRICK_QUERY, data);
}

/**
 * The GC's side of a free-action trick: checked again, then used as a benefit's trick is, with its card.
 * @param {{actor: string, trick: string, target: string}} data
 * @param {{user: User}} context
 * @returns {Promise<boolean>}
 */
async function onFreeTrick({ actor: actorId, trick: key, target: targetId }, { user }) {
	const winner = fromUuidSync(actorId);
	const loser = fromUuidSync(targetId);
	if (!winner || !loser || !(user.isGM || winner.testUserPermission(user, "OWNER"))) return false;
	const trick = freeTrickOf(winner, key);
	if (!trick || !freeTrickTargets(winner, trick).includes(loser)) return false;
	const lines = await useGrappleTrick(trick, {
		winner, loser, winnerName: shownName(winner), loserName: shownName(loser), weapon: null, source: foundry.utils.randomID()
	});
	await postNote(winner, lines.join(" "));
	return true;
}

/**
 * Whether a character pins an opponent in their own hold (Death Grip, Back Breaker, p190–191; M110).
 * @param {Actor} actor
 * @param {Actor|null} target
 * @returns {boolean}
 */
export const pinning = (actor, target) => Boolean(target?.statuses.has("pinned")) && grappleOf(actor).holding.includes(target.uuid);

/**
 * Death Grip or Back Breaker (p190–191; M110): open the attack dialog on the Coup de Grace, aimed at the pinned opponent,
 * with the grapple's weapon or unarmed. The attack dialog allows it on a target the attacker pins
 * (module/actions/attack/roll.js), short of Armor Mastery's bar (p174). The contest resolves on the GC's client, so the
 * dialog opens for whoever answers for the winner (their player, or the GC), and isn't waited on.
 * @param {object} rule
 * @param {{winner: Actor, loser: Actor, weapon: Item|null}} input
 */
function coupOnPinned(rule, { winner, loser, weapon }) {
	const data = { actor: winner.uuid, target: loser.uuid, weapon: weapon?.id ?? null, ref: rule.ref, time: rule.time ?? null };
	askAnswerer(winner, COUP_QUERY, answerCoup, data, { timeout: ANSWER_TIMEOUT, fallback: false }).catch(console.warn);
}

/**
 * On the answering user's client: aim at the pinned opponent and open the Coup de Grace's attack dialog.
 * @param {{actor: string, target: string, weapon: string|null, ref: string, time: string|null}} data
 * @returns {Promise<boolean>}
 */
async function answerCoup({ actor: uuid, target, weapon, ref, time }) {
	const actor = fromUuidSync(uuid);
	if (!actor?.isOwner) return false;
	const token = actorToken(fromUuidSync(target));
	// The attack dialog reads the user's target.
	if (token?.object && canvas.scene === token.parent) token.object.setTarget(true, { releaseOthers: true, groupSelection: false });
	const { rollAttack } = await import("./attack.js");
	await rollAttack(actor, { weapon, preset: { action: "coupDeGrace", coupPinned: ref, ...(time ? { time } : {}) } });
	return true;
}

/**
 * Sleeper Hold (Brawling Supremacy, p187; M110): the opponent held or pinned makes a Fortitude save at DC 15, +1 for each
 * round in a row before this the holder used it on them, or sleeps for the holder's Str modifier + 1d6 minutes. The run
 * is kept in the holder's grapple record, and ends with the hold.
 * @param {object} rule
 * @param {{winner: Actor, loser: Actor, loserName: string}} input
 * @returns {Promise<string[]>}
 */
async function sleeperHold(rule, { winner, loser, loserName }) {
	const combat = combatantOf(winner)?.combat;
	const record = grappleOf(winner);
	const use = sleeperUse(record.sleeper, { target: loser.uuid, round: combat?.started ? combat.round : null });
	await saveRecord(winner, { ...record, sleeper: { target: use.target, round: use.round, streak: use.streak } });
	const rolled = (await new Roll(SLEEPER_HOLD.die).evaluate()).total;
	const minutes = sleeperMinutes(winner.system.attributes.str.mod, rolled);
	const { rollSave } = await import("./save.js");
	await rollSave(loser, SLEEPER_HOLD.save, {
		dc: use.dc, reason: rule.name,
		consequence: { type: "featCondition", condition: SLEEPER_HOLD.condition, rounds: String(minutes * ROUNDS_PER_MINUTE), name: rule.name }
	});
	return [t("spycraft.grapple.sleeper", { target: loserName, dc: use.dc, minutes })];
}

/**
 * Bone Grind (Submission Moves, p190; M110): 1 point of temporary Str or Dex damage, the winner's pick, never below half
 * the opponent's score before temporary damage (rounded up; module/rules/hit-triggers.js atemiLoss).
 * @param {object} rule
 * @param {{loser: Actor, loserName: string}} input
 * @returns {Promise<string[]>}
 */
async function grindAttribute(rule, { loser, loserName }) {
	const choices = rule.attributeDamage.choose.filter((key) => loser.system.attributes?.[key]);
	if (!choices.length) return [];
	const attribute = choices.length === 1 ? choices[0] : await chooseOption({
		title: rule.text,
		label: t("spycraft.hitTriggers.atemiPick", { name: loserName }),
		options: choices.map((key) => ({ value: key, label: t(`spycraft.attributes.${key}`) }))
	});
	if (!attribute) return [];
	const label = t(`spycraft.attributes.${attribute}`);
	const loss = atemiLoss({
		score: loser.system.attributes[attribute].value, already: loser.system.attributeDamage?.[attribute]?.temporary ?? 0, amount: rule.attributeDamage.amount ?? 1
	});
	if (!loss) return [t("spycraft.hitTriggers.atemiFloor", { name: loserName, attribute: label, rule: rule.name })];
	const { damageAttribute } = await import("./attribute-damage.js");
	return [t("spycraft.grapple.ground", { target: loserName, amount: loss, attribute: label }), ...(await damageAttribute(loser, { attribute, amount: loss }))];
}

/**
 * Disarm (p359): the loser drops 1 weapon they hold, which lies in the grapple's square (module/actions/readiness.js).
 * The GM picks which when there's more than one.
 * @param {Actor} actor
 * @param {string} name
 * @returns {Promise<string[]>}
 */
async function dropWeapon(actor, name) {
	const weapons = drawnWeapons(actor);
	if (!weapons.length) return [];
	const id = weapons.length === 1 ? weapons[0].id : await chooseOption({
		title: t("spycraft.grapple.dropWhich", { name }), options: weapons.map((item) => ({ value: item.id, label: item.name }))
	});
	const weapon = actor.items.get(id);
	if (!weapon) return [];
	await dropReady(actor, weapon, { reason: "grapple" });
	return [t("spycraft.grapple.dropped", { name, weapon: weapon.name })];
}

/**
 * Draw Weapon/Item (p359): a 1-handed weapon the winner has stowed comes out, and whatever they held lands on the
 * ground in the grapple's square. The player picks which.
 * @param {Actor} actor
 * @param {string} name
 * @returns {Promise<string[]>}
 */
async function drawWeapon(actor, name) {
	const weapons = actor.items.filter((item) => handHeld(item) && item.system.hands === 1 && item.system.ready === "stowed");
	if (!weapons.length) return [];
	const id = await chooseOption({ title: t("spycraft.grapple.drawWhich", { name }), options: weapons.map((item) => ({ value: item.id, label: item.name })) });
	const weapon = actor.items.get(id);
	if (!weapon) return [];
	const lines = [];
	for (const held of drawnWeapons(actor)) {
		await dropReady(actor, held, { reason: "grapple" });
		lines.push(t("spycraft.grapple.dropped", { name, weapon: held.name }));
	}
	await weapon.update({ "system.ready": "drawn", "system.carried": true });
	return [...lines, t("spycraft.grapple.drew", { name, weapon: weapon.name })];
}

/**
 * A grapple record by actor UUID.
 * @param {string} uuid
 * @returns {import("../rules/grapple.js").GrappleRecord}
 */
const recordOf = (uuid) => grappleOf(fromUuidSync(uuid));

/**
 * A grapple participant's opponents in it (p359): those holding them when
 * they're held, else those held in the grapple.
 * @param {Actor} actor
 * @param {Set<string>} group grappleGroup
 * @returns {Actor[]}
 */
function opponentsOf(actor, group) {
	const record = grappleOf(actor);
	const ids = record.heldBy.length ? record.heldBy : [...group].filter((uuid) => uuid !== actor.uuid && recordOf(uuid).heldBy.length);
	return ids.map((uuid) => fromUuidSync(uuid)).filter(Boolean);
}

/**
 * Let the GC click where a grapple's move ends, on their canvas. A square that doesn't fit is refused.
 * @param {Scene} scene
 * @param {string} prompt
 * @param {(square: {x: number, y: number}) => boolean} fits
 * @returns {Promise<{x: number, y: number}|null>}
 */
async function pickDestination(scene, prompt, fits) {
	if (!game.user.isGM || canvas.scene !== scene) return null;
	const picked = await pickSquare(prompt);
	if (!picked) return null;
	const square = { x: picked.j, y: picked.i };
	if (fits(square)) return square;
	warn("spycraft.grapple.badSquare");
	return null;
}

/**
 * Escape Hold (p359): every hold on the escaper ends, and they take a Standard Move of 5 ft. or more, up to their
 * Speed, to a square the GC picks (the nearest free one if none). Once no one in the grapple is held, all but the
 * leader of the hold leave its square in Initiative order, or wait there while every square around it is taken.
 * @param {Actor} winner
 * @param {string} name
 * @param {object} input
 * @param {Set<string>} input.group Everyone in the grapple before the escape.
 * @param {string|null} input.leader The escaper's first holder, who stays.
 * @returns {Promise<string[]>}
 */
async function escapeHold(winner, name, { group, leader }) {
	for (const uuid of grappleOf(winner).heldBy) {
		const holder = fromUuidSync(uuid);
		if (holder) await release(holder, winner);
	}
	const token = actorToken(winner);
	const scene = grappleScene(token);
	if (!scene) return [];
	const lines = [];
	const from = squareOf(token);
	const taken = takenSquares(scene, { except: [token] });
	const step = scene.grid.distance;
	const square = await pickDestination(scene, t("spycraft.grapple.pickEscape", { name }), (to) => {
		const feet = feetBetween(scene, from, to);
		return !taken.has(squareKey(to)) && feet >= step && feet <= Math.max(step, winner.system.speed ?? 0);
	}) ?? freeNeighbours(from, blockedAround(scene, from, { except: [token] }))[0];
	if (square) {
		await placeTokens(scene, [{ token, square }], "escape");
		lines.push(t("spycraft.grapple.escapedTo", { name }));
	}
	const rest = [...group].filter((uuid) => uuid !== winner.uuid);
	if (anyoneHeld(rest, recordOf)) return lines;
	const leaving = rest.filter((uuid) => uuid !== leader).map((uuid) => fromUuidSync(uuid)).filter(Boolean)
		.map((actor) => ({ actor, token: actorToken(actor) }))
		.filter(({ token: other }) => other?.parent === scene && tokenSquares(other).some((at) => squareKey(at) === squareKey(from)));
	if (!leaving.length) return lines;
	const { exits, waiting } = exitSquares({
		leaving: leaving.map(({ actor }) => ({ id: actor.uuid, initiative: combatantOf(actor)?.initiative ?? null })),
		from,
		blocked: blockedAround(scene, from, { except: leaving.map((entry) => entry.token) })
	});
	const byId = new Map(leaving.map((entry) => [entry.actor.uuid, entry]));
	await placeTokens(scene, exits.map((exit) => ({ token: byId.get(exit.id).token, square: exit.square })), "exit");
	if (exits.length) lines.push(t("spycraft.grapple.exits", { names: formatList(exits.map((exit) => byId.get(exit.id).token.name)) }));
	if (waiting.length) lines.push(t("spycraft.grapple.waitsToExit", { names: formatList(waiting.map((id) => byId.get(id).token.name)) }));
	return lines;
}

/**
 * Move (p359): the winner takes a bonus 5-ft. step, or a Standard Move when every opponent is pinned, to a square the
 * GC picks, bringing those they hold in their square along.
 * @param {Actor} winner
 * @param {string} name
 * @param {Actor[]} held The winner's opponents who are held.
 * @param {"step"|"standardMove"|null} reach
 * @returns {Promise<string[]>}
 */
async function moveGrapple(winner, name, held, reach) {
	const token = actorToken(winner);
	const scene = grappleScene(token);
	if (!scene || !reach) return [];
	const from = squareOf(token);
	const movers = [token, ...held.map((actor) => actorToken(actor))
		.filter((other) => other?.parent === scene && squareKey(squareOf(other)) === squareKey(from))];
	const taken = takenSquares(scene, { except: movers });
	const limit = reach === "step" ? scene.grid.distance : winner.system.speed ?? 0;
	const square = await pickDestination(scene, t("spycraft.grapple.pickMove", { name }), (to) => {
		const feet = feetBetween(scene, from, to);
		return !taken.has(squareKey(to)) && feet > 0 && feet <= limit;
	});
	if (!square) return [];
	await placeTokens(scene, movers.map((mover) => ({ token: mover, square })), "grappleMove");
	return [t("spycraft.grapple.movedTo", { name })];
}

/**
 * Throw (p360): the thrown character lands in an empty square beside the grapple's, the GC's pick or the first free.
 * A clobbered opponent lands the same way (p178; M90).
 * @param {Actor} loser
 * @param {string} name
 * @param {{pick?: string, done?: string}} [keys] The prompt's and the card line's localization keys.
 * @returns {Promise<string[]>}
 */
async function throwOpponent(loser, name, { pick = "spycraft.grapple.pickThrow", done = "spycraft.grapple.thrownTo" } = {}) {
	const token = actorToken(loser);
	const scene = grappleScene(token);
	if (!scene) return [];
	const from = squareOf(token);
	const free = freeNeighbours(from, blockedAround(scene, from, { except: [token] }));
	if (!free.length) return [t("spycraft.grapple.noSquare", { name })];
	const square = await pickDestination(scene, t(pick, { name }), (to) => free.some((entry) => squareKey(entry) === squareKey(to))) ?? free[0];
	await placeTokens(scene, [{ token, square }], "throw");
	return [t(done, { name })];
}

/**
 * Fling (p191): the thrown character lands in an empty square up to so many feet from the grapple's, the GC's pick or
 * the nearest free.
 * @param {Actor} loser
 * @param {string} name
 * @param {number} feet
 * @returns {Promise<string[]>}
 */
async function flingOpponent(loser, name, feet) {
	const token = actorToken(loser);
	const scene = grappleScene(token);
	if (!scene) return [];
	const from = squareOf(token);
	const open = flingSquares(from, feet, {
		step: scene.grid.distance, blocked: takenSquares(scene, { except: [token] }), feetTo: (to) => feetBetween(scene, from, to),
		walled: (a, b) => moveWalled(scene, squareCenter(scene, a), squareCenter(scene, b))
	});
	if (!open.length) return [t("spycraft.grapple.noFlingSquare", { name, feet })];
	const square = await pickDestination(scene, t("spycraft.grapple.pickFling", { name, feet }), (to) => open.some((entry) => squareKey(entry) === squareKey(to))) ?? open[0];
	await placeTokens(scene, [{ token, square }], "throw");
	return [t("spycraft.grapple.flungTo", { name, feet: feetBetween(scene, from, square) })];
}

/**
 * Grapple Second Opponent (p359): the GC picks an opponent beside the winner, outside the grapple, and a new grapple
 * against them is posted. The winner steps into their square if it takes hold.
 * @param {Actor} winner
 * @param {string} name
 * @param {Set<string>} group
 * @returns {Promise<string[]>}
 */
async function grappleSecond(winner, name, group) {
	const token = actorToken(winner);
	const candidates = (token?.parent?.tokens ?? []).filter((other) => other.actor && !group.has(other.actor.uuid) && !other.hidden
		&& other.disposition !== token.disposition && tokensAdjacent(token, other) && canGrapple(actorSize(winner), actorSize(other.actor)));
	if (!candidates.length) return [t("spycraft.grapple.noSecond", { name })];
	const id = candidates.length === 1 ? candidates[0].id : await chooseOption({
		title: t("spycraft.grapple.chooseSecond", { name }), options: candidates.map((other) => ({ value: other.id, label: other.name }))
	});
	const other = candidates.find((entry) => entry.id === id);
	if (!other) return [];
	await postGrapple(winner, other.actor, { name: other.name });
	return [t("spycraft.grapple.goesForSecond", { name, target: other.name })];
}

/**
 * A side's members still in it, as actors.
 * @param {object} side
 * @returns {Actor[]}
 */
const sideActors = (side) => side.members.filter((member) => !member.out).map((member) => fromUuidSync(member.uuid)).filter(Boolean);

/**
 * A side's members for a card line: one name, or all of them.
 * @param {object} side
 * @returns {string}
 */
const sideNames = (side) => formatList(side.members.filter((member) => !member.out).map((member) => member.name));

/**
 * Resolve a grapple check (p359), on the GM's client.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {{winner: string, critical: boolean}} summary
 * @returns {Promise<object>}
 */
async function resolveGrapple(message, state, summary) {
	const [first, second] = state.sides;
	const grappler = fromUuidSync(first.members[0].uuid);
	const target = fromUuidSync(second.members[0].uuid);
	if (!grappler || !target) {
		warn("spycraft.check.gone");
		return null;
	}
	const grapplerWon = summary.winner === first.key;
	const [winner, loser] = grapplerWon ? [grappler, target] : [target, grappler];
	const [winnerSide, loserSide] = grapplerWon ? [first, second] : [second, first];
	const lines = [t("spycraft.contest.won", { name: winnerSide.name })];
	let benefits;
	if (state.phase === "start") {
		// Everyone on the grappler's side starts it together (p359).
		const grapplers = sideActors(first);
		const outcome = startOutcome({ grapplerWon, critical: summary.critical });
		if (outcome.holds) {
			lines.push(...(await holdTogether(grapplers, target)));
			lines.push(t("spycraft.grapple.holds", { name: sideNames(first), target: second.name }));
		} else {
			for (const actor of grapplers) await addStatuses(actor, outcome.grappler);
			lines.push(t(summary.critical ? "spycraft.grapple.pushedSprawled" : "spycraft.grapple.pushedBack", { name: sideNames(first) }));
		}
		benefits = outcome.benefits;
	} else {
		benefits = benefitCount(summary.critical);
		lines.push(...(await unmuteWinner(winner, loser, winnerSide.name)));
	}
	// The winner's own check, for a trick that needs a threat (Tighten the Noose, p181; M90).
	const won = summary.sides?.find((side) => side.key === summary.winner)?.outcome;
	if (benefits > 0) {
		const weapon = grapplerWon && state.weapon ? grappler.items.get(state.weapon) ?? null : null;
		lines.push(...(await takeBenefits({
			winner, loser, winnerName: winnerSide.name, loserName: loserSide.name, count: benefits, weapon,
			convert: grapplerWon && state.convert, source: message.id, threat: Boolean(won?.threat || won?.critical)
		})));
	}
	return { over: true, lines: [...(state.lines ?? []), ...lines] };
}

/**
 * Winning a check in a hold ends the loser's hand over the winner's mouth (p360).
 * @param {Actor} winner
 * @param {Actor} loser
 * @param {string} name The winner's.
 * @returns {Promise<string[]>} Lines for the card.
 */
async function unmuteWinner(winner, loser, name) {
	const record = grappleOf(loser);
	if (record.muting !== winner.uuid) return [];
	await saveRecord(loser, { ...record, muting: null });
	await removeStatuses(winner, ["mute"]);
	return [t("spycraft.grapple.unmuted", { name })];
}

/**
 * Clobber an opponent (Battering Blows, p178; M90): the feat's trick, picked with the attack dialog's Grapple action.
 * Its check is a grapple check at −2 (−4 with a 2-handed weapon), made holding a readied melee weapon of either hands.
 * It starts a grapple or is made in one, but takes no hold, so it joins none and doesn't count toward the 2 a character
 * may hold.
 * @param {Actor} actor
 * @param {object} input
 * @param {{token: Token, actor: Actor}|null} input.target
 * @param {Item|null} input.weapon
 * @param {number|null} [input.distance] Feet to the target.
 * @param {number} [input.reach=5]
 * @returns {Promise<ChatMessage|null>} The contest card.
 */
export async function startClobber(actor, { target, weapon, distance = null, reach = 5 }) {
	if (!target) return void warn("spycraft.grapple.noTarget");
	if (!(weapon && weapon.system.ready === "drawn" && attackKind(weapon.system.category) === "melee")) return void warn("spycraft.holds.clobberWeapon");
	if (outOfGrapple(actor, target, { distance, reach })) return null;
	const penalty = clobberPenalty(weapon.system.hands);
	return postContest({
		kind: "clobber",
		phase: checkPhase(actor, target.actor),
		weapon: weapon.id,
		penalty,
		sides: checkSides(actor, target.actor, { name: target.token.name, modifiers: [{ label: "clobber", value: penalty }] })
	});
}

/**
 * Resolve a Clobber's check (p178), on the GM's client. Lost, it's a lost grapple check (p359–360); won, its damage
 * and the throw take the place of the hold and every benefit. Either way the grapple ends.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {{winner: string, critical: boolean}} summary
 * @returns {Promise<object>}
 */
async function resolveClobber(message, state, summary) {
	const [first, second] = state.sides;
	const grappler = fromUuidSync(first.members[0].uuid);
	const target = fromUuidSync(second.members[0].uuid);
	if (!grappler || !target) {
		warn("spycraft.check.gone");
		return null;
	}
	const grapplerWon = summary.winner === first.key;
	const checked = grapplerWon ? {
		over: true,
		lines: [
			...(state.lines ?? []), t("spycraft.contest.won", { name: first.name }),
			...(state.phase === "hold" ? await unmuteWinner(grappler, target, first.name) : [])
		]
	} : await resolveGrapple(message, state, summary);
	if (!checked) return null;
	const names = { winner: first.name, loser: second.name };
	return { ...checked, lines: [...checked.lines, ...(await finishClobber(message, state, { grappler, target, grapplerWon, names }))] };
}

/**
 * Clobber's end (p178). Won, the character's standard unarmed damage, then the weapon's standard damage once, twice or
 * three times (Darting Weapon, Flashing Weapon), each with takedown, and the opponent lands in an adjacent empty
 * square. Won or lost, the grapple between them ends, and the character's attacks on that opponent are barred for the
 * rest of the round.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {{grappler: Actor, target: Actor, grapplerWon: boolean, names: {winner: string, loser: string}}} input
 * @returns {Promise<string[]>}
 */
async function finishClobber(message, state, { grappler, target, grapplerWon, names }) {
	const lines = [];
	const weapon = grappler.items.get(state.weapon) ?? null;
	const title = t("spycraft.holds.clobber");
	if (grapplerWon) {
		await dealTrickDamage(grappler, target, { title, from: "unarmed", names, source: message.id });
		const hits = weapon ? clobberWeaponHits(grappler.system.featEffects?.clobberHits) : 0;
		for (let hit = 0; hit < hits; hit++) {
			await dealTrickDamage(grappler, target, { title, from: "weapon", weapon, qualities: ["TKD"], names, source: message.id });
		}
		lines.push(t("spycraft.holds.clobbered", { name: names.winner, target: names.loser, weapon: weapon?.name ?? "", hits }));
	}
	if (grapplingWith(grappleOf(grappler), target.uuid)) {
		await release(grappler, target);
		lines.push(t("spycraft.holds.clobberEnds", { name: names.winner, target: names.loser }));
	}
	if (grapplerWon) {
		lines.push(...(await throwOpponent(target, names.loser, { pick: "spycraft.holds.pickClobber", done: "spycraft.holds.clobberedTo" })));
	}
	await barClobbered(grappler, target);
	lines.push(t("spycraft.holds.clobberBarred", { name: names.winner, target: names.loser }));
	return lines;
}

/**
 * When a character stops being held, whoever held them lets go (p359): the
 * GM may end a grapple by taking the held status off. Runs on the active GM's client.
 * @param {ActiveEffect} effect
 */
async function onEffectDeleted(effect) {
	if (game.user !== game.users.activeGM) return;
	// Out of the pin, a Breathtaking Hold's suffocation ends, even while still held (p190; M110).
	if (effect.parent instanceof Actor && effect.statuses.has("pinned") && !effect.parent.statuses.has("pinned")) await endPinSuffocation(effect.parent);
	if (resolving) return;
	const actor = effect.parent;
	if (!(actor instanceof Actor) || !(effect.statuses.has("held") || effect.statuses.has("pinned"))) return;
	if (heldByAnother(actor, effect)) return;
	const record = grappleOf(actor);
	for (const uuid of record.heldBy) {
		const holder = fromUuidSync(uuid);
		if (holder) await release(holder, actor);
	}
}

/**
 * A token deleted from the scene lets go of its holds, and anyone holding it lets go (M149). Its character's UUID no
 * longer resolves if the token wasn't linked, so the others' records and statuses are cleaned here; a linked actor
 * with another token on the scene keeps its holds. Active GM.
 * @param {TokenDocument} token
 */
async function onTokenDeleted(token) {
	if (game.user !== game.users.activeGM) return;
	const uuid = goneActorUuid(token);
	if (!uuid) return;
	const self = token.actorLink ? fromUuidSync(uuid) : null;
	const candidates = new Set([...game.actors, ...(token.parent?.tokens.map((other) => other.actor) ?? [])].filter(Boolean));
	for (const actor of candidates) {
		// Most characters hold no one: read only the records there are.
		if (actor.uuid === uuid || !actor.getFlag(SYSTEM_ID, RECORD_FLAG)) continue;
		if (!namedInHolds(storedGrapple(actor)).includes(uuid)) continue;
		if (self) await release(self, actor);
		else await releaseGone(actor, uuid);
	}
}

/**
 * End every hold a character is in, on either side, as they leave the scene without their token being deleted: an NPC
 * that cheats fate slips away hidden (p400; F-036). Each partner is released as a deleted token's would be.
 * @param {Actor} actor
 * @returns {Promise<void>}
 */
export async function endHoldsOf(actor) {
	const uuid = actor?.uuid;
	if (!uuid) return;
	const tokens = actor.getActiveTokens?.(false, true) ?? [];
	const scenes = new Set(tokens.map((token) => token.parent).filter(Boolean));
	const candidates = new Set([...game.actors, ...[...scenes].flatMap((scene) => scene.tokens.map((token) => token.actor))].filter(Boolean));
	const mine = namedInHolds(storedGrapple(actor));
	for (const other of candidates) {
		if (other.uuid === uuid) continue;
		const theirs = other.getFlag(SYSTEM_ID, RECORD_FLAG) ? namedInHolds(storedGrapple(other)) : [];
		if (theirs.includes(uuid) || mine.includes(other.uuid)) await release(actor, other);
	}
}

/**
 * Everyone a grapple record names: whom the character holds and is held by, garrotes, is joint-locked by, mutes and
 * puts to sleep.
 * @param {ReturnType<typeof grappleRecord>} record
 * @returns {string[]} Their uuids.
 */
const namedInHolds = (record) => [...record.holding, ...record.heldBy, ...record.garroting, ...record.jointLockedBy, record.muting, record.sleeper?.target]
	.filter(Boolean);

/**
 * One side of release, for a character whose partner in the hold is gone: its record without them, and the statuses
 * the hold gave it.
 * @param {Actor} actor
 * @param {string} uuid The partner who's gone.
 */
async function releaseGone(actor, uuid) {
	const was = storedGrapple(actor);
	const record = withoutGone(was, (id) => id === uuid);
	await saveRecord(actor, record);
	if (was.holding.length && !record.holding.length) await dropVulnerable(actor);
	if (was.heldBy.length && !record.heldBy.length) await removeStatuses(actor, shotHoldOf(actor) ? ["pinned"] : ["held", "pinned"]);
}

/**
 * Whether a character is in a grapple, when the only action they may take is
 * a grapple check (p359).
 * @param {Actor} actor
 * @returns {boolean}
 */
export const isGrappling = (actor) => inGrapple(grappleOf(actor));

/**
 * Refuse a non-free action to a grapple participant, holder or held: the only one they may take is the grapple's opposed
 * check (p359; F-031). Drawing and holstering, reloading and attacking are each refused, with a warning.
 * @param {Actor} actor
 * @returns {boolean} Whether it was refused.
 */
export function refusedInGrapple(actor) {
	if (!actor || !isGrappling(actor)) return false;
	warn("spycraft.grapple.onlyChecks", { name: actor.name });
	return true;
}

/**
 * A Join button on a grapple being started, for a controlled token not in it yet (p359).
 * @param {object} state
 * @returns {object[]}
 */
function controls(state) {
	if (state.phase !== "start") return [];
	const joiner = canvas.ready ? canvas.tokens.controlled.find((token) => token.actor?.isOwner) : null;
	if (!joiner || state.sides.some((side) => side.members.some((member) => member.uuid === joiner.actor.uuid))) return [];
	return [{
		action: "join", data: { uuid: joiner.actor.uuid, name: joiner.name }, icon: "fa-solid fa-user-plus",
		label: t("spycraft.grapple.join", { name: joiner.name, side: state.sides[0].name })
	}];
}

/** What the grapple card's buttons do, on the GM's client (module/actions/contest.js). */
const ACTIONS = {
	/**
	 * Join the grappler's side with a full action (p359): someone adjacent to the target who acts on the grappler's
	 * Initiative Count, while the target's Size allows another. The GC may let anyone act on it.
	 */
	async join(_message, state, { uuid, name }, user) {
		const joiner = fromUuidSync(uuid);
		const [ours, theirs] = state.sides;
		const target = fromUuidSync(theirs.members[0]?.uuid);
		if (!joiner || !target || state.phase !== "start" || !(user.isGM || joiner.testUserPermission(user, "OWNER"))) return null;
		if (state.sides.some((side) => side.members.some((member) => member.uuid === uuid))) return null;
		const label = name || shownName(joiner);
		const grapplers = [...sideActors(ours), ...grappleOf(target).heldBy.map((id) => fromUuidSync(id)).filter(Boolean)];
		const problem = joinProblem(joiner, target, { grapplers, leader: user.isGM ? null : fromUuidSync(ours.members[0].uuid) });
		if (problem) return { lines: [...(state.lines ?? []), t(`spycraft.grapple.joinRefused.${problem}`, { name: label, target: theirs.name })] };
		await takeAction(joiner, "full");
		const sides = state.sides.map((side) => (side === ours ? { ...side, members: [...side.members, memberOf(joiner, target, { name: label })] } : side));
		return { sides, lines: [...(state.lines ?? []), t("spycraft.grapple.joined", { name: label, side: ours.name })] };
	}
};

/**
 * A grapple check's resolution, during which its holds end by the check rather than by the held status going.
 * @param {(message: ChatMessage, state: object, summary: object) => Promise<object|null>} resolve
 * @returns {(message: ChatMessage, state: object, summary: object) => Promise<object|null>}
 */
const whileResolving = (resolve) => async (...args) => {
	resolving++;
	try {
		return await resolve(...args);
	} finally {
		resolving--;
	}
};

/**
 * The error and threat ranges of a grapple check made with a squeeze or swallow (Table 7.12's note, p451): the natural
 * attack's own, for the Athletics check of the one who made the Grapple action with it. The check starts from them, so an
 * untrained attacker's wider error range and what feats and conditions change still count.
 * @param {object} state The contest's.
 * @param {import("./contest.js").ContestSide} side
 * @returns {{error: number, threat: number}|null} Null for any other check.
 */
function naturalRanges(state, side) {
	if (!state.weapon || side.key !== state.sides[0]?.key) return null;
	const weapon = fromUuidSync(side.members[0]?.uuid ?? "")?.items?.get(state.weapon);
	const kind = weapon?.getFlag(SYSTEM_ID, NATURAL_KIND_FLAG);
	return kind ? naturalGrappleRanges(kind, weapon.system.caliber) : null;
}

/** What a grapple check's card is and rolls (p359), shared by the grapple and Clobber (p178) kinds. */
const GRAPPLE_CHECK = {
	title: (state) => t(`spycraft.grapple.title.${state.phase}`),
	cooperative: true,
	roller: (_state, side) => side.members[0]?.uuid ?? null,
	check: (state, side) => ({
		skill: GRAPPLE.skill,
		attribute: GRAPPLE.attribute,
		tags: [...GRAPPLE.tags],
		// Feats about "skill checks made as part of a Grapple action" read it (module/rules/feat-conditions.js).
		action: "grapple",
		...((state.untrained ?? []).includes(side.members[0]?.uuid) ? { errorIncrease: UNTRAINED_ERROR } : {}),
		baseRanges: naturalRanges(state, side),
		reason: t("spycraft.grapple.reason", { name: state.sides.find((entry) => entry.key !== side.key)?.name ?? "" })
	})
};

/** Called during init. */
export function registerGrapples() {
	CONFIG.queries[JOIN_QUERY] = onJoinQuery;
	CONFIG.queries[COUP_QUERY] = answerCoup;
	CONFIG.queries[BENEFIT_QUERY] = chooseBenefit;
	CONFIG.queries[FREE_TRICK_QUERY] = onFreeTrick;
	registerActionPart({ field: "grappleTrick", posts: true, prepare: prepareFreeTrick, run: runFreeTrick });
	registerContestKind("grapple", {
		...GRAPPLE_CHECK,
		tags: (state) => (state.convert ? [t("spycraft.attack.convert")] : []),
		controls,
		actions: ACTIONS,
		resolve: whileResolving(resolveGrapple)
	});
	registerContestKind("clobber", {
		...GRAPPLE_CHECK,
		tags: () => [t("spycraft.holds.clobber")],
		resolve: whileResolving(resolveClobber)
	});
	Hooks.on("deleteActiveEffect", onEffectDeleted);
	Hooks.on("deleteToken", (token) => onTokenDeleted(token).catch((error) => console.error(error)));
	registerDamageControls(headButtControls);
	Hooks.on("createChatMessage", onHeadButtPosted);
	registerGrappleGear();
}
