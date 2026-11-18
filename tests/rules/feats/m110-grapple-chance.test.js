/**
 * M110: grapple tricks and chance feats. Death Grip and Breathtaking Hold (Submission Supremacy, p190), Back Breaker
 * (Wrestling Supremacy, p191), Sleeper Hold (Brawling Supremacy, p187), Bone Grind and Joint Lock (Submission Moves,
 * p190), Head Butt while pinned (Brawling Basics, p187), and Lucky Break, Peculiar Dodge and Misfortune (p192). Each rule
 * is read from the packs and held to its page.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { dodgeMisses, forceMissDue, forgoCriticalDue, misfortuneDiscard } from "../../../module/rules/chance.js";
import { cardOutcome, changeCard } from "../../../module/rules/check-card.js";
import { reactionTriggered } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { GRAPPLE, benefitNeedsMet, grappleModifiers, grappleRecord, releaseHold, takeHold } from "../../../module/rules/grapple.js";
import { SLEEPER_HOLD, sleeperMinutes, sleeperUse } from "../../../module/rules/holds.js";
import { atemiLoss } from "../../../module/rules/hit-triggers.js";

const PACKS = fileURLToPath(new URL("../../../packs/src/feats/", import.meta.url));
const feat = (file) => JSON.parse(readFileSync(`${PACKS}${file}.json`, "utf8"));
const ruleOf = (file, id) => feat(file).system.rules.find((rule) => rule.id === id);

/** An attack card that hit: 12 + 5 against Defense 15 unless set. */
const attack = (state = {}) => ({
	natural: 12, bonus: 5, cap: null, threat: 20, error: 1, dc: 15, take: 0, mode: "active", boostable: true, threatCost: 1, boosts: [],
	threatDice: 0, errorDice: 0, ...state, attack: { target: { uuid: "t", name: "T" }, ...state.attack }
});

describe("M110 the packs", () => {
	it("passes ruleProblems for every rule changed, and bumps rulesVersion", () => {
		const files = ["submission-supremacy", "wrestling-supremacy", "brawling-supremacy", "submission-moves", "brawling-basics", "lucky-break", "peculiar-dodge", "misfortune"];
		for (const file of files) {
			const doc = feat(file);
			for (const rule of doc.system.rules) expect(ruleProblems(rule, {}), `${file} ${rule.id}`).toEqual([]);
			expect(doc.system.rulesVersion, file).toBeGreaterThan(2);
		}
	});

	it("gives each trick its field, keeping the rule ids", () => {
		expect(ruleOf("submission-supremacy", "deathGrip")).toMatchObject({ group: "grapple", needs: "opponentPinned", coupPinned: true });
		expect(ruleOf("submission-supremacy", "deathGrip").time).toBeUndefined();
		expect(ruleOf("wrestling-supremacy", "backBreaker")).toMatchObject({ needs: "opponentPinned", coupPinned: true, time: "free" });
		expect(ruleOf("submission-supremacy", "breathtakingHold")).toMatchObject({ needs: "opponentPinned", suffocate: true });
		expect(ruleOf("brawling-supremacy", "sleeperHold")).toMatchObject({ needs: "opponentHeld", sleeper: true });
		expect(ruleOf("submission-moves", "boneGrind")).toMatchObject({ needs: "opponentHeld", attributeDamage: { choose: ["str", "dex"], amount: 1 } });
		expect(ruleOf("submission-moves", "jointLock")).toMatchObject({ needs: "opponentHeld", jointLock: true });
		expect(ruleOf("brawling-basics", "headButtPinned")).toMatchObject({
			kind: "trick", group: "grapple", needs: "selfPinned", damage: { from: "unarmed", times: 2, types: ["flash"] }
		});
		expect(ruleOf("lucky-break", "break")).toMatchObject({ side: "target", trigger: "hitBy", by: 1, forceMiss: true, uses: { per: "scene", max: 1 } });
		expect(ruleOf("peculiar-dodge", "dodge")).toMatchObject({ side: "target", trigger: "hit", dodgeRoll: true });
		expect(ruleOf("misfortune", "misfortune")).toMatchObject({ trigger: "threat", discard: 1 });
	});

	it("refuses the new fields where they don't fit", () => {
		expect(ruleProblems({ kind: "trick", key: "x", text: "X", group: "unarmed", jointLock: true }, {})).toContain("only a grapple trick has jointLock");
		expect(ruleProblems({ kind: "trick", key: "x", text: "X", group: "grapple", needs: "opponentHeld", coupPinned: true }, {}))
			.toContain("a Coup de Grace or suffocation needs a pinned opponent");
		expect(ruleProblems({ kind: "trick", key: "x", text: "X", group: "grapple", attributeDamage: { choose: ["luck"] } }, {}).length).toBeGreaterThan(0);
		expect(ruleProblems({ kind: "reaction", trigger: "hit", text: "X", forceMiss: true, attack: false }, {})).toContain("forceMiss is the target's, and makes no attack");
		expect(ruleProblems({ kind: "reaction", trigger: "hit", text: "X", discard: 1, attack: false }, {}).length).toBeGreaterThan(0);
	});
});

