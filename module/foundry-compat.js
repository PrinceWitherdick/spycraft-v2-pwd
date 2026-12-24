import { SYSTEM_ID } from "./system-id.js";
import { pickRegion } from "./apps/region-picker.js";
import {
	chatModeFor, deletionKey, dueAtTurnStart, dueByTime, durationOf, fromV13Duration, fromV13Shape, lengthenedDuration, replacementKey,
	startWithIds,
	toV13Duration, toV13RegionData
} from "./rules/core-compat.js";

/**
 * Everything Foundry 13 and 14 spell differently, in one place (M211, modelled on Stonetop's
 * module/utils/foundry-compat.js). Every other file imports from here for these, and ESLint rejects the raw spellings
 * elsewhere (eslint.config.js, `coreSpellings`).
 *
 * Gate on the RUNNING GENERATION (coreGeneration), not on whether a class exists: v13 exposes `ForcedDeletion`, yet a
 * nested one passed to `Document#update` for an object-typed flag is not applied there, and the key silently survives
 * (Stonetop found it). Feature-check only for a method one core lacks (`canvas.regions.placeRegion`), and read it at call
 * time, so a test's stub works. Foundry's globals are read through `globalThis`, so the tests can stub them.
 *
 * The pure translations live in module/rules/core-compat.js.
 */

/** The running core's generation (13, 14…), or 0 when it can't be read. */
export function coreGeneration() {
	return Number(globalThis.game?.release?.generation) || 0;
}

/** Whether this is Foundry 14 or later. */
const isV14 = () => coreGeneration() >= 14;

/** The update operators v14 has (and v13 exposes but doesn't apply reliably). */
const operators = () => globalThis.foundry?.data?.operators ?? {};

/* -------------------------------------------- */
/*  A–C: deleting, replacing, reading back       */
/* -------------------------------------------- */

/**
 * The `update()` entry that deletes `path`: v14's `ForcedDeletion` (which warns on the legacy `-=` spelling), v13's
 * `-=leaf` with null.
 * @param {string} path A dotted path, e.g. "flags.spycraft-v2-pwd.draft".
 * @returns {[string, *]}
 */
export function deletionEntry(path) {
	const { ForcedDeletion } = operators();
	if (ForcedDeletion && isV14()) return [path, new ForcedDeletion()];
	return [deletionKey(path), null];
}

/**
 * `deletionEntry` as a one-key update, to pass to `update()` or spread into a bigger one.
 * @param {string} path
 * @returns {object}
 */
export const deletionUpdate = (path) => Object.fromEntries([deletionEntry(path)]);

/**
 * The `update()` entry that replaces `path` whole rather than merging into it: v14's `ForcedReplacement`, v13's
 * `==leaf`.
 * @param {string} path
 * @param {*} value
 * @returns {[string, *]}
 */
export function replacementEntry(path, value) {
	const { ForcedReplacement } = operators();
	if (ForcedReplacement?.create && isV14()) return [path, ForcedReplacement.create(value)];
	return [replacementKey(path), value];
}

/**
 * `replacementEntry` as a one-key update.
 * @param {string} path
 * @param {*} value
 * @returns {object}
 */
export const replacementUpdate = (path, value) => Object.fromEntries([replacementEntry(path, value)]);

/**
 * Whether a value is v14's deletion operator, never a value to show or keep.
 * @param {*} value
 * @returns {boolean}
 */
export function isForcedDeletion(value) {
	const { ForcedDeletion } = operators();
	return !!ForcedDeletion && value instanceof ForcedDeletion;
}

/**
 * Given an update entry, the plain path it deletes, or null for an ordinary write. Beside its maker because it has to
 * know both spellings: a reader that knew only one would take the other core's deletion for a write of null.
 * @param {string} key
 * @param {*} value
 * @returns {string|null}
 */
export function deletionTarget(key, value) {
	if (typeof key !== "string" || !key) return null;
	if (isForcedDeletion(value)) return key;
	const i = key.lastIndexOf(".");
	const leaf = key.slice(i + 1);
	// A key may be named `-=x`; only that leaf with a null is a deletion.
	if (value !== null || !leaf.startsWith("-=")) return null;
	return `${key.slice(0, i + 1)}${leaf.slice(2)}`;
}

