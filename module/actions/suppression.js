import { flagState, flaggedMessages, postNote } from "../chat/cards.js";
import { t } from "../i18n.js";
import { drawsFire, movesThrough, zoneActive } from "../rules/suppression.js";
import { SYSTEM_ID } from "../system-id.js";
import { addStatus } from "./conditions.js";
import { characterMoved } from "./exertion.js";
import { combatantOf } from "./initiative.js";
import { answererFor } from "./stand-off.js";
import { spycraftDialog } from "../dialogs.js";

/**
 * Suppressive Fire's square (p363). The shooter clicks the square on the
 * canvas; the note the fire posts keeps it (`suppression` flag) for 1 full
 * round, and every client highlights it. When an opponent's token moves
 * into or through it, the active GM suppresses them (−4 with attacks and
 * skills until the shooter's next turn) and the shooter's player is offered
 * the final attack, made from the attack dialog with it chosen.
 */

/** Message flag holding a suppressed square (module/rules/suppression.js). */
export const ZONE_FLAG = "suppression";

/** The canvas highlight layer for suppressed squares. */
const LAYER = "spycraft-suppression";

/** Colour of a suppressed square. */
const COLOR = 0xcc3333;

/** What makes the final attack: rollAttack, handed in by registerSuppression to keep the imports one way. */
let finalAttack = null;

/** Ends the pick still waiting for a click, if any, as cancelled. */
let cancelPick = null;

/**
 * Wait for the user to click a grid space on the canvas; Escape or a right
 * click cancels. A new pick cancels one still waiting, whose listener would otherwise take the click and stop this
 * one's from hearing it.
 * @param {string} prompt Shown while waiting.
 * @returns {Promise<{i: number, j: number}|null>}
 */
export function pickSquare(prompt) {
	if (!canvas.ready || canvas.grid.isGridless) return Promise.resolve(null);
	cancelPick?.();
	ui.notifications.info(prompt);
	return new Promise((resolve) => {
		const view = canvas.app.view;
		const finish = (value) => {
			view.removeEventListener("pointerdown", onDown, true);
			document.removeEventListener("keydown", onKey, true);
			if (cancelPick === cancel) cancelPick = null;
			resolve(value);
		};
		const cancel = () => finish(null);
		cancelPick = cancel;
		const onDown = (event) => {
			event.preventDefault();
			event.stopImmediatePropagation();
			if (event.button !== 0) return finish(null);
			const point = canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY });
			const { i, j } = canvas.grid.getOffset(point);
			finish({ i, j });
		};
		const onKey = (event) => {
			if (event.key !== "Escape") return;
			event.preventDefault();
			finish(null);
		};
		view.addEventListener("pointerdown", onDown, true);
		document.addEventListener("keydown", onKey, true);
	});
}

/**
 * Whether any token on the scene covers a grid space (p363: the square must be empty).
 * @param {{i: number, j: number}} square
 * @param {object} [options]
 * @param {TokenDocument|null} [options.except] A token that doesn't count, such as the one moving.
 * @returns {boolean}
 */
export function squareOccupied(square, { except = null } = {}) {
	return canvas.scene.tokens.some((token) => token !== except && token.getOccupiedGridSpaceOffsets()
		.some((space) => space.i === square.i && space.j === square.j));
}

/**
 * Feet from a token to the centre of a grid space.
 * @param {Token} token
 * @param {{i: number, j: number}} square
 * @returns {number}
 */
export function feetTo(token, square) {
	return Math.round(canvas.grid.measurePath([token.center, canvas.grid.getCenterPoint(square)]).distance);
}

/**
 * The flag data for a newly suppressed square.
 * @param {object} input
 * @param {Actor} input.actor
 * @param {Item} input.weapon
 * @param {Token} input.token The shooter's token.
 * @param {{i: number, j: number}} input.square
 * @returns {object}
 */
export function newZone({ actor, weapon, token, square }) {
	const combatant = combatantOf(actor);
	const started = combatant?.combat?.started;
	return {
		scene: canvas.scene.id,
		square,
		token: token.id,
		actor: actor.uuid,
		weapon: weapon.id,
		combat: started ? combatant.combat.id : null,
		round: started ? combatant.combat.round : 0,
		combatant: started ? combatant.id : null,
		triggered: []
	};
}

/**
 * Where the combat stands, for zoneActive.
 * @param {object} zone
 * @returns {object|null}
 */
function nowFor(zone) {
	const combat = zone.combat ? game.combats.get(zone.combat) : null;
	if (!combat?.started) return null;
	return { id: combat.id, round: combat.round, turn: combat.turn ?? 0, shooterTurn: combat.turns.findIndex((entry) => entry.id === zone.combatant) };
}

