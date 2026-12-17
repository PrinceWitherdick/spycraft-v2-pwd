/**
 * M70: climbing, footing and the outdoors. How far a Climb carries (p115–116, p198), Spider Basics' climb in a fight
 * (p198), Spider Supremacy's steady climb and kit, Spider Mastery's catch, Equilibrium Basics' shorter falls and
 * Mastery's narrow surface (p196), Combat Mobility's long Standard Move (p174), Dash's running jumps (p194) and a
 * Terrain feat's overland travel (p208–209).
 */
import { rollSkillCheck } from "../../module/actions/check.js";
import { addStatus } from "../../module/actions/conditions.js";
import { applyDamage } from "../../module/actions/damage.js";
import { openFall } from "../../module/actions/falling.js";
import { rollRules, rollerContext } from "../../module/actions/feat-rules.js";
import { initiativeBonus } from "../../module/actions/initiative.js";
import { cardState } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, messagesSince, stage, waitFor } from "./harness.js";
import {
	applyResult, cardElement, cardWith, change, clickCard, everyDie, fight, fill, fillNext, flagOf, giveFeats, linked, loc, newMessage, rollGcCheck, setDc,
	tokenOf, viewScene, withDice
} from "./helpers.js";

/** An agent holding the feats, once a rule they give has come through. */
async function agentWith(feats, ready) {
	const agent = await makeActor("agent", linked);
	await giveFeats(agent, feats);
	await waitFor(() => ready(agent), { message: `the rules of ${feats.join(", ")}` });
	return agent;
}

const effects = (agent) => agent.system.featEffects ?? {};

/** Answer the next check dialog: fill its fields and tick the feat box whose words include `box`. */
function fillWithBox(values, box) {
	answerDialog((_dialog, element) => {
		fill(element, values);
		const entry = [...element.querySelectorAll(".spycraft-feat-toggles__entry")].find((label) => label.textContent.includes(box));
		expect(entry, `a box for "${box}"`).toBeTruthy();
		change(entry.querySelector("input"), true);
	});
}
const cardText = (message) => cardElement(message)?.textContent.replace(/\s+/g, " ") ?? "";

