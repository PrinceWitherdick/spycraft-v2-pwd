import { flagState, postNote } from "../chat/cards.js";
import { cardState, postCheckCard, registerCardControls } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { askOrRun } from "../queries.js";
import { PLAIN_CHECK, cardOutcome } from "../rules/check-card.js";
import { MANEUVERS, sizeModifiers } from "../rules/maneuvers.js";
import {
	CALTROPS, CALTROPS_SPEED_FLAG, afterBoomerang, afterGather, afterThrow, bareName, boomerangBack, boomerangReturns, caltropsGathered, caughtBoomerang, readiedSingly
} from "../rules/weapon-handling.js";
import { PERIOD_HOOK } from "../settings.js";
import { SYSTEM_ID, packId } from "../system-id.js";
import { registerAttackStep } from "./attack-steps.js";
import { addStatuses } from "./conditions.js";
import { postContest } from "./contest.js";
import { applyDamage, registerSaveConsequence } from "./damage.js";
import { characterMoved } from "./exertion.js";
import { sceneEpoch } from "./check-results.js";
import { actorSize } from "./grapple.js";
import { actorsInPlay, rederiveActors, regionHolds, shownName } from "./scene.js";
import { combatantOf, inCombat } from "./initiative.js";
import { measured } from "../foundry-compat.js";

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
	const self = { uuid: actor.uuid, name: shownName(actor) };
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
 * (the target's own, for a character the GC doesn't run, an animal partner's its
 * holder's, or the GC's; gcRuns), then lethal damage on
 * the card and on its damage card if that hasn't been applied. GM only.
 * @param {ChatMessage} message The attack card.
 */
