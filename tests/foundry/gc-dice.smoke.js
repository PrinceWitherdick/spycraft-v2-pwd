/**
 * The GC's action dice and dramatic scenes (M25): cheating fate, a d12 on a DC, an NPC's Defense raised against
 * a hit, healing and boosting an NPC, and what a dramatic scene changes (p399–400, p426).
 */
import { rollAttack } from "../../module/actions/attack.js";
import { currentMission } from "../../module/actions/campaign.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { raiseOpponentCount } from "../../module/actions/dramatic.js";
import { cheatFate } from "../../module/actions/npc-play.js";
import { endScene } from "../../module/actions/scene.js";
import { newMission } from "../../module/actions/gear.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { cardState } from "../../module/chat/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, it, makeActor, renderSheet, sceneWithTokens, waitFor } from "./harness.js";
import { cardElement, change, click, clickCard, closeGameControl, everyDie, fight, fillNext, loc, makePlayer, newMessage, openGameControl, refusedWith, rendered, setSetting, setting, tokenOf, withDice } from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

describe("gc-dice", () => {
	it("cheating fate saves a special NPC for 4 dice: it leaves, counts as defeated and can't return (p400)", async () => {
		const npc = await makeActor("npc", { name: "Smoke Villain", system: { category: "special" }, prototypeToken: { actorLink: true } });
		await sceneWithTokens([{ actor: npc, x: 2, y: 2 }]);
		await setSetting("gcActionDice", 5);
		const sheet = await renderSheet(npc);
		expect(sheet.element.querySelector("[data-action=cheatFate]"), "the sheet's Cheat fate button").toBeTruthy();
		answerDialog(() => "yes");
		expect(await cheatFate(npc)).toBe(true);
		expect(npc.getFlag(SYSTEM_ID, "cheatedFate")).toBe(true);
		expect(setting("gcActionDice")).toBe(1);
		expect(tokenOf(npc).document.hidden, "its token leaves the scene").toBe(true);
		expect(currentMission().npcs.find((row) => row.uuid === npc.uuid)?.done, "defeated in the ledger").toBe(true);
		// Once a mission.
		await setSetting("gcActionDice", 5);
		expect(await cheatFate(npc)).toBe(false);
		expect(setting("gcActionDice")).toBe(5);
	});

	it("anyone who dies in a dramatic scene stays dead, so can't cheat fate (p426)", async () => {
		const npc = await makeActor("npc", { system: { category: "special" } });
		await setSetting("dramaticScene", true);
		await setSetting("gcActionDice", 8);
		await npc.toggleStatusEffect("dead", { active: true });
		await waitFor(() => npc.getFlag(SYSTEM_ID, "diedDramatic"), { message: "the dramatic death noted" });
		await setSetting("dramaticScene", false);
		expect(await cheatFate(npc)).toBe(false);
		expect(setting("gcActionDice")).toBe(8);
		// The GC taking the dead status off by hand forgets it.
		await npc.toggleStatusEffect("dead", { active: false });
		await waitFor(() => !npc.getFlag(SYSTEM_ID, "diedDramatic"), { message: "the death forgotten" });
	});

	it("the GC boosts a player character's DC with a d12, once outside a dramatic scene (p399)", async () => {
		const user = await makePlayer();
		const agent = await makeActor("agent", { ownership: { [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } });
		await setSetting("gcActionDice", 2);
		fillNext({ dc: 15 });
		const card = await withDice([[14, 20]], () => rollSkillCheck(agent, "athletics"));
		const dc = cardState(card).dc;
		await withDice([[7, 12]], async () => {
			await clickCard(card, "[data-check-action=dcBoost]");
			await waitFor(() => cardState(card).dcBoosts?.length === 1, { message: "the DC boosted" });
		});
		expect(cardState(card).dc).toBe(dc + 7);
		expect(setting("gcActionDice")).toBe(1);
		const element = await rendered(card, (el) => el.textContent.includes(loc("spycraft.dice.dcBoosted", { boosts: "+7" })));
		expect(element.querySelector("[data-check-action=dcBoost]"), "one d12 a DC").toBeFalsy();
	});

	it("in a dramatic scene the GC's dice raise an NPC's Defense against a hit until it misses (p426)", async () => {
		const agent = await makeActor("agent", { prototypeToken: { actorLink: true } });
		const npc = await makeActor("npc", { name: "Smoke Guard", prototypeToken: { actorLink: true } });
		await sceneWithTokens([{ actor: agent, x: 2, y: 2, disposition: FRIENDLY }, { actor: npc, x: 3, y: 2, disposition: HOSTILE }]);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		await setSetting("dramaticScene", true);
		await setSetting("gcActionDice", 20);
		const count = game.messages.size;
		fillNext({});
		await withDice([[19, 20]], () => rollAttack(agent));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		expect(cardOutcome(cardState(card)).success, "the attack hits").toBe(true);
		const die = npc.system.gcDie;
		let spent = 0;
		while (cardOutcome(cardState(card)).success && spent < 20) {
			const boosts = cardState(card).dcBoosts?.length ?? 0;
			await withDice([[2, die]], async () => {
				await clickCard(card, "[data-check-action=dcBoost]");
				await waitFor(() => (cardState(card).dcBoosts?.length ?? 0) === boosts + 1, { message: "the Defense raised" });
			});
			spent++;
		}
		expect(cardOutcome(cardState(card)).success, "the hit became a miss").toBe(false);
		expect(setting("gcActionDice")).toBe(20 - spent);
		await waitFor(() => !cardElement(card)?.querySelector("[data-check-action=dcBoost]"), { message: "no more raises on a miss" });
	});

	it("the GC heals an NPC and boosts its Defense with dice of its type (p64, p399)", async () => {
		const npc = await makeActor("npc", { system: { category: "special" } });
		const die = npc.system.gcDie;
		await setSetting("gcActionDice", 3);
		await npc.update(npc.system.healthUpdate("vitality", 1));
		const sheet = await renderSheet(npc);
		fillNext({ value: 1 });
		await withDice([[3, die]], async () => {
			await click(sheet, ".spycraft-npc-play__dice [data-action=healVitality]");
			await waitFor(() => npc.system.vitality.value === Math.min(npc.system.vitality.max, 4), { message: "the vitality healed" });
		});
		expect(setting("gcActionDice")).toBe(2);
		const defense = npc.system.defense.total;
		await withDice([[2, die]], async () => {
			await click(sheet, ".spycraft-npc-play__dice [data-action=boostDefense]");
			await waitFor(() => npc.statuses.has("defenseBoost"), { message: "the Defense boost" });
		});
		expect(npc.system.defense.total).toBe(defense + 2);
		expect(setting("gcActionDice")).toBe(1);
		// One die boosts Defense at a time (p64): refused before a die is spent (module/actions/action-dice.js).
		await refusedWith("spycraft.dice.defenseBoostHeld", { name: npc.name }, () => click(sheet, ".spycraft-npc-play__dice [data-action=boostDefense]"));
		expect(setting("gcActionDice")).toBe(1);
	});

	it("a standard NPC healed with dice loses damage this scene, and no one heals with dice mid-combat (p335, p361)", async () => {
		const npc = await makeActor("npc", { system: { category: "standard", sceneDamage: 10 } });
		await setSetting("gcActionDice", 2);
		const sheet = await renderSheet(npc);
		fillNext({ value: 1 });
		await withDice([[3, npc.system.gcDie]], async () => {
			await click(sheet, ".spycraft-npc-play__dice [data-action=healVitality]");
			await waitFor(() => npc.system.sceneDamage === 7, { message: "the scene's damage to drop" });
		});
		const agent = await makeActor("agent", { prototypeToken: { actorLink: true } });
		await sceneWithTokens([{ actor: npc, x: 2, y: 2 }, { actor: agent, x: 4, y: 2 }]);
		const combat = await fight([tokenOf(npc), tokenOf(agent)], [10, 12]);
		await combat.startCombat();
		fillNext({ value: 1 });
		// Refused before a die is spent (module/actions/action-dice.js healWithDice).
		await refusedWith("spycraft.dice.healInCombat", { name: npc.name }, () => click(sheet, ".spycraft-npc-play__dice [data-action=healVitality]"));
		expect(npc.system.sceneDamage, "a Refresh first").toBe(7);
		expect(setting("gcActionDice")).toBe(1);
	});

	it("a prompted dramatic scene costs 4 dice and doubles opponents' Initiative, which the GC's dice raise (p400, p426)", async () => {
		const agent = await makeActor("agent", { prototypeToken: { actorLink: true } });
		const npc = await makeActor("npc", { name: "Smoke Opponent", prototypeToken: { actorLink: true } });
		await sceneWithTokens([{ actor: agent, x: 2, y: 2, disposition: FRIENDLY }, { actor: npc, x: 6, y: 2, disposition: HOSTILE }]);
		const combat = await fight([tokenOf(agent), tokenOf(npc)], [12, 14]);
		await combat.startCombat();
		await setSetting("gcActionDice", 6);
		const panel = await openGameControl("mission");
		fillNext({ choice: "prompted" });
		change(panel.element.querySelector("input[data-mission-toggle=dramatic]"), true);
		await waitFor(() => setting("dramaticScene") === true, { message: "the dramatic scene" });
		expect(setting("gcActionDice")).toBe(2);
		const opponent = combat.combatants.find((combatant) => combatant.actorId === npc.id);
		await waitFor(() => opponent.initiative === 28, { message: "the opponent's count doubled" });
		expect(combat.combatants.find((combatant) => combatant.actorId === agent.id).initiative, "the agent's count stays").toBe(12);
		await withDice([[3, npc.system.gcDie]], () => raiseOpponentCount(opponent));
		expect(opponent.initiative).toBe(31);
		expect(setting("gcActionDice")).toBe(1);
		// The scene's end ends it.
		await endScene();
		expect(setting("dramaticScene")).toBe(false);
		await closeGameControl(panel);
	});

	it("an opponent's Initiative card in a dramatic scene says its count is doubled (p426; F-074)", async () => {
		const agent = await makeActor("agent", { prototypeToken: { actorLink: true } });
		const npc = await makeActor("npc", { name: "Smoke Opponent", prototypeToken: { actorLink: true } });
		await sceneWithTokens([{ actor: agent, x: 2, y: 2, disposition: FRIENDLY }, { actor: npc, x: 6, y: 2, disposition: HOSTILE }]);
		await setSetting("dramaticScene", true);
		const combat = await fight([tokenOf(agent), tokenOf(npc)]);
		const opponent = combat.combatants.find((combatant) => combatant.actorId === npc.id);
		const before = game.messages.size;
		await withDice(everyDie(10), () => combat.rollInitiative([opponent.id]));
		const card = await newMessage(before, (message) => cardState(message)?.initiative?.combatant === opponent.id, "the Initiative card");
		const result = cardOutcome(cardState(card)).result;
		await waitFor(() => opponent.initiative === Math.min(50, result * 2), { message: `the count doubled from ${result}: ${opponent.initiative}` });
		const said = loc("spycraft.combat.dramaticDoubled", { most: 50 });
		expect((await rendered(card)).textContent, said).toContain(said);
	});

	it("every GC tool's button fits Game Control's Mission page on one line, its label centred on its icon", async () => {
		const panel = await openGameControl("mission");
		// The page, not the window: the tab rail hangs outside the window's edge.
		const page = panel.element.querySelector(".tab[data-tab=mission]");
		const win = page.getBoundingClientRect();
		const buttons = [...page.querySelectorAll(".spycraft-gc-dice__tools button")];
		expect(buttons.length, "the tools").toBeGreaterThan(10);
		for (const button of buttons) {
			const name = button.dataset.action;
			const box = button.getBoundingClientRect();
			expect(box.left >= win.left && box.right <= win.right, `${name} inside the page`).toBe(true);
			expect(button.scrollWidth <= button.clientWidth + 1, `${name} not cut off`).toBe(true);
			// One line of words, whose middle is the icon's (within the audit's 1.5px for an icon row).
			const words = [...button.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
			const range = document.createRange();
			range.selectNodeContents(words);
			const rects = [...range.getClientRects()].filter((rect) => rect.width > 1);
			expect(new Set(rects.map((rect) => Math.round(rect.top))).size, `${name} on one line`).toBe(1);
			const icon = button.querySelector("i").getBoundingClientRect();
			const text = rects[0];
			expect(Math.abs((icon.top + icon.bottom) / 2 - (text.top + text.bottom) / 2), `${name}'s label beside its icon`).toBeLessThan(1.5);
		}
		await closeGameControl(panel);
	});

	it("a new mission's Intel Phase starts as a standard scene (F-079)", async () => {
		await setSetting("dramaticScene", true);
		const caliber = setting("missionCaliber");
		fillNext({ caliber });
		await newMission();
		await waitFor(() => setting("dramaticScene") === false, { message: "the dramatic scene ended" });
		expect(currentMission().intelPhase, "the new mission's Intel Phase").toBe(true);
	});

	it("New Mission ends the last scene first, unless the GC unticks it (F-079)", async () => {
		const caliber = setting("missionCaliber");
		const before = setting("sceneCount");
		fillNext({ caliber });
		await newMission();
		expect(setting("sceneCount"), "the last scene ended").toBe(before + 1);
		// End Scene closes an Intel Phase, so it ran before the new one opened.
		expect(currentMission().intelPhase, "the new mission's Intel Phase").toBe(true);
		fillNext({ caliber, endScene: false });
		await newMission();
		expect(setting("sceneCount"), "the scene left as it was").toBe(before + 1);
		expect(currentMission().intelPhase, "the next mission's Intel Phase").toBe(true);
	});
});
