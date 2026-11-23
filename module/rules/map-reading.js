/**
 * Reading the map (M22), the parts that need no canvas: cover from the
 * corners a wall hides, the light a scene's darkness makes, a side's
 * numerical advantage and whether a frightened character is cornered. The
 * canvas work is in module/actions/map-reading.js, each part behind a world
 * setting the GC may turn off; the dialogs start from what the map says and
 * the player or GC may change it.
 */

/**
 * Cover from the corners a wall hides (p347): from the attacker's corner that
 * sees the most of the target, 1 hidden corner of 4 is ¼ cover, 2 is ½, 3 is
 * ¾ and all 4 is total cover.
 * @param {number[]} hidden For each of the attacker's corners, how many of the target's 4 corners a wall hides.
 * @returns {number} A cover step: 0 none, 1 ¼, 2 ½, 3 ¾, 4 total.
 */
export function coverFromCorners(hidden) {
	if (!hidden?.length) return 0;
	return Math.max(0, Math.min(4, Math.min(...hidden)));
}

/**
 * Table 5.14's ambient light (p353): what it does to Vision-tagged checks and
 * to the Defense of a target standing in it, and to the visual range
 * increment. None blinds those who see by light alone.
 */
export const AMBIENT_LIGHT = Object.freeze({
	none: Object.freeze({ check: -8, defense: 8, visual: null }),
	faint: Object.freeze({ check: -4, defense: 4, visual: -60 }),
	dim: Object.freeze({ check: -2, defense: 2, visual: -30 }),
	moderate: Object.freeze({ check: 0, defense: 0, visual: 0 }),
	bright: Object.freeze({ check: 1, defense: -2, visual: 30 })
});

/**
 * The ambient light at a point (Table 5.14): inside a light source's bright
 * radius it's bright, inside its dim radius moderate; elsewhere the scene's
 * darkness sets it, 0 being day and 1 pitch black.
 * @param {object} input
 * @param {number} input.darkness The scene's darkness level, 0–1.
 * @param {"bright"|"dim"|null} [input.lit] Whether a light source reaches the point, and how.
 * @returns {keyof AMBIENT_LIGHT}
 */
export function ambientLight({ darkness = 0, lit = null }) {
	if (lit === "bright") return "bright";
	if (lit === "dim") return "moderate";
	if (darkness >= 0.95) return "none";
	if (darkness >= 0.65) return "faint";
	if (darkness >= 0.35) return "dim";
	return "moderate";
}

/**
 * What light leaves a character who sees in the dark: low-light vision ignores
 * every light penalty but None's (p450).
 * @param {keyof AMBIENT_LIGHT} light
 * @param {boolean} lowLight
 * @returns {{check: number, defense: number, visual: number|null}}
 */
export function lightFor(light, lowLight = false) {
	const entry = AMBIENT_LIGHT[light] ?? AMBIENT_LIGHT.moderate;
	if (!lowLight || light === "none") return entry;
	return { check: Math.max(0, entry.check), defense: Math.min(0, entry.defense), visual: Math.max(0, entry.visual ?? 0) };
}

/**
 * A side's numerical advantage: how many of its able characters there are for
 * each able opponent (2 is 2 to 1). With no able opponents, it's as large as
 * it gets.
 * @param {number} own
 * @param {number} opposed
 * @returns {number}
 */
export function oddsRatio(own, opposed) {
	if (!(own > 0)) return 0;
	return opposed > 0 ? own / opposed : Infinity;
}

/**
 * A side's numerical advantage as feats change the count: a side with Tactical Advantage counts each member as 2
 * characters, once however many hold it (p177); against a side that can't be outnumbered (Ten Against Ten Thousand,
 * p84), no advantage passes 1 to 1.
 * @param {object} input
 * @param {number} input.own
 * @param {number} input.opposed
 * @param {boolean} [input.ownDouble=false]
 * @param {boolean} [input.opposedDouble=false]
 * @param {boolean} [input.opposedUnoutnumbered=false]
 * @returns {number}
 */
export function sideOdds({ own, opposed, ownDouble = false, opposedDouble = false, opposedUnoutnumbered = false }) {
	const ratio = oddsRatio(own * (ownDouble ? 2 : 1), opposed * (opposedDouble ? 2 : 1));
	return opposedUnoutnumbered && opposed > 0 ? Math.min(ratio, 1) : ratio;
}

