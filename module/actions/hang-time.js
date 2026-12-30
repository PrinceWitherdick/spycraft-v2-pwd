import { appendControls, flagState, flaggedMessages, postNote } from "../chat/cards.js";
import { postCheckCard } from "../chat/check-card.js";
import { damageCardState, registerDamageControls, reviseDamageCard } from "../chat/damage-card.js";
import { t, warn } from "../i18n.js";
import { askOrRun } from "../queries.js";
import { CRUISE_MISSILE, SQUARE_DEFENSE, guidanceModifier, nextAim, paintRefusal, parseRange } from "../rules/combat.js";
import { itemSaveBonus } from "../rules/damage.js";
import { SYSTEM_ID } from "../system-id.js";
import { AMMO_FLAG } from "./ammo.js";
import { batteryOf, powerStatus, useCharge } from "./battery.js";
import { chooseOption } from "./check.js";
import { postResult } from "./check-results.js";
import { combatantOf, setFluid } from "./initiative.js";
import { damageCarriedItem } from "./item-damage.js";
import { actingActor, actorToken, distanceBetween } from "./scene.js";
import { answererFor } from "./stand-off.js";
import { deletionUpdate } from "../foundry-compat.js";

/**
 * Hang time (p302). A weapon with hang time fired at a square 2 or more
 * range increments away doesn't make its attack check until the attacker's
 * Initiative Count in the round the hang time ends, with the modifiers of
 * the round it was fired. The attack is worked out when it's fired (the
 * shots and fluid Initiative go then) and kept on a note (`hangTime` flag);
 * when the attacker's turn comes round in the right round, their player's
 * client rolls it. A terminal-guided attack waits for that round's Aim
 * first, which then rolls it. The note also has a button to roll it by
 * hand, for use outside a combat.
 *
 * M146:
 * - A laser-guided attack's Aims may be taken by anyone painting the target with a switched-on laser designator within
 *   its range, but the same character takes every one (p302). The note records the painter (`guided.painter`) and
 *   refuses another. A painter other than the attacker may take the first Aim in the round it was fired, if the attacker
 *   didn't (`guided.paintedFirst`, +1 when it's rolled). Their Aim goes to the GC when the note isn't theirs.
 * - A cruise missile isn't subject to hang time but flies to its target, for the rounds the GC types, held on the same
 *   kind of note (`missile`), and may be shot down on the way (p300): anyone may attack it from the note at Defense 20,
 *   and the damage card makes its +7 Damage save. A failed save shoots it down (`shotDown`), and its attack never lands.
 */

/** Message flag holding an attack waiting out its hang time. */
const FLAG = "hangTime";

/** A painter's Aim, or a missile shot down, done by whoever may change the note (the GC for another's). */
const QUERY = `${SYSTEM_ID}.hangTime`;

/**
 * Hold an attack back for its hang time: post the note that keeps it.
 * @param {Actor} actor
 * @param {object} card   The attack card's state, without the d20.
 * @param {object} input
 * @param {number} input.rounds
 * @param {string} input.weapon The weapon's name.
 * @param {{aimed: boolean, range: number, laser?: boolean}|null} [input.guided] A terminal-guided attack: whether it was
 *   aimed, and its range penalty, which each Aim during the hang time eats into (p302); `laser` when anyone painting the
 *   target may take its Aims.
 * @param {boolean} [input.cruise=false] A cruise missile's flight, which may be shot down (p300; M146).
 * @returns {Promise<ChatMessage>}
 */
export async function delayAttack(actor, card, { rounds, weapon, guided = null, cruise = false }) {
	const combatant = combatantOf(actor);
	const combat = combatant?.combat?.started ? combatant.combat : null;
	// Each attack with hang time targets a square, whose Defense is 15 (p302, p331).
	const state = {
		...card,
		dc: SQUARE_DEFENSE,
		attack: { ...card.attack, target: card.attack.target ? { ...card.attack.target, cover: 0 } : null, fluid: [], fired: null }
	};
	const due = combat ? combat.round + rounds : null;
	const text = (cruise
		? t("spycraft.attack.cruiseNote", { name: actor.name, weapon, rounds, round: due ?? "—", defense: CRUISE_MISSILE.defense, save: CRUISE_MISSILE.save })
		: t("spycraft.attack.hangTimeNote", { name: actor.name, weapon, rounds, round: due ?? "—" }))
		+ (guided ? ` ${t("spycraft.attack.guidanceNote", { name: actor.name, rounds })}` : "")
		+ (guided?.laser ? ` ${t("spycraft.attack.paintNote")}` : "");
	const note = await postNote(actor, text, {
		flags: {
			[FLAG]: {
				state, combat: combat?.id ?? null, combatant: combatant?.id ?? null, round: due, rolled: false,
				// The rounds of hang time the operator took an Aim in (null outside a combat), and who took them: the attacker,
				// once they aimed it as it was fired.
				...(guided ? {
					guided: {
						aimed: guided.aimed, range: guided.range, rounds, aims: [],
						...(guided.laser ? { laser: true, painter: guided.aimed ? actor.uuid : null } : {})
					}
				} : {}),
				...(cruise ? { missile: { weapon, defense: CRUISE_MISSILE.defense, save: CRUISE_MISSILE.save } } : {})
			},
			// Deleting the note gives the shots back (module/actions/ammo.js).
			...(card.attack.fired ? { [AMMO_FLAG]: card.attack.fired } : {})
		}
	});
	// Its fluid Initiative belongs to the round it was fired in (p302).
	await setFluid(actor, note.id, card.attack.fluid ?? []);
	return note;
}

