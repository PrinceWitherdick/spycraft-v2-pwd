/**
 * Rolls and action dice (milestone M2): skill, Knowledge and save cards with their Boost, Activate
 * threat, Activate error and Set DC buttons; an agent's action dice and the GC's pool on its panel;
 * the Threat Level and dramatic scene settings; exploding and doubled dice; and group checks from
 * the Group Check window. The d20 and action dice are fixed where a test needs a threat or an error.
 */
import { SYSTEM_ID } from "../../module/system-id.js";
import { adjustAgentDice, awardDie, missionThreatLevel, rollActionDice, spendAgentDice } from "../../module/actions/action-dice.js";
import { rollKnowledgeCheck, rollSkillCheck } from "../../module/actions/check.js";
import { rollSave } from "../../module/actions/save.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { answerDialog, describe, dialogLog, expect, giveItems, it, lastCard, makeActor, renderSheet, waitFor } from "./harness.js";
import { expectClean } from "./sheet-checks.js";

const setting = (key) => game.settings.get(SYSTEM_ID, key);
const setSetting = (key, value) => game.settings.set(SYSTEM_ID, key, value);

/**
 * Run the body with the dice fixed: each entry of `faces` is [face, sides] for the next die rolled,
 * in order; once they run out the dice are random again.
 */
async function withDice(faces, body) {
	const original = CONFIG.Dice.randomUniform;
	const queue = [...faces];
	CONFIG.Dice.randomUniform = () => {
		const next = queue.shift();
		return next ? 1 - ((next[0] - 0.5) / next[1]) : original();
	};
	try {
		return await body();
	} finally {
		CONFIG.Dice.randomUniform = original;
	}
}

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

/** Answer the next dialog by filling named fields, then pressing its default button. */
function fillNext(values, action) {
	answerDialog((_dialog, element) => {
		for (const [name, value] of Object.entries(values)) {
			const field = element.querySelector(`[name="${name}"]`);
			if (!field) throw new Error(`the dialog has no ${name} field`);
			if (field.type === "checkbox") field.checked = Boolean(value);
			else field.value = String(value);
		}
		return action;
	});
}

/** A message's card as the chat log shows it now, waiting for a redraw that passes the check. */
function cardOf(message, until = () => true) {
	return waitFor(() => {
		const element = document.querySelector(`#chat .chat-log [data-message-id="${message.id}"]`)
			?? document.querySelector(`[data-message-id="${message.id}"]`);
		return element && until(element) ? element : null;
	}, { message: `the card ${message.id} to show` });
}

/** The card's state flag. */
const stateOf = (message) => game.messages.get(message.id)?.flags[SYSTEM_ID]?.check;

/** Click one of a card's buttons and wait for the message to change. */
async function press(message, element, action, until) {
	const button = element.querySelector(`[data-check-action="${action}"]`);
	expect(button, `the card's ${action} button`).toBeTruthy();
	button.click();
	await waitFor(() => until(stateOf(message)), { message: `the card to record ${action}` });
	return cardOf(message, (el) => !el.querySelector(`[data-check-action="${action}"]`)?.disabled);
}

/** Roll a skill check through its dialog, with a DC, and return the new card. */
async function rollSkill(actor, skill, { dc = 15, faces = [], fields = {} } = {}) {
	const count = game.messages.size;
	fillNext({ dc, ...fields });
	const message = await withDice(faces, () => rollSkillCheck(actor, skill));
	expect(message, "the check card").toBeTruthy();
	expect(game.messages.size).toBe(count + 1);
	return { message, element: await cardOf(message) };
}

