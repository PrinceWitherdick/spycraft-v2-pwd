import { postNote } from "../chat/cards.js";
import { boost, cardState, commitCheckChange, registerCardControls, registerCardNotes } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { cardOutcome, coverHitIgnoredOf } from "../rules/check-card.js";
import { cargoNear, cargoRaise, cargoSized, cargoWithin, flatFootedThisRound, takeHitDc, takeHitOffered, thinkAgainOffered } from "../rules/guarding.js";
import { SYSTEM_ID } from "../system-id.js";
import { GEAR_TYPES } from "../config.js";
import { itemSize } from "../rules/gear-codes.js";
import { answerBy, askAnswerer, askOrRun } from "../queries.js";
import { rollerDice } from "./action-dice.js";
import { registerAttackStep } from "./attack-steps.js";
import { hasCondition } from "./conditions.js";
import { registerActionPart } from "./feat-rules.js";
import { tokensAdjacent } from "./grapple.js";
import { addFluid, combatantOf } from "./initiative.js";
import { FLUID_EVENTS } from "../rules/initiative.js";
import { actorToken, distanceBetween, sceneCharacters, shownName } from "./scene.js";
import { spycraftDialog } from "../dialogs.js";
import { touches } from "../foundry-compat.js";

/**
 * M80: guarding others, Defense and cover, the Foundry side (module/rules/guarding.js).
 * - Protect the Package (p85): the action names the cargo, kept on the Transporter. While it stands within 15 ft. on the
 *   map, its Reflex saves (module/actions/save.js), its Initiative Count (here, as counts change or tokens move) and from Level 9 its
 *   Defense (module/actions/attack/defense.js) rise to the Transporter's when lower.
 * - Take the Hit (p85): an attack card that hits a character offers an adjacent Transporter a Reflex save; success swaps
 *   their places and the attack hits the Transporter instead.
 * - You Better Think Again (p85): an attack on the cargo may be answered, before its check, with a Stand Off that
 *   cancels it and costs no action die (module/actions/attack/roll.js asks).
 * - Fleeting Shadow (p80): the round a combatant last stopped being flat-footed is kept on the combatant, so a defense
 *   rule can tell an attacker flat-footed at any time this round.
 * Foibles' DR is module/chat/damage-card.js's, Horde Basics' ignored cover module/actions/attack/damage-roll.js's,
 * Armor Mastery's Coup de Grace module/actions/attack/roll.js's and "Not the Face!" module/actions/attribute-damage.js's.
 */

/**
 * The Transporter's flag naming the cargo: {uuid, name, item?, before?}. An item cargo's uuid is its item's, or "" for
 * one named only; `before` lists the Transporter's cover identities as it was named (module/actions/identities.js).
 */
export const CARGO_FLAG = "cargo";

/** The cover identity flag of a cargo's matching copy, or an item cargo's false shipping papers: {from, guard} (p85). */
export const CARGO_COVER_FLAG = "cargoCover";

/** A combatant's flag: the combat round they last stopped being flat-footed in (Fleeting Shadow, p80). */
const FLAT_FOOTED_FLAG = "flatFootedRound";

/** GM queries: swap places for Take the Hit, and ask a Transporter's player about You Better Think Again. */
const TAKE_HIT_QUERY = `${SYSTEM_ID}.takeHit`;
const THINK_AGAIN_QUERY = `${SYSTEM_ID}.thinkAgain`;

/** How long an attacker waits for a Transporter's answer. */
const THINK_AGAIN_TIMEOUT = 60_000;

/* -------------------------------------------- */
/*  The cargo                                    */
/* -------------------------------------------- */

/**
 * The cargo a Transporter has named (p85).
 * @param {Actor|null|undefined} guard
 * @returns {{uuid: string, name: string}|null}
 */
export const cargoOf = (guard) => guard?.getFlag?.(SYSTEM_ID, CARGO_FLAG) ?? null;

