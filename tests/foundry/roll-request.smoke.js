/**
 * Roll requests (module/apps/RollRequestApp.js, module/chat/request-card.js): the GC asks agents for a
 * check, save or Knowledge check from the window or the GC Toolkit; each agent rolls from the card
 * through its usual dialog with the GC's DC and adjustments fixed; and the card keeps up with the
 * results, putting a hidden DC on each roll once it's made. The GC's hotbar opens it from slot 2. The pop-up a player gets is in
 * queries.smoke.js, which has a player's page.
 */
import { REQUEST_MACRO_FLAG, REQUEST_SLOT } from "../../module/actions/toolkit-macro.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import { change, clickCard, fill, flagOf, loc, makePlayer, newMessage, openWindow, rendered, SLOW, withDice } from "./helpers.js";
import { expectClean } from "./sheet-checks.js";

const WINDOW_ID = `${SYSTEM_ID}-roll-request`;

/** A Soldier 2 with 4 ranks of Athletics. */
async function roller(name) {
	const actor = await makeActor("agent", {
		name,
		system: {
			attributes: { str: { base: 14 }, dex: { base: 12 }, con: { base: 14 }, int: { base: 10 }, wis: { base: 12 }, cha: { base: 10 } },
			skills: { athletics: { bought: [4] } }
		}
	});
	const [soldier] = await giveItems(actor, "classes", "Soldier");
	await actor.update({
		"system.advancement": [{ class: soldier.id, vitality: 0, attribute: "" }, { class: soldier.id, vitality: 6, attribute: "" }],
		"system.actionDice.value": 3
	});
	return actor;
}

/** Open the window asking the given agents, and wait for it. */
async function openRequest(agents) {
	await game.system.api.openRollRequest({ agents });
	return openWindow(WINDOW_ID);
}

/**
 * Fill the window's fields by name and send it, returning the request card.
 * @param {ApplicationV2} app
 * @param {Record<string, string|boolean>} values
 */
async function send(app, values) {
	fill(app.element, values);
	const count = game.messages.size;
	app.element.querySelector("button[type=submit]").click();
	const request = await newMessage(count, (message) => flagOf(message, "rollRequest"), "the request card");
	await waitFor(() => !app.rendered, { message: "the window to close" });
	return request;
}

/**
 * Press an agent's Roll button on the request card, and return the roll's card.
 * @param {ChatMessage} request
 * @param {Actor} actor
 */
async function rollFrom(request, actor) {
	const count = game.messages.size;
	await clickCard(request, `[data-request-action=roll][data-actor="${actor.uuid}"]`);
	return newMessage(count, (message) => flagOf(message, "check")?.rollRequest?.message === request.id, "the roll's card");
}

/** A request card's state now. */
const requestOf = (request) => flagOf(game.messages.get(request.id), "rollRequest");

/** A check card's state now. */
const checkOf = (message) => flagOf(game.messages.get(message.id), "check");

/** Some of an object's keys, to compare with toEqual. */
const pick = (object, expected) => Object.fromEntries(Object.keys(expected).map((key) => [key, object?.[key]]));