describe("rolls", () => {
	it("posts a skill check card from the Skills tab", async () => {
		const actor = await roller();
		const sheet = await renderSheet(actor);
		sheet.changeTab("skills", "primary", { force: true });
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
		await new Promise((resolve) => setTimeout(resolve, 300));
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
		const { message, element } = await rollSkill(actor, "athletics", { faces: [[5, 20]], fields: { doubled: true } });
		expect(stateOf(message).perDie).toBe(2);
		expect(element.innerText).toContain(game.i18n.localize("spycraft.check.doubledTag"));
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
		const element = await cardOf(message);
		expectClean(element, "the Knowledge card");
		expect(element.querySelector("[data-check-action=boost]"), "Knowledge checks can't be boosted").toBe(null);
	});

	it("rolls a save from the sheet with no threat or error", async () => {
		const actor = await roller({ dice: 2 });
		const sheet = await renderSheet(actor);
		const count = game.messages.size;
		fillNext({ dc: 15, discretionary: 1 });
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
		const reflexCard = await cardOf(reflex);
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

		// The sheet's heal button spends dice on vitality (p335).
		await actor.update(actor.system.healthUpdate("vitality", 5));
		const sheet = await renderSheet(actor);
		fillNext({ dice: 2 });
		const count = game.messages.size;
		await withDice([[3, 4], [2, 4]], async () => {
			sheet.element.querySelector("[data-action=healDice][data-track=vitality]").click();
			await waitFor(() => game.messages.size > count, { message: "the healing note" });
		});
		expect(actor.system.actionDice.value).toBe(2);
		expect(actor.system.vitality.value).toBe(10);
		// And 2 wound points a die.
		await actor.update(actor.system.healthUpdate("wounds", 10));
		fillNext({ dice: 1 });
		sheet.element.querySelector("[data-action=healDice][data-track=wounds]").click();
		await waitFor(() => actor.system.wounds.value === 12, { message: "the wounds to heal" });
		expect(actor.system.actionDice.value).toBe(1);
		// Typing the dice left on the sheet.
		const input = sheet.element.querySelector("input[name='system.actionDice.value']");
		input.value = "3";
		input.dispatchEvent(new Event("change", { bubbles: true }));
		await waitFor(() => actor.system.actionDice.value === 3, { message: "the typed dice to save" });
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

	it("runs the GC's pool from the action dice panel", async () => {
		await setSetting("gcActionDice", 2);
		await setSetting("missionCaliber", 2);
		const panel = await game.system.api.openGcDice();
		await waitFor(() => panel.rendered, { message: "the GC dice panel" });
		expectClean(panel.element, "the GC dice panel");
		const click = async (selector, until) => {
			panel.element.querySelector(selector).click();
			await waitFor(until, { message: `${selector} to take effect` });
		};
		await click("[data-action=adjust][data-change='1']", () => setting("gcActionDice") === 3);
		await click("[data-action=adjust][data-change='-1']", () => setting("gcActionDice") === 2);
		await click("[data-action=hint]", () => setting("gcActionDice") === 3);
		await waitFor(() => panel.element.querySelector(".spycraft-stat__value")?.innerText.trim() === "3", { message: "the panel to show 3" });

		// Rolling a GC die spends one and posts it for the GM.
		const count = game.messages.size;
		await withDice([[4, 4], [1, 4]], () => click("[data-action=rollDie]", () => game.messages.size > count));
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
		panel.element.querySelector("[data-action=startSession]").click();
		await waitFor(() => setting("session") === session + 1, { message: "the session to start" });
		expect(setting("gcActionDice")).toBe(4);
		expect(dialogLog.at(-1)?.answered).toBe("yes");
		await panel.close({ animate: false });
	});

	it("sets the Threat Level and dramatic scene from the panel", async () => {
		const panel = await game.system.api.openGcDice();
		await waitFor(() => panel.rendered, { message: "the GC dice panel" });
		const fallback = missionThreatLevel([]).default;
		expect(missionThreatLevel([]).set).toBe(false);
		const input = () => panel.element.querySelector("input[name=threatLevel]");
		expect(input().placeholder).toBe(String(fallback));
		// Within 2 of the team's default (p425).
		input().value = "10";
		input().dispatchEvent(new Event("change", { bubbles: true }));
		await waitFor(() => setting("threatLevel") === fallback + 2, { message: "the Threat Level to clamp" });
		expect(missionThreatLevel([]).value).toBe(fallback + 2);
		await waitFor(() => input()?.value === String(fallback + 2), { message: "the panel to redraw" });
		input().value = "";
		input().dispatchEvent(new Event("change", { bubbles: true }));
		await waitFor(() => setting("threatLevel") === 0, { message: "the Threat Level back to the default" });
		expect(missionThreatLevel([]).set).toBe(false);

		const dramatic = panel.element.querySelector("input[name=dramatic]");
		dramatic.checked = true;
		dramatic.dispatchEvent(new Event("change", { bubbles: true }));
		await waitFor(() => setting("dramaticScene") === true, { message: "the dramatic scene" });
		// An NPC's boost is a GC die, which explodes on a 1 now.
		await setSetting("gcActionDice", 1);
		const npc = await makeActor("npc");
		await waitFor(() => npc.system.skills?.athletics, { message: "the NPC's skills" });
		const count = game.messages.size;
		fillNext({ dc: 10 });
		const message = await withDice([[10, 20]], () => rollSkillCheck(npc, "athletics"));
		expect(game.messages.size).toBe(count + 1);
		const element = await cardOf(message);
		await withDice([[1, npc.system.gcDie ?? 4], [2, npc.system.gcDie ?? 4]], () => press(message, element, "boost", (state) => state.boosts.length === 1));
		expect(stateOf(message).boosts).toEqual([3]);
		expect(setting("gcActionDice")).toBe(0);
		await panel.close({ animate: false });
	});

	it("runs a cooperative check from the Group Check window", async () => {
		const leader = await roller({ name: "Smoke Leader" });
		const helper = await roller({ name: "Smoke Helper" });
		const app = await game.system.api.openGroupCheck();
		await waitFor(() => app.rendered, { message: "the Group Check window" });
		expectClean(app.element, "the Group Check window");
		const form = app.element;
		form.querySelector("[name=mode]").value = "cooperative";
		form.querySelector("[name=mode]").dispatchEvent(new Event("change", { bubbles: true }));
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
		let card = await cardOf(group, (el) => el.querySelector("[data-group-action=roll]"));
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
		card = await cardOf(group, (el) => el.querySelector(`[data-group-action=roll][data-actor="${helper.uuid}"]`));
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
		card = await cardOf(group, (el) => !el.querySelector("[data-group-action=roll]"));
		expectClean(card, "the group card");
		expectClean(await cardOf(leaderCard), "the leader's card");
	}, { timeout: 30_000 });

	it("runs an opposed check against the GC's side", async () => {
		const first = await roller({ name: "Smoke Runner" });
		const second = await roller({ name: "Smoke Chaser" });
		const app = await game.system.api.openGroupCheck();
		await waitFor(() => app.rendered, { message: "the Group Check window" });
		const form = app.element;
		form.querySelector("[name=mode]").value = "opposed";
		form.querySelector("[name=mode]").dispatchEvent(new Event("change", { bubbles: true }));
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
			const card = await cardOf(group, (el) => el.querySelector(`[data-group-action=roll][data-actor="${uuid}"]`));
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
		let card = await cardOf(group, (el) => el.querySelector("[data-group-action=gc]"));
		const before = game.messages.size;
		await withDice([[4, 20]], async () => {
			card.querySelector("[data-group-action=gc]").click();
			await waitFor(() => game.messages.size > before, { message: "the GC's roll" });
		});
		await waitFor(() => game.messages.get(group.id).flags[SYSTEM_ID].group.gcSide.result === 6, { message: "the GC's result on the card" });
		const winner = game.i18n.format("spycraft.group.winner", { name: first.name });
		card = await cardOf(group, (el) => el.innerText.includes(winner));
		expectClean(card, "the opposed group card");
	}, { timeout: 30_000 });

	it("refuses a group check with nobody in it", async () => {
		const app = await game.system.api.openGroupCheck();
		await waitFor(() => app.rendered, { message: "the Group Check window" });
		for (const box of app.element.querySelectorAll("input[name$='.include']")) box.checked = false;
		app.element.querySelector("[name=check]").value = "athletics||str";
		const count = game.messages.size;
		app.element.querySelector("button[type=submit]").click();
		await new Promise((resolve) => setTimeout(resolve, 300));
		expect(game.messages.size).toBe(count);
		expect(app.rendered, "the window stays open").toBe(true);
		await app.close({ animate: false });
	});
});
