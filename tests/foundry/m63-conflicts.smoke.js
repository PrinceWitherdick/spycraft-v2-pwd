/**
 * M63's conflict feats (p39, p194–195, p205–211): Defensive Driving's halved Strategy penalty, Jackrabbit Start's Lead
 * Advantage on every Strategy, Always Get Your Man's synergy maximum, Simply Irresistible's Blend penalty as a
 * manhunt's Prey, Breaking Points pacing an interrogation's round from the sheet, and Ice Man's raised Security Power
 * Rating.
 *
 * The feats come from the compendium, so the tests read the pack's own rules; Ice Man rides on a homemade feat, so the
 * test needs no Hacker.
 */
import { conflictAction, getConflict, readRoll, rollForSide, sideAdvantages, sideFacts, sideModifiers, suggestedLead } from "../../module/actions/conflict.js";
import { actorRules, useFeatAction } from "../../module/actions/feat-rules.js";
import { ConflictTracker } from "../../module/apps/ConflictTracker.js";
import { cardState } from "../../module/chat/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, makeActor, waitFor } from "./harness.js";
import { SLOW, cardWith, giveFeats, loc, setSetting, setting, withDice } from "./helpers.js";
import { expectClean } from "./sheet-checks.js";

const TRACKER_ID = `${SYSTEM_ID}-conflicts`;

/** A side of characters, by actor. */
const side = (...actors) => ({ actors: actors.map((actor) => actor.uuid) });

/** A side the GC rolls for, with a flat bonus. */
const flat = (bonus, label) => ({ actors: [], bonus, label });

/** Start a conflict and return it, freshly read. */
async function start(type, a, b) {
	const answer = await game.system.api.startConflict({ type, name: `Smoke ${type}`, sides: { a, b } });
	expect(answer?.id, `${type} started`).toBeTruthy();
	return getConflict(answer.id);
}

/** Wait until the conflict matches. */
const until = (id, predicate, message) => waitFor(() => {
	const conflict = getConflict(id);
	return conflict && predicate(conflict) ? conflict : null;
}, { message });

/** Change a stored conflict, as a test's setup. */
async function force(id, changes) {
	const all = foundry.utils.deepClone(setting("conflicts"));
	all[id] = foundry.utils.mergeObject(all[id], changes, { inplace: false });
	await setSetting("conflicts", all);
	return getConflict(id);
}

/** Both sides pick, and the GC reveals. */
async function pickAndReveal(id, strategies) {
	for (const [key, strategy] of Object.entries(strategies)) {
		expect((await conflictAction("pick", { id, side: key, strategy }))?.warning, `side ${key} picks ${strategy}`).toBeFalsy();
	}
	await conflictAction("reveal", { id });
	return until(id, (conflict) => conflict.step === "roll" || conflict.status === "ended", "the reveal");
}

/** A character side's roll for the round, a 15 from the default dialog, and its card's state. */
async function rollSide(id, key) {
	await withDice([[15, 20]], () => rollForSide(getConflict(id), key));
	await waitFor(() => readRoll(getConflict(id), key), { message: `side ${key}'s roll` });
	const message = game.messages.contents.findLast((entry) => cardState(entry)?.conflict?.id === id && cardState(entry).conflict.side === key);
	return cardState(message);
}

