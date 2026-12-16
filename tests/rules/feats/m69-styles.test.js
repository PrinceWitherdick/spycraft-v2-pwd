/**
 * M69: style moves, third pass. Each feat's rules are read from the packs and held to its page.
 */
import { describe, expect, it } from "vitest";
import { derivedModifiers } from "../../../module/rules/feat-rules.js";
import { effectsOf, rulesOf } from "./feat-data.js";

const rule = (rules, id) => rules.find((entry) => entry.id === id);
const notes = (rules) => rules.filter((entry) => entry.kind === "note").map((entry) => entry.id);

describe("tricks that move first (p179, p181, p187, p189)", () => {
	it("Roll moves 5 ft.; Leap and Shadow Walk the Speed, passing freely; Driving Punch and Spear Charge the Speed, 10 ft. toward", () => {
		expect(rule(rulesOf(["rolling-basics"]), "roll").moveFirst).toEqual({ feet: 5 });
		expect(rule(rulesOf(["rolling-moves"]), "leap").moveFirst).toEqual({ speed: true, through: true });
		expect(rule(rulesOf(["spirit-supremacy"]), "shadowWalk")).toMatchObject({ actions: ["pummel"], moveFirst: { speed: true, through: true } });
		expect(rule(rulesOf(["boxing-supremacy"]), "drivingPunch")).toMatchObject({ time: "full", moveFirst: { speed: true, toward: 10 } });
		expect(rule(rulesOf(["spear-basics"]), "spearCharge")).toMatchObject({ group: "melee", time: "full", moveFirst: { speed: true, toward: 10 } });
		for (const [file, note] of [["rolling-basics", "rollNote"], ["rolling-moves", "leapNote"], ["spirit-supremacy", "shadowWalkNote"],
			["boxing-supremacy", "drivingPunchNote"], ["spear-basics", "spearChargeNote"]]) expect(notes(rulesOf([file]))).not.toContain(note);
	});

	it("Cleave Supremacy steps before a cleave attack, which Cleave Basics and Mastery mark", () => {
		expect(effectsOf(rulesOf(["cleave-supremacy"]), "actor", {}).cleaveStep).toBe(true);
		expect(rule(rulesOf(["cleave-basics"]), "cleave").cleave).toBe(true);
		expect(rule(rulesOf(["cleave-mastery"]), "cleave").cleave).toBe(true);
		expect(notes(rulesOf(["cleave-supremacy"]))).toEqual([]);
	});
});

describe("stances (p181, p186–187, p189–191)", () => {
	it("Coiled Stance has 2 bonus steps; Forward Stance holds to the bonus step", () => {
		expect(rule(rulesOf(["brawling-basics"]), "coiled").steps).toBe(2);
		expect(rule(rulesOf(["rolling-basics"]), "forward").speedMax).toBe(5);
	});

	it("Guard Stance rules out Runs and Acrobatics/Tumble; Open Stance Runs", () => {
		expect(rule(rulesOf(["vital-points-basics"]), "guard")).toMatchObject({ noRun: true, bars: ["acrobatics.tumble"] });
		expect(rule(rulesOf(["wrestling-basics"]), "open").noRun).toBe(true);
	});

	it("Open Stance answers a miss with a free Grapple or Trip, once a round between them", () => {
		const open = rulesOf(["wrestling-basics"]);
		for (const [id, maneuver] of [["openGrapple", "grapple"], ["openTrip", "trip"]]) {
			expect(rule(open, id)).toMatchObject({
				kind: "reaction", side: "target", trigger: "miss", attack: false, maneuver, when: { stance: "openStance" },
				uses: { per: "round", max: 1, pool: "openStance" }
			});
		}
	});

	it("Closed Stance gives DR 2 in a shared square; Sticky Fingers DR 5 beside the character under Total Defense", () => {
		const closed = rulesOf(["boxing-basics"]);
		expect(effectsOf(closed, "actor", { stance: "closedStance" }).sharedSquareDr).toBe(2);
		expect(effectsOf(closed, "actor", { stance: "" }).sharedSquareDr).toBeUndefined();
		const sticky = rulesOf(["rolling-supremacy"]);
		expect(effectsOf(sticky, "actor", { statuses: ["totalDefense"] }).adjacentDr).toBe(5);
		expect(effectsOf(sticky, "actor", { statuses: [] }).adjacentDr).toBeUndefined();
		expect(notes(sticky)).toEqual([]);
	});

	it("Whirling Stance guards against flanks by a lower career level", () => {
		const staff = rulesOf(["staff-basics"]);
		expect(effectsOf(staff, "actor", { stance: "whirlingStance" }).levelFlankGuard).toBe(true);
		expect(effectsOf(staff, "actor", { stance: "" }).levelFlankGuard).toBeUndefined();
	});

	it("Striking Stance makes a final melee attack on an opponent who comes near, once a round", () => {
		expect(rule(rulesOf(["polearm-basics"]), "strikingAttack")).toMatchObject({
			kind: "reaction", trigger: "approach", when: { stance: "strikingStance", armed: { kind: "melee" } }, uses: { per: "round", max: 1 }
		});
		expect(notes(rulesOf(["polearm-basics"]))).toEqual([]);
	});

	it("Polearm Basics' +1 to Defense is a gear bonus, which doesn't stack with another (p181; F-126)", () => {
		const rules = rulesOf(["polearm-basics"]);
		expect(rule(rules, "defense")).toMatchObject({ roll: "derived", target: "defense", value: 1, type: "gear" });
		const other = { kind: "modifier", roll: "derived", target: "defense", value: 2, type: "gear", ref: "x" };
		const plain = { kind: "modifier", roll: "derived", target: "defense", value: 1, ref: "y" };
		const context = { armed: [{ kind: "melee", sub: "PA" }] };
		expect(derivedModifiers([...rules, other], context).defense).toBe(2);
		expect(derivedModifiers([...rules, plain], context).defense).toBe(2);
		expect(derivedModifiers(rules, context).defense).toBe(1);
	});
});

describe("attacks (p187, p190)", () => {
	it("Turning Punch doubles the target's dodge; One Finger needs a flat-footed target; Curb Stomp a sprawled one", () => {
		expect(effectsOf(rulesOf(["boxing-supremacy"]), "attack", { trick: "turningPunch", weapon: { kind: "unarmed", melee: true } }).doubleDodge).toBe(true);
		expect(effectsOf(rulesOf(["boxing-supremacy"]), "attack", { trick: "none", weapon: { kind: "unarmed", melee: true } }).doubleDodge).toBeUndefined();
		expect(rule(rulesOf(["vital-points-moves"]), "oneFinger").against).toEqual(["flatFooted"]);
		expect(rule(rulesOf(["dirty-fighting-supremacy"]), "curbStomp")).toMatchObject({ actions: ["coupDeGrace"], coupSprawled: true });
	});

	it("One-Two's and Double Jab's notes go, as the attack already does what they said", () => {
		expect(effectsOf(rulesOf(["brawling-supremacy"]), "attack", { trick: "oneTwo", weapon: { kind: "unarmed", melee: true } }).doubleDamageAt).toBe(4);
		expect(notes(rulesOf(["brawling-supremacy"]))).not.toContain("oneTwoNote");
		expect(notes(rulesOf(["boxing-basics"]))).not.toContain("doubleJabNote");
	});
});