/**
 * The plain dotted paths an update's changes touch, each core's spellings read back to the key they act on: v13's
 * `-=key` deletion and `==key` replacement (whose value flattens out under it, so the `==` can sit mid-path).
 * @param {object|null|undefined} changes Nested, dotted or both, as core hands an update hook.
 * @returns {string[]}
 */
export function changedKeys(changes) {
	const flat = flattenChanges(changes ?? {});
	return Object.entries(flat).map(([key, value]) => {
		const path = deletionTarget(key, value) ?? key;
		return path.includes("==") ? path.split(".").map((part) => (part.startsWith("==") ? part.slice(2) : part)).join(".") : path;
	});
}

/**
 * Flatten an update's changes to dotted keys, keeping v14's operators whole (flattenObject would walk into them).
 * @param {object} changes
 * @param {string} [prefix=""]
 * @returns {object}
 */
function flattenChanges(changes, prefix = "") {
	const flat = {};
	for (const [key, value] of Object.entries(changes)) {
		const path = prefix ? `${prefix}.${key}` : key;
		const plain = value && typeof value === "object" && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
		if (plain && Object.keys(value).length) Object.assign(flat, flattenChanges(value, path));
		else flat[path] = value;
	}
	return flat;
}

/**
 * Whether an update's changes delete `path`, in either core's spelling, or replace a key above it with an object
 * that leaves it out. For an update hook asking "did this write take X away?".
 * @param {object|null|undefined} changes
 * @param {string} path A dotted path.
 * @returns {boolean}
 */
export function deletedIn(changes, path) {
	const flat = flattenChanges(changes ?? {});
	return Object.entries(flat).some(([key, value]) => {
		const target = deletionTarget(key, value);
		return target !== null && (target === path || path.startsWith(`${target}.`));
	});
}

/**
 * Whether an update's changes reach `path` at all: write it, delete it, or write or delete a key above or below it.
 * @param {object|null|undefined} changes
 * @param {string} path
 * @returns {boolean}
 */
export function touches(changes, path) {
	return changedKeys(changes).some((key) => key === path || key.startsWith(`${path}.`) || path.startsWith(`${key}.`));
}

/* -------------------------------------------- */
/*  D: deep equality                             */
/* -------------------------------------------- */

/**
 * Whether two values are deeply equal: v14's `foundry.utils.equals`, v13's `objectsEqual`, which compares only
 * objects (anything else by ===), so each value is wrapped as one.
 * @param {*} a
 * @param {*} b
 * @returns {boolean}
 */
export function deepEquals(a, b) {
	const utils = globalThis.foundry?.utils ?? {};
	if (isV14() && typeof utils.equals === "function") return utils.equals(a, b);
	return utils.objectsEqual({ value: a }, { value: b });
}

/* -------------------------------------------- */
/*  E: who sent a query                          */
/* -------------------------------------------- */

/**
 * Who asked, for a query a client sends another. v14 names the asker in the handler's context; v13 hands it only
 * `{timeout}`, so the id the sender put in the data (askerData) is read instead. That id is the sender's own word, so
 * it is never taken for a GM's: a player claiming to be one would be handed a GM's authority. `allowGm` takes a
 * claimed GM all the same, only for an ask a person still answers yes or no before anything happens, or one that
 * only shows something on the receiving client (a teammate's conflict pick, F-055).
 * @param {object} data The query's data, carrying `userId` from askerData.
 * @param {{user?: User}} [context] Core's context.
 * @param {object} [users=game.users]
 * @param {{allowGm?: boolean}} [options]
 * @returns {User|null}
 */
export function queryAsker(data, context = {}, users = globalThis.game?.users, { allowGm = false } = {}) {
	if (context?.user) return context.user;
	const claimed = typeof data?.userId === "string" ? users?.get?.(data.userId) : null;
	return claimed && (allowGm || !claimed.isGM) ? claimed : null;
}

/**
 * Whether the active GM's client answers this client's asks as nobody's: a GC other than the active GM on Foundry 13,
 * whose claimed id is never believed for a GM's (queryAsker). Such a GC is told so before asking (F-324). Never on v14,
 * which names the asker.
 * @returns {boolean}
 */
export function askerUnheard() {
	const { game } = globalThis;
	if (isV14() || !game?.user?.isGM) return false;
	const active = game.users?.activeGM;
	return Boolean(active) && active.id !== game.user.id;
}

