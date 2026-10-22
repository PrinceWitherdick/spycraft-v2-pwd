import { flagState, postNote } from "../chat/cards.js";
import { cardState, postCheckCard, registerCardControls } from "../chat/check-card.js";
import { t } from "../i18n.js";
import { askOrRun } from "../queries.js";
import { PLAIN_CHECK, cardOutcome } from "../rules/check-card.js";
import { MANEUVERS, sizeModifiers } from "../rules/maneuvers.js";
import { CALTROPS, CALTROPS_SPEED_FLAG, afterThrow, bareName, readiedSingly } from "../rules/weapon-handling.js";
import { PERIOD_HOOK } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { addStatuses } from "./conditions.js";
import { postContest } from "./contest.js";
import { applyDamage, registerSaveConsequence } from "./damage.js";
import { characterMoved } from "./exertion.js";
import { sceneEpoch } from "./check-results.js";
import { actorSize } from "./grapple.js";
import { actorsInPlay, actorToken, rederiveActors, regionHolds } from "./scene.js";

/**
 * Weapons handled beyond their columns, in play (module/rules/weapon-handling.js):
 * a net's hit leaves its target held and a bola's trips it (p307), a non-lethal
 * round's error may turn it lethal (p323), a grenade, molotov cocktail or thrown
 * bomb is used up when it's thrown and the next must be readied (p306), and
 * caltrops cover a square on the map that hurts and slows whoever enters it
 * (p307).
 */

/** Message flag on an attack card: what its weapon's hit has done already. */
const HIT_FLAG = "weaponHit";

/** Region flag on a square of caltrops. */
const CALTROPS_FLAG = "caltrops";


/** GM query that carries out a hit's effect on a target the user doesn't own. */
const QUERY = `${SYSTEM_ID}.weaponHit`;

/* -------------------------------------------- */
/*  Hits that hold and trip                     */
/* -------------------------------------------- */

/**
 * Give a hit target its statuses (a net's held), on the active GM's client when
 * the user doesn't own it.
 * @param {Actor} target
 * @param {string[]} statuses
 * @returns {Promise<boolean>}
 */
async function holdTarget(target, statuses) {
	if (!target) return false;
	return Boolean(await askOrRun(QUERY, answerQuery, { target: target.uuid, statuses }, { local: target.isOwner }));
}

/**
 * A bola's hit (p307): the effects of a Trip action against the target, with the
 * attack result as the acting character's check. A maneuver contest takes it,
 * and the attack's result goes in for the acting side as a check of its own,
 * with the bigger character's +4 a Size category (p363). The target rolls its
 * Acrobatics against it from the contest card.
 * @param {ChatMessage} message The attack card.
 * @param {Actor} actor
 * @param {Actor} target
 */
async function bolaTrip(message, actor, target) {
	const state = cardState(message);
	const outcome = cardOutcome(state);
	const sizes = sizeModifiers(actorSize(actor), actorSize(target));
	const self = { uuid: actor.uuid, name: actorToken(actor)?.name ?? actor.name };
	const targetName = state.attack.target?.name ?? target.name;
	const contest = await postContest({
		kind: "maneuver",
		maneuver: "trip",
		round: 1,
		combatRound: game.combat?.round ?? 0,
		sides: [
			{ key: "a", name: self.name, members: [self], modifiers: [] },
			{ key: "b", name: targetName, members: [{ uuid: target.uuid, name: targetName }], modifiers: sizes.target ? [{ label: "size", value: sizes.target }] : [] }
		]
	});
	if (!contest) return;
	const modifiers = [{ label: "feat", name: t("spycraft.weaponHandling.attackResult", { weapon: state.attack.weapon?.name ?? "" }), value: outcome.result - state.natural }];
	if (sizes.actor) modifiers.push({ label: "size", value: sizes.actor });
	await postCheckCard(actor, {
		...PLAIN_CHECK,
		actor: actor.uuid,
		attribute: MANEUVERS.trip.actor.attribute,
		natural: state.natural,
		bonus: modifiers.reduce((sum, modifier) => sum + modifier.value, 0),
		modifiers,
		boostable: false,
		dc: null,
		reason: t("spycraft.weaponHandling.bolaReason", { name: targetName }),
		contest: { message: contest.id, side: "a", round: 1 }
	});
}

/**
 * Turn an erring non-lethal attack lethal (p323): the opponent's 2 action dice
 * (the target's own, for a player's character, or the GC's), then lethal damage on
 * the card and on its damage card if that hasn't been applied. GM only.
 * @param {ChatMessage} message The attack card.
 */