/**
 * Whether a character is cornered, with nowhere to flee: every square around
 * them is walled off or taken (p344).
 * @param {boolean[]} open For each neighbouring square, whether the character could step into it.
 * @returns {boolean}
 */
export function cornered(open) {
	return open.length > 0 && !open.some(Boolean);
}

/* -------------------------------------------- */
/*  Sight and hearing (Table 5.14)               */
/* -------------------------------------------- */

/** Visual range increments are Wis × 10 ft., hearing ones Wis × 5 ft. (p352). */
export const SENSE_BASE = Object.freeze({ vision: 10, hearing: 5 });

/** How many range increments a character sees and hears out to (p352). */
export const SENSE_INCREMENTS = 10;

/**
 * A penalty at half, rounded down (towards nothing): −15 becomes −7. A bonus is left alone. For the feats that halve a
 * sense's penalties (module/rules/senses.js, M75).
 * @param {number} value
 * @returns {number}
 */
export function halvedPenalty(value) {
	const number = Number(value) || 0;
	return number < 0 ? Math.ceil(number / 2) || 0 : number;
}

/** The smoke statuses' Defense bonus (module/rules/conditions.js), and the row of Table 5.14's "fog (or smoke)" each is. */
const SMOKE_ROWS = Object.freeze({ 1: "light", 2: "moderate", 4: "dense" });

/**
 * Table 5.14's ambient noise (p353): the change to the hearing range increment, in feet, and to Hearing-tagged checks.
 */
export const AMBIENT_NOISE = Object.freeze({
	none: Object.freeze({ hearing: 20, hear: 0 }),
	light: Object.freeze({ hearing: 0, hear: 0 }),
	moderate: Object.freeze({ hearing: -5, hear: -1 }),
	heavy: Object.freeze({ hearing: -10, hear: -2 }),
	extreme: Object.freeze({ hearing: -20, hear: -4 })
});

/**
 * Table 5.14's weather (p353), in the groups the scene's weather flags use (module/rules/vehicles.js HAZARD_WEATHER):
 * the change to the visual and hearing range increments, in feet, to Vision-tagged (`vision`) and Hearing-tagged
 * (`hear`) checks, and to the Defense of a target in it. Rain's hearing change is rain's only (`rainOnly`): snow falls
 * quietly.
 */
export const SENSE_WEATHER = Object.freeze({
	fog: Object.freeze({
		light: Object.freeze({ visual: -10, hearing: 0, vision: -1, hear: 0, defense: 1 }),
		moderate: Object.freeze({ visual: -20, hearing: 0, vision: -2, hear: 0, defense: 2 }),
		dense: Object.freeze({ visual: -40, hearing: 0, vision: -4, hear: 0, defense: 4 })
	}),
	precipitation: Object.freeze({
		light: Object.freeze({ visual: -10, hearing: -5, vision: -1, hear: -1, defense: 1, rainOnly: true }),
		moderate: Object.freeze({ visual: -20, hearing: -10, vision: -2, hear: -2, defense: 2, rainOnly: true }),
		heavy: Object.freeze({ visual: -40, hearing: -20, vision: -4, hear: -4, defense: 4, rainOnly: true })
	}),
	storm: Object.freeze({
		blizzard: Object.freeze({ visual: -60, hearing: 0, vision: -6, hear: 0, defense: 6 }),
		dustStorm: Object.freeze({ visual: -60, hearing: 0, vision: -6, hear: 0, defense: 6 }),
		hurricane: Object.freeze({ visual: -80, hearing: -30, vision: -8, hear: 0, defense: 8 }),
		snowstorm: Object.freeze({ visual: -40, hearing: 0, vision: -4, hear: 0, defense: 4 }),
		thunderstorm: Object.freeze({ visual: -60, hearing: -20, vision: -6, hear: 0, defense: 6 })
	}),
	wind: Object.freeze({
		light: Object.freeze({ visual: 0, hearing: -5, vision: 0, hear: -1, defense: 0 }),
		moderate: Object.freeze({ visual: 0, hearing: -10, vision: 0, hear: -2, defense: 0 }),
		strong: Object.freeze({ visual: 0, hearing: -15, vision: 0, hear: -3, defense: 0 }),
		severe: Object.freeze({ visual: 0, hearing: -30, vision: 0, hear: -6, defense: 0 }),
		tornado: Object.freeze({ visual: 0, hearing: -60, vision: 0, hear: -12, defense: 0 })
	})
});

