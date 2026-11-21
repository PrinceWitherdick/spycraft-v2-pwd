/**
 * M53: the gadget Mechanisms M42 left as notes (p280–282): Burrow, Hidden compartment, Incinerator, Incorporeal and
 * Remote control. Page numbers are PDF pages (printed page + 2).
 */
import { describe, expect, it } from "vitest";
import { EFFECTS } from "../../module/rules/feat-rules.js";
import {
	HIDDEN_COMPARTMENT,
	INCINERATORS,
	INCINERATOR_MURDER,
	PHYSICAL_DAMAGE,
	SOLID_AGAIN_WOUNDS,
	fitsCompartment,
	housingBurrow,
	incinerated,
	incineratorGrade,
	incorporealHit,
	mechanismKind,
	remoteWalk,
	userBurrow
} from "../../module/rules/gadgets.js";
import { standingValue } from "../../module/rules/mission.js";

describe("Burrow (p280, p448)", () => {
	it("is requested for the user or the Housing", () => {
		expect(mechanismKind("Burrow")).toMatchObject({ key: "burrow", activation: true, standing: true, choice: "burrower" });
		expect(EFFECTS.burrow).toEqual({ scope: "actor", merge: "set" });
	});

	it("gives the user the burrow quality unless every Burrow switched on is the Housing's", () => {
		expect(userBurrow(undefined, 14)).toBeNull();
		expect(userBurrow(["housing"], 14)).toBeNull();
		// An unchosen Mechanism leaves its "@pick" as it is: the user.
		expect(userBurrow(["@pick"], 13)).toEqual({ through: 7, sealedUpTo: 6 });
		expect(userBurrow(["housing", "@pick"], 10)).toEqual({ through: 5, sealedUpTo: 6 });
	});

	it("gives the Housing a Strength equal to its Damage save bonus", () => {
		expect(housingBurrow(5)).toEqual({ through: 3, sealedUpTo: 6 });
		expect(housingBurrow(null)).toBeNull();
	});
});

describe("Hidden compartment (p281)", () => {
	it("holds 1 item chosen when requested, found at DC 25 with Notice/Awareness or Search/Perception", () => {
		expect(mechanismKind("Hidden compartment").choice).toBe("stored");
		expect(HIDDEN_COMPARTMENT.dc).toBe(25);
		expect(HIDDEN_COMPARTMENT.checks).toEqual(["notice.awareness", "search.perception"]);
	});

	it("fits an item at least 1 Size smaller than the Housing", () => {
		expect(fitsCompartment("S", "T")).toBe(true);
		expect(fitsCompartment("S", "F")).toBe(true);
		expect(fitsCompartment("S", "S")).toBe(false);
		expect(fitsCompartment("T", "M")).toBe(false);
		expect(fitsCompartment("", "T")).toBeNull();
	});
});

describe("Incinerator (p281)", () => {
	it("reads its grade from the name", () => {
		expect(incineratorGrade("Incinerator, high-grade")).toBe("high");
		expect(incineratorGrade("Incinerator, low-grade")).toBe("low");
	});

	it("destroys and breaks objects by Damage save, and sets the Fortitude DC and fire damage", () => {
		expect(incinerated("high", 10)).toBe("destroyed");
		expect(incinerated("high", 11)).toBe("broken");
		expect(incinerated("high", 20)).toBe("broken");
		expect(incinerated("low", 10)).toBe("broken");
		expect(incinerated("low", 11)).toBe("intact");
		expect(INCINERATORS.low).toMatchObject({ dc: 18, damage: "5d6" });
		expect(INCINERATORS.high).toMatchObject({ dc: 24, damage: "10d6" });
	});

	it("costs a murderer 10 Reputation or $500,000 Net Worth", () => {
		expect(standingValue("reputation", INCINERATOR_MURDER)).toBe(10);
		expect(standingValue("netWorth", INCINERATOR_MURDER)).toBe(500000);
		expect(standingValue("netWorth", INCINERATOR_MURDER, 2)).toBe(1000000);
	});
});

describe("Incorporeal (p281–282)", () => {
	it("is an actor effect, on while switched on", () => {
		expect(mechanismKind("Incorporeal")).toMatchObject({ key: "incorporeal", standing: true });
		expect(EFFECTS.incorporeal).toEqual({ scope: "actor", merge: "any" });
	});

	it("lets physical damage pass through, and nothing else", () => {
		const hit = { amounts: [9], types: ["lethal"] };
		expect(incorporealHit(hit, { incorporeal: true })).toEqual({ hit: null, passed: ["lethal"], sunk: 0 });
		expect(incorporealHit({ amounts: [9] }, { incorporeal: true }).hit, "untyped is lethal").toBeNull();
		for (const type of ["fire", "electric", "laser", "stress", "flash"]) {
			expect(PHYSICAL_DAMAGE, type).not.toContain(type);
			expect(incorporealHit({ amounts: [4], types: [type] }, { incorporeal: true }).hit).toEqual({ amounts: [4], types: [type] });
		}
		expect(incorporealHit({ amounts: [4], types: ["explosive", "fire"] }, { incorporeal: true }).hit.types, "the fire stays").toEqual(["fire"]);
		expect(incorporealHit(hit, { incorporeal: false }).hit).toBe(hit);
	});

	it("still takes harm from within that's no attack: dying, bleeding, smoke, hunger", () => {
		const dying = { amounts: [1], types: ["lethal"], toWounds: true, ignoreDr: true };
		expect(incorporealHit(dying, { incorporeal: true })).toEqual({ hit: dying, passed: [], sunk: 0 });
		const smoke = { amounts: [3], types: ["lethal"], ignoreDr: true };
		expect(incorporealHit(smoke, { incorporeal: true }).hit).toBe(smoke);
	});

	it("is hurt normally by another incorporeal character", () => {
		const hit = { amounts: [9], types: ["lethal"] };
		expect(incorporealHit(hit, { incorporeal: true, fromIncorporeal: true }).hit).toBe(hit);
	});

	it("ignores falling damage, sinking that many feet into what it lands on", () => {
		expect(incorporealHit({ amounts: [17], types: ["falling"] }, { incorporeal: true })).toEqual({ hit: null, passed: ["falling"], sunk: 17 });
	});

	it("drops to −20 wounds with head or torso inside an object when it ends", () => {
		expect(SOLID_AGAIN_WOUNDS).toBe(-20);
	});
});

describe("Remote control (p282)", () => {
	it("gives the Housing a 20-ft. walking Speed at Caliber III", () => {
		expect(remoteWalk(1)).toBeNull();
		expect(remoteWalk(3)).toBe(20);
		expect(mechanismKind("Remote control (with movement)").key).toBe("remoteControl");
	});
});
