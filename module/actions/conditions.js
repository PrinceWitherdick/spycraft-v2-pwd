import { t } from "../i18n.js";
import { keyedQueue } from "../queries.js";
import { SYSTEM_ID } from "../system-id.js";
import { CONDITIONS, conditionModifiers, expandConditions, gainCondition, sightless, statusBlocked, swappedCondition, unfocused } from "../rules/conditions.js";
import { onHud, statusOrder } from "../rules/condition-tips.js";
import { sightGone } from "./map-reading.js";
import { CONSTRUCT_IMMUNITIES } from "../rules/npc-qualities.js";
import { sumAdds } from "../rules/hit-triggers.js";
import { startWithIds } from "../rules/core-compat.js";
import { outOfSight, smellsActor } from "./senses.js";
import { deepEquals, deletionUpdate, effectDuration, effectStart, effectTiming, isTimed, statusConfig } from "../foundry-compat.js";

/**
 * Conditions as status effects (p342–344). Each condition in
 * module/rules/conditions.js becomes a status the token HUD toggles; the
 * data models read an actor's statuses back into its numbers, so the effects
 * themselves carry no changes. These helpers add and remove them the way the
 * rules say, with an optional length in rounds that Foundry counts down.
 */

/** Called during init: replace Foundry's statuses with the book's conditions. */
export function registerStatusEffects() {
	// Change CONFIG.statusEffects in place: v14's is a Proxy that also indexes entries by id (v13's a plain array, so
	// read an entry by its id through statusConfig, F-322).
	CONFIG.statusEffects.length = 0;
	// The token HUD lists the book's conditions and the two stances, in the book's order; the system's marks are
	// registered after them with `hud: false`, which core's HUD reads (M155; module/actions/condition-tips.js takes out
	// any it still draws). Core sorts the HUD's by `order`, then by name, which would put the stances among the F's
	// and T's; each one's place in the list is its order.
	for (const [order, id] of statusOrder().entries()) {
		CONFIG.statusEffects.push({ id, name: `spycraft.conditions.${id}`, img: CONDITIONS[id].img, order, ...(onHud(id) ? {} : { hud: false }) });
	}
	Object.assign(CONFIG.specialStatusEffects, { DEFEATED: "dead", BLIND: "blinded", INVISIBLE: "invisible" });
	// A condition that runs out is gone, rather than lingering as an expired effect.
	CONFIG.ActiveEffect.expiryAction = "delete";
	CONFIG.Token.objectClass = filterSafeToken(CONFIG.Token.objectClass);
}

/**
 * A token class whose invisible filter skips a token with no mesh. Core's actor data preparation hands a changed
 * invisible status to every drawn token of the actor, which puts a filter on the token's mesh. A movement preview token,
 * or one still being drawn, has no mesh, and the preparation failed (`Cannot read properties of undefined (reading
 * 'filters')`) when invisibility was gained or lost mid-move (p344; M142). A token drawn later sets its filters itself.
 * @param {typeof foundry.canvas.placeables.Token} Base
 * @returns {typeof foundry.canvas.placeables.Token}
 */
function filterSafeToken(Base) {
	return class SpycraftToken extends Base {
		/** @override */
		_configureFilterEffect(statusId, active) {
			if (!this.mesh) return;
			super._configureFilterEffect(statusId, active);
		}
	};
}

/**
 * The effects on an actor that hold nothing but one status.
 * @param {Actor} actor
 * @param {string} id
 * @returns {ActiveEffect[]}
 */
export function statusEffectsOf(actor, id) {
	return actor.effects.filter((effect) => effect.statuses.size === 1 && effect.statuses.has(id));
}

/**
 * Whether an actor is under a condition, held itself or implied by another it holds (sleeping is
 * blinded, dying is unconscious, pinned is held; p342–344). actor.statuses has only the former.
 * @param {Actor} actor
 * @param {string} id
 * @returns {boolean}
 */
export const hasCondition = (actor, id) => heldConditions(actor).has(id);