/**
 * Table 5.14's water (p353), for a character underwater: each clarity row's change to the visual and hearing range
 * increments, in feet, to Vision-tagged (`vision`) and Hearing-tagged (`hear`) checks, and to a target's Defense;
 * then the depth bands, each by its deepest foot, whose rows add to the clarity's. Under the water a character's
 * Hearing-tagged result cap also drops by 20 (the underwater status, module/rules/conditions.js).
 */
export const SENSE_WATER = Object.freeze({
	clarity: Object.freeze({
		crystal: Object.freeze({ visual: 20, hearing: -20, vision: 0, hear: 0, defense: 0 }),
		common: Object.freeze({ visual: 0, hearing: -20, vision: 0, hear: 0, defense: 0 }),
		opaque: Object.freeze({ visual: -10, hearing: -20, vision: -1, hear: 0, defense: 1 }),
		murky: Object.freeze({ visual: -20, hearing: -20, vision: -2, hear: 0, defense: 2 }),
		disturbed: Object.freeze({ visual: -40, hearing: -60, vision: -4, hear: 0, defense: 4 })
	}),
	depth: Object.freeze([
		Object.freeze({ key: "to30", upTo: 30, visual: -20, hearing: 0, vision: -2, hear: 0, defense: 2 }),
		Object.freeze({ key: "to60", upTo: 60, visual: -40, hearing: 0, vision: -4, hear: 0, defense: 4 }),
		Object.freeze({ key: "to90", upTo: 90, visual: -60, hearing: 0, vision: -6, hear: 0, defense: 6 }),
		Object.freeze({ key: "to120", upTo: 120, visual: -80, hearing: 0, vision: -8, hear: 0, defense: 8 }),
		Object.freeze({ key: "past120", upTo: Infinity, visual: -100, hearing: 0, vision: -10, hear: 0, defense: 10 })
	])
});

/** Within this many feet of the surface, the light and weather above still count underwater, at half (p353 †). */
export const SURFACE_REACH = 30;

/**
 * The depth band for a depth: a band's key, or a number of feet.
 * @param {string|number} depth
 * @returns {object} A row of SENSE_WATER.depth; the shallowest for anything unknown.
 */
export function depthBand(depth) {
	const named = SENSE_WATER.depth.find((band) => band.key === depth);
	if (named) return named;
	const feet = Number(depth);
	return SENSE_WATER.depth.find((band) => Number.isFinite(feet) && feet <= band.upTo) ?? SENSE_WATER.depth[0];
}

/**
 * What the light or weather above counts for under the water (p353 †): half within 30 ft. of the surface, each number
 * halved toward nothing; nothing deeper.
 * @param {number} value
 * @param {boolean} near Within 30 ft. of the surface.
 * @returns {number}
 */
export const fromAbove = (value, near) => (near ? Math.trunc((Number(value) || 0) / 2) : 0);

/**
 * @typedef {object} SenseConditions
 * @property {number} visual  The change to the visual range increment, in feet.
 * @property {number} hearing The change to the hearing range increment, in feet.
 * @property {number} vision  The modifier to Vision-tagged checks.
 * @property {number} hear    The modifier to Hearing-tagged checks.
 * @property {number} defense The Defense bonus of a target in it.
 */

/**
 * What a scene's weather and the noise around a character do to their senses (Table 5.14, p353). The weather groups
 * describe one sky, so a storm's row already holds its rain and wind: each column takes the worst the set groups give,
 * rather than adding them up. Noise is a row of its own, and adds. Fog is the table's "fog (or smoke)": smoke the
 * character already stands in (its status's Vision penalty and Defense, module/rules/conditions.js) counts toward the
 * fog's, so the thicker of the two applies once. The smoke also shrinks the visual range increment as its fog row
 * does (M75), by half with Firefighter Training (p208).
 * @param {object} [input]
 * @param {Record<string, string>} [input.weather] Each set group's level, as the scene's weather flags hold them.
 * @param {boolean} [input.snow=false] The rain or snow group is snow.
 * @param {string} [input.noise] An AMBIENT_NOISE key; "" or unknown is light, Table 5.14's baseline.
 * @param {number} [input.smoke=0] The smoke status's Defense bonus where the character stands (1, 2 or 4).
 * @param {boolean} [input.halveSmoke=false] Smoke's visual range penalty falls to half (Firefighter Training, p208).
 * @param {{clarity?: string, depth?: string|number}|null} [input.water] The water a character underwater is in
 *   (SENSE_WATER, M115): its clarity and depth rows add on, and the weather above counts at half within 30 ft. of the
 *   surface, not at all deeper (p353 †).
 * @returns {SenseConditions}
 */
