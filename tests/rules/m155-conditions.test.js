/**
 * M155: conditions at a glance (module/rules/condition-tips.js). The token HUD's list (p342–344's conditions and the
 * stances of p359 and p363), the pictures of their own for Shaken I–IV (p344), smoke (Table 5.14, p353) and Cheap Shot
 * (p357), each condition's tooltip from its numbers, the rounds left and typed, and the part conditions play in a
 * character's numbers.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CHEAP_SHOT_STATUSES, CONDITIONS, SHAKEN, conditionIcon } from "../../module/rules/conditions.js";
import {
	BOOK_CONDITIONS, CONDITION_PAGES, HUD_STANCES, HUD_STATUSES, TIP_LINE_KEYS, conditionEnds, conditionNumbers, conditionTip,
	handRounds, onHud, roundsLeft, statusOrder
} from "../../module/rules/condition-tips.js";
import { SYSTEM_PATH } from "../../module/system-id.js";

const ROOT = join(import.meta.dirname, "..", "..");
const en = JSON.parse(readFileSync(join(ROOT, "languages", "en.json"), "utf8"));
const SMOKE = ["smokeLight", "smokeModerate", "smokeDense"];

/** A tip's lines, by key. */
const keys = (id, options) => conditionTip(id, options).lines.map((line) => line.key);
const lineOf = (id, key, options) => conditionTip(id, options).lines.find((line) => line.key === key);

describe("the token HUD's statuses (M155 item 1)", () => {
	it("lists the book's 44 conditions in its order, then the two stances (p342–344, p359, p363)", () => {
		expect(BOOK_CONDITIONS).toHaveLength(44);
		expect([...BOOK_CONDITIONS]).toEqual([...BOOK_CONDITIONS].sort((a, b) => a.localeCompare(b)));
		expect(HUD_STATUSES).toEqual([...BOOK_CONDITIONS, "fightDefensively", "totalDefense"]);
		for (const id of HUD_STATUSES) expect(CONDITIONS, id).toHaveProperty(id);
	});

	it("leaves out every mark of the system's, and only the stances among the not-conditions are on it", () => {
		for (const [id, condition] of Object.entries(CONDITIONS)) {
			if (condition.notCondition) expect(onHud(id), id).toBe(HUD_STANCES.includes(id));
		}
		// Not marked notCondition, as Regroup counts them, but not the book's conditions either.
		const offBook = Object.keys(CONDITIONS).filter((id) => !CONDITIONS[id].notCondition && !onHud(id));
		expect(offBook.sort()).toEqual(["broken", "burning", ...SMOKE].sort());
		expect(onHud("cheapShotStr")).toBe(false);
		expect(onHud("shaken3")).toBe(true);
	});

	it("registers every status once, the HUD's first", () => {
		const order = statusOrder();
		expect(order).toHaveLength(Object.keys(CONDITIONS).length);
		expect(new Set(order).size).toBe(order.length);
		expect(order.slice(0, HUD_STATUSES.length)).toEqual([...HUD_STATUSES]);
	});
});

