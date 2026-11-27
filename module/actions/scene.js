import { postNote } from "../chat/cards.js";
import { t } from "../i18n.js";
import { SCENE_END_STATUSES } from "../rules/conditions.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { removeStatuses } from "./conditions.js";
import { endSceneContacts } from "./contacts.js";
import { endSceneDispositionUpdate } from "./disposition.js";
import { endDramaticScene } from "./dramatic.js";

/**
 * The end of a scene (p333–335): standard NPCs lose all their damage,
 * critical injuries that heal with the scene (bleeding) are gone, and scene-long
 * disposition shifts are undone. GM only.
 */

/** The clock tick in progress. Each waits for the last, so a quick run of clock changes can't roll the same thing twice. */
let clockTick = Promise.resolve();

/** What runs as the game clock moves, in the order added. */
const CLOCK_LISTENERS = [];

/**
 * The clock option (game.time.advance) naming, by uuid, those who rested through the time it moves, so nothing heals
 * them again for those hours (a comfortable vehicle's ride, p294).
 */
export const RESTED_OPTION = "spycraftRested";

/**
 * @callback ClockListener
 * @param {{inPlay: (options?: {type?: string|null}) => Actor[], elapsed: number, rested: Set<string>}} tick `inPlay`
 *   gives every actor in play on every scene (actorsInPlay), gathered once for the whole tick; `elapsed` is the seconds
 *   the clock moved; `rested` the uuids of those who rested through them (RESTED_OPTION).
 * @returns {Promise<void>}
 */

/**
 * Run a listener on the active GC's client each time the game clock moves, once every earlier tick is done.
 * Listeners run in the order they were added; one failing doesn't stop the rest.
 * @param {ClockListener} listener
 */
export function onClockTick(listener) {
	if (!CLOCK_LISTENERS.length) {
		Hooks.on("updateWorldTime", (_worldTime, delta, options) => {
			const rested = new Set([].concat(options?.[RESTED_OPTION] ?? []));
			if (game.user.isActiveGM) clockTick = clockTick.then(() => runClockTick(Number(delta) || 0, rested));
		});
	}
	CLOCK_LISTENERS.push(listener);
}

/**
 * Wait for the clock ticks already begun on this client to finish (the active GC's; elsewhere nothing is waiting).
 * @returns {Promise<void>}
 */
export const clockSettled = () => clockTick;

/**
 * One clock tick: every listener in turn, sharing one sweep of the actors in play.
 * @param {number} elapsed The seconds the clock moved.
 * @param {Set<string>} rested The uuids of those who rested through them.
 */
async function runClockTick(elapsed, rested) {
	let actors = null;
	const inPlay = ({ type = null } = {}) => {
		actors ??= actorsInPlay({ allScenes: true });
		return type ? actors.filter((actor) => actor.type === type) : actors;
	};
	for (const listener of CLOCK_LISTENERS) {
		try {
			await listener({ inPlay, elapsed, rested });
		} catch (error) {
			console.error(error);
		}
	}
}

/**
 * Every actor in play: the world's, and those of unlinked tokens, whose data
 * sits apart from the world actor's.
 * @param {object} [options]
 * @param {boolean} [options.allScenes=false] Unlinked tokens on every scene, not only the one on the canvas.
 * @param {string|null} [options.type=null] Only actors of this type; other tokens' actors aren't built at all.
 * @returns {Actor[]}
 */
export function actorsInPlay({ allScenes = false, type = null } = {}) {
	const scenes = allScenes ? game.scenes.contents : [canvas.scene].filter(Boolean);
	const wanted = (actor) => !type || actor?.type === type;
	const actors = new Set(game.actors.filter(wanted));
	for (const token of scenes.flatMap((scene) => scene.tokens.contents)) {
		if (!token.actorLink && wanted(token.baseActor) && token.actor) actors.add(token.actor);
	}
	return [...actors];
}

/**
 * The token that stands for an actor: an unlinked token's own, else its first
 * on the scene being viewed.
 * @param {Actor|null|undefined} actor
 * @returns {TokenDocument|null}
 */
export const actorToken = (actor) => actor?.token ?? actor?.getActiveTokens?.(false, true)[0] ?? null;

/**
 * A character's name as shown on the map: their token's, else the actor's.
 * @param {Actor} actor
 * @returns {string}
 */
export const shownName = (actor) => actorToken(actor)?.name ?? actor.name;