describe("grapple tricks (p187–191)", () => {
	it("needs: Death Grip, Back Breaker and Breathtaking Hold a pinned opponent; the pinned Head Butt the user pinned", () => {
		expect(benefitNeedsMet({ opponentHeld: true, opponentPinned: false }).opponentPinned).toBe(false);
		expect(benefitNeedsMet({ opponentPinned: true }).opponentPinned).toBe(true);
		expect(benefitNeedsMet({ selfPinned: true }).selfPinned).toBe(true);
		// Bone Grind, Joint Lock and Sleeper Hold take a held or pinned opponent.
		expect(benefitNeedsMet({ opponentPinned: true }).opponentHeld).toBe(true);
	});

	it("Sleeper Hold: DC 15, +1 a round in a row on the same opponent, starting over otherwise (p187)", () => {
		expect(SLEEPER_HOLD).toMatchObject({ save: "fortitude", dc: 15, condition: "sleeping" });
		const first = sleeperUse(null, { target: "b", round: 3 });
		expect(first).toEqual({ target: "b", round: 3, streak: 0, dc: 15 });
		const second = sleeperUse(first, { target: "b", round: 4 });
		expect(second.dc).toBe(16);
		expect(sleeperUse(second, { target: "b", round: 5 }).dc).toBe(17);
		expect(sleeperUse(second, { target: "b", round: 4 }).dc, "again in the same round").toBe(16);
		expect(sleeperUse(second, { target: "b", round: 6 }).dc, "a round went by without it").toBe(15);
		expect(sleeperUse(second, { target: "c", round: 5 }).dc, "another opponent").toBe(15);
		expect(sleeperUse(second, { target: "b", round: null }).dc, "out of a fight").toBe(15);
	});

	it("Sleeper Hold sleeps for Str modifier + 1d6 minutes, at least 1 (p187)", () => {
		expect(sleeperMinutes(3, 4)).toBe(7);
		expect(sleeperMinutes(-2, 1)).toBe(1);
	});

	it("Joint Lock: −4 on the locked opponent's checks to escape the holder (p190)", () => {
		expect(GRAPPLE.jointLock).toBe(-4);
		expect(grappleModifiers({ jointLocked: true })).toEqual([{ label: "jointLock", value: -4 }]);
		expect(grappleModifiers({})).toEqual([]);
	});

	it("keeps a Joint Lock and a Sleeper Hold run in the records, and ends both with the hold", () => {
		const held = takeHold(grappleRecord(null), grappleRecord(null), { holder: "a", held: "b" });
		const holder = grappleRecord({ ...held.holder, sleeper: { target: "b", round: 2, streak: 1 } });
		const locked = grappleRecord({ ...held.held, jointLockedBy: ["a", "a"] });
		expect(locked.jointLockedBy).toEqual(["a"]);
		expect(holder.sleeper).toEqual({ target: "b", round: 2, streak: 1 });
		const freed = releaseHold(holder, locked, { a: "a", b: "b" });
		expect(freed.a.sleeper).toBe(null);
		expect(freed.b.jointLockedBy).toEqual([]);
		expect(grappleRecord(null)).toMatchObject({ jointLockedBy: [], sleeper: null });
	});

	it("Bone Grind never takes a score below half its standard, rounded up (p190)", () => {
		expect(atemiLoss({ score: 14, already: 0, amount: 1 })).toBe(1);
		// 9 with 6 temporary damage already: standard 15, so no lower than 8.
		expect(atemiLoss({ score: 9, already: 6, amount: 1 })).toBe(1);
		expect(atemiLoss({ score: 8, already: 7, amount: 1 })).toBe(0);
	});
});

