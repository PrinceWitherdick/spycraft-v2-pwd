import { t, warn } from "../i18n.js";
import { ACTIONS } from "../rules/combat.js";
import { swappedCondition } from "../rules/conditions.js";
import { timeOverrides } from "../rules/action-time.js";
import { resolveValue, ruleEffects } from "../rules/feat-rules.js";
import { sizeSteps } from "../rules/grapple.js";
import {
	MANEUVERS, bullRushCharge, bullRushSquares, bullRushSwap, maneuverEffects, maneuverTricks, nextAttackUntil, nextAttacksAfter, nextAttacksAgainst,
	sizeAllows, sizeModifiers, sparedEffects, withNextAttack
} from "../rules/maneuvers.js";
import { SWEEP_TIME, sweepSizeModifier, sweepSprawls } from "../rules/sweeps.js";
import { registerAttackStep } from "./attack-steps.js";
import { actorSize } from "./grapple.js";
import { chooseOption, confirm } from "./check.js";
import { addStatusFor, addStatusWithAdds } from "./conditions.js";
import { answerTaunt, tauntAllows, tauntBy } from "./condition-play.js";
import { undermineHold } from "../rules/hit-triggers.js";
import { postContest, postSweep, registerContestKind, runAction, sweepTitle } from "./contest.js";
import { applyDamage } from "./damage.js";
import { actorRules, rollerContext } from "./feat-rules.js";
import { combatRound, combatantOf } from "./initiative.js";
import { actorToken, currentTargets, shownName } from "./scene.js";
import { mountRiddenBy } from "./npc-situation.js";
import { vehicleAboard } from "./vehicle-qualities.js";
import { findCheck } from "../rules/checks-table.js";
import { maneuverCheck } from "../rules/vehicles.js";
import { reachesUnhurt } from "../rules/standing.js";
import { opponentOnceKey, snakeDrawable } from "../rules/close-combat.js";
import { THREATEN_UNHURT, threatenRefusal } from "./standing.js";

/**
 * Combat maneuvers settled by opposed checks (module/rules/maneuvers.js): the
 * acting character picks one against the user's target, and a trick to make it
 * with if their feats give one; a contest card rolls both sides' checks, and
 * resolving it applies the outcome. The checks carry the maneuver as their
 * action, so feats about "skill checks for the Trip action" find them
 * (module/rules/feat-rules.js). Since M64 the outcome's pushes, next-attack
 * bonuses and Trip's follow-ups are carried out too, not only noted.
 */

/**
 * The key a once-per-opponent trick is kept under on the target's combatant (One Warning, p189).
 * @param {object} trick
 * @param {Actor} actor
 * @returns {string}
 */
const onceKey = (trick, actor) => `trick-${trick.key}-${actor.id}`;

/**
 * Whether a Threaten barred only because the character hasn't hurt the target may still be made once something is
 * chosen: a trick that reaches the unhurt (One Warning, p189), or in a started fight a cheaper Threaten that does
 * (Stare Down's free one, p68).
 * @param {Actor} actor
 * @param {string} time The Threaten's time otherwise.
 * @param {boolean} free It takes no action already.
 * @returns {boolean}
 */
function reachesUnhurtLater(actor, time, free) {
	const rules = actorRules(actor);
	if (maneuverTricks(rules, "threaten").some(reachesUnhurt)) return true;
	return !free && Boolean(combatantOf(actor)?.combat?.started) && timeOverrides(rules, "threaten", time).some(reachesUnhurt);
}

/**
 * Ask which of the character's tricks to make a maneuver with, if any (p178: a trick names the action it's made with).
 * @param {Actor} actor
 * @param {string} key
 * @returns {Promise<object|null|false>} The trick's rule, null for none, or false when the dialog was closed.
 */
async function pickTrick(actor, key) {
	const tricks = maneuverTricks(actorRules(actor), key);
	if (!tricks.length) return null;
	const picked = await chooseOption({
		title: t(`spycraft.maneuvers.names.${key}`),
		label: t("spycraft.maneuvers.trick"),
		options: [{ value: "", label: t("spycraft.maneuvers.noTrick") }, ...tricks.map((trick) => ({ value: trick.key, label: trick.text }))]
	});
	if (picked === null || picked === undefined) return false;
	return tricks.find((trick) => trick.key === picked) ?? null;
}

/**
 * Start a maneuver against the user's target: check it may be made, ask for a trick, count its time, and post its
 * contest.
 * @param {Actor} actor
 * @param {string} key A key of MANEUVERS.
 * @param {object} [options]
 * @param {boolean} [options.free=false] It takes no action, as a reaction's does (Thrust Kick, Weather the Storm, p187).
 * @param {{actor: Actor, token: Token|TokenDocument}} [options.against] Its target, in place of the user's.
 * @param {boolean} [options.back=false] A free Trip back after a critical one, which can't prompt a third (p363).
 * @param {{skill: string, attribute: string, tags?: string[]}|null} [options.swap] The skill the acting side's check is
 *   made with in place of the maneuver's own, as a reaction's rule names it (Tricky's Acrobatics (Dex), p41).
 * @returns {Promise<ChatMessage|null>}
 */