/**
 * Roll a held attack now and post its card.
 * @param {ChatMessage} message The hang time note.
 */
async function rollHeld(message) {
	const pending = flagState(message, FLAG);
	const actor = pending && fromUuidSync(pending.state.actor);
	if (!actor || pending.rolled) return;
	if (!actor.isOwner) return warn("spycraft.dice.notOwner", { name: actor.name });
	// The shots now belong to the attack card, so deleting the spent note gives none back.
	const fired = message.isOwner ? flagState(message, AMMO_FLAG) : null;
	if (message.isOwner) {
		await message.update({
			[`flags.${SYSTEM_ID}.${FLAG}.rolled`]: true,
			...(fired ? deletionUpdate(`flags.${SYSTEM_ID}.${AMMO_FLAG}`) : {})
		});
	}
	const roll = await new Roll("1d20").evaluate();
	let state = fired ? { ...pending.state, attack: { ...pending.state.attack, fired } } : pending.state;
	// A terminal-guided attack not aimed through its flight takes −20; each Aim takes off an increment's range penalty (p302).
	if (pending.guided) {
		const value = guidanceModifier({ ...pending.guided, aims: pending.guided.aims.length });
		if (value) state = { ...state, bonus: state.bonus + value, modifiers: [...state.modifiers, { label: "guidance", value, applied: true }] };
		// A painter's first Aim gives the Aim's +1 the attacker didn't take (p302, p356; M146).
		if (pending.guided.paintedFirst) state = { ...state, bonus: state.bonus + 1, modifiers: [...state.modifiers, { label: "aim", value: 1, applied: true }] };
	}
	await postCheckCard(actor, { ...state, natural: roll.total }, roll);
}

/* -------------------------------------------- */
/*  Aims and painting (p302; M146)               */
/* -------------------------------------------- */

/**
 * The laser designator a character would paint with: a carried one not destroyed, one that's on first.
 * @param {Actor} actor
 * @returns {Item|null}
 */
function designatorOf(actor) {
	const held = actor.items.filter((item) => item.type === "gear" && item.system.itemKind === "laserDesignator"
		&& item.system.carried !== false && item.system.condition !== "destroyed");
	return held.find((item) => designatorOn(item)) ?? held[0] ?? null;
}

/**
 * Whether a designator is working: a timed battery switched on and not dry, any other not dry.
 * @param {Item} item
 * @returns {boolean}
 */
function designatorOn(item) {
	const battery = batteryOf(item);
	if (!battery) return true;
	const status = powerStatus(item);
	return !status.dry && (battery.kind !== "time" || status.on);
}

/**
 * Where a held attack is aimed on the map: its target's token, or the spot it was fired at.
 * @param {object} pending
 * @returns {object|null} Something distanceBetween measures to.
 */
function aimedAt(pending) {
	const target = pending.state.attack?.target?.uuid ? fromUuidSync(pending.state.attack.target.uuid) : null;
	const token = actorToken(target)?.object;
	if (token) return token;
	const aim = pending.state.attack?.aim;
	return aim && canvas.scene && (!aim.scene || aim.scene === canvas.scene.id) ? { x: aim.x, y: aim.y } : null;
}

/**
 * Who took a guided attack's Aims so far (M146): the painter recorded, or the attacker once any were taken.
 * @param {object} pending
 * @returns {string|null}
 */
function recordedPainter(pending) {
	const guided = pending.guided;
	return guided.painter ?? (guided.aimed || guided.aims.length ? pending.state.actor : null);
}