/**
 * A query handler that is told who asked on both cores: its context's `user` from queryAsker.
 * @param {(data: object, context: object) => unknown} handler
 * @returns {(data: object, context: object) => unknown}
 */
export function withAsker(handler) {
	const wrapped = (data, context = {}) => handler(data, { ...context, user: queryAsker(data, context) });
	wrapped.withAsker = true;
	return wrapped;
}

/**
 * A query's data with the sender's user id, which v13's handlers read to know who asked (queryAsker).
 * @param {object} data
 * @returns {object}
 */
export const askerData = (data) => ({ ...data, userId: globalThis.game?.user?.id ?? null });

/* -------------------------------------------- */
/*  F: chat modes                                */
/* -------------------------------------------- */

/**
 * A chat mode in the running core's spelling: the code names v14's (`public`, `gm`, `blind`, `self`).
 * @param {string|null|undefined} mode Either core's name.
 * @returns {string|null|undefined}
 */
export const chatMode = (mode) => chatModeFor(mode, coreGeneration());

/**
 * A chat mode in v14's spelling, the one the code names, whichever core named it.
 * @param {string|null|undefined} mode
 * @returns {string|null|undefined}
 */
export const codeChatMode = (mode) => chatModeFor(mode, 14);

/**
 * This client's chat mode, in its own core's spelling: v14's `core.messageMode` (which still answers `core.rollMode`,
 * with a warning on every read), v13's `core.rollMode`. Null when it can't be read.
 * @returns {string|null}
 */
export function currentChatMode() {
	try {
		return globalThis.game?.settings?.get?.("core", isV14() ? "messageMode" : "rollMode") ?? null;
	} catch {
		return null;
	}
}

/**
 * Whether this client's chat posts for everyone. Anything unreadable is not public: a whispered roll kept whispered is
 * the safe mistake.
 * @returns {boolean}
 */
export const chatModeIsPublic = () => currentChatMode() === chatMode("public");

/**
 * Set a message's whisper and blind fields for a chat mode: v14's `applyMode`, v13's `applyRollMode`, the mode
 * translated to the running core's names.
 * @param {object} data Message data, changed in place.
 * @param {string} [mode] Either core's name; this client's own mode when none.
 * @returns {object} The data.
 */
export function applyChatMode(data, mode = currentChatMode()) {
	const Message = globalThis.ChatMessage?.implementation ?? globalThis.ChatMessage;
	const name = chatMode(mode ?? currentChatMode());
	if (isV14()) Message.applyMode(data, name);
	else Message.applyRollMode(data, name);
	return data;
}

/**
 * `Roll#toMessage`'s options for a chat mode: v14 reads `messageMode` (and warns on the legacy key), v13 `rollMode`.
 * @param {string|null|undefined} mode Either core's name; no option when none.
 * @returns {object}
 */
export function rollMessageOptions(mode) {
	if (mode == null) return {};
	return isV14() ? { messageMode: chatMode(mode) } : { rollMode: chatMode(mode) };
}

/**
 * The chat mode a core's roll options name (Combat#rollInitiative's `messageMode` on v14, `messageOptions.rollMode` on
 * v13), in the code's spelling, or undefined.
 * @param {{messageMode?: string, messageOptions?: {rollMode?: string, messageMode?: string}}} options
 * @returns {string|undefined}
 */
export const optionsChatMode = ({ messageMode, messageOptions } = {}) => codeChatMode(messageMode ?? messageOptions?.messageMode ?? messageOptions?.rollMode) ?? undefined;

/* -------------------------------------------- */
/*  G: context menus                             */
/* -------------------------------------------- */

/**
 * One context-menu entry both cores read: v14 reads `label`/`visible`/`onClick(event, target)` and warns about the v13
 * names unless the new ones are beside them; v13 reads only `name`/`condition`/`callback(target)`. The icon goes in as
 * a whole `<i>`, which v13 inserts as HTML and v14 parses the same way.
 * @param {object} entry
 * @param {string} entry.label An i18n key.
 * @param {string} entry.icon Font Awesome classes, or a whole `<i>` element.
 * @param {(target: HTMLElement) => boolean} [entry.visible]
 * @param {(target: HTMLElement) => unknown} entry.run
 * @returns {object}
 */
