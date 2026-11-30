import { signed, t } from "../i18n.js";
import { bestRow, lineBetween, midpoint, placeReadout, readoutRow } from "../rules/targeting.js";
import { safeSetting } from "../settings.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { attackerBlock, estimateTargets } from "./attack-estimate.js";
import { actorToken, currentTargets } from "./scene.js";
import { attackerFacts, readoutActions } from "./target-actions.js";

/**
 * The targeting readout: on this user's canvas only, a line from their token
 * to each token they target, with the distance, and beside the target what a
 * Standard Attack with each carried weapon would need to hit it
 * (module/actions/attack-estimate.js), with the special attacks that can be
 * made on it as buttons (module/actions/target-actions.js, M197). The lines are
 * drawn on the controls layer; the labels are HTML in the HUD's measurement
 * layer, as core's ruler places its own, so they follow the canvas as it pans
 * and zooms.
 */

/** Client setting: show the readout. */
const TARGET_READOUT = "targetReadout";

/** World setting: players' readouts show the target's DC, the roll needed and the chance. The GC's always do. */
const TARGET_READOUT_DEFENSE = "targetReadoutDefense";

/** Canvas pixels between a target and its readout. */
const GAP = 12;

/** The line's outline. */
const OUTLINE = 0x000000;

/**
 * @typedef {object} TargetEntry
 * @property {Token} token
 * @property {number|null} distance
 * @property {object[]} rows   readoutRow()s.
 * @property {number} best     bestRow().
 * @property {object[]} actions readoutActions().
 * @property {HTMLElement|null} chip    The distance label.
 * @property {HTMLElement|null} readout
 * @property {{width: number, height: number}|null} size The readout's, unscaled; it changes only when rebuilt.
 */

/** @type {{container: PIXI.Container, lines: Map<string, PIXI.Graphics>}|null} */
let overlay = null;
/** @type {HTMLElement|null} */
let root = null;
/** @type {Token|null} */
let attacker = null;
/** @type {TargetEntry[]} */
let entries = [];
/** Bumped by each rebuild, so a slower one that started earlier doesn't overwrite it. */
let generation = 0;

/** @returns {boolean} Whether this user shows the readout. */
const enabled = () => Boolean(safeSetting(TARGET_READOUT, false));

/** @returns {boolean} Whether this user's readout shows targets' Defense: always for the GC, else as the GC allows. */
export const showsDefense = () => game.user.isGM || Boolean(safeSetting(TARGET_READOUT_DEFENSE, true));

/**
 * The token this user attacks from: the first they control that has an
 * actor, or else their character's token on this scene.
 * @returns {Token|null}
 */
function attackerToken() {
	if (!canvas.ready) return null;
	return canvas.tokens.controlled.find((token) => token.actor) ?? actorToken(game.user.character)?.object ?? null;
}

/**
 * This user's targets on the scene that the attacker could mean: visible, with an actor, and not the attacker.
 * @param {Token} from
 * @returns {{token: Token, actor: Actor}[]}
 */
function targetsFrom(from) {
	return currentTargets().filter(({ token }) => token !== from && token.scene === canvas.scene && !token.destroyed && token.isVisible);
}

/** @returns {HTMLElement|null} The labels' container, made and put in the HUD when it's missing. */
function labels() {
	const measurement = document.querySelector("#hud #measurement");
	if (!measurement) return null;
	if (!root) {
		root = document.createElement("div");
		root.classList.add("spycraft-targeting");
		root.addEventListener("click", onClick);
		// A button's own Enter and Space click it; a row isn't one.
		root.addEventListener("keydown", (event) => {
			if (event.key === "Enter" || event.key === " ") onRowClick(event);
		});
	}
	if (root.parentElement !== measurement) measurement.append(root);
	return root;
}

/**
 * A readout row clicked: the attack it estimates, at once with the dialog's defaults (M153), at the row's target.
 * @param {Event} event
 */
async function onRowClick(event) {
	const row = event.target.closest?.(".spycraft-target-readout__row[data-weapon-id]");
	const actor = attacker?.actor;
	if (!row || !actor?.isOwner || row.classList.contains("is-unusable")) return;
	event.preventDefault();
	const tokenId = row.closest(".spycraft-target")?.dataset.tokenId;
	aimOnlyAt(tokenId);
	const { rollAttack } = await import("./attack.js");
	await rollAttack(actor, { weapon: row.dataset.weaponId || null, quick: true });
}