/**
 * The suppressed squares still covered on a scene, with their notes.
 * @param {string} sceneId
 * @returns {{message: ChatMessage, zone: object}[]}
 */
function activeZones(sceneId) {
	return flaggedMessages(ZONE_FLAG)
		.map((message) => ({ message, zone: flagState(message, ZONE_FLAG) }))
		.filter(({ zone }) => zone.scene === sceneId && zoneActive(zone, nowFor(zone)));
}

/** Highlight the covered squares on this client's canvas. */
export function drawZones() {
	const layer = canvas.ready ? canvas.interface?.grid : null;
	if (!layer) return;
	layer.addHighlightLayer(LAYER);
	layer.clearHighlightLayer(LAYER);
	for (const { zone } of activeZones(canvas.scene.id)) {
		const { x, y } = canvas.grid.getTopLeftPoint(zone.square);
		layer.highlightPosition(LAYER, { x, y, color: COLOR, border: COLOR, alpha: 0.3 });
	}
}

const redraw = foundry.utils.debounce(drawZones, 50);

/**
 * The grid offsets a move passed through, from the offsets of the token's
 * top-left space at each waypoint and the direct path between them.
 * @param {TokenDocument} token
 * @param {object} movement As the moveToken hook gives it.
 * @returns {{i: number, j: number}[]}
 */
export function pathSteps(token, movement) {
	const grid = token.parent.grid;
	const points = [movement.origin, ...movement.passed.waypoints]
		.map((point) => ({ x: point.x + grid.sizeX / 2, y: point.y + grid.sizeY / 2 }));
	const steps = [];
	for (let index = 1; index < points.length; index++) {
		for (const offset of grid.getDirectPath([points[index - 1], points[index]])) {
			const last = steps.at(-1);
			if (!last || last.i !== offset.i || last.j !== offset.j) steps.push({ i: offset.i, j: offset.j });
		}
	}
	return steps.length ? steps : [grid.getOffset(points[0])];
}

/**
 * A token moved: anyone crossing a covered square draws the shooter's final
 * attack and is suppressed (p363).
 * @param {TokenDocument} token
 * @param {object} movement
 * @param {object} operation
 */
async function onMoveToken(token, movement, operation) {
	if (!characterMoved(movement, operation)) return;
	const zones = activeZones(token.parent?.id);
	if (!zones.length || !movement?.passed?.waypoints?.length) return;
	const steps = pathSteps(token, movement);
	for (const { message, zone } of zones) {
		const shooterToken = token.parent.tokens.get(zone.token);
		if (!shooterToken || !drawsFire(zone, { id: token.id, disposition: token.disposition }, { id: shooterToken.id, disposition: shooterToken.disposition })) continue;
		if (!movesThrough(steps, { width: token.width, height: token.height }, zone.square)) continue;
		const shooter = fromUuidSync(zone.actor);
		// The GM records it and suppresses the mover until the shooter's next turn.
		if (game.user === game.users.activeGM) {
			await message.update({ [`flags.${SYSTEM_ID}.${ZONE_FLAG}.triggered`]: [...zone.triggered, token.id] });
			// Until the shooter's count comes round again (p348, p358).
			if (token.actor) await addStatus(token.actor, "suppressed", { rounds: 1, prompter: shooterToken });
			await postNote(shooter ?? null, t("spycraft.attack.suppressedMove", { name: token.name, shooter: shooterToken.name }));
		}
		// The shooter's player is offered the final attack (1 shot, −4, no Aim).
		if (shooter && answererFor(shooter) === game.user && finalAttack) {
			const go = await spycraftDialog.confirm({
				window: { title: t("spycraft.attack.finalFrom.suppressiveFire") },
				content: `<p>${t("spycraft.attack.suppressedOffer", { name: token.name, weapon: shooter.items.get(zone.weapon)?.name ?? "" })}</p>`,
				rejectClose: false
			});
			if (!go) continue;
			token.object?.setTarget(true, { releaseOthers: true });
			await finalAttack(shooter, { weapon: zone.weapon, preset: { action: "finalAttack", finalFrom: "suppressiveFire", suppressed: true } });
		}
	}
}

/**
 * Called during init.
 * @param {{finalAttack: Function}} input How to make the final attack.
 */
export function registerSuppression({ finalAttack: attack }) {
	finalAttack = attack;
	Hooks.on("moveToken", onMoveToken);
	Hooks.on("canvasReady", redraw);
	for (const hook of ["createChatMessage", "updateChatMessage", "deleteChatMessage"]) {
		Hooks.on(hook, (message) => {
			if (flagState(message, ZONE_FLAG)) redraw();
		});
	}
	Hooks.on("updateCombat", redraw);
	Hooks.on("deleteCombat", redraw);
}