export function contextMenuEntry({ label, icon, visible = () => true, run }) {
	const shown = (target) => !!visible(elementOf(target));
	return {
		label,
		name: label,
		icon: String(icon ?? "").startsWith("<") ? icon : `<i class="${icon}"></i>`,
		visible: shown,
		condition: shown,
		onClick: (_event, target) => run(elementOf(target)),
		callback: (target) => run(elementOf(target))
	};
}

/** A menu's target as an element, whether a core handed it bare or in jQuery. */
const elementOf = (target) => (target && !(target instanceof (globalThis.HTMLElement ?? Object)) && target[0] ? target[0] : target);

/* -------------------------------------------- */
/*  H–I: Active Effect durations                 */
/* -------------------------------------------- */

/** The ActiveEffect class this world uses. */
const effectClass = () => globalThis.foundry?.documents?.ActiveEffect?.implementation ?? globalThis.CONFIG?.ActiveEffect?.documentClass;

/**
 * The combatant an Actor, token or uuid stands as in a fight, or null: core's lookups, a synthetic actor by its token.
 * @param {Combat} combat
 * @param {Actor|TokenDocument|Token|string|null} who
 * @returns {Combatant|null}
 */
function combatantIn(combat, who) {
	if (!combat || !who) return null;
	let doc = who;
	if (typeof who === "string") {
		try {
			doc = globalThis.fromUuidSync?.(who, { strict: false }) ?? null;
		} catch {
			doc = null;
		}
	}
	if (!doc) return null;
	if (doc.document) doc = doc.document;
	if (doc.documentName === "Combatant") return combat.combatants.get(doc.id) ?? null;
	if (doc.documentName === "Token") return combat.getCombatantsByToken(doc)[0] ?? null;
	if (doc.documentName === "Actor") return combat.getCombatantsByActor(doc)[0] ?? null;
	return null;
}

/**
 * When an effect starts, in v14's shape, as the running fight sees it now: the combatant acting, or none outside a
 * fight. What v14's `ActiveEffect.getEffectStart()` gives; on v13, the same fields worked out here.
 * @returns {{time: number, combat: string|null, combatant: string|null, initiative: number|null, round: number|null, turn: number|null}}
 */
export function currentStart() {
	const Effect = effectClass();
	if (isV14() && typeof Effect?.getEffectStart === "function") return startWithIds(Effect.getEffectStart());
	const time = Number(globalThis.game?.time?.worldTime) || 0;
	const combat = globalThis.game?.combat;
	if (!combat?.started) return { time, combat: null, combatant: null, initiative: null, round: null, turn: null };
	const combatant = combat.combatant ?? null;
	return { time, combat: combat.id, combatant: combatant?.id ?? null, initiative: combatant?.initiative ?? null, round: combat.round ?? null, turn: combat.turn ?? null };
}

/**
 * When an effect a character's action brought starts (p348, "Full-Round Effects"): from the start of the PROMPTING
 * character's Initiative Count this round, so in a started fight where that character has a combatant, its combatant,
 * count and turn index this round. With no prompter, or one not in the fight, currentStart.
 * @param {Actor|TokenDocument|Token|string|null} prompter
 * @returns {object}
 */
export function promptedStart(prompter) {
	const combat = globalThis.game?.combat;
	const combatant = combat?.started ? combatantIn(combat, prompter) : null;
	if (!combatant) return currentStart();
	const turn = (combat.turns ?? []).findIndex((entry) => entry.id === combatant.id);
	return {
		time: Number(globalThis.game?.time?.worldTime) || 0,
		combat: combat.id,
		combatant: combatant.id,
		initiative: combatant.initiative ?? null,
		round: combat.round ?? null,
		turn: turn >= 0 ? turn : null
	};
}

/**
 * The fields that time an effect, for a create or an update, in the running core's shape: v14's `duration` and `start`;
 * v13's `duration` holding its start, with the whole start (v13 has no field for the combatant) in
 * `flags.<id>.start`.
 *
 * `prompter` is whoever's action brought the effect (p348): its length runs to the start of that character's count. On
 * v14 without a prompter and with `start: false` (a create, whose start core fills in), only `duration` is given, so
 * v14's output is what it was before M211.
 * @param {number|null} value
 * @param {string} [units="rounds"]
 * @param {object} [options]
 * @param {Actor|TokenDocument|Token|string|null} [options.prompter]
 * @param {boolean} [options.start=true] Whether to give the start when there's no prompter.
 * @param {object|null} [options.flags] The system's own flags for the effect, given with v13's start.
 * @returns {object}
 */
