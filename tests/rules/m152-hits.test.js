/**
 * M152: applying hits at the table. Who may apply a damage card, what a hit changed and putting it back, the waiting
 * list, folded save cards and an attack turned on another target.
 */
import { describe, expect, it } from "vitest";
import {
	applyHitRefusal,
	appliesItself,
	changedSince,
	foldsSave,
	hitSnapshot,
	recordPaths,
	restoreUpdate,
	retargetRefusal,
	retargetedState,
	unapplied,
	undoRefusal,
	waitingEntries
} from "../../module/rules/apply-hits.js";

const player = { setting: "own", isGM: false, ownsCard: false, ownsAttacker: false, ownsTarget: false, hasTarget: true, applied: false };

describe("who may apply a hit", () => {
	it("lets the GC apply anything with a target", () => {
		expect(applyHitRefusal({ ...player, isGM: true, setting: "off" })).toBeNull();
		expect(applyHitRefusal({ ...player, isGM: true, cover: true })).toBeNull();
	});

	it("lets a player apply the hit they rolled", () => {
		expect(applyHitRefusal({ ...player, ownsCard: true, ownsAttacker: true })).toBeNull();
	});

	it("lets a player apply a hit on their own character from the GC's card", () => {
		expect(applyHitRefusal({ ...player, ownsTarget: true })).toBeNull();
	});

	it("refuses a card the player neither rolled nor is hit by", () => {
		expect(applyHitRefusal(player)).toBe("notYours");
		// Owning the card alone isn't the attacker's say.
		expect(applyHitRefusal({ ...player, ownsCard: true })).toBe("notYours");
	});

	it("refuses players when the setting is off", () => {
		expect(applyHitRefusal({ ...player, setting: "off", ownsCard: true, ownsAttacker: true })).toBe("off");
		expect(applyHitRefusal({ ...player, setting: "nonsense", ownsTarget: true })).toBe("off");
	});

	it("keeps areas, cover and aimed items the GC's", () => {
		for (const key of ["area", "cover", "aimItem"]) {
			expect(applyHitRefusal({ ...player, ownsCard: true, ownsAttacker: true, [key]: true })).toBe("gcOnly");
		}
	});

	it("refuses a hit already applied, held instead, or with no target", () => {
		expect(applyHitRefusal({ ...player, isGM: true, applied: true })).toBe("applied");
		expect(applyHitRefusal({ ...player, isGM: true, heldInstead: true })).toBe("held");
		expect(applyHitRefusal({ ...player, isGM: true, hasTarget: false })).toBe("noTarget");
	});
});

describe("a hit that applies itself", () => {
	const base = { setting: "auto", isGM: false, mayApply: true };
	it("applies a player's hit when the setting says so", () => {
		expect(appliesItself(base)).toBe(true);
		expect(appliesItself({ ...base, setting: "own" })).toBe(false);
		expect(appliesItself({ ...base, isGM: true })).toBe(false);
		expect(appliesItself({ ...base, mayApply: false })).toBe(false);
	});

	it("waits while a choice is left: an injury, acid's items, Gun-Fu's vengeance", () => {
		expect(appliesItself({ ...base, injuryChoice: true })).toBe(false);
		expect(appliesItself({ ...base, acidChoice: true })).toBe(false);
		expect(appliesItself({ ...base, vengeance: true })).toBe(false);
	});
});

describe("undoing a hit", () => {
	const actor = { system: { vitality: { value: 20 }, wounds: { value: 12 }, injuries: [] } };
	const read = (path) => path.split(".").reduce((value, key) => value?.[key], actor);

	it("records what the hit overwrites and writes", () => {
		const snapshot = hitSnapshot({ "system.vitality.value": 4, "system.injuries": [{ key: "x" }] }, read);
		expect(snapshot.before).toEqual({ "system.vitality.value": 20, "system.injuries": [] });
		expect(snapshot.after).toEqual({ "system.vitality.value": 4, "system.injuries": [{ key: "x" }] });
	});

	it("copies, so later changes to the actor don't reach the record", () => {
		const snapshot = hitSnapshot({ "system.injuries": [] }, read);
		actor.system.injuries.push({ key: "later" });
		expect(snapshot.before["system.injuries"]).toEqual([]);
		actor.system.injuries.pop();
	});

	it("puts the old values back, a missing one as null", () => {
		expect(restoreUpdate({ "system.vitality.value": 20, "system.sceneDamage": undefined })).toEqual({ "system.vitality.value": 20, "system.sceneDamage": null });
	});

	it("reads a record as stored on a message, its dotted keys expanded", () => {
		expect(recordPaths({ system: { vitality: { damage: 6 }, injuries: [], pending: {} } }))
			.toEqual({ "system.vitality.damage": 6, "system.injuries": [], "system.pending": {} });
		expect(recordPaths({ "system.vitality.value": 4 })).toEqual({ "system.vitality.value": 4 });
		expect(changedSince({ system: { vitality: { value: 20 } } }, read)).toEqual([]);
		expect(changedSince({ system: { vitality: { value: 4 } } }, read)).toEqual(["system.vitality.value"]);
		expect(restoreUpdate({ system: { vitality: { value: 20 } } })).toEqual({ "system.vitality.value": 20 });
	});

	it("puts a field the hit created back to null, though the stored record lost its empty before", () => {
		expect(restoreUpdate({ system: { vitality: { value: 20 } } }, { system: { vitality: { value: 4 }, sceneDamage: 3 } }))
			.toEqual({ "system.vitality.value": 20, "system.sceneDamage": null });
	});

	it("puts back an object the hit wrote over null whole, nulling nothing inside it", () => {
		expect(restoreUpdate({ "system.pending": null }, { system: { pending: { acid: 2 } } })).toEqual({ "system.pending": null });
	});

	it("notices fields changed since the hit", () => {
		expect(changedSince({ "system.vitality.value": 20 }, read)).toEqual([]);
		expect(changedSince({ "system.vitality.value": 4, "system.wounds.value": 12 }, read)).toEqual(["system.vitality.value"]);
	});

	it("refuses an undo with a reason, the first that holds", () => {
		const ok = { undone: false, gone: false, laterHit: false, changed: [], savesResolved: false };
		expect(undoRefusal(ok)).toBeNull();
		expect(undoRefusal({ ...ok, undone: true, laterHit: true })).toBe("undone");
		expect(undoRefusal({ ...ok, gone: true })).toBe("gone");
		expect(undoRefusal({ ...ok, laterHit: true, changed: ["x"] })).toBe("laterHit");
		expect(undoRefusal({ ...ok, savesResolved: true })).toBe("saveResolved");
		expect(undoRefusal({ ...ok, changed: ["system.vitality.value"] })).toBe("changed");
	});

	it("takes the target off the damage card's applied list", () => {
		expect(unapplied([{ uuid: "a", name: "A" }, { uuid: "b", name: "B" }], "a")).toEqual([{ uuid: "b", name: "B" }]);
	});
});

