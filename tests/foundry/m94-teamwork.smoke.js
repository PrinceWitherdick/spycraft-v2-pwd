/**
 * M94: shoulder to shoulder. Blood of Heroes' temporary vitality as a fight starts, taken first by a hit and gone with
 * the fight (p84); Horde Mastery's and Horde Supremacy's benefits for teammates (p176); Synchronized's backing for a
 * round (p39); Improved Fortune's dice counted as starting action dice (p43).
 */
import { startSession } from "../../module/actions/action-dice.js";
import { applyDamage } from "../../module/actions/damage.js";
import { actorRules, rollRules, rollerContext, useFeatAction } from "../../module/actions/feat-rules.js";
import { addStatus } from "../../module/actions/conditions.js";
import { perceivesToken } from "../../module/actions/senses.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, giveItems, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { SLOW, fight, giveFeats, loc, pause, releaseTargets, tokenOf, tokensDrawn, viewScene } from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
const linked = { prototypeToken: { actorLink: true } };

/** A vertical wall down the whole scene at a pixel column, blocking sight and sound. */
const column = (x) => ({
	c: [x, 0, x, 2000], move: CONST.WALL_MOVEMENT_TYPES.NORMAL, sight: CONST.WALL_SENSE_TYPES.NORMAL,
	light: CONST.WALL_SENSE_TYPES.NORMAL, sound: CONST.WALL_SENSE_TYPES.NORMAL
});