describe("M70 climbing, footing and the outdoors", () => {
	it("a Climb card says how far it carries: ¼ Speed, or Spider Mastery's ½ up and full Speed down (p115, p198)", async () => {
		const plain = await makeActor("agent", linked);
		fillNext({ dc: "4" });
		const card = await withDice(everyDie(15), () => rollSkillCheck(plain, "athletics", { check: "climb" }));
		const quarter = Math.floor(plain.system.speed / 4);
		await waitFor(() => cardText(card).includes(loc("spycraft.climb.line", { up: quarter })), { message: `the climb line: ${cardText(card)}` });

		const spider = await agentWith(["Spider Basics", "Spider Mastery"], (agent) => effects(agent).climbUp === 0.5);
		fillNext({ dc: "4" });
		const climb = await withDice(everyDie(15), () => rollSkillCheck(spider, "athletics", { check: "climb" }));
		const speed = spider.system.speed;
		const line = loc("spycraft.climb.lineSpider", { up: Math.floor(speed / 2), down: speed, across: Math.floor(speed / 4) });
		await waitFor(() => cardText(climb).includes(line), { message: `the Spider line: ${cardText(climb)}` });
	});

	it("Spider Basics: attackers gain nothing while the character climbs, and the Covert feats add to Initiative (p198)", async () => {
		const agent = await agentWith(["Spider Basics"], (actor) => effects(actor).climbUnhindered);
		const before = initiativeBonus(agent).total;
		await addStatus(agent, "climbing");
		await waitFor(() => agent.system.conditionEffects.active.includes("climbing"), { message: "climbing" });
		expect(agent.system.conditionEffects.attackers.all).toBe(0);
		expect(initiativeBonus(agent).total - before, "1 Covert feat").toBe(1);
	});

	it("Spider Supremacy keeps climbing through damage, and its kit box takes 5 off the Climb DC (p198)", async () => {
		const agent = await agentWith(["Spider Basics", "Spider Mastery", "Spider Supremacy"], (actor) => effects(actor).climbSteady);
		await addStatus(agent, "climbing");
		const count = game.messages.size;
		// applyDamage waits on its damage listeners, the footing card's among them (module/actions/footing.js).
		await applyDamage(agent, { amounts: [3], types: ["lethal"], ignoreDr: true });
		expect(messagesSince(count).some((message) => flagOf(message, "footing")), "no Climb card again").toBe(false);
		fillWithBox({ dc: "25" }, "You carry a climbing kit");
		const climb = await withDice(everyDie(15), () => rollSkillCheck(agent, "athletics", { check: "climb" }));
		expect(cardState(climb).dc).toBe(20);
	});

	it("Spider Mastery may catch a fall along a DC 30 surface, at DC 40 (p116, p198)", async () => {
		const agent = await agentWith(["Spider Basics", "Spider Mastery"], (actor) => effects(actor).catchFallUpTo === 40);
		fillNext({ dc: "30" });
		const climb = await withDice(everyDie(2), () => rollSkillCheck(agent, "athletics", { check: "climb" }));
		const button = await waitFor(() => cardElement(climb)?.querySelector("[data-card-extra=catchFall]"), { message: "the catch button" });
		expect(button.textContent).toContain(loc("spycraft.fallCatch.button", { dc: 40 }));
	});

	it("Equilibrium Basics lands a 30 ft. fall as 10 ft. (p196)", async () => {
		const agent = await agentWith(["Equilibrium Basics"], (actor) => effects(actor).fallShorter === 20);
		await viewScene([{ actor: agent, x: 2, y: 2 }]);
		const count = game.messages.size;
		fillNext({ feet: 30, surface: "solid" });
		await openFall([agent]);
		const fall = await newMessage(count, (message) => flagOf(message, "fall"), "the fall card");
		await withDice([[4, 6]], async () => {
			await clickCard(fall, `[data-fall-action=land][data-uuid="${agent.uuid}"]`);
			await cardWith(loc("spycraft.fall.damage", { name: agent.name, total: 4 }), count);
		});
		const result = messagesSince(count).find((message) => message.content.includes(loc("spycraft.fall.shorter", { name: agent.name, feet: 10 })));
		expect(Boolean(result), "the shorter fall said").toBe(true);
	});

	it("Equilibrium Mastery's narrow surface takes 5 off a Balance DC (p196)", async () => {
		const agent = await agentWith(["Equilibrium Basics", "Equilibrium Mastery"], (actor) => effects(actor).tumbleFull);
		fillWithBox({ dc: "20" }, "On a narrow or uneven surface");
		const card = await withDice(everyDie(15), () => rollSkillCheck(agent, "acrobatics", { check: "balance" }));
		expect(cardState(card).dc).toBe(15);
		expect(cardState(card).tags ?? []).not.toContain("VIS");
	});

	it("Combat Mobility's Standard Move under Total Defense reaches twice the Speed, for a half action (p174)", async () => {
		const agent = await agentWith(["Combat Mobility"], (actor) => effects(actor).totalDefenseMove === 2);
		const npc = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: agent, x: 2, y: 2, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY }, { actor: npc, x: 18, y: 18, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }]);
		const combat = await fight([tokenOf(agent), tokenOf(npc)], [20, 10]);
		await combat.startCombat();
		const combatant = combat.combatants.find((entry) => entry.actorId === agent.id);
		await addStatus(agent, "totalDefense");
		await waitFor(() => agent.statuses.has("totalDefense"), { message: "Total Defense" });
		stage("twice the Speed");
		const token = tokenOf(agent);
		const squares = Math.floor((2 * agent.system.speed) / canvas.grid.distance);
		await token.document.move([{ x: token.document.x + squares * canvas.grid.size, y: token.document.y }]);
		await waitFor(() => combatant.system.travelled > agent.system.speed, { message: "the move recorded" });
		expect(combatant.system.movedHalves, `${combatant.system.travelled} ft.`).toBe(1);
	});

	it("Dash's running jumps go 25% farther (p194)", async () => {
		const agent = await agentWith(["Dash"], (actor) => effects(actor).runningJumpBonus === 25);
		fillNext({});
		const card = await withDice(everyDie(15), () => rollSkillCheck(agent, "acrobatics", { check: "jump" }));
		expect(cardState(card).jump.running).toBe(25);
	});

	it("a Forced March's card gives a Terrain feat's overland travel, counting the Speed 10 ft. higher (p117, p208)", async () => {
		const agent = await agentWith(["Arctic Training"], (actor) => (effects(actor).overlandTerrains ?? []).includes("arctic"));
		const card = await rollGcCheck(agent, "athletics", "forcedMarch");
		await setDc(card, cardOutcome(cardState(card)).result - 5);
		const count = game.messages.size;
		await applyResult(card);
		const start = loc("spycraft.exertion.overlandFeats", { rates: "" }).split(":")[0];
		await waitFor(() => messagesSince(count).some((message) => message.content.includes(start)), { message: "the Terrain feat's travel" });
		expect(agent.getFlag(SYSTEM_ID, "exertion")?.forcedMarch, "the boost").toBeTruthy();
	});

	it("F-100: Swamp Training's hearing synergy adds nothing to a passive Notice check, and its +3 to an active one (p94)", async () => {
		const agent = await agentWith(["Swamp Training"], (actor) => actor.system.rules?.some((rule) => rule.id === "hearing"));
		// 15 ranks of Survival for its +3 (one per 5): a Career Level 12 agent's most (p89).
		const [soldier] = await giveItems(agent, "classes", "Soldier");
		await agent.update({
			"system.advancement": Array.from({ length: 12 }, (_, index) => ({ class: soldier.id, vitality: index ? 6 : 0, attribute: "" })),
			"system.skills.survival.bought": [4, ...Array(11).fill(1)]
		});
		await waitFor(() => agent.system.skills.survival.ranks === 15, { message: "15 ranks of Survival" });
		// Awareness is passive (p148); the dialog asks no mode.
		const notice = async (mode, tick) => {
			const count = game.messages.size;
			if (tick) fillWithBox({}, "A Notice check by hearing");
			else fillNext({});
			await withDice([[10, 20]], () => rollSkillCheck(agent, "notice", { check: "awareness" }));
			const card = await newMessage(count, (message) => cardState(message)?.skill === "notice", "the Notice card");
			expect(cardState(card).mode).toBe(mode);
			return cardState(card).bonus;
		};
		expect(await notice("passive", true), "passive: the box adds nothing").toBe(await notice("passive", false));
		// Every Notice check active, as the Guide's Cultured makes them (p72).
		await agent.createEmbeddedDocuments("Item", [{ name: "Smoke Cultured", type: "feat", system: { rules: [{ id: "active", kind: "effect", key: "activeMode", value: true, when: { skill: "notice" } }] } }]);
		await waitFor(() => agent.system.rules?.some((rule) => rule.key === "activeMode"), { message: "every Notice check active" });
		expect(await notice("active", true) - await notice("active", false), "active: +3 synergy").toBe(3);
	});

	it("F-101: Aquatic Training's +2 insight with Survival counts underwater outside aquatic terrain (p208)", async () => {
		const agent = await agentWith(["Aquatic Training"], (actor) => actor.system.rules?.some((rule) => rule.name === "Aquatic Training" && rule.id === "insight"));
		const survival = () => rollRules(agent, "skill", { ...rollerContext(agent), skill: "survival" }).modifiers
			.filter((modifier) => modifier.type === "insight" && modifier.value === 2);
		expect(survival(), "dry, with no aquatic terrain").toEqual([]);
		await addStatus(agent, "underwater");
		await waitFor(() => agent.statuses.has("underwater"), { message: "underwater" });
		expect(survival(), "underwater").toHaveLength(1);
	});
});
