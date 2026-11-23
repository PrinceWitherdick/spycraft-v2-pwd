import { describe, expect, it } from "vitest";
import {
	CITY_SCALE,
	MAX_IMAGES,
	MAX_RETRY_WAIT,
	REGION_SCALE,
	RESOLVE_BLOCKS,
	SITE_SCALE,
	SPIN,
	TIMING,
	cameraAt,
	cuesBetween,
	foundImages,
	imageCredits,
	imageCreditsUrl,
	imageSearchUrls,
	locationLine,
	locatorStages,
	locatorTimeline,
	normalizeLocation,
	normalizeShowing,
	plainText,
	rankImages,
	retryWait,
	safeLink,
	safeSource,
	sampleTimeline,
	shareImages,
	statusKey
} from "../../module/rules/locator.js";
import { CUES } from "../../module/audio/synth.js";
import { normalizeBoard } from "../../module/rules/intel-phase.js";
import { emptyMission, normalizeMission } from "../../module/rules/mission.js";

const DUBAI = { name: "Dubai", region: "United Arab Emirates", country: "United Arab Emirates", lat: 25.2048, lon: 55.2708 };

describe("a mission's location (module/rules/locator.js)", () => {
	it("reads a stored location, and nothing as none", () => {
		expect(normalizeLocation(null)).toBeNull();
		expect(normalizeLocation({})).toBeNull();
		expect(normalizeLocation({ name: "Nowhere", lat: "north" })).toBeNull();
		expect(normalizeLocation({ ...DUBAI, extra: 1 })).toEqual({ ...DUBAI, images: [] });
		// A macro's bare place.
		expect(normalizeLocation({ lat: "10", lon: 20 })).toEqual({ name: "", region: "", country: "", lat: 10, lon: 20, images: [] });
	});

	it("keeps coordinates on the globe", () => {
		expect(normalizeLocation({ lat: 120, lon: 0 }).lat).toBe(90);
		expect(normalizeLocation({ lat: -95, lon: 0 }).lat).toBe(-90);
		expect(normalizeLocation({ lat: 0, lon: 190 }).lon).toBe(-170);
		expect(normalizeLocation({ lat: 0, lon: -200 }).lon).toBe(160);
		// One already on it keeps every digit.
		expect(normalizeLocation({ lat: 0, lon: 55.2708 }).lon).toBe(55.2708);
		expect(normalizeLocation({ lat: 0, lon: -180 }).lon).toBe(-180);
	});

	it("keeps only pictures a page may show, each once, up to the most a location shows", () => {
		const images = [
			{ id: "a", src: "https://upload.wikimedia.org/a.jpg", caption: " Tower ", credit: "Someone · CC BY 4.0", link: "https://commons.wikimedia.org/wiki/File:A.jpg" },
			{ id: "a", src: "worlds/mine/again.webp" },
			{ id: "b", src: "javascript:alert(1)" },
			{ id: "c", src: "data:image/png;base64,AAAA" },
			{ id: "d", src: "worlds/mine/pier.webp", link: "javascript:alert(1)" },
			{ src: "/modules/art/dock.png" },
			"nonsense"
		];
		const kept = normalizeLocation({ ...DUBAI, images }).images;
		expect(kept.map((image) => image.id)).toEqual(["a", "d", "image5"]);
		expect(kept[0]).toEqual({ id: "a", src: "https://upload.wikimedia.org/a.jpg", caption: "Tower", credit: "Someone · CC BY 4.0", link: "https://commons.wikimedia.org/wiki/File:A.jpg" });
		expect(kept[1].link).toBe("");
		const many = Array.from({ length: 10 }, (_entry, index) => ({ id: `i${index}`, src: `art/${index}.webp` }));
		expect(normalizeLocation({ ...DUBAI, images: many }).images).toHaveLength(MAX_IMAGES);
	});

	it("tells a picture's address from anything else", () => {
		expect(safeSource("https://example.org/a.jpg")).toBe("https://example.org/a.jpg");
		expect(safeSource("HTTP://example.org/a.jpg")).toBe("HTTP://example.org/a.jpg");
		expect(safeSource("worlds/my-world/art/pier.webp")).toBe("worlds/my-world/art/pier.webp");
		expect(safeSource("/systems/x/a.png?v=1:2")).toBe("/systems/x/a.png?v=1:2");
		for (const bad of ["", "   ", null, 7, "javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:image/svg+xml,<svg>", "vbscript:x", "//evil.example/a.png", "a b.png", "a\".png", "<img>", "file:///etc/passwd"]) {
			expect(safeSource(bad), String(bad)).toBe("");
		}
		expect(safeLink("https://commons.wikimedia.org/wiki/File:A.jpg")).toBe("https://commons.wikimedia.org/wiki/File:A.jpg");
		for (const bad of ["http://example.org", "javascript:alert(1)", "worlds/x", "https://a b", ""]) expect(safeLink(bad), bad).toBe("");
	});

	it("names a location by its place and what that's in", () => {
		expect(locationLine(DUBAI)).toBe("Dubai, United Arab Emirates");
		expect(locationLine({ name: "Drop point", region: "" })).toBe("Drop point");
		expect(locationLine({ name: "", region: "Iceland" })).toBe("Iceland");
		expect(locationLine(null)).toBe("");
	});

	it("is part of the ledger, and its showing part of the board", () => {
		expect(emptyMission().location).toBeNull();
		expect(normalizeMission({}).location).toBeNull();
		expect(normalizeMission({ location: DUBAI }).location).toEqual({ ...DUBAI, images: [] });
		expect(normalizeMission({ location: "Dubai" }).location).toBeNull();
		expect(normalizeShowing(null)).toBeNull();
		expect(normalizeShowing({ at: 5 })).toBeNull();
		expect(normalizeShowing({ id: 7, at: "12", by: "gm" })).toEqual({ id: "7", at: 12, by: "gm" });
		const board = { mission: 2, located: { id: "s1", at: 100, by: "gm" } };
		expect(normalizeBoard(board, 2).located).toEqual({ id: "s1", at: 100, by: "gm" });
		// A new mission's board has shown nothing.
		expect(normalizeBoard(board, 3).located).toBeNull();
	});
});

