/**
 * M155: conditions at a glance. The token HUD's statuses (the book's conditions and the two stances, in order, the
 * marks left out), each condition's tooltip on the HUD, the sheet's chips, the picker and the turn panel, the rounds a
 * timed one has left on its chip, "for … rounds" when one is added by hand in a fight (the HUD, the search list and
 * the picker), and what conditions do to the sheet's numbers.
 */
import { addStatus } from "../../module/actions/conditions.js";
import { applyDamage } from "../../module/actions/damage.js";
import { HUD_STATUSES } from "../../module/rules/condition-tips.js";
import { CONDITIONS } from "../../module/rules/conditions.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, importFromPack, it, renderSheet, waitFor } from "./harness.js";
import { SLOW, advanceClock, agentWithGear, click, fight, loc, pause, tokensDrawn, viewScene } from "./helpers.js";
import { effectDuration, effectStart, effectTiming, isTimed, statusConfig } from "../../module/foundry-compat.js";

/** The effect that holds a status alone. */
const effectOf = (actor, id) => actor.effects.find((effect) => effect.statuses.size === 1 && effect.statuses.has(id));

/** An agent and a Thug on the map, in a fight under way. */
async function inAFight() {
	const agent = await agentWithGear();
	const thug = await importFromPack("npcs", "Thug");
	await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: thug, x: 7, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }]);
	const [agentToken, thugToken] = await tokensDrawn(agent, thug);
	const combat = await fight([agentToken, thugToken], [20, 10]);
	await combat.startCombat();
	return { agent, thug, agentToken, thugToken, combat };
}

/** The token HUD, open on a token with its statuses showing. */
async function openHud(token) {
	token.control({ releaseOthers: true });
	canvas.hud.token.bind(token);
	return waitFor(() => canvas.hud.token.element?.querySelector("[data-status-id]") && canvas.hud.token.element, { message: "the token HUD's statuses" });
}

// ---- Round durations (p348, M211) ----
// Sickened, not dazed: a dazed combatant can't act, so "Pass over those who can't act" skips its turns (F-001).

/**
 * An agent and a Thug on the map in a fight under way, at the counts given, each with its combatant and its token's
 * actor (the Thug's is unlinked).
 * @param {number} agentCount
 * @param {number} thugCount
 */
async function countedFight(agentCount, thugCount) {
	const agent = await agentWithGear();
	const thug = await importFromPack("npcs", "Thug");
	await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: thug, x: 7, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }]);
	const [agentToken, thugToken] = await tokensDrawn(agent, thug);
	const combat = await fight([agentToken, thugToken], [agentCount, thugCount]);
	await combat.startCombat();
	const combatantOf = (token) => combat.combatants.find((combatant) => combatant.tokenId === token.id);
	return { agent, target: thugToken.actor, combat, shooter: combatantOf(agentToken), bearer: combatantOf(thugToken) };
}

/** Move the fight on to the next turn, and say whose it is. */
async function nextTurnOf(combat) {
	await combat.nextTurn();
	return combat.combatant?.id;
}

/**
 * Whether a status is still held a moment after a turn starts: long enough for the expiry (core's on v14, the
 * system's on v13) to have taken it, were it due.
 */
async function stillHeld(actor, id) {
	await pause(400);
	return Boolean(effectOf(actor, id));
}

/** Wait for a status to go. */
const gone = (actor, id, message) => waitFor(() => !effectOf(actor, id), { message });

