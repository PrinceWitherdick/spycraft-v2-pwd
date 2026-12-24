/**
 * Rolls and action dice (milestone M2): skill, Knowledge and save cards with their Boost, Activate
 * threat, Activate error and Set DC buttons; an agent's action dice and the GC's pool on its panel;
 * the Threat Level and dramatic scene settings; exploding and doubled dice; and group checks from
 * the Group Check window. The d20 and action dice are fixed where a test needs a threat or an error.
 */
import { SYSTEM_ID } from "../../module/system-id.js";
import { adjustAgentDice, awardDie, missionThreatLevel, refundRollerDice, rollActionDice, spendAgentDice } from "../../module/actions/action-dice.js";
import { rollKnowledgeCheck, rollQuickCheck, rollSkillCheck } from "../../module/actions/check.js";
import { promptSave, rollSave } from "../../module/actions/save.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { postRequestCard, rollRequested } from "../../module/chat/request-card.js";
import { answerDialog, describe, dialogLog, expect, giveItems, it, lastCard, makeActor, renderSheet, sceneWithTokens, waitFor } from "./harness.js";
import { RIFLE, agentWithGear, change, click, closeGameControl, fillNext, flagOf, loc, openGameControl, pause, releaseTargets, rendered, setSetting, setting, warnedBy, withDice } from "./helpers.js";
import { expectClean } from "./sheet-checks.js";

/** A Soldier 2 with 4 ranks of Athletics and some action dice. */
async function roller({ dice = 3, name } = {}) {
	const actor = await makeActor("agent", {
		...(name ? { name } : {}),
		system: {
			attributes: { str: { base: 14 }, dex: { base: 12 }, con: { base: 14 }, int: { base: 10 }, wis: { base: 12 }, cha: { base: 10 } },
			skills: { athletics: { bought: [4] } }
		}
	});
	const [soldier] = await giveItems(actor, "classes", "Soldier");
	await actor.update({
		"system.advancement": [{ class: soldier.id, vitality: 0, attribute: "" }, { class: soldier.id, vitality: 6, attribute: "" }],
		"system.actionDice.value": dice
	});
	return actor;
}

/** The card's state flag. */
const stateOf = (message) => flagOf(game.messages.get(message.id), "check");

/** Click one of a card's buttons and wait for the message to change. */
async function press(message, element, action, until) {
	const button = element.querySelector(`[data-check-action="${action}"]`);
	expect(button, `the card's ${action} button`).toBeTruthy();
	button.click();
	await waitFor(() => until(stateOf(message)), { message: `the card to record ${action}` });
	return rendered(message, (el) => !el.querySelector(`[data-check-action="${action}"]`)?.disabled);
}

/** Roll a skill check through its dialog, with a DC, and return the new card. */
async function rollSkill(actor, skill, { dc = 15, faces = [], fields = {} } = {}) {
	const count = game.messages.size;
	fillNext({ dc, ...fields });
	const message = await withDice(faces, () => rollSkillCheck(actor, skill));
	expect(message, "the check card").toBeTruthy();
	expect(game.messages.size).toBe(count + 1);
	return { message, element: await rendered(message) };
}