/**
 * Whether another of an actor's effects than this one still makes them held or pinned. An unlinked token's actor may
 * not have its statuses worked out again yet as an effect goes, so its effects are read.
 * @param {Actor} actor
 * @param {ActiveEffect} effect
 * @returns {boolean}
 */
export const heldByAnother = (actor, effect) => actor.effects.some((other) => other.id !== effect.id
	&& (other.statuses.has("held") || other.statuses.has("pinned")));

/**
 * Every condition an actor is under, implied ones included. Dying doesn't make one with Must Complete the Mission
 * unconscious (p69).
 * @param {Actor|null|undefined} actor
 * @returns {Set<string>}
 */
export const heldConditions = (actor) => expandConditions(actor?.statuses ?? [], { awake: Boolean(actor?.system?.featEffects?.consciousAtZero) });

/**
 * The statuses an actor holds from its own effects, without implied ones.
 * @param {Actor} actor
 * @returns {Set<string>}
 */
export function ownStatuses(actor) {
	return new Set(actor.effects.filter((effect) => effect.active).flatMap((effect) => [...effect.statuses]));
}

/**
 * A status's length as the options give it: in rounds, else on the game clock (a Concentration check's hours, p103), else
 * none.
 * @param {{rounds?: number, seconds?: number}} options
 * @returns {{value: number, units: "rounds"|"seconds"}|null}
 */
function lengthOf({ rounds, seconds }) {
	if (rounds > 0) return { value: rounds, units: "rounds" };
	return seconds > 0 ? { value: seconds, units: "seconds" } : null;
}

/**
 * Whether a new length for a status outlasts what's left of the ones held:
 * the higher of the two durations applies (p342). A status held with no end
 * already outlasts anything.
 * @param {ActiveEffect[]} held
 * @param {ReturnType<typeof lengthOf>} length Null for no end.
 * @returns {boolean}
 */
function outlasts(held, length) {
	// Foundry measures what's left in seconds both in a fight and out of one; in rounds only in a fight.
	const roundTime = CONFIG.time?.roundTime || 0;
	const left = (effect) => {
		if (!isTimed(effect)) return Infinity;
		const duration = effectDuration(effect);
		return roundTime ? duration.secondsRemaining ?? Infinity : (duration.remaining ?? Infinity);
	};
	const remaining = Math.max(...held.map(left));
	if (!Number.isFinite(remaining)) return false;
	return !length || length.value * (length.units === "rounds" ? roundTime || 1 : 1) > remaining;
}

/**
 * Options for deleting the duplicate effects of a status that stays held: the status hasn't ended, so nothing that
 * follows its end runs (module/actions/endurance.js). A new object each time: core writes into the options it's given
 * (their `parent`), so a frozen or shared one throws.
 * @returns {object}
 */
export const replacedOptions = () => ({ [SYSTEM_ID]: { replaced: true } });

/**
 * When a held status began: the start its effect had before any lengthening (the `began` flag), else its start.
 * @param {ActiveEffect} effect
 * @returns {{time: number, combat: string|null, round: number|null}|null}
 */
export function heldSince(effect) {
	// A `began` written on Foundry 14 before F-172 may hold the fight itself: read as its id.
	const began = effect.flags?.[SYSTEM_ID]?.began;
	const start = began ? startWithIds(began) : effectStart(effect);
	return start ? { time: start.time ?? null, combat: start.combat ?? null, round: start.round ?? null } : null;
}

/**
 * What giving an actor a status takes: a new effect, or the longer length
 * for the one it holds, which restarts from now with no others left beside
 * it; null if it has it already for as long, or can't gain it.
 * @param {Actor} actor
 * @param {string} id
 * @param {ReturnType<typeof lengthOf>} length How long it lasts; null for no end.
 * @param {object|null} [flags]
 * @param {Actor|TokenDocument|string|null} [prompter] Whose action brought it: a length in rounds runs to the start
 *   of that character's Initiative Count (p348; module/foundry-compat.js effectTiming).
 * @returns {Promise<{create?: object, update?: object, remove?: string[]}|null>}
 */