export async function startManeuver(actor, key, { free = false, against = null, back = false, swap: given = null } = {}) {
	const maneuver = MANEUVERS[key];
	const [target] = against ? [against] : currentTargets();
	if (!maneuver || !actor) return null;
	const { animalMay } = await import("./combat-actions.js");
	// Fan Service: a Feint against every adjacent opponent at once, as a full action, if the player likes (p205; M88).
	if (!free && !against && !back && animalMay(actor, key)) {
		const { offerSweep } = await import("./sweeps.js");
		const swept = await offerSweep(actor, key);
		if (swept) {
			const { takeAction } = await import("./combat-actions.js");
			await takeAction(actor, SWEEP_TIME);
			const [first] = await startSweep(actor, key, swept.opponents, { name: swept.name });
			return first ?? null;
		}
	}
	if (!target) return void warn("spycraft.maneuvers.noTarget");
	// A taunted character's next action must be an attack on the taunter (p363; M142).
	if (!free && !tauntAllows(actor, { attack: ACTIONS[key]?.group === "attack", target: target.actor })) return null;
	if (!animalMay(actor, key)) return void warn("spycraft.npc.animalCantAct", { name: actor.name, action: t(`spycraft.maneuvers.names.${key}`) });
	// The gate attacks and Initiative actions pass (M150): a stunned or held character can't Trip. A free maneuver, set
	// off by something else, skips only the turn.
	const { mayTakeAction } = await import("./combat-actions.js");
	const { isCornered } = await import("./map-reading.js");
	if (!mayTakeAction(actor, key, { turn: !free, cornered: isCornered(actor) })) return null;
	// Out of reach on the map: a player is refused, the GC warned (M150). One set off by something else is in reach already.
	if (!free) {
		const { outOfReach } = await import("./sweeps.js");
		if (outOfReach(actor, key, target)) return null;
	}
	if (maneuver.sized && !sizeAllows(actorSize(actor), actorSize(target.actor))) return void warn("spycraft.maneuvers.tooBig", { name: target.token.name });
	// A Threaten humiliates only an opponent within CQB Range whom the character's attacks have hurt, unless Glint of
	// Madness or CQB Mastery lets them threaten one they haven't (p182, p205, p363). One Warning's trick and Stare
	// Down's free Threaten reach one too once they're chosen, below (p68, p189).
	let time = ACTIONS[key]?.time ?? maneuver.time;
	const refusal = key === "threaten" ? threatenRefusal(actor, target) : null;
	const unhurt = refusal === THREATEN_UNHURT;
	if (refusal && !(unhurt && reachesUnhurtLater(actor, time, free))) return void warn(refusal, { name: target.token.name });
	const theirs = combatantOf(target.actor);
	const round = theirs?.combat?.round ?? 0;
	if (maneuver.oncePerRound && theirs?.system.maneuvered?.[key] === round && round) {
		return void warn("spycraft.maneuvers.already", { name: target.token.name, maneuver: t(`spycraft.maneuvers.names.${key}`) });
	}
	const trick = await pickTrick(actor, key);
	if (trick === false) return null;
	// Once per opponent a combat (One Warning, p189): the target's combatant keeps who has used it on them.
	if (trick?.oncePerOpponent && theirs?.combat?.started && theirs.system.maneuvered?.[onceKey(trick, actor)]) {
		return void warn("spycraft.maneuvers.trickOnce", { trick: trick.text, name: target.token.name });
	}
	const { actionTimeFor, takeAction } = await import("./combat-actions.js");
	// Stare Down's free Threaten spends the drop it answers (p68; M151): another drop gives another.
	const spendDrop = async (rule) => {
		const own = rule.when?.dropped ? combatantOf(actor) : null;
		if (own?.isOwner && own.system.dropRound != null) await own.update({ "system.dropRound": null }, { turnEvents: false });
	};
	if (unhurt && !reachesUnhurt(trick)) {
		// Only a cheaper Threaten that reaches the unhurt is left (Stare Down): asked before the action is counted.
		const cheaper = free ? time : await actionTimeFor(actor, key, time, { only: reachesUnhurt, used: spendDrop });
		if (cheaper === time) return void warn(refusal, { name: target.token.name });
		time = cheaper;
	}
	// A cheaper action that's once per opponent a combat (Snake Strike, p177): the target's combatant keeps who has used
	// it on them, as for a once-per-opponent trick, once the maneuver is settled.
	const spentOn = (rule) => Boolean(rule.oncePerOpponent && theirs?.combat?.started && theirs.system.maneuvered?.[opponentOnceKey(rule.ref, actor.id)]);
	let once = null;
	let snake = null;
	if (!free) {
		// An attack action at the taunter answers a Taunt (p363; M142).
		if (ACTIONS[key]?.group === "attack") await answerTaunt(actor, target.actor);
		await takeAction(actor, time, {
			action: key,
			// Its Taunt was settled as it began.
			tauntHeld: true,
			only: (rule) => {
				if (!spentOn(rule)) return true;
				ui.notifications.info(t("spycraft.closeCombat.onceSpent", { rule: rule.name, name: target.token.name }));
				return false;
			},
			used: async (rule) => {
				if (rule.oncePerOpponent && theirs?.combat?.started) once = opponentOnceKey(rule.ref, actor.id);
				if (rule.keepsDraw) snake = rule;
				await spendDrop(rule);
			}
		});
		// Snake Strike's free action draws a weapon unused this combat as part of the Feint, for its die (p177; F-143).
		if (snake && key === "feint") await snakeDraw(actor, snake);
		// A Bull Rush's full action includes its move to the opponent (p356; M150).
		const own = key === "bullRush" ? combatantOf(actor) : null;
		if (own?.combat?.started && own.isOwner) {
			const charge = bullRushCharge(own.system);
			if (charge.spent !== own.system.spent || charge.movedHalves !== own.system.movedHalves) {
				await own.update({ "system.spent": charge.spent, "system.movedHalves": charge.movedHalves });
			}
		}
	}
	const sizes = maneuver.sized ? sizeModifiers(actorSize(actor), actorSize(target.actor)) : { actor: 0, target: 0 };
	const self = { uuid: actor.uuid, name: shownName(actor) };
	const swap = given ?? (key === "bullRush" ? mountedSwap(actor) : null) ?? await impressSwap(actor, key);
	const ours = [
		...(sizes.actor ? [{ label: "size", value: sizes.actor }] : []),
		// A trick's bonus with the check (Torpedo's +2, p189).
		// A Threaten's Intimidate check takes Stone Cold's drops and a Backhand on the target as every Intimidate check does,
		// from its situation (module/actions/hit-triggers.js, p68, p207).
		...(Number(trick?.modifier) ? [{ label: "feat", name: trick.text, value: Math.trunc(Number(trick.modifier)) }] : [])
	];
	return postContest({
		kind: "maneuver",
		maneuver: key,
		round: 1,
		combatRound: round,
		...(trick ? { trick: { key: trick.key, text: trick.text } } : {}),
		...(back ? { back: true } : {}),
		...(once ? { once } : {}),
		sides: [
			{ key: "a", name: self.name, members: [self], modifiers: ours, ...(swap ? { swap } : {}) },
			{
				key: "b", name: target.token.name, members: [{ uuid: target.actor.uuid, name: target.token.name }],
				modifiers: sizes.target ? [{ label: "size", value: sizes.target }] : []
			}
		]
	});
}