/**
 * Take an Aim on a terminal-guided attack's note (p302): the attacker's own, or, on a laser-guided one, a painter's with
 * a designator. Once a round in a combat, in each round after the one it was fired in, up to the one it lands in; the
 * landing round's Aim comes at the attacker's count, before the check, so taking it rolls the attack.
 * @param {ChatMessage} message The hang time note.
 */
async function aimHeld(message) {
	const pending = flagState(message, FLAG);
	if (!pending?.guided || pending.rolled) return;
	const attacker = fromUuidSync(pending.state.actor);
	if (!attacker) return warn("spycraft.check.gone");
	// The attacker's own Aim, unless this user picks someone else to paint the target with a laser-guided one.
	const painter = pending.guided.laser ? actingActor() ?? (attacker.isOwner ? attacker : null) : attacker;
	if (!painter) return warn("spycraft.attack.paintPick");
	if (painter === attacker && !message.isOwner) return warn("spycraft.dice.notOwner", { name: message.speaker?.alias ?? "" });
	const designator = painter === attacker ? null : designatorOf(painter);
	const from = actorToken(painter)?.object;
	const to = aimedAt(pending);
	const feet = from && to ? distanceBetween(from, to) : null;
	const range = designator ? parseRange(designator.system.range).increment : null;
	const refusal = paintRefusal({
		painter: painter.uuid, attacker: attacker.uuid, recorded: recordedPainter(pending), laser: Boolean(pending.guided.laser),
		designator: designator ? { on: designatorOn(designator), range } : null, feet
	});
	if (refusal) {
		const recorded = recordedPainter(pending);
		return warn(`spycraft.attack.paintRefusal.${refusal}`, {
			painter: painter.name, name: attacker.name, recorded: recorded ? fromUuidSync(recorded)?.name ?? "—" : "—",
			item: designator?.name ?? "", feet: feet ?? "?", range: range ?? "?"
		});
	}
	const step = stepFor(pending, painter !== attacker);
	if (step.refusal) return warn(`spycraft.attack.${step.refusal}`, { round: roundOf(pending) });
	// A designator whose battery counts uses spends one an Aim; a timed one just runs while it's on (p226). The note's
	// owner checks the Aim again, since another painter may have come first: a use spent on an Aim it refuses comes back.
	const charged = Boolean(designator && batteryOf(designator) && batteryOf(designator).kind !== "time");
	const before = charged ? foundry.utils.deepClone(designator.system._source?.power ?? designator.system.power) : null;
	if (charged && !(await useCharge(designator))) return;
	const recorded = await askOrRun(QUERY, answer, { action: "aim", message: message.id, painter: painter.uuid }, { local: message.isOwner });
	if (charged && !recorded && designator.parent?.items.has(designator.id)) await designator.update({ "system.power": before });
}

/**
 * This round in the note's combat, or null outside one.
 * @param {object} pending
 * @returns {number|null}
 */
function roundOf(pending) {
	const combat = pending.combat ? game.combats.get(pending.combat) : null;
	return combat?.started ? combat.round : null;
}

/**
 * The next Aim on a note (nextAim).
 * @param {object} pending
 * @param {boolean} painted Taken by a painter other than the attacker.
 * @returns {{first: boolean}|{refusal: string}}
 */
function stepFor(pending, painted) {
	const { aimed, aims, rounds } = pending.guided;
	return nextAim({ aimed, aims, rounds, round: roundOf(pending), fired: pending.round == null ? null : pending.round - rounds, painted });
}

/**
 * Record an Aim on a note, as its owner: checked again, since another painter may have come first.
 * @param {ChatMessage} message
 * @param {Actor} painter
 * @returns {Promise<boolean>} Whether it was recorded.
 */
async function recordAim(message, painter) {
	const pending = flagState(message, FLAG);
	if (!pending?.guided || pending.rolled) return false;
	const attacker = fromUuidSync(pending.state.actor);
	const recorded = recordedPainter(pending);
	if (recorded && recorded !== painter.uuid) return false;
	const painted = painter.uuid !== attacker?.uuid;
	const step = stepFor(pending, painted);
	if (step.refusal) return false;
	const round = roundOf(pending);
	const path = `flags.${SYSTEM_ID}.${FLAG}.guided`;
	await message.update({
		...(step.first ? { [`${path}.aimed`]: true, [`${path}.paintedFirst`]: true } : { [`${path}.aims`]: [...pending.guided.aims, round] }),
		...(pending.guided.laser ? { [`${path}.painter`]: painter.uuid } : {})
	});
	if (painted) {
		await postNote(painter, t(step.first ? "spycraft.attack.paintedFirst" : "spycraft.attack.painted", {
			painter: painter.name, name: attacker?.name ?? "—", weapon: pending.state.attack?.weapon?.name ?? ""
		}));
	}
	if (!step.first && round != null && round >= pending.round) await rollHeld(game.messages.get(message.id) ?? message);
	return true;
}

