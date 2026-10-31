/**
 * Talents and Specialties as data (M40, p19–28): an origin's rules on an agent, its sheet row and buttons, the
 * free hint card, free picks, a free Request, Persistent's retry, a Suit's bribe, a Grifter's search, and owned
 * and sample-NPC copies brought up to the compendium.
 */
import { rollSkillCheck } from "../../module/actions/check.js";
import { addStatus } from "../../module/actions/conditions.js";
import { syncRules, useFeatAction } from "../../module/actions/feat-rules.js";
import { requestCheck } from "../../module/actions/gear.js";
import { cardState } from "../../module/chat/check-card.js";
import { synergyBoost } from "../../module/chat/group-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, importFromPack, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { clickCard, fill, fillNext, newMessage, pause, releaseTargets, rendered, tokenOf, tokensDrawn, viewScene, withDice } from "./helpers.js";
import { expectClean } from "./sheet-checks.js";

/** An agent with an origin from the compendium, once its rules are worked out. */
async function agentWith(pack, name, data = {}) {
	const agent = await makeActor("agent", data);
	const [origin] = await giveItems(agent, pack, name);
	await waitFor(() => agent.system.rules.some((rule) => rule.ref.startsWith(`origin:${origin.id}/`)), { message: `${name}'s rules` });
	return { agent, origin, rule: (key) => agent.system.rules.find((rule) => rule.ref.startsWith(`origin:${origin.id}/`) && (rule.key === key || rule.id === key)) };
}

/** Put an agent and an NPC on a scene, and target the NPC: its token's actor, which the rules act on. */
async function targetNpc(agent, npcName = "Thug") {
	const npc = await importFromPack("npcs", npcName);
	await viewScene([{ actor: agent, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY }, { actor: npc, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }]);
	await tokensDrawn(agent, npc);
	await pause(250);
	const token = tokenOf(npc);
	token.setTarget(true, { releaseOthers: true });
	return token.actor;
}