/**
 * Snake Strike's draw, part of its free Feint (p177; F-143): a stowed weapon the character hasn't used (attacked with)
 * yet this combat, picked when there's more than one, drawn at no cost of its own and kept for the die the Feint's win gives.
 * With none to draw, the Feint goes ahead and the die is asked at the attack.
 * @param {Actor} actor
 * @param {object} rule The Snake Strike rule taken.
 */
async function snakeDraw(actor, rule) {
	const { drawWeapon, handHeld } = await import("./readiness.js");
	const drawable = new Set(snakeDrawable(actor.items.filter(handHeld).map((item) => ({
		id: item.id, stowed: item.system.ready === "stowed", carried: item.system.carried
	})), combatantOf(actor)?.system.usedWeapons ?? []));
	const unused = actor.items.filter((item) => drawable.has(item.id));
	if (!unused.length) return void ui.notifications.info(t("spycraft.closeCombat.snakeNoDraw", { name: actor.name }));
	const picked = unused.length === 1 ? unused[0].id : await chooseOption({
		title: rule.name ?? rule.text, label: t("spycraft.closeCombat.snakeDraw"),
		options: unused.map((item) => ({ value: item.id, label: item.name }))
	});
	const weapon = picked ? actor.items.get(picked) : null;
	if (!weapon || !(await drawWeapon(actor, weapon, { free: true }))) return;
	const { recordSnakeDraw } = await import("./opponent-facts.js");
	await recordSnakeDraw(actor, rule, weapon.id);
}

/**
 * Start a sweep (M88): one maneuver against each of several opponents, the acting side's check rolled once for all of
 * them and each opponent resisting on their own contest card (Quake Strike's Trip, p68; Fan Service's Feint, p205).
 * The caller has charged its time. Opponents the maneuver's Size limit rules out are left out, and named.
 * @param {Actor} actor
 * @param {string} key A key of MANEUVERS.
 * @param {{actor: Actor, token: TokenDocument}[]} opponents
 * @param {object} [options]
 * @param {string} options.name What the sweep is, for the cards' titles (the rule's name).
 * @param {boolean} [options.sprawlOnCrit=false] The actor is sprawled by their critical failure or an opponent's
 *   critical success (Quake Strike, p68).
 * @returns {Promise<ChatMessage[]>}
 */
export async function startSweep(actor, key, opponents, { name, sprawlOnCrit = false }) {
	const maneuver = MANEUVERS[key];
	if (!maneuver || !actor) return [];
	const size = actorSize(actor);
	const reached = maneuver.sized ? opponents.filter((entry) => sizeAllows(size, actorSize(entry.actor))) : opponents;
	for (const entry of opponents.filter((item) => !reached.includes(item))) warn("spycraft.maneuvers.tooBig", { name: entry.token.name });
	if (!reached.length) return [];
	const swap = await impressSwap(actor, key);
	return postSweep({ uuid: actor.uuid, name: shownName(actor) }, reached, {
		state: { kind: "maneuver", maneuver: key, ...(sprawlOnCrit ? { sprawlOnCrit: true } : {}) },
		name, combatRound: combatRound(combatantOf(actor)), swap,
		modifiers: (entry) => {
			const modifier = maneuver.sized ? sweepSizeModifier(size, actorSize(entry.actor)) : 0;
			return modifier ? [{ label: "size", value: modifier }] : [];
		}
	});
}