/**
 * Whether a terminal-guided attack landing this round still waits for the
 * round's Aim (p302).
 * @param {object} pending The note's flag.
 * @param {number} round
 * @returns {boolean}
 */
function awaitsAim(pending, round) {
	const guided = pending.guided;
	return Boolean(guided) && guided.aims.length < guided.rounds && !guided.aims.includes(round);
}

/* -------------------------------------------- */
/*  Cruise missiles in flight (p300; M146)       */
/* -------------------------------------------- */

/**
 * A cruise missile still in flight, from its note's id.
 * @param {string} id The note's.
 * @returns {{note: string, weapon: string, message: ChatMessage}|null}
 */
export function missileInFlight(id) {
	const message = game.messages.get(id);
	const pending = flagState(message, FLAG);
	if (!pending?.missile || pending.rolled) return null;
	return { note: message.id, weapon: pending.missile.weapon, message };
}

/**
 * Shoot at a cruise missile in flight from its note: the user's character picks a weapon and attacks it (Defense 20).
 * @param {ChatMessage} message
 */
async function shootAtMissile(message) {
	const live = missileInFlight(message.id);
	if (!live) return warn("spycraft.attack.missileGone");
	const shooter = actingActor();
	if (!shooter) return warn("spycraft.attack.missilePickShooter");
	const weapons = shooter.items.filter((item) => item.type === "weapon" && item.system.condition !== "destroyed");
	if (!weapons.length) return warn("spycraft.attack.missileNoWeapon", { name: shooter.name });
	const weapon = weapons.length === 1 ? weapons[0].id : await chooseOption({
		title: t("spycraft.attack.missileTitle", { weapon: live.weapon }), label: t("spycraft.attack.missileWeapon"),
		options: weapons.map((item) => ({ value: item.id, label: item.name }))
	});
	if (!weapon) return;
	const { rollAttack } = await import("./attack/roll.js");
	return rollAttack(shooter, { weapon, preset: { missile: message.id } });
}

/**
 * A damage card's hit on a cruise missile in flight (p300, p226): its +7 Damage save, lowered by armor-piercing, against
 * each shot, a critical doubling the first's failures. A failure shoots it down. Posts what happened.
 * @param {ChatMessage} message The damage card.
 */
async function hitMissile(message) {
	const state = damageCardState(message);
	const live = state?.missile ? missileInFlight(state.missile.note) : null;
	if (!live) return warn("spycraft.attack.missileGone");
	const bonus = itemSaveBonus({ bonus: CRUISE_MISSILE.save, ap: state.ap ?? 0 });
	const saves = [];
	for (const [index, hit] of (state.hits ?? []).entries()) {
		saves.push(await damageCarriedItem(null, hit.total, { types: state.types, bonus, critical: index === 0 && (state.criticalDice ?? 0) > 0 }));
	}
	const down = saves.some((save) => save.failures > 0);
	const lines = [
		...saves.map((save) => t(save.failures ? "spycraft.attack.missileFails" : "spycraft.attack.missileHolds", { result: save.total ?? "—", dc: save.dc })),
		...(down ? [t("spycraft.attack.missileDown", { weapon: live.weapon })] : [])
	];
	await reviseDamageCard(message, { applied: [...state.applied, { uuid: `missile:${live.note}`, name: live.weapon }] });
	if (down) await askOrRun(QUERY, answer, { action: "down", message: live.note }, { local: live.message.isOwner });
	await postResult(null, t("spycraft.attack.missileReport", { weapon: live.weapon }), lines, saves.map((save) => save.roll).filter(Boolean));
}

/**
 * Shoot a missile down, as its note's owner: its attack is spent and never rolled, and its shot isn't given back.
 * @param {ChatMessage} message The note.
 */
async function shootDown(message) {
	const pending = flagState(message, FLAG);
	if (!pending?.missile || pending.rolled) return;
	await message.update({
		[`flags.${SYSTEM_ID}.${FLAG}.rolled`]: true,
		[`flags.${SYSTEM_ID}.${FLAG}.shotDown`]: true,
		...(flagState(message, AMMO_FLAG) ? deletionUpdate(`flags.${SYSTEM_ID}.${AMMO_FLAG}`) : {})
	});
}