/**
 * Make a readout's target the only one, so the attack goes where the readout says.
 * @param {string|undefined} tokenId
 */
function aimOnlyAt(tokenId) {
	const token = tokenId ? canvas.tokens.get(tokenId) : null;
	if (token && game.user.targets.size > 1) token.setTarget(true, { releaseOthers: true });
}

/**
 * A special attack clicked (M197): the attack dialog on its action, or why it can't be made.
 * @param {HTMLElement} button
 */
async function onActionClick(button) {
	const actor = attacker?.actor;
	const tokenId = button.closest(".spycraft-target")?.dataset.tokenId;
	const entry = entries.find(({ token }) => token.id === tokenId);
	const chosen = entry?.actions.find(({ action }) => action === button.dataset.targetAction);
	if (!chosen || !actor?.isOwner) return;
	if (chosen.barred) return void ui.notifications.warn(chosen.reasons.join(" "));
	aimOnlyAt(tokenId);
	const { rollAttack } = await import("./attack.js");
	await rollAttack(actor, { weapon: chosen.weapon || null, preset: { action: chosen.action, ...(chosen.trick ? { trick: chosen.trick } : {}) } });
}

/**
 * A click in the readouts: a special attack's, or a weapon's row.
 * @param {Event} event
 */
function onClick(event) {
	const button = event.target.closest?.("[data-target-action]");
	return button ? onActionClick(button) : onRowClick(event);
}

/** Make the line layer for a new canvas. */
function buildOverlay() {
	destroyOverlay();
	if (!canvas.ready || !canvas.controls) return;
	const container = new PIXI.Container();
	container.eventMode = "none";
	overlay = { container, lines: new Map() };
	canvas.controls.addChild(container);
}

/** Take the lines and labels down; core doesn't clear what the system adds to its layers. */
function destroyOverlay() {
	generation++;
	if (overlay && !overlay.container.destroyed) overlay.container.destroy({ children: true });
	overlay = null;
	clear();
}

/** Clear the readout without taking the layer down. */
function clear() {
	entries = [];
	attacker = null;
	if (overlay) {
		for (const line of overlay.lines.values()) line.destroy();
		overlay.lines.clear();
	}
	root?.replaceChildren();
}

/**
 * A readout row as the template shows it.
 * @param {object} row readoutRow().
 * @param {boolean} best
 * @returns {object}
 */
function rowContext(row, best) {
	const tags = row.tags.map((tag) => {
		const label = tag.name ?? t(`spycraft.check.modifiers.${tag.label}`);
		const increments = tag.increments > 1 ? ` ${t("spycraft.targeting.increments", { increments: tag.increments })}` : "";
		return { text: `${label} ${signed(tag.value)}${increments}`, penalty: tag.value < 0 };
	});
	return {
		id: row.id ?? "",
		name: row.name || t("spycraft.attack.unarmed"),
		bonus: signed(row.bonus),
		dc: row.dc == null ? "" : t("spycraft.targeting.vsDc", { dc: row.dc }),
		cover: row.cover ? t("spycraft.targeting.cover", { cover: row.cover }) : "",
		odds: row.chance == null ? "" : row.need == null ? t("spycraft.targeting.noChance") : t("spycraft.targeting.odds", { need: row.need, chance: row.chance }),
		tags,
		flags: row.flags.map((flag) => t(`spycraft.targeting.flags.${flag}`)),
		best,
		usable: row.usable
	};
}

/**
 * Work the readout out again and draw it.
 * @returns {Promise<void>}
 */