/**
 * Whether a character makes a maneuver with Impress (Cha) in place of its skill, as a feat lets them (Fan Service,
 * p205): asked, since it's their choice. The skill and attribute the acting side's check takes, or null.
 * @param {Actor} actor
 * @param {string} key "feint", "diversion" or another maneuver's key.
 * @returns {Promise<{skill: string, attribute: string, tags: string[]}|null>}
 */
export async function impressSwap(actor, key) {
	if (!(actor?.system?.featEffects?.impressFor ?? []).includes(key)) return null;
	const title = key === "diversion" ? t("spycraft.combat.diversionTitle") : t(`spycraft.maneuvers.names.${key}`);
	const yes = await confirm(title, t("spycraft.maneuvers.useImpress"));
	return yes ? { skill: "impress", attribute: "cha", tags: ["VIS"] } : null;
}

/* -------------------------------------------- */
/*  Next-attack bonuses (p359, p363)            */
/* -------------------------------------------- */

/**
 * Give a character a bonus with their next attack on an opponent: a critical Feint's +2 until the following round
 * ends, or what beating a Taunt or Threaten gives for the rest of the combat (p359, p363). Only in a started combat.
 * @param {Actor} who
 * @param {Actor} opponent
 * @param {{source: string, value: number, lasts: string, label: string}} bonus
 * @returns {Promise<boolean>} Whether it's held.
 */
export async function giveNextAttack(who, opponent, { source, value, lasts, label }) {
	const combatant = combatantOf(who);
	if (!combatant?.combat?.started || !combatant.isOwner || !opponent) return false;
	const entry = { source, opponent: opponent.uuid, value: Math.trunc(value), until: nextAttackUntil(lasts, combatRound(combatant)), label };
	await combatant.update({ "system.nextAttacks": withNextAttack(combatant.system.nextAttacks, entry) }, { turnEvents: false });
	return true;
}

/**
 * The bonuses a character holds with their next attack on an opponent, as attack modifiers.
 * @param {Actor} actor
 * @param {Actor|null|undefined} opponent
 * @returns {{label: string, name: string, value: number}[]}
 */
export function nextAttackModifiers(actor, opponent) {
	const combatant = combatantOf(actor);
	if (!opponent || !combatant?.combat?.started) return [];
	return nextAttacksAgainst(combatant.system.nextAttacks, opponent.uuid, combatRound(combatant))
		.map((entry) => ({ label: "feat", name: entry.label || t("spycraft.maneuvers.nextAttack"), value: entry.value }));
}

/**
 * The combatant update that uses up the bonuses a character held with their next attack on an opponent, once the
 * attack is made, and drops those that have run out; null when there's nothing to change. For the attack's own
 * update of the combatant (module/actions/combat-actions.js recordAttack).
 * @param {Actor} actor
 * @param {Actor|null|undefined} opponent
 * @returns {object|null}
 */
export function nextAttacksSpent(actor, opponent) {
	const combatant = combatantOf(actor);
	if (!opponent || !combatant?.combat?.started || !combatant.isOwner) return null;
	const before = combatant.system.nextAttacks ?? [];
	const after = nextAttacksAfter(before, opponent.uuid, combatRound(combatant));
	return after.length !== before.length ? { "system.nextAttacks": after } : null;
}

/* -------------------------------------------- */
/*  Resolving                                   */
/* -------------------------------------------- */

/**
 * The trick a maneuver was made with, as the actor's rules hold it now.
 * @param {Actor|null} actor
 * @param {object} state
 * @returns {object|null}
 */
function trickOf(actor, state) {
	if (!actor || !state.trick) return null;
	return maneuverTricks(actorRules(actor), state.maneuver).find((rule) => rule.key === state.trick.key) ?? null;
}

/**
 * What the acting character's feats change about a maneuver's outcome (effects in the "maneuver" scope), read with
 * the weapons they hold ready: CQB Mastery's smaller bonus for an opponent who beats a Threaten, and CQB Supremacy's
 * final attack after one (p183–184).
 * @param {Actor} actor
 * @param {string} key
 * @param {object|null} trick
 * @returns {{effects: object, applied: object[]}}
 */
function riders(actor, key, trick) {
	const rules = actorRules(actor);
	return ruleEffects(rules, "maneuver", { ...rollerContext(actor, { rules }), action: key, trick: trick?.key ?? "" });
}

/**
 * The skill a mounted character or a driver Bull Rushes with (p356): their mount's or vehicle's Maneuver check's, with
 * no Armor Check Penalty (bullRushSwap). A rider is the character an animal NPC's `rider` names; a driver, the one
 * aboard a vehicle as its driver. Null on foot.
 * @param {Actor} actor
 * @returns {{skill: string, attribute: string, tags: string[]}|null}
 */
function mountedSwap(actor) {
	const aboard = vehicleAboard(actor);
	if (aboard?.driver) {
		const system = aboard.vehicle.system;
		return bullRushSwap(maneuverCheck(system.vehicleType, system.qualityList ?? []), findCheck);
	}
	const mount = mountRiddenBy(actor);
	return mount ? bullRushSwap({ skill: "survival", check: "maneuverAnimal" }, findCheck) : null;
}