describe("m155-conditions", () => {
	it("registers the HUD's statuses first, in the book's order, and the marks with hud false", async () => {
		const ids = CONFIG.statusEffects.map((effect) => effect.id);
		expect(ids.slice(0, HUD_STATUSES.length), "the HUD's statuses first").toEqual([...HUD_STATUSES]);
		for (const effect of CONFIG.statusEffects) {
			expect(effect.hud === false, effect.id).toBe(!HUD_STATUSES.includes(effect.id));
		}
		expect(CONFIG.statusEffects.find((effect) => effect.id === "shaken2").img, "shaken II's own picture").toBe(CONDITIONS.shaken2.img);
	});

	it("every condition is found by its id and lands when given, on either core (F-322)", async () => {
		// v13's CONFIG.statusEffects is a plain array: reading it by id found nothing, so no condition could be given.
		for (const id of Object.keys(CONDITIONS)) expect(statusConfig(id)?.id, `${id} found by its id`).toBe(id);
		const agent = await agentWithGear();
		for (const id of ["prone", "stunned", "blinded", "flatFooted"]) {
			expect(await addStatus(agent, id), `${id} given`).toBe(true);
			expect(agent.statuses.has(id), `${id} held`).toBe(true);
		}
		// A hit that takes the agent to −1 wounds or lower leaves it dying (p333), so it stops acting.
		const other = await agentWithGear();
		await applyDamage(other, { amounts: [other.system.vitality.value + other.system.wounds.value + 3], types: ["lethal"], ignoreDr: true, silent: true });
		await waitFor(() => other.statuses.has("dying"), { message: "dying below 0 wounds" });
	}, SLOW);

	it("the turn panel lists the conditions held, on either core (F-322)", async () => {
		const { FluidInitiativeApp } = await import("../../module/apps/FluidInitiativeApp.js");
		const { agentToken, combat } = await inAFight();
		await addStatus(agentToken.actor, "prone");
		const combatant = combat.combatants.find((entry) => entry.actor === agentToken.actor);
		const app = await FluidInitiativeApp.open(combatant);
		const names = await waitFor(() => [...(app.element?.querySelectorAll(".spycraft-turn__condition") ?? [])].map((tag) => tag.textContent).join(" ") || null, { message: "the panel's conditions" });
		expect(names, "prone on the panel").toContain(loc("spycraft.conditions.prone"));
		await app.close({ animate: false });
	}, SLOW);

	it("the token HUD lists only the book's conditions and the stances, each with its tooltip", async () => {
		const { agentToken } = await inAFight();
		const hud = await openHud(agentToken);
		const shown = [...hud.querySelectorAll("[data-status-id]")].map((control) => control.dataset.statusId);
		expect(shown, "every one in order").toEqual([...HUD_STATUSES]);
		const sickened = hud.querySelector("[data-status-id=sickened]");
		expect(sickened.dataset.tooltipHtml ?? "", "sickened's tooltip, its page on a line of its own").toContain(`<span class="spycraft-tip-page">${loc("spycraft.conditionTips.page", { page: 344 })}</span>`);
		expect(sickened.dataset.tooltipHtml ?? "", "its numbers").toContain(loc("spycraft.conditionTips.lines.attack", { value: "−2" }));
		await canvas.hud.token.close();
	}, SLOW);

	it("a status clicked on the HUD with rounds typed lasts those rounds", async () => {
		const { agent, agentToken } = await inAFight();
		const hud = await openHud(agentToken);
		const box = await waitFor(() => hud.querySelector(".spycraft-hud-rounds input"), { message: "the HUD's rounds box in a fight" });
		box.value = "3";
		box.dispatchEvent(new Event("input", { bubbles: true }));
		hud.querySelector("[data-status-id=dazed]").click();
		const effect = await waitFor(() => effectOf(agent, "dazed"), { message: "dazed from the HUD" });
		expect(effectDuration(effect).value, "for 3 rounds").toBe(3);
		expect(effectDuration(effect).units, "in rounds").toBe("rounds");
		// With the box empty, one lasts until removed.
		box.value = "";
		box.dispatchEvent(new Event("input", { bubbles: true }));
		hud.querySelector("[data-status-id=prone]").click();
		const prone = await waitFor(() => effectOf(agent, "prone"), { message: "prone from the HUD" });
		expect(isTimed(prone), "prone has no end").toBe(false);
		await canvas.hud.token.close();
	}, SLOW);

	it("the HUD's search shows the statuses it names, keeps them as the HUD redraws, and Enter gives the one left", async () => {
		const { agent, agentToken } = await inAFight();
		const hud = await openHud(agentToken);
		const search = () => hud.querySelector(".spycraft-hud-search");
		const shown = () => [...hud.querySelectorAll("[data-status-id]")].filter((control) => !control.hidden).map((control) => control.dataset.statusId);
		expect(shown().length, "every status with nothing typed").toBe(HUD_STATUSES.length);
		const typed = (value) => {
			search().value = value;
			search().dispatchEvent(new Event("input", { bubbles: true }));
		};
		typed(loc("spycraft.conditions.sickened").slice(0, 4).toUpperCase());
		expect(shown(), "only sickened, whatever the case").toEqual(["sickened"]);
		// The one left stands just under the boxes, not down a stretched row of the palette's height.
		const under = hud.querySelector("[data-status-id=sickened]").getBoundingClientRect().top - hud.querySelector(".spycraft-hud-tools").getBoundingClientRect().bottom;
		expect(under, "sickened just under the search").toBeLessThan(8);
		search().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
		await waitFor(() => effectOf(agent, "sickened"), { message: "sickened from the HUD's search" });
		// Core draws the HUD again with the new status; the search stays.
		await waitFor(() => hud.querySelector("[data-status-id=sickened].active"), { message: "the HUD drawn again" });
		expect(search().value.toLowerCase(), "the search kept").toBe(loc("spycraft.conditions.sickened").slice(0, 4).toLowerCase());
		expect(shown(), "still filtered").toEqual(["sickened"]);
		typed("zzzz");
		expect(shown(), "nothing matches").toEqual([]);
		expect(hud.querySelector(".spycraft-hud-tools__none").hidden, "says so").toBe(false);
		search().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
		expect(shown().length, "Escape clears it").toBe(HUD_STATUSES.length);
		await canvas.hud.token.close();
	}, SLOW);

	it("the sheet's chips show the rounds left and say what each does", async () => {
		const { thug } = await inAFight();
		const actor = canvas.tokens.placeables.find((token) => token.document.actorId === thug.id).actor;
		await addStatus(actor, "fatigued", { rounds: 3 });
		const sheet = await renderSheet(actor);
		const chip = await waitFor(() => sheet.element.querySelector("[data-condition=fatigued]"), { message: "fatigued's chip" });
		expect(chip.querySelector(".spycraft-condition__rounds")?.textContent.trim(), "3 rounds left").toBe(loc("spycraft.conditionTips.roundsShort", { rounds: 3 }));
		expect(chip.dataset.tooltipHtml ?? "", "its Str").toContain(loc("spycraft.conditionTips.lines.attributes", { value: "−2", attribute: loc("spycraft.attributesAbbr.str") }));
		expect(chip.dataset.tooltipHtml ?? "", "its rounds").toContain(loc("spycraft.turnPanel.roundsLeft", { rounds: 3 }));
		await sheet.close();
	}, SLOW);

	it("a condition added from the sheet's list in a fight lasts the rounds typed", async () => {
		const { thug } = await inAFight();
		const actor = canvas.tokens.placeables.find((token) => token.document.actorId === thug.id).actor;
		const sheet = await renderSheet(actor);
		const box = await waitFor(() => sheet.element.querySelector("input[data-condition-rounds]"), { message: "the sheet's rounds box in a fight" });
		box.value = "2";
		box.dispatchEvent(new Event("input", { bubbles: true }));
		await click(sheet.element, "[data-action=toggleCondition][data-condition=sickened]");
		const effect = await waitFor(() => effectOf(actor, "sickened"), { message: "sickened from the sheet" });
		expect(effectDuration(effect).value, "for 2 rounds").toBe(2);
		await waitFor(() => sheet.element.querySelector("input[data-condition-rounds]")?.value === "2", { message: "the box kept across the re-render" });
		await sheet.close();
	}, SLOW);

	it("the picker offers rounds in a fight, and gives the condition for them", async () => {
		const { agent } = await inAFight();
		const sheet = await renderSheet(agent);
		const add = sheet.element.querySelector("[data-action=addCondition]");
		if (!add) return; // A sheet with the search list instead (the test above covers it).
		answerDialog(async (_dialog, element) => {
			const box = element.querySelector("input[data-condition-rounds]");
			expect(box, "the picker's rounds box").toBeTruthy();
			box.value = "4";
			expect(element.querySelector("[data-pick=shaken1]")?.dataset.tooltipHtml ?? "", "the picker's tooltip").toContain(loc("spycraft.conditionTips.lines.noTake"));
			element.querySelector("[data-pick=shaken1]").click();
			await pause(50);
			return "cancel";
		});
		add.click();
		const effect = await waitFor(() => effectOf(agent, "shaken1"), { message: "shaken I from the picker" });
		expect(effectDuration(effect).value, "for 4 rounds").toBe(4);
		await sheet.close();
	}, SLOW);

	it("the sheet says what conditions do to Defense, saves and attacks", async () => {
		const agent = await agentWithGear();
		await addStatus(agent, "sickened");
		await addStatus(agent, "flatFooted");
		const sheet = await renderSheet(agent);
		const line = await waitFor(() => sheet.element.querySelector(".spycraft-conditions__numbers"), { message: "the numbers line" });
		expect(line.textContent, "Reflex's −2").toContain(`${loc("spycraft.saves.reflex")} −2`);
		expect(line.textContent, "melee's −2").toContain(`${loc("spycraft.conditionTips.numbers.melee")} −2`);
		if (agent.system.attributes.dex.mod > 0) expect(line.textContent, "Defense's lost Dex").toContain(loc("spycraft.conditionTips.numbers.defense"));
		// The Modern sheet's breakdowns name the conditions as a part of their own.
		const reflex = sheet.element.querySelector("[data-action=rollSave][data-save=reflex]");
		expect(reflex?.dataset.tooltip ?? "", "Reflex's breakdown").toContain(`${loc("spycraft.conditionTips.numbers.conditions")} −2`);
		await sheet.close();
		// The Classic record's Misc boxes that conditions make some of are marked.
		await agent.update({ "flags.core.sheetClass": `${SYSTEM_ID}.ClassicAgentSheet` });
		const classic = await renderSheet(agent);
		expect(classic.element.querySelectorAll(".spycraft-box--conditions").length, "the marked Misc boxes").toBeGreaterThan(0);
		await classic.close();
	}, SLOW);

	it("the turn panel's conditions carry their tooltips", async () => {
		const { FluidInitiativeApp } = await import("../../module/apps/FluidInitiativeApp.js");
		const { agentToken, combat } = await inAFight();
		await addStatus(agentToken.actor, "entangled", { rounds: 2 });
		const combatant = combat.combatants.find((entry) => entry.actor === agentToken.actor);
		const app = await FluidInitiativeApp.open(combatant);
		// Entangled's own tag: the panel may list flat-footed too, held until the agent's first turn starts (p344).
		const name = loc("spycraft.conditions.entangled");
		const tag = await waitFor(() => [...(app.element?.querySelectorAll(".spycraft-turn__condition [data-tooltip-html]") ?? [])]
			.find((entry) => entry.textContent.trim() === name), { message: "the condition's tooltip" });
		expect(tag.dataset.tooltipHtml, "entangled's Dex").toContain(loc("spycraft.conditionTips.lines.skillAttributes", { value: "−4", attribute: loc("spycraft.attributesAbbr.dex") }));
		await app.close({ animate: false });
	}, SLOW);

	it("a condition a shooter gives lasts to the start of the shooter's count, not the target's (p348)", async () => {
		// The target acts first each round, so a length counted to the target's turn would end a turn too soon.
		const { agent, target, combat, shooter, bearer } = await countedFight(10, 20);
		expect(combat.combatant.id, "the target's turn first").toBe(bearer.id);
		expect(await nextTurnOf(combat), "the shooter's turn").toBe(shooter.id);
		await addStatus(target, "sickened", { rounds: 2, prompter: agent });
		expect(effectStart(effectOf(target, "sickened"))?.combatant, "counted from the shooter").toBe(shooter.id);
		expect(await nextTurnOf(combat)).toBe(bearer.id);
		expect(await stillHeld(target, "sickened"), "round 2, the target's turn").toBe(true);
		expect(await nextTurnOf(combat)).toBe(shooter.id);
		expect(await stillHeld(target, "sickened"), "round 2, the shooter's turn: one round gone").toBe(true);
		expect(await nextTurnOf(combat)).toBe(bearer.id);
		expect(combat.round).toBe(3);
		expect(await stillHeld(target, "sickened"), "round 3, the target's own turn doesn't end it").toBe(true);
		expect(await nextTurnOf(combat)).toBe(shooter.id);
		await gone(target, "sickened", "sickened ended at the start of the shooter's count in round 3");
	}, SLOW);

	it("one applied after the shooter's turn has passed still ends at the shooter's count (p348)", async () => {
		const { agent, target, combat, shooter, bearer } = await countedFight(20, 10);
		expect(await nextTurnOf(combat), "the target's turn: the shooter's has passed").toBe(bearer.id);
		await addStatus(target, "sickened", { rounds: 2, prompter: agent });
		expect(await nextTurnOf(combat)).toBe(shooter.id);
		expect(await stillHeld(target, "sickened"), "round 2, the shooter's turn").toBe(true);
		expect(await nextTurnOf(combat)).toBe(bearer.id);
		expect(await stillHeld(target, "sickened"), "round 2, the target's turn").toBe(true);
		expect(await nextTurnOf(combat)).toBe(shooter.id);
		expect(combat.round).toBe(3);
		await gone(target, "sickened", "sickened ended at the shooter's count in round 3, ahead of the target's turn");
	}, SLOW);

	it("with the counts moved between rounds it still ends at the shooter's turn, wherever that falls (p348)", async () => {
		const { agent, target, combat, shooter, bearer } = await countedFight(10, 20);
		expect(await nextTurnOf(combat)).toBe(shooter.id);
		await addStatus(target, "sickened", { rounds: 2, prompter: agent });
		expect(await nextTurnOf(combat)).toBe(bearer.id);
		// Fluid Initiative moves counts every round (p325–327): the shooter now acts first, so its turn index changes.
		await shooter.update({ initiative: 30 });
		await waitFor(() => combat.turns[0]?.id === shooter.id, { message: "the shooter first in the order" });
		expect(await nextTurnOf(combat)).toBe(shooter.id);
		expect(combat.round).toBe(3);
		await gone(target, "sickened", "sickened ended at the shooter's turn, first in round 3");
	}, SLOW);

	it("lengthening a held status restarts it from the new prompter's count (p342, p348)", async () => {
		const { agent, target, combat, shooter, bearer } = await countedFight(20, 10);
		await addStatus(agent, "sickened", { rounds: 1 });
		expect(await nextTurnOf(combat)).toBe(bearer.id);
		await addStatus(agent, "sickened", { rounds: 3, prompter: target });
		const effect = effectOf(agent, "sickened");
		expect(effectStart(effect)?.combatant, "counted from the Thug's count now").toBe(bearer.id);
		expect(effectDuration(effect).value, "the longer length").toBe(3);
		for (let turn = 0; turn < 5; turn++) await nextTurnOf(combat);
		expect(combat.round, "round 4, the agent's turn").toBe(4);
		expect(combat.combatant.id).toBe(shooter.id);
		expect(await stillHeld(agent, "sickened"), "not yet: the Thug's count is still to come").toBe(true);
		expect(await nextTurnOf(combat)).toBe(bearer.id);
		await gone(agent, "sickened", "sickened ended at the Thug's count in round 4");
	}, SLOW);

	it("out of a fight, a rounds condition ends as the clock passes its rounds", async () => {
		const agent = await agentWithGear();
		await addStatus(agent, "dazed", { rounds: 3 });
		const roundTime = CONFIG.time.roundTime;
		await advanceClock(2 * roundTime);
		expect(await stillHeld(agent, "dazed"), "two rounds' time in").toBe(true);
		await advanceClock(roundTime);
		await gone(agent, "dazed", "dazed ended three rounds' time on");
	}, SLOW);

	it("out of a fight, 10 rounds last a minute of the clock, not its first step (F-292, p367)", async () => {
		const agent = await agentWithGear();
		await addStatus(agent, "stunned", { rounds: 5 });
		await addStatus(agent, "shaken1", { rounds: 10 });
		await advanceClock(6);
		expect(await stillHeld(agent, "stunned"), "stunned 6 seconds in").toBe(true);
		expect(await stillHeld(agent, "shaken1"), "shaken 6 seconds in").toBe(true);
		await advanceClock(24);
		await gone(agent, "stunned", "stunned ended 30 seconds on");
		expect(await stillHeld(agent, "shaken1"), "shaken 30 seconds in").toBe(true);
		await advanceClock(30);
		await gone(agent, "shaken1", "shaken ended a minute on");
	}, SLOW);

	it("a rounds condition from a fight ends by the clock once the fight is over (F-323, p348)", async () => {
		const { target, combat } = await countedFight(20, 10);
		await addStatus(target, "stunned", { rounds: 6 });
		await combat.delete();
		await waitFor(() => !game.combats.has(combat.id), { message: "the fight over" });
		expect(await stillHeld(target, "stunned"), "still stunned as the fight ends").toBe(true);
		await advanceClock(3600);
		await gone(target, "stunned", "stunned ended an hour after the fight");
	}, SLOW);

	it("an effect lasting minutes ends when the clock passes it, as a subplot's compulsion does", async () => {
		const agent = await agentWithGear();
		const [effect] = await agent.createEmbeddedDocuments("ActiveEffect", [{ name: "Smoke compulsion", img: "icons/svg/aura.svg", ...effectTiming(2, "minutes") }]);
		expect(isTimed(effect), "timed").toBe(true);
		expect(effectDuration(effect).units, "in minutes").toBe("minutes");
		await advanceClock(60);
		await pause(400);
		expect(agent.effects.has(effect.id), "a minute in").toBe(true);
		await advanceClock(60);
		await waitFor(() => !agent.effects.has(effect.id), { message: "the effect gone after two minutes" });
	}, SLOW);
});