async function rebuild() {
	const run = ++generation;
	const from = enabled() && overlay ? attackerToken() : null;
	const targets = from ? targetsFrom(from) : [];
	if (!targets.length) return clear();
	let built;
	let html;
	const showDefense = showsDefense();
	try {
		const block = attackerBlock(from.actor);
		const shared = attackerFacts(from.actor);
		built = estimateTargets(from.actor, from, targets).map((entry) => {
			const rows = entry.estimates.map((estimate) => readoutRow(estimate, { showDefense }));
			return {
				token: entry.token, distance: entry.distance, rows, best: bestRow(rows), block: block ?? entry.block,
				actions: readoutActions(from.actor, entry, rows, shared)
			};
		});
		const units = canvas.grid.units || "";
		html = await Promise.all(built.map((entry) => foundry.applications.handlebars.renderTemplate(templatePath("hud/target-readout.hbs"), {
			distance: entry.distance == null ? "" : t("spycraft.targeting.distance", { distance: entry.distance, units }),
			name: entry.token.name,
			caption: t("spycraft.targeting.caption", { name: from.name }),
			block: entry.block ? t(entry.block.key, entry.block.data) : "",
			defenseHidden: showDefense ? "" : t("spycraft.targeting.defenseHidden"),
			rows: entry.rows.map((row, index) => rowContext(row, index === entry.best)),
			actions: entry.actions
		})));
	} catch (error) {
		console.error(`${SYSTEM_ID} | The targeting readout failed`, error);
		// A later rebuild has the readout now; this one leaves it be.
		if (run === generation) clear();
		return;
	}
	if (run !== generation) return;
	clear();
	attacker = from;
	const container = labels();
	entries = built.map((entry, index) => {
		const element = document.createElement("div");
		element.classList.add("spycraft-target");
		element.dataset.tokenId = entry.token.id;
		element.innerHTML = html[index];
		container?.append(element);
		const chip = element.querySelector(".spycraft-target-distance");
		const readout = element.querySelector(".spycraft-target-readout");
		return { ...entry, chip, readout, size: null };
	});
	drawLines();
}

/** Redraw the lines to where the tokens are now, and move the labels with them; cheap enough for every frame of a move. */
function drawLines() {
	if (!overlay || !attacker || attacker.destroyed) return;
	const scale = canvas.dimensions.uiScale ?? 1;
	const color = Number(game.user.color ?? 0xff8800);
	for (const { token } of entries) {
		if (token.destroyed) continue;
		let line = overlay.lines.get(token.id);
		if (!line) {
			line = overlay.container.addChild(new PIXI.Graphics());
			overlay.lines.set(token.id, line);
		}
		line.clear();
		const path = lineBetween(attacker.center, token.center, Math.min(attacker.w, attacker.h) / 2, Math.min(token.w, token.h) / 2);
		if (path) {
			for (const [width, tint, alpha] of [[7 * scale, OUTLINE, 0.5], [3 * scale, color, 0.9]]) {
				line.lineStyle(width, tint, alpha).moveTo(path.from.x, path.from.y).lineTo(path.to.x, path.to.y);
			}
			line.lineStyle(0).beginFill(color, 0.9).drawCircle(path.to.x, path.to.y, 5 * scale).endFill();
		}
	}
	placeLabels();
}

/** Move the labels to where the tokens are now, each readout on the side that fits the screen; all a pan needs. */
function placeLabels() {
	if (!overlay || !attacker || attacker.destroyed) return;
	const scale = canvas.dimensions.uiScale ?? 1;
	root?.style.setProperty("--ui-scale", scale);
	const view = visibleCanvas();
	const from = attacker.center;
	for (const entry of entries) {
		const { token, chip, readout } = entry;
		if (token.destroyed) continue;
		const middle = midpoint(from, token.center);
		chip?.style.setProperty("--position-x", `${middle.x}px`);
		chip?.style.setProperty("--position-y", `${middle.y}px`);
		if (!readout) continue;
		// Measured once laid out; --ui-scale scales it by transform, which leaves its offset size alone.
		if (!entry.size?.width) entry.size = { width: readout.offsetWidth, height: readout.offsetHeight };
		const size = { width: entry.size.width * scale, height: entry.size.height * scale };
		const corner = placeReadout({ bounds: token.bounds, size, gap: GAP * scale, attacker: from, view });
		readout.style.setProperty("--position-x", `${corner.x}px`);
		readout.style.setProperty("--position-y", `${corner.y}px`);
	}
}

/** Set while a redraw waits for the next frame, so tokens sliding together draw once. */
let drawQueued = false;

/** Redraw on the next frame, once however many tokens move in this one. */
function queueDraw() {
	if (drawQueued) return;
	drawQueued = true;
	requestAnimationFrame(() => {
		drawQueued = false;
		drawLines();
	});
}

/**
 * The part of the canvas the user can see: the screen, short of the sidebar.
 * @returns {{x: number, y: number, width: number, height: number}}
 */
export function visibleCanvas() {
	const edge = document.getElementById("sidebar")?.getBoundingClientRect().left || window.innerWidth;
	const topLeft = canvas.canvasCoordinatesFromClient({ x: 0, y: 0 });
	const bottomRight = canvas.canvasCoordinatesFromClient({ x: edge, y: window.innerHeight });
	return { x: topLeft.x, y: topLeft.y, width: bottomRight.x - topLeft.x, height: bottomRight.y - topLeft.y };
}