/**
 * Push a Bull Rush's target straight back (p356): 1 square, 1 more per 4 points of difference, and 1 more per Size
 * category the actor is bigger; on a critical, 2 and 1 more per 2 points (p357). Something in the way stops it, and the
 * target takes the actor's standard unarmed damage; the obstruction's card then asks for its Damage save, or the
 * obstructing character's Athletics check, against the actor's result, and the push goes on past it if it gives way
 * (p356; module/actions/bull-rush.js). The actor moves along behind, ending next to the target (p357).
 * @param {Actor} actor
 * @param {Actor} target
 * @param {{margin: number, critical?: boolean, names: object, source: string, result?: number|null}} input `result`: the
 *   actor's check result, which an obstruction is tested against.
 * @returns {Promise<string[]>} Lines for the card.
 */
async function bullRushPush(actor, target, { margin, critical = false, names, source, result = null }) {
	const squares = bullRushSquares(margin, sizeSteps(actorSize(target), actorSize(actor)), critical);
	const token = actorToken(target);
	const from = actorToken(actor);
	const { obstructed, pushAndFollow } = await import("./bull-rush.js");
	const distance = token?.parent?.grid?.distance ?? 5;
	const push = token ? await pushAndFollow(token, from, squares * distance) : { onGrid: false, moved: 0, blocked: false };
	if (!push.onGrid) return [t("spycraft.maneuvers.pushByHand", { target: names.target, squares })];
	const lines = [t("spycraft.maneuvers.pushed", { target: names.target, squares: push.moved / distance, of: squares })];
	// The actor follows along the path the target cleared, so they end as they began: side by side (p357).
	if (push.moved && from) lines.push(t("spycraft.maneuvers.followed", { actor: names.actor, target: names.target }));
	if (push.blocked) {
		const { dealTrickDamage } = await import("./grapple.js");
		const dealt = await dealTrickDamage(actor, target, { title: t("spycraft.maneuvers.names.bullRush"), source: `${source}-blocked` });
		lines.push(t("spycraft.maneuvers.pushBlocked", { target: names.target, actor: names.actor, amount: dealt }));
		const remaining = squares - Math.round(push.moved / distance);
		if (Number.isFinite(result) && remaining > 0) lines.push(...await obstructed(actor, target, { remaining, result, source }));
	}
	return lines;
}

/**
 * A lost Bull Rush moves the actor back 1 square from the target (p356), when there's room.
 * @param {Actor} actor
 * @param {Actor} target
 * @param {object} names
 * @returns {Promise<string[]>}
 */
async function stepBack(actor, target, names) {
	const token = actorToken(actor);
	const { pushAway } = await import("./stance-moves.js");
	const step = token ? await pushAway(token, actorToken(target), token.parent?.grid?.distance ?? 5, "stepBack") : { onGrid: false, moved: 0 };
	if (!step.onGrid) return [t("spycraft.maneuvers.notes.bullRushBack", names)];
	return [t(step.moved ? "spycraft.maneuvers.steppedBack" : "spycraft.maneuvers.noRoomBack", { actor: names.actor })];
}

/**
 * What a won maneuver's trick adds (p187–191): its damage, flash and bang as much again, the save against it, the
 * statuses the actor takes, extra stress, and Defense against the target for 1 full round.
 * @param {object} trick
 * @param {{actor: Actor, target: Actor, names: object, source: string}} input
 * @returns {Promise<string[]>}
 */
async function trickWin(trick, { actor, target, names, source }) {
	const win = trick.win ?? {};
	const lines = [t("spycraft.maneuvers.trickUsed", { actor: names.actor, trick: trick.text, target: names.target })];
	const { changeStatuses, dealTrickDamage } = await import("./grapple.js");
	if (win.self) {
		await changeStatuses(actor, target, { self: win.self });
		for (const status of win.self.add ?? []) lines.push(t("spycraft.maneuvers.status", { name: names.actor, status: t(`spycraft.conditions.${swappedCondition(status, actor?.system?.featEffects ?? {})}`) }));
	}
	let dealt = 0;
	if (win.damage) {
		dealt = await dealTrickDamage(actor, target, { title: trick.text, times: Number(win.damage.times) || 1, types: win.damage.types ?? null, source: `${source}-trick` });
		// As much flash and bang damage again (Double Hurl, p191).
		if (win.flashBang && dealt > 0) {
			const { postDamageCard } = await import("../chat/damage-card.js");
			const roll = await new Roll(String(dealt)).evaluate();
			await postDamageCard(actor, {
				attacker: actor.uuid, attackerName: names.actor, target: target.uuid, targetName: names.target,
				weapon: trick.text, formula: String(dealt), hits: [{ total: dealt, boosted: false }], types: ["flash", "bang"], against: "melee",
				strength: actor.system.attributes?.str?.value ?? 10, muscle: false, source: `${source}-flashBang`
			}, [roll]);
		}
	}
	if (win.save) {
		const { rollHitSaves } = await import("./save.js");
		await rollHitSaves(target, [{ name: trick.text, save: win.save }], dealt, actor?.uuid ?? "");
	}
	if (win.stress) {
		const stress = Math.max(0, Number(resolveValue(win.stress, {
			bab: actor.system.combat?.baseAttack ?? 0, targetBab: target.system.combat?.baseAttack ?? 0
		})) || 0);
		if (stress) {
			await applyDamage(target, { amounts: [stress], types: ["stress"], reason: trick.text, source: `${source}-stress` });
			lines.push(t("spycraft.maneuvers.damage", { name: names.target, amount: stress, type: t("spycraft.damageTypes.stress") }));
		}
	}
	if (win.defense) {
		const { setRoundDodge } = await import("./stance-moves.js");
		const held = await setRoundDodge(actor, `${source}-defense`, { opponent: target.uuid, dodge: Number(win.defense) || 0, plain: true });
		if (held) lines.push(t("spycraft.maneuvers.trickDefense", { actor: names.actor, value: win.defense, target: names.target }));
	}
	return lines;
}

