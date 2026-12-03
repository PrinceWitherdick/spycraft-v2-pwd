/*
 * The book's named pictures, beyond the class portraits and the record logo
 * (module/rules/book-text.js). The GC's optional import (module/importer/book-art.js)
 * saves each to their world's Data folder; nothing here is a picture, only
 * where each one is on the page (docs/LEGAL.md).
 *
 * A "lift" picture is taken out of the page as it's embedded: the importer
 * finds, among the pictures the page paints, the one that lands on the row's
 * box. A "draw" picture is that part of the page drawn, for the rule diagrams,
 * whose labels are text set over the picture.
 *
 * Boxes are [left, top, width, height] in points from the page's top left,
 * on the second printing's 609.45 × 782.36pt pages. Pages are PDF pages
 * (printed page + 2).
 */

/**
 * @typedef {object} BookPicture
 * @property {string} key      "conflict.chase", "diagram.blast", "weapon.smg"
 * @property {number} page     PDF page (printed page + 2)
 * @property {number[]} box    [left, top, width, height] in points from the page's top left
 * @property {"lift"|"draw"} mode  lift: the picture as embedded. draw: render that part of the page.
 * @property {boolean} [clear] lift: turn the white paper around it transparent (clearPaper). Default false.
 * @property {number} [scale]  draw: pixels per point. Default 2.
 */

/** The page's size in points. */
export const PAGE_WIDTH = 609.45;
export const PAGE_HEIGHT = 782.36;

/**
 * The buyer's name and order number are printed as text at every page's foot
 * (y 773–779pt from the top). A drawn box never reaches below this, so a
 * drawn picture can't hold it.
 */
export const WATERMARK_TOP = 765;

/**
 * Least overlap (intersection over union) a painted picture needs with a lift
 * row's box. On several pages a bevelled frame sits around the art and
 * overlaps it by about 0.83, so a lower threshold could save the empty frame.
 */
export const MATCH_OVERLAP = 0.9;

/** Pixels with alpha above this count as part of a picture when trimming. */
const OPAQUE = 8;

/** @param {string} key @param {number} page @param {number[]} box @param {object} [options] @returns {BookPicture} */
const lift = (key, page, box, options = {}) => Object.freeze({ key, page, box: Object.freeze(box), mode: "lift", ...options });
/** @param {string} key @param {number} page @param {number[]} box @returns {BookPicture} */
const draw = (key, page, box) => Object.freeze({ key, page, box: Object.freeze(box), mode: "draw" });

/** @type {readonly BookPicture[]} */
export const BOOK_ART = Object.freeze([
	// One per Dramatic Conflict (chapter 6, p370–394). The Chases and Interrogation sections have no art of their own:
	// chase borrows the motorcycle rider from the chase feats (p177), interrogation the choke hold from the skills (p137).
	lift("conflict.chase", 177, [99, 132, 360, 324]),
	// The face in the machine, not the frame around it at [328, 296, 233, 337].
	lift("conflict.brainwashing", 370, [337, 309, 214, 314]),
	lift("conflict.hacking", 375, [118, 67, 333, 612]),
	lift("conflict.infiltration", 380, [5, 154, 302, 594]),
	lift("conflict.interrogation", 137, [-1, 288, 594, 482]),
	lift("conflict.manhunt", 385, [245, 131, 299, 359]),
	lift("conflict.seduction", 390, [167, 63, 410, 432]),

	// The combat rule diagrams (chapter 5, p328–362), drawn with the labels set over them.
	draw("diagram.lineOfSight", 328, [71, 381, 508, 374]),
	// The range diagram's picture runs under the prose above it and the page's foot; this is the diagram alone.
	draw("diagram.range", 329, [0, 256, 583, 476]),
	draw("diagram.melee", 330, [47, 433, 540, 300]),
	draw("diagram.flanking", 343, [289, 359, 247, 351]),
	draw("diagram.blast", 346, [73, 75, 497, 667]),
	draw("diagram.blastObstructed", 347, [41, 76, 497, 227]),
	draw("diagram.deviation", 348, [73, 377, 247, 374]),
	// Likewise the size chart's, without the page's header and footer strips.
	draw("diagram.size", 350, [5, 75, 604, 660]),
	draw("diagram.strafe", 362, [48, 348, 540, 378]),

	// One per kind of weapon (chapter 4's weapons, p255–275). No caption names a model, so each is used by kind (WEAPON_ART).
	lift("weapon.blade", 255, [99, 497, 315, 310]),
	lift("weapon.compactPistol", 256, [112, 614, 173, 115]),
	lift("weapon.pistol", 256, [352, 581, 167, 159]),
	lift("weapon.smg", 263, [137, 83, 292, 207]),
	// On white paper with no soft mask.
	lift("weapon.boltRifle", 264, [178, 558, 267, 164], { clear: true }),
	lift("weapon.pumpShotgun", 267, [250, 567, 283, 162]),
	lift("weapon.autoShotgun", 267, [58, 513, 243, 160]),
	lift("weapon.assaultRifle", 271, [132, 349, 302, 133]),
	lift("weapon.launcher", 272, [224, 71, 169, 154]),
	lift("weapon.machineGun", 275, [166, 593, 252, 145])
]);

