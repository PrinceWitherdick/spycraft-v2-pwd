/** M217: a threat's critical isn't given up in silence, the GC's hits may land by themselves, and a group's together. */
import { describe, expect, it } from "vitest";
import { appliesItself, plainHit } from "../../module/rules/apply-hits.js";
import { cardOutcome, changeCard, forgoesCritical, isPlayerChange } from "../../module/rules/check-card.js";
import { groupCounts, groupRow } from "../../module/rules/crowd.js";

const attack = (state = {}, extra = {}) => ({
	natural: 20, bonus: 5, cap: null, threat: 20, error: 1, dc: 15, take: 0, mode: "active", boostable: true, threatCost: 1, boosts: [], threatDice: 0, errorDice: 0,
	attack: { purpose: "attack", weapon: { name: "Pistol" }, damage: { formula: "1d10", types: ["lethal"] }, damageMessage: null, ...extra }, ...state
});
const forgoes = (state) => forgoesCritical(state, cardOutcome(state));

describe("a threat before its damage is rolled", () => {
	it("is said to be given up while it could still be made critical", () => {
		expect(forgoes(attack())).toBe(true);
		expect(forgoes(attack({ natural: 12 }))).toBe(false);
		expect(forgoes(changeCard(attack(), { type: "threat", dice: 1 }))).toBe(false);
		expect(forgoes(attack({}, { damageMessage: "m1" }))).toBe(false);
		expect(forgoes(attack({ noCritical: true }))).toBe(false);
	});

	it("may be rolled again once the GC deletes the damage card, and no one else's change does it", () => {
		const rolled = changeCard(attack(), { type: "damage", message: "m1" });
		expect(rolled.attack.damageMessage).toBe("m1");
		expect(changeCard(rolled, { type: "damageGone", message: "m2" })).toBeNull();
		expect(changeCard(rolled, { type: "damageGone", message: "m1" }).attack.damageMessage).toBeNull();
		expect(changeCard(attack(), { type: "damageGone", message: undefined })).toBeNull();
		expect(isPlayerChange("damageGone")).toBe(false);
		const used = changeCard(rolled, { type: "damageUsed" });
		expect(changeCard(used, { type: "damageGone", message: "m1" }), "one of its cards was used").toBeNull();
		expect(changeCard(attack(), { type: "damageUsed" }), "nothing rolled").toBeNull();
		expect(isPlayerChange("damageUsed")).toBe(false);
	});
});

describe("hits that land by themselves", () => {
	const gc = { setting: "off", gcAuto: true, isGM: true, mayApply: true };
	it("lands the GC's only by the GC's setting, and a player's only by theirs", () => {
		expect(appliesItself(gc)).toBe(true);
		expect(appliesItself({ ...gc, gcAuto: false, setting: "auto" })).toBe(false);
		expect(appliesItself({ ...gc, isGM: false })).toBe(false);
	});

	it("leaves an area's, one in cover, and one at a carried item to the GC", () => {
		expect(appliesItself({ ...gc, special: true })).toBe(false);
		expect(plainHit({ mayApply: true, special: true })).toBe(false);
		expect(plainHit({ mayApply: true })).toBe(true);
	});
});

it("counts a group's live threats: hits not rolled for yet", () => {
	const rows = [groupRow({ success: true, threat: true }, false, true), groupRow({ success: true, threat: true }, true, true), groupRow({ success: false, threat: true }, false, true)];
	expect(rows.map((row) => row.live)).toEqual([true, false, false]);
	expect(groupCounts(rows)).toMatchObject({ hits: 2, waiting: 1, live: 1 });
});