export function effectTiming(value, units = "rounds", { prompter = null, start = true, flags = null } = {}) {
	const duration = durationOf(value, units);
	const withFlags = (timing, own) => (own && Object.keys(own).length ? { ...timing, flags: { [SYSTEM_ID]: own } } : timing);
	if (isV14()) {
		if (prompter) return withFlags({ duration, start: promptedStart(prompter) }, flags);
		return withFlags(start ? { duration, start: currentStart() } : { duration }, flags);
	}
	const begin = prompter ? promptedStart(prompter) : currentStart();
	return withFlags({ duration: toV13Duration(duration, begin) }, { start: begin, ...flags });
}

/**
 * When an effect started, in v14's shape: v14's `start`; v13's flag (effectTiming), else its duration's start fields.
 * @param {ActiveEffect} effect
 * @returns {object|null}
 */
export function effectStart(effect) {
	if (!effect) return null;
	// v14's start holds the fight and combatant as documents; every caller compares ids (F-172).
	if (isV14()) return startWithIds(effect.start);
	const flagged = effect.flags?.[SYSTEM_ID]?.start;
	if (flagged) return startWithIds(flagged);
	const d = effect._source?.duration ?? effect.duration ?? {};
	if (d.startTime == null && d.combat == null) return null;
	return { time: d.startTime ?? null, combat: d.combat ?? null, combatant: null, initiative: null, round: d.startRound ?? null, turn: d.startTurn ?? null };
}

/**
 * The length an effect was given, `{value, units}`, as it was set (5 rounds stays 5 rounds). effectDuration's is what
 * core shows: v14 reframes a rounds effect outside a fight as seconds (30 s for 5 rounds, the round being 6 s).
 * @param {ActiveEffect} effect
 * @returns {{value: number|null, units: string}}
 */
export function effectLength(effect) {
	if (isV14()) {
		const { value = null, units = "seconds" } = effect?._source?.duration ?? effect?.duration ?? {};
		return { value, units };
	}
	const { value, units } = fromV13Duration(effect?._source?.duration ?? effect?.duration ?? {});
	return { value, units };
}

/**
 * The update that makes a timed effect some rounds longer, in the running core's shape, its start left where it was:
 * an interrupted Concentration check's lost round (p103). Empty for an effect with no end.
 * @param {ActiveEffect} effect
 * @param {number} rounds
 * @returns {object}
 */
export function effectLengthened(effect, rounds) {
	const longer = lengthenedDuration(effectLength(effect), rounds, Number(globalThis.CONFIG?.time?.roundTime) || 0);
	if (!longer) return {};
	const duration = durationOf(longer.value, longer.units);
	return { duration: isV14() ? duration : toV13Duration(duration, effectStart(effect)) };
}

/**
 * An effect's duration in v14's shape, with what's left: `{value, units, expiry, remaining, secondsRemaining}`. Outside a
 * fight v14 gives a rounds effect in seconds, its rounds times CONFIG.time.roundTime (effectLength has the rounds).
 * @param {ActiveEffect} effect
 * @returns {object}
 */
export function effectDuration(effect) {
	if (isV14()) return effect?.duration ?? {};
	const source = effect?._source?.duration ?? effect?.duration ?? {};
	const start = effectStart(effect);
	const combat = start?.combat ? globalThis.game?.combats?.get?.(start.combat) : null;
	return fromV13Duration(source, {
		start,
		worldTime: Number(globalThis.game?.time?.worldTime) || 0,
		roundTime: Number(globalThis.CONFIG?.time?.roundTime) || 0,
		combat: combat?.started ? { id: combat.id, round: combat.round } : null
	});
}

/**
 * Whether an effect lasts a set time. v14's `isTemporary`; v13 calls any effect with a status temporary, so there it is
 * whether it has a finite duration.
 * @param {ActiveEffect} effect
 * @returns {boolean}
 */
export function isTimed(effect) {
	if (!effect) return false;
	if (isV14()) return Boolean(effect.isTemporary);
	const d = effect._source?.duration ?? effect.duration ?? {};
	return Number(d.seconds) > 0 || Number(d.rounds) > 0 || Number(d.turns) > 0;
}