async function makeLethal(message) {
	const state = cardState(message);
	const dice = state?.attack?.lethalOnError ?? 0;
	if (!game.user.isGM || !dice) return;
	const target = state.attack.target ? fromUuidSync(state.attack.target.uuid) : null;
	const { gcRuns, spendGcDice, spendRollerDice } = await import("./action-dice.js");
	const paid = target && !gcRuns(target) ? (await spendRollerDice(target, dice)) !== false : await spendGcDice(dice);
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
 * @param {string} [input.message] The attack card's id, whose button picks them up again (M119).
 * @returns {Promise<RegionDocument|null>}
 */
export async function dropCaltrops({ actor, point, name: weapon, message = "" }) {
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
	const uuid = await createRegion(scene, measured({
		name: t("spycraft.weaponHandling.caltropsRegion", { weapon: name }),
		color: "#8d6e63",
		shapes: [{ type: "rectangle", x: square.x * size, y: square.y * size, width: size, height: size }],
		visibility: CONST.REGION_VISIBILITY.ALWAYS,
		flags: { [SYSTEM_ID]: { [CALTROPS_FLAG]: { name, actor: actor?.uuid ?? "", message, gathered: 0 } } }
	}, false));
	await postNote(actor, t("spycraft.weaponHandling.caltropsDropped", { weapon: name, rounds: CALTROPS.clearRounds }));
	// Its attack card now offers to gather them (M119).
	rerender(message);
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

/**
 * Draw a card again so its buttons follow the map (a caltrops square dropped or gathered, M119).
 * @param {string} id The message's.
 */
const rerender = (id) => {
	const message = id ? game.messages.get(id) : null;
	if (message) ui.chat?.updateMessage?.(message);
};

/**
 * Each attack card's square of caltrops, by the card's id, as region uuids; built when a card first asks, so every
 * card drawn doesn't search every scene, and dropped whenever a region or scene changes.
 * @type {Map<string, string>|null}
 */
let caltropsIndex = null;

/**
 * The square of caltrops an attack card dropped, still on its scene (M119).
 * @param {ChatMessage} message
 * @returns {RegionDocument|null}
 */
function caltropsFrom(message) {
	if (!caltropsIndex) {
		caltropsIndex = new Map();
		for (const scene of game.scenes) {
			for (const region of caltropsOn(scene)) {
				const id = region.getFlag(SYSTEM_ID, CALTROPS_FLAG)?.message;
				if (id) caltropsIndex.set(id, region.uuid);
			}
		}
	}
	const uuid = caltropsIndex.get(message.id);
	const region = uuid ? fromUuidSync(uuid) : null;
	return region?.getFlag(SYSTEM_ID, CALTROPS_FLAG)?.message === message.id ? region : null;
}

/**
 * The fight and round a character's gathering counts against (one full round's work a round, p307), "" outside one.
 * @param {Actor} actor
 * @returns {string}
 */
function gatherRound(actor) {
	const combat = combatantOf(actor)?.combat;
	return combat?.started ? `${combat.id}:${combat.round}` : "";
}

/**
 * Gather a square's caltrops (p307; M119): 5 full rounds, a full action of the character's at a time in a fight, all at
 * once outside one. Done, the square is clear and the set goes back to the character's caltrops, or comes from the
 * compendium when they've thrown their last.
 * @param {Actor} actor
 * @param {RegionDocument} region
 * @param {ChatMessage} message The attack card that dropped them.
 */
async function gatherCaltrops(actor, region, message) {
	const flag = region.getFlag(SYSTEM_ID, CALTROPS_FLAG) ?? {};
	const fighting = inCombat(actor);
	// Each of the 5 is a full round, so a fight's round gathers once (p307).
	const round = fighting ? gatherRound(actor) : "";
	if (round && flag.round === round) return warn("spycraft.weaponHandling.caltropsThisRound", { name: actor.name, weapon: flag.name ?? "" });
	if (fighting) {
		const { takeAction } = await import("./combat-actions.js");
		await takeAction(actor, "full");
	}
	const progress = caltropsGathered(fighting ? (flag.gathered ?? 0) + 1 : CALTROPS.clearRounds);
	if (!progress.done) {
		await askOrRun(GATHER_QUERY, answerGather, { region: region.uuid, gathered: progress.spent, round }, { local: region.isOwner });
		rerender(message.id);
		return postNote(actor, t("spycraft.weaponHandling.caltropsGathering", { name: actor.name, weapon: flag.name ?? "", spent: progress.spent, needed: CALTROPS.clearRounds }));
	}
	await askOrRun(GATHER_QUERY, answerGather, { region: region.uuid, remove: true }, { local: region.isOwner });
	const bare = bareName(flag.name ?? "");
	const held = actor.items.find((item) => item.type === "weapon" && bareName(item.name) === bare);
	if (held) {
		const back = afterGather({ name: held.name, quantity: held.system.quantity });
		await held.update({ name: back.name, "system.quantity": back.quantity });
	} else if (actor.type === "agent") {
		const pack = game.packs.get(packId("weapons"));
		const entry = pack?.index.find((index) => bareName(index.name).startsWith(bare));
		const source = entry ? await pack.getDocument(entry._id) : null;
		if (source) {
			const data = source.toObject();
			data.name = bare || source.name;
			data.system.quantity = 1;
			data._stats = { ...data._stats, compendiumSource: source.uuid };
			await actor.createEmbeddedDocuments("Item", [data]);
		}
	}
	rerender(message.id);
	return postNote(actor, t("spycraft.weaponHandling.caltropsGathered", { name: actor.name, weapon: flag.name ?? "" }));
}

/**
 * The attack card's button for its caltrops: the attacker's owner (or the GC) gathers them again (p307; M119).
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {object[]}
 */
function gatherControls(message, state) {
	if (state?.attack?.purpose !== "attack") return [];
	const actor = fromUuidSync(state.actor ?? "");
	if (!actor || !(actor.isOwner || game.user.isGM)) return [];
	const region = caltropsFrom(message);
	if (!region) return [];
	const flag = region.getFlag(SYSTEM_ID, CALTROPS_FLAG) ?? {};
	return [{
		action: "gatherCaltrops", icon: "fa-solid fa-hand",
		label: t("spycraft.weaponHandling.gather", { spent: flag.gathered ?? 0, needed: CALTROPS.clearRounds }),
		run: () => gatherCaltrops(actor, region, message)
	}];
}

/** GM query that records a caltrops square's gathering, or clears it (M119). */
const GATHER_QUERY = `${SYSTEM_ID}.gatherCaltrops`;

/**
 * Record how far a square's caltrops are gathered, or remove the square once they are: the query a player sends the
 * GM, and run directly for a region the user owns.
 * @param {{region: string, gathered?: number, round?: string, remove?: boolean}} data `round` the fight's round the
 *   gathering was done in (gatherRound).
 * @returns {Promise<boolean>}
 */
async function answerGather(data) {
	const region = data?.region ? fromUuidSync(data.region) : null;
	if (!region?.getFlag(SYSTEM_ID, CALTROPS_FLAG)) return false;
	if (data.remove) await region.delete();
	else {
		await region.setFlag(SYSTEM_ID, CALTROPS_FLAG, {
			...region.getFlag(SYSTEM_ID, CALTROPS_FLAG), gathered: Math.max(0, Math.trunc(Number(data.gathered) || 0)), round: String(data.round ?? "")
		});
	}
	return true;
}

/* -------------------------------------------- */
/*  A boomerang comes back (M146)               */
/* -------------------------------------------- */

/**
 * Where a boomerang was thrown from, for its card (p307; M146): the thrower's token on the map now, if there is one.
 * @param {Actor} actor
 * @returns {{token: string, x: number, y: number}|{}}
 */
function throwSquare(actor) {
	const token = actor?.getActiveTokens?.()[0]?.document ?? null;
	// In a fight, the round it was thrown in: it's back at that round's end (p307).
	const combat = combatantOf(actor)?.combat;
	return {
		...(token ? { token: token.uuid, x: token.x, y: token.y } : {}),
		...(combat?.started ? { combat: combat.id, round: combat.round } : {})
	};
}

/**
 * Catch a boomerang that came back (p307; M146): a free action, while the thrower is still in the square it was thrown
 * from. It's in hand again, or 1 more in the stack.
 * @param {ChatMessage} message The attack card.
 * @param {Actor} actor
 */
async function catchBoomerang(message, actor) {
	const state = cardState(message);
	const back = state?.attack?.returns ?? {};
	// Still in the air until the end of the round it was thrown in (p307).
	const fight = back.combat ? game.combats.get(back.combat) : null;
	const now = fight?.started ? { combat: fight.id, round: fight.round } : null;
	if (!boomerangBack(back, now)) return warn("spycraft.weaponHandling.boomerangInFlight", { weapon: state.attack.weapon?.name ?? "" });
	const token = back.token ? fromUuidSync(back.token) : null;
	if (token && (token.x !== back.x || token.y !== back.y)) return warn("spycraft.weaponHandling.boomerangMoved", { name: actor.name, weapon: state.attack.weapon?.name ?? "" });
	const weapon = actor.items.get(state.attack.weapon?.id ?? "");
	if (!weapon) return warn("spycraft.weaponHandling.boomerangGone", { weapon: state.attack.weapon?.name ?? "" });
	const caught = caughtBoomerang({ name: weapon.name, quantity: weapon.system.quantity, ready: weapon.system.ready });
	await weapon.update({
		...(caught.ready ? { "system.ready": caught.ready } : {}),
		...(caught.quantity ? { name: caught.name, "system.quantity": caught.quantity } : {})
	});
	await message.setFlag(SYSTEM_ID, HIT_FLAG, { ...(message.getFlag(SYSTEM_ID, HIT_FLAG) ?? {}), caught: true });
	return postNote(actor, t("spycraft.weaponHandling.boomerangCaught", { name: actor.name, weapon: weapon.name }));
}

/**
 * The attack card's button for a boomerang that missed without an error: the thrower's owner (or the GC) catches it
 * as it comes back at the round's end (p307; M146).
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {object[]}
 */
function returnControls(message, state) {
	const attack = state?.attack;
	if (!attack?.returns || attack.purpose !== "attack" || !message.isContentVisible) return [];
	if (message.getFlag(SYSTEM_ID, HIT_FLAG)?.caught || !boomerangReturns(cardOutcome(state))) return [];
	const actor = fromUuidSync(state.actor ?? "");
	if (!actor || !(message.isOwner && (actor.isOwner || game.user.isGM))) return [];
	return [{
		action: "catchBoomerang", icon: "fa-solid fa-hand",
		label: t("spycraft.weaponHandling.boomerangCatch", { weapon: attack.weapon?.name ?? "" }),
		run: () => catchBoomerang(message, actor)
	}];
}

/**
 * Once a boomerang is thrown it's out of the hand (p307; M146): the last of a stack lies where it fell until it's caught
 * or picked up, and one of a stack leaves it one fewer.
 * @param {Item|null} weapon
 */
async function afterBoomerangThrown(weapon) {
	if (!weapon?.isOwner || !weapon.system.quirks?.returns) return;
	const left = afterBoomerang({ name: weapon.name, quantity: weapon.system.quantity });
	await weapon.update({
		...(left.ready ? { "system.ready": left.ready } : {}),
		...(left.quantity ? { name: left.name, "system.quantity": left.quantity } : {})
	});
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
	CONFIG.queries[GATHER_QUERY] = answerGather;
	registerCardControls(hitControls);
	registerCardControls(gatherControls);
	registerSaveConsequence("caltrops", resolveCaltrops);
	Hooks.on("moveToken", onTokenMove);
	for (const hook of ["createRegion", "updateRegion", "deleteRegion", "createScene", "deleteScene"]) {
		Hooks.on(hook, () => {
			caltropsIndex = null;
		});
	}
	// Caltrops slow a character to the end of the scene, so those slowed are worked out again as a period ends.
	Hooks.on(PERIOD_HOOK, () => rederiveActors(actorsInPlay({ allScenes: true }).filter((actor) => actor.flags?.[SYSTEM_ID]?.[CALTROPS_SPEED_FLAG] !== undefined)));
	// The attack's step (module/actions/attack-steps.js): a grenade, molotov cocktail or thrown bomb is used up, and the
	// next isn't in hand (p306). After the steps that read the weapon, which this one may delete.
	registerAttackStep("thrown", {
		order: 50,
		after: async ({ actor, weapon, purpose }) => {
			if (purpose === "attack" && readiedSingly(weapon?.system)) await afterThrown(actor, weapon);
		}
	});
	// A boomerang's card keeps the square it was thrown from, and the boomerang leaves the hand (p307; M146).
	registerCardControls(returnControls);
	registerAttackStep("boomerang", {
		order: 51,
		card: ({ actor, weapon, purpose }) => (purpose === "attack" && weapon?.system?.quirks?.returns ? { returns: throwSquare(actor) } : undefined),
		after: async ({ weapon, purpose }) => {
			if (purpose === "attack") await afterBoomerangThrown(weapon);
		}
	});
}