/** An agent of so many levels in a class, its prerequisites cleared. */
async function classAgent(name, levels) {
	const actor = await makeActor("agent", linked);
	const [cls] = await giveItems(actor, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	await actor.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	return actor;
}

/** The combatant of an actor in a combat. */
const combatantOf = (combat, actor) => combat.combatants.find((entry) => entry.actorId === actor.id);

describe("m94-teamwork", () => {
	it("Blood of Heroes gives temporary vitality to the Tactician and teammates in touch, a hit takes it first, and the fight's end clears it (p84)", async () => {
		releaseTargets();
		const holder = await classAgent("Tactician", 4);
		await waitFor(() => holder.system.featEffects?.combatTempVitality === 4, { message: "Blood of Heroes at Level 4" });
		const [near, far] = await Promise.all([makeActor("agent", linked), makeActor("agent", linked)]);
		const foe = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: holder, x: 2, y: 2, disposition: FRIENDLY }, { actor: near, x: 2, y: 4, disposition: FRIENDLY },
			{ actor: far, x: 12, y: 2, disposition: FRIENDLY }, { actor: foe, x: 20, y: 15, disposition: HOSTILE }]);
		await tokensDrawn(holder, near, far, foe);
		await canvas.scene.createEmbeddedDocuments("Wall", [column(1050)]);
		await waitFor(() => !perceivesToken(tokenOf(far), tokenOf(holder)), { message: "the far teammate cut off" });
		const combat = await fight([holder, near, far, foe].map(tokenOf), [20, 15, 12, 10]);
		await combat.startCombat();
		await waitFor(() => holder.system.vitality.temp === 4 && near.system.vitality.temp === 4, { message: "the temporary vitality" });
		expect(far.system.vitality.temp, "out of touch").toBe(0);
		expect(foe.system.vitality.temp, "not on the side").toBe(0);

		const sheet = await renderSheet(near);
		// The Modern file's Vitality meter draws it as a second slice, its tooltip saying "+4 temp"; the Classic record's
		// Vitality chip says "Vitality +4".
		const meter = sheet.element.querySelector(`.spycraft-ops__meter[aria-label="${loc("spycraft.agent.vitality")}"]`);
		const modern = Boolean(meter?.style.getPropertyValue("--meter-extra")) && (meter.querySelector(".spycraft-ops__meter-label")?.dataset.tooltip ?? "").includes(loc("spycraft.agent.tempVitality", { value: 4 }));
		const classic = sheet.element.textContent.includes(`${loc("spycraft.agent.vitality")} ${loc("spycraft.agent.tempVitalityShort", { value: 4 })}`);
		expect(modern || classic, `the sheet shows it (${sheet.constructor.name})`).toBe(true);
		await sheet.close();

		const vitality = near.system.vitality.value;
		await applyDamage(near, { amounts: [6], types: ["lethal"] });
		await waitFor(() => near.system.vitality.temp === 0, { message: "the temporary vitality taken first" });
		expect(near.system.vitality.value, "the rest off vitality").toBe(vitality - 2);

		await combat.delete();
		await waitFor(() => holder.system.vitality.temp === 0, { message: "gone with the fight" });
	}, SLOW);

	it("Horde Mastery and Horde Supremacy reach the holder's teammates while the side outnumbers the opposition 2 to 1 (p176)", async () => {
		releaseTargets();
		const holder = await makeActor("agent", linked);
		await giveFeats(holder, ["Horde Basics", "Horde Mastery", "Horde Supremacy"]);
		await waitFor(() => holder.system.rules?.some((rule) => rule.team && rule.name === "Horde Supremacy"), { message: "the team rules" });
		const [ally, other] = await Promise.all([makeActor("agent", linked), makeActor("agent", linked)]);
		const foe = await makeActor("agent", linked);
		await viewScene([{ actor: holder, x: 2, y: 2, disposition: FRIENDLY }, { actor: ally, x: 2, y: 4, disposition: FRIENDLY },
			{ actor: other, x: 2, y: 6, disposition: FRIENDLY }, { actor: foe, x: 4, y: 4, disposition: HOSTILE }]);
		await tokensDrawn(holder, ally, other, foe);
		const copies = (actor) => actorRules(actor).filter((rule) => String(rule.ref).startsWith("team:"));
		expect(copies(ally).map((rule) => rule.key ?? rule.roll).sort()).toEqual(["actionTime", "damage", "skill"]);
		expect(copies(ally)[0].name).toContain(holder.name);
		expect(copies(holder), "the holder keeps their own").toEqual([]);
		expect(copies(foe), "the other side gains nothing").toEqual([]);
		const grapple = rollRules(ally, "skill", { ...rollerContext(ally), action: "grapple" }).modifiers;
		expect(grapple.some((modifier) => modifier.value === 1 && modifier.type === "morale"), "the grapple's +1 at 3 to 1").toBe(true);
		const damage = rollRules(ally, "damage", { ...rollerContext(ally), band: "cqb" }).modifiers;
		expect(damage.some((modifier) => modifier.value === 2 && modifier.type === "morale"), "the CQB damage's +2").toBe(true);
		// Melee Range is within CQB Range (F-142).
		const melee = rollRules(ally, "damage", { ...rollerContext(ally), band: "melee" }).modifiers;
		expect(melee.some((modifier) => modifier.value === 2 && modifier.type === "morale"), "the +2 at Melee Range too").toBe(true);
		// Out of the fight, the holder gives nothing.
		await addStatus(holder, "unconscious");
		await waitFor(() => holder.statuses.has("unconscious"), { message: "the holder down" });
		expect(copies(ally)).toEqual([]);
	}, SLOW);

	it("Synchronized backs a teammate up for the round: +2 threat with skill checks and +5 Initiative Count, and spends the Hacker's round (p39)", async () => {
		releaseTargets();
		const hacker = await classAgent("Hacker", 10);
		const action = await waitFor(() => hacker.system.rules?.find((rule) => rule.kind === "action" && rule.synchronized), { message: "Synchronized" });
		expect(action.synchronized.stage, "1 teammate at Level 10").toBe(1);
		const [ally, control] = await Promise.all([makeActor("agent", linked), makeActor("agent", linked)]);
		const foe = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: hacker, x: 2, y: 2, disposition: FRIENDLY }, { actor: ally, x: 2, y: 4, disposition: FRIENDLY },
			{ actor: control, x: 12, y: 2, disposition: FRIENDLY }, { actor: foe, x: 20, y: 15, disposition: HOSTILE }]);
		await tokensDrawn(hacker, ally, control, foe);
		// Only the ally can see or hear the Hacker, so they're backed without asking.
		await canvas.scene.createEmbeddedDocuments("Wall", [column(1050)]);
		await waitFor(() => !perceivesToken(tokenOf(control), tokenOf(hacker)), { message: "the control cut off" });
		const combat = await fight([hacker, ally, control, foe].map(tokenOf), [20, 15, 15, 10]);
		await combat.startCombat();
		const threat = (actor) => rollRules(actor, "skill", rollerContext(actor)).threat;
		const before = threat(ally);

		expect(await useFeatAction(hacker, action.ref)).toBe(true);
		// The Hacker has the turn at 20, so the ally, still to act, rises to just below it rather than past it.
		await waitFor(() => combatantOf(combat, ally).initiative === 19, { message: `the ally's count (${combatantOf(combat, ally).initiative})` });
		expect(combat.combatant?.id, "the turn kept on the Hacker").toBe(combatantOf(combat, hacker).id);
		expect(combat.turns[combat.turn + 1]?.id, "the ally acts next").toBe(combatantOf(combat, ally).id);
		expect(threat(ally) - before, "+2 threat range").toBe(2);
		expect(threat(control), "not backed").toBe(before);
		await waitFor(() => combatantOf(combat, hacker).system.spent >= 2, { message: "the Hacker's round spent" });
		expect(await useFeatAction(hacker, action.ref), "once a round").toBe(false);

		// F-279: round 2 backs the other teammate, and round 1's is not carried over. The two swap sides of the wall, so
		// only the control can see or hear the Hacker in round 2. They move in round 1, as a move in round 2 would get that
		// round under way before the Hacker declares (p39). A move doesn't pass through a wall on v14, so the wall comes
		// down for the swap and goes back up.
		await canvas.scene.deleteEmbeddedDocuments("Wall", canvas.scene.walls.map((wall) => wall.id));
		await Promise.all([tokenOf(ally).document.update({ x: 1400, y: 400 }), tokenOf(control).document.update({ x: 200, y: 600 })]);
		await waitFor(() => tokenOf(ally).document.x === 1400 && tokenOf(control).document.x === 200, { message: "the two moved" });
		await canvas.scene.createEmbeddedDocuments("Wall", [column(1050)]);
		await waitFor(() => perceivesToken(tokenOf(control), tokenOf(hacker)) && !perceivesToken(tokenOf(ally), tokenOf(hacker)), { message: "the two swapped" });

		const count = game.messages.size;
		await combat.nextRound();
		await waitFor(() => combat.round === 2, { message: "the next round" });
		expect(combatantOf(combat, ally).initiative, "the +5 taken back").toBe(combatantOf(combat, control).initiative);
		expect(threat(ally), "the backing over").toBe(before);
		// The round's end posts its notes after the new round begins; the fight goes once they're in.
		await waitFor(() => game.messages.size > count, { message: "the round's notes" });
		await pause(500);

		expect(combat.combatant?.actorId, "the Hacker leads round 2").toBe(hacker.id);
		const notes = game.messages.size;
		expect(await useFeatAction(hacker, action.ref), "backing in round 2").toBe(true);
		await waitFor(() => threat(control) - before === 2, { message: "the control backed" });
		expect(threat(ally), "round 1's backing not carried into round 2").toBe(before);
		const flag = combat.getFlag(SYSTEM_ID, "synchronized");
		expect(flag.round).toBe(2);
		expect(Object.keys(flag.backed), "only this round's teammate on the flag").toEqual([combatantOf(combat, control).id]);
		await waitFor(() => game.messages.size > notes, { message: "the backing's note" });
		await pause(500);
		await combat.delete();
	}, SLOW);

	it("Improved Fortune's dice count toward a teammate's abilities that count starting action dice (p43)", async () => {
		const pointman = await classAgent("Pointman", 10);
		await waitFor(() => pointman.system.rules?.some((rule) => rule.key === "teamStartingDice"), { message: "Improved Fortune" });
		const mate = await makeActor("agent", { name: "Smoke Mate" });
		await mate.createEmbeddedDocuments("Item", [{ name: "Smoke Counter", type: "feat", system: { rules: [{ id: "dice", kind: "effect", key: "combatStartDice", value: "@startingDice" }] } }]);
		await startSession([mate]);
		const own = await waitFor(() => mate.system.featEffects?.combatStartDice, { message: "the counter" });
		expect(mate.system.actionDice.fortune).toBe(0);
		await startSession([mate, pointman]);
		await waitFor(() => mate.system.actionDice.fortune === 1, { message: "the fortune die recorded" });
		await waitFor(() => mate.system.featEffects?.combatStartDice === own + 1, { message: `the ability's count (${mate.system.featEffects?.combatStartDice})` });
	}, SLOW);
});