export function senseConditions({ weather = {}, snow = false, noise = "", smoke = 0, halveSmoke = false, water = null } = {}) {
	if (water) return underwaterConditions({ weather, snow, noise, smoke, halveSmoke }, water);
	const rows = [];
	const smokeRow = SENSE_WEATHER.fog[SMOKE_ROWS[smoke]];
	if (smokeRow) rows.push({ visual: halveSmoke ? halvedPenalty(smokeRow.visual) : smokeRow.visual, hearing: 0, vision: 0, hear: 0, defense: 0 });
	for (const [group, level] of Object.entries(weather ?? {})) {
		const row = SENSE_WEATHER[group]?.[level];
		if (!row) continue;
		const quiet = row.rainOnly && snow ? { hearing: 0 } : {};
		// Smoke already counted takes its share off the fog's penalty and Defense.
		const smoked = group === "fog" && smoke > 0
			? { vision: Math.min(0, row.vision + smoke), defense: Math.max(0, row.defense - smoke) }
			: {};
		rows.push({ ...row, ...quiet, ...smoked });
	}
	const worst = (key) => Math.min(0, ...rows.map((row) => row[key]));
	const sound = AMBIENT_NOISE[noise] ?? AMBIENT_NOISE.light;
	return {
		visual: worst("visual"),
		hearing: worst("hearing") + sound.hearing,
		vision: worst("vision"),
		hear: worst("hear") + sound.hear,
		defense: Math.max(0, ...rows.map((row) => row.defense))
	};
}

/**
 * Table 5.14 for a character underwater (p353): the clarity's row and the depth's add up, with what the weather above
 * leaves added on at half within 30 ft. of the surface. The noise above doesn't carry under the water.
 * @param {object} above senseConditions' input, without the water.
 * @param {{clarity?: string, depth?: string|number}} water
 * @returns {SenseConditions}
 */
function underwaterConditions(above, { clarity = "common", depth = "to30" }) {
	const band = depthBand(depth);
	const near = band.upTo <= SURFACE_REACH;
	const weather = senseConditions({ ...above, noise: "light" });
	const rows = [SENSE_WATER.clarity[clarity] ?? SENSE_WATER.clarity.common, band];
	const sum = (key) => rows.reduce((total, row) => total + row[key], 0) + fromAbove(weather[key], near);
	return { visual: sum("visual"), hearing: sum("hearing"), vision: sum("vision"), hear: sum("hear"), defense: sum("defense") };
}

/**
 * A character's visual and hearing range increments (p352, p450): Wis × 10 ft. and Wis × 5 ft., or an improved
 * sense's own base, changed by the light, weather and noise. One that comes to 0 ft. or less is 0: it reaches nothing,
 * as below 0 a character is blinded until it improves (Table 5.14's footnote). Pitch black leaves no visual increment
 * at all (null), which the light's own penalty covers.
 * @param {object} input
 * @param {number} input.wis The Wisdom score.
 * @param {number} [input.vision=0]  An improved vision base, in feet (0 for none).
 * @param {number} [input.hearing=0] An improved hearing base, in feet (0 for none).
 * @param {number} [input.extra=0]   Feet added to both (Keen Senses, p45).
 * @param {number|null} [input.light=0] The light's change to the visual increment; null when it leaves none.
 * @param {SenseConditions} [input.conditions]
 * @returns {{visual: number|null, hearing: number, blinded: boolean}} In feet; 0 for a sense shrunk to nothing, null in
 *   pitch black. `blinded`: the visual increment came to below 0 ft., which blinds until it improves (Table 5.14 *;
 *   M115). Pitch black's missing increment isn't below 0: the light's own row covers it.
 */
export function senseIncrements({ wis, vision = 0, hearing = 0, extra = 0, light = 0, conditions = senseConditions() }) {
	const score = Math.max(0, Number(wis) || 0);
	const reach = (feet) => Math.max(0, feet);
	const raw = light === null ? null : (vision || score * SENSE_BASE.vision) + extra + light + conditions.visual;
	return { visual: raw === null ? null : reach(raw), hearing: reach((hearing || score * SENSE_BASE.hearing) + extra + conditions.hearing), blinded: raw !== null && raw < 0 };
}