/** Whether core expires timed effects itself (v14's ActiveEffect registry); v13 expires none (effect-expiry.js). */
export const hasCoreExpiry = () => isV14();

/**
 * v14's registry of timed effects, or null on a core without one.
 * @returns {Set<ActiveEffect>|null}
 */
export const effectRegistry = () => (hasCoreExpiry() ? globalThis.foundry?.documents?.ActiveEffect?.registry ?? null : null);

/**
 * Whether an effect runs out as a combatant starts its turn, or by the clock, in the code's terms (p348). For v13's
 * expiry; v14 decides this itself.
 * @param {ActiveEffect} effect
 * @param {object} turn
 * @param {string|null} turn.combatId The fight whose turn starts, or null outside one.
 * @param {number|null} turn.round
 * @param {string|null} turn.combatantId Whose turn starts.
 * @param {string|null} [turn.bearerId] The effect's bearer's combatant in that fight, for a start that names none.
 * @returns {boolean}
 */
export function effectDue(effect, { combatId = null, round = null, combatantId = null, bearerId = null } = {}) {
	if (!isTimed(effect)) return false;
	const duration = effectDuration(effect);
	const start = effectStart(effect) ?? {};
	const worldTime = Number(globalThis.game?.time?.worldTime) || 0;
	const roundTime = Number(globalThis.CONFIG?.time?.roundTime) || 0;
	const inFight = combatId && start.combat === combatId && duration.units === "rounds";
	if (!inFight) return dueByTime({ ...duration, start }, worldTime, roundTime);
	const counted = start.combatant ? start : { ...start, combatant: bearerId };
	return combatantId !== null && dueAtTurnStart({ value: duration.value, start: counted }, { round, combatantId });
}

/* -------------------------------------------- */
/*  J–K: Regions                                 */
/* -------------------------------------------- */

/**
 * Region data (or an update holding `shapes`) for the running core: v14's as given; v13's with each polygon's origin
 * kept in the system's flags and no `displayMeasurements`, which v13 hasn't got.
 * @param {object} data v14-shaped.
 * @returns {object}
 */
export const regionData = (data) => (isV14() ? data : toV13RegionData(data, SYSTEM_ID));

/**
 * Region data with core's on-map measurements shown or not, a field v14 has and v13 hasn't. The data stays in v14's
 * shape, as every caller builds it; regionData drops the field on Foundry 13 when the Region is written.
 * @param {object} data
 * @param {boolean} show
 * @returns {object}
 */
export const measured = (data, show) => ({ ...data, displayMeasurements: show });

/**
 * A Region's shape as v14 holds it: on v13, a polygon's origin merged back from the flags.
 * @param {RegionDocument|object} region
 * @param {number} [index=0]
 * @returns {object|undefined}
 */
export function regionShape(region, index = 0) {
	const shape = region?.shapes?.[index];
	if (isV14() || !shape) return shape;
	return fromV13Shape(shape, region.flags?.[SYSTEM_ID], index);
}

/**
 * Let the user put a Region down on the map without creating it: v14's `canvas.regions.placeRegion` when the core has
 * it, else the system's own picker (module/apps/region-picker.js). Read at call time, so a test's stub is used.
 * @param {object} data v14-shaped Region data.
 * @param {{onMove?: Function, create?: boolean, allowRotation?: boolean}} [options]
 * @returns {Promise<{shapes: object[]}|null>}
 */
export async function placeRegion(data, options = {}) {
	const layer = globalThis.canvas?.regions;
	if (typeof layer?.placeRegion === "function") return layer.placeRegion(data, options);
	return pickRegion(data, options);
}

/* -------------------------------------------- */
/*  L: status effects by id                      */
/* -------------------------------------------- */

/**
 * The CONFIG.statusEffects entry with an id, or null (F-322). v14's list is a Proxy that also answers to an id; v13's is
 * a plain array, where `CONFIG.statusEffects[id]` is always undefined, so the entry is found by its id on both.
 * @param {string} id
 * @returns {object|null}
 */
export function statusConfig(id) {
	const list = globalThis.CONFIG?.statusEffects;
	if (!id || !list) return null;
	return Array.prototype.find.call(list, (entry) => entry?.id === id) ?? null;
}