/**
 * The character this user acts with: the first token they control whose actor they own and that `accept` allows, else
 * their own character if it qualifies.
 * @param {(actor: Actor) => boolean} [accept]
 * @returns {Actor|null}
 */
export function actingActor(accept = () => true) {
	const ok = (actor) => Boolean(actor?.isOwner) && accept(actor);
	const controlled = canvas.ready ? canvas.tokens.controlled.map((token) => token.actor).find(ok) : undefined;
	return controlled ?? (ok(game.user.character) ? game.user.character : null);
}

/**
 * Add a button to the token HUD's right-hand column, once per HUD.
 * @param {HTMLElement} html The rendered HUD.
 * @param {{cls: string, icon: string, label: string, onClick: () => Promise<unknown>}} button Its class, Font Awesome
 *   icon classes, label and action.
 */
export function addHudControl(html, { cls, icon, label, onClick }) {
	const column = html?.querySelector?.(".col.right");
	if (!column || column.querySelector(`.${cls}`)) return;
	const button = document.createElement("button");
	button.type = "button";
	button.classList.add("control-icon", cls);
	button.dataset.tooltip = label;
	button.setAttribute("aria-label", label);
	button.innerHTML = `<i class="${icon}" inert></i>`;
	button.addEventListener("click", (event) => {
		event.preventDefault();
		event.stopPropagation();
		onClick().catch((error) => console.error(error));
	});
	column.append(button);
}

/**
 * The characters' tokens on the scene being viewed: agents' and NPCs', but for the GM those hidden.
 * @param {(token: TokenDocument) => boolean} [keep] Which of them to list.
 * @returns {TokenDocument[]}
 */
export const sceneCharacters = (keep = () => true) => (canvas.scene?.tokens ?? [])
	.filter((token) => ["agent", "npc"].includes(token.actor?.type) && (!token.hidden || game.user.isGM) && keep(token));

/**
 * The distance in feet, by the grid, between two tokens' centers, or a token
 * and a point (an area attack's aim).
 * @param {Token|{x: number, y: number}|null|undefined} from
 * @param {Token|{x: number, y: number}|null|undefined} to
 * @returns {number|null}
 */
export function distanceBetween(from, to) {
	if (!from || !to || !canvas.ready) return null;
	const at = (place) => place.center ?? { x: place.x, y: place.y };
	try {
		return Math.round(canvas.grid.measurePath([at(from), at(to)]).distance);
	} catch {
		return null;
	}
}

/**
 * Show a point on a scene: view the scene if it is not the one on screen, then pan to the point.
 * @param {string} sceneId
 * @param {{x: number, y: number}} point
 */
export async function panToPoint(sceneId, point) {
	const scene = game.scenes.get(sceneId);
	if (scene && canvas.scene?.id !== scene.id) await scene.view();
	return canvas.animatePan({ ...point, duration: 250 });
}

/**
 * Whether a Region holds a point, or null when it can't say.
 * @param {RegionDocument} region
 * @param {{x: number, y: number}} point
 * @param {number} [elevation=0]
 * @returns {boolean|null}
 */
export function regionHolds(region, point, elevation = 0) {
	try {
		return region.testPoint({ ...point, elevation });
	} catch {
		return null;
	}
}


/**
 * The tokens this user targets, with their actors. The first is the target
 * of an attack (all of them for a Strafe), an Aim, an Anticipate or a Diversion.
 * @returns {{token: Token, actor: Actor}[]}
 */
export function currentTargets() {
	return [...game.user.targets].filter((token) => token.actor).map((token) => ({ token, actor: token.actor }));
}

/**
 * The actor of the first token this user targets.
 * @returns {Actor|null}
 */
export const targetedActor = () => game.user.targets.first()?.actor ?? null;

/**
 * Work actors out again after something they read from elsewhere changed.
 * @param {Iterable<Actor>} actors
 */
export function rederiveActors(actors) {
	for (const actor of actors) {
		actor.reset();
		// Re-render only sheets already open; reading `actor.sheet` would build one for every actor.
		actor.render();
	}
}

/**
 * End the scene: the story's, so every Foundry scene's actors, as the
 * mission's end reaches them.
 */