/** Work the readout out again once things settle. */
const refresh = foundry.utils.debounce(() => void rebuild(), 120);

/**
 * Work the readout out now, for tests (tests/foundry/targeting.smoke.js).
 * @returns {Promise<void>}
 */
export const refreshTargeting = () => rebuild();

/**
 * What the readout shows, for tests.
 * @returns {{tokenId: string, distance: number|null, rows: object[], best: number, block: {key: string, data?: object}|null, actions: object[]}[]}
 */
export const targetReadouts = () => entries.map(({ token, distance, rows, best, block, actions }) => ({ tokenId: token.id, distance, rows, best, block, actions }));

/**
 * The line layer, for tests.
 * @returns {{container: PIXI.Container, lines: Map<string, PIXI.Graphics>}|null}
 */
export const targetingOverlay = () => overlay;

/**
 * Whether a change to this actor could change what the readout shows.
 * @param {Actor|null|undefined} actor
 * @returns {boolean}
 */
const shown = (actor) => Boolean(actor) && (attacker?.actor === actor || entries.some((entry) => entry.token.actor === actor));

/**
 * Whether a change to this actor's state could change what the readout shows: it's the attacker's or a target's, or
 * has a token on the map, whose conditions decide who's in melee and who flanks (module/actions/attack.js).
 * @param {Actor|null|undefined} actor
 * @returns {boolean}
 */
const bearsOn = (actor) => shown(actor) || (Boolean(actor) && entries.length > 0 && actor.getActiveTokens().length > 0);

/** Register the setting and the hooks. */
export function registerTargeting() {
	game.settings.register(SYSTEM_ID, TARGET_READOUT, {
		name: "spycraft.settings.targetReadout.name",
		hint: "spycraft.settings.targetReadout.hint",
		scope: "client",
		config: true,
		type: Boolean,
		default: true,
		onChange: () => refresh()
	});
	game.settings.register(SYSTEM_ID, TARGET_READOUT_DEFENSE, {
		name: "spycraft.settings.targetReadoutDefense.name",
		hint: "spycraft.settings.targetReadoutDefense.hint",
		scope: "world",
		config: true,
		type: Boolean,
		default: true,
		onChange: () => refresh()
	});
	Hooks.on("canvasReady", () => {
		buildOverlay();
		refresh();
	});
	Hooks.on("canvasTearDown", destroyOverlay);
	// A readout keeps to the part of the canvas on screen.
	Hooks.on("canvasPan", () => placeLabels());
	Hooks.on("targetToken", (user) => {
		if (user.isSelf) refresh();
	});
	Hooks.on("controlToken", () => refresh());
	Hooks.on("refreshToken", (token, flags) => {
		if (token.isPreview || !(flags.refreshPosition || flags.refreshSize)) return;
		// The line follows a token as it slides; the numbers wait for it to stop, since anyone moving can change flanking or melee.
		if (token === attacker || entries.some((entry) => entry.token === token)) queueDraw();
		if (entries.length || game.user.targets.size) refresh();
	});
	Hooks.on("updateToken", (_document, changes) => {
		if (["disposition", "hidden", "width", "height"].some((key) => key in changes)) refresh();
	});
	for (const hook of ["createToken", "deleteToken"]) Hooks.on(hook, () => refresh());
	for (const hook of ["createItem", "updateItem", "deleteItem"]) {
		Hooks.on(hook, (item) => {
			if (shown(item.parent)) refresh();
		});
	}
	Hooks.on("updateActor", (actor) => {
		if (bearsOn(actor)) refresh();
	});
	for (const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) {
		Hooks.on(hook, (effect) => {
			// An item's effect counts for the actor carrying it.
			const parent = effect.parent;
			if (bearsOn(parent?.documentName === "Item" ? parent.parent : parent)) refresh();
		});
	}
	// Walls and doors change cover; the round changes Aim and Anticipate.
	for (const hook of ["createWall", "updateWall", "deleteWall", "updateCombat", "updateCombatant", "deleteCombat"]) {
		Hooks.on(hook, () => {
			if (entries.length) refresh();
		});
	}
	Hooks.on("updateUser", (user, changes) => {
		if (user.isSelf && "character" in changes) refresh();
	});
}
