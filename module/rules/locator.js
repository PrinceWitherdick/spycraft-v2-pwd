/**
 * The mission's location and the way the globe finds it (module/actions/locator.js, module/apps/LocatorViewer.js):
 * the place the GC sets in the ledger, the views the globe closes in through, and the timing of the show. The book
 * has no rule for any of it; it's dressing for the briefing (p425).
 */

/** How many pictures a location shows. */
export const MAX_IMAGES = 6;

import { clamp, wrapLon } from "./globe.js";

const text = (value, max = 120) => (typeof value === "string" ? value.trim().slice(0, max) : "");

/** What no address a page shows may hold: spaces, and anything that could close an attribute or a tag. */
const UNSAFE = /[\s<>"'`\\]/;

/**
 * A picture's address, if it's one a page may show: a web address, or a file's path in Foundry's data. Anything
 * with another scheme (`javascript:`, `data:`) is refused.
 * @param {unknown} src
 * @returns {string} Empty when refused.
 */
export function safeSource(src) {
	const value = text(src, 2000);
	if (!value || UNSAFE.test(value)) return "";
	if (/^https?:\/\//i.test(value)) return value;
	// A path has no scheme: no colon before its first slash.
	return /^[^:/?#]+:/.test(value) || value.startsWith("//") ? "" : value;
}

/**
 * A link out, if it's a web address.
 * @param {unknown} href
 * @returns {string}
 */
export function safeLink(href) {
	const value = text(href, 2000);
	return /^https:\/\//i.test(value) && !UNSAFE.test(value) ? value : "";
}

/**
 * @typedef {object} LocationImage
 * @property {string} id
 * @property {string} src
 * @property {string} caption
 * @property {string} credit Who made it and under what licence, for one found on the web.
 * @property {string} link Its own page, for one found on the web.
 */

/**
 * @typedef {object} MissionLocation Where the mission is.
 * @property {string} name The place: a city, a site.
 * @property {string} region What the place is in, as the GC wants it read: by default its country's name.
 * @property {string} country The country the globe lights, by its name on the map; empty for none.
 * @property {number} lat Degrees north.
 * @property {number} lon Degrees east.
 * @property {LocationImage[]} images
 */

/**
 * A stored location with anything missing filled in, or null when there's none.
 * @param {unknown} stored
 * @returns {MissionLocation|null}
 */
export function normalizeLocation(stored) {
	if (!stored || typeof stored !== "object") return null;
	const lat = Number(stored.lat);
	const lon = Number(stored.lon);
	if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
	const seen = new Set();
	const images = (Array.isArray(stored.images) ? stored.images : [])
		.map((image, index) => ({
			id: text(image?.id, 40) || `image${index}`,
			src: safeSource(image?.src),
			caption: text(image?.caption),
			credit: text(image?.credit, 200),
			link: safeLink(image?.link)
		}))
		.filter((image) => image.src && !seen.has(image.id) && seen.add(image.id))
		.slice(0, MAX_IMAGES);
	return {
		name: text(stored.name),
		region: text(stored.region),
		country: text(stored.country),
		lat: clamp(lat, -90, 90),
		// Brought into −180…180 only when it's outside, so a longitude inside keeps its digits.
		lon: lon >= -180 && lon <= 180 ? lon : wrapLon(lon),
		images
	};
}

/**
 * The words a location is known by: its place and what that's in.
 * @param {MissionLocation|null} location
 * @returns {string} "Dubai, United Arab Emirates", or either alone.
 */
export const locationLine = (location) => [location?.name, location?.region].filter(Boolean).join(", ");

/* -------------------------------------------- */
/*  A showing                                     */
/* -------------------------------------------- */

/**
 * @typedef {object} Showing The GC showing the team where the mission is: the Intel Phase board keeps the last one.
 * @property {string} id
 * @property {number} at When (ms).
 * @property {string} by The GC's user id.
 */

/**
 * @param {unknown} stored
 * @returns {Showing|null}
 */
export function normalizeShowing(stored) {
	if (!stored || typeof stored !== "object" || !stored.id) return null;
	return { id: String(stored.id), at: Number(stored.at) || 0, by: text(stored.by, 40) };
}

/* -------------------------------------------- */
/*  The views                                     */
/* -------------------------------------------- */

/** How much of the stage's shorter side the whole globe's radius takes. */
export const GLOBE_FILL = 0.42;

/** The view of a city: about 250 km to the edge. */
export const CITY_SCALE = 24;

/** The closest view: about 75 km to the edge. */
export const SITE_SCALE = 80;

/** The first view when the place is in no country: open sea, an ice shelf. */
export const REGION_SCALE = 5;

/**
 * @typedef {object} Stage One of the views the globe closes in through.
 * @property {"country"|"region"|"city"|"site"} key
 * @property {number} scale How many times the whole globe's size it's drawn at.
 */

/**
 * The three views the globe enhances through: the country (or the waters around), the city and the site. Each is at
 * least twice the one before, so every step shows.
 * @param {object} [input]
 * @param {number|null} [input.reach] How far the place's country reaches from it, in degrees; null for no country.
 * @returns {Stage[]}
 */
export function locatorStages({ reach = null } = {}) {
	const hasCountry = Number.isFinite(reach) && reach !== null;
	// The country fills four-fifths of the view. A country wider than the globe's face stays a little way in, and a
	// tiny one stops at half the city's view.
	const fit = hasCountry && reach < 90 && reach > 0 ? 0.8 / Math.sin(reach * Math.PI / 180) : hasCountry && reach >= 90 ? 1 : Infinity;
	const first = hasCountry ? { key: "country", scale: Math.round(clamp(fit, 1.8, CITY_SCALE / 2) * 100) / 100 } : { key: "region", scale: REGION_SCALE };
	return [first, { key: "city", scale: CITY_SCALE }, { key: "site", scale: SITE_SCALE }];
}

/* -------------------------------------------- */
/*  The show                                      */
/* -------------------------------------------- */

/** How long each beat of the show lasts (ms). */
export const TIMING = Object.freeze({ lead: 500, spin: 2800, mark: 1100, enhance: 1500, hold: 900, pin: 800, lock: 700, image: 320 });

/** How far round the globe turns to reach the place (degrees of longitude), and the latitude it starts from. */
export const SPIN = Object.freeze({ degrees: 220, fromLat: 18 });

/** The size of the picture's blocks as an enhance resolves, largest first; the last is sharp. */
export const RESOLVE_BLOCKS = Object.freeze([16, 8, 4, 2, 1]);

/** The part of an enhance spent closing in, before it resolves. */
const ZOOM_PART = 0.45;

/**
 * @typedef {object} Beat
 * @property {"lead"|"spin"|"mark"|"pin"|"enhance"|"hold"|"lock"} kind
 * @property {number} start
 * @property {number} end
 * @property {number} [from] An enhance's scale as it starts.
 * @property {number} [to] An enhance's scale as it ends.
 * @property {number} [stage] An enhance's or a hold's place among the views, from 0.
 */

/**
 * @typedef {object} Timeline
 * @property {Beat[]} beats
 * @property {number} duration
 * @property {{at: number, cue: string, volume?: number}[]} cues Sounds, by when (module/audio/synth.js).
 * @property {number[]} images When each picture comes up, in order.
 * @property {boolean} reduced
 */

/**
 * Share pictures between the holds, the later holds taking the odd ones: the closer the view, the more it shows.
 * @param {number} count
 * @param {number} holds
 * @returns {number[]}
 */
export function shareImages(count, holds) {
	const shares = Array.from({ length: holds }, () => Math.floor(count / holds));
	for (let extra = count % holds, at = holds - 1; extra > 0; extra--, at--) shares[at]++;
	return shares;
}

/**
 * The show, beat by beat: the globe turns to the place, its country lights, and the view enhances through each
 * stage, with the place pinned after the first and pictures coming up while each view holds.
 * @param {object} input
 * @param {Stage[]} input.stages
 * @param {number} [input.images=0] How many pictures there are.
 * @param {boolean} [input.hasCountry=true]
 * @param {boolean} [input.reduced=false] For someone who asked for less motion: no turn and no glitch, each view cut
 *   to and held.
 * @returns {Timeline}
 */
export function locatorTimeline({ stages, images = 0, hasCountry = true, reduced = false }) {
	const beats = [];
	const cues = [];
	const imageTimes = [];
	let now = 0;
	const add = (kind, length, more = {}) => {
		beats.push({ kind, start: now, end: now + length, ...more });
		now += length;
	};
	const shares = shareImages(Math.max(0, Math.trunc(images)), stages.length);
	add("lead", reduced ? 200 : TIMING.lead);
	if (!reduced) {
		cues.push({ at: now, cue: "swish" }, { at: now + TIMING.spin * 0.45, cue: "swish", volume: 0.6 });
		add("spin", TIMING.spin);
	}
	const pin = () => {
		cues.push({ at: now, cue: "chirp" }, { at: now + (reduced ? 0 : TIMING.pin * 0.7), cue: "thump", volume: 0.6 });
		add("pin", reduced ? 300 : TIMING.pin);
	};
	if (hasCountry) {
		cues.push({ at: now, cue: "beep" }, { at: now + 180, cue: "beep" }, { at: now + 360, cue: "beep" });
		add("mark", reduced ? 500 : TIMING.mark);
	} else pin();
	let scale = 1;
	stages.forEach((stage, index) => {
		const length = reduced ? 300 : TIMING.enhance;
		if (!reduced) {
			cues.push({ at: now, cue: "return", volume: 0.5 });
			// A beep as each size of block resolves.
			const resolve = length * (1 - ZOOM_PART) / RESOLVE_BLOCKS.length;
			RESOLVE_BLOCKS.forEach((_block, step) => cues.push({ at: now + length * ZOOM_PART + resolve * step, cue: step === RESOLVE_BLOCKS.length - 1 ? "beep" : "chirp" }));
		} else cues.push({ at: now, cue: "beep" });
		add("enhance", length, { from: scale, to: stage.scale, stage: index });
		scale = stage.scale;
		const holdStart = now;
		for (let shown = 0; shown < shares[index]; shown++) {
			const at = holdStart + 150 + shown * TIMING.image;
			imageTimes.push(at);
			cues.push({ at, cue: "key" });
		}
		add("hold", Math.max(TIMING.hold, 300 + shares[index] * TIMING.image + 250), { stage: index });
		if (index === 0 && hasCountry) pin();
	});
	cues.push({ at: now, cue: "ding", volume: 0.7 });
	add("lock", reduced ? 200 : TIMING.lock);
	cues.sort((a, b) => a.at - b.at);
	return { beats, duration: now, cues, images: imageTimes, reduced };
}

const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - ((-2 * p + 2) ** 3) / 2);
const easeOut = (p) => 1 - (1 - p) ** 3;

/**
 * @typedef {object} Frame The show at one moment.
 * @property {string} beat The beat's kind; "done" past the end.
 * @property {number} progress How far through the beat, 0 to 1.
 * @property {number} turn How much of the turn to the place is made, 0 to 1.
 * @property {number} scale
 * @property {number} blocks The size of the picture's blocks: 1 is sharp.
 * @property {number} glitch 0 to 1.
 * @property {number} country How lit the country is, 0 to 1.
 * @property {number} ring How far a ring has closed round the country as it's marked, 0 to 1; 0 when there's none.
 * @property {number} pin How far the pin has closed on the place, 0 to 1.
 * @property {number} stage How many views have been reached.
 * @property {boolean} enhancing
 * @property {boolean} locked
 * @property {number} images How many pictures are up.
 * @property {boolean} done
 */

/**
 * The show at a moment.
 * @param {Timeline} timeline
 * @param {number} time Ms from its start; anything past the end is the end.
 * @returns {Frame}
 */
export function sampleTimeline(timeline, time) {
	const t = clamp(Number(time) || 0, 0, timeline.duration);
	const done = t >= timeline.duration;
	const frame = { beat: done ? "done" : "lead", progress: done ? 1 : 0, turn: timeline.reduced ? 1 : 0, scale: 1, blocks: 1, glitch: 0, country: 0, ring: 0, pin: 0, stage: 0, enhancing: false, locked: done, images: 0, done };
	frame.images = timeline.images.filter((at) => at <= t).length;
	for (const beat of timeline.beats) {
		if (t < beat.start) break;
		const progress = beat.end > beat.start ? clamp((t - beat.start) / (beat.end - beat.start), 0, 1) : 1;
		const current = t < beat.end && !done;
		if (current) Object.assign(frame, { beat: beat.kind, progress });
		switch (beat.kind) {
			case "spin":
				frame.turn = easeInOut(progress);
				break;
			case "mark":
				frame.turn = 1;
				// It blinks on: three flashes, then steady.
				frame.country = progress >= 0.6 || timeline.reduced ? 1 : Math.floor(progress / 0.1) % 2 ? 0.25 : 1;
				// A ring closes on it meanwhile, so a small country is found at a glance.
				if (current && !timeline.reduced) frame.ring = Math.max(0.001, easeOut(progress));
				break;
			case "pin":
				frame.turn = 1;
				frame.pin = easeOut(progress);
				break;
			case "enhance": {
				frame.turn = 1;
				frame.enhancing = current;
				if (timeline.reduced || !current) {
					frame.scale = beat.to;
					frame.stage = beat.stage + 1;
					break;
				}
				// It closes in, the picture breaking into blocks; then the blocks resolve, a size at a time.
				const zoom = clamp(progress / ZOOM_PART, 0, 1);
				frame.scale = beat.from * (beat.to / beat.from) ** easeInOut(zoom);
				if (progress < ZOOM_PART) frame.blocks = 1 + Math.round((RESOLVE_BLOCKS[0] - 1) * zoom);
				else frame.blocks = RESOLVE_BLOCKS[Math.min(RESOLVE_BLOCKS.length - 1, Math.floor((progress - ZOOM_PART) / (1 - ZOOM_PART) * RESOLVE_BLOCKS.length))];
				frame.glitch = progress < 0.08 ? progress / 0.08 : progress < 0.6 ? 1 : progress < 0.75 ? (0.75 - progress) / 0.15 : 0;
				frame.stage = beat.stage + (progress >= ZOOM_PART ? 1 : 0);
				break;
			}
			case "lock":
				frame.locked = true;
				break;
		}
	}
	return frame;
}

/**
 * The sounds that fall in a stretch of the show.
 * @param {Timeline} timeline
 * @param {number} after Ms; cues at this moment were played already.
 * @param {number} upTo Ms, included.
 * @returns {{at: number, cue: string, volume?: number}[]}
 */
export const cuesBetween = (timeline, after, upTo) => timeline.cues.filter((cue) => cue.at > after && cue.at <= upTo);

/**
 * Where the globe looks from at a moment of the show: it starts part of the way round and comes to face the place.
 * @param {Frame} frame
 * @param {{lat: number, lon: number}} place
 * @returns {{lat: number, lon: number, scale: number}}
 */
export function cameraAt(frame, place) {
	const left = 1 - frame.turn;
	return {
		lat: place.lat + (SPIN.fromLat - place.lat) * left,
		lon: place.lon - SPIN.degrees * left,
		scale: frame.scale
	};
}

/**
 * The line the readout shows for a moment of the show, by its key under `spycraft.locator.status`.
 * @param {Frame} frame
 * @returns {"uplink"|"acquiring"|"region"|"enhancing"|"tracking"|"locked"}
 */
export function statusKey(frame) {
	if (frame.locked) return "locked";
	if (frame.enhancing) return "enhancing";
	return { lead: "uplink", spin: "acquiring", mark: "region" }[frame.beat] ?? "tracking";
}

/* -------------------------------------------- */
/*  Pictures from Wikimedia                       */
/* -------------------------------------------- */

/** Wikipedia's API, which any page may read (`origin=*`). */
export const WIKI_API = "https://en.wikipedia.org/w/api.php";

/** How wide a picture is asked for (px). */
export const IMAGE_WIDTH = 960;

/** Lead pictures that aren't views of a place, by their file's name. */
const NOT_A_VIEW = /\.svg$|flag|coat[ _]of[ _]arms|\bseal\b|logo|locator|[ _]map\b|\bmap[ _]|emblem|icon|symbol/i;

const query = (params) => `${WIKI_API}?${new URLSearchParams({ action: "query", format: "json", formatversion: "2", origin: "*", ...params })}`;

/**
 * The requests that find pictures of a place. `nearby` searches Wikipedia for articles about somewhere within 10 km,
 * which it gives best-known first, each with its lead picture. `named` is the article named for the place, for when
 * that search finds nothing.
 * @param {{name?: string, lat: number, lon: number}} place
 * @returns {{nearby: string, named: string|null}} Web addresses.
 */
export function imageSearchUrls({ name = "", lat, lon }) {
	const pictures = { prop: "pageimages", piprop: "thumbnail|name", pithumbsize: String(IMAGE_WIDTH), pilimit: "50" };
	return {
		nearby: query({ generator: "search", gsrsearch: `nearcoord:10km,${lat},${lon}`, gsrnamespace: "0", gsrlimit: "30", ...pictures }),
		named: text(name) ? query({ titles: text(name), redirects: "1", ...pictures }) : null
	};
}

/**
 * @typedef {object} FoundImage A picture a search found.
 * @property {string} file Its file's name on Wikimedia, with spaces.
 * @property {string} src
 * @property {string} caption The article it leads.
 */

/**
 * The pictures in a search's answer, in the search's own order: each article's lead picture, less flags, maps,
 * logos and the like, and less any too small to show.
 * @param {unknown} json
 * @returns {FoundImage[]}
 */
export function foundImages(json) {
	const pages = Array.isArray(json?.query?.pages) ? json.query.pages : [];
	// The answer lists its pages in no order of its own: each carries its place in the search as `index`.
	return [...pages].sort((a, b) => (Number(a?.index) || 0) - (Number(b?.index) || 0)).map((page) => ({
		file: text(page?.pageimage, 300).replace(/_/g, " "),
		src: safeSource(page?.thumbnail?.source),
		caption: text(page?.title),
		width: Number(page?.thumbnail?.width) || 0
	})).filter((image) => image.file && /^https:\/\//.test(image.src) && image.width >= 320 && !NOT_A_VIEW.test(image.file))
		.map(({ width: _width, ...image }) => image);
}

/**
 * The pictures to offer the GC: the place's own first, then those nearby in their order, each file once.
 * @param {FoundImage[]} named
 * @param {FoundImage[]} nearby
 * @param {number} [limit=12]
 * @returns {FoundImage[]}
 */
export function rankImages(named, nearby, limit = 12) {
	const seen = new Set();
	return [...named, ...nearby].filter((image) => !seen.has(image.file) && seen.add(image.file)).slice(0, limit);
}

/**
 * The request for who made each picture and under what licence.
 * @param {string[]} files File names, at most 50.
 * @returns {string}
 */
export const imageCreditsUrl = (files) => query({
	titles: files.slice(0, 50).map((file) => `File:${file}`).join("|"),
	prop: "imageinfo", iiprop: "extmetadata|url", iiextmetadatafilter: "Artist|LicenseShortName"
});

/** The longest the lookup waits before asking again, when Wikipedia says it's asking too fast (ms). */
export const MAX_RETRY_WAIT = 30_000;

/**
 * How long to wait before asking again, from a refusal's `Retry-After` header: that many seconds, or 5 when it
 * doesn't say, and never longer than MAX_RETRY_WAIT.
 * @param {string|null|undefined} header
 * @returns {number} Ms.
 */
export function retryWait(header) {
	const seconds = Number(header);
	return Math.min(MAX_RETRY_WAIT, (Number.isFinite(seconds) && seconds > 0 ? seconds : 5) * 1000);
}

/**
 * Markup read as plain words: tags dropped, the commonest entities turned back, spaces run together.
 * @param {unknown} html
 * @returns {string}
 */
export const plainText = (html) => String(html ?? "").replace(/<[^>]*>/g, " ")
	// `&amp;` last, so a written-out entity ("&amp;lt;") stays as the words it stands for.
	.replace(/&nbsp;/g, " ").replace(/&quot;/g, "\"").replace(/&#0?39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
	.replace(/\s+/g, " ").trim();

/**
 * Each picture's credit, from the answer to imageCreditsUrl.
 * @param {unknown} json
 * @returns {Map<string, {credit: string, link: string}>} By file name, with spaces.
 */
export function imageCredits(json) {
	const credits = new Map();
	for (const page of Array.isArray(json?.query?.pages) ? json.query.pages : []) {
		const info = page?.imageinfo?.[0];
		if (!info) continue;
		const artist = plainText(info.extmetadata?.Artist?.value).slice(0, 80);
		const licence = plainText(info.extmetadata?.LicenseShortName?.value).slice(0, 40);
		const link = safeLink(info.descriptionurl);
		// Most files are Commons's; one that can't be kept there is on Wikipedia itself.
		const host = /^https:\/\/commons\.wikimedia\.org\//.test(link) ? "Wikimedia Commons" : "Wikipedia";
		credits.set(String(page.title ?? "").replace(/^File:/, "").replace(/_/g, " "), {
			credit: [artist, licence, host].filter(Boolean).join(" · "),
			link
		});
	}
	return credits;
}