/**
 * The range penalty for sensing something some way off (p349, p352): −2 for each increment beyond the first, out to
 * 10 increments. Past the 10th the sense doesn't reach; the penalty stays the 10th's.
 * @param {number|null} feet
 * @param {number|null} increment
 * @returns {{penalty: number, increments: number, out: boolean}}
 */
export function senseRange(feet, increment) {
	if (!increment || !(feet > 0)) return { penalty: 0, increments: 1, out: false };
	const increments = Math.max(1, Math.ceil(feet / increment));
	const counted = Math.min(increments, SENSE_INCREMENTS);
	return { penalty: counted > 1 ? -2 * (counted - 1) : 0, increments, out: increments > SENSE_INCREMENTS };
}

/**
 * A sense's range penalty with some increments' share left out (binoculars ignore the 2nd and 4th visual increments',
 * p214): each increment from the 2nd to the one reached adds −2 (10 at most count), and a listed one no longer does.
 * @param {{penalty: number, increments: number}} range senseRange's.
 * @param {number[]} [ignored] The increments ignored, counted from the 1st.
 * @returns {number}
 */
export function penaltyWithout({ penalty, increments }, ignored = []) {
	if (!penalty || !ignored?.length) return penalty;
	const reached = Math.min(increments, SENSE_INCREMENTS);
	const skipped = new Set(ignored.map(Number).filter((step) => step >= 2 && step <= reached)).size;
	return Math.min(0, penalty + 2 * skipped);
}

/**
 * What the weather, noise and distance do to a skill check (Table 5.14, p352–353). A Vision-tagged check takes the
 * vision side, a Hearing-tagged one the hearing side. A check with both tags (Notice/Awareness, Search/Perception) is
 * made with whichever sense serves better: its better total, and it's out of reach only when both are. A sense shrunk
 * to nothing (an increment of 0) reaches no one some way off; pitch black's missing visual increment is left to the
 * light's penalty, and a sense with no target to measure to takes no range.
 * @param {object} input
 * @param {string[]} input.tags The check's tags.
 * @param {SenseConditions} input.conditions
 * @param {{visual: number|null, hearing: number|null}|null} [input.increments] The roller's, for a check aimed at someone.
 * @param {number|null} [input.feet] How far off the one aimed at stands; null when it isn't known.
 * @param {number} [input.light=0] The light's modifier, which is the vision side's.
 * @param {boolean} [input.halveVisualRange=false] The penalty for the visual range falls to half, rounded down (Wind
 *   Rider's Notice checks, p195; M75).
 * @param {number[]} [input.ignoredVisual] Visual range increments whose penalty doesn't count: binoculars' 2nd and 4th
 *   (p214; M120).
 * @param {number|null} [input.hearingFeet] How far the one aimed at is from where the roller hears, when that isn't
 *   where they stand (a laser microphone's listening point, p279; M145); undefined to use `feet`.
 * @returns {{modifier: number, out: boolean, sense: "vision"|"hearing"|null}}
 */
export function senseCheck({ tags = [], conditions, increments = null, feet = null, light = 0, halveVisualRange = false, ignoredVisual = [], hearingFeet }) {
	const sides = [];
	const side = (sense, modifier, increment, halve = false, ignored = []) => {
		const distance = sense === "hearing" && hearingFeet !== undefined ? hearingFeet : feet;
		const known = distance !== null && distance !== undefined;
		const range = !known || increment === null || increment === undefined ? null : senseRange(distance, increment);
		// Shrunk to nothing, the sense reaches no one who isn't right there.
		const gone = known && increment === 0 && distance > 0;
		const penalty = range ? penaltyWithout(range, ignored) : 0;
		sides.push({ sense, modifier: modifier + (halve ? halvedPenalty(penalty) : penalty), out: gone || Boolean(range?.out) });
	};
	if (tags.includes("VIS")) side("vision", conditions.vision + light, increments?.visual, halveVisualRange, ignoredVisual);
	if (tags.includes("HER")) side("hearing", conditions.hear, increments?.hearing);
	if (!sides.length) return { modifier: 0, out: false, sense: null };
	const usable = sides.filter((entry) => !entry.out);
	const best = (usable.length ? usable : sides).reduce((a, b) => (b.modifier > a.modifier ? b : a));
	return { modifier: best.modifier, out: !usable.length, sense: best.sense };
}