describe("rolls", () => {
	it("posts a skill check card from the Agent tab", async () => {
		const actor = await roller();
		const sheet = await renderSheet(actor);
		sheet.changeTab("main", "primary", { force: true });
		const count = game.messages.size;
		fillNext({ dc: 12 });
		await withDice([[11, 20]], async () => {
			sheet.element.querySelector("[data-action=rollSkill][data-skill=athletics]").click();
			await waitFor(() => game.messages.size > count, { message: "the check card" });
		});
		const { message, element } = await lastCard();
		const state = stateOf(message);
		expect(state.skill).toBe("athletics");
		expect(state.natural).toBe(11);
		expect(state.dc).toBe(12);
		// 4 ranks + the key attribute's modifier (Str +2 is the first listed for untyped Athletics).
		expect(state.bonus).toBe(actor.system.skills.athletics.bonuses[0].total);
		expect(element.querySelector(".spycraft-card__result").innerText.trim()).toBe(String(11 + state.bonus));
		expect(element.querySelector(".spycraft-outcome--good"), "a success line").toBeTruthy();
		expectClean(element, "the check card");
		// The roller boosts; the GM also sets the DC. A plain 11 neither threatens nor errs.
		expect(element.querySelector("[data-check-action=boost]")).toBeTruthy();
		expect(element.querySelector("[data-check-action=dc]")).toBeTruthy();
		expect(element.querySelector("[data-check-action=threat]")).toBe(null);
		expect(element.querySelector("[data-check-action=error]")).toBe(null);
		expect(dialogLog[0]?.answered).toBe("ok");
	});

	it("boosts a card with an exploding action die", async () => {
		const actor = await roller({ dice: 3 });
		const { message, element } = await rollSkill(actor, "athletics", { faces: [[5, 20]], dc: 30 });
		const die = actor.system.actionDice.die;
		const before = stateOf(message);
		expect(before.boosts).toEqual([]);
		// The die comes up its maximum and explodes into a 2 (p63).
		const after = await withDice([[die, die], [2, die]], () => press(message, element, "boost", (state) => state.boosts.length === 1));
		expect(stateOf(message).boosts).toEqual([die + 2]);
		expect(actor.system.actionDice.value).toBe(2);
		const result = Number(after.querySelector(".spycraft-card__result").innerText);
		expect(result).toBe(5 + before.bonus + die + 2);
		expect(after.querySelectorAll(".spycraft-card__boost")).toHaveLength(1);
		expectClean(after, "the boosted card");
	});

	it("refuses a boost with no dice left", async () => {
		const actor = await roller({ dice: 0 });
		const { message, element } = await rollSkill(actor, "athletics", { faces: [[5, 20]] });
		element.querySelector("[data-check-action=boost]").click();
		await pause();
		expect(stateOf(message).boosts).toEqual([]);
		expect(actor.system.actionDice.value).toBe(0);
	});

	it("activates a threat as a critical success", async () => {
		const actor = await roller({ dice: 3 });
		const { message, element } = await rollSkill(actor, "athletics", { faces: [[20, 20]], dc: 10 });
		expect(element.querySelector("[data-check-action=threat]"), "an Activate threat button on a natural 20").toBeTruthy();
		// The dice prompt starts at the threat's cost, 1 die.
		const after = await press(message, element, "threat", (state) => state.threatDice > 0);
		expect(stateOf(message).threatDice).toBe(1);
		expect(actor.system.actionDice.value).toBe(2);
		expect(after.querySelector(".fa-solid.fa-star"), "the critical line").toBeTruthy();
		expect(dialogLog.map((entry) => entry.answered)).toEqual(["ok", "ok"]);
		expectClean(after, "the critical card");
	});

	it("lets the GC activate an error from their pool", async () => {
		await setSetting("gcActionDice", 3);
		const actor = await roller({ dice: 3 });
		const { message, element } = await rollSkill(actor, "athletics", { faces: [[1, 20]], dc: 10 });
		expect(element.querySelector("[data-check-action=error]"), "an Activate error button on a natural 1").toBeTruthy();
		const after = await press(message, element, "error", (state) => state.errorDice > 0);
		expect(stateOf(message).errorDice).toBe(1);
		expect(setting("gcActionDice")).toBe(2);
		expect(actor.system.actionDice.value, "the roller pays nothing").toBe(3);
		expect(after.querySelector(".fa-solid.fa-skull"), "the critical failure line").toBeTruthy();
		// Boosting stops once an error is activated (p64).
		expect(after.querySelector("[data-check-action=boost]")).toBe(null);
	});

	it("lets the GM set the DC on the card", async () => {
		const actor = await roller();
		const { message, element } = await rollSkill(actor, "athletics", { faces: [[10, 20]], dc: "" });
		expect(stateOf(message).dc).toBe(null);
		fillNext({ dc: 40 });
		const after = await press(message, element, "dc", (state) => state.dc === 40);
		expect(after.querySelector(".spycraft-outcome--bad"), "a failure against DC 40").toBeTruthy();
	});

	it("rolls a doubled boost as 2 dice", async () => {
		const actor = await roller({ dice: 2 });
		// The dialog has no Doubled box since M187: the game reads every doubling from the roller's rules (Trademark Gear's
		// effect, here with no condition) and core abilities (doublesDice).
		await actor.createEmbeddedDocuments("Item", [{
			name: "Smoke Doubling", type: "feat", system: { rules: [{ id: "doubled", kind: "effect", key: "doubleBoost", value: true }] }
		}]);
		const { message, element } = await rollSkill(actor, "athletics", { faces: [[5, 20]] });
		expect(stateOf(message).perDie).toBe(2);
		// textContent, as the tag is set in capitals by the stylesheet.
		expect(element.textContent).toContain(game.i18n.localize("spycraft.check.doubledTag"));
		await withDice([[1, 4], [2, 4]], () => press(message, element, "boost", (state) => state.boosts.length === 1));
		expect(stateOf(message).boosts).toEqual([3]);
		expect(actor.system.actionDice.value).toBe(1);
	});

	it("rolls a Knowledge check to the GC blind", async () => {
		const actor = await roller();
		const count = game.messages.size;
		fillNext({ dc: "20" });
		const message = await withDice([[15, 20]], () => rollKnowledgeCheck(actor));
		expect(game.messages.size).toBe(count + 1);
		const state = stateOf(message);
		expect(state.knowledge).toBe(true);
		expect(state.mode).toBe("passive");
		expect(message.blind).toBe(true);
		expect(state.bonus, "Career Level + Int").toBe(actor.system.knowledge);
		expect(state.dc).toBe(20);
		const element = await rendered(message);
		expectClean(element, "the Knowledge card");
		expect(element.querySelector("[data-check-action=boost]"), "Knowledge checks can't be boosted").toBe(null);
	});

	it("rolls a save from the sheet with no threat or error", async () => {
		const actor = await roller({ dice: 2 });
		const sheet = await renderSheet(actor);
		const count = game.messages.size;
		fillNext({ dc: 15, unnamed: 1 });
		await withDice([[20, 20]], async () => {
			sheet.element.querySelector("[data-action=rollSave][data-save=fortitude]").click();
			await waitFor(() => game.messages.size > count, { message: "the save card" });
		});
		const { message, element } = await lastCard();
		const state = stateOf(message);
		expect(state.save.key).toBe("fortitude");
		expect(state.bonus).toBe(actor.system.saves.fortitude.total + 1);
		expect(state.dc).toBe(15);
		expect(element.querySelector("[data-check-action=threat]"), "a save can't threaten").toBe(null);
		expect(element.querySelector("[data-check-action=boost]"), "a save can be boosted").toBeTruthy();
		expectClean(element, "the save card");

		const reflex = await withDice([[2, 20]], () => rollSave(actor, "reflex", { dc: 25, reason: "Smoke" }));
		const reflexCard = await rendered(reflex);
		expect(stateOf(reflex).save.reason).toBe("Smoke");
		expect(reflexCard.querySelector(".spycraft-outcome--bad")).toBeTruthy();
		expect(reflexCard.querySelector("[data-check-action=error]"), "nor err").toBe(null);
	});

	it("spends, adjusts and heals with an agent's action dice", async () => {
		const actor = await roller({ dice: 3 });
		expect(await spendAgentDice(actor, 2)).toBe(true);
		expect(actor.system.actionDice.value).toBe(1);
		expect(await spendAgentDice(actor, 2), "not enough left").toBe(false);
		expect(actor.system.actionDice.value).toBe(1);
		await adjustAgentDice(actor, -5);
		expect(actor.system.actionDice.value, "never below 0").toBe(0);
		await adjustAgentDice(actor, 4);
		expect(actor.system.actionDice.value).toBe(4);
		// Only dice paid for something count as spent (p501), not a GC's correction, and a refund takes them off again.
		expect(actor.system.actionDice.spent, "the dice spent").toBe(2);
		await refundRollerDice(actor, 1);
		expect(actor.system.actionDice.value).toBe(5);
		expect(actor.system.actionDice.spent, "the die refunded").toBe(1);
		await spendAgentDice(actor, 1);
		expect(actor.system.actionDice.spent).toBe(2);

		// The sheet's Heal vitality spends dice on vitality (p335).
		await actor.update(actor.system.healthUpdate("vitality", 5));
		const sheet = await renderSheet(actor);
		fillNext({ value: 2 });
		const count = game.messages.size;
		await withDice([[3, 4], [2, 4]], async () => {
			await click(sheet, "[data-action=healVitality]");
			await waitFor(() => game.messages.size > count, { message: "the healing note" });
		});
		expect(actor.system.actionDice.value).toBe(2);
		expect(actor.system.vitality.value).toBe(10);
		// And 2 wound points a die.
		await actor.update(actor.system.healthUpdate("wounds", 10));
		fillNext({ value: 1 });
		await click(sheet, "[data-action=healWounds]");
		await waitFor(() => actor.system.wounds.value === 12, { message: "the wounds to heal" });
		expect(actor.system.actionDice.value).toBe(1);
		expect(actor.system.actionDice.spent, "the dice healed with").toBe(5);
		// Typing the dice left on the sheet, which isn't spending.
		const input = sheet.element.querySelector("input[name='system.actionDice.value']");
		change(input, 3);
		await waitFor(() => actor.system.actionDice.value === 3, { message: "the typed dice to save" });
		expect(actor.system.actionDice.spent).toBe(5);
	});

	it("explodes action dice on their maximum, and GC dice on a 1 in a dramatic scene", async () => {
		const plain = await withDice([[6, 6], [6, 6], [3, 6]], () => rollActionDice({ count: 1, die: 6 }));
		expect(plain.total).toBe(15);
		expect(plain.dice[0].results).toHaveLength(3);
		const bonus = await withDice([[2, 6], [4, 6]], () => rollActionDice({ count: 2, die: 6, bonus: 1 }));
		expect(bonus.total, "2 + 4 + 1 per die").toBe(8);
		const dramatic = await withDice([[1, 4], [3, 4]], () => rollActionDice({ count: 1, die: 4, dramatic: true }));
		expect(dramatic.dice[0].results).toHaveLength(2);
		expect(dramatic.total).toBe(4);
		const bleak = await withDice([[4, 4], [2, 4]], () => rollActionDice({ count: 1, die: 4, explode: "none" }));
		expect(bleak.dice[0].results).toHaveLength(1);
		expect(bleak.total).toBe(4);
	});

	it("runs the GC's pool from Game Control's Action dice page", async () => {
		await setSetting("gcActionDice", 2);
		await setSetting("missionCaliber", 2);
		const panel = await game.system.api.openGcDice();
		await waitFor(() => panel.rendered && panel.tabGroups.primary === "dice", { message: "Game Control's Action dice page" });
		const page = panel.element.querySelector(".tab[data-tab=dice]");
		expectClean(page, "the Action dice page");
		const click = async (selector, until) => {
			panel.element.querySelector(`.tab[data-tab=dice] ${selector}`).click();
			await waitFor(until, { message: `${selector} to take effect` });
		};
		// gc.smoke.js presses the pool's +1 and −1; a hint's die shows on the page.
		await click("[data-action=gcHint]", () => setting("gcActionDice") === 3);
		await waitFor(() => panel.element.querySelector(".tab[data-tab=dice] .spycraft-gc-dice__count .spycraft-stat__value")?.innerText.trim() === "3", { message: "the page to show 3" });

		// Rolling a GC die spends one and posts it for the GM.
		const count = game.messages.size;
		await withDice([[4, 4], [1, 4]], () => click("[data-action=rollGcDie]", () => game.messages.size > count));
		expect(setting("gcActionDice")).toBe(2);
		const note = game.messages.contents.at(-1);
		expect(note.rolls[0].total, "the d4 exploded").toBe(5);

		// Awarding a die gives the agent one, counts it for XP, and earns the GC one (p65, p400).
		const actor = await roller({ dice: 1 });
		await awardDie(actor);
		expect(actor.system.actionDice.value).toBe(2);
		expect(actor.system.actionDice.awarded).toBe(1);
		expect(setting("gcActionDice")).toBe(3);

		// A new session with nobody logged in: the GC's pool is 2 per Caliber (p399).
		const session = setting("session");
		answerDialog(() => "yes");
		panel.element.querySelector(".tab[data-tab=dice] [data-action=startSession]").click();
		await waitFor(() => setting("session") === session + 1, { message: "the session to start" });
		expect(setting("gcActionDice")).toBe(4);
		expect(dialogLog.at(-1)?.answered).toBe("yes");
		await closeGameControl(panel);
	});

	it("sets the Threat Level from Game Control's banner and the dramatic scene from its Mission page", async () => {
		const panel = await openGameControl("mission");
		const fallback = missionThreatLevel([]).default;
		expect(missionThreatLevel([]).adjustment).toBe(0);
		const step = (adjustment) => `[data-action=adjustThreat][data-adjustment="${adjustment}"]`;
		// Within 2 of the team's default (p425), stored as the step and confirmed first (Table 7.5).
		answerDialog(() => "yes");
		await click(panel, step(2));
		await waitFor(() => setting("threatAdjustment") === 2, { message: "the Threat Level's +2 step" });
		expect(missionThreatLevel([]).value).toBe(fallback + 2);
		await waitFor(() => panel.element.querySelector(step(2))?.getAttribute("aria-pressed") === "true", { message: "the banner to redraw" });
		answerDialog(() => "yes");
		await click(panel, step(0));
		await waitFor(() => setting("threatAdjustment") === 0, { message: "the Threat Level back to the default" });
		expect(missionThreatLevel([]).adjustment).toBe(0);

		// Scripted, it costs nothing (p400, p435).
		await setSetting("gcActionDice", 0);
		fillNext({ choice: "scripted" });
		const dramatic = panel.element.querySelector("input[data-mission-toggle=dramatic]");
		change(dramatic, true);
		await waitFor(() => setting("dramaticScene") === true, { message: "the dramatic scene" });
		// An NPC's boost is a GC die, which explodes on a 1 now.
		await setSetting("gcActionDice", 1);
		const npc = await makeActor("npc");
		await waitFor(() => npc.system.skills?.athletics, { message: "the NPC's skills" });
		const count = game.messages.size;
		fillNext({ dc: 10 });
		const message = await withDice([[10, 20]], () => rollSkillCheck(npc, "athletics"));
		expect(game.messages.size).toBe(count + 1);
		const element = await rendered(message);
		await withDice([[1, npc.system.gcDie ?? 4], [2, npc.system.gcDie ?? 4]], () => press(message, element, "boost", (state) => state.boosts.length === 1));
		expect(stateOf(message).boosts).toEqual([3]);
		expect(setting("gcActionDice")).toBe(0);
		await closeGameControl(panel);
	});

	it("runs a cooperative check from the Group Check window", async () => {
		const leader = await roller({ name: "Smoke Leader" });
		const helper = await roller({ name: "Smoke Helper" });
		const app = await game.system.api.openGroupCheck();
		await waitFor(() => app.rendered, { message: "the Group Check window" });
		expectClean(app.element, "the Group Check window");
		const form = app.element;
		change(form.querySelector("[name=mode]"), "cooperative");
		form.querySelector("[name=check]").value = "athletics||str";
		expect(form.querySelector("[name=check]").value, "an untyped Athletics check to choose").toBe("athletics||str");
		form.querySelector("[name=dc]").value = "15";
		form.querySelector(`[name="agents.${leader.id}.include"]`).checked = true;
		form.querySelector(`[name="agents.${helper.id}.include"]`).checked = true;
		form.querySelector(`[name=lead][value="${leader.id}"]`).checked = true;
		const count = game.messages.size;
		form.querySelector("button[type=submit]").click();
		await waitFor(() => game.messages.size > count, { message: "the group card" });
		await waitFor(() => !app.rendered, { message: "the window to close" });
		const group = game.messages.contents.at(-1);
		expect(group.flags[SYSTEM_ID].group.mode).toBe("cooperative");
		expect(group.flags[SYSTEM_ID].group.participants.map((entry) => entry.role).sort()).toEqual(["helper", "leader"]);

		// Only the leader may roll first.
		let card = await rendered(group, (el) => el.querySelector("[data-group-action=roll]"));
		let buttons = [...card.querySelectorAll("[data-group-action=roll]")];
		expect(buttons.map((button) => button.dataset.actor)).toEqual([leader.uuid]);
		await withDice([[14, 20]], async () => {
			buttons[0].click();
			await waitFor(() => game.messages.size > count + 1, { message: "the leader's card" });
		});
		const leaderCard = game.messages.contents.at(-1);
		expect(stateOf(leaderCard).group).toEqual({ message: group.id, role: "leader" });
		expect(stateOf(leaderCard).dc).toBe(15);

		// Then the helper, against the DC the leader's result sets (p93).
		card = await rendered(group, (el) => el.querySelector(`[data-group-action=roll][data-actor="${helper.uuid}"]`));
		buttons = [...card.querySelectorAll("[data-group-action=roll]")];
		expect(buttons.map((button) => button.dataset.actor)).toEqual([helper.uuid]);
		await withDice([[18, 20]], async () => {
			buttons[0].click();
			await waitFor(() => game.messages.size > count + 2, { message: "the helper's card" });
		});
		const helperCard = game.messages.contents.at(-1);
		expect(stateOf(helperCard).group.role).toBe("helper");
		expect(stateOf(helperCard).dc).toBeFinite();
		// The helper's success passes synergy to the leader's card.
		await waitFor(() => stateOf(leaderCard).cooperative?.synergy === 1, { message: "the help to reach the leader's card" });
		const leaderState = stateOf(leaderCard);
		expect(leaderState.cooperative.unnamed).toBe(0);
		// +1 synergy on the leader's result (p93).
		expect(cardOutcome(leaderState).bonus).toBe(leaderState.bonus + 1);
		card = await rendered(group, (el) => !el.querySelector("[data-group-action=roll]"));
		expectClean(card, "the group card");
		expectClean(await rendered(leaderCard), "the leader's card");
	}, { timeout: 30_000 });

	it("runs a task-based Knowledge check as a cooperative check (p101)", async () => {
		const leader = await roller({ name: "Smoke Navigator" });
		const helper = await roller({ name: "Smoke Map Reader" });
		const app = await game.system.api.openGroupCheck();
		await waitFor(() => app.rendered, { message: "the Group Check window" });
		const form = app.element;
		// Finding the way and another simple task are offered; a question, which may be no group check, isn't.
		const offered = [...form.querySelectorAll("#spycraft-group-check option")].map((option) => option.value).filter((value) => value.startsWith("knowledge|"));
		expect(offered).toEqual(["knowledge|navigate|int", "knowledge|task|int"]);
		change(form.querySelector("[name=mode]"), "cooperative");
		form.querySelector("[name=check]").value = "knowledge|navigate|int";
		form.querySelector("[name=dc]").value = "20";
		form.querySelector(`[name="agents.${leader.id}.include"]`).checked = true;
		form.querySelector(`[name="agents.${helper.id}.include"]`).checked = true;
		form.querySelector(`[name=lead][value="${leader.id}"]`).checked = true;
		const count = game.messages.size;
		form.querySelector("button[type=submit]").click();
		await waitFor(() => game.messages.size > count, { message: "the group card" });
		await waitFor(() => !app.rendered, { message: "the window to close" });
		const group = game.messages.contents.at(-1);
		const entries = group.flags[SYSTEM_ID].group.participants;
		expect(entries.map((entry) => [entry.skill, entry.check, entry.attribute])).toEqual([["knowledge", "navigate", "int"], ["knowledge", "navigate", "int"]]);
		// Career level + Int modifier, and the career level standing for ranks.
		expect(entries[0].ranks).toBe(leader.system.careerLevel);

		let card = await rendered(group, (el) => el.querySelector("[data-group-action=roll]"));
		expectClean(card, "the group card");
		let buttons = [...card.querySelectorAll("[data-group-action=roll]")];
		expect(buttons.map((button) => button.dataset.actor)).toEqual([leader.uuid]);
		// The dialog names the one thing the check is for, and the group's DC in place of the DC choice.
		let seen = null;
		answerDialog((_dialog, element) => {
			seen = {
				kinds: [...element.querySelectorAll("[name=kind] option")].map((option) => option.value),
				dcField: Boolean(element.querySelector("[name=dc]"))
			};
		});
		await withDice([[14, 20]], async () => {
			buttons[0].click();
			await waitFor(() => game.messages.size > count + 1, { message: "the leader's card" });
		});
		expect(seen).toEqual({ kinds: ["navigate"], dcField: false });
		const leaderCard = game.messages.contents.at(-1);
		const leaderState = stateOf(leaderCard);
		expect(leaderState.knowledge).toBe(true);
		expect(leaderState.knowledgeKind).toBe("navigate");
		expect(leaderState.group).toEqual({ message: group.id, role: "leader" });
		expect(leaderState.dc).toBe(20);

		card = await rendered(group, (el) => el.querySelector(`[data-group-action=roll][data-actor="${helper.uuid}"]`));
		buttons = [...card.querySelectorAll("[data-group-action=roll]")];
		await withDice([[18, 20]], async () => {
			buttons[0].click();
			await waitFor(() => game.messages.size > count + 2, { message: "the helper's card" });
		});
		const helperState = stateOf(game.messages.contents.at(-1));
		expect(helperState.group.role).toBe("helper");
		// A set DC: each helper's is 15 (p93).
		expect(helperState.dc).toBe(15);
		await waitFor(() => stateOf(leaderCard).cooperative?.synergy === 1, { message: "the help to reach the leader's card" });
		expectClean(await rendered(leaderCard), "the leader's card");
	}, { timeout: 30_000 });

	it("runs an opposed check against the GC's side", async () => {
		const first = await roller({ name: "Smoke Runner" });
		const second = await roller({ name: "Smoke Chaser" });
		const app = await game.system.api.openGroupCheck();
		await waitFor(() => app.rendered, { message: "the Group Check window" });
		const form = app.element;
		change(form.querySelector("[name=mode]"), "opposed");
		form.querySelector("[name=check]").value = "athletics||str";
		for (const actor of [first, second]) form.querySelector(`[name="agents.${actor.id}.include"]`).checked = true;
		form.querySelector("[name=gcLabel]").value = "Guards";
		form.querySelector("[name=gcBonus]").value = "2";
		const count = game.messages.size;
		form.querySelector("button[type=submit]").click();
		await waitFor(() => game.messages.size > count, { message: "the group card" });
		const group = game.messages.contents.at(-1);
		expect(group.flags[SYSTEM_ID].group.gcSide.label).toBe("Guards");

		const rollFor = async (uuid, face) => {
			const card = await rendered(group, (el) => el.querySelector(`[data-group-action=roll][data-actor="${uuid}"]`));
			const before = game.messages.size;
			await withDice([[face, 20]], async () => {
				card.querySelector(`[data-group-action=roll][data-actor="${uuid}"]`).click();
				await waitFor(() => game.messages.size > before, { message: "a side's card" });
			});
			return game.messages.contents.at(-1);
		};
		const firstCard = await rollFor(first.uuid, 19);
		expect(stateOf(firstCard).take, "no taking 10 in an opposed check").toBe(0);
		await rollFor(second.uuid, 3);
		let card = await rendered(group, (el) => el.querySelector("[data-group-action=gc]"));
		const before = game.messages.size;
		await withDice([[4, 20]], async () => {
			card.querySelector("[data-group-action=gc]").click();
			await waitFor(() => game.messages.size > before, { message: "the GC's roll" });
		});
		await waitFor(() => game.messages.get(group.id).flags[SYSTEM_ID].group.gcSide.result === 6, { message: "the GC's result on the card" });
		const winner = game.i18n.format("spycraft.group.winner", { name: first.name });
		card = await rendered(group, (el) => el.innerText.includes(winner));
		expectClean(card, "the opposed group card");
	}, { timeout: 30_000 });

	it("an NPC group's team check rolls with the bonus its quality picks, and an uncoordinated one can't cooperate (p453)", async () => {
		const squad = await makeActor("npc", { name: "Smoke Squad", system: { category: "standard", group: true, qualities: [{ key: "synchronized", rank: 1 }] } });
		const sergeant = await makeActor("npc", { name: "Smoke Sergeant", system: { category: "standard", group: true, commander: true } });
		// A linked NPC is one character however many tokens they have.
		const boss = await makeActor("npc", { name: "Smoke Boss", system: { category: "special" }, prototypeToken: { actorLink: true } });
		await sceneWithTokens([
			{ actor: squad, x: 2, y: 2 }, { actor: squad, x: 4, y: 2 }, { actor: sergeant, x: 6, y: 2 },
			{ actor: boss, x: 8, y: 2 }, { actor: boss, x: 10, y: 2 }
		]);
		expect(squad.system.traits).toContain("synchronized");
		const open = async () => {
			const app = await game.system.api.openGroupCheck();
			await waitFor(() => app.rendered, { message: "the Group Check window" });
			for (const box of app.element.querySelectorAll("input[name$='.include']")) box.checked = false;
			app.element.querySelector("[name=check]").value = "athletics||str";
			return app;
		};
		let app = await open();
		expectClean(app.element, "the Group Check window with NPCs");
		const rows = [...app.element.querySelectorAll("input[name^='npcs.'][name$='.include']")];
		expect(rows, "one row for the squad, whose two tokens share it, one for its commander and one for the boss").toHaveLength(3);
		app.element.querySelector("[name=need]").value = "worst";
		for (const box of rows) box.checked = true;
		const count = game.messages.size;
		app.element.querySelector("button[type=submit]").click();
		await waitFor(() => game.messages.size > count, { message: "the group card" });
		const group = game.messages.contents.at(-1);
		const state = group.flags[SYSTEM_ID].group;
		const ids = state.participants.map((entry) => entry.actor);
		expect(new Set(ids).size, "no participant twice").toBe(ids.length);
		expect(state.need, "synchronized always takes the higher bonus").toBe("best");
		expect(state.npcRule).toBe("synchronized");
		const highest = Math.max(...state.participants.map((entry) => entry.bonus));
		const card = await rendered(group, (el) => el.querySelector("[data-group-action=roll]"));
		expect([...card.querySelectorAll("[data-group-action=roll]")].map((button) => button.dataset.actor))
			.toEqual(state.participants.filter((entry) => entry.bonus === highest).map((entry) => entry.actor));
		expect(card.textContent).toContain(loc("spycraft.group.npcRule.synchronized"));
		expectClean(card, "the NPC group's card");

		await squad.update({ "system.qualities": [{ key: "uncoordinated", rank: 1 }] });
		// The card is posted before its window closes; opened again too soon, it's the one on its way out.
		await waitFor(() => !foundry.applications.instances.has(app.id), { message: "the first window closed" });
		app = await open();
		change(app.element.querySelector("[name=mode]"), "cooperative");
		// By its token: tokens made together needn't come in the order given, so the squad's row may not be the first.
		const squadRow = [...app.element.querySelectorAll("input[name^='npcs.'][name$='.include']")]
			.find((row) => canvas.scene.tokens.get(row.name.split(".")[1])?.actorId === squad.id);
		squadRow.checked = true;
		const key = squadRow.name.split(".")[1];
		app.element.querySelector(`[name=lead][value="${key}"]`).checked = true;
		const before = game.messages.size;
		await warnedBy(() => app.element.querySelector("button[type=submit]").click(), "the uncoordinated group's warning");
		expect(game.messages.size, "no cooperative check for an uncoordinated group").toBe(before);
		expect(app.rendered, "the window stays open").toBe(true);
		await app.close({ animate: false });
	}, { timeout: 30_000 });

	// F-050: the odds hold to the result cap. Untrained, cap 15, against DC 16: a threat lifts the cap only on a check
	// that succeeds under it (book check, p98), so no roll reaches it, whatever the bonus; taken 20, the cap still holds (p100).
	it("the roll dialog's odds hold to the result cap (F-050)", async () => {
		releaseTargets();
		const actor = await roller();
		expect(actor.system.skills.acrobatics.ranks, "untrained").toBe(0);
		expect(actor.system.skills.acrobatics.resultCap, "the untrained cap").toBe(15);
		const seen = {};
		answerDialog((_dialog, element) => {
			const read = () => element.querySelector(".spycraft-check-dialog__odds")?.textContent ?? "";
			change(element.querySelector("[name=dc]"), "16");
			seen.rolled = read();
			change(element.querySelector("[name=take]"), "20");
			seen.taken = read();
			change(element.querySelector("[name=take]"), "0");
		});
		// Balance can be taken 20 (p108).
		await withDice([[11, 20]], () => rollSkillCheck(actor, "acrobatics", { check: "balance" }));
		expect(seen.rolled).toBe(loc("spycraft.check.readout.odds", { chance: 0, dc: 16 }));
		expect(seen.taken).toBe(loc("spycraft.check.readout.short", { dc: 16 }));
	}, { timeout: 30_000 });

	// M184: the dialog as a quick roll. The Advanced fold's count, its opening by itself and as the player left it, and the
	// read-out's formula and odds as the dialog changes.
	it("the roll dialog's Advanced fold and read-out (M184)", async () => {
		releaseTargets();
		const standard = loc("spycraft.check.advancedStandard");
		const fold = (element) => element.querySelector("details.spycraft-check-dialog__advanced");
		const count = (element) => element.querySelector(".spycraft-check-dialog__advanced-count").textContent;
		const formula = (element) => element.querySelector(".spycraft-check-dialog__formula").textContent;
		const odds = (element) => element.querySelector(".spycraft-check-dialog__odds")?.textContent ?? null;
		/** The formula's bonus: "1d20 + 6" is 6, "1d20 − 2" is -2. */
		const bonusOf = (element) => {
			const [, sign, size] = formula(element).match(/([+−]) (\d+)$/) ?? [];
			return sign ? (sign === "−" ? -1 : 1) * Number(size) : null;
		};
		await setSetting("checkAdvancedOpen", false);
		// 5 Acrobatics ranks lend +1 synergy (p99).
		const actor = await roller();
		await actor.update({ "system.skills.acrobatics.bought": [4, 1] });
		await waitFor(() => actor.system.skills.acrobatics.ranks === 5, { message: "5 Acrobatics ranks" });
		// (a) A plain roll opens with the fold closed, all standard. (b) Take 10 in the closed fold counts as 1 change,
		// puts 10 in place of the die, and the card takes 10.
		let seen = null;
		answerDialog((_dialog, element) => {
			seen = { open: fold(element).open, count: count(element) };
			change(element.querySelector("[name=take]"), "10");
			seen.changed = count(element);
			seen.formula = formula(element);
		});
		const taken = await withDice([[11, 20]], () => rollSkillCheck(actor, "athletics", { check: "swim" }));
		expect(seen.open, "the fold starts closed").toBe(false);
		expect(seen.count).toBe(standard);
		expect(seen.changed).toBe(loc("spycraft.check.advancedCount", { count: 1 }));
		expect(seen.formula.startsWith("10 + "), seen.formula).toBe(true);
		expect(stateOf(taken).take).toBe(10);

		// (e) The formula and odds follow the modifier and the synergy; (6) the formula's bonus is the card's, with the
		// check, synergy and the typed modifier changed (M187: the named modifier fields went, and Swim takes no gear, so
		// its Gear select is hidden; Multi-tasking asks for its second check, so it isn't ticked here).
		seen = {};
		answerDialog((_dialog, element) => {
			change(element.querySelector("[name=dc]"), "15");
			seen.plain = { bonus: bonusOf(element), odds: odds(element) };
			change(element.querySelector("[name=unnamed]"), "3");
			seen.unnamed = { bonus: bonusOf(element), odds: odds(element) };
			change(element.querySelector("[name=synergy]"), "");
			seen.none = bonusOf(element);
			change(element.querySelector("[name=synergy]"), "acrobatics");
			seen.acrobatics = bonusOf(element);
			seen.final = bonusOf(element);
		});
		const message = await withDice([[11, 20]], () => rollSkillCheck(actor, "athletics", { check: "swim" }));
		expect(seen.plain.odds).toContain("%");
		expect(seen.unnamed.bonus).toBe(seen.plain.bonus + 3);
		expect(seen.unnamed.odds === seen.plain.odds, "the odds move with the bonus").toBe(false);
		expect(seen.acrobatics).toBe(seen.none + 1);
		expect(seen.final, "the read-out's bonus is the card's").toBe(stateOf(message).bonus);

		// (d) The player opening the fold is remembered, and the next dialog opens open.
		answerDialog(async (_dialog, element) => {
			fold(element).open = true;
			await waitFor(() => setting("checkAdvancedOpen") === true, { message: "the fold's state saved" });
		});
		await withDice([[11, 20]], () => rollSkillCheck(actor, "athletics", { check: "swim" }));
		seen = null;
		answerDialog((_dialog, element) => {
			seen = fold(element).open;
		});
		await withDice([[11, 20]], () => rollSkillCheck(actor, "athletics", { check: "swim" }));
		expect(seen, "the next dialog opens open").toBe(true);
		await setSetting("checkAdvancedOpen", false);

		// (c) A box the game ticks inside the fold opens it: a drawn rifle leaves no hand free for a Hands-On check (p103).
		const gunner = await agentWithGear([RIFLE]);
		await gunner.items.find((item) => item.name === RIFLE).update({ "system.ready": "drawn" });
		seen = null;
		answerDialog((_dialog, element) => {
			seen = { open: fold(element).open, oneHand: element.querySelector("[name=oneHand]").checked, count: count(element) };
		});
		await withDice([[11, 20]], () => rollSkillCheck(gunner, "athletics", { check: "bind" }));
		expect(seen.oneHand, "One hand ticked").toBe(true);
		expect(seen.open, "the fold opens by itself").toBe(true);
		expect(seen.count).toBe(loc("spycraft.check.advancedCount", { count: 1 }));
		expect(setting("checkAdvancedOpen"), "opened by the game, not saved").toBe(false);

		// (f) A GC's request shows no odds. It's closed by the time the dialog is, so nothing is rolled.
		seen = null;
		answerDialog((_dialog, element) => {
			seen = { odds: element.querySelector(".spycraft-check-dialog__odds"), formula: formula(element) };
		});
		const request = { message: "m184", dc: 15, hideDc: false, threat: 0, error: 0, modifier: 2, mode: null, stillOpen: () => false };
		expect(await rollSkillCheck(actor, "athletics", { check: "swim", request }), "nothing rolled").toBeFalsy();
		expect(seen.odds, "no odds on a request").toBe(null);
		expect(seen.formula.startsWith("1d20 "), seen.formula).toBe(true);
	}, { timeout: 30_000 });

	// M185: the Knowledge and save dialogs on M184's pattern. Their read-outs follow the dialog and match the card, their
	// folds count what's changed and share the skill check's remembered state.
	it("the Knowledge and save dialogs' read-outs and folds (M185)", async () => {
		releaseTargets();
		const formula = (element) => element.querySelector(".spycraft-check-dialog__formula").textContent;
		const bonusOf = (element) => {
			const [, sign, size] = formula(element).match(/([+−]) (\d+)$/) ?? [];
			return sign ? (sign === "−" ? -1 : 1) * Number(size) : null;
		};
		const count = (element) => element.querySelector(".spycraft-check-dialog__advanced-count").textContent;
		await setSetting("checkAdvancedOpen", false);
		const actor = await roller();
		// 5 Acrobatics ranks, so it may lend the Knowledge check synergy (p101).
		await actor.update({ "system.skills.acrobatics.bought": [4, 1] });
		// Knowledge: the Modifier and the synergy move the bonus; the card's is the read-out's. (M187 took the
		// discretionary field away; the synergy select stands in the fold.)
		let seen = {};
		answerDialog((_dialog, element) => {
			seen.open = element.querySelector(".spycraft-check-dialog__advanced").open;
			seen.plain = bonusOf(element);
			change(element.querySelector("[name=unnamed]"), "2");
			seen.unnamed = bonusOf(element);
			change(element.querySelector("[name=synergy]"), "acrobatics");
			seen.count = count(element);
			change(element.querySelector("[name=dc]"), "20");
			seen.odds = element.querySelector(".spycraft-check-dialog__odds").textContent;
			seen.final = bonusOf(element);
		});
		const knowledge = await withDice([[11, 20]], () => rollKnowledgeCheck(actor));
		expect(seen.open, "the fold starts closed").toBe(false);
		expect(seen.unnamed).toBe(seen.plain + 2);
		expect(seen.count).toBe(loc("spycraft.check.advancedCount", { count: 1 }));
		expect(seen.odds).toContain("%");
		expect(seen.final, "the Knowledge read-out's bonus is the card's").toBe(stateOf(knowledge).bonus);

		// A Reflex save: cover and the Modifier move the bonus; the card's is the read-out's.
		seen = {};
		answerDialog((_dialog, element) => {
			seen.plain = bonusOf(element);
			change(element.querySelector("[name=cover]"), "2");
			seen.cover = bonusOf(element);
			seen.count = count(element);
			change(element.querySelector("[name=unnamed]"), "-1");
			change(element.querySelector("[name=dc]"), "15");
			seen.odds = element.querySelector(".spycraft-check-dialog__odds").textContent;
			seen.final = bonusOf(element);
		});
		const save = await withDice([[11, 20]], () => promptSave(actor, "reflex"));
		expect(seen.cover > seen.plain, "½ cover helps a Reflex save").toBe(true);
		expect(seen.count).toBe(loc("spycraft.check.advancedCount", { count: 1 }));
		expect(seen.odds).toContain("%");
		expect(seen.final, "the save read-out's bonus is the card's").toBe(stateOf(save).bonus);

		// The player opening the save's fold is remembered for the skill check's too: one setting for the three.
		answerDialog(async (_dialog, element) => {
			element.querySelector(".spycraft-check-dialog__advanced").open = true;
			await waitFor(() => setting("checkAdvancedOpen") === true, { message: "the fold's state saved" });
		});
		await withDice([[11, 20]], () => promptSave(actor, "fortitude"));
		seen = null;
		answerDialog((_dialog, element) => {
			seen = element.querySelector(".spycraft-check-dialog__advanced").open;
		});
		await withDice([[11, 20]], () => rollSkillCheck(actor, "athletics", { check: "swim" }));
		expect(seen, "the skill check opens open").toBe(true);
	}, { timeout: 30_000 });

	// M187: the roll dialog shows only what the chosen check takes. The game works the mode out and says when the roll is
	// hidden; a box only some checks take shows for those, and is reset as it hides; the modifier guide remembers itself.
	it("the roll dialog shows only what the check takes (M187)", async () => {
		releaseTargets();
		const shown = (root, name) => {
			const element = root.querySelector(`[data-option=${name}]`);
			return Boolean(element) && !element.hidden;
		};
		const note = (root) => {
			const line = root.querySelector(".spycraft-check-dialog__mode-note");
			return line.hidden ? "" : line.textContent;
		};
		const count = (root) => root.querySelector(".spycraft-check-dialog__advanced-count").textContent;
		const pickCheck = (root, key) => {
			const select = root.querySelector("[name=check]");
			change(select, [...select.options].find((option) => option.value.startsWith(`${key}|`)).value);
		};
		await setSetting("modifierGuideOpen", false);
		const actor = await roller();
		// (a) Swim is active: no mode note, nothing for Hail Mary to buy; it takes no gear.
		let seen = null;
		answerDialog((_dialog, element) => {
			const root = element.querySelector(".spycraft-check-dialog--quick");
			seen = { note: note(root), hailMaryActive: shown(root, "hailMaryActive"), gear: shown(root, "gearGrade") };
		});
		const swim = await withDice([[11, 20]], () => rollSkillCheck(actor, "athletics", { check: "swim" }));
		expect(seen).toEqual({ note: "", hailMaryActive: false, gear: false });
		expect(swim.blind, "an active check posts openly").toBeFalsy();

		// (b, e, f) Bind is secret: the note says so, the card posts blind, Hail Mary may buy it active, and its Gear
		// Only tag shows the Gear select.
		answerDialog((_dialog, element) => {
			const root = element.querySelector(".spycraft-check-dialog--quick");
			seen = { note: note(root), hailMaryActive: shown(root, "hailMaryActive"), gear: shown(root, "gearGrade") };
		});
		const bind = await withDice([[11, 20]], () => rollSkillCheck(actor, "athletics", { check: "bind" }));
		expect(seen).toEqual({ note: loc("spycraft.check.modeNote.secret"), hailMaryActive: true, gear: true });
		expect(stateOf(bind).mode).toBe("secret");
		expect(bind.blind, "a secret check posts blind").toBe(true);

		// (c) The player picks no mode, even on an untyped check: it's active and posts openly. A GC wanting it secret
		// or passive asks for it with Request a Roll, which forces the mode.
		answerDialog((_dialog, element) => {
			const root = element.querySelector(".spycraft-check-dialog--quick");
			seen = { modeField: Boolean(root.querySelector("[name=mode], [name=secret]")), note: note(root), hailMaryActive: shown(root, "hailMaryActive") };
		});
		const untyped = await withDice([[11, 20]], () => rollSkillCheck(actor, "athletics", { check: "" }));
		expect(seen).toEqual({ modeField: false, note: "", hailMaryActive: false });
		expect(stateOf(untyped).mode).toBe("active");
		expect(untyped.blind, "an untyped check posts openly").toBeFalsy();

		// An Other use takes any attribute, the skill's own first (p89–90): Athletics lists Str and Con, and offers the
		// other four after them.
		answerDialog((_dialog, element) => {
			const values = [...element.querySelectorAll("[name=check] option")].map((option) => option.value).filter((value) => value.startsWith("|"));
			seen = { values };
		});
		const improvised = await withDice([[11, 20]], () => rollSkillCheck(actor, "athletics", { check: "", attribute: "cha" }));
		expect(seen.values, "an Other use with each attribute").toEqual(["|str", "|con", "|dex", "|int", "|wis", "|cha"]);
		expect(stateOf(improvised).attribute, "the Other use made with Charisma").toBe("cha");

		// (d) Bribe instead shows for Black Market (Bribe-tagged), and changing to Streetwise's own Bribe check hides it,
		// resets it and drops it from the fold's count.
		answerDialog((dialog, element) => {
			const root = element.querySelector(".spycraft-check-dialog--quick");
			pickCheck(root, "blackMarket");
			const bribe = root.querySelector("[name=bribeInstead]");
			seen = { shown: shown(root, "bribeInstead") };
			change(bribe, bribe.options[1].value);
			seen.counted = count(root);
			pickCheck(root, "bribe");
			seen.hidden = !shown(root, "bribeInstead");
			seen.reset = bribe.value;
			seen.standard = count(root);
			// Closed unrolled; the answer never settles, so no button is pressed.
			dialog.close();
			return new Promise(() => {});
		});
		expect(await rollSkillCheck(actor, "streetwise", { check: "blackMarket" }), "closed, nothing rolled").toBeFalsy();
		expect(seen).toEqual({
			shown: true, counted: loc("spycraft.check.advancedCount", { count: 1 }), hidden: true, reset: "", standard: loc("spycraft.check.advancedStandard")
		});

		// (g) A check made without its dialog keeps its row's mode: a secret one posts blind.
		const quick = await withDice([[11, 20]], () => rollQuickCheck(actor, { skill: "athletics", check: "bind", attribute: "str" }));
		expect(stateOf(quick).mode).toBe("secret");
		expect(quick.blind, "a quick secret check posts blind").toBe(true);

		// (h) The guide starts closed and lists its rows; opened, it's remembered for the next dialog.
		answerDialog(async (_dialog, element) => {
			const guide = element.querySelector(".spycraft-check-dialog__guide");
			seen = { open: guide.open, rows: guide.querySelectorAll("tbody tr").length };
			guide.open = true;
			await waitFor(() => setting("modifierGuideOpen") === true, { message: "the guide's state saved" });
		});
		await withDice([[11, 20]], () => rollSkillCheck(actor, "athletics", { check: "swim" }));
		expect(seen.open, "the guide starts closed").toBe(false);
		expect(seen.rows, "the guide's rows").toBeGreaterThan(5);
		answerDialog((_dialog, element) => {
			seen = element.querySelector(".spycraft-check-dialog__guide").open;
		});
		await withDice([[11, 20]], () => rollSkillCheck(actor, "athletics", { check: "swim" }));
		expect(seen, "the next dialog opens with the guide open").toBe(true);
	}, { timeout: 30_000 });

	it("refuses a group check with nobody in it", async () => {
		const app = await game.system.api.openGroupCheck();
		await waitFor(() => app.rendered, { message: "the Group Check window" });
		for (const box of app.element.querySelectorAll("input[name$='.include']")) box.checked = false;
		app.element.querySelector("[name=check]").value = "athletics||str";
		const count = game.messages.size;
		const warned = await warnedBy(() => app.element.querySelector("button[type=submit]").click(), "the empty group's warning");
		expect(warned).toEqual([loc("spycraft.group.noParticipants")]);
		expect(game.messages.size).toBe(count);
		expect(app.rendered, "the window stays open").toBe(true);
		await app.close({ animate: false });
	});
	it("a check the GC asked for aims at no one, whoever the roller has targeted (F-075)", async () => {
		const agent = await makeActor("agent", { name: "Smoke Requested" });
		const villain = await makeActor("npc", { name: "Smoke Mastermind", system: { qualities: [{ key: "mastermind", rank: 1, choice: "" }] } });
		await sceneWithTokens([agent, villain]);
		const token = await waitFor(() => canvas.tokens.placeables.find((entry) => entry.document.actorId === villain.id), { message: "the villain's token" });
		token.setTarget(true, { releaseOthers: true });
		try {
			const request = await postRequestCard({
				kind: "skill", skill: "notice", check: null, attribute: "wis", dc: 15, hideDc: false, threat: 0, error: 0, modifier: 0,
				mode: "", participants: [{ actor: agent.uuid, name: agent.name }]
			}, { popup: false });
			fillNext({});
			const card = await rollRequested(request, agent.uuid);
			expect(card, "the requested roll").toBeTruthy();
			expect(card.content).not.toContain(villain.name);
			expect(flagOf(card, "check")?.villain ?? null, "no mastermind rules").toBeNull();
		} finally {
			releaseTargets();
		}
	});
	it("a check the GC aims at a mastermind takes their rules, whoever the roller has targeted (F-075)", async () => {
		const agent = await makeActor("agent", { name: "Smoke Aimed" });
		const villain = await makeActor("npc", { name: "Smoke Aimed Mastermind", system: { qualities: [{ key: "mastermind", rank: 1, choice: "" }] } });
		const bystander = await makeActor("npc", { name: "Smoke Aimed Bystander" });
		await sceneWithTokens([agent, villain, bystander]);
		// The window offers the scene's characters, an unlinked token by its own actor, and starts on the GC's own target.
		const villainToken = await waitFor(() => canvas.tokens.placeables.find((entry) => entry.document.actorId === villain.id), { message: "the villain's token" });
		const bystanderToken = canvas.tokens.placeables.find((entry) => entry.document.actorId === bystander.id);
		villainToken.setTarget(true, { releaseOthers: true });
		const { RollRequestApp } = await import("../../module/apps/RollRequestApp.js");
		const app = await RollRequestApp.open({ agents: [agent] });
		try {
			await waitFor(() => app.rendered, { message: "the Request a Roll window" });
			const select = app.element.querySelector("[name=target]");
			expect(select.value, "the GC's target chosen").toBe(villainToken.actor.uuid);
			expect([...select.options].map((option) => option.value), "the bystander offered").toContain(bystanderToken.actor.uuid);
		} finally {
			await app.close({ animate: false });
		}
		// The roller has the bystander targeted; the request's target wins.
		bystanderToken.setTarget(true, { releaseOthers: true });
		try {
			const request = await postRequestCard({
				kind: "skill", skill: "notice", check: null, attribute: "wis", dc: 15, hideDc: false, threat: 0, error: 0, modifier: 0,
				mode: "", participants: [{ actor: agent.uuid, name: agent.name }], target: { actor: villainToken.actor.uuid, name: villain.name }
			}, { popup: false });
			expect(request.content, "the card names the target").toContain(loc("spycraft.rollRequest.targetPart", { name: villain.name }));
			fillNext({});
			const card = await rollRequested(request, agent.uuid);
			expect(card, "the requested roll").toBeTruthy();
			expect(flagOf(card, "check")?.villain ?? null, "the mastermind's rules").toBeTruthy();
		} finally {
			releaseTargets();
		}
	});
});
