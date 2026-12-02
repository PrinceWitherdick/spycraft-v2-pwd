import { ATTRIBUTES } from "../config.js";
import { HEALTH_TRACKS } from "../data-models/fields.js";
import { t } from "../i18n.js";
import { CONSTRUCT_IMMUNE_ATTRIBUTES, EXPOSURE_TYPES, WIS_ZERO, attributeLossOverflow, wisZeroSeconds, zeroAttributeConditions } from "../rules/attribute-damage.js";
import { resistedAttributeDamage } from "../rules/guarding.js";
import { SYSTEM_ID } from "../system-id.js";
import { postNote } from "../chat/cards.js";
import { addStatuses, removeStatuses } from "./conditions.js";
import { applyDamage } from "./damage.js";
import { onClockTick } from "./scene.js";

/**
 * Attribute damage in play (p19): a point of Con or Str that cold or heat
 * takes (p336, p339), or a permanent one from long exposure. The loss goes
 * into the actor's `attributeDamage`, which its data model takes off the
 * score. A score at 0 or below brings its condition, and vitality or wounds
 * the loss takes below 0 turn into subdual or stress (module/rules/attribute-damage.js).
 * Temporary damage and exposure clear at the end of the mission.
 */

/**
 * Bring vitality and wounds that a change took below 0 back up to it (p19).
 * @param {Actor} actor
 * @param {{vitality: number, wounds: number}} before Their values before the change.
 * @returns {Promise<object>} What's left over, for the subdual, stress and unconsciousness it becomes (attributeLossOverflow).
 */
async function settleBelowZero(actor, before) {
	const overflow = attributeLossOverflow(before, { vitality: actor.system.vitality?.value, wounds: actor.system.wounds?.value });
	const update = {};
	for (const track of HEALTH_TRACKS) {
		if (overflow[track] !== null) Object.assign(update, actor.system.healthUpdate(track, overflow[track]));
	}
	if (Object.keys(update).length) await actor.update(update);
	return overflow;
}

/**
 * Damage one of an actor's attributes, and apply what the lower score brings.
 * The caller must be able to update the actor.
 * @param {Actor} actor An agent or NPC.
 * @param {{attribute: string, amount?: number, permanent?: boolean}} loss
 * @returns {Promise<string[]>} Lines for a report.
 */
export async function damageAttribute(actor, { attribute, amount = 1, permanent = false }) {
	const system = actor.system;
	// A construct is immune to Int, Wis and Cha damage (p449; M115).
	if (system?.construct && CONSTRUCT_IMMUNE_ATTRIBUTES.includes(attribute)) return [t("spycraft.damage.constructImmune", { name: actor.name, attribute: t(`spycraft.attributes.${attribute}`) })];
	const stored = system.attributeDamage?.[attribute];
	// "Not the Face!": damage resistance against Charisma damage under Total Defense or Fighting Defensively (p206; M80).
	const resisted = attribute === "cha" ? Math.min(amount, Math.max(0, Number(system.featEffects?.chaDamageDr) || 0)) : 0;
	amount = resistedAttributeDamage(amount, resisted);
	if (!stored || amount <= 0) return resisted && stored ? [t("spycraft.guarding.chaResisted", { amount: resisted })] : [];
	const kind = permanent ? "permanent" : "temporary";
	const before = { vitality: system.vitality?.value, wounds: system.wounds?.value };
	await actor.update({ [`system.attributeDamage.${attribute}.${kind}`]: stored[kind] + amount });
	const label = t(`spycraft.attributes.${attribute}`);
	const score = actor.system.attributes[attribute].value;
	const lines = [t(`spycraft.damage.attributeLoss.${kind}`, { attribute: label, amount, score }), ...(resisted ? [t("spycraft.guarding.chaResisted", { amount: resisted })] : [])];

	// A lower Con can take vitality and wounds with it (p19).
	const overflow = await settleBelowZero(actor, before);
	// The rest comes as subdual and stress, with the threshold saves they may call for (p341).
	for (const type of ["subdual", "stress"]) {
		if (!overflow[type]) continue;
		await applyDamage(actor, { amounts: [overflow[type]], types: [type], ignoreDr: true, silent: true, reason: label });
		lines.push(t(`spycraft.damage.attributeLoss.${type}`, { amount: overflow[type] }));
	}

	const conditions = [...zeroAttributeConditions(attribute, score), ...(overflow.unconscious ? ["unconscious"] : [])];
	// Wisdom at 0 flips again every 2d10 minutes (p19).
	if (attribute === "wis" && score <= 0 && !actor.getFlag(SYSTEM_ID, WIS_FLAG)) await scheduleWisFlip(actor);
	if (conditions.length) {
		const added = await addStatuses(actor, [...new Set(conditions)]);
		for (const condition of added) lines.push(t("spycraft.damage.nowCondition", { condition: t(`spycraft.conditions.${condition}`) }));
	}
	return lines;
}

/**
 * The update that heals temporary attribute damage and ends exposure, as the
 * end of a mission does (p19). What an open Impending Doom's contagion did stays (p57; M139).
 * @param {Record<string, {temporary?: number}>} [held] By attribute (module/actions/hazards.js doomHeldDamage).
 * @returns {object}
 */
