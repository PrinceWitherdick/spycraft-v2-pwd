import { postNote } from "../chat/cards.js";
import { t } from "../i18n.js";
import { onceAtATime } from "../queries.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { removeStatuses } from "./conditions.js";
import { endSceneDispositionUpdate } from "./disposition.js";
import { endDramaticScene } from "./dramatic.js";
import { SCENE_END_ORDER, runMissionSteps } from "./mission-steps.js";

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
 * The token placed on the canvas that stands for an actor.
 * @param {Actor|null|undefined} actor
 * @returns {Token|null} None when it's on another scene.
 */
export const placedToken = (actor) => actorToken(actor)?.object ?? null;

/**
 * The UUID of the character a deleted token takes off its scene, or null when another of a linked actor's tokens is
 * still there. A token that wasn't linked takes its actor with it, so the UUID may no longer resolve.
 * @param {TokenDocument} token
 * @returns {string|null}
 */
export function goneActorUuid(token) {
	if (!token.actorLink) return token.actor?.uuid ?? `${token.uuid}.Actor.${token.actorId}`;
	return token.parent?.tokens.some((other) => other.id !== token.id && other.actorId === token.actorId) ? null : `Actor.${token.actorId}`;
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
 * Where a token's centre is, by its document: where it stands, not where the map has drawn it so far. A token just
 * moved is still sliding there, and its placeable's centre lags behind (F-121).
 * @param {Token|TokenDocument|{x: number, y: number, center?: {x: number, y: number}}} place
 * @returns {{x: number, y: number}}
 */
function centreOf(place) {
	const doc = [place.document, place].find((entry) => entry?.documentName === "Token") ?? null;
	const size = doc?.parent?.grid?.size;
	// The source's, which a move sets at once; on Foundry 14 the document's own x and y follow the slide.
	const source = doc?._source;
	if (size) return { x: source.x + ((source.width ?? 1) * size) / 2, y: source.y + ((source.height ?? 1) * size) / 2 };
	return place.center ?? { x: place.x, y: place.y };
}

/**
 * Put tokens in a combat.
 * @param {Combat} combat
 * @param {TokenDocument[]} tokens
 * @returns {Promise<Combatant[]>}
 */
export const enlist = (combat, tokens) => combat.createEmbeddedDocuments("Combatant", tokens
	.map((token) => ({ tokenId: token.id, sceneId: token.parent.id, actorId: token.actorId, hidden: token.hidden })));

/**
 * The distance in feet, by the grid, between two tokens' centers, or a token
 * and a point (an area attack's aim).
 * @param {Token|TokenDocument|{x: number, y: number}|null|undefined} from
 * @param {Token|TokenDocument|{x: number, y: number}|null|undefined} to
 * @returns {number|null}
 */
export function distanceBetween(from, to) {
	if (!from || !to || !canvas.ready) return null;
	const at = centreOf;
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
 * Let go of every token this user targets. A fight's end does it (module/actions/wrap-up.js): checks, conflicts and
 * abilities read the target long after, and one left from the fight would aim them at whoever was shot last.
 */
export function releaseTargets() {
	for (const token of [...game.user.targets]) token.setTarget(false, { releaseOthers: false });
}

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

/** End Scene, one at a time. */
const ending = onceAtATime();

/**
 * End the scene: the story's, so every Foundry scene's actors, as the
 * mission's end reaches them.
 */
export const endScene = () => ending("scene", runSceneEnd);

/** endScene, once a second press while it's under way is turned away. */
async function runSceneEnd() {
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
	// One at a time: an unlinked token's actor shares its world actor's effects, so both may be listed, and side by side
	// both would delete the one effect. In turn, the second finds it gone.
	for (const actor of new Set(bleeding)) {
		if (actor.statuses?.has("bleeding")) await removeStatuses(actor, ["bleeding"]);
	}
	// Then what each feature registered (module/actions/mission-steps.js), with the GC's note between.
	const context = { actors, ended };
	await runMissionSteps("scene", context, { to: SCENE_END_ORDER.report });
	await postNote(null, t("spycraft.combat.sceneEnded", { npcs, injuries }), { mode: "gm" });
	await runMissionSteps("scene", context, { from: SCENE_END_ORDER.report });
}
