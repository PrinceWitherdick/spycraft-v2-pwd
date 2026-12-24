import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	MARTIAL_ARTS_STYLES, STYLE_FEATS, STYLE_FEAT_ALIASES, STYLE_TREES, martialArtsStyle, styleProgress, styleReadout, styleSteps, stylesWithFeat
} from "../../module/rules/martial-arts-styles.js";
import { ROOT } from "../../scripts/files.js";
import { fileName } from "../../scripts/parse/documents.js";

const en = JSON.parse(readFileSync(join(ROOT, "languages", "en.json"), "utf8"));
const feat = (name) => JSON.parse(readFileSync(join(ROOT, "packs", "src", "feats", fileName(name)), "utf8"));

describe("the Martial Arts Styles sidebar (p188–189)", () => {
	it("lists ten styles of four feats each, every one named", () => {
		expect(MARTIAL_ARTS_STYLES.map((style) => style.key)).toEqual([
			"aikido", "capoeira", "karate", "kungFu", "judo", "muayThai", "proBoxing", "proWrestling", "savate", "taeKwonDo"
		]);
		for (const style of MARTIAL_ARTS_STYLES) {
			expect(style.feats, style.key).toHaveLength(STYLE_FEATS);
			expect(new Set(style.feats.map((entry) => entry.name)).size, style.key).toBe(STYLE_FEATS);
			expect(typeof en.spycraft.martialArts.styles[style.key], style.key).toBe("string");
		}
	});

	it("names only feats the pack holds: Unarmed Combat feats, but for Savate's two Melee Combat feats and Aikido's Covert one", () => {
		const outside = [];
		for (const style of MARTIAL_ARTS_STYLES) {
			for (const entry of style.feats) {
				const doc = feat(entry.name);
				expect(doc.name, `${style.key}: ${entry.name}`).toBe(entry.name);
				expect(STYLE_TREES, `${style.key}: ${entry.name}`).toContain(doc.system.tree);
				if (doc.system.tree !== "unarmedCombat") outside.push(`${style.key}: ${entry.name} (${doc.system.tree})`);
			}
		}
		expect(outside).toEqual(["aikido: Equilibrium Basics (covert)", "savate: Fencing Basics (meleeCombat)", "savate: Dueling Basics (meleeCombat)"]);
	});

	it("keeps each style's order as the sidebar gives it", () => {
		const names = (key) => martialArtsStyle(key).feats.map((entry) => entry.name);
		expect(names("aikido")).toEqual(["Wrestling Basics", "Equilibrium Basics", "Submission Moves", "Martial Arts"]);
		expect(names("karate")).toEqual(["Spirit Basics", "Boxing Moves", "Kicking Moves", "Martial Arts"]);
		expect(names("judo")).toEqual(["Submission Basics", "Submission Moves", "Wrestling Moves", "Two-Hit Combo"]);
		expect(names("muayThai")).toEqual(["Dirty Fighting Basics", "Kicking Moves", "Boxing Basics", "Spirit Basics"]);
		expect(names("proBoxing")).toEqual(["Boxing Basics", "Boxing Moves", "Two-Hit Combo", "Martial Arts"]);
		expect(names("proWrestling")).toEqual(["Wrestling Basics", "Wrestling Moves", "Brawling Moves", "Spirit Moves"]);
		expect(names("taeKwonDo")).toEqual(["Kicking Basics", "Kicking Moves", "Rolling Basics", "Two-Hit Combo"]);
	});

	it("reads the three feats the sidebar misnames as the feats they mean", () => {
		expect(STYLE_FEAT_ALIASES).toEqual({ "Kick Basics": "Kicking Basics", "Vital Point Basics": "Vital Points Basics", "Fencing Style": "Fencing Basics" });
		expect(martialArtsStyle("capoeira").feats[1]).toEqual({ name: "Kicking Basics", printed: "Kick Basics" });
		expect(martialArtsStyle("kungFu").feats[2]).toEqual({ name: "Vital Points Basics", printed: "Vital Point Basics" });
		expect(martialArtsStyle("savate").feats.map((entry) => entry.name)).toEqual(["Kicking Basics", "Rolling Moves", "Fencing Basics", "Dueling Basics"]);
		expect(feat("Fencing Basics").system.tree).toBe("meleeCombat");
	});

	it("names the attribute each style's Martial Arts feat is taken with (p188)", () => {
		const options = Object.fromEntries(MARTIAL_ARTS_STYLES.flatMap((style) => style.feats.filter((entry) => entry.option).map((entry) => [style.key, entry.option])));
		expect(options).toEqual({ aikido: "wis", capoeira: "dex", karate: "str", proBoxing: "con" });
	});

	it("marks a style's feats by their step, for a tree to show", () => {
		expect([...styleSteps("savate")]).toEqual([["kicking basics", 1], ["rolling moves", 2], ["fencing basics", 3], ["dueling basics", 4]]);
		expect(styleSteps("nothing").size).toBe(0);
		expect(stylesWithFeat("Two-Hit Combo")).toEqual([{ key: "kungFu", step: 4 }, { key: "judo", step: 4 }, { key: "proBoxing", step: 3 }, { key: "taeKwonDo", step: 4 }]);
		expect(stylesWithFeat("Cleave Basics")).toEqual([]);
	});

	it("says how far along a style an agent is", () => {
		const progress = styleProgress("capoeira", ["Rolling Basics", "rolling moves"]);
		expect(progress.feats.map((entry) => entry.held)).toEqual([true, false, true, false]);
		expect(progress.next).toBe("Kicking Basics");
		expect(progress.complete).toBe(false);
		expect(styleProgress("judo", ["Submission Basics", "Submission Moves", "Wrestling Moves", "Two-Hit Combo"])).toMatchObject({ next: null, complete: true });
		expect(styleProgress("nothing")).toBeNull();
	});

	it("reads a style against a tree's rows: each step's state, the next to learn, and whether it can be taken", () => {
		const rows = [
			{ name: "Rolling Basics", met: true, taken: true },
			{ name: "Kicking Basics", met: false },
			{ name: "Rolling Moves", met: true, taken: true },
			{ name: "Martial Arts", met: true, unknown: true },
			{ name: "Cleave Basics", met: true }
		];
		const readout = styleReadout("capoeira", rows);
		expect(readout.steps).toEqual([
			{ step: 1, name: "Rolling Basics", state: "taken", next: false },
			{ step: 2, name: "Kicking Basics", state: "locked", next: true },
			{ step: 3, name: "Rolling Moves", state: "taken", next: false },
			{ step: 4, name: "Martial Arts", option: "dex", state: "unknown", next: false }
		]);
		expect(readout).toMatchObject({ key: "capoeira", held: 2, total: 4, next: "Kicking Basics", nextState: "locked", complete: false });
		// The next step's prerequisites met.
		expect(styleReadout("capoeira", rows.map((row) => ({ ...row, met: true })))).toMatchObject({ next: "Kicking Basics", nextState: "available" });
		// All four held.
		expect(styleReadout("capoeira", rows.map((row) => ({ ...row, taken: true })))).toMatchObject({ held: 4, next: null, nextState: null, complete: true });
		expect(styleReadout("nothing", rows)).toBeNull();
		expect(styleReadout("", rows)).toBeNull();
	});

	it("reads a style with no agent as plain steps, none next, and a feat not on offer as missing", () => {
		const plain = styleReadout("savate", [{ name: "Kicking Basics", met: true, taken: true }, { name: "Rolling Moves", met: true }], { plain: true });
		expect(plain.steps.map((entry) => [entry.name, entry.state, entry.next])).toEqual([
			["Kicking Basics", "plain", false], ["Rolling Moves", "plain", false], ["Fencing Basics", "missing", false], ["Dueling Basics", "missing", false]
		]);
		expect(plain).toMatchObject({ held: 0, next: null, complete: false });
		// Against an agent, a feat the catalog lacks can still be the next one: the readout says so.
		expect(styleReadout("savate", [{ name: "Kicking Basics", met: true, taken: true }, { name: "Rolling Moves", met: true, taken: true }]))
			.toMatchObject({ held: 2, next: "Fencing Basics", nextState: "missing" });
	});
});