export function healedAttributes(held = {}) {
	return {
		...Object.fromEntries(ATTRIBUTES.map((key) => [`system.attributeDamage.${key}.temporary`, held[key]?.temporary ?? 0])),
		...Object.fromEntries(EXPOSURE_TYPES.map((type) => [`system.exposure.${type}`, 0]))
	};
}

/**
 * The character escapes the cold or heat: exposure ends, so its fatigue and
 * attribute damage may heal (p336, p339).
 * @param {Actor} actor
 */
export async function escapeExposure(actor) {
	await actor.update(Object.fromEntries(EXPOSURE_TYPES.map((type) => [`system.exposure.${type}`, 0])));
}

/* -------------------------------------------- */
/*  A boost wearing off (p19)                    */
/* -------------------------------------------- */

/**
 * The change's option that carries each actor's vitality and wounds from just before it, by actor UUID. Foundry runs
 * the `pre*` hooks only on the client making the change, and sends its options on to every client, so the active GC
 * can settle a change a player made.
 */
const BEFORE_OPTION = "spycraftBoostBefore";

/** The changes the active GC has settled, each with the actors it has settled them for: one batch settles once. */
const SETTLED = new WeakMap();

/**
 * Note an actor's vitality and wounds in a change's options before it may take a boost away. The first note in a
 * batch is the one kept.
 * @param {Actor|null} actor
 * @param {object} options The change's options.
 */
function noteBefore(actor, options) {
	if (!(actor instanceof Actor) || !actor.system.healthUpdate || !options) return;
	options[BEFORE_OPTION] ??= {};
	options[BEFORE_OPTION][actor.uuid] ??= { vitality: actor.system.vitality?.value, wounds: actor.system.wounds?.value };
}

/**
 * A temporary boost that wears off, as its effect or item goes, can leave vitality or wounds below 0 (p19): the
 * vitality below 0 becomes subdual, the wounds below 0 stress and unconsciousness, as attribute damage does.
 * @param {Actor|null} actor
 * @param {object} options The change's options.
 */
async function settleBoostEnd(actor, options) {
	if (!game.user.isActiveGM || !(actor instanceof Actor)) return;
	const before = options?.[BEFORE_OPTION]?.[actor.uuid];
	if (!before) return;
	const settled = SETTLED.get(options) ?? new Set();
	if (settled.has(actor.uuid)) return;
	SETTLED.set(options, settled.add(actor.uuid));
	const overflow = await settleBelowZero(actor, before);
	if (!overflow.subdual && !overflow.stress) return;
	const reason = t("spycraft.damage.boostEnded");
	for (const type of ["subdual", "stress"]) {
		if (overflow[type]) await applyDamage(actor, { amounts: [overflow[type]], types: [type], ignoreDr: true, reason });
	}
	if (overflow.unconscious) await addStatuses(actor, ["unconscious"]);
}

/** Watch effects and items going or changing on actors, for a boost wearing off, and the clock for Wisdom at 0. */
export function registerBoostEnds() {
	onClockTick(tickWisZero);
	const ownerOf = (document) => (document.parent instanceof Actor ? document.parent : null);
	const settle = (document, options) => settleBoostEnd(ownerOf(document), options).catch((error) => console.error(error));
	for (const type of ["ActiveEffect", "Item"]) {
		Hooks.on(`preDelete${type}`, (document, options) => noteBefore(ownerOf(document), options));
		Hooks.on(`preUpdate${type}`, (document, _changes, options) => noteBefore(ownerOf(document), options));
		Hooks.on(`delete${type}`, (document, options) => settle(document, options));
		Hooks.on(`update${type}`, (document, _changes, options) => settle(document, options));
	}
}

/* -------------------------------------------- */
/*  Wisdom at 0 (p19)                            */
/* -------------------------------------------- */

/** An actor's flag holding the game time of Wisdom at 0's next flip. */
const WIS_FLAG = "wisZeroNext";

/**
 * Set when Wisdom at 0's coin flips next: 2d10 minutes on, twice that asleep, stunned or unconscious (p19).
 * @param {Actor} actor
 */
async function scheduleWisFlip(actor) {
	const minutes = (await new Roll(WIS_ZERO.every).evaluate()).total;
	await actor.setFlag(SYSTEM_ID, WIS_FLAG, game.time.worldTime + wisZeroSeconds(minutes, actor.statuses));
}

/**
 * As the clock moves, flip each Wisdom-0 character's coin when its time comes: frenzied or terrified afresh (p19). A
 * character whose Wisdom has come back loses the flag. The active GC.
 */
async function tickWisZero({ inPlay }) {
	for (const actor of inPlay()) {
		const next = actor.getFlag(SYSTEM_ID, WIS_FLAG);
		if (!Number.isFinite(next)) continue;
		if ((actor.system.attributes?.wis?.value ?? 1) > 0) {
			await actor.unsetFlag(SYSTEM_ID, WIS_FLAG);
			continue;
		}
		if (game.time.worldTime < next) continue;
		const [condition] = zeroAttributeConditions("wis", 0);
		await removeStatuses(actor, ["frenzied", "terrified"]);
		await addStatuses(actor, [condition]);
		await postNote(actor, t("spycraft.damage.wisZeroFlip", { name: actor.name, condition: t(`spycraft.conditions.${condition}`) }));
		await scheduleWisFlip(actor);
	}
}