/** The diagrams, in BOOK_ART's order. */
export const DIAGRAM_KEYS = Object.freeze(BOOK_ART.filter((entry) => entry.key.startsWith("diagram.")).map((entry) => entry.key));

/** @param {string} key @returns {BookPicture|null} */
export const bookPicture = (key) => BOOK_ART.find((entry) => entry.key === key) ?? null;

/** The shape of a card in the Create Dramatic Conflict window, width over height. */
export const CONFLICT_CARD_RATIO = 3 / 4;

/**
 * Each Dramatic Conflict picture's crop for its card in the Create Dramatic Conflict window, chosen by Alex on
 * 2026-12-02: `crop` is [left, top, width, height] as fractions of the picture the import saves, which is `size`
 * pixels (wide, high), and each is CONFLICT_CARD_RATIO in pixels. Only numbers: the pictures are the GC's own import.
 * @type {Readonly<Record<string, {size: number[], crop: number[]}>>}
 */
export const CONFLICT_CROPS = Object.freeze({
	brainwashing: Object.freeze({ size: [298, 436], crop: [0, 0.0518, 1, 0.9113] }),
	chase: Object.freeze({ size: [455, 292], crop: [0.1191, 0, 0.4813, 1] }),
	hacking: Object.freeze({ size: [395, 837], crop: [0, 0.4555, 0.8654, 0.5445] }),
	infiltration: Object.freeze({ size: [513, 1260], crop: [0.152, 0.0073, 0.848, 0.4604] }),
	interrogation: Object.freeze({ size: [825, 611], crop: [0.2618, 0, 0.5555, 1] }),
	manhunt: Object.freeze({ size: [381, 482], crop: [0.0108, 0.0531, 0.8526, 0.8986] }),
	seduction: Object.freeze({ size: [907, 888], crop: [0.4384, 0, 0.5616, 0.7649] })
});

/**
 * Where a conflict's picture stands in its card's frame (CONFLICT_CARD_RATIO, clipped) so the frame shows its crop: the
 * picture's width and offsets as percentages of the frame's, its height following its own shape.
 * @param {string} type A conflict type's key.
 * @param {number[]|null} [size] The picture's size in pixels, as it loaded.
 * @returns {{width: number, left: number, top: number}|null} Null when there's no crop for a picture of that size (an
 *   import from before pictures were saved as the page shows them, or another printing), to be shown filling the frame.
 */
export function conflictCrop(type, size) {
	const entry = CONFLICT_CROPS[type];
	if (!entry || !size || size[0] !== entry.size[0] || size[1] !== entry.size[1]) return null;
	const [x, y, w, h] = entry.crop;
	const percent = (n) => Math.round(n * 10000) / 100 || 0;
	return { width: percent(1 / w), left: percent(-x / w), top: percent(-y / h) };
}