/**
 * Resolve a maneuver (GM's client): the outcome's statuses, damage, pushes and next-attack bonuses, its trick's, and
 * the buttons it leaves for a final attack or a Trip back. For a once-a-round maneuver, the round its target was beaten
 * in.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {{winner: string, critical: boolean, margin: number}} summary
 * @returns {Promise<object>}
 */
async function resolveManeuver(message, state, summary) {
	const [first, second] = state.sides;
	const actor = fromUuidSync(first.members[0].uuid);
	const target = fromUuidSync(second.members[0].uuid);
	const actorWon = summary.winner === first.key;
	const outcome = { actorWon, critical: summary.critical };
	const lines = [t("spycraft.contest.won", { name: (actorWon ? first : second).name })];
	const names = { actor: first.name, target: second.name };
	const trick = trickOf(actor, state);
	const rider = actor ? riders(actor, state.maneuver, trick) : { effects: {}, applied: [] };
	const riderName = (key) => rider.applied.find((rule) => rule.key === key)?.name ?? "";
	const followUps = [];
	let effects = sparedEffects(maneuverEffects(state.maneuver, outcome), trick, outcome);
	// A Trip made back can't prompt a third (p363).
	if (state.back) effects = effects.filter((effect) => effect.followUp !== "tripBack");
	for (const [index, effect] of effects.entries()) {
		const who = effect.to === "actor" ? actor : target;
		const other = effect.to === "actor" ? target : actor;
		if (!who) continue;
		if (effect.push && other) {
			// The pusher's own check result, which an obstruction is tested against (p356).
			const pusherKey = other === actor ? first.key : second.key;
			const result = summary.sides?.find((side) => side.key === pusherKey)?.outcome?.result ?? null;
			lines.push(...await bullRushPush(other, who, { margin: summary.margin ?? 0, critical: Boolean(summary.critical), names, source: message.id, result }));
			continue;
		}
		if (effect.stepBack && other) {
			lines.push(...await stepBack(who, other, names));
			continue;
		}
		// A won Taunt: the loser must attack the taunter with their next available action (p363; M142).
		if (effect.taunted && other) await tauntBy(who, other);
		if (effect.status) {
			// Whichever side it lands on, the maneuver's maker prompted it (p348, p363).
			await addStatusFor(who, effect.status, effect.rounds, null, { prompter: actor });
			// The status it became, prone for sprawled in Prone Stance (p190; F-176).
			lines.push(t("spycraft.maneuvers.status", { name: names[effect.to], status: t(`spycraft.conditions.${swappedCondition(effect.status, who?.system?.featEffects ?? {})}`) }));
		}
		if (effect.damage) {
			// A feat's stress on top of a won Threaten's (Glint of Madness's Cha modifier, p205).
			const extra = state.maneuver === "threaten" && actorWon ? Math.max(0, Number(actor?.system.featEffects?.threatenStress) || 0) : 0;
			const roll = await new Roll(extra ? `${effect.damage.formula} + ${extra}` : effect.damage.formula).evaluate();
			await applyDamage(who, { amounts: [roll.total], types: effect.damage.types, reason: t(`spycraft.maneuvers.names.${state.maneuver}`) });
			lines.push(t("spycraft.maneuvers.damage", { name: names[effect.to], amount: roll.total, type: t(`spycraft.damageTypes.${effect.damage.types[0]}`) }));
		}
		if (effect.nextAttack) {
			// CQB Mastery: an opponent who beats a Threaten made with a readied ranged weapon gains 1 less (p183).
			const cut = state.maneuver === "threaten" && !actorWon ? Math.max(0, Number(rider.effects.threatenLossCut) || 0) : 0;
			const value = effect.nextAttack.value - cut;
			if (value <= 0) {
				lines.push(t("spycraft.maneuvers.noNextAttack", { target: names[effect.to], actor: names[effect.to === "actor" ? "target" : "actor"], rule: riderName("threatenLossCut") }));
				continue;
			}
			await giveNextAttack(who, other, {
				source: `${message.id}-${index}`, value, lasts: effect.nextAttack.lasts,
				label: t("spycraft.maneuvers.nextAttackFrom", { maneuver: t(`spycraft.maneuvers.names.${state.maneuver}`) })
			});
			lines.push(cut
				? t("spycraft.maneuvers.nextAttackCut", { target: names[effect.to], actor: names[effect.to === "actor" ? "target" : "actor"], value, rule: riderName("threatenLossCut") })
				: t(`spycraft.maneuvers.notes.${effect.note}`, names));
			continue;
		}
		if (effect.followUp && other) {
			followUps.push({ id: `${effect.followUp}${index}`, kind: effect.followUp, by: who.uuid, byName: names[effect.to], against: other.uuid, penalty: effect.penalty ?? 0, used: false });
		}
		if (effect.note) lines.push(t(`spycraft.maneuvers.notes.${effect.note}`, names));
	}
	// CQB Supremacy: a Threaten made with a readied ranged weapon that fails gives 1 final attack on its target (p184).
	if (state.maneuver === "threaten" && !actorWon && actor && target && rider.effects.threatenLostAttack) {
		followUps.push({ id: "threatenAttack", kind: "finalAttack", by: actor.uuid, byName: names.actor, against: target.uuid, penalty: 0, ranged: true, used: false });
		lines.push(t("spycraft.maneuvers.threatenAttack", { actor: names.actor, target: names.target, rule: riderName("threatenLostAttack") }));
	}
	// Undermine: a won Taunt bars the target's action dice and costs them the taunter's Cha modifier with Initiative and
	// skill checks, 1 round per Style feat (p207).
	if (state.maneuver === "taunt" && actorWon && actor && target && rider.effects.tauntUndermine) {
		const hold = undermineHold({ chaMod: actor.system.attributes?.cha?.mod ?? 0, styleFeats: Number(rider.effects.tauntUndermine) || 0 });
		await addStatusWithAdds(target, "undermined", hold.adds, { rounds: hold.rounds, prompter: actor });
		lines.push(t("spycraft.hitTriggers.undermined", { target: names.target, rounds: hold.rounds, penalty: -(hold.adds?.skill ?? 0), rule: riderName("tauntUndermine") }));
	}
	if (actorWon && trick?.win && actor && target) lines.push(...await trickWin(trick, { actor, target, names, source: message.id }));
	// A won Feint is kept for Side Stance's next attack, and Snake Strike's free one for its round (p177, p180; M111).
	if (state.maneuver === "feint" && actorWon && actor && target) {
		const { recordFeint } = await import("./opponent-facts.js");
		await recordFeint(actor, target, { snake: Boolean(state.once) });
	}
	// Venomous Dialogue: a won Taunt may crush its target instead, once a scene (p207; M109; module/actions/class-play.js).
	if (state.maneuver === "taunt" && actorWon && actor && target) {
		const { venomousRule } = await import("./class-play.js");
		// Taken, its line stands in the card for the Taunt's "must attack" (F-094).
		if (venomousRule(actor)) {
			followUps.push({
				id: "venomous", kind: "venomous", by: actor.uuid, byName: names.actor, against: target.uuid, penalty: 0, used: false,
				replaces: t("spycraft.maneuvers.notes.mustAttack", names),
				instead: t("spycraft.classAbilities.venomous.crushed", { name: names.actor, target: names.target })
			});
		}
	}
	// Quake Strike: the Brawler's critical failure, or any opponent's critical success, sprawls them (p68; M88).
	if (state.sprawlOnCrit && actor) {
		const outcomeOf = (side) => summary.sides?.find((entry) => entry.key === side.key)?.outcome ?? null;
		if (sweepSprawls(outcomeOf(first), outcomeOf(second))) {
			if (!actor.statuses?.has("sprawled")) await addStatusFor(actor, "sprawled");
			lines.push(t("spycraft.sweeps.sprawled", { name: names.actor, rule: state.sweepName ?? "" }));
		}
	}
	const theirs = combatantOf(target);
	if (theirs?.isOwner) {
		const marks = {
			...(actorWon && MANEUVERS[state.maneuver]?.oncePerRound ? { [`system.maneuvered.${state.maneuver}`]: state.combatRound ?? 0 } : {}),
			// A once-per-opponent trick is spent on this target for the combat, won or lost (One Warning, p189), as is a
			// once-per-opponent cheaper action (Snake Strike, p177).
			...(trick?.oncePerOpponent && actor ? { [`system.maneuvered.${onceKey(trick, actor)}`]: true } : {}),
			...(state.once ? { [`system.maneuvered.${state.once}`]: true } : {})
		};
		if (Object.keys(marks).length) await theirs.update(marks);
	}
	return { over: true, lines, followUps };
}