async function statusEffectChange(actor, id, length, flags = null, prompter = null) {
	if (!statusConfig(id)) return null;
	const held = statusEffectsOf(actor, id).filter((effect) => effect.active);
	if (held.length && !outlasts(held, length)) return null;
	// Only a length in rounds runs to a character's count; one on the clock runs from now.
	const timing = (options) => effectTiming(length?.value, length?.units ?? "rounds", { prompter: length?.units === "seconds" ? null : prompter, ...options });
	// A construct never gains some conditions (p449), nor one with Uncanny Dodge V flat-footed (p86).
	if (actor.system?.construct && CONSTRUCT_IMMUNITIES.includes(id)) return null;
	if (id === "flatFooted" && actor.system?.featEffects?.neverFlatFooted) return null;
	// Nor fatigued or exhausted while a stimulant shot lasts (p285; M115).
	if (statusBlocked(actor.statuses ?? [], id)) return null;
	const ActiveEffect = foundry.documents.ActiveEffect.implementation;
	if (held.length) {
		// Lengthened where it is, so the status never goes and comes back (p342).
		const [kept, ...rest] = held;
		// What it's about, or what follows it (a rage's exhaustion, M73), comes with the new length, and an aftermath
		// on a duplicate taken away stays. An update merges the flags object into those already there.
		const ownFlags = kept.flags?.[SYSTEM_ID] ?? {};
		const after = flags?.after ?? ownFlags.after ?? rest.map((effect) => effect.flags?.[SYSTEM_ID]?.after).find(Boolean);
		// The new length counts from now, but the status has been held since it began: what follows it counts that.
		const began = ownFlags.began ?? heldSince(kept);
		// The longer length restarts from the new prompter's count (p342, p348). v13 keeps the start in the system's
		// flags, which go in with the rest of them.
		const timingFlags = { ...flags, ...(after ? { after } : {}), began };
		return { update: { _id: kept.id, ...timing({ flags: timingFlags }) }, remove: rest.map((effect) => effect.id) };
	}
	const effect = await ActiveEffect.fromStatusEffect(id, { parent: actor });
	// Whom a status is about (the one a fixated character can't look away from, those a hidden one is hidden from) goes
	// in with its length. Core starts a new effect itself (v14), unless a prompter's count starts it (p348).
	if (length) effect.updateSource(timing({ start: false, flags }));
	else if (flags) effect.updateSource({ [`flags.${SYSTEM_ID}`]: flags });
	if (CONDITIONS[id]?.overlay) effect.updateSource({ "flags.core.overlay": true });
	return { create: effect.toObject() };
}

/**
 * The status an actor suffers in place of one, by its feats' effects: nauseated for stunned with Must Complete the
 * Mission (p69), prone for sprawled in Prone Stance (p190). addStatuses swaps every status it gives, whatever brings it.
 * @param {Actor} actor
 * @param {string} id
 * @returns {string}
 */
const statusInPlaceOf = (actor, id) => swappedCondition(id, actor?.system?.featEffects ?? {});

/**
 * Report lines for the statuses an actor suffers in place of some, such as "Nauseated in place of Stunned", for a
 * report that names the ones asked for.
 * @param {Actor} actor
 * @param {string[]} ids
 * @returns {string[]}
 */
export function swapLines(actor, ids) {
	return [...new Set(ids)].flatMap((id) => {
		const swapped = statusInPlaceOf(actor, id);
		if (swapped === id) return [];
		return [t("spycraft.damage.inPlaceOf", { condition: t(`spycraft.conditions.${swapped}`), original: t(`spycraft.conditions.${id}`) })];
	});
}

