import { t, warn } from "../i18n.js";
import { countryAt, countryReach, decodeWorld } from "../rules/globe.js";
import {
	MAX_IMAGES,
	foundImages,
	imageCredits,
	imageCreditsUrl,
	imageSearchUrls,
	locatorStages,
	normalizeLocation,
	rankImages,
	retryWait
} from "../rules/locator.js";
import { INTEL_PHASE_HOOK, MISSION_HOOK } from "../settings.js";
import { SYSTEM_PATH } from "../system-id.js";
import { currentMission } from "./campaign.js";
import { changeBoard, currentBoard } from "./intel-phase.js";

/**
 * Where the mission is, and the globe that finds it (module/rules/locator.js, module/apps/LocatorViewer.js). The GC
 * sets the place in the mission ledger, with pictures of it, and shows it to the team in the Intel Phase: the globe
 * opens for everyone, turns to the place, lights its country and enhances down to it. The Intel Phase board keeps
 * the showing, so the players' window names the place only once they've been shown it.
 *
 * The map is bundled (assets/globe), so the globe needs no network. Pictures are another matter: one found on
 * Wikimedia is fetched from there by each browser that shows it.
 */

/** @type {Promise<{world: import("../rules/globe.js").World, places: import("../rules/globe.js").Place[]}>|null} */
let atlas = null;

/**
 * The world map and its cities, fetched and read the first time the globe is wanted.
 * @returns {Promise<{world: import("../rules/globe.js").World, places: import("../rules/globe.js").Place[]}>}
 */
export function loadAtlas() {
	const read = async (file) => {
		const response = await fetch(foundry.utils.getRoute(`${SYSTEM_PATH}/assets/globe/${file}`));
		if (!response.ok) throw new Error(`${file}: ${response.status}`);
		return response.json();
	};
	atlas ??= Promise.all([read("world.json"), read("places.json")])
		.then(([topology, places]) => ({ world: decodeWorld(topology), places }))
		.catch((error) => {
			// A failed fetch is tried again the next time.
			atlas = null;
			throw error;
		});
	return atlas;
}

/** @returns {import("../rules/locator.js").MissionLocation|null} Where the mission is, if the GC has said. */
export const currentLocation = () => currentMission().location;

/** @returns {boolean} Whether the GC has shown the team where this mission is. */
export const locationShown = () => Boolean(currentBoard().located);

/** @returns {boolean} Whether this user is let see the place: the GC, and the players once they've been shown it. */
export const canSeeLocation = () => Boolean(currentLocation()) && (game.user.isGM || locationShown());

/**
 * The country the globe lights for a place, and how far it reaches from there.
 * @param {import("../rules/globe.js").World} world
 * @param {{lat: number, lon: number, country?: string}} place `country` names the one to light; without it, the one
 *   the place is in.
 * @returns {{index: number, name: string, reach: number|null}} `index` is −1 for none.
 */
export function countryOf(world, place) {
	const named = place.country ? world.countries.findIndex((country) => country.name === place.country) : -1;
	const index = named >= 0 ? named : countryAt(world, place.lat, place.lon)?.index ?? -1;
	return { index, name: world.countries[index]?.name ?? "", reach: index >= 0 ? countryReach(world, index, place.lat, place.lon) : null };
}

/**
 * The views the globe closes in through for a place.
 * @param {import("../rules/globe.js").World} world
 * @param {import("../rules/locator.js").MissionLocation} location
 * @returns {{country: number, stages: import("../rules/locator.js").Stage[]}}
 */
export function locatorPlan(world, location) {
	const { index, reach } = countryOf(world, location);
	return { country: index, stages: locatorStages({ reach }) };
}

/**
 * Set where the mission is, or clear it. GM only.
 * @param {object|null} location A MissionLocation, or as much of one as `{name, lat, lon}`.
 */
export async function setMissionLocation(location) {
	if (!game.user.isGM) return;
	const next = normalizeLocation(location);
	// A place given by its coordinates alone (a macro's) is in whatever country the map finds there.
	if (next && !next.country && !next.region) {
		const { world } = await loadAtlas().catch(() => ({ world: null }));
		if (world) next.country = next.region = countryOf(world, next).name;
	}
	const { changeMission } = await import("./mission.js");
	await changeMission((ledger) => {
		ledger.location = next;
	});
}

/**
 * Show the team where the mission is: the globe opens and plays for everyone logged in. GM only.
 * @returns {Promise<boolean>} Whether there was a place to show.
 */
