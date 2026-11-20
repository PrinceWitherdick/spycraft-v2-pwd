import { signed, t } from "../i18n.js";
import { placeReadout } from "../rules/targeting.js";
import { safeSetting } from "../settings.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { visibleCanvas } from "./targeting.js";
import { aboardOf, headsAboard } from "./vehicles.js";

/**
 * Who's aboard: on this user's canvas only, a card beside each vehicle token
 * they control, with its driver and everyone else aboard (p291). A name opens
 * that actor's sheet; getting in and out stays on the vehicle sheet. Like the
 * targeting readout (module/actions/targeting.js), the cards are HTML in the
 * HUD's measurement layer, so they follow the canvas as it pans and zooms.
 */

/** Client setting: show the cards. */
const VEHICLE_CREW_CARD = "vehicleCrewCard";

/** Canvas pixels between a vehicle and its card. */
const GAP = 12;

/**
 * @typedef {object} CrewCard
 * @property {Token} token
 * @property {{uuid: string, name: string, driver: boolean}[]} rows
 * @property {HTMLElement} element
 * @property {{width: number, height: number}|null} size The card's, unscaled; it changes only when rebuilt.
 */

/** @type {HTMLElement|null} */
let root = null;
/** @type {CrewCard[]} */
let cards = [];
/** Bumped by each rebuild, so a slower one that started earlier doesn't overwrite it. */
let generation = 0;

/** @returns {boolean} Whether this user shows the cards. */
const enabled = () => Boolean(safeSetting(VEHICLE_CREW_CARD, true));

/** @returns {Token[]} The vehicle tokens this user controls that they can see. */
function controlledVehicles() {
	if (!canvas.ready) return [];
	return canvas.tokens.controlled.filter((token) => token.actor?.type === "vehicle" && !token.destroyed && token.isVisible);
}

/** @returns {HTMLElement|null} The cards' container, made and put in the HUD when it's missing. */
function container() {
	const measurement = document.querySelector("#hud #measurement");
	if (!measurement) return null;
	if (!root) {
		root = document.createElement("div");
		root.classList.add("spycraft-vehicle-crew");
		root.addEventListener("click", onClick);
	}
	if (root.parentElement !== measurement) measurement.append(root);
	return root;
}

/**
 * Open the sheet of the actor whose name was clicked.
 * @param {PointerEvent} event
 */
async function onClick(event) {
	const link = event.target.closest("[data-uuid]");
	if (!link) return;
	event.preventDefault();
	event.stopPropagation();
	const actor = await fromUuid(link.dataset.uuid);
	actor?.sheet?.render(true);
}

/** Take the cards down. */
function clear() {
	cards = [];
	root?.replaceChildren();
}

/**
 * How many are aboard and its seats; an empty card says so below, so it only gives the seats.
 * @param {number} count
 * @param {string} occupancy e.g. "1+4"
 * @returns {string}
 */
function caption(count, occupancy) {
	if (!count) return occupancy ? t("spycraft.vehicleCrew.seats", { occupancy }) : "";
	return occupancy ? t("spycraft.vehicleCrew.aboardOf", { count, occupancy }) : t("spycraft.vehicleCrew.aboard", { count });
}

/**
 * A card as the template shows it.
 * @param {Token} token
 * @returns {{rows: CrewCard["rows"], context: object}}
 */
function cardContext(token) {
	const vehicle = token.actor;
	const system = vehicle.system;
	const aboard = aboardOf(vehicle);
	const rows = aboard.map((actor) => ({ uuid: actor.uuid, name: actor.name, driver: actor.uuid === system.driver }));
	const occupancy = system.occupancy?.trim();
	return {
		rows,
		context: {
			name: token.name,
			// Heads, not rows: a crowd or a skeleton crew fills a seat each, and a drone's operator none (p227, p294; M121).
			caption: caption(headsAboard(vehicle), occupancy),
			noDriver: !rows.some((row) => row.driver),
			rows: aboard.map((actor, index) => {
				const dex = rows[index].driver ? actor.system.attributes?.dex?.mod : null;
				return {
					...rows[index],
					img: actor.img,
					dex: dex == null ? "" : `${t("spycraft.attributesAbbr.dex")} ${signed(dex)}`,
					// Only those the user may see open; the rest are just names.
					link: actor.testUserPermission(game.user, "LIMITED")
				};
			})
		}
	};
}

/**
 * Work the cards out again and draw them.
 * @returns {Promise<void>}
 */