async function makeLethal(message) {
	const state = cardState(message);
	const dice = state?.attack?.lethalOnError ?? 0;
	if (!game.user.isGM || !dice) return;
	const target = state.attack.target ? fromUuidSync(state.attack.target.uuid) : null;
	const { spendGcDice, spendRollerDice } = await import("./action-dice.js");
	const paid = target?.type === "agent" && target.hasPlayerOwner ? (await spendRollerDice(target, dice)) !== false : await spendGcDice(dice);
	if (!paid) return;
	await message.update({
		[`flags.${SYSTEM_ID}.check.attack.damage.types`]: ["lethal"],
		[`flags.${SYSTEM_ID}.${HIT_FLAG}.lethal`]: true
	});
	const damageCard = state.attack.damageMessage ? game.messages.get(state.attack.damageMessage) : null;
	const damage = damageCard ? flagState(damageCard, "damage") : null;
	if (damage && !damage.applied?.length) {
		await damageCard.update({ [`flags.${SYSTEM_ID}.damage.types`]: ["lethal"] });
		ui.chat?.updateMessage?.(damageCard);
	}
	await postNote(fromUuidSync(state.actor) ?? null, t("spycraft.weaponHandling.madeLethal", { weapon: state.attack.weapon?.name ?? "", dice }));
}

/**
 * The buttons an attack card gets for its weapon's hit: a net's hold, a bola's
 * trip, and the GC's lethal turn of an erring non-lethal round.
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {object[]}
 */
function hitControls(message, state) {
	const attack = state?.attack;
	if (!attack || attack.purpose !== "attack" || !message.isContentVisible) return [];
	const done = message.getFlag(SYSTEM_ID, HIT_FLAG) ?? {};
	const outcome = cardOutcome(state);
	const actor = fromUuidSync(state.actor ?? "");
	const target = attack.target ? fromUuidSync(attack.target.uuid) : null;
	const controls = [];
	const mine = message.isOwner && (actor?.isOwner || game.user.isGM);
	if (outcome.success === true && target && mine) {
		if (attack.hitStatus?.length && !done.held) {
			controls.push({
				action: "weaponHold", icon: "fa-solid fa-network-wired",
				label: t("spycraft.weaponHandling.hold", { weapon: attack.weapon?.name ?? "", status: attack.hitStatus.map((id) => t(`spycraft.conditions.${id}`)).join(", ") }),
				run: async () => {
					if (!(await holdTarget(target, attack.hitStatus))) return;
					await message.setFlag(SYSTEM_ID, HIT_FLAG, { ...done, held: true });
					await postNote(actor, t("spycraft.weaponHandling.held", { name: attack.target.name, status: attack.hitStatus.map((id) => t(`spycraft.conditions.${id}`)).join(", ") }));
				}
			});
		}
		if (attack.hitTrip && !done.tripped) {
			controls.push({
				action: "weaponTrip", icon: "fa-solid fa-person-falling",
				label: t("spycraft.weaponHandling.trip", { weapon: attack.weapon?.name ?? "" }),
				run: async () => {
					await message.setFlag(SYSTEM_ID, HIT_FLAG, { ...done, tripped: true });
					await bolaTrip(message, actor, target);
				}
			});
		}
	}
	if (attack.lethalOnError && outcome.error && game.user.isGM && !done.lethal && !attack.damage.types?.includes("lethal")) {
		controls.push({
			action: "weaponLethal", icon: "fa-solid fa-skull",
			label: t("spycraft.weaponHandling.lethal", { dice: attack.lethalOnError }),
			run: () => makeLethal(message)
		});
	}
	return controls;
}

/* -------------------------------------------- */
/*  Grenades readied one at a time              */
/* -------------------------------------------- */

/**
 * After a grenade, molotov cocktail or thrown bomb is thrown (p306): the next
 * one isn't in hand, so the weapon goes back to stowed, and an agent's stack is
 * one fewer (gone with the last). NPCs don't count theirs.
 * @param {Actor} actor
 * @param {Item|null} weapon
 */
export async function afterThrown(actor, weapon) {
	if (!weapon?.isOwner || !readiedSingly(weapon.system)) return;
	if (actor.type !== "agent") {
		if (weapon.system.ready === "drawn") await weapon.update({ "system.ready": "stowed" });
		return;
	}
	const left = afterThrow({ name: weapon.name, quantity: weapon.system.quantity });
	if (left.gone) {
		await weapon.delete();
		return;
	}
	await weapon.update({ name: left.name, "system.quantity": left.quantity, "system.ready": "stowed" });
}

/* -------------------------------------------- */
/*  Caltrops                                    */
/* -------------------------------------------- */

/**
 * The caltrops Regions on a scene.
 * @param {Scene|null|undefined} scene
 * @returns {RegionDocument[]}
 */
const caltropsOn = (scene) => scene?.regions?.filter((region) => region.getFlag(SYSTEM_ID, CALTROPS_FLAG)) ?? [];