/**
 * Whether a Transporter's cargo is within 15 ft. of them (You Better Think Again, p85; F-127): false with no cargo
 * named; true for an item cargo they carry; for an item someone else carries, as far as its holder stands; unknown where
 * the map can't tell (a cargo with no actor, or either off the scene viewed).
 * @param {Actor|null|undefined} guard
 * @returns {boolean|undefined}
 */
export function cargoNearOf(guard) {
	const named = cargoOf(guard);
	if (!named) return false;
	const cargo = named.uuid ? fromUuidSync(named.uuid) : null;
	const at = cargo?.documentName === "Item" ? cargo.parent : cargo;
	if (at && at === guard) return cargoWithin({ carried: true });
	return cargoWithin({ feet: at?.documentName === "Actor" ? feetBetween(guard, at) : null });
}

/**
 * Feet between two characters' tokens on the scene being viewed, or null when either has none there.
 * @param {Actor} a
 * @param {Actor} b
 * @returns {number|null}
 */
function feetBetween(a, b) {
	if (!canvas?.ready) return null;
	const [one, two] = [actorToken(a), actorToken(b)];
	if (!one?.object || !two?.object || one.parent !== canvas.scene || two.parent !== canvas.scene) return null;
	return distanceBetween(one.object, two.object);
}

/**
 * The characters who have named this one their cargo and still hold Protect the Package: the world's actors, and the
 * unlinked tokens' on the scene being viewed.
 * @param {Actor|null|undefined} actor
 * @returns {Actor[]}
 */
export function guardsOf(actor) {
	if (!actor?.uuid) return [];
	const named = game.ready ? cargoIndex().get(actor.uuid) ?? [] : namingCargo();
	return named.filter((guard) => guard !== actor && cargoOf(guard)?.uuid === actor.uuid && Boolean(guard.system?.featEffects?.cargoGuard));
}

/**
 * The characters who name a cargo: the world's actors, and the unlinked tokens' on the scene being viewed.
 * @returns {Actor[]}
 */
function namingCargo() {
	const scene = (canvas?.ready ? canvas.scene?.tokens ?? [] : []).filter((token) => !token.actorLink).map((token) => token.actor).filter(Boolean);
	return [...(game.actors ?? []), ...scene].filter((guard) => cargoOf(guard)?.uuid);
}

/**
 * Who names each cargo, by the cargo's uuid. Built when first read and kept until a cargo flag, an actor, an unlinked
 * token or the scene on the canvas changes (forgetCargo): every attack's Defense and every Reflex save reads it
 * (cargoDefenseRaise, cargoReflexRaise), and would otherwise scan every actor and token.
 * @type {Map<string, Actor[]>|null}
 */
let cargoes = null;

/** Let the cargo index go, to be built afresh when next read. */
const forgetCargo = () => {
	cargoes = null;
};

/** @returns {Map<string, Actor[]>} */
function cargoIndex() {
	if (cargoes) return cargoes;
	cargoes = new Map();
	for (const guard of namingCargo()) {
		const uuid = cargoOf(guard).uuid;
		cargoes.set(uuid, [...(cargoes.get(uuid) ?? []), guard]);
	}
	return cargoes;
}

/** Called during init: forget the cargo index whenever what it was built from changes. */
function registerCargoIndex() {
	// A flag set or unset; a synthetic actor's restored delta reports its whole data, flags included.
	Hooks.on("updateActor", (_actor, changed) => {
		// Either core's deletion, of the flag or of the whole scope (an agent reset), counts.
		if (touches(changed, `flags.${SYSTEM_ID}.${CARGO_FLAG}`)) forgetCargo();
	});
	for (const hook of ["createActor", "deleteActor"]) Hooks.on(hook, forgetCargo);
	// An unlinked token's actor is one of its own; a token whose actor or link changes gets a new one.
	for (const hook of ["createToken", "deleteToken"]) {
		Hooks.on(hook, (token) => {
			if (!token.actorLink) forgetCargo();
		});
	}
	Hooks.on("updateToken", (_token, changed) => {
		if (["actorId", "actorLink", "delta"].some((key) => key in changed)) forgetCargo();
	});
	// The unlinked tokens counted are the viewed scene's.
	for (const hook of ["canvasReady", "canvasTearDown", "ready"]) Hooks.on(hook, forgetCargo);
}