/**
 * Give an actor the statuses it hasn't got, all at once. One it has for a
 * shorter time than this gives lasts the longer time instead (p342). Each
 * is the one the actor suffers in its place, if any (statusInPlaceOf).
 * @param {Actor} actor
 * @param {string[]} ids
 * @param {object} [options]
 * @param {number} [options.rounds] How long they last, in rounds.
 * @param {number} [options.seconds] How long they last on the game clock instead, in or out of a fight (a
 *   Concentration check's hours, p103).
 * @param {object} [options.flags] The system's flags for new statuses: `source` (a fixated character's focus), `from`
 *   (whom a hidden character is hidden from).
 * @param {boolean} [options.swap=true] False gives the statuses named, as one picked by hand should be.
 * @param {Actor|TokenDocument|string|null} [options.prompter] Whose action brought them: a length in rounds runs to the
 *   start of that character's Initiative Count (p348). None for a GC's hand or the surroundings.
 * @returns {Promise<string[]>} The statuses added or lengthened.
 */
export async function addStatuses(actor, ids, { rounds, seconds = 0, flags = null, swap = true, prompter = null } = {}) {
	const unique = [...new Set(swap ? ids.map((id) => statusInPlaceOf(actor, id)) : ids)];
	const changes = await Promise.all(unique.map((id) => statusEffectChange(actor, id, lengthOf({ rounds, seconds }), flags, prompter)));
	const created = changes.flatMap((change) => (change?.create ? [change.create] : []));
	const updated = changes.flatMap((change) => (change?.update ? [change.update] : []));
	const removed = changes.flatMap((change) => change?.remove ?? []);
	await Promise.all([
		created.length ? actor.createEmbeddedDocuments("ActiveEffect", created) : null,
		updated.length ? actor.updateEmbeddedDocuments("ActiveEffect", updated) : null,
		removed.length ? actor.deleteEmbeddedDocuments("ActiveEffect", removed, replacedOptions()) : null
	]);
	return unique.filter((_, index) => changes[index]);
}

/**
 * Give an actor a status, if it hasn't got it.
 * @param {Actor} actor
 * @param {string} id
 * @param {object} [options] As for addStatuses.
 * @returns {Promise<boolean>} Whether it was added.
 */
export async function addStatus(actor, id, options) {
	return (await addStatuses(actor, [id], options)).length > 0;
}

/**
 * Give an actor a status with numbers of its own on top of its kind's, kept in its effect's `adds` flag, which the data
 * models hand to conditionModifiers (M65): a doubled or crippling Cheap Shot's penalty, an Atemi's attribute point,
 * Undermine's Cha modifier off Initiative and skills.
 * @param {Actor} actor
 * @param {string} id
 * @param {object|null} adds Condition effects to add, such as {skillAttributes: {dex: -2}}; null for none.
 * @param {object} [options]
 * @param {number} [options.rounds] How long it lasts, in rounds; a longer one held already stands (p342).
 * @param {boolean} [options.sum=false] Add these to the numbers it holds already (a second Atemi on the same scene),
 *   rather than put them in their place.
 * @param {object|null} [options.flags] Other system flags for a new effect, such as what follows it (M73's `after`).
 * @param {Actor|TokenDocument|string|null} [options.prompter] Whose action brought it (p348), as for addStatuses.
 * @returns {Promise<boolean>} Whether the actor holds the status now.
 */
export async function addStatusWithAdds(actor, id, adds, { rounds, sum = false, flags = null, prompter = null } = {}) {
	const held = statusEffectsOf(actor, id).find((effect) => effect.active);
	const before = held?.flags?.[SYSTEM_ID]?.adds ?? null;
	const next = sum ? sumAdds(before, adds) : adds;
	if (!held) {
		await addStatuses(actor, [id], { rounds, swap: false, prompter, flags: next || flags ? { ...flags, ...(next ? { adds: next } : {}) } : null });
		return statusEffectsOf(actor, id).some((entry) => entry.active);
	}
	// A status held already keeps its effect, lengthened if this lasts longer, and its numbers change in place, in one
	// update. They keep the same fields or gain some, so Foundry's merge of the flag leaves them right.
	const change = await statusEffectChange(actor, id, lengthOf({ rounds }), flags, prompter);
	const addsChanged = !deepEquals(before, next);
	// The flags given (what follows it, such as Mental Leap's exhaustion) go on the held effect even when the length
	// doesn't change.
	const flagged = !change?.update && flags ? Object.fromEntries(Object.entries(flags).map(([key, value]) => [`flags.${SYSTEM_ID}.${key}`, value])) : {};
	if (change?.update || addsChanged || Object.keys(flagged).length) {
		await actor.updateEmbeddedDocuments("ActiveEffect", [{
			_id: held.id, ...change?.update, ...flagged,
			...(addsChanged ? (next != null ? { [`flags.${SYSTEM_ID}.adds`]: next } : deletionUpdate(`flags.${SYSTEM_ID}.adds`)) : {})
		}]);
	}
	if (change?.remove?.length) await actor.deleteEmbeddedDocuments("ActiveEffect", change.remove, replacedOptions());
	return true;
}