/* -------------------------------------------- */
/*  What a resolved maneuver leaves to do       */
/* -------------------------------------------- */

/**
 * The follow-ups a resolved maneuver offers this user: those not used yet whose character they own.
 * @param {object} state
 * @param {User} user
 * @returns {object[]}
 */
export function followUpControls(state, user) {
	return (state.followUps ?? []).filter((entry) => !entry.used && fromUuidSync(entry.by)?.testUserPermission(user, "OWNER")).map((entry) => ({
		action: entry.kind,
		data: { id: entry.id },
		icon: { tripBack: "fa-solid fa-person-falling", venomous: "fa-solid fa-comment-slash", disarmBack: "fa-solid fa-hand" }[entry.kind] ?? "fa-solid fa-hand-fist",
		label: t({ tripBack: "spycraft.maneuvers.tripBackButton", venomous: "spycraft.classAbilities.venomous.button", disarmBack: "spycraft.disarm.counterButton" }[entry.kind] ?? "spycraft.maneuvers.finalAttackButton", {
			name: entry.byName, penalty: entry.penalty ? ` (${entry.penalty < 0 ? "−" : "+"}${Math.abs(entry.penalty)})` : ""
		})
	}));
}

/**
 * Take a follow-up on this user's client: a final attack on the opponent (a critical Trip's at −4, p363; CQB
 * Supremacy's with a readied ranged weapon, p184), or the free Trip back a critical failure gives (p363). It's marked
 * used once it's under way; closing the attack dialog leaves it to take again.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {string} _action
 * @param {{id: string}} data
 */