describe("the conditions' pictures (M155 item 1)", () => {
	const own = [...SHAKEN, ...SMOKE, ...CHEAP_SHOT_STATUSES];

	it("gives Shaken I–IV, the smoke densities and the Cheap Shot marks a picture each", () => {
		expect(new Set(own.map((id) => CONDITIONS[id].img)).size).toBe(own.length);
		for (const id of own) {
			expect(CONDITIONS[id].img, id).toBe(conditionIcon(id));
			// No other status shares it.
			expect(Object.keys(CONDITIONS).filter((other) => CONDITIONS[other].img === CONDITIONS[id].img), id).toEqual([id]);
		}
	});

	it("ships the system's pictures, plain white strokes as core's are", () => {
		for (const id of own) {
			const file = join(ROOT, CONDITIONS[id].img.slice(SYSTEM_PATH.length + 1));
			expect(existsSync(file), file).toBe(true);
			const svg = readFileSync(file, "utf8");
			expect(svg, id).toMatch(/<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
			expect(svg, id).not.toMatch(/<text|<image/);
			// An SVG loaded by an img tag is parsed strictly: no doubled hyphens in its comment.
			expect(svg.replace(/^<!--|-->/g, "").includes("--"), id).toBe(false);
		}
	});

	it("draws no two of the HUD's statuses alike", () => {
		const images = HUD_STATUSES.map((id) => CONDITIONS[id].img);
		expect(new Set(images).size).toBe(images.length);
	});
});

describe("conditionTip (M155 item 2)", () => {
	it("gives each status a page: the book's on p342–344", () => {
		for (const id of Object.keys(CONDITIONS)) expect(CONDITION_PAGES[id], id).toBeGreaterThan(0);
		expect(CONDITION_PAGES.baffled).toBe(342);
		expect(CONDITION_PAGES.drunk).toBe(343);
		expect(CONDITION_PAGES.flatFooted).toBe(344);
		expect(CONDITION_PAGES.vulnerable).toBe(344);
		expect(CONDITION_PAGES.totalDefense).toBe(363);
		expect(conditionTip("sickened").page).toBe(344);
	});

	it("reads sickened's −2 with attacks, skills, damage and saves (p344)", () => {
		const tip = conditionTip("sickened");
		expect(tip.lines).toEqual([
			{ key: "attack", data: { value: -2 } }, { key: "skill", data: { value: -2 } },
			{ key: "save", data: { value: -2 } }, { key: "damage", data: { value: -2 } }
		]);
		expect(tip.implies).toEqual([]);
		expect(tip.ends).toBeNull();
	});

	it("reads shaken IV's spent dice and −4, and what it brings (p344)", () => {
		const tip = conditionTip("shaken4");
		expect(keys("shaken4")).toEqual(["attack", "noDice"]);
		expect(tip.lines[0].data.value).toBe(-4);
		expect(tip.implies).toEqual(["shaken3"]);
		expect(lineOf("shaken2", "diceSurcharge").data.value).toBe(1);
		expect(lineOf("shaken2", "initiative").data.value).toBe(-4);
		expect(lineOf("shaken3", "saves").data).toEqual({ value: -4, save: "reflex" });
		expect(lineOf("shaken1", "skillAttributes").data).toEqual({ value: -4, attribute: "cha" });
	});

	it("reads what attackers gain and how a condition bars movement (p342, p344)", () => {
		expect(lineOf("prone", "meleeAttack").data.value).toBe(-2);
		expect(lineOf("prone", "attackersRangedFar").data.value).toBe(-2);
		expect(lineOf("prone", "bar").data).toEqual({ bar: "crawl", actions: [] });
		expect(lineOf("helpless", "attackersInMelee").data.value).toBe(4);
		const blinded = conditionTip("blinded");
		expect(lineOf("blinded", "targetDefense").data.value).toBe(8);
		expect(blinded.lines.filter((line) => line.key === "tags")[0].data).toEqual({ value: -8, tag: "VIS" });
		expect(lineOf("blinded", "caps").data).toEqual({ value: -20, tag: "VIS" });
		expect(keys("blinded")).toContain("speedHalf");
		expect(blinded.implies).toEqual(["vulnerable"]);
		expect(keys("vulnerable")).toEqual(["vulnerable"]);
	});

	it("reads what a condition bars (p343–344)", () => {
		expect(keys("dazed")).toEqual(["bar"]);
		expect(lineOf("dazed", "bar").data.bar).toBe("noActions");
		const held = conditionTip("held").lines.filter((line) => line.key === "bar").map((line) => line.data.bar);
		expect(held).toEqual(["immobile", "attacksOnly", "barredActions"]);
		expect(lineOf("nauseated", "finalAttacks").data.value).toBe(1);
		expect(lineOf("nauseated", "noTag").data.tag).toBe("CNC");
		expect(keys("enraged")).toEqual(expect.arrayContaining(["rageOpponent", "noCheck", "noTag", "bar"]));
		expect(keys("frenzied")).toEqual(["rageCharacter"]);
		expect(lineOf("paralyzed", "noAttribute").data.attribute).toBe("str");
		expect(lineOf("incompetent", "noSkills")).toBeTruthy();
		expect(lineOf("balancing", "loseDexUnder").data).toEqual({ skill: "acrobatics", ranks: 5 });
		expect(lineOf("deafened", "aimedCaps").data).toEqual({ value: -20, tag: "LNG" });
	});

	it("says how a status ends of itself: the round, the scene or the fight", () => {
		expect(conditionEnds("readyStanceHit")).toBe("round");
		expect(conditionEnds("cheapShotStr")).toBe("scene");
		expect(conditionEnds("flatFooted")).toBe("fight");
		expect(conditionEnds("totalDefense")).toBe("fight");
		expect(conditionEnds("bleeding")).toBeNull();
		expect(conditionEnds("nothing")).toBeNull();
		expect(conditionTip("blackCat").ends).toBe("scene");
	});

	it("adds the numbers a held status's effect carries (an Atemi's point, a doubled Cheap Shot; p190, p357)", () => {
		expect(conditionTip("atemi").lines).toEqual([]);
		expect(conditionTip("atemi", { adds: [{ attributes: { dex: -1 } }] }).lines).toEqual([{ key: "attributes", data: { value: -1, attribute: "dex" } }]);
		expect(lineOf("cheapShotDex", "skillAttributes", { adds: [{ skillAttributes: { dex: -2 } }] }).data.value).toBe(-4);
		expect(lineOf("undermined", "initiative", { adds: [{ initiative: -3 }, null] }).data.value).toBe(-3);
	});

	it("names nothing it doesn't hold, and nothing for an unknown id", () => {
		expect(conditionTip("nothing")).toBeNull();
		expect(conditionTip("fixated").lines).toEqual([]);
	});

	it("gives only line keys it lists, each worded in en.json", () => {
		const words = en.spycraft.conditionTips;
		for (const key of TIP_LINE_KEYS) expect(words.lines, key).toHaveProperty(key);
		const tags = new Set();
		for (const id of Object.keys(CONDITIONS)) {
			for (const line of conditionTip(id).lines) {
				if (line.key === "bar") expect(en.spycraft.turnPanel.bars, `${id}: ${line.data.bar}`).toHaveProperty(line.data.bar);
				else expect(TIP_LINE_KEYS, `${id}: ${line.key}`).toContain(line.key);
				if (line.data.tag) tags.add(line.data.tag);
				if (line.data.check) expect(en.spycraft.checks, line.data.check).toHaveProperty(line.data.check);
				if (line.data.skill) expect(en.spycraft.skills, line.data.skill).toHaveProperty(line.data.skill);
			}
			const ends = conditionTip(id).ends;
			if (ends) expect(words.ends, id).toHaveProperty(ends);
		}
		for (const tag of tags) expect(words.tags, tag).toHaveProperty(tag);
	});
});

describe("rounds (M155 item 3)", () => {
	it("counts a timed status's whole rounds left, up", () => {
		expect(roundsLeft({ units: "rounds", remaining: 2.4 })).toBe(3);
		expect(roundsLeft({ units: "rounds", remaining: 0 })).toBe(0);
		expect(roundsLeft({ units: "rounds", remaining: -1 })).toBe(0);
		expect(roundsLeft({ units: "turns", remaining: 1 })).toBe(1);
		expect(roundsLeft({ remaining: 4 })).toBe(4);
	});

	it("reads what's left in seconds against the round's length", () => {
		expect(roundsLeft({ units: "seconds", secondsRemaining: 18 }, { roundTime: 6 })).toBe(3);
		expect(roundsLeft({ units: "seconds", secondsRemaining: 18 })).toBeNull();
	});

	it("gives none for a status with no end", () => {
		expect(roundsLeft({ units: "rounds", remaining: 3 }, { temporary: false })).toBeNull();
		expect(roundsLeft(null)).toBeNull();
		expect(roundsLeft({ units: "rounds", remaining: Infinity })).toBeNull();
	});

	it("takes a whole number of rounds typed, and empty for until removed", () => {
		expect(handRounds("3")).toBe(3);
		expect(handRounds(" 2 ")).toBe(2);
		expect(handRounds(4.7)).toBe(4);
		expect(handRounds("")).toBeNull();
		expect(handRounds(null)).toBeNull();
		expect(handRounds("0")).toBeNull();
		expect(handRounds("-2")).toBeNull();
		expect(handRounds("lots")).toBeNull();
	});
});

describe("conditionNumbers (M155 item 4)", () => {
	it("lists the parts conditions play, leaving out those they don't touch", () => {
		expect(conditionNumbers({
			defense: -3, initiative: 0, saves: { fortitude: 0, reflex: -4, will: -4 }, attacks: { unarmed: -2, melee: -2, ranged: 0 }
		})).toEqual([
			{ key: "defense", group: "defense", value: -3 },
			{ key: "reflex", group: "save", value: -4 },
			{ key: "will", group: "save", value: -4 },
			{ key: "unarmed", group: "attack", value: -2 },
			{ key: "melee", group: "attack", value: -2 }
		]);
	});

	it("is empty with no conditions, and keeps a stance's bonus (p363)", () => {
		expect(conditionNumbers()).toEqual([]);
		expect(conditionNumbers({ defense: 4 })).toEqual([{ key: "defense", group: "defense", value: 4 }]);
		expect(conditionNumbers({ initiative: "x" })).toEqual([]);
	});

	it("words every part in en.json", () => {
		const numbers = en.spycraft.conditionTips.numbers;
		for (const key of ["line", "defense", "initiative", "unarmed", "melee", "ranged", "conditions"]) expect(numbers, key).toHaveProperty(key);
	});
});