describe("origins as data", () => {
	it("Cunning's button shifts a targeted NPC's disposition once a session, from the sheet (p20)", async () => {
		const { agent, origin, rule } = await agentWith("talents", "Cunning");
		const sheet = await renderSheet(agent);
		const button = await waitFor(() => sheet.element.querySelector(`li[data-item-id="${origin.id}"] [data-action="featAction"]`), { message: "the origin's button" });
		expect(button.textContent).toContain("Improve disposition");
		expectClean(sheet.element, "the agent sheet with an origin row");
		const npc = await targetNpc(agent);
		const before = npc.system.dispositionToward(agent.id);
		expect(await useFeatAction(agent, rule("charm").ref)).toBe(true);
		await waitFor(() => npc.system.dispositionToward(agent.id) !== before, { message: "the disposition to improve" });
		// Its one use this session is spent.
		expect(await useFeatAction(agent, rule("charm").ref)).toBe(false);
	});

	it("Retired's hint card: a refusal gives the agent a bonus action die (p23)", async () => {
		const { agent, rule } = await agentWith("talents", "Retired");
		const dice = agent.system.actionDice.value;
		const count = game.messages.size;
		expect(await useFeatAction(agent, rule("hint").ref)).toBe(true);
		const card = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.hint, "the hint card");
		await clickCard(card, "[data-hint-action='refuse']");
		await waitFor(() => agent.system.actionDice.value === dice + 1, { message: "the bonus die" });
		await waitFor(() => card.flags[SYSTEM_ID].hint.answer === "refuse", { message: "the card answered" });
		const element = await rendered(card, (html) => !html.querySelector("[data-hint-action]"));
		expect(element.querySelector("[data-hint-action]")).toBeFalsy();
	});

	it("Privileged hands out a Caliber II legal immunity pick for the mission (p22)", async () => {
		const { agent, rule } = await agentWith("talents", "Privileged");
		expect(await useFeatAction(agent, rule("freePick").ref)).toBe(true);
		const item = await waitFor(() => agent.items.find((entry) => entry.name === "Legal help, immunity"), { message: "the pick" });
		expect(item.system.caliber).toBe(2);
		expect(item.system.pick.source).toBe("origin");
		expect(agent.system.warnings.some((warning) => warning.key === "spycraft.warnings.caliberOver")).toBe(false);
		// Once a mission.
		expect(await useFeatAction(agent, rule("freePick").ref)).toBe(false);
	});

	it("a Tribesman takes a melee weapon, and gains Defense Fighting Defensively (p28)", async () => {
		const { agent, rule } = await agentWith("specialties", "Tribesman");
		const weapons = agent.items.filter((item) => item.type === "weapon").length;
		expect(await useFeatAction(agent, rule("freePick").ref)).toBe(true);
		const weapon = await waitFor(() => agent.items.filter((item) => item.type === "weapon").length > weapons
			&& agent.items.find((item) => item.type === "weapon" && item.system.pick.source === "origin"), { message: "the weapon" });
		expect(weapon.system.caliber).toBeLessThan(3);
		const defense = agent.system.defense.total;
		await addStatus(agent, "fightDefensively");
		// The status's own dodge bonus and the Specialty's +1.
		await waitFor(() => agent.system.defense.total > defense + 1, { message: "the extra Defense" });
	});

	it("a Veteran makes a Request check with no action dice spent (p23)", async () => {
		const { agent, rule } = await agentWith("talents", "Veteran", { system: { gear: { reserve: { picks: { R: 1 } } } } });
		const dice = agent.system.actionDice.value;
		const free = rule("freeRequest");
		const count = game.messages.size;
		fillNext({ category: "R", caliber: "1", diceSpent: "1", free: free.ref });
		await withDice([[20, 20]], () => requestCheck(agent));
		await newMessage(count, (message) => message.content.includes(agent.name), "the request card");
		expect(agent.system.actionDice.value).toBe(dice);
		expect(agent.system.gear.reserve.picks.R).toBe(0);
		await waitFor(() => agent.system.featUses.some((record) => record.ref === free.ref), { message: "the use spent" });
	});

	it("Persistent retries a check free of its Retry penalties (p22)", async () => {
		const { agent, rule } = await agentWith("talents", "Persistent", { system: { skills: { investigation: { bought: [4] } } } });
		fillNext({ dc: "40" });
		const first = await withDice([[3, 20]], () => rollSkillCheck(agent, "investigation", { check: "detectSearch" }));
		expect(cardState(first).dc).toBe(40);
		answerDialog((_dialog, element) => {
			const box = element.querySelector("[name='featRules.0']");
			expect(box, "Persistent's box").toBeTruthy();
			box.checked = true;
			fill(element, { dc: "40", retry: true });
		});
		const second = await withDice([[3, 20]], () => rollSkillCheck(agent, "investigation", { check: "detectSearch" }));
		const state = cardState(second);
		expect(state.retry?.free).toBe(true);
		expect(state.retry?.error).toBe(0);
		expect(state.error).toBe(cardState(first).error);
		await waitFor(() => agent.system.featUses.some((record) => record.ref === rule("freeRetry").ref), { message: "the retry spent" });
	});

	it("a Suit's free bribe is made at the minimum and not paid (p27)", async () => {
		const { agent } = await agentWith("specialties", "Suit", { system: { skills: { bureaucracy: { bought: [4] } } } });
		const npc = await targetNpc(agent);
		answerDialog((_dialog, element) => {
			const box = element.querySelector("[name='featRules.0']");
			expect(box, "the Suit's box").toBeTruthy();
			box.checked = true;
		});
		// The bribe's own prompt asks only for the original DC: no offer.
		answerDialog((_dialog, element) => {
			expect(element.querySelector("[name='offer']")).toBeFalsy();
			fill(element, { dc: "15" });
		});
		const card = await withDice([[15, 20]], () => rollSkillCheck(agent, "bureaucracy", { check: "bribe" }));
		const state = cardState(card);
		expect(state.apply?.offer).toBe(0);
		expect(state.target?.uuid).toBe(npc.uuid);
		// No target left behind for the next batch's checks to aim at.
		releaseTargets();
	});

	it("a Grifter has the GC roll the targeted NPC's pockets with +4 (p24)", async () => {
		const { agent, rule } = await agentWith("specialties", "Grifter");
		await targetNpc(agent);
		const count = game.messages.size;
		expect(await useFeatAction(agent, rule("pockets").ref)).toBe(true);
		const card = await newMessage(count, (message) => message.content.includes("Grifter"), "the pockets card");
		expect(card.content).toContain("+4");
		releaseTargets();
	});

	it("a Student gains more from each cooperative or directed check's synergy (p27)", async () => {
		const { agent } = await agentWith("specialties", "Student");
		expect(agent.system.featEffects.synergyBoost).toBe(1);
		expect(synergyBoost(agent.uuid)).toBe(1);
	});

	it("shows an origin's rules on its sheet", async () => {
		const { origin } = await agentWith("specialties", "Spiritualist");
		const sheet = await renderSheet(origin);
		expect(sheet.element.querySelectorAll(".spycraft-feat-rules li").length).toBe(2);
		expectClean(sheet.element, "the Specialty's sheet");
	});

	it("brings an owned copy, and a sample NPC's, up to the compendium (rulesVersion)", async () => {
		const agent = await makeActor("agent");
		const [copy] = await giveItems(agent, "talents", "Witty");
		await copy.update({ "system.rules": [], "system.rulesVersion": 0 });
		const npc = await importFromPack("npcs", "Technician");
		const geek = npc.items.find((item) => item.name === "Geek");
		await geek.update({ "system.rules": [], "system.rulesVersion": 0 });
		await syncRules();
		await waitFor(() => copy.system.rulesVersion === 1 && geek.system.rulesVersion === 1, { message: "the copies brought up" });
		expect(copy.system.rules.length).toBe(1);
		expect(npc.system.rules.some((rule) => rule.key === "freeRequest")).toBe(true);
	});
});
