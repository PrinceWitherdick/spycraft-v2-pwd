import { signed, t } from "../i18n.js";
import { hasQuality } from "../rules/gear-codes.js";
import { WIND, windAngle, windArrowShown, windHeading } from "../rules/events.js";
import { SYSTEM_ID } from "../system-id.js";
import { characterMoved } from "./exertion.js";
import { windOf } from "./weather.js";

/**
 * The wind's direction on the map (p297, p403–404; M144). The scene keeps it in its `weather.windTo` flag, beside the
 * wind's level: Nature's Fury's "Set the weather" asks for it, and the scene's config shows it.
 * - The arrow: from a moderate wind up, every user sees a badge over the map with an arrow the way the wind blows, the
 *   wind's level and, on hover, what it costs (Table 7.3, p404).
 * - A wind-powered vehicle's heading (with, across or against the wind, p297) follows the way its token travels on a
 *   scene whose wind has a direction. The GC may still set it by hand on the vehicle's sheet.
 * Which way a failed save blows a character is named in Nature's Fury's lines (module/actions/events.js furyOn).
 */

/** The badge's element id. */
const ARROW_ID = `${SYSTEM_ID}-wind-arrow`;

/**
 * What the arrow shows for a scene, or null when it shows nothing: the canvas angle it points (null with no direction
 * set), its words and its tooltip.
 * @param {Scene|null|undefined} scene
 * @returns {{angle: number|null, label: string, hint: string}|null}
 */
export function windArrowView(scene) {
	const level = windOf(scene);
	if (!scene || !windArrowShown(level)) return null;
	const direction = scene.getFlag(SYSTEM_ID, "weather.windTo") ?? "";
	const angle = windAngle(direction);
	const wind = t(`spycraft.vehicleHazards.weather.wind.${level}`);
	const row = WIND[level];
	return {
		angle,
		label: angle === null
			? t("spycraft.events.weather.arrowNoDirection", { wind })
			: t("spycraft.events.weather.arrow", { wind, direction: t(`spycraft.events.weather.directions.${direction}`) }),
		hint: row.speed === null
			? t("spycraft.events.weather.arrowTornado", { ranged: signed(row.ranged) })
			: t("spycraft.events.weather.arrowHint", { speed: signed(row.speed), hurled: signed(row.hurled), ranged: signed(row.ranged) })
	};
}

/**
 * Draw the wind's arrow for the scene on the canvas, or take it away when the scene has no wind to show.
 * @param {Scene|null|undefined} [scene]
 * @returns {HTMLElement|null} The badge.
 */
export function drawWindArrow(scene = globalThis.canvas?.scene) {
	const view = windArrowView(scene);
	let badge = document.getElementById(ARROW_ID);
	if (!view) {
		badge?.remove();
		return null;
	}
	if (!badge) {
		badge = document.createElement("div");
		badge.id = ARROW_ID;
		badge.className = "spycraft spycraft-wind-arrow";
		badge.setAttribute("role", "status");
		badge.innerHTML = `<i class="spycraft-wind-arrow__icon" inert></i><span class="spycraft-wind-arrow__label"></span>`;
		(document.getElementById("interface") ?? document.body).append(badge);
	}
	const icon = badge.querySelector(".spycraft-wind-arrow__icon");
	// The arrow icon points up, north, the canvas's 270°; with no direction set the badge shows the wind alone.
	icon.className = `spycraft-wind-arrow__icon fa-solid ${view.angle === null ? "fa-wind" : "fa-arrow-up"}`;
	icon.style.transform = view.angle === null ? "" : `rotate(${view.angle + 90}deg)`;
	badge.querySelector(".spycraft-wind-arrow__label").textContent = view.label;
	badge.dataset.tooltip = view.hint;
	badge.setAttribute("aria-label", `${view.label}. ${view.hint}`);
	return badge;
}

/**
 * A wind-powered vehicle's token moved on a scene whose wind has a direction: its heading against the wind follows the
 * way it travelled (p297). The mover's client, for a vehicle they own.
 * @param {TokenDocument} token
 * @param {object} movement The TokenMovementOperation.
 * @param {object} operation
 * @param {User} user
 */
async function headWithWind(token, movement, operation, user) {
	const vehicle = token.actor;
	if (!user?.isSelf || vehicle?.type !== "vehicle" || !vehicle.isOwner || !hasQuality(vehicle.system.qualityList, "WND")) return;
	const scene = token.parent;
	const wind = windOf(scene) ? windAngle(scene.getFlag(SYSTEM_ID, "weather.windTo")) : null;
	const from = movement?.origin;
	const to = movement?.destination;
	if (wind === null || !from || !to || !characterMoved(movement, operation)) return;
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	if (!dx && !dy) return;
	const heading = windHeading(wind, (Math.atan2(dy, dx) * 180) / Math.PI);
	if (heading === vehicle.system.wind?.heading) return;
	await vehicle.update({ "system.wind.heading": heading });
	ui.notifications.info(t("spycraft.events.weather.headingSet", { name: token.name, heading: t(`spycraft.vehicle.wind.headings.${heading}`) }));
}

/** Called during init. */
export function registerWind() {
	Hooks.on("canvasReady", () => drawWindArrow());
	Hooks.on("canvasTearDown", () => document.getElementById(ARROW_ID)?.remove());
	Hooks.on("updateScene", (scene, changed) => {
		if (scene === globalThis.canvas?.scene && foundry.utils.hasProperty(changed, `flags.${SYSTEM_ID}.weather`)) drawWindArrow(scene);
	});
	Hooks.on("moveToken", (token, movement, operation, user) => headWithWind(token, movement, operation, user).catch((error) => console.error(error)));
}