describe("Lucky Break, Peculiar Dodge and Misfortune (p192)", () => {
	it("turns a hit into a miss before its damage, once", () => {
		const hit = attack();
		expect(cardOutcome(hit).success).toBe(true);
		expect(forceMissDue(hit, cardOutcome(hit))).toBe(true);
		const missed = changeCard(hit, { type: "forceMiss", by: "Lucky Break" });
		expect(missed.attack.forcedMiss).toBe("Lucky Break");
		const outcome = cardOutcome(missed);
		expect(outcome).toMatchObject({ success: false, threat: false, critical: false, canActivateThreat: false, canBoost: false });
		expect(changeCard(missed, { type: "forceMiss", by: "again" })).toBeNull();
		expect(changeCard(attack({ attack: { damageMessage: "m" } }), { type: "forceMiss" }), "damage rolled").toBeNull();
		expect(changeCard(attack({ natural: 2 }), { type: "forceMiss" }), "a miss already").toBeNull();
	});

	it("Peculiar Dodge comes before any threat is activated, and misses on an odd die", () => {
		const threat = attack({ natural: 20, threatActivated: true, threatDice: 1 });
		expect(forceMissDue(threat, cardOutcome(threat))).toBe(true);
		expect(forceMissDue(threat, cardOutcome(threat), { beforeThreat: true })).toBe(false);
		expect(changeCard(threat, { type: "forceMiss", beforeThreat: true })).toBeNull();
		expect([1, 2, 3, 4, 5, 6].map(dodgeMisses)).toEqual([true, false, true, false, true, false]);
	});

	it("Misfortune: on a threat left unactivated, the threat is given up for good", () => {
		const rule = ruleOf("misfortune", "misfortune");
		const threat = attack({ natural: 20 });
		const outcome = cardOutcome(threat);
		expect(reactionTriggered(rule, outcome, 15)).toBe(true);
		expect(forgoCriticalDue(threat, outcome)).toBe(true);
		const critical = changeCard(threat, { type: "threat", dice: 1 });
		expect(reactionTriggered(rule, cardOutcome(critical), 15), "activated as a critical").toBe(false);
		expect(forgoCriticalDue(critical, cardOutcome(critical))).toBe(false);
		const forgone = changeCard(threat, { type: "forgoCritical" });
		expect(cardOutcome(forgone)).toMatchObject({ success: true, threat: true, canActivateThreat: false });
		expect(changeCard(forgone, { type: "threat", dice: 1 })).toBeNull();
		expect(changeCard(forgone, { type: "forgoCritical" })).toBeNull();
	});

	it("Misfortune's die comes from a player character, or the GC for a special NPC, and never a standard NPC", () => {
		expect(misfortuneDiscard({ player: true, special: true })).toBe("agent");
		expect(misfortuneDiscard({ player: false, special: true })).toBe("gc");
		expect(misfortuneDiscard({ player: false, special: false })).toBe(null);
	});
});