/**
 * The numbers a held status adds to its own (addStatusWithAdds), or null.
 * @param {Actor|null} actor
 * @param {string} id
 * @returns {object|null}
 */
export const statusAdds = (actor, id) => (actor ? statusEffectsOf(actor, id).find((effect) => effect.active)?.flags?.[SYSTEM_ID]?.adds ?? null : null);

/**
 * The numbers every held status adds to its own (a doubled Cheap Shot's, an Atemi's, Undermine's), for the data
 * models' conditionModifiers.
 * @param {Actor} actor
 * @returns {object[]}
 */
export const conditionAddsOf = (actor) => (actor.effects?.filter((effect) => effect.active) ?? []).map((effect) => effect.flags?.[SYSTEM_ID]?.adds).filter(Boolean);

/**
 * Give an actor a status for the rounds a formula rolls ("1d4"), or with no end when there's none.
 * @param {Actor} actor
 * @param {string} id
 * @param {string|number|null} [rounds]
 * @param {object|null} [flags] System flags for its effect, such as what follows it (M73's `after`).
 * @param {object} [options]
 * @param {Actor|TokenDocument|string|null} [options.prompter] Whose action brought it (p348), as for addStatuses.
 * @returns {Promise<boolean>} Whether it was added.
 */
export async function addStatusFor(actor, id, rounds, flags = null, { prompter = null } = {}) {
	const count = rounds ? (await new Roll(String(rounds)).evaluate()).total : 0;
	return addStatus(actor, id, { ...(count ? { rounds: count } : {}), flags, prompter });
}

/**
 * Each actor's queue of status removals, keyed by UUID. Two removals at once read the same effects and both asked the
 * server to delete them, and the second failed (`ActiveEffect … does not exist`): a fight deleted as its first turn
 * starts takes flat-footed off as that turn does (M149). Each removal reads the effects once the one before it is done.
 * A queue goes once nothing waits in it (keyedQueue).
 */
const removalQueue = keyedQueue();

/**
 * Take statuses off an actor.
 * @param {Actor} actor
 * @param {string[]} ids
 */
export async function removeStatuses(actor, ids) {
	await removalQueue(actor.uuid, async () => {
		const doomed = ids.flatMap((id) => statusEffectsOf(actor, id)).map((effect) => effect.id).filter((id) => actor.effects.has(id));
		if (doomed.length) await actor.deleteEmbeddedDocuments("ActiveEffect", doomed);
	});
}

/** The changes that take away all a character's damage and stress. */
export const UNHURT = Object.freeze({ "system.vitality.damage": 0, "system.wounds.damage": 0, "system.stress": 0, "system.subdual": 0 });

/**
 * Put a fallen character back on their feet, whole: no damage, and neither dead nor dying.
 * @param {Actor} actor
 * @param {object} [changes] Anything else to change on them with it.
 */
export async function backOnFeet(actor, changes = {}) {
	await actor.update({ ...changes, ...UNHURT });
	await removeStatuses(actor, ["dead", "dying", "unconscious", "bleeding"]);
}

/**
 * Update options for stabilize's wounds, so healing's own end to dying (module/actions/recovery.js) leaves it be. A new
 * object each time: core writes into the options it's given (their `parent`), so a frozen or shared one throws.
 * @returns {object}
 */