describe("roll-request", () => {
	it("is the macro in the GC's second hotbar slot, which opens the window", async () => {
		const macro = game.macros.find((entry) => entry.getFlag(SYSTEM_ID, REQUEST_MACRO_FLAG));
		expect(Boolean(macro), "the Request a Roll macro").toBe(true);
		expect(game.user.hotbar[REQUEST_SLOT], "slot 2").toBe(macro.id);
		await waitFor(() => ui.hotbar.element?.querySelector(`[data-slot="${REQUEST_SLOT}"] img`)?.getAttribute("src") === macro.img,
			{ message: "the macro's picture in slot 2 on the bar" });
		await macro.execute();
		const app = await openWindow(WINDOW_ID);
		await app.close({ animate: false });
	});

	it("asks an agent for a skill check with the GC's DC, ranges and modifier", async () => {
		const climber = await roller("Smoke Climber");
		const other = await roller("Smoke Bystander");
		const app = await openRequest([climber]);
		expectClean(app.element, "the Request a Roll window");
		expect(app.element.querySelector(`[name="agents.${climber.id}.include"]`).checked, "the agent asked for").toBe(true);
		expect(app.element.querySelector(`[name="agents.${other.id}.include"]`).checked, "an agent not asked").toBe(false);
		const request = await send(app, {
			roll: "athletics||str", dc: "15", threat: "1", error: "2", modifier: "2", reason: "Over the fence", popup: false
		});
		const asked = {
			kind: "skill", skill: "athletics", check: null, attribute: "str", dc: 15, hideDc: false, threat: 1, error: 2, modifier: 2,
			reason: "Over the fence", participants: [{ actor: climber.uuid, name: climber.name }]
		};
		expect(pick(requestOf(request), asked)).toEqual(asked);
		expectClean(await rendered(request), "the request card");

		// The player's dialog shows the GC's choices and doesn't let them change the DC or the check.
		let seen = null;
		answerDialog((_dialog, element) => {
			seen = {
				note: element.querySelector(".spycraft-request-note")?.textContent ?? "",
				dcField: Boolean(element.querySelector("[name=dc]")),
				checks: element.querySelectorAll("[name=check] option").length
			};
		});
		const roll = await withDice([[10, 20]], () => rollFrom(request, climber));
		expect(seen?.note, "the GC's note in the dialog").toContain("Over the fence");
		expect(seen.note).toContain(loc("spycraft.rollRequest.threatPart", { value: "+1" }));
		expect(seen.dcField, "a DC field in the dialog").toBe(false);
		expect(seen.checks, "the check choices").toBe(1);

		const state = checkOf(roll);
		expect(state.rollRequest).toEqual({ message: request.id });
		expect(state.reason).toBe("Over the fence");
		expect(state.dc).toBe(15);
		// Threat 20 widened by 1; error 1 widened by 2 (p98).
		expect(state.threat).toBe(19);
		expect(state.error).toBe(3);
		expect(state.modifiers.find((modifier) => modifier.label === "discretionary")?.value).toBe(2);

		// The card shows the result and takes the button away.
		const card = await rendered(request, (element) => !element.querySelector("[data-request-action]"));
		expect(card.textContent).toContain(String(cardOutcome(state).result));
		expect(requestOf(request).rolled).toEqual([climber.uuid]);
		expectClean(card, "the request card, answered");
	}, SLOW);

	it("keeps a save's DC from the player and sets it on the card once they roll", async () => {
		const agent = await roller("Smoke Stoic");
		const app = await openRequest([agent]);
		change(app.element.querySelector("[name=roll]"), "save|fortitude");
		expect(app.element.dataset.kind).toBe("save");
		expect(app.element.querySelector("[name=threat]").offsetParent, "the threat field for a save").toBe(null);
		const request = await send(app, { dc: "12", hideDc: true, threat: "3", modifier: "-1", popup: false });
		const asked = { kind: "save", save: "fortitude", dc: 12, hideDc: true, threat: 0, error: 0, modifier: -1 };
		expect(pick(requestOf(request), asked)).toEqual(asked);
		expect((await rendered(request)).textContent, "the DC on the card").not.toContain("12");

		let shown = null;
		answerDialog((_dialog, element) => {
			shown = element.querySelector(".spycraft-request-note__dc")?.textContent ?? "";
		});
		const save = await rollFrom(request, agent);
		expect(shown).toBe(loc("spycraft.rollRequest.dcHidden"));
		expect(checkOf(save).save.key).toBe("fortitude");
		expect(checkOf(save).modifiers.find((modifier) => modifier.label === "discretionary")?.value).toBe(-1);
		// The GC's client puts the DC on it.
		await waitFor(() => checkOf(save).dc === 12, { message: "the hidden DC on the save" });
		await waitFor(() => requestOf(request).dcApplied?.includes(save.id), { message: "the request to record it" });
		expect(typeof cardOutcome(checkOf(save)).success, "a success or failure once it has the DC").toBe("boolean");
	}, SLOW);

	it("whispers a Knowledge check to the agents' players and the GC, and keeps its result hidden", async () => {
		const agent = await roller("Smoke Scholar");
		const player = await makePlayer();
		const bystander = await makePlayer();
		await agent.update({ [`ownership.${player.id}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER });
		const app = await openRequest([agent]);
		const request = await send(app, { roll: "knowledge", dc: "20", audience: "players", popup: false });
		const whisper = game.messages.get(request.id).whisper;
		expect(whisper).toContain(player.id);
		expect(whisper).toContain(game.user.id);
		expect(whisper).not.toContain(bystander.id);

		const roll = await rollFrom(request, agent);
		expect(checkOf(roll).knowledge).toBe(true);
		expect(checkOf(roll).mode).toBe("passive");
		expect(checkOf(roll).dc).toBe(20);
		const card = await rendered(request, (element) => element.textContent.includes(loc("spycraft.group.rolledHidden")));
		expectClean(card, "the request card with a hidden result");
	}, SLOW);

	it("opens from an agent's row in the GC Toolkit, asking that agent", async () => {
		const agent = await roller("Smoke Asked");
		const other = await roller("Smoke Unasked");
		const sheet = await game.system.api.openGmToolkit();
		await waitFor(() => sheet?.rendered && sheet.element?.querySelector(`[data-agent-id="${agent.id}"] [data-action=requestRoll]`), {
			message: "the agent's row in the toolkit"
		});
		sheet.element.querySelector(`[data-agent-id="${agent.id}"] [data-action=requestRoll]`).click();
		const app = await openWindow(WINDOW_ID);
		expect(app.element.querySelector(`[name="agents.${agent.id}.include"]`).checked).toBe(true);
		expect(app.element.querySelector(`[name="agents.${other.id}.include"]`).checked).toBe(false);
		await app.close({ animate: false });
		await sheet.close({ animate: false });
	}, SLOW);
});