/**
 * Those of guardsOf within 15 ft. of the cargo on the map (p85), with the feet between them.
 * @param {Actor} actor
 * @returns {{guard: Actor, feet: number}[]}
 */
function nearGuards(actor) {
	return guardsOf(actor).map((guard) => ({ guard, feet: feetBetween(guard, actor) })).filter(({ feet }) => cargoNear(feet));
}

/**
 * What a cargo's Reflex save rises by: up to the best near Transporter's (p85).
 * @param {Actor} actor
 * @param {number} [own] The cargo's bonus as the roll counts it; its sheet total by default.
 * @returns {number}
 */
export function cargoReflexRaise(actor, own = actor?.system?.saves?.reflex?.total) {
	return Math.max(0, ...nearGuards(actor).map(({ guard }) => cargoRaise(own, guard.system.saves?.reflex?.total, true)));
}

/**
 * What a cargo's Defense rises by, before cover and other effects: up to the best near Transporter's from Level 9 (p85).
 * @param {Actor} actor
 * @returns {number}
 */
export function cargoDefenseRaise(actor) {
	if (actor?.type === "vehicle") return 0;
	const own = actor?.system?.defense?.total;
	return Math.max(0, ...nearGuards(actor).filter(({ guard }) => guard.system.featEffects?.cargoDefense)
		.map(({ guard }) => cargoRaise(own, guard.system.defense?.total, true)));
}

/** The cargo choice that asks for a name: an item the table has no item for (p85; F-297). */
const NAMED_CARGO = "named";

/**
 * Protect the Package's action names the cargo (p85): a character on the scene other than the Transporter, the one
 * targeted first; one of the Transporter's items of Medium size or smaller; or an item named by the player (F-297).
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<{uuid: string, name: string, item?: boolean}|false>}
 */
async function prepareCargo(actor, rule) {
	const targeted = new Set([...(game.user.targets ?? [])].map((token) => token.document?.uuid));
	const tokens = sceneCharacters((token) => Boolean(token.actor) && token.actor !== actor)
		.sort((a, b) => Number(targeted.has(b.uuid)) - Number(targeted.has(a.uuid)));
	const items = actor.items.filter((item) => GEAR_TYPES.includes(item.type) && item.system.condition !== "destroyed"
		&& cargoSized(itemSize(item)) && !item.getFlag(SYSTEM_ID, CARGO_COVER_FLAG));
	const { askText, chooseOption } = await import("./check.js");
	const picked = await chooseOption({
		title: rule.text, label: t("spycraft.guarding.cargoPick"), hint: t("spycraft.guarding.cargoHint"),
		options: [
			...tokens.map((token) => ({ value: token.uuid, label: token.name })),
			...items.map((item) => ({ value: item.uuid, label: t("spycraft.guarding.cargoItem", { name: item.name }) })),
			{ value: NAMED_CARGO, label: t("spycraft.guarding.cargoNamedItem") }
		]
	});
	if (!picked) return false;
	if (picked === NAMED_CARGO) {
		const name = String(await askText({ title: rule.text, label: t("spycraft.guarding.cargoWhich"), icon: "fa-solid fa-box" }) ?? "").trim();
		return name ? { uuid: "", name, item: true } : false;
	}
	const item = items.find((entry) => entry.uuid === picked);
	if (item) return { uuid: item.uuid, name: item.name, item: true };
	const token = tokens.find((entry) => entry.uuid === picked);
	return token ? { uuid: token.actor.uuid, name: token.name } : false;
}

/**
 * Name the cargo, in place of the last one (p85). The Transporter's cover identities held now are kept with it: only
 * those received after it was named give it a match (F-299).
 * @param {Actor} actor
 * @param {object} _rule
 * @param {{uuid: string, name: string, item?: boolean}} cargo
 */