export async function endScene() {
	if (!game.user.isGM) return;
	const ended = String(getSetting(SETTINGS.sceneCount) ?? 1);
	// A new scene: what feats and abilities allow once a scene may happen again.
	await setSetting(SETTINGS.sceneCount, (getSetting(SETTINGS.sceneCount) ?? 1) + 1);
	// A dramatic scene ends with the scene (p426).
	await endDramaticScene();
	let npcs = 0;
	let injuries = 0;
	const worldUpdates = [];
	const tokenUpdates = [];
	const bleeding = [];
	const actors = actorsInPlay({ allScenes: true });
	for (const actor of actors) {
		const system = actor.system;
		const update = {};
		if (actor.type === "npc" && !system.special && (system.sceneDamage || system.toughUsed)) {
			Object.assign(update, { "system.sceneDamage": 0, "system.toughUsed": 0 });
			npcs++;
		}
		// Shifts a player character or villain took instead of a disposition end with the scene (p460).
		if (system.personalShifts?.length) update["system.personalShifts"] = [];
		// So do dispositions an interrogation's Charm moved (p382).
		Object.assign(update, endSceneDispositionUpdate(actor) ?? {});
		// Fearsome, horrific and captivating's full action are owed afresh each scene (p448–450).
		const presence = system._source?.presence ?? [];
		if (presence.some((record) => record.scope === "scene")) update["system.presence"] = presence.filter((record) => record.scope !== "scene");
		const healed = (system.injuries ?? []).filter((injury) => injury.missions <= 0);
		if (healed.length) {
			update["system.injuries"] = system.injuries.filter((injury) => injury.missions > 0);
			if (healed.some((injury) => injury.key === "bleeding")) bleeding.push(actor);
			injuries += healed.length;
		}
		if (foundry.utils.isEmpty(update)) continue;
		if (actor.isToken) tokenUpdates.push(actor.update(update));
		else worldUpdates.push({ _id: actor.id, ...update });
	}
	if (worldUpdates.length) tokenUpdates.push(Actor.implementation.updateDocuments(worldUpdates));
	await Promise.all(tokenUpdates);
	await Promise.all(bleeding.map((actor) => removeStatuses(actor, ["bleeding"])));
	// Bonus dice that last the scene, or a fight in it, are gone (Adrenaline Junkie, Bait and Switch, p70, p83).
	const { expireBonusDice } = await import("./bonus-dice.js");
	await expireBonusDice(actorsInPlay({ allScenes: true, type: "agent" }), "scene");
	// Contacts out of reach for the scene come back, and people summoned but not directed withdraw (p146, p461).
	await endSceneContacts();
	// A Debt's collectors harass the agent at each scene's end (p57), and the Intel Phase is over once a scene is (p219).
	const { endSceneSubplots } = await import("./subplot-play.js");
	await endSceneSubplots();
	// A Responsibility whose scenes are over leaves the story (p402; M144).
	const { endSceneResponsibilities } = await import("./events.js");
	await endSceneResponsibilities(ended);
	// An infiltrator a Convert won over may try to break free at each scene's end (p379).
	const { endSceneConverted } = await import("./conflict-scenes.js");
	await endSceneConverted();
	// A manhunt's Prey who escaped can be found again (p388; M159).
	const { intelEffects, settleEffects } = await import("./intel.js");
	const { sceneBarsEnded } = await import("../rules/intel.js");
	if (sceneBarsEnded(intelEffects()).length !== intelEffects().length) await settleEffects((effects) => sceneBarsEnded(effects));
	const { setIntelPhase, startScriptedScene } = await import("./mission.js");
	await setIntelPhase(false);
	// The next scene may be scripted dramatic in the ledger's scene list, and starts so, free (p426, p432; M125).
	await startScriptedScene();
	// Rage, fixation and fear end with the scene (p343–344).
	const { endSceneConditions } = await import("./condition-play.js");
	const calmed = await endSceneConditions(actors);
	if (calmed.length) await postNote(null, t("spycraft.conditions.play.sceneEnds", { names: calmed.join(", ") }), { mode: "gm" });
	// So do the statuses that last a scene, such as a Cheap Shot's weakness (p357). An actor may be listed once per token.
	for (const actor of new Set(actors)) {
		const held = SCENE_END_STATUSES.filter((id) => actor.statuses?.has(id));
		if (held.length) await removeStatuses(actor, held);
	}
	await postNote(null, t("spycraft.combat.sceneEnded", { npcs, injuries }), { mode: "gm" });
	// A scene the Caliber rose in ends with a gear swap (p224).
	const { offerGearSwap } = await import("./field-picks.js");
	await offerGearSwap(ended);
}