describe("m63-conflicts", () => {
	it("Defensive Driving halves a Prey Strategy's penalty, and Jackrabbit Start offers the Lead Advantage (p194)", async () => {
		const driver = await makeActor("agent");
		await giveFeats(driver, ["Defensive Driving", "Jackrabbit Start"]);
		const chase = await start("chase", flat(0, "Smoke chasers"), side(driver));
		await force(chase.id, { sides: { b: { stats: { acceleration: 9, turning: 9 } } } });
		const revealed = await pickAndReveal(chase.id, { a: "buyTime", b: "chicken" });
		expect(sideModifiers(revealed, "b").rows.find((row) => row.label === "strategy")?.value, "Chicken's −4 halved").toBe(-2);
		expect(sideModifiers(revealed, "a").rows.find((row) => row.label === "strategy")?.value, "a general Strategy keeps its −4").toBe(-4);
		// The driver wins the round with Chicken (Attack, Stress), and may take Lead as well.
		const won = await force(chase.id, { step: "advantages", outcome: { winner: "b", margin: 4, advantages: 1, shift: 0, ruined: [] } });
		expect(sideAdvantages(won, "b")).toEqual(["attack", "stress", "lead"]);
		await ConflictTracker.show(chase.id);
		const app = await waitFor(() => {
			const tracker = foundry.applications.instances.get(TRACKER_ID);
			return tracker?.rendered && tracker.selected === chase.id && tracker.element?.querySelector(".spycraft-conflict__advantage[data-key=lead]") ? tracker : null;
		}, { message: "the Lead Advantage in the picker" });
		expectClean(app.element, "the Advantages with Jackrabbit Start's Lead");
		expect((await conflictAction("advantages", { id: chase.id, choices: { lead: 1 } }))?.warning ?? null, "Lead is accepted").toBe(null);
	}, SLOW);

	it("Always Get Your Man raises the Predator's synergy maximum to 5 + Terrain feats (p208)", async () => {
		const hunter = await makeActor("agent");
		await giveFeats(hunter, ["Always Get Your Man", "Urban Training", "Forest Training"]);
		const hunt = await start("manhunt", side(hunter), flat(0, "Smoke fugitive"));
		await pickAndReveal(hunt.id, { a: "dialItBack", b: "actCasual" });
		const state = await rollSide(hunt.id, "a");
		// Always Get Your Man is a Terrain feat itself (p208).
		expect(state.synergyMax, "5 + 3 Terrain feats").toBe(8);
	}, SLOW);

	it("Simply Irresistible makes the manhunt's Prey's Blend check −4 synergy and +1 error range (p207)", async () => {
		const plain = await makeActor("agent");
		const famous = await makeActor("agent");
		await giveFeats(famous, ["Simply Irresistible"]);
		const errors = [];
		for (const quarry of [plain, famous]) {
			const hunt = await start("manhunt", flat(0, "Smoke hunters"), side(quarry));
			await pickAndReveal(hunt.id, { a: "dialItBack", b: "actCasual" });
			const state = await rollSide(hunt.id, "b");
			expect(state.skill).toBe("blend");
			errors.push(state.error);
			if (quarry === famous) {
				const applied = state.modifiers.filter((modifier) => modifier.applied && modifier.type === "synergy" && modifier.value < 0);
				expect(applied.map((modifier) => modifier.value), "one −4 synergy, not two").toEqual([-4]);
			}
		}
		expect(errors[1] - errors[0], "+1 error range").toBe(1);
	}, SLOW);

	it("Breaking Points halves an interrogation's round from the sheet, for +1 error range (p210)", async () => {
		const cop = await makeActor("agent");
		const suspect = await makeActor("agent");
		await giveFeats(cop, ["Breaking Points"]);
		const interrogation = await start("interrogation", side(cop), side(suspect));
		const revealed = await pickAndReveal(interrogation.id, { a: "goad", b: "imNoRat" });
		const full = revealed.duration;
		expect(full, "Goad's round has a length").toBeGreaterThan(0);
		const rule = await waitFor(() => actorRules(cop).find((entry) => entry.kind === "action" && entry.conflictMove === "pace"), { message: "the pace action" });
		const count = game.messages.size;
		expect(await useFeatAction(cop, rule.ref)).toBe(true);
		const paced = await until(interrogation.id, (entry) => entry.paced?.a, "the pace kept");
		expect(paced.duration).toBe(Math.floor(full / 2));
		await cardWith("halves the round", count);
		expect(sideModifiers(paced, "a").error, "+1 error range").toBe(sideModifiers(paced, "b").error + 1);
		expect(await useFeatAction(cop, rule.ref), "once a round").toBe(false);
		// Named for the feat that halved it, not both (F-168).
		expect(sideModifiers(paced, "a").rows.map((row) => row.label)).toContain("pacedHalve");
		const state = await rollSide(interrogation.id, "a");
		const plainError = (await rollSide(interrogation.id, "b")).error;
		expect(state.error).toBe(plainError + 1);
		expect(state.rangeNotes?.map((note) => note.name), "the card's reason").toContain(game.i18n.localize("spycraft.conflict.modifiers.pacedHalve"));
	}, SLOW);

	it("Ice Man raises the hacking Prey's Security Power Rating by 2, as the GC sets it (p39)", async () => {
		const invader = await makeActor("agent");
		const sysop = await makeActor("agent");
		await sysop.createEmbeddedDocuments("Item", [{
			name: "Smoke Ice", type: "feat", system: { tree: "gear", rules: [{ id: "ice", kind: "effect", key: "iceMan", value: true, when: { conflict: "hacking", role: "prey" } }] }
		}]);
		await waitFor(() => actorRules(sysop).some((entry) => entry.key === "iceMan"), { message: "the rule" });
		const hack = await start("hacking", side(invader), side(sysop));
		await conflictAction("patch", { id: hack.id, path: "setup.security", value: 5 });
		await ConflictTracker.show(hack.id);
		const app = await waitFor(() => {
			const tracker = foundry.applications.instances.get(TRACKER_ID);
			return tracker?.rendered && tracker.selected === hack.id && tracker.element?.querySelector("[name='setup.iceMan'], [data-path='setup.iceMan']") ? tracker : null;
		}, { message: "the Ice Man field" });
		expectClean(app.element, "the hacking setup with Ice Man");
		expect(sideFacts(getConflict(hack.id), "b").stats.security, "not raised until set").toBe(5);
		await conflictAction("patch", { id: hack.id, path: "setup.iceMan", value: "security" });
		const set = await until(hack.id, (entry) => entry.setup.iceMan === "security", "Ice Man set");
		expect(sideFacts(set, "b").stats.security).toBe(7);
		expect(suggestedLead(set).lead, "the starting Lead follows the Security Power Rating (p373)").toBe(7);
		expect(loc("spycraft.conflict.iceMan.security")).not.toContain("spycraft.");
	}, SLOW);
});
