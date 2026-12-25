/**
 * M123: the endings a winner picks and the locks they leave (p369–390). An infiltration's Stay inside, String along and
 * Eject; a spurned seduction's lock on the Prey's disposition; a manhunt called off barring its Predator; a failed
 * Trace's manhunt; each participant's own Crisis; and conflict rounds on the game clock.
 *
 * Endings are set by the GC's End button and stored state, so dice never decide what's tested.
 */
import { conflictAction, getConflict } from "../../module/actions/conflict.js";
import { setDisposition } from "../../module/actions/disposition.js";
import { finish } from "../../module/actions/conflict/endings.js";
import { intelStore } from "../../module/actions/intel.js";
import { situationModifiers } from "../../module/rules/conflicts.js";
import { CALLED_OFF } from "../../module/rules/intel.js";
import { standingKey } from "../../module/rules/mission.js";
import { answerDialog, describe, expect, it, makeActor, messagesSince, waitFor } from "./harness.js";
import { flagOf, setSetting, setting, SLOW } from "./helpers.js";

/** A side of characters, by actor. */
const side = (...actors) => ({ actors: actors.map((actor) => actor.uuid) });

/** Start a conflict and return it, freshly read. */
async function start(type, a, b, name = `Smoke ${type}`) {
	const answer = await game.system.api.startConflict({ type, name, sides: { a, b } });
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

/** An infiltrator agent against an organization with a member. */
async function infiltration() {
	const agent = await makeActor("agent");
	const organization = await makeActor("organization", { name: "Smoke Outfit" });
	const guard = await makeActor("npc", { name: "Smoke Guard" });
	return { agent, organization, conflict: await start("infiltration", side(agent), side(organization, guard)) };
}

describe("m123-endings", () => {
	it("an organization that strings the infiltrator along reopens it at Lead 8, each time adding error range and dice (p381)", async () => {
		const { conflict } = await infiltration();
		await conflictAction("end", { id: conflict.id, winner: "b" });
		await until(conflict.id, (entry) => entry.status === "ended", "the Prey's win");
		await conflictAction("endStringAlong", { id: conflict.id });
		const strung = await until(conflict.id, (entry) => entry.status === "active", "strung along");
		expect(strung.lead).toBe(8);
		expect(strung.strungAlong).toBe(1);
		expect(strung.sides.b.reserve, "2 dice for the defence").toBe(2);
		expect(situationModifiers(strung, "predator").find((row) => row.label === "strungAlong")?.error).toBe(1);
		await conflictAction("end", { id: conflict.id, winner: "b" });
		await until(conflict.id, (entry) => entry.status === "ended", "won again");
		await conflictAction("endStringAlong", { id: conflict.id });
		const again = await until(conflict.id, (entry) => entry.status === "active" && entry.strungAlong === 2, "strung along again");
		expect(situationModifiers(again, "predator").find((row) => row.label === "strungAlong")?.error).toBe(2);
		// The second time grants 4 dice, as the book's example has it, on top of the 2 not spent (p381).
		expect(again.sides.b.reserve).toBe(6);
	}, SLOW);

	it("an infiltrator who stays inside waits until they seek a benefit at Lead 2, or slips away (p381)", async () => {
		const { conflict } = await infiltration();
		await conflictAction("end", { id: conflict.id, winner: "a" });
		await until(conflict.id, (entry) => entry.status === "ended", "the Predator's win");
		await conflictAction("endStayInside", { id: conflict.id });
		const inside = await until(conflict.id, (entry) => entry.inside, "inside");
		expect(inside.status).toBe("active");
		expect(inside.step).toBe("held");
		await conflictAction("seekBenefit", { id: conflict.id });
		const seeking = await until(conflict.id, (entry) => !entry.inside, "seeking a benefit");
		expect(seeking.step).toBe("choose");
		expect(seeking.lead).toBe(2);
		await conflictAction("end", { id: conflict.id, winner: "a" });
		await until(conflict.id, (entry) => entry.status === "ended", "won again");
		await conflictAction("endStayInside", { id: conflict.id });
		await until(conflict.id, (entry) => entry.inside, "inside again");
		await conflictAction("slipAway", { id: conflict.id });
		const gone = await until(conflict.id, (entry) => entry.status === "ended" && !entry.inside, "slipped away");
		expect(gone.winner).toBe("a");
	}, SLOW);

	it("an ejecting organization with legal protection costs the infiltrator 4 Reputation, and no move is left after one (p381)", async () => {
		const { agent, conflict } = await infiltration();
		await conflictAction("end", { id: conflict.id, winner: "b" });
		await until(conflict.id, (entry) => entry.status === "ended", "the Prey's win");
		const key = standingKey(agent.system.allegiance);
		const before = agent.system[key] ?? 0;
		answerDialog(() => "yes");
		await conflictAction("endEject", { id: conflict.id });
		await waitFor(() => (agent.system[key] ?? 0) === before - (key === "reputation" ? 4 : 200000), { message: "the legal action's cost" });
		await until(conflict.id, (entry) => entry.ending?.eject, "the move taken");
		const answer = await conflictAction("endSlowAmbush", { id: conflict.id });
		expect(answer?.warning, "only one pick").toBe("spycraft.conflict.notNow");
	}, SLOW);

	it("a seduction won against a villain names the personal shift, not a disposition (p390, p460; F-046)", async () => {
		const agent = await makeActor("agent", { name: "Smoke Charmer" });
		const villain = await makeActor("npc", { name: "Smoke Villain", system: { qualities: [{ key: "mastermind", rank: 1, choice: "" }] } });
		expect(villain.system.dispositionImmune, "villains have no disposition").toBe(true);
		const seduction = await start("seduction", side(agent), side(villain));
		const count = game.messages.size;
		await conflictAction("end", { id: seduction.id, winner: "a" });
		const card = await waitFor(() => messagesSince(count).find((message) => message.content.includes(game.i18n.localize("spycraft.conflict.ended"))), { message: "the ending card" });
		expect(card.content).toContain(foundry.utils.escapeHTML(game.i18n.localize("spycraft.conflict.endings.seduction.predatorPersonal")));
		expect(card.content).not.toContain("becomes Helpful");
	}, SLOW);

	it("a spurned seduction keeps the Prey's disposition toward the Predator from rising this mission (p390)", async () => {
		const agent = await makeActor("agent");
		const npc = await makeActor("npc", { name: "Smoke Mark" });
		const seduction = await start("seduction", side(agent), side(npc));
		await conflictAction("end", { id: seduction.id, winner: "b" });
		await waitFor(() => intelStore().effects.some((entry) => entry.kind === "spurned" && entry.by.includes(npc.uuid)), { message: "the spurned lock" });
		expect(await setDisposition(npc, agent.id, "helpful", { force: true }), "no rise").toBe(null);
		expect(npc.system.dispositionToward(agent.id)).not.toBe("helpful");
	}, SLOW);

	it("a manhunt called off for its publicity bars its Predator from starting another this mission (p384)", async () => {
		const hunter = await makeActor("agent");
		const [fox, hare] = await Promise.all([makeActor("npc", { name: "Smoke Fox" }), makeActor("npc", { name: "Smoke Hare" })]);
		const manhunt = await start("manhunt", side(hunter), side(fox));
		await finish(manhunt, "b", CALLED_OFF);
		await waitFor(() => intelStore().effects.some((entry) => entry.kind === "barred" && entry.conflict === "manhunt" && entry.any), { message: "the bar" });
		const answer = await game.system.api.startConflict({ type: "manhunt", name: "Smoke second hunt", sides: { a: side(hunter), b: side(hare) } });
		expect(answer?.id, "refused").toBeFalsy();
	}, SLOW);

	it("a manhunt's record counts each round's Lead pick apart, and keeps Keep tabs' reset (F-046)", async () => {
		const hunter = await makeActor("agent", { name: "Smoke Tracker" });
		const fox = await makeActor("agent", { name: "Smoke Quarry" });
		const manhunt = await start("manhunt", side(hunter), side(fox));
		// Two rounds the hunter won, each taking the Lead Advantage 5 times, which drove it to 0.
		await force(manhunt.id, {
			lead: 0, startLead: 5, round: 2,
			history: [
				{ kind: "round", round: 1, winner: "a", from: 5, to: 2, margin: 20, advantages: { lead: 5 }, strategies: {} },
				{ kind: "round", round: 2, winner: "a", from: 2, to: 0, margin: 20, advantages: { lead: 5 }, strategies: {} }
			]
		});
		const count = game.messages.size;
		await finish(getConflict(manhunt.id), "a", "spycraft.conflict.leadDecides");
		const card = await waitFor(() => messagesSince(count).find((message) => message.content.includes(game.i18n.localize("spycraft.conflict.record.turned"))), { message: "the ending card" });
		expect(card.content, "each round's ×5 on its own").toContain("×5");
		expect(card.content).not.toContain("×10");
		await conflictAction("endKeepTabs", { id: manhunt.id });
		const after = await until(manhunt.id, (entry) => entry.status === "active", "the hunt goes on");
		expect(after.history.at(-1)).toMatchObject({ kind: "reset", from: 0, to: 1, move: "keepTabs" });
	}, SLOW);

	it("a failed Trace lets the GC start a manhunt on the one it located (p376)", async () => {
		const invader = await makeActor("agent");
		const defender = await makeActor("npc", { name: "Smoke Sys-Op" });
		const hack = await start("hacking", side(invader), side(defender));
		await force(hack.id, { step: "prompts", prompts: [{ id: "trace1", kind: "trace", side: "b", winner: "a", dc: 20, status: "fail", flat: null }] });
		await conflictAction("resolvePrompts", { id: hack.id });
		await until(hack.id, (entry) => entry.traced, "the trace");
		const answer = await conflictAction("huntTraced", { id: hack.id });
		expect(answer?.id, "the manhunt").toBeTruthy();
		const hunt = getConflict(answer.id);
		expect(hunt.type).toBe("manhunt");
		expect(hunt.sides.a.actors).toContain(invader.uuid);
		expect(hunt.sides.b.actors).toContain(defender.uuid);
		expect((await conflictAction("huntTraced", { id: hack.id }))?.warning, "once").toBe("spycraft.conflict.notNow");
	}, SLOW);

	it("each runner makes their own Crisis, and only the one who fails crashes (p369)", async () => {
		const hunter = await makeActor("agent");
		const [quick, slow] = await Promise.all([makeActor("agent", { name: "Smoke Quick" }), makeActor("agent", { name: "Smoke Slow" })]);
		const chase = await start("chase", side(hunter), side(quick, slow));
		const fresh = getConflict(chase.id);
		const crisis = (id, sideKey, actor, status) => ({ id, kind: "crisis", side: sideKey, dc: 15, skip: 2, actor, status, flat: null });
		await force(chase.id, {
			step: "prompts",
			prompts: [crisis("c1", "a", fresh.sides.a.roller, "pass"), crisis("c2", "b", quick.uuid, "pass"), crisis("c3", "b", slow.uuid, "fail")]
		});
		const count = game.messages.size;
		await conflictAction("resolvePrompts", { id: chase.id });
		const damage = await waitFor(() => {
			const cards = messagesSince(count).filter((message) => flagOf(message, "damage"));
			return cards.length ? cards : null;
		}, { message: "the crash" });
		expect(damage.map((message) => flagOf(message, "damage").target)).toEqual([slow.uuid]);
		expect(getConflict(chase.id).status, "the side hasn't failed").toBe("active");
	}, SLOW);

	it("a conflict round moves the game clock on by its length, unless the setting is off (p367–389)", async () => {
		const [one, two] = await Promise.all([makeActor("agent"), makeActor("npc")]);
		const seduction = await start("seduction", side(one), side(two));
		await setSetting("conflictAdvancesTime", true);
		await force(seduction.id, { step: "outside", duration: 600 });
		const before = game.time.worldTime;
		await conflictAction("nextRound", { id: seduction.id });
		await waitFor(() => game.time.worldTime >= before + 600, { message: "10 minutes on the clock" });
		await setSetting("conflictAdvancesTime", false);
		await force(seduction.id, { step: "outside", duration: 600 });
		const held = game.time.worldTime;
		await conflictAction("nextRound", { id: seduction.id });
		await until(seduction.id, (entry) => entry.round >= 3, "the next round");
		expect(game.time.worldTime, "the clock left alone").toBe(held);
		await setSetting("conflictAdvancesTime", true);
	}, SLOW);
});
