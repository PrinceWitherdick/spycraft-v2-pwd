/**
 * M90: holds, chokes and clubbing. Each rule is read from the packs and held to its page.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { GRAPPLE_NEEDS, availableTricks, weaponDescriptor } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { NO_GRAPPLE, benefitNeedsMet, grappleRecord, releaseHold, takeHold } from "../../../module/rules/grapple.js";
import {
	CLOBBER, HEAVY_CLUB, SHOT_HOLD, addClobberBar, addShotHold, clobberBars, clobberPenalty, clobberWeaponHits, clubOffered, clubbedShotgun,
	isShotgun, nooseRounds, shotHoldAllowed
} from "../../../module/rules/holds.js";
import { breathSaveDc } from "../../../module/rules/areas.js";
import { effectsOf, rulesOf } from "./feat-data.js";

const DIR = fileURLToPath(new URL("../../../packs/src/", import.meta.url));
const read = (pack) => readdirSync(`${DIR}${pack}`).map((file) => JSON.parse(readFileSync(`${DIR}${pack}/${file}`, "utf8")));
const readOne = (file) => JSON.parse(readFileSync(`${DIR}${file}`, "utf8"));

const notes = (rules) => rules.filter((rule) => rule.kind === "note").map((rule) => rule.text);
const problems = (rules) => rules.flatMap((rule) => ruleProblems(rule, { options: [rule.option].filter(Boolean) }));
const GARROTE = weaponDescriptor({ category: "blunt", subCategory: "PD", hands: 2 }, { name: "Garrote", id: "g" });
const KNIFE = weaponDescriptor({ category: "edged", subCategory: "KN", hands: 1 }, { name: "Knife", id: "k" });

describe("M90 Clobber: a grapple check that clubs and lets go (Battering Blows, p178)", () => {
	const rules = rulesOf(["battering-blows"]);
	const trick = rules.find((rule) => rule.kind === "trick");

	it("is a melee weapon's trick picked with the Grapple action, before the check, with no note", () => {
		expect(notes(rules)).toEqual([]);
		expect(trick).toMatchObject({ key: "clobber", group: "melee", actions: ["grapple"], clobber: true });
		expect(trick.needs).toBeUndefined();
		expect(problems(rules)).toEqual([]);
		// It's offered with a melee weapon's Grapple action, and never as a grapple benefit or a Standard Attack's trick.
		expect(availableTricks(rules, { kind: "melee", action: "grapple" })).toEqual([trick]);
		expect(availableTricks(rules, { kind: "melee" })).toEqual([]);
		expect(availableTricks(rules, { kind: "unarmed", action: "grapple" })).toEqual([]);
		expect(problems([{ ...trick, actions: ["standardAttack"] }])).toContain("clobber goes on a melee weapon's Grapple trick");
	});

	it("takes −2 with a 1-handed weapon and −4 with a 2-handed one", () => {
		expect(CLOBBER).toEqual({ oneHanded: -2, twoHanded: -4 });
		expect(clobberPenalty(1)).toBe(-2);
		expect(clobberPenalty(2)).toBe(-4);
		expect(clobberPenalty(0)).toBe(-2);
	});

	it("deals the weapon's damage again with Darting Weapon, and again with Flashing Weapon", () => {
		const hits = (files) => clobberWeaponHits(effectsOf(rulesOf(files), "actor", {}).clobberHits);
		expect(hits(["battering-blows"])).toBe(1);
		expect(hits(["battering-blows", "darting-weapon"])).toBe(2);
		expect(hits(["battering-blows", "darting-weapon", "flashing-weapon"])).toBe(3);
		expect(clobberWeaponHits(-1)).toBe(1);
		expect(problems(rulesOf(["darting-weapon", "flashing-weapon"]))).toEqual([]);
	});

	it("bars the character's attacks on that opponent for the rest of the round only", () => {
		let bars = addClobberBar([], { attacker: "a", target: "b", round: 2 });
		bars = addClobberBar(bars, { attacker: "a", target: "b", round: 2 });
		expect(bars).toEqual([{ attacker: "a", target: "b", round: 2 }]);
		expect(clobberBars(bars, { attacker: "a", target: "b", round: 2 })).toBe(true);
		expect(clobberBars(bars, { attacker: "a", target: "c", round: 2 })).toBe(false);
		expect(clobberBars(bars, { attacker: "c", target: "b", round: 2 })).toBe(false);
		expect(clobberBars(bars, { attacker: "a", target: "b", round: 3 })).toBe(false);
		// A later round's bar drops the older ones.
		expect(addClobberBar(bars, { attacker: "x", target: "y", round: 3 })).toEqual([{ attacker: "x", target: "y", round: 3 }]);
	});
});

describe("M90 Garrote Basics: mute while held, and Tighten the Noose (p180–181)", () => {
	const rules = rulesOf(["garrote-basics"]);

	it("keeps no note, and mutes only with a readied garrote", () => {
		expect(notes(rules)).toEqual([]);
		expect(problems(rules)).toEqual([]);
		expect(effectsOf(rules, "actor", { armed: [GARROTE] }).garroteMutes).toBe(true);
		expect(effectsOf(rules, "actor", { armed: [KNIFE] }).garroteMutes).toBeUndefined();
		expect(effectsOf(rules, "actor", { armed: [] }).garroteMutes).toBeUndefined();
	});

	it("offers Tighten the Noose once the winner's check is a threat against an opponent they hold", () => {
		const noose = rules.find((rule) => rule.key === "tightenTheNoose");
		expect(noose).toMatchObject({ group: "grapple", needs: "threatHolding", noose: true });
		expect(GRAPPLE_NEEDS).toContain("threatHolding");
		expect(benefitNeedsMet({ holding: true, threat: true }).threatHolding).toBe(true);
		expect(benefitNeedsMet({ holding: true, threat: false }).threatHolding).toBe(false);
		expect(benefitNeedsMet({ holding: false, threat: true }).threatHolding).toBe(false);
	});

	it("chokes as if the breath was held 2 × Con rounds already, so the saves start next round (p351)", () => {
		expect(nooseRounds(12)).toBe(24);
		expect(nooseRounds(-3)).toBe(0);
		expect(breathSaveDc({ rounds: nooseRounds(12), con: 12, previous: 0 })).toBeNull();
		expect(breathSaveDc({ rounds: nooseRounds(12) + 1, con: 12, previous: 0 })).toBe(10);
	});

	it("keeps a garrote's mute in the holder's record, and ends it with the hold", () => {
		const held = takeHold(grappleRecord(NO_GRAPPLE), grappleRecord(null), { holder: "a", held: "b" });
		const holder = { ...held.holder, garroting: ["b"] };
		expect(grappleRecord(holder).garroting).toEqual(["b"]);
		expect(grappleRecord(null).garroting).toEqual([]);
		const freed = releaseHold(holder, held.held, { a: "a", b: "b" });
		expect(freed.a.garroting).toEqual([]);
		expect(freed.a.holding).toEqual([]);
		expect(freed.b.heldBy).toEqual([]);
	});

	it("lets the garrote grapple whatever its hands (p305), and the Assassin holds the new rules", () => {
		const garrote = readOne("weapons/garrote-cal2.json");
		expect(garrote.system.sizeHands).toBe("F/2h");
		expect(garrote.system.rules.find((rule) => rule.key === "grappleWith")).toMatchObject({ kind: "effect", value: true, when: { item: true } });
		expect(problems(garrote.system.rules)).toEqual([]);
		const feat = readOne("feats/garrote-basics.json");
		const assassin = read("npcs").find((doc) => doc.name === "Assassin");
		const copy = assassin.items.find((item) => item.name === "Garrote Basics");
		expect(copy.system.rules).toEqual(feat.system.rules);
		expect(copy.system.rulesVersion).toBe(feat.system.rulesVersion);
	});
});

describe("M90 Trick Shot: a hold in place of lethal damage (p185)", () => {
	const rules = rulesOf(["trick-shot"]);
	const thrown = { weapon: { kind: "hurled", sub: "TW" } };

	it("holds with a non-grenade hurled weapon in place of the damage, and keeps no note", () => {
		expect(notes(rules)).toEqual([]);
		expect(problems(rules)).toEqual([]);
		const effects = effectsOf(rules, "attack", thrown);
		// Its own hold, not a net's hit status that comes with the damage.
		expect(effects.hitStatus).toBeUndefined();
		expect(effects.shotHold).toBe(true);
		expect(effectsOf(rules, "attack", { weapon: { kind: "hurled", sub: "GR" } }).shotHold).toBeUndefined();
	});

	it("only with lethal damage", () => {
		expect(shotHoldAllowed(["lethal"])).toBe(true);
		expect(shotHoldAllowed(["subdual"])).toBe(false);
		expect(shotHoldAllowed([])).toBe(false);
	});

	it("is broken with a half-action Athletics (Str) check against the damage, a round's holds adding up", () => {
		expect(SHOT_HOLD).toEqual({ skill: "athletics", attribute: "str", time: "half" });
		const first = addShotHold(null, { damage: 7, round: 2, combat: "c" });
		expect(first).toEqual({ dc: 7, round: 2, combat: "c" });
		expect(addShotHold(first, { damage: 5, round: 2, combat: "c" }).dc).toBe(12);
		// Another round, or another fight, starts again.
		expect(addShotHold(first, { damage: 5, round: 3, combat: "c" }).dc).toBe(5);
		expect(addShotHold(first, { damage: 5, round: 2, combat: "d" }).dc).toBe(5);
		expect(addShotHold(null, { damage: 4, round: 0, combat: "" })).toEqual({ dc: 4, round: 0, combat: "" });
	});
});

describe("M90 This… is my Boom Stick!: a readied shotgun clubs as a heavy club (p185)", () => {
	const rules = rulesOf(["this-is-my-boom-stick"]);

	it("keeps no note, and lets the character club", () => {
		expect(notes(rules)).toEqual([]);
		expect(problems(rules)).toEqual([]);
		expect(effectsOf(rules, "actor", {}).shotgunClub).toBe(true);
	});

	it("clubs with the heavy club's statistics (p252)", () => {
		const club = readOne("weapons/club-heavy-cal2.json").system;
		expect(HEAVY_CLUB).toMatchObject({ category: club.category, subCategory: club.subCategory, damage: club.damage, errorThreat: club.errorThreat, qualities: club.qualities });
		const shotgun = readOne("weapons/winchester-model-1897-12-gauge-shot-cal3.json").system;
		expect(isShotgun(shotgun.category)).toBe(true);
		expect(isShotgun("blunt")).toBe(false);
		const clubbed = clubbedShotgun({ ...shotgun, ready: "drawn" });
		expect(clubbed).toMatchObject({ ...HEAVY_CLUB, weight: shotgun.weight, sizeHands: shotgun.sizeHands, ready: "drawn", ammo: "", range: "" });
	});

	it("asks only with the shotgun ready, and the target in reach or no one targeted", () => {
		expect(clubOffered({ readied: true, targeted: false, inReach: false })).toBe(true);
		expect(clubOffered({ readied: true, targeted: true, inReach: true })).toBe(true);
		expect(clubOffered({ readied: true, targeted: true, inReach: false })).toBe(false);
		expect(clubOffered({ readied: false, targeted: false, inReach: true })).toBe(false);
	});
});