describe("the globe's views", () => {
	it("closes in through three, each at least twice the last", () => {
		for (const reach of [null, 0, 0.01, 0.5, 3.5, 8, 25, 62, 89, 90, 140]) {
			const stages = locatorStages({ reach });
			expect(stages.map((stage) => stage.key), String(reach)).toEqual([reach === null ? "region" : "country", "city", "site"]);
			expect(stages[0].scale, String(reach)).toBeGreaterThanOrEqual(1.8);
			for (let at = 1; at < stages.length; at++) expect(stages[at].scale / stages[at - 1].scale, String(reach)).toBeGreaterThanOrEqual(2);
		}
		expect(locatorStages().map((stage) => stage.scale)).toEqual([REGION_SCALE, CITY_SCALE, SITE_SCALE]);
	});

	it("fits the first view to the country", () => {
		// A wide country stays wide; a tiny one stops at half the city's view.
		expect(locatorStages({ reach: 62 })[0].scale).toBe(1.8);
		expect(locatorStages({ reach: 0.01 })[0].scale).toBe(CITY_SCALE / 2);
		// Four-fifths of the view: 0.8 / sin 8°.
		expect(locatorStages({ reach: 8 })[0].scale).toBeCloseTo(5.75, 2);
		expect(locatorStages({ reach: 20 })[0].scale).toBeLessThan(locatorStages({ reach: 8 })[0].scale);
	});
});

