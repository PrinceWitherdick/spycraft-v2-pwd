/**
 * M62: stances and tricks, second pass. Each feat's rules are read from the packs and held to its page.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { effectsOf, rulesOf } from "./feat-data.js";
import { rollModifiers } from "../../../module/rules/feat-rules.js";

const FEATS = fileURLToPath(new URL("../../../packs/src/feats/", import.meta.url));
const DOCS = readdirSync(FEATS).filter((file) => file.endsWith(".json"))
	.map((file) => JSON.parse(readFileSync(`${FEATS}${file}`, "utf8"))).filter((doc) => doc.system);

const unarmed = { kind: "unarmed", melee: true };
const hammer = { kind: "melee", melee: true, sub: "HM" };
const rule = (rules, id) => rules.find((entry) => entry.id === id);

describe("stances (p178, p185)", () => {
	it("every Melee and Unarmed Combat stance says which attacks keep it", () => {
		const stances = DOCS.filter((doc) => ["meleeCombat", "unarmedCombat"].includes(doc.system.tree))
			.flatMap((doc) => doc.system.rules.filter((entry) => entry.kind === "stance").map((entry) => ({ tree: doc.system.tree, attacks: entry.attacks })));
		expect(stances.length).toBeGreaterThan(20);
		for (const stance of stances) expect(stance.attacks).toBe(stance.tree === "meleeCombat" ? "melee" : "unarmed");
	});

	it("Power Stance counts the Strength score; Prone Stance keeps going prone and drops the prone penalty (p180, p190)", () => {
		const power = rulesOf(["great-sword-basics"], { context: { score: { str: 16 } } });
		expect(power.find((entry) => entry.kind === "stance").enterInitiative).toBe(16);
		const prone = rulesOf(["submission-basics"]);
		expect(prone.find((entry) => entry.kind === "stance")).toMatchObject({ endsOn: ["helpless"] });
		expect(effectsOf(prone, "actor", { stance: "proneStance" }).sprawlProne).toBe(true);
		expect(effectsOf(prone, "actor", { stance: "" }).sprawlProne).toBeUndefined();
		const context = { stance: "proneStance", statuses: ["prone"], weapon: unarmed };
		expect(rollModifiers(prone, "attack", context).modifiers.map((entry) => entry.value)).toContain(2);
		expect(rollModifiers(prone, "attack", { ...context, statuses: [] }).modifiers).toHaveLength(0);
	});

	it("Closed Stance and Equilibrium Supremacy let their holder end a move in an opponent's square (p186, p196)", () => {
		const closed = rulesOf(["boxing-basics"]);
		expect(effectsOf(closed, "actor", { stance: "closedStance" }).shareOpponentSquare).toBe(true);
		expect(effectsOf(closed, "actor", { stance: "" }).shareOpponentSquare).toBeUndefined();
		expect(effectsOf(rulesOf(["equilibrium-supremacy"], { context: { featCount: { covert: 5 } } }), "actor", {}).shareOpponentSquare).toBe(true);
	});

	it("Furious and Forward Stance, and Dueling Supremacy, move the count (p179–180, p189)", () => {
		expect(effectsOf(rulesOf(["club-basics"]), "attack", { stance: "furiousStance", weapon: { kind: "melee", melee: true, sub: "CL" } }).attackInitiative).toBe(1);
		expect(effectsOf(rulesOf(["club-basics"]), "attack", { stance: "", weapon: { kind: "melee", melee: true } }).attackInitiative).toBeUndefined();
		expect(effectsOf(rulesOf(["rolling-basics"]), "attack", { stance: "forwardStance", weapon: unarmed }).hitInitiative).toBe(1);
		expect(effectsOf(rulesOf(["dueling-supremacy"]), "attack", { weapon: hammer }).hitInitiative).toBe(1);
		expect(effectsOf(rulesOf(["dueling-supremacy"]), "attack", { weapon: unarmed }).hitInitiative).toBeUndefined();
	});

	it("Dueling Mastery costs an adjacent miss 2 and keeps an unarmed stance with a melee weapon (p180)", () => {
		expect(effectsOf(rulesOf(["dueling-mastery"]), "actor", {})).toMatchObject({ missedInitiative: -2, meleeInUnarmedStance: true });
	});
});

describe("pushes, shifts and dodges (p180–181, p185, p187, p189–190)", () => {
	it("Driving Stance, Palm Strike, Hurricane Kick and This… is my Boom Stick! push 5 ft.", () => {
		expect(rule(rulesOf(["hammer-basics"]), "drivingPush")).toMatchObject({ kind: "onHit", push: 5 });
		expect(rule(rulesOf(["spirit-basics"]), "palmStrikePush")).toMatchObject({ kind: "onHit", push: 5 });
		expect(rule(rulesOf(["kicking-supremacy"]), "hurricaneKickPush")).toMatchObject({ kind: "onHit", push: 5, pushOnce: true });
		expect(rule(rulesOf(["this-is-my-boom-stick"]), "push")).toMatchObject({ kind: "onHit", push: 5, when: { weapon: { proficiency: "shotgun" } } });
	});

	it("shifts go where the book says", () => {
		expect(rule(rulesOf(["sword-basics"]), "sweep")).toMatchObject({ trigger: "hit", shift: "farSide", attack: false });
		expect(rule(rulesOf(["kicking-basics"]), "shiftingShift")).toMatchObject({ trigger: "threat", shift: "farSide" });
		expect(rule(rulesOf(["knife-basics"]), "circlingShift")).toMatchObject({ trigger: "attack", shift: "step" });
		expect(rule(rulesOf(["polearm-basics"]), "fendShift")).toMatchObject({ trigger: "attack", shift: "step" });
		expect(rule(rulesOf(["kicking-moves"]), "backFlipShift")).toMatchObject({ trigger: "hit", shift: "step" });
		expect(rule(rulesOf(["rolling-moves"]), "circleShift")).toMatchObject({ trigger: "hit", shift: "besideTarget" });
		expect(rule(rulesOf(["hammer-basics"]), "drivingFollow")).toMatchObject({ trigger: "hit", shift: "step" });
	});

	it("Back Flip's +1 dodge is against everyone, Sway's against the target", () => {
		expect(effectsOf(rulesOf(["kicking-moves"]), "attack", { trick: "backFlip", weapon: unarmed }).hitDodge).toEqual({ value: 1, against: "all" });
		expect(effectsOf(rulesOf(["rolling-moves"]), "attack", { trick: "sway", weapon: unarmed }).hitDodge).toEqual({ value: 1, against: "target" });
	});

	it("Dueling Basics and Mobile Defense are dodge actions, once a round", () => {
		const duel = rulesOf(["dueling-basics"]).filter((entry) => entry.kind === "action");
		expect(duel.map((entry) => entry.dodge)).toEqual([{ value: 1, against: "all" }, { value: 2, against: "target" }]);
		expect(new Set(duel.map((entry) => entry.uses.pool))).toEqual(new Set(["duelGuard"]));
		expect(rule(rulesOf(["mobile-defense"]), "dodge")).toMatchObject({ dodge: { value: 2, against: "all" }, initiative: -2, uses: { per: "round", max: 1 } });
	});

	it("Ready Stance's hit gives −2 with attacks; the Total Defense tricks are the target's reactions", () => {
		expect(rule(rulesOf(["dirty-fighting-basics"]), "readyHit")).toMatchObject({ kind: "onHit", status: "readyStanceHit" });
		expect(rule(rulesOf(["boxing-moves"]), "weather")).toMatchObject({ side: "target", maneuver: "tire", uses: { per: "round", max: 2 } });
		expect(rule(rulesOf(["spirit-supremacy"]), "handOfGodTurn")).toMatchObject({ side: "target", trigger: "miss", turnDamage: true });
		expect(rule(rulesOf(["kicking-supremacy"]), "thrustKickBullRush")).toMatchObject({ trigger: "hit", maneuver: "bullRush" });
	});
});