export async function takeFollowUp(message, state, _action, { id }) {
	const entry = (state.followUps ?? []).find((item) => item.id === id && !item.used);
	const by = fromUuidSync(entry?.by ?? "");
	const other = fromUuidSync(entry?.against ?? "");
	if (!entry || !by || !other) return warn("spycraft.check.gone");
	const token = actorToken(other);
	// Venomous Dialogue's crushing remark in place of the Taunt's result (p207; M109).
	if (entry.kind === "venomous") {
		const { crushTaunted } = await import("./class-play.js");
		const crushed = await crushTaunted(by, other);
		if (crushed) await runAction(message, "followUpUsed", { id });
		return crushed;
	}
	if (entry.kind === "tripBack") {
		if (!token) return warn("spycraft.maneuvers.noTarget");
		const posted = await startManeuver(by, "trip", { free: true, against: { actor: other, token }, back: true });
		if (posted) await runAction(message, "followUpUsed", { id });
		return posted;
	}
	// The attack dialog reads the user's target.
	if (token?.object && canvas.scene === token.parent) token.object.setTarget(true, { releaseOthers: true, groupSelection: false });
	// A Disarm's counter: one Disarm back, as a free action (p358; M150).
	if (entry.kind === "disarmBack") {
		const { rollAttack } = await import("./attack.js");
		const posted = await rollAttack(by, { preset: { action: "disarm", time: "free" } });
		if (posted) await runAction(message, "followUpUsed", { id });
		return posted;
	}
	const { featFinalAttack, finalWeapon } = await import("./feat-rules.js");
	// One with its weapon named fires that (Gun-Fu's taken firearm, p85; F-223), while it's still in hand.
	const named = entry.weapon && by.items.get(entry.weapon) ? entry.weapon : null;
	const weapon = named ?? await finalWeapon(by, { text: t("spycraft.maneuvers.finalAttackButton", { name: entry.byName, penalty: "" }), when: entry.ranged ? { armed: "ranged" } : {} });
	if (weapon === false) return null;
	const posted = await featFinalAttack(by, {
		weapon, penalty: entry.penalty ? { penalty: entry.penalty, penaltyName: t("spycraft.maneuvers.names.trip") } : null, finalRule: entry.finalRule ?? ""
	});
	if (posted) await runAction(message, "followUpUsed", { id });
	return posted;
}

/**
 * Mark a follow-up used (GM's client), when the user asking owns the character it's for.
 * @param {ChatMessage} _message
 * @param {object} state
 * @param {{id: string}} data
 * @param {User} user
 * @returns {Promise<object|null>}
 */
export async function followUpUsed(_message, state, { id }, user) {
	const entry = (state.followUps ?? []).find((item) => item.id === id);
	if (!entry || entry.used || !fromUuidSync(entry.by)?.testUserPermission(user, "OWNER")) return null;
	// Venomous Dialogue's remark stands in place of the Taunt's result on the card (p207; F-094).
	const lines = entry.instead ? { lines: (state.lines ?? []).filter((line) => line !== entry.replaces).concat(entry.instead) } : {};
	return { followUps: (state.followUps ?? []).map((item) => (item.id === id ? { ...item, used: true } : item)), ...lines };
}

/** Called during init. */
export function registerManeuvers() {
	registerContestKind("maneuver", {
		title: (state) => {
			const maneuver = t(`spycraft.maneuvers.names.${state.maneuver}`);
			// A sweep's cards name it (M88): "Quake Strike: Trip".
			return sweepTitle(state, maneuver) ?? (state.trick ? t("spycraft.maneuvers.withTrick", { maneuver, trick: state.trick.text }) : maneuver);
		},
		roller: (_state, side) => side.members[0]?.uuid ?? null,
		check: (state, side) => {
			const maneuver = MANEUVERS[state.maneuver];
			const part = side.key === "a" ? maneuver.actor : maneuver.opponent;
			const other = state.sides.find((entry) => entry.key !== side.key)?.name ?? "";
			return {
				...part,
				tags: [...part.tags],
				// Impress (Cha) in place of the maneuver's own skill (Fan Service, p205).
				...(side.key === "a" ? side.swap : {}),
				// The acting side's check is made for the maneuver, which feats may name (module/rules/feat-conditions.js), and
				// brings the action's error range (Feint, Tire and Trip +1, p354–355; M150; rollQuickCheck).
				action: side.key === "a" ? state.maneuver : `${state.maneuver}Resist`,
				// A sweep's single roll is against them all (M88).
				reason: t(side.key === "a" ? "spycraft.maneuvers.reason" : "spycraft.maneuvers.resist", {
					maneuver: t(`spycraft.maneuvers.names.${state.maneuver}`),
					name: side.key === "a" && state.sweepNames?.length ? state.sweepNames.join(", ") : other
				})
			};
		},
		resolve: resolveManeuver,
		afterControls: followUpControls,
		after: takeFollowUp,
		actions: { followUpUsed },
		afterActions: ["followUpUsed"]
	});
	// The attack's step (module/actions/attack-steps.js): an attack on someone the attacker Feinted uses the Feint up, as
	// Side Stance's next attack (p180; M111). First once the attack is made.
	registerAttackStep("feint", {
		order: 10,
		after: async ({ actor, target, opposed }) => {
			if (!target || opposed) return;
			const { feintAttackMade } = await import("./opponent-facts.js");
			await feintAttackMade(actor, target.actor);
		}
	});
}