describe("the show", () => {
	const stages = locatorStages({ reach: 3.5 });
	const full = locatorTimeline({ stages, images: 4 });

	it("runs its beats end to end, with no gap", () => {
		expect(full.beats.map((beat) => beat.kind)).toEqual(["lead", "spin", "mark", "enhance", "hold", "pin", "enhance", "hold", "enhance", "hold", "lock"]);
		expect(full.beats[0].start).toBe(0);
		for (let at = 1; at < full.beats.length; at++) expect(full.beats[at].start).toBe(full.beats[at - 1].end);
		expect(full.duration).toBe(full.beats.at(-1).end);
		// Long enough to watch, short enough to sit through.
		expect(full.duration).toBeGreaterThan(8000);
		expect(full.duration).toBeLessThan(20000);
		const enhances = full.beats.filter((beat) => beat.kind === "enhance");
		expect(enhances.map((beat) => [beat.from, beat.to])).toEqual([[1, stages[0].scale], [stages[0].scale, CITY_SCALE], [CITY_SCALE, SITE_SCALE]]);
	});

	it("pins the place first when it's in no country", () => {
		const sea = locatorTimeline({ stages: locatorStages(), hasCountry: false });
		expect(sea.beats.map((beat) => beat.kind)).toEqual(["lead", "spin", "pin", "enhance", "hold", "enhance", "hold", "enhance", "hold", "lock"]);
		expect(sampleTimeline(sea, sea.duration).country).toBe(0);
		expect(sampleTimeline(sea, sea.duration).pin).toBe(1);
	});

	it("shares the pictures between the views, the closer taking the odd ones", () => {
		expect(shareImages(0, 3)).toEqual([0, 0, 0]);
		expect(shareImages(1, 3)).toEqual([0, 0, 1]);
		expect(shareImages(4, 3)).toEqual([1, 1, 2]);
		expect(shareImages(6, 3)).toEqual([2, 2, 2]);
		expect(full.images).toHaveLength(4);
		// Each comes up while a view holds, in order.
		const holds = full.beats.filter((beat) => beat.kind === "hold");
		for (const at of full.images) expect(holds.some((hold) => at > hold.start && at < hold.end)).toBe(true);
		expect([...full.images].sort((a, b) => a - b)).toEqual(full.images);
		// A hold lasts long enough for its pictures.
		const six = locatorTimeline({ stages, images: 6 });
		expect(six.duration).toBeGreaterThan(full.duration);
		expect(sampleTimeline(six, six.duration).images).toBe(6);
	});

	it("starts with the globe turned away and nothing lit", () => {
		expect(sampleTimeline(full, 0)).toMatchObject({ beat: "lead", turn: 0, scale: 1, blocks: 1, glitch: 0, country: 0, pin: 0, stage: 0, images: 0, done: false, locked: false });
		expect(sampleTimeline(full, -50).beat).toBe("lead");
	});

	it("turns to the place, easing in and out", () => {
		const spin = full.beats.find((beat) => beat.kind === "spin");
		const at = (part) => sampleTimeline(full, spin.start + (spin.end - spin.start) * part).turn;
		expect(at(0)).toBe(0);
		expect(at(0.5)).toBeCloseTo(0.5);
		expect(at(0.25)).toBeLessThan(0.25);
		expect(at(0.75)).toBeGreaterThan(0.75);
		expect(sampleTimeline(full, spin.end).turn).toBe(1);
		let before = 0;
		for (let part = 0; part <= 1; part += 0.05) {
			expect(at(part)).toBeGreaterThanOrEqual(before);
			before = at(part);
		}
	});

	it("blinks the country on, with a ring closing on it, then leaves it lit", () => {
		const mark = full.beats.find((beat) => beat.kind === "mark");
		const at = (part) => sampleTimeline(full, mark.start + (mark.end - mark.start) * part);
		expect(at(0.05).country).toBe(1);
		expect(at(0.15).country).toBeLessThan(1);
		expect(at(0.7).country).toBe(1);
		expect(at(0.1).ring).toBeGreaterThan(0);
		expect(at(0.9).ring).toBeGreaterThan(at(0.1).ring);
		// The ring is gone once the beat is, and the country stays.
		expect(sampleTimeline(full, mark.end + 1)).toMatchObject({ country: 1, ring: 0 });
		expect(sampleTimeline(full, full.duration).country).toBe(1);
	});

	it("enhances: closes in as the picture breaks up, then resolves a size at a time", () => {
		const [first] = full.beats.filter((beat) => beat.kind === "enhance");
		const at = (part) => sampleTimeline(full, first.start + (first.end - first.start) * part);
		expect(at(0)).toMatchObject({ enhancing: true, scale: 1, blocks: 1, stage: 0 });
		expect(at(0.2).scale).toBeGreaterThan(1);
		expect(at(0.2).scale).toBeLessThan(first.to);
		expect(at(0.2).blocks).toBeGreaterThan(1);
		expect(at(0.3).glitch).toBe(1);
		// Arrived, in the largest blocks.
		expect(at(0.46)).toMatchObject({ scale: first.to, blocks: RESOLVE_BLOCKS[0], stage: 1 });
		const sizes = [];
		for (let part = 0.46; part < 1; part += 0.01) if (sizes.at(-1) !== at(part).blocks) sizes.push(at(part).blocks);
		expect(sizes).toEqual([...RESOLVE_BLOCKS]);
		expect(at(0.99)).toMatchObject({ blocks: 1, glitch: 0 });
		// Then it holds, sharp.
		expect(sampleTimeline(full, first.end + 1)).toMatchObject({ enhancing: false, scale: first.to, blocks: 1, glitch: 0, stage: 1 });
		let scale = 0;
		for (let part = 0; part <= 1; part += 0.02) {
			expect(at(part).scale).toBeGreaterThanOrEqual(scale);
			scale = at(part).scale;
		}
	});

	it("closes the pin on the place after the first view", () => {
		const pin = full.beats.find((beat) => beat.kind === "pin");
		expect(sampleTimeline(full, pin.start - 1).pin).toBe(0);
		expect(sampleTimeline(full, (pin.start + pin.end) / 2).pin).toBeGreaterThan(0.5);
		expect(sampleTimeline(full, pin.end).pin).toBe(1);
	});

	it("ends found: every view reached, every picture up", () => {
		for (const time of [full.duration, full.duration + 5000]) {
			expect(sampleTimeline(full, time)).toMatchObject({ beat: "done", done: true, locked: true, turn: 1, scale: SITE_SCALE, blocks: 1, glitch: 0, country: 1, pin: 1, stage: 3, images: 4, enhancing: false });
		}
		expect(sampleTimeline(full, full.duration - 1)).toMatchObject({ beat: "lock", locked: true, done: false });
	});

	it("cuts from view to view for someone who asked for less motion", () => {
		const reduced = locatorTimeline({ stages, images: 4, reduced: true });
		expect(reduced.beats.some((beat) => beat.kind === "spin")).toBe(false);
		expect(reduced.duration).toBeLessThan(full.duration / 2);
		for (let time = 0; time <= reduced.duration; time += 25) {
			expect(sampleTimeline(reduced, time)).toMatchObject({ turn: 1, blocks: 1, glitch: 0, ring: 0 });
			expect([1, ...stages.map((stage) => stage.scale)]).toContain(sampleTimeline(reduced, time).scale);
		}
		expect(sampleTimeline(reduced, reduced.duration)).toMatchObject({ done: true, scale: SITE_SCALE, images: 4, pin: 1 });
	});

	it("plays its sounds in order, each one the synth can make", () => {
		for (const timeline of [full, locatorTimeline({ stages, images: 2, reduced: true }), locatorTimeline({ stages: locatorStages(), hasCountry: false })]) {
			for (const cue of timeline.cues) {
				expect(CUES).toContain(cue.cue);
				expect(cue.at).toBeGreaterThanOrEqual(0);
				expect(cue.at).toBeLessThanOrEqual(timeline.duration);
			}
			expect([...timeline.cues].sort((a, b) => a.at - b.at)).toEqual(timeline.cues);
			expect(timeline.cues.at(-1).cue).toBe("ding");
		}
		// A stretch plays what falls in it once: after its start, up to its end.
		const first = full.cues[0];
		expect(cuesBetween(full, -1, first.at)).toContain(first);
		expect(cuesBetween(full, first.at, first.at)).toEqual([]);
		expect(cuesBetween(full, -1, full.duration)).toHaveLength(full.cues.length);
		expect(full.cues.filter((cue) => cue.cue === "key")).toHaveLength(4);
	});

	it("looks from part of the way round, and comes to face the place", () => {
		expect(cameraAt({ turn: 0, scale: 1 }, DUBAI)).toEqual({ lat: SPIN.fromLat, lon: DUBAI.lon - SPIN.degrees, scale: 1 });
		expect(cameraAt({ turn: 1, scale: 24 }, DUBAI)).toEqual({ lat: DUBAI.lat, lon: DUBAI.lon, scale: 24 });
		const half = cameraAt({ turn: 0.5, scale: 1 }, DUBAI);
		expect(half.lon).toBeCloseTo(DUBAI.lon - SPIN.degrees / 2);
		expect(half.lat).toBeCloseTo((DUBAI.lat + SPIN.fromLat) / 2);
	});

	it("says what the terminal is doing", () => {
		const keys = new Set();
		for (let time = 0; time <= full.duration; time += 20) keys.add(statusKey(sampleTimeline(full, time)));
		expect([...keys]).toEqual(["uplink", "acquiring", "region", "enhancing", "tracking", "locked"]);
		expect(TIMING.spin).toBeGreaterThan(TIMING.enhance);
	});
});