describe("what's waiting", () => {
	const cards = [
		{ id: "1", kind: "save", time: 10, label: "", pending: true, mine: true },
		{ id: "2", kind: "damage", time: 20, label: "", pending: true },
		{ id: "3", kind: "damage", time: 5, label: "", pending: true },
		{ id: "4", kind: "contest", time: 30, label: "", pending: false, mine: true },
		{ id: "5", kind: "refresh", time: 40, label: "", pending: true }
	];

	it("lists what still waits since the fight began, damage first", () => {
		const { entries, total } = waitingEntries(cards, { isGM: true, since: 8 });
		expect(entries.map((entry) => entry.id)).toEqual(["2", "1", "5"]);
		expect(total).toBe(3);
	});

	it("shows a player only what waits on them", () => {
		expect(waitingEntries(cards, { isGM: false, since: 0 }).entries.map((entry) => entry.id)).toEqual(["1"]);
	});

	it("counts what doesn't fit", () => {
		const { entries, more } = waitingEntries(cards, { isGM: true, since: 0, limit: 2 });
		expect(entries).toHaveLength(2);
		expect(more).toBe(2);
	});
});

describe("folding a save card", () => {
	it("folds a passed save with nothing left to do", () => {
		expect(foldsSave({ success: true }, { consequence: { type: "blastStun" } })).toBe(true);
	});

	it("keeps a failed save, or one with a threat, an error or a success to resolve", () => {
		expect(foldsSave({ success: false }, {})).toBe(false);
		expect(foldsSave({ success: null }, {})).toBe(false);
		expect(foldsSave({ success: true, canActivateThreat: true }, {})).toBe(false);
		expect(foldsSave({ success: true, canActivateError: true }, {})).toBe(false);
		expect(foldsSave({ success: true }, { consequence: { onSuccess: { type: "x" } } })).toBe(false);
	});
});

describe("the wrong target", () => {
	const card = {
		dc: 17, bonus: 6,
		modifiers: [{ label: "base", value: 8 }, { label: "range", value: -2 }],
		attack: { purpose: "attack", target: { uuid: "a", name: "A", cover: 2, adjacent: false, coverParts: { personal: 1, scenery: 1 } }, damageMessage: null }
	};
	const input = { sameTarget: false, hasTarget: true };

	it("allows a single-target attack before its damage is rolled", () => {
		expect(retargetRefusal(card, input)).toBeNull();
	});

	it("refuses once damage is rolled, the same target, or a strafe", () => {
		expect(retargetRefusal({ ...card, attack: { ...card.attack, damageMessage: "m" } }, input)).toBe("damageRolled");
		expect(retargetRefusal(card, { ...input, sameTarget: true })).toBe("sameTarget");
		expect(retargetRefusal(card, { ...input, hasTarget: false })).toBe("noTarget");
		expect(retargetRefusal({ ...card, attack: { ...card.attack, targets: [] } }, input)).toBe("notSingle");
		expect(retargetRefusal({ ...card, dc: null }, input)).toBe("notAttack");
		expect(retargetRefusal({ dc: 10 }, input)).toBe("notAttack");
	});

	it("rewrites the DC, the range modifier and the bonus", () => {
		const next = retargetedState(card, { uuid: "b", name: "B", defense: 14, cover: 0, range: 0, adjacent: true });
		expect(next.dc).toBe(14);
		expect(next.bonus).toBe(8);
		expect(next.modifiers.find((entry) => entry.label === "range").value).toBe(0);
		expect(next.attack.target).toEqual({ uuid: "b", name: "B", cover: 0, adjacent: true });
		// The old card is untouched.
		expect(card.attack.target.uuid).toBe("a");
	});

	it("adds a range modifier the card didn't have, and leaves it with no new range", () => {
		const plain = { ...card, modifiers: [] };
		expect(retargetedState(plain, { uuid: "b", name: "B", defense: 12, cover: 4, range: -4, adjacent: false })).toMatchObject({ bonus: 2, dc: 16, modifiers: [{ label: "range", value: -4 }] });
		expect(retargetedState(card, { uuid: "b", name: "B", defense: 12, cover: 0, range: null, adjacent: false }).bonus).toBe(6);
	});
});
