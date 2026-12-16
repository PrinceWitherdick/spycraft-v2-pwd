/**
 * module/rules/core-icons.js: core icons Foundry 14 has and Foundry 13 hasn't (F-004). Core-version glue, no book page.
 * Nothing the system writes names one: not the packs, the parser's icon tables or the code.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT } from "../../scripts/files.js";
import { GEAR_ICONS } from "../../scripts/parse/gear.js";
import { FEAT_ICONS } from "../../scripts/parse/documents.js";
import { V14_ONLY_ICONS, iconsOnBothCores, onBothCores } from "../../module/rules/core-icons.js";

/** Every file under a folder, recursively. */
const filesUnder = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory()
	? filesUnder(join(dir, entry.name))
	: [join(dir, entry.name)]));

const OLD = Object.keys(V14_ONLY_ICONS);

describe("core icons on both cores (F-004)", () => {
	it("puts a core icon both cores have in each one's place, never another v14-only one", () => {
		expect(OLD).toHaveLength(21);
		for (const [old, now] of Object.entries(V14_ONLY_ICONS)) {
			expect(now, old).toMatch(/^icons\/.+\.(webp|svg)$/);
			expect(OLD, old).not.toContain(now);
		}
	});

	it("reads an old path as its replacement and leaves the rest", () => {
		expect(onBothCores("icons/weapons/swords/machete.webp")).toBe("icons/weapons/swords/sword-machete-white.webp");
		expect(onBothCores("icons/svg/sword.svg")).toBe("icons/svg/sword.svg");
		expect(onBothCores(null)).toBeNull();
		const actor = { img: "icons/environment/vehicles/plane.webp", prototypeToken: { texture: { src: "icons/environment/vehicles/plane.webp" } } };
		expect(iconsOnBothCores(actor)).toBe(actor);
		expect(actor.img).toBe("icons/svg/wing.svg");
		expect(actor.prototypeToken.texture.src).toBe("icons/svg/wing.svg");
		expect(iconsOnBothCores({ name: "no picture" })).toEqual({ name: "no picture" });
	});

	it("the parser's icon tables name none of them", () => {
		for (const [key, img] of Object.entries({ ...GEAR_ICONS, ...FEAT_ICONS })) expect(OLD, key).not.toContain(img);
	});

	it("no pack entry or module names one", () => {
		const files = [...filesUnder(join(ROOT, "packs", "src")), ...filesUnder(join(ROOT, "module"))]
			.filter((file) => /\.(json|js)$/.test(file) && !file.endsWith(join("rules", "core-icons.js")));
		const named = files.filter((file) => {
			const text = readFileSync(file, "utf8");
			return OLD.some((old) => text.includes(old));
		});
		expect(named.map((file) => file.slice(ROOT.length + 1))).toEqual([]);
	});
});
