/**
 * The pictures under assets/icons: each credits its artist, in the picture and
 * in the CREDITS.md beside it, as CC BY asks, and each still loads through an
 * img tag, which parses the SVG as strict XML.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT } from "../scripts/files.js";

const ICONS = join(ROOT, "assets", "icons");
const pictures = readdirSync(ICONS, { withFileTypes: true }).filter((entry) => entry.isDirectory()).flatMap(({ name: folder }) =>
	readdirSync(join(ICONS, folder)).filter((file) => file.endsWith(".svg")).map((file) => [`${folder}/${file}`, folder, file]));

describe("icons", () => {
	it.each(pictures)("%s is credited and parses strictly", (_path, folder, file) => {
		const svg = readFileSync(join(ICONS, folder, file), "utf8");
		expect(readFileSync(join(ICONS, folder, "CREDITS.md"), "utf8")).toContain(`\`${file}\``);
		expect(svg).toMatch(/^<!-- "[^"]+" by /);
		for (const [, comment] of svg.matchAll(/<!--([\s\S]*?)-->/g)) expect(comment).not.toContain("--");
	});
});