/** Each WEAPON_CATEGORIES key with a picture of its kind (module/rules/weapons.js); the rest have none. */
export const WEAPON_ART = Object.freeze({
	edged: "weapon.blade",
	exoticEdged: "weapon.blade",
	backupPistol: "weapon.compactPistol",
	holdoutPistol: "weapon.compactPistol",
	servicePistol: "weapon.pistol",
	lightSmg: "weapon.smg",
	heavySmg: "weapon.smg",
	boltActionRifle: "weapon.boltRifle",
	pumpActionShotgun: "weapon.pumpShotgun",
	semiAutoShotgun: "weapon.autoShotgun",
	assaultRifle: "weapon.assaultRifle",
	rocketLauncher: "weapon.launcher",
	missileLauncher: "weapon.launcher",
	saw: "weapon.machineGun",
	gpmg: "weapon.machineGun",
	hmg: "weapon.machineGun"
});

/**
 * @param {string} [category] A WEAPON_CATEGORIES key.
 * @returns {string|null} The BOOK_ART key of its kind's picture.
 */
export const weaponArtKey = (category) => (Object.hasOwn(WEAPON_ART, category ?? "") ? WEAPON_ART[category] : null);

/**
 * A painted picture's place, from pdf.js's [left, bottom, right, top] (origin bottom left) to [left, top, width, height]
 * from the top left.
 * @param {{box: number[]}} image A PaintedImage.
 * @param {number} pageHeight
 * @returns {number[]}
 */
export function topLeftBox({ box: [left, bottom, right, top] }, pageHeight) {
	return [left, pageHeight - top, right - left, top - bottom];
}

/**
 * Intersection over union of two [left, top, width, height] boxes.
 * @param {number[]} a
 * @param {number[]} b
 * @returns {number} 0–1.
 */
export function overlap([al, at, aw, ah], [bl, bt, bw, bh]) {
	const width = Math.min(al + aw, bl + bw) - Math.max(al, bl);
	const height = Math.min(at + ah, bt + bh) - Math.max(at, bt);
	if (width <= 0 || height <= 0) return 0;
	const shared = width * height;
	return shared / (aw * ah + bw * bh - shared);
}

/**
 * The painted picture that lands on a box, by place alone.
 * @template {{box: number[]}} T
 * @param {T[]} images PaintedImages.
 * @param {number[]} box [left, top, width, height] from the top left.
 * @param {number} pageHeight
 * @returns {T|null} The best overlap, or null when none reaches MATCH_OVERLAP.
 */
export function pictureAt(images, box, pageHeight) {
	let best = null;
	let bestOverlap = 0;
	for (const image of images ?? []) {
		const score = overlap(topLeftBox(image, pageHeight), box);
		if (score > bestOverlap) {
			best = image;
			bestOverlap = score;
		}
	}
	return bestOverlap >= MATCH_OVERLAP ? best : null;
}

/**
 * A box to draw, kept inside the page and above WATERMARK_TOP.
 * @param {number[]} box [left, top, width, height] from the top left.
 * @returns {number[]}
 */
export function drawBox([left, top, width, height]) {
	const l = Math.max(0, left);
	const t = Math.max(0, top);
	const r = Math.min(PAGE_WIDTH, left + width);
	const b = Math.min(WATERMARK_TOP, top + height);
	return [l, t, Math.max(0, r - l), Math.max(0, b - t)];
}

/**
 * The part of a picture that isn't clear, to trim a cut-out's empty canvas. Rows are read in from the top and the
 * bottom, then columns from each side between them, each stopping at its first pixel that isn't clear, so an opaque
 * picture costs a row and a column.
 * @param {Uint8ClampedArray} pixels RGBA.
 * @param {number} width
 * @param {number} height
 * @returns {number[]|null} [x, y, width, height] in pixels, or null when every pixel is clear.
 */
export function opaqueBounds(pixels, width, height) {
	const clear = (x, y) => pixels[(y * width + x) * 4 + 3] <= OPAQUE;
	const clearRow = (y) => {
		for (let x = 0; x < width; x++) if (!clear(x, y)) return false;
		return true;
	};
	let top = 0;
	while (top < height && clearRow(top)) top++;
	if (top === height) return null;
	let bottom = height - 1;
	while (clearRow(bottom)) bottom--;
	const clearColumn = (x) => {
		for (let y = top; y <= bottom; y++) if (!clear(x, y)) return false;
		return true;
	};
	let left = 0;
	while (clearColumn(left)) left++;
	let right = width - 1;
	while (clearColumn(right)) right--;
	return [left, top, right - left + 1, bottom - top + 1];
}