async function runCargo(actor, _rule, cargo) {
	const before = actor.items.filter((item) => item.system?.pickKind === "coverIdentity").map((item) => item.uuid);
	await actor.setFlag(SYSTEM_ID, CARGO_FLAG, { ...cargo, before });
	await postNote(actor, t("spycraft.guarding.cargoNamed", { name: actor.name, cargo: cargo.name }));
	// The active GC's client raises the counts as the flag lands (registerGuarding's updateActor hook), whoever named it.
}

/** Combats whose cargo counts are about to be raised, so a batch of count changes raises them once. */
const raising = new Set();

/**
 * Raise the cargo counts in a combat shortly, once however many counts change together. GM only.
 * @param {Combat} combat
 */
function queueCargoCounts(combat) {
	if (raising.has(combat.id)) return;
	raising.add(combat.id);
	setTimeout(async () => {
		raising.delete(combat.id);
		try {
			if (game.combats.has(combat.id)) await raiseCargoCounts(combat);
		} catch (error) {
			console.error(error);
		}
	}, 50);
}

/**
 * Raise each cargo's Initiative Count to its near Transporter's in a fight, when lower (p85). GM only.
 * @param {Combat} combat
 */
async function raiseCargoCounts(combat) {
	// Most fights hold no named cargo at all.
	if (!combat.combatants.some((combatant) => cargoOf(combatant.actor))) return;
	const updates = [];
	const notes = [];
	for (const combatant of combat.combatants) {
		if (!combatant.actor || combatant.initiative == null) continue;
		const counts = nearGuards(combatant.actor).flatMap(({ guard }) => combat.getCombatantsByActor(guard))
			.map((entry) => entry.initiative).filter((count) => count != null);
		const rise = Math.max(0, ...counts.map((count) => cargoRaise(combatant.initiative, count, true)));
		if (!rise) continue;
		updates.push({ _id: combatant.id, initiative: combatant.initiative + rise });
		notes.push([combatant.actor, t("spycraft.guarding.cargoCount", { name: combatant.name, count: combatant.initiative + rise })]);
	}
	if (!updates.length) return;
	await combat.keepTurn(() => combat.updateEmbeddedDocuments("Combatant", updates, { turnEvents: false }));
	for (const [actor, line] of notes) await postNote(actor, line);
}

/* -------------------------------------------- */
/*  Fleeting Shadow                              */
/* -------------------------------------------- */

/**
 * Whether an attacker has been flat-footed at any time this round (Fleeting Shadow, p80).
 * @param {Actor} actor
 * @returns {boolean}
 */
export function flatFootedThisRoundOf(actor) {
	const combatant = combatantOf(actor);
	const combat = combatant?.combat;
	return flatFootedThisRound({
		now: hasCondition(actor, "flatFooted"), lastRound: combatant?.getFlag(SYSTEM_ID, FLAT_FOOTED_FLAG) ?? null,
		round: combat?.started ? combat.round : null
	});
}

/**
 * Keep the round a combatant stops being flat-footed in. GM only.
 * @param {ActiveEffect} effect
 */
async function noteFlatFootedEnd(effect) {
	if (!game.user.isActiveGM || !effect.statuses?.has("flatFooted")) return;
	const actor = effect.parent;
	if (!(actor instanceof Actor)) return;
	const combatant = combatantOf(actor);
	if (!combatant?.combat?.started || combatant.getFlag(SYSTEM_ID, FLAT_FOOTED_FLAG) === combatant.combat.round) return;
	// Only a fight with someone whose rules read it needs the round kept.
	const read = combatant.combat.combatants.some((other) => (other.actor?.system?.rules ?? []).some((rule) => rule.when?.attackerFlatFooted !== undefined));
	if (read) await combatant.setFlag(SYSTEM_ID, FLAT_FOOTED_FLAG, combatant.combat.round);
}

/* -------------------------------------------- */
/*  Take the Hit                                 */
/* -------------------------------------------- */

/**
 * The attack card's reaction ref a Transporter's Take the Hit is kept under once tried: one save an attack each,
 * pass or fail, so a failed save can't be tried again.
 * @param {Actor|string} guard The Transporter, or their uuid.
 * @returns {string}
 */