async function rebuild() {
	const run = ++generation;
	const tokens = enabled() ? controlledVehicles() : [];
	if (!tokens.length) return clear();
	let built;
	let html;
	try {
		built = tokens.map((token) => ({ token, ...cardContext(token) }));
		html = await Promise.all(built.map(({ context }) => foundry.applications.handlebars.renderTemplate(templatePath("hud/vehicle-crew.hbs"), context)));
	} catch (error) {
		console.error(`${SYSTEM_ID} | The vehicle crew card failed`, error);
		if (run === generation) clear();
		return;
	}
	if (run !== generation) return;
	clear();
	const parent = container();
	cards = built.map(({ token, rows }, index) => {
		const element = document.createElement("section");
		element.classList.add("spycraft-vehicle-crew__card");
		element.dataset.tokenId = token.id;
		element.innerHTML = html[index];
		parent?.append(element);
		return { token, rows, element, size: null };
	});
	place();
}

/** Move the cards beside their tokens, each on the side that fits the screen; all a pan or a move needs. */
function place() {
	if (!cards.length || !canvas.ready) return;
	const scale = canvas.dimensions.uiScale ?? 1;
	root?.style.setProperty("--ui-scale", scale);
	const view = visibleCanvas();
	for (const card of cards) {
		const { token, element } = card;
		if (token.destroyed) continue;
		// Measured once laid out; --ui-scale scales it by transform, which leaves its offset size alone.
		if (!card.size?.width) card.size = { width: element.offsetWidth, height: element.offsetHeight };
		const size = { width: card.size.width * scale, height: card.size.height * scale };
		const bounds = token.bounds;
		// From just left of the token, so the card goes to its right first.
		const from = { x: bounds.x - 1, y: bounds.y + bounds.height / 2 };
		const corner = placeReadout({ bounds, size, gap: GAP * scale, attacker: from, view });
		element.style.setProperty("--position-x", `${corner.x}px`);
		element.style.setProperty("--position-y", `${corner.y}px`);
	}
}

/** Set while a move waits for the next frame, so tokens sliding together place once. */
let placeQueued = false;

/** Place the cards on the next frame, once however many tokens move in this one. */
function queuePlace() {
	if (placeQueued) return;
	placeQueued = true;
	requestAnimationFrame(() => {
		placeQueued = false;
		place();
	});
}

/** Work the cards out again once things settle. */
const refresh = foundry.utils.debounce(() => void rebuild(), 60);

/**
 * Work the cards out now, for tests (tests/foundry/vehicles.smoke.js).
 * @returns {Promise<void>}
 */
export const refreshVehicleCrew = () => rebuild();

/**
 * What the cards show, for tests.
 * @returns {{tokenId: string, rows: {uuid: string, name: string, driver: boolean}[]}[]}
 */
export const vehicleCrewCards = () => cards.map(({ token, rows }) => ({ tokenId: token.id, rows }));

/**
 * Whether a change to this actor could change what the cards show: it's a vehicle on one, or aboard one.
 * @param {Actor|null|undefined} actor
 * @returns {boolean}
 */
const shown = (actor) => Boolean(actor) && cards.some(({ token, rows }) => token.actor === actor || rows.some((row) => row.uuid === actor.uuid));

/** Register the setting and the hooks. */
export function registerVehicleCrew() {
	game.settings.register(SYSTEM_ID, VEHICLE_CREW_CARD, {
		name: "spycraft.settings.vehicleCrewCard.name",
		hint: "spycraft.settings.vehicleCrewCard.hint",
		scope: "client",
		config: true,
		type: Boolean,
		default: true,
		onChange: () => refresh()
	});
	Hooks.on("canvasReady", () => refresh());
	Hooks.on("canvasTearDown", () => {
		generation++;
		clear();
	});
	Hooks.on("canvasPan", () => place());
	Hooks.on("controlToken", (token) => {
		if (token.actor?.type === "vehicle" || cards.length) refresh();
	});
	Hooks.on("refreshToken", (token, flags) => {
		if (token.isPreview || !(flags.refreshPosition || flags.refreshSize)) return;
		if (cards.some((card) => card.token === token)) queuePlace();
	});
	Hooks.on("updateToken", (document, changes) => {
		if (["name", "hidden"].some((key) => key in changes) && cards.some((card) => card.token.document === document)) refresh();
	});
	Hooks.on("deleteToken", () => {
		if (cards.length) refresh();
	});
	for (const hook of ["updateActor", "deleteActor"]) {
		Hooks.on(hook, (actor) => {
			if (shown(actor)) refresh();
		});
	}
}
