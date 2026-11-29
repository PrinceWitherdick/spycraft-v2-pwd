import { SETTINGS, getSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import {
	CHARGE_MARKER, CONDITION_LOOKS, GROUND_CRACK, HEALING_LOOK, VEHICLE_LOOKS, chargeBlinks, shownConditions, vehicleChange
} from "../rules/effect-catalogue.js";
import { effectsReady, endNamed, mark, persistAt, persistOn, playAt, playingNames } from "./effects.js";
import { actorToken } from "./scene.js";

/**
 * Everything else that animates (M162), through the system's own Sequencer layer (module/actions/effects.js), so it
 * plays with Automated Animations or without: healing on a patient, a condition on a token while it lasts (a stun's
 * stars, a fire's flames), a vehicle's hits and its wreck's smoke, a set charge's countdown, and the ground cracking
 * under a fall or a broken piece of scenery. What plays is data in module/rules/effect-catalogue.js.
 *
 * One-off effects play from the client that made the change, and Sequencer shows them to everyone. What lasts is the
 * active GM's: persisted on the scene and named, started and ended as the condition, the wreck or the charge changes,
 * and put right again whenever a scene is drawn or a fight ends.
 */

/** Starts the name of every lasting effect here; what it's for and the token's or card's id follow. */
const PREFIX = `${SYSTEM_ID}-last-`;

/** The charge card's flag (module/actions/explosives.js FLAG). */
const CHARGE_FLAG = "charge";

/** The update option carrying a vehicle's failed saves and state before the update, on the client making it. */
const VEHICLE_BEFORE = `${SYSTEM_ID}VehicleBefore`;

/** The lasting effects being started now, so two hooks at once don't start one twice. */
const starting = new Set();

/** How long a lasting effect just started is held as starting, in ms, should Sequencer not list it yet. */
const HOLD_MS = 2000;

/** The latest hold on each name, so an older one's end doesn't let a newer one go. */
const holds = new Map();

/**
 * Hold a name as starting for a while, unless a scene drawn again has let it go and it's been started since.
 * @param {string} name
 */
function holdStarting(name) {
	starting.add(name);
	const held = Symbol(name);
	holds.set(name, held);
	setTimeout(() => {
		if (holds.get(name) !== held) return;
		holds.delete(name);
		starting.delete(name);
	}, HOLD_MS);
}

/**
 * Start a lasting effect once. Sequencer may list a persisted effect only a moment after it's played, so a name not
 * listed yet stays held a while (HOLD_MS), and a sync close behind doesn't start a second.
 * @param {string} name
 * @param {() => Promise<void>} start
 */
async function startOnce(name, start) {
	if (starting.has(name) || playingNames().has(name)) return;
	starting.add(name);
	try {
		await start();
	} finally {
		if (playingNames().has(name)) starting.delete(name);
		else holdStarting(name);
	}
}

/** @returns {boolean} Whether this client keeps the lasting effects: the active GM's, with Sequencer and a JB2A. */
const keeps = () => game.users.activeGM === game.user && effectsReady();

/**
 * The token on this scene that stands for an actor.
 * @param {Actor|null|undefined} actor
 * @returns {Token|null}
 */
const tokenOf = (actor) => actorToken(actor)?.object ?? null;

/** @returns {Token[]} The tokens on this scene. */
const sceneTokens = () => (canvas?.ready ? canvas.tokens?.placeables ?? [] : []);

/**
 * @param {string} what "cond-<status>", "wreck" or "charge".
 * @param {string} id A token's or a card's id.
 */
const lastingName = (what, id) => `${PREFIX}${what}-${id}`;

/* -------------------------------------------- */
/*  One-off effects                              */
/* -------------------------------------------- */

/**
 * A patient healed (First Aid, p144; a medkit, a gadget, a strike that heals): a glow on their token.
 * @param {Actor} actor
 */
export function animateHealing(actor) {
	const token = tokenOf(actor);
	if (token && effectsReady()) void mark(token, HEALING_LOOK.path, HEALING_LOOK.scale);
}

/**
 * The ground cracks under a character's fall (p338) or beside one who broke scenery (p118, p226).
 * @param {Actor} actor
 */
export function animateGroundCrack(actor) {
	const token = tokenOf(actor);
	if (token?.center && effectsReady()) void playAt(token.center, GROUND_CRACK);
}

/* -------------------------------------------- */
/*  What lasts                                   */
/* -------------------------------------------- */

/**
 * Bring a token's lasting effects in line with what it is now: each condition it holds (CONDITION_LOOKS), and a
 * destroyed vehicle's smoke. Those it no longer has end.
 * @param {Token} token
 * @param {Set<string>} [playing]
 * @returns {Promise<void>}
 */
async function syncToken(token, playing = playingNames()) {
	const actor = token.actor;
	const conditions = getSetting(SETTINGS.conditionEffects) && actor ? shownConditions(actor.statuses) : [];
	for (const key of Object.keys(CONDITION_LOOKS)) {
		const name = lastingName(`cond-${key}`, token.id);
		const wanted = conditions.includes(key);
		if (wanted && !playing.has(name)) await startOnce(name, () => persistOn(token, CONDITION_LOOKS[key], name));
		else if (!wanted && playing.has(name)) await endNamed(name);
	}
	const wreck = lastingName("wreck", token.id);
	const wrecked = actor?.type === "vehicle" && actor.system.state === "destroyed" && getSetting(SETTINGS.lingeringEffects);
	if (wrecked && !playing.has(wreck)) await startOnce(wreck, () => persistOn(token, VEHICLE_LOOKS.wreck, wreck));
	else if (!wrecked && playing.has(wreck)) await endNamed(wreck);
}

/**
 * The users who may see a charge: the GMs and whoever owns the character who set it (its card goes to them, p314).
 * @param {object} state
 * @returns {string[]}
 */
function chargeViewers(state) {
	const setter = state.actor ? globalThis.fromUuidSync(state.actor) : null;
	return game.users.filter((user) => user.isGM || setter?.testUserPermission?.(user, "OWNER")).map((user) => user.id);
}

/**
 * Bring a charge card's blinking light in line with it: on while it counts down on this scene (chargeBlinks), off
 * once it's gone off, been disarmed or its card deleted.
 * @param {ChatMessage} message
 * @param {Set<string>} playing
 * @param {boolean} [deleted=false]
 */
async function syncCharge(message, playing, deleted = false) {
	const state = message.flags?.[SYSTEM_ID]?.[CHARGE_FLAG];
	if (!state) return;
	const name = lastingName("charge", message.id);
	const wanted = !deleted && chargeBlinks(state, canvas?.scene?.id) && getSetting(SETTINGS.effectMarks);
	if (wanted && !playing.has(name) && !starting.has(name)) {
		// Not awaited: it plays until it's ended (effects.js persistAt). Held a moment, so two hooks at once start one.
		holdStarting(name);
		void persistAt(state.point, CHARGE_MARKER, name, chargeViewers(state));
	}
	else if (!wanted && playing.has(name)) await endNamed(name);
}

/**
 * Put every lasting effect on this scene right: each token's, each charge's, and end any whose token or card is gone.
 * @returns {Promise<void>}
 */
export async function refreshTableEffects() {
	if (!canvas?.ready || !keeps()) return;
	// A scene drawn again took with it what was starting a moment ago, so it may start again.
	starting.clear();
	holds.clear();
	try {
		const playing = playingNames();
		const tokens = new Set(sceneTokens().map((token) => token.id));
		for (const name of playing) {
			if (!name.startsWith(PREFIX)) continue;
			const id = name.slice(name.lastIndexOf("-") + 1);
			if (name.startsWith(`${PREFIX}charge-`) ? !game.messages.get(id) : !tokens.has(id)) await endNamed(name);
		}
		for (const token of sceneTokens()) await syncToken(token, playing);
		for (const message of game.messages) await syncCharge(message, playing);
	} catch (error) {
		console.error(`${SYSTEM_ID} | Couldn't refresh the lasting effects`, error);
	}
}

/**
 * Bring an actor's tokens on this scene in line with it, on the active GM's client.
 * @param {Actor|null|undefined} actor
 */
function syncActor(actor) {
	if (!actor || !keeps() || !canvas?.ready) return;
	// A status comes as several effect changes in a row, and the actor's statuses are read only once they settle, so a
	// passing moment without one doesn't end its effect.
	clearTimeout(pendingSync.get(actor));
	pendingSync.set(actor, setTimeout(() => {
		pendingSync.delete(actor);
		const tokens = sceneTokens().filter((token) => token.actor === actor || token.actor?.id === actor.id);
		const playing = playingNames();
		for (const token of tokens) void syncToken(token, playing).catch((error) => console.error(error));
	}, SYNC_DELAY));
}

/** Ms an actor's changes settle for before its tokens' effects are brought in line. */
const SYNC_DELAY = 150;

/** The syncs waiting, by actor. */
const pendingSync = new Map();

/** Called during init. */
export function registerTableEffects() {
	// A condition starts or ends: an effect made, deleted or changed on an actor (statuses are effects, p335).
	for (const hook of ["createActiveEffect", "deleteActiveEffect", "updateActiveEffect"]) {
		Hooks.on(hook, (effect) => syncActor(effect.parent instanceof Actor ? effect.parent : effect.parent?.parent));
	}
	Hooks.on("createToken", (token) => syncActor(token.actor));
	Hooks.on("deleteToken", (token) => {
		if (!keeps()) return;
		for (const name of playingNames()) if (name.startsWith(PREFIX) && name.endsWith(`-${token.id}`)) void endNamed(name);
	});
	Hooks.on("canvasReady", () => void refreshTableEffects());
	// A fight's end clears the conditions that lasted rounds; put the tokens right once it's gone.
	Hooks.on("deleteCombat", () => void refreshTableEffects());

	// A vehicle hit or wrecked: kept before the update on the client making it, played after it by that client.
	Hooks.on("preUpdateActor", (actor, _changes, options) => {
		if (actor.type !== "vehicle") return;
		options[VEHICLE_BEFORE] = { failedSaves: actor.system.failedSaves ?? 0, state: actor.system.state };
	});
	Hooks.on("updateActor", (actor, _changes, options, userId) => {
		if (actor.type !== "vehicle") return;
		syncActor(actor);
		const before = options[VEHICLE_BEFORE];
		if (!before || userId !== game.user.id || !effectsReady()) return;
		const change = vehicleChange(before, { failedSaves: actor.system.failedSaves ?? 0, state: actor.system.state });
		const token = tokenOf(actor);
		if (!token) return;
		if (change.destroyed) void mark(token, VEHICLE_LOOKS.destroyed.path, VEHICLE_LOOKS.destroyed.scale);
		else if (change.hit) void mark(token, VEHICLE_LOOKS.hit.path, VEHICLE_LOOKS.hit.scale);
	});

	// A set charge's card: its light blinks while it counts down.
	const onCharge = (deleted) => (message) => {
		if (!keeps() || !message.flags?.[SYSTEM_ID]?.[CHARGE_FLAG]) return;
		void syncCharge(message, playingNames(), deleted).catch((error) => console.error(error));
	};
	Hooks.on("createChatMessage", onCharge(false));
	Hooks.on("updateChatMessage", onCharge(false));
	Hooks.on("deleteChatMessage", onCharge(true));
}