const takeHitRef = (guard) => `takeHit:${typeof guard === "string" ? guard : guard.uuid}`;

/**
 * The Take the Hit buttons an attack card offers (p85): each Transporter this user owns beside the character it hit,
 * before its damage is rolled.
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {{action: string, icon: string, label: string, run: () => Promise<unknown>}[]}
 */
function takeHitControls(message, state) {
	const attack = state?.attack;
	if (!attack?.target || attack.targets?.length || attack.tookHit || attack.damageMessage || attack.purpose !== "attack" || !message.isContentVisible) return [];
	const hit = cardOutcome(state).success === true;
	if (!hit || !canvas?.ready) return [];
	const target = fromUuidSync(attack.target.uuid);
	const near = actorToken(target);
	if (!target || !near || near.parent !== canvas.scene) return [];
	const ranged = Boolean(attack.featWeapon?.ranged);
	const tried = new Set(attack.reactionsUsed ?? []);
	return sceneCharacters((token) => Boolean(token.actor?.isOwner) && token.actor.system?.featEffects?.takeHit > 0)
		.filter((token) => token.actor.uuid !== state.actor && !tried.has(takeHitRef(token.actor)) && takeHitOffered({
			hit, ranged, stage: token.actor.system.featEffects.takeHit, self: token.actor.uuid === target.uuid,
			feet: tokensAdjacent(token, near) ? 5 : null
		}))
		.map((token, index) => ({
			action: `takeHit-${index}`,
			icon: "fa-solid fa-user-shield",
			label: t("spycraft.guarding.takeHitButton", { name: token.name, target: attack.target.name }),
			run: () => takeHit(message, token.actor, ranged)
		}));
}

/**
 * Take the Hit (p85): a Reflex save, which may be boosted while it fails; success swaps places and the attack hits the
 * Transporter instead. Closing the save's dialog leaves the try for later.
 * @param {ChatMessage} message The attack card.
 * @param {Actor} guard
 * @param {boolean} ranged
 */
async function takeHit(message, guard, ranged) {
	const state = cardState(message);
	const result = cardOutcome(state).result;
	if (result == null || !state?.attack?.target) return;
	const key = takeHitRef(guard) + message.id;
	if (takingHit.has(key)) return;
	takingHit.add(key);
	try {
		await tryTakeHit(message, guard, takeHitDc(result, ranged), state.attack.target.name);
	} finally {
		takingHit.delete(key);
	}
}

/** The Take the Hit tries under way on this client, so a second press doesn't open a second save. */
const takingHit = new Set();

/**
 * Take the Hit's save, once it's asked for.
 * @param {ChatMessage} message The attack card.
 * @param {Actor} guard
 * @param {number} dc
 * @param {string} target The name of the character hit.
 */
async function tryTakeHit(message, guard, dc, target) {
	const { rollSave } = await import("./save.js");
	let save = await rollSave(guard, "reflex", { dc, reason: t("spycraft.guarding.takeHitReason", { name: target }) });
	// A save dialog closed is no try.
	if (!save) return;
	// One try an attack: the card keeps it once the save is rolled, so the button goes whether it passes or fails.
	if (!(await askOrRun(TAKE_HIT_QUERY, onTakeHit, { message: message.id, guard: guard.uuid, claim: true }))) {
		warn("spycraft.check.changeRefused");
		return;
	}
	// The save may be boosted before the attack goes on (p63).
	while (save && cardOutcome(cardState(save)).success === false && cardOutcome(cardState(save)).canBoost && rollerDice(guard).value > 0) {
		const again = await spycraftDialog.confirm({
			window: { title: t("spycraft.guarding.takeHitTitle") },
			content: `<p>${t("spycraft.guarding.boostSave", { result: cardOutcome(cardState(save)).result, dc })}</p>`,
			rejectClose: false
		});
		if (!again) break;
		const before = cardState(save).boosts.length;
		await boost(save, guard);
		save = game.messages.get(save.id);
		if (cardState(save).boosts.length === before) break;
	}
	if (!save || cardOutcome(cardState(save)).success !== true) {
		await postNote(guard, t("spycraft.guarding.takeHitFailed", { name: shownName(guard), target }));
		return;
	}
	const done = await askOrRun(TAKE_HIT_QUERY, onTakeHit, { message: message.id, guard: guard.uuid });
	if (!done) warn("spycraft.check.changeRefused");
}