const stabilizingOptions = () => ({ [SYSTEM_ID]: { stabilizing: true } });

/**
 * Stabilize a dying character at some wounds (p343): no longer dying, and unconscious unless the stabilizing keeps
 * them awake or Must Complete the Mission does (p69). Every way of stabilizing goes through here.
 * @param {Actor} actor
 * @param {number} wounds
 * @param {{conscious?: boolean}} [options] Whether the stabilizing itself leaves them awake.
 * @returns {Promise<boolean>} Whether they're awake.
 */
export async function stabilize(actor, wounds, { conscious = false } = {}) {
	await actor.update(actor.system.healthUpdate("wounds", wounds), stabilizingOptions());
	const awake = conscious || Boolean(actor.system.featEffects?.consciousAtZero);
	await removeStatuses(actor, ["dying", ...(awake ? ["unconscious"] : [])]);
	if (!awake) await addStatus(actor, "unconscious");
	return awake;
}

/**
 * Give an actor a condition as the rules have it (p342–344): a second
 * fatigue makes them exhausted, shaken numerals add, and so on.
 * @param {Actor} actor
 * @param {string} id
 * @param {object} [options] As for addStatuses.
 * @returns {Promise<string[]>} The statuses added.
 */
export async function gainConditionOn(actor, id, options) {
	const { add, remove } = gainCondition(ownStatuses(actor), id);
	// One that can't come now (fatigue worsening to exhausted under a stimulant, p285) leaves the one held as it is.
	if (add.some((each) => statusBlocked(actor.statuses ?? [], each))) return [];
	if (remove.length) await removeStatuses(actor, remove);
	return addStatuses(actor, add, options);
}

/**
 * What a status an actor holds is about, from its system flags: a fixated character's focus (`source`), or those
 * a hidden character is hidden from (`from`). Null when it names nobody, which means everyone.
 * @param {Actor|null} actor
 * @param {string} id
 * @param {"source"|"from"} key
 * @returns {string|string[]|null}
 */
export function statusFocus(actor, id, key) {
	const effect = actor ? statusEffectsOf(actor, id).find((entry) => entry.active) : null;
	return effect?.flags?.[SYSTEM_ID]?.[key] ?? null;
}

/**
 * A character's conditions toward someone else (p343): a fixated character is blinded and deafened to all but their
 * focus, and to everyone when the status names none. A character whose visual range has fallen below 0 ft. is blinded
 * to everyone until it improves (Table 5.14 *, p353; M115).
 * @param {Actor|null} actor
 * @param {Actor|null} other The one the roll or attack concerns; null for no one in particular.
 * @returns {import("../rules/conditions.js").ConditionModifiers|null}
 */
export function effectsToward(actor, other) {
	const own = actor?.system?.conditionEffects ?? null;
	const mods = own && !own.active?.includes("blinded") ? sightless(own, sightGone(actor)) : own;
	if (!mods?.active?.includes("fixated")) return mods;
	const source = statusFocus(actor, "fixated", "source");
	return source && other?.uuid === source ? mods : unfocused(mods);
}

/**
 * A character's conditions on a skill check aimed at someone (p343–344): as effectsToward, and blinded as well when
 * the one aimed at is invisible, or out of their sight on the map, since a Vision-tagged check needs the character to
 * see what they're doing (p103; F-035: Anticipate at an opponent behind a wall).
 * @param {Actor|null} actor
 * @param {Actor|null} other
 * @returns {import("../rules/conditions.js").ConditionModifiers|null}
 */
export function effectsAiming(actor, other) {
	const mods = effectsToward(actor, other);
	// Blinded already, or toward this one: a fixated character looking past their focus (unfocused) is.
	if (!mods || !other || mods.active.includes("blinded") || mods !== actor.system.conditionEffects) return mods;
	if (!hasCondition(other, "invisible") && !outOfSight(actor, other)) return mods;
	const blind = conditionModifiers(["blinded"]);
	const add = (own, more) => Object.fromEntries([...new Set([...Object.keys(own), ...Object.keys(more)])]
		.map((key) => [key, (own[key] ?? 0) + (more[key] ?? 0)]));
	return { ...mods, tags: add(mods.tags, blind.tags), caps: add(mods.caps, blind.caps) };
}

