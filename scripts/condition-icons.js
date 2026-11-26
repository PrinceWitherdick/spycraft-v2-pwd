/**
 * Draw the condition pictures in assets/icons/conditions (M155): Shaken I–IV, the three smoke densities and the seven
 * Cheap Shot weaknesses, which shared one core picture each before. Our own drawings: plain white strokes on nothing,
 * as core's icons/svg are, so the token HUD and the sheet's chips (which use them as a mask) treat them alike.
 *
 *   node scripts/condition-icons.js
 *
 * Needs no network. The letters are strokes, not text, so they look the same whatever fonts the browser has.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./files.js";

/** Each glyph's strokes, as point lists in a unit box (x right, y down). */
const GLYPHS = Object.freeze({
	A: [[[0, 1], [0.5, 0], [1, 1]], [[0.22, 0.6], [0.78, 0.6]]],
	C: [[[1, 0.15], [0.8, 0], [0.2, 0], [0, 0.2], [0, 0.8], [0.2, 1], [0.8, 1], [1, 0.85]]],
	D: [[[0, 0], [0, 1], [0.6, 1], [1, 0.7], [1, 0.3], [0.6, 0], [0, 0]]],
	E: [[[1, 0], [0, 0], [0, 1], [1, 1]], [[0, 0.5], [0.75, 0.5]]],
	H: [[[0, 0], [0, 1]], [[1, 0], [1, 1]], [[0, 0.5], [1, 0.5]]],
	I: [[[0.5, 0], [0.5, 1]], [[0.15, 0], [0.85, 0]], [[0.15, 1], [0.85, 1]]],
	N: [[[0, 1], [0, 0], [1, 1], [1, 0]]],
	O: [[[0.2, 0], [0.8, 0], [1, 0.2], [1, 0.8], [0.8, 1], [0.2, 1], [0, 0.8], [0, 0.2], [0.2, 0]]],
	P: [[[0, 1], [0, 0], [0.75, 0], [1, 0.2], [1, 0.35], [0.75, 0.5], [0, 0.5]]],
	R: [[[0, 1], [0, 0], [0.75, 0], [1, 0.2], [1, 0.35], [0.75, 0.5], [0, 0.5]], [[0.45, 0.5], [1, 1]]],
	S: [[[1, 0.12], [0.8, 0], [0.2, 0], [0, 0.2], [0, 0.35], [0.2, 0.5], [0.8, 0.5], [1, 0.65], [1, 0.8], [0.8, 1], [0.2, 1], [0, 0.88]]],
	T: [[[0, 0], [1, 0]], [[0.5, 0], [0.5, 1]]],
	V: [[[0, 0], [0.5, 1], [1, 0]]],
	W: [[[0, 0], [0.25, 1], [0.5, 0.4], [0.75, 1], [1, 0]]],
	X: [[[0, 0], [1, 1]], [[1, 0], [0, 1]]]
});

/**
 * A line of glyphs, centred on x = 50, as path data.
 * @param {string} text
 * @param {{top: number, height: number, width: number, gap: number}} box
 * @returns {string}
 */
function lettering(text, { top, height, width, gap }) {
	const total = text.length * width + (text.length - 1) * gap;
	const left = 50 - total / 2;
	return [...text].flatMap((letter, index) => GLYPHS[letter].map((stroke) => stroke
		.map(([x, y], at) => `${at ? "L" : "M"}${(left + index * (width + gap) + x * width).toFixed(1)} ${(top + y * height).toFixed(1)}`)
		.join(" "))).join(" ");
}

/**
 * A picture: strokes in white on a 100 × 100 box, with what it shows for a comment and a label.
 * @param {string} label
 * @param {string} body
 */
const svg = (label, body) => `<!-- "${label}" by this system's authors: our own drawing, made by scripts/condition-icons.js.
     The CREDITS.md beside it lists every picture. -->
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100" role="img" aria-label="${label}">`
	+ `<g fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>\n`;

/** A tremor across the top, for shaken. */
const TREMOR = "M8 24 L18 12 L28 34 L38 12 L50 34 L62 12 L72 34 L82 12 L92 24";

/** A cloud, for smoke. */
const CLOUD = "M24 58 C12 58 10 42 22 39 C22 26 40 20 48 30 C54 18 76 20 76 36 C90 36 92 58 78 58 Z";

const PICTURES = {
	...Object.fromEntries(["I", "II", "III", "IV"].map((numeral, index) => [`shaken${index + 1}`, svg(`Shaken ${numeral}`,
		`<path stroke-width="6" d="${TREMOR}"/><path stroke-width="8" d="${lettering(numeral, { top: 48, height: 40, width: 16, gap: 8 })}"/>`)])),
	...Object.fromEntries([["Light", 1], ["Moderate", 2], ["Dense", 3]].map(([name, haze]) => [`smoke${name}`, svg(`${name} smoke`,
		`<path stroke-width="6" d="${CLOUD}"${haze === 3 ? " fill=\"#fff\"" : ""}/>`
		+ Array.from({ length: haze }, (_, index) => `<path stroke-width="6" d="M${20 + index * 4} ${72 + index * 10} H${80 - index * 4}"/>`).join(""))])),
	...Object.fromEntries([["Str", "STR"], ["Dex", "DEX"], ["Con", "CON"], ["Int", "INT"], ["Wis", "WIS"], ["Cha", "CHA"], ["Speed", "SPD"]]
		.map(([key, letters]) => [`cheapShot${key}`, svg(`Cheap Shot: ${letters}`,
			`<path stroke-width="6" d="${lettering(letters, { top: 18, height: 34, width: 22, gap: 6 })}"/>`
			+ "<path stroke-width=\"7\" d=\"M50 64 V90 M38 79 L50 91 L62 79\"/>")]))
};

const dir = join(ROOT, "assets", "icons", "conditions");
mkdirSync(dir, { recursive: true });
for (const [name, picture] of Object.entries(PICTURES)) writeFileSync(join(dir, `${name}.svg`), picture);
writeFileSync(join(dir, "CREDITS.md"), `# Condition pictures

Our own drawings, not taken from anywhere: white strokes on nothing, as Foundry's own status icons are, for the
conditions that shared one of Foundry's pictures before (M155). \`scripts/condition-icons.js\` draws them all and writes
this list.

${Object.keys(PICTURES).map((name) => `- \`${name}.svg\`: drawn for this system`).join("\n")}
`);
console.log(`Drew ${Object.keys(PICTURES).length} pictures in ${dir}`);