export async function showLocation() {
	if (!game.user.isGM) return false;
	if (!currentLocation()) {
		warn("spycraft.locator.noneSet");
		return false;
	}
	await changeBoard((board) => {
		board.located = { id: foundry.utils.randomID(), at: game.time.serverTime, by: game.user.id };
	});
	return true;
}

/** Take the place back from the players' window, as if it hadn't been shown. GM only. */
export function hideLocation() {
	if (!locationShown()) return Promise.resolve();
	return changeBoard((board) => {
		board.located = null;
	});
}

/**
 * Open the globe on the mission's place.
 * @param {object} [options]
 * @param {boolean} [options.animate=true] False shows it found.
 * @param {object|null} [options.location] A place to preview in the mission's stead (the GC's draft).
 * @returns {Promise<import("../apps/LocatorViewer.js").LocatorViewer|null>} Null when this user isn't let see it.
 */
export async function openLocator({ animate = true, location = null } = {}) {
	if (!location && !canSeeLocation() && !game.user.isGM) {
		warn("spycraft.locator.notShown");
		return null;
	}
	const { LocatorViewer } = await import("../apps/LocatorViewer.js");
	return LocatorViewer.show({ animate, location });
}

/** Open the GC's form for the mission's place. GM only. */
export async function openLocationEditor() {
	if (!game.user.isGM) return null;
	const { LocationEditor } = await import("../apps/LocationEditor.js");
	return LocationEditor.open();
}

/**
 * Look for pictures of a place on Wikimedia: the lead picture of each of Wikipedia's best-known articles about
 * somewhere within 10 km, or failing those of the article named for the place, each with its maker and licence. GM
 * only; this asks Wikipedia from this browser, one request at a time, since it turns away a client that asks too fast.
 * @param {{name?: string, lat: number, lon: number}} place
 * @returns {Promise<{src: string, caption: string, credit: string, link: string}[]>}
 */
export async function findImages(place) {
	if (!game.user.isGM) return [];
	const ask = async (url, again = true) => {
		const response = await fetch(url);
		// 429 is Wikipedia asking this browser to slow down, and saying for how long: it's asked once more after that.
		if (response.status === 429 && again) {
			await new Promise((resolve) => setTimeout(resolve, retryWait(response.headers.get("Retry-After"))));
			return ask(url, false);
		}
		// The status goes with the error, for the form to say which it was.
		if (!response.ok) throw Object.assign(new Error(`Wikipedia: ${response.status}`), { status: response.status });
		return response.json();
	};
	const urls = imageSearchUrls(place);
	const nearby = foundImages(await ask(urls.nearby));
	const named = nearby.length || !urls.named ? [] : foundImages(await ask(urls.named).catch(() => null));
	const found = rankImages(named, nearby);
	if (!found.length) return [];
	// Without the credits the pictures still show, each with a link to its page.
	const credits = await ask(imageCreditsUrl(found.map((image) => image.file))).then(imageCredits, () => new Map());
	return found.map(({ file, src, caption }) => ({
		src,
		caption,
		credit: credits.get(file)?.credit ?? "Wikipedia",
		link: credits.get(file)?.link ?? `https://en.wikipedia.org/wiki/File:${encodeURIComponent(file.replace(/ /g, "_"))}`
	}));
}

/** How many more pictures a place can take. @param {{images?: unknown[]}|null} location */
export const imageRoom = (location) => Math.max(0, MAX_IMAGES - (location?.images?.length ?? 0));

/**
 * The line a location's panel shows for who made the map.
 * @returns {string}
 */
export const mapCredit = () => t("spycraft.locator.mapCredit");

/** The showing this client has met, so a change to the board opens only a new one. */
let known = "";

/** Called during init. The globe opens for everyone when the GC shows the place, and keeps up with the ledger. */
export function registerLocator() {
	Hooks.on(INTEL_PHASE_HOOK, () => {
		const id = currentBoard().located?.id ?? "";
		const fresh = id && id !== known;
		known = id;
		if (fresh && currentLocation()) openLocator({ animate: true }).catch((error) => console.error(error));
	});
	// The place changed, or went: an open globe shows what's there now, found.
	Hooks.on(MISSION_HOOK, async () => {
		const { LocatorViewer } = await import("../apps/LocatorViewer.js");
		LocatorViewer.instance?.locationChanged();
	});
	Hooks.once("ready", () => {
		known = currentBoard().located?.id ?? "";
	});
}