/**
 * On the GM's client: with `claim`, mark the Transporter's try on the attack card (once an attack); otherwise the
 * card's target becomes the Transporter, and the two swap places on the map. Only the Transporter's owner may ask.
 * @param {{message: string, guard: string, claim?: boolean}} data
 * @param {{user?: User}} [context]
 * @returns {Promise<boolean>}
 */
async function onTakeHit({ message: id, guard: uuid, claim = false }, { user } = {}) {
	const message = game.messages.get(id);
	const guard = fromUuidSync(uuid);
	const state = cardState(message);
	if (!message || !guard || !state?.attack?.target) return false;
	if (user && !guard.testUserPermission(user, "OWNER")) return false;
	if (claim) {
		if (state.attack.tookHit || state.attack.damageMessage) return false;
		return commitCheckChange(message, { type: "featReaction", ref: takeHitRef(guard) });
	}
	// The swap follows that Transporter's own try.
	if (!(state.attack.reactionsUsed ?? []).includes(takeHitRef(guard))) return false;
	const target = fromUuidSync(state.attack.target.uuid);
	const name = shownName(guard);
	if (!(await commitCheckChange(message, { type: "takeHit", target: { uuid: guard.uuid, name } }))) return false;
	const [one, two] = [actorToken(guard), actorToken(target)];
	if (one && two && one.parent === two.parent) {
		await one.parent.updateEmbeddedDocuments("Token", [{ _id: one.id, x: two.x, y: two.y }, { _id: two.id, x: one.x, y: one.y }], { animate: false });
	}
	await postNote(guard, t("spycraft.guarding.tookHit", { name, target: state.attack.target.name }));
	return true;
}

/* -------------------------------------------- */
/*  You Better Think Again                       */
/* -------------------------------------------- */

/**
 * Offer the Transporters guarding an attack's target a Stand Off that cancels it, before its check (You Better Think
 * Again, p85): no action die, and no save, but the Stand Off's 5 off the Initiative Count (p361; F-298). The first to
 * accept faces the attacker.
 * @param {Actor} attacker
 * @param {Actor} cargo The attack's target.
 * @param {{weapon: string}} input
 * @returns {Promise<boolean>} True when the attack is cancelled.
 */
export async function guardStandOff(attacker, cargo, { weapon }) {
	const guards = guardsOf(cargo).filter((guard) => thinkAgainOffered({
		held: Boolean(guard.system.featEffects?.thinkAgain), feet: feetBetween(guard, cargo), involved: guard === attacker
	}));
	for (const guard of guards) {
		const data = { attacker: attacker.uuid, guard: guard.uuid, cargo: cargo.uuid, weapon };
		const accepted = await askAnswerer(guard, THINK_AGAIN_QUERY, answerThinkAgain, data, {
			timeout: THINK_AGAIN_TIMEOUT, waiting: t("spycraft.guarding.thinkAgainWaiting", { name: shownName(guard) })
		});
		if (!accepted) continue;
		const { beginStandOff } = await import("./stand-off.js");
		await beginStandOff(attacker, guard, {
			line: t("spycraft.guarding.thinkAgainStarted", { name: shownName(guard), attacker: shownName(attacker), cargo: shownName(cargo) })
		});
		return true;
	}
	return false;
}

/**
 * On the Transporter's player's client: whether to answer the attack with a Stand Off.
 * @param {{attacker: string, guard: string, cargo: string, weapon: string}} data
 * @returns {Promise<boolean>}
 */