/** Actor flag: a buried character's air pocket, `{airUntil, out}` (world time in seconds; module/actions/condition-play.js). */
export const BURIED_FLAG = "buried";

/**
 * Whether a buried character's air has run out, so they can't breathe (p342, p351).
 * @param {Actor} actor
 * @returns {boolean}
 */
export const buriedAirless = (actor) => Boolean(actor?.statuses?.has("buried") && actor.getFlag(SYSTEM_ID, BURIED_FLAG)?.out);

/**
 * Whether a hidden character is hidden from someone (p344): from everyone unless the status names whom. Their location
 * isn't unknown to a keen nose that smells them out (p352, p45; M100, module/actions/senses.js smellsActor).
 * @param {Actor} hidden
 * @param {Actor} viewer
 * @param {object} [options]
 * @param {boolean} [options.smell=true] Whether to ask the nose; false for a caller that asks it of the tokens itself.
 * @returns {boolean}
 */
export function hiddenFrom(hidden, viewer, { smell = true } = {}) {
	if (!hidden?.statuses?.has("hidden")) return false;
	const from = statusFocus(hidden, "hidden", "from");
	const named = !Array.isArray(from) || !from.length || from.includes(viewer?.uuid);
	return named && !(smell && smellsActor(viewer, hidden));
}

/** Statuses that name whom they're about: a fixated character's focus (p343), and those a hidden one hides from (p344). */
export const FOCUSED_STATUSES = Object.freeze(["hidden", "fixated"]);

/**
 * Ask whom a hidden or fixated status is about as it's switched on, from the other tokens on the scene, starting with
 * the user's targets: those a hidden character hides from (none ticked means everyone), or what a fixated one can't
 * look away from (none known blinds them to everyone).
 * @param {Actor} actor
 * @param {string} id One of FOCUSED_STATUSES.
 * @returns {Promise<object|null|undefined>} The status's flags, null when it names no one, undefined if closed.
 */
export async function askStatusFocus(actor, id) {
	const others = (canvas.scene?.tokens ?? []).filter((token) => token.actor && token.actor !== actor);
	if (!others.length) return null;
	const targeted = new Set([...game.user.targets].map((token) => token.document.id));
	const name = actor.token?.name ?? actor.name;
	const { chooseMany, chooseOption } = await import("./check.js");
	if (id === "hidden") {
		const picked = await chooseMany({
			title: t("spycraft.conditions.focus.hiddenTitle", { name }), icon: "fa-solid fa-user-secret", hint: t("spycraft.conditions.focus.hiddenHint"),
			entries: others.map((token) => ({ id: token.id, label: token.name, checked: targeted.has(token.id) })), ok: t("spycraft.conditions.focus.ok")
		});
		if (!picked) return undefined;
		const from = others.filter((token) => picked.has(token.id)).map((token) => token.actor.uuid);
		return from.length ? { from } : null;
	}
	const ordered = [...others.filter((token) => targeted.has(token.id)), ...others.filter((token) => !targeted.has(token.id))];
	const choice = await chooseOption({
		title: t("spycraft.conditions.focus.fixatedTitle", { name }), hint: t("spycraft.conditions.focus.fixatedHint"),
		options: [...ordered.map((token) => ({ value: token.id, label: token.name })), { value: "", label: t("spycraft.conditions.focus.unknownSource") }]
	});
	if (choice === null) return undefined;
	const token = others.find((entry) => entry.id === choice);
	return token ? { source: token.actor.uuid } : null;
}

/**
 * Hide a character from some opponents only (p344), or from everyone with an empty list.
 * @param {Actor} actor
 * @param {string[]} uuids
 */
export async function hideFrom(actor, uuids) {
	await removeStatuses(actor, ["hidden"]);
	await addStatuses(actor, ["hidden"], { flags: { from: uuids } });
}