describe("pictures from Wikimedia", () => {
	it("searches for what's near a place, and asks for the place by name", () => {
		const { nearby, named } = imageSearchUrls({ name: "Dubai", lat: 25.2048, lon: 55.2708 });
		const near = new URL(nearby).searchParams;
		expect(new URL(nearby).origin + new URL(nearby).pathname).toBe("https://en.wikipedia.org/w/api.php");
		// Any page may read the API with this, and no cookie goes with it.
		expect(near.get("origin")).toBe("*");
		expect(near.get("action")).toBe("query");
		expect(near.get("generator")).toBe("search");
		expect(near.get("gsrsearch")).toBe("nearcoord:10km,25.2048,55.2708");
		expect(near.get("gsrnamespace")).toBe("0");
		expect(near.get("prop")).toBe("pageimages");
		expect(near.get("piprop")).toBe("thumbnail|name");
		expect(new URL(named).searchParams.get("titles")).toBe("Dubai");
		expect(new URL(named).searchParams.get("redirects")).toBe("1");
		expect(new URL(named).searchParams.has("generator")).toBe(false);
		expect(imageSearchUrls({ lat: 0, lon: 0 }).named).toBeNull();
	});

	// An answer written by hand in the API's shape: its pages in no order, each with its place in the search.
	const NEARBY = {
		batchcomplete: true,
		continue: { gsroffset: 30, continue: "gsroffset||" },
		query: {
			pages: [
				{ pageid: 11, ns: 0, title: "Old Pier", index: 3, pageimage: "Old_pier_at_dusk.jpg", thumbnail: { source: "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/Old_pier_at_dusk.jpg/960px-Old_pier_at_dusk.jpg?utm_source=en.wikipedia.org", width: 960, height: 640 } },
				{ pageid: 12, ns: 0, title: "Grand Tower", index: 1, pageimage: "Grand_tower.jpg", thumbnail: { source: "https://upload.wikimedia.org/wikipedia/en/1/12/Grand_tower.jpg", width: 600, height: 900 } },
				{ pageid: 13, ns: 0, title: "City council", index: 2, pageimage: "Coat_of_arms_of_the_city.svg", thumbnail: { source: "https://thumb.wikimedia.org/arms.png", width: 960, height: 960 } },
				{ pageid: 14, ns: 0, title: "Tiny plaque", index: 4, pageimage: "Plaque.jpg", thumbnail: { source: "https://thumb.wikimedia.org/plaque.jpg", width: 120, height: 90 } },
				{ pageid: 15, ns: 0, title: "Tennis championships", index: 5 },
				{ pageid: 16, ns: 0, title: "Finance district", index: 6, pageimage: "Finance_district_logo.png", thumbnail: { source: "https://thumb.wikimedia.org/logo.png", width: 960, height: 300 } },
				{ pageid: 17, ns: 0, title: "Insecure", index: 7, pageimage: "Plain.jpg", thumbnail: { source: "http://example.org/plain.jpg", width: 960, height: 700 } },
				{ pageid: 18, ns: 0, title: "Borough", index: 8, pageimage: "Borough_locator_map.png", thumbnail: { source: "https://thumb.wikimedia.org/map.png", width: 960, height: 700 } }
			]
		}
	};

	it("takes each article's lead picture in the search's order, less flags, maps, logos and thumbnails", () => {
		expect(foundImages(NEARBY)).toEqual([
			{ file: "Grand tower.jpg", src: "https://upload.wikimedia.org/wikipedia/en/1/12/Grand_tower.jpg", caption: "Grand Tower" },
			{ file: "Old pier at dusk.jpg", src: "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/Old_pier_at_dusk.jpg/960px-Old_pier_at_dusk.jpg?utm_source=en.wikipedia.org", caption: "Old Pier" }
		]);
		for (const nothing of [null, {}, { query: {} }, { query: { pages: {} } }, "You are making too many requests"]) expect(foundImages(nothing)).toEqual([]);
		// What it keeps, the ledger keeps.
		const kept = normalizeLocation({ lat: 0, lon: 0, images: foundImages(NEARBY).map((image, index) => ({ id: `i${index}`, ...image })) }).images;
		expect(kept.map((image) => image.src)).toEqual(foundImages(NEARBY).map((image) => image.src));
	});

	it("offers the place's own picture first, then those nearby in their order, each once", () => {
		const named = [{ file: "City skyline.jpg", src: "https://thumb.wikimedia.org/skyline.jpg", caption: "The City" }];
		const nearby = [...foundImages(NEARBY), { ...named[0], caption: "Skyline again" }];
		expect(rankImages(named, nearby).map((image) => image.caption)).toEqual(["The City", "Grand Tower", "Old Pier"]);
		expect(rankImages([], nearby).map((image) => image.caption)).toEqual(["Grand Tower", "Old Pier", "Skyline again"]);
		expect(rankImages(named, nearby, 2)).toHaveLength(2);
		expect(rankImages([], [])).toEqual([]);
	});

	it("credits each picture to its maker and licence, in plain words", () => {
		const url = new URL(imageCreditsUrl(["Old pier at dusk.jpg", "Grand tower.jpg"])).searchParams;
		expect(url.get("titles")).toBe("File:Old pier at dusk.jpg|File:Grand tower.jpg");
		expect(url.get("prop")).toBe("imageinfo");
		expect(url.get("iiprop")).toBe("extmetadata|url");
		const credits = imageCredits({
			query: {
				pages: [
					{ title: "File:Old pier at dusk.jpg", imagerepository: "shared", imageinfo: [{ descriptionurl: "https://commons.wikimedia.org/wiki/File:Old_pier_at_dusk.jpg", extmetadata: { Artist: { value: "<a href=\"//commons.wikimedia.org/wiki/User:Someone\">A. <b>Someone</b></a>" }, LicenseShortName: { value: "CC BY-SA 4.0" } } }] },
					// One kept on Wikipedia itself, with nothing said of its maker.
					{ title: "File:Grand tower.jpg", imagerepository: "local", imageinfo: [{ descriptionurl: "https://en.wikipedia.org/wiki/File:Grand_tower.jpg", extmetadata: {} }] },
					{ title: "File:Odd.jpg", imageinfo: [{ descriptionurl: "javascript:alert(1)", extmetadata: { LicenseShortName: { value: "Public domain" } } }] },
					{ title: "File:Missing.jpg", missing: true }
				]
			}
		});
		expect(credits.get("Old pier at dusk.jpg")).toEqual({ credit: "A. Someone · CC BY-SA 4.0 · Wikimedia Commons", link: "https://commons.wikimedia.org/wiki/File:Old_pier_at_dusk.jpg" });
		expect(credits.get("Grand tower.jpg")).toEqual({ credit: "Wikipedia", link: "https://en.wikipedia.org/wiki/File:Grand_tower.jpg" });
		expect(credits.get("Odd.jpg")).toEqual({ credit: "Public domain · Wikipedia", link: "" });
		expect(credits.has("Missing.jpg")).toBe(false);
		expect(imageCredits(null).size).toBe(0);
	});

	it("waits as long as a refusal asks before trying again, within reason", () => {
		expect(retryWait("6")).toBe(6000);
		expect(retryWait(null)).toBe(5000);
		expect(retryWait("soon")).toBe(5000);
		expect(retryWait("0")).toBe(5000);
		expect(retryWait("3600")).toBe(MAX_RETRY_WAIT);
	});

	it("reads markup as plain words", () => {
		expect(plainText("<a href=\"x\">Tom &amp; <i>Ann</i></a>\n&nbsp;O&#39;Neil")).toBe("Tom & Ann O'Neil");
		expect(plainText("<script>alert(1)</script>")).toBe("alert(1)");
		expect(plainText(null)).toBe("");
		// Decoded once: an entity written out in the text stays as written.
		expect(plainText("Foo &amp;lt;bar&amp;gt; &amp;amp; co")).toBe("Foo &lt;bar&gt; &amp; co");
	});
});