async function answerThinkAgain({ attacker: attackerUuid, guard: guardUuid, cargo: cargoUuid, weapon, ...data }) {
	const closeAt = answerBy(data);
	const [attacker, guard, cargo] = [fromUuidSync(attackerUuid), fromUuidSync(guardUuid), fromUuidSync(cargoUuid)];
	if (!guard?.isOwner || !attacker || !cargo) return false;
	const accepted = Boolean(await spycraftDialog.confirm({
		window: { title: t("spycraft.guarding.thinkAgainTitle") },
		content: `<p>${t("spycraft.guarding.thinkAgainOffer", { name: shownName(attacker), cargo: shownName(cargo), weapon })}</p>`,
		closeAt,
		rejectClose: false
	}));
	// The ability waives the action die and the save, not the Stand Off's other cost: 5 off the count (p85, p361; F-298).
	if (accepted) await addFluid(guard, "standOff", FLUID_EVENTS.standOff.value);
	return accepted;
}

/* -------------------------------------------- */
/*  The card's lines                             */
/* -------------------------------------------- */

/**
 * An attack card's lines: who took the hit for whom (p85), and a hit on Horde Basics' cover, which is ignored (p176).
 * @param {object} state
 * @param {object} outcome
 * @returns {string[]}
 */
function guardingNotes(state, outcome) {
	const lines = [];
	if (state?.attack?.tookHit) lines.push(t("spycraft.guarding.tookHitLine", { name: state.attack.target?.name ?? "", target: state.attack.tookHit.name }));
	if (state?.attack && coverHitIgnoredOf(state, outcome)) lines.push(t("spycraft.guarding.coverIgnored", { name: state.attack.target?.name ?? "" }));
	return lines;
}

/** Hook up the cargo, Take the Hit, You Better Think Again and Fleeting Shadow. Called during init. */
export function registerGuarding() {
	CONFIG.queries[TAKE_HIT_QUERY] = onTakeHit;
	CONFIG.queries[THINK_AGAIN_QUERY] = answerThinkAgain;
	registerCargoIndex();
	registerActionPart({ field: "cargo", posts: true, prepare: prepareCargo, run: runCargo });
	registerCardControls(takeHitControls);
	registerCardNotes(guardingNotes);
	// The attack's step (module/actions/attack-steps.js): a Transporter whose cargo is attacked may answer with a Stand
	// Off, with no action die (You Better Think Again, p85; M80). After the target's own (module/actions/stand-off.js).
	registerAttackStep("thinkAgain", {
		order: 20,
		ready: async ({ actor, target, action, purpose, weaponName }) => {
			if (action === "strafe" || purpose !== "attack" || !target) return undefined;
			return (await guardStandOff(actor, target.actor, { weapon: weaponName })) ? { stop: true } : undefined;
		}
	});
	Hooks.on("deleteActiveEffect", (effect) => noteFlatFootedEnd(effect));
	// A cargo named in a fight, on any client, has its count raised on the active GC's (p85; F-296).
	Hooks.on("updateActor", (actor, changed) => {
		if (!game.user.isActiveGM || !touches(changed, `flags.${SYSTEM_ID}.${CARGO_FLAG}`)) return;
		for (const combat of game.combats) if (combat.getCombatantsByActor(actor).length) queueCargoCounts(combat);
	});
	// A count that changes may leave a cargo lower than its Transporter's (p85).
	Hooks.on("updateCombatant", (combatant, changed) => {
		if (game.user.isActiveGM && "initiative" in changed && combatant.combat) queueCargoCounts(combatant.combat);
	});
	// So may a cargo or Transporter moving within 15 ft. of the other.
	// The distance is read once the token has finished moving, since it's measured from where the token is drawn.
	Hooks.on("moveToken", (token) => {
		if (!game.user.isActiveGM) return;
		const combats = game.combats.filter((combat) => combat.combatants.some((entry) => entry.tokenId === token.id));
		if (!combats.length) return;
		Promise.resolve(token.object?.movementAnimationPromise).catch(() => null).then(() => combats.forEach(queueCargoCounts));
	});
}