/**
 * A damage card's button for a hit on a cruise missile in flight, for the GC or the note's owner.
 * @param {object} state
 * @returns {object[]}
 */
function missileControls(state) {
	if (!state?.missile || state.applied?.length) return [];
	const live = missileInFlight(state.missile.note);
	if (!live || !(game.user.isGM || live.message.isOwner)) return [];
	return [{ action: "hitMissile", icon: "fa-solid fa-rocket", label: t("spycraft.attack.missileHit"), run: null }];
}

/**
 * The note's owner's side of a painter's Aim or a missile shot down.
 * @param {{action: string, message: string, painter?: string}} data
 * @returns {Promise<boolean>}
 */
async function answer({ action, message: id, painter }) {
	const message = game.messages.get(id);
	if (!message?.isOwner) return false;
	if (action === "down") await shootDown(message);
	if (action === "aim") {
		const actor = painter ? fromUuidSync(painter) : null;
		// Whether the Aim was recorded: the painter's client gives back a designator's use when it wasn't.
		return actor ? recordAim(message, actor) : false;
	}
	return true;
}

/* -------------------------------------------- */
/*  The note                                     */
/* -------------------------------------------- */

/**
 * A turn starts: the attacker's held attacks whose hang time ends this round
 * land now, rolled on their player's client. A terminal-guided one waits
 * for the round's Aim.
 * @param {Combat} combat
 */
async function onTurn(combat) {
	const combatant = combat.combatant;
	if (!combat.started || !combatant) return;
	for (const message of flaggedMessages(FLAG)) {
		const pending = flagState(message, FLAG);
		if (pending.rolled || pending.combat !== combat.id || pending.combatant !== combatant.id || combat.round < pending.round) continue;
		const actor = fromUuidSync(pending.state.actor);
		if (!actor || answererFor(actor) !== game.user) continue;
		if (awaitsAim(pending, combat.round)) ui.notifications.info(t("spycraft.attack.guidanceLast", { name: actor.name }));
		else await rollHeld(message);
	}
}

/**
 * A "Roll the attack" button on a held attack's note for its owners, an Aim for a guided one's (anyone may paint a
 * laser-guided one's target), and Shoot it down on a cruise missile's for everyone.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateNote(message, html) {
	const pending = flagState(message, FLAG);
	if (!pending) return;
	const guided = pending.guided;
	const content = html.querySelector(".message-content") ?? html;
	const hint = (text) => {
		const line = document.createElement("p");
		line.className = "hint";
		line.textContent = text;
		content.append(line);
	};
	if (guided) {
		hint(t("spycraft.attack.guidanceAimed", { aims: guided.aims.length, rounds: guided.rounds }));
		const painter = guided.laser && guided.painter && guided.painter !== pending.state.actor ? fromUuidSync(guided.painter) : null;
		if (painter) hint(t("spycraft.attack.paintedBy", { name: painter.name }));
	}
	if (pending.shotDown) hint(t("spycraft.attack.missileShotDown"));
	if (pending.rolled) return;
	const owner = Boolean(fromUuidSync(pending.state.actor)?.isOwner);
	const controls = [];
	const aimOpen = guided && (guided.aims.length < guided.rounds || (guided.laser && !guided.aimed));
	if (aimOpen && (owner || guided.laser)) {
		controls.push({ action: "aim", icon: "fa-solid fa-crosshairs", label: t(guided.laser ? "spycraft.attack.paintAim" : "spycraft.attack.guidanceAim") });
	}
	if (owner) controls.push({ action: "roll", icon: "fa-solid fa-dice-d20", label: t("spycraft.attack.hangTimeRoll") });
	if (pending.missile) controls.push({ action: "shoot", icon: "fa-solid fa-burst", label: t("spycraft.attack.missileShoot") });
	if (!controls.length) return;
	appendControls(html, controls, "hangTime", (button) => {
		const current = game.messages.get(message.id) ?? message;
		if (button.dataset.hangTime === "aim") return aimHeld(current);
		if (button.dataset.hangTime === "shoot") return shootAtMissile(current);
		return rollHeld(current);
	});
}

/** Called during init. */
export function registerHangTime() {
	CONFIG.queries[QUERY] = answer;
	Hooks.on("combatTurnChange", onTurn);
	Hooks.on("renderChatMessageHTML", activateNote);
	registerDamageControls((state, message) => missileControls(state).map((control) => ({ ...control, run: () => hitMissile(message) })), { beforeApply: true });
}