/**
 * Drop a set of caltrops in the square a throw came down in (p307). A second
 * set in a square already strewn adds nothing.
 * @param {object} input
 * @param {Actor} input.actor
 * @param {{x: number, y: number}} input.point In pixels.
 * @param {string} input.name The weapon's.
 * @returns {Promise<RegionDocument|null>}
 */
export async function dropCaltrops({ actor, point, name: weapon }) {
	const scene = canvas.scene;
	// "Caltrops, 1 set (×3)" reads as "Caltrops, 1 set".
	const name = bareName(weapon);
	if (!scene || !point) return null;
	const size = scene.grid.size;
	const square = { x: Math.floor(point.x / size), y: Math.floor(point.y / size) };
	const center = { x: (square.x + 0.5) * size, y: (square.y + 0.5) * size };
	if (caltropsOn(scene).some((region) => regionHolds(region, center, 0))) {
		await postNote(actor, t("spycraft.weaponHandling.caltropsAgain", { weapon: name }));
		return null;
	}
	const { createRegion } = await import("./area.js");
	const uuid = await createRegion(scene, {
		name: t("spycraft.weaponHandling.caltropsRegion", { weapon: name }),
		color: "#8d6e63",
		shapes: [{ type: "rectangle", x: square.x * size, y: square.y * size, width: size, height: size }],
		displayMeasurements: false,
		visibility: CONST.REGION_VISIBILITY.ALWAYS,
		flags: { [SYSTEM_ID]: { [CALTROPS_FLAG]: { name, actor: actor?.uuid ?? "" } } }
	});
	await postNote(actor, t("spycraft.weaponHandling.caltropsDropped", { weapon: name, rounds: CALTROPS.clearRounds }));
	return uuid ? fromUuidSync(uuid) : null;
}

/**
 * A token moved (active GM's client): whoever steps into a square of caltrops
 * makes the Reflex save, once for each square entered (p307).
 * @param {TokenDocument} token
 * @param {object} movement
 * @param {object} operation
 */
async function onTokenMove(token, movement, operation) {
	if (!game.user.isActiveGM || !characterMoved(movement, operation) || !movement?.passed?.waypoints?.length) return;
	const actor = token.actor;
	const regions = caltropsOn(token.parent);
	if (!regions.length || !actor?.system?.saves) return;
	const { pathSteps } = await import("./suppression.js");
	const grid = token.parent.grid;
	// The square it starts in isn't entered.
	const points = pathSteps(token, movement).slice(1).map(({ i, j }) => grid.getCenterPoint({ i, j }));
	const { rollSave } = await import("./save.js");
	for (const region of regions) {
		if (!points.some((point) => regionHolds(region, point, token.elevation ?? 0))) continue;
		const { name } = region.getFlag(SYSTEM_ID, CALTROPS_FLAG);
		await rollSave(actor, CALTROPS.save, {
			dc: CALTROPS.dc,
			reason: t("spycraft.weaponHandling.caltropsSave", { weapon: name }),
			consequence: { type: "caltrops", name }
		});
	}
}

/**
 * A failed save against caltrops (p307): their damage, and the Speed penalty to the end of the scene.
 * @param {Actor} actor
 * @param {{name: string}} consequence
 * @param {{message: ChatMessage, lines: string[], rolls: Roll[]}} context
 */
async function resolveCaltrops(actor, consequence, { message, lines, rolls }) {
	const roll = await new Roll(CALTROPS.damage).evaluate();
	rolls.push(roll);
	await applyDamage(actor, { amounts: [roll.total], types: [...CALTROPS.types], reason: consequence.name ?? "", source: `${message.id}-caltrops` });
	await actor.setFlag(SYSTEM_ID, CALTROPS_SPEED_FLAG, sceneEpoch());
	lines.push(t("spycraft.weaponHandling.caltropsHurt", { amount: roll.total, speed: CALTROPS.speed }));
}

/* -------------------------------------------- */

/**
 * Give a hit's target its statuses (a net's held): the query a player sends the
 * GM for a target they don't own, and run directly for one they do.
 * @param {{target: string, statuses?: string[]}} data
 * @returns {Promise<boolean>}
 */
async function answerQuery(data) {
	const target = data?.target ? fromUuidSync(data.target) : null;
	if (!target) return false;
	await addStatuses(target, data.statuses ?? []);
	return true;
}

/** Called during init. */
export function registerWeaponHandling() {
	CONFIG.queries[QUERY] = answerQuery;
	registerCardControls(hitControls);
	registerSaveConsequence("caltrops", resolveCaltrops);
	Hooks.on("moveToken", onTokenMove);
	// Caltrops slow a character to the end of the scene, so those slowed are worked out again as a period ends.
	Hooks.on(PERIOD_HOOK, () => rederiveActors(actorsInPlay({ allScenes: true }).filter((actor) => actor.flags?.[SYSTEM_ID]?.[CALTROPS_SPEED_FLAG] !== undefined)));
}
