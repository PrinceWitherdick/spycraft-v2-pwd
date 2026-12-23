/**
 * M153: your turn. The turn panel opening itself and following the GC's NPCs, Press and Delay taken back, a quick
 * attack with no dialog and from the targeting readout, a weapon dropped on the hotbar, a barred action greyed with
 * its reason, the stand off question's default, and the drag ruler's bands.
 */
import { rollAttack } from "../../module/actions/attack.js";
import { addStatus } from "../../module/actions/conditions.js";
import { delayCombatant, pressCombatant, undoTurnChange } from "../../module/actions/initiative.js";
import { waypointBand } from "../../module/actions/move-ruler.js";
import { refreshTargeting, targetReadouts } from "../../module/actions/targeting.js";
import { macroData, quickAttack, takeTurnsUnderway } from "../../module/actions/turn.js";
import { FluidInitiativeApp } from "../../module/apps/FluidInitiativeApp.js";
import { cardState } from "../../module/chat/check-card.js";
import { MANEUVER_KEYS } from "../../module/rules/maneuvers.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, dialogLog, expect, giveItems, importFromPack, it, waitFor } from "./harness.js";
import { PISTOL, RIFLE, SLOW, agentWithGear, everyDie, fight, frames, loc, newMessage, pause, tokensDrawn, viewScene, warnedBy, withDice, withSetting } from "./helpers.js";
import { asPlayer, givePlayer } from "./player.js";

/** The agent with a rifle and pistol, and a Thug 10 ft. away, targeted, in a started fight with the agent's turn first. */
async function agentsTurn(npcName = "Thug") {
	const agent = await agentWithGear();
	const npc = await importFromPack("npcs", npcName);
	await viewScene([
		{ actor: agent, x: 5, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY },
		{ actor: npc, x: 7, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }
	]);
	const [agentToken, npcToken] = await tokensDrawn(agent, npc);
	agentToken.control({ releaseOthers: true });
	npcToken.setTarget(true, { releaseOthers: true });
	const combat = await fight([agentToken, npcToken], [30, 10]);
	await combat.startCombat();
	const combatant = combat.combatants.find((entry) => entry.actor === agentToken.actor);
	await waitFor(() => combat.combatant?.id === combatant.id, { message: "the agent's turn" });
	// The turn's start done: the fight's opening flat-footed gone, as the count comes round (module/documents/combat.js).
	await waitFor(() => combatant.system.turnStarted === combat.round, { message: "the agent's turn started" });
	return {
		agent: agentToken.actor, npc: npcToken.actor, agentToken, npcToken, combat, combatant,
		rifle: agentToken.actor.items.find((item) => item.name === RIFLE),
		pistol: agentToken.actor.items.find((item) => item.name === PISTOL)
	};
}

const release = () => canvas.tokens?.setTargets([]);

describe("m153-turn", () => {
	it("the GC's panel opens once and then only keeps up (M186)", async () => {
		await game.settings.set(SYSTEM_ID, "turnPanelOpens", true);
		const followId = `${SYSTEM_ID}-fluid-follow`;
		let sheet = null;
		try {
			const { agent, combat, combatant } = await agentsTurn();
			// The agent has no player, so its turn is the GC's to take, as the Thug's is: the fight's start opens the GC's
			// one window on it. Core calls combatTurnChange once the GC's turn events have run, so each step waits.
			const app = await waitFor(() => foundry.applications.instances.get(followId)?.rendered && foundry.applications.instances.get(followId), { message: "the follow window" });
			await waitFor(() => app.combatant?.id === combatant.id, { message: "on the agent first" });
			expect(app.element.querySelector(".spycraft-turn"), "the turn's section").toBeTruthy();
			await combat.nextTurn();
			await waitFor(() => app.combatant?.id === combat.combatant.id && combat.combatant.id !== combatant.id, { message: "on the Thug" });
			// The window takes its new combatant at once, and redraws its frame's title as the render it starts finishes.
			await waitFor(() => app.window.title.textContent.includes(combat.combatant.name), { message: "the title follows" });

			// A window opened after it stays in front as the turns go on.
			sheet = agent.sheet;
			await sheet.render({ force: true });
			await waitFor(() => sheet.rendered, { message: "the agent's sheet" });
			await combat.nextTurn();
			await waitFor(() => app.combatant?.id === combatant.id, { message: "back on the agent" });
			await pause(200);
			expect(sheet.position.zIndex > app.position.zIndex, "the sheet still in front").toBe(true);

			// A minimized panel stays minimized, on the new turn.
			await app.minimize();
			await combat.nextTurn();
			await waitFor(() => app.combatant?.id === combat.combatant.id && combat.combatant.id !== combatant.id, { message: "minimized, on the Thug" });
			await pause(200);
			expect(app.minimized, "still minimized").toBe(true);

			// Closed, it stays closed for the fight.
			await app.close({ animate: false });
			await combat.nextTurn();
			await combat.nextTurn();
			await pause(300);
			expect(foundry.applications.instances.get(followId), "no window comes back").toBeFalsy();

			// Opened by hand, it follows again.
			const again = await FluidInitiativeApp.openFollow(combat.combatant);
			const before = combat.combatant.id;
			await combat.nextTurn();
			await waitFor(() => again.combatant?.id === combat.combatant.id && combat.combatant.id !== before, { message: "following again" });
			await again.close({ animate: false });
		} finally {
			await sheet?.close({ animate: false });
			await game.settings.set(SYSTEM_ID, "turnPanelOpens", false);
			release();
		}
	}, SLOW);

	it("a page loaded during the turn opens the panel, as the turn's start did (F-030)", async () => {
		await game.settings.set(SYSTEM_ID, "turnPanelOpens", true);
		const followId = `${SYSTEM_ID}-fluid-follow`;
		try {
			const { combatant } = await agentsTurn();
			const app = await waitFor(() => foundry.applications.instances.get(followId)?.rendered && foundry.applications.instances.get(followId), { message: "the follow window" });
			await app.close({ animate: false });
			// What a reload does: the page's record is new, and the turn under way is taken as it loads.
			await takeTurnsUnderway();
			const back = await waitFor(() => foundry.applications.instances.get(followId)?.rendered && foundry.applications.instances.get(followId), { message: "the window back" });
			expect(back.combatant?.id, "on the turn under way").toBe(combatant.id);
			await back.close({ animate: false });
		} finally {
			await game.settings.set(SYSTEM_ID, "turnPanelOpens", false);
			release();
		}
	}, SLOW);

	it("the panel keeps up: a weapon given, an aim at the dead, and the fight deleted (F-040)", async () => {
		const { agent, npc, combat, combatant } = await agentsTurn();
		const app = await FluidInitiativeApp.open(combatant);
		await waitFor(() => app.rendered, { message: "the panel" });
		const [knife] = await giveItems(agent, "weapons", "Knife, throwing");
		await waitFor(() => app.element.querySelector(`[data-action=attackWith][data-weapon="${knife.id}"]`), { message: "the new weapon listed" });
		const aiming = loc("spycraft.turnPanel.foldState.aiming", { name: npc.name });
		await combatant.update({ "system.aimTarget": npc.uuid });
		await waitFor(() => app.element.textContent.includes(aiming), { message: "aiming shown" });
		await npc.toggleStatusEffect("dead", { active: true });
		await waitFor(() => !combatant.system.aimTarget, { message: "the aim at the dead ended in the data" });
		await waitFor(() => !app.element.textContent.includes(aiming), { message: "no aim at the dead" });
		await combat.delete();
		await waitFor(() => !app.rendered, { message: "the panel closed with its fight" });
		release();
	}, SLOW);

	it("the panel's folds keep what they hold (M186)", async () => {
		const record = () => game.settings.get(SYSTEM_ID, "turnPanelState");
		// Every fold left closed (a fold starts open, M193).
		const left = { folds: { move: false, prepare: false, initiative: false } };
		await game.settings.set(SYSTEM_ID, "turnPanelState", left);
		// The spent pip is the redraw's sign, drawn with the budget dial above off (M188).
		await game.settings.set(SYSTEM_ID, "budgetDial", "warn");
		try {
			const { combat, combatant } = await agentsTurn();
			const app = await FluidInitiativeApp.open(combatant);
			const fold = (key) => app.element.querySelector(`details.spycraft-turn-fold[data-fold="${key}"]`);
			await waitFor(() => fold("initiative"), { message: "the folds" });
			expect(["move", "prepare", "initiative"].map((key) => fold(key)?.open), "as they were left").toEqual([false, false, false]);
			expect(app.element.querySelector("[data-action=regroup]"), "Regroup drawn in its closed fold").toBeTruthy();

			// A Ready holds Prepare open, with its state on the summary, and writes nothing.
			await combatant.update({ "system.readyRound": combat.round });
			await waitFor(() => fold("prepare")?.open, { message: "Prepare opened by the Ready" });
			expect(fold("prepare").querySelector("summary").textContent, "its state").toContain(game.i18n.localize("spycraft.turnPanel.foldState.readied"));
			await pause(100);
			expect(record(), "nothing written").toEqual(left);
			await combatant.update({ "system.readyRound": null });
			await waitFor(() => fold("prepare") && !fold("prepare").open, { message: "Prepare closed again" });

			// One the user opens is kept, through a redraw.
			fold("move").querySelector("summary").click();
			await waitFor(() => record().folds?.move === true, { message: "the record keeps Move open" });
			await combatant.update({ "system.spent": 1 });
			await waitFor(() => app.element.querySelectorAll(".spycraft-fluid__pip--spent").length === 1, { message: "the redraw" });
			expect(fold("move").open, "Move still open").toBe(true);

			// A Press owed holds Initiative open.
			await combatant.update({ "system.mustPress": true });
			await waitFor(() => fold("initiative")?.open, { message: "Initiative opened by the Press owed" });
			expect(fold("initiative").querySelector("summary").textContent, "its state").toContain(game.i18n.localize("spycraft.turnPanel.foldState.mustPress"));
			await app.close({ animate: false });
		} finally {
			release();
		}
	}, SLOW);

	it("Move and stance stands three to a row, nothing clipped (M193)", async () => {
		await game.settings.set(SYSTEM_ID, "turnPanelState", {});
		try {
			const { agent, combatant } = await agentsTurn();
			const app = await FluidInitiativeApp.open(combatant);
			await waitFor(() => app.element?.querySelector("details[data-fold=move]"), { message: "the Move fold" });
			const open = async () => {
				for (const fold of app.element.querySelectorAll("details[data-fold=move], details[data-fold=prepare]")) fold.open = true;
				await frames();
			};
			const buttons = () => [...app.element.querySelectorAll("details[data-fold=move] button")];
			const names = (list) => list.map((button) => button.dataset.stance ?? button.dataset.maneuver ?? button.dataset.action);
			const rows = () => [...Map.groupBy(buttons(), (button) => Math.round(button.getBoundingClientRect().top)).values()].map(names);
			const checkFit = () => {
				for (const button of buttons()) {
					expect(button.scrollWidth <= button.clientWidth, `${button.textContent} fits`).toBe(true);
					expect(button.querySelector("i"), `${button.textContent} has no icon`).toBe(null);
					expect(getComputedStyle(button).minWidth, `${button.textContent} keeps its width`).toBe("auto");
				}
			};
			await open();
			const maneuvers = [MANEUVER_KEYS.slice(0, 3), MANEUVER_KEYS.slice(3)];
			expect(MANEUVER_KEYS.length, "six maneuvers").toBe(6);
			expect(rows(), "standing").toEqual([["crouch", "dropProne", "withdraw"], ...maneuvers]);
			checkFit();
			for (const button of app.element.querySelectorAll("details[data-fold=prepare] button")) {
				expect(button.querySelectorAll("i").length, `${button.textContent} keeps its icon`).toBe(1);
			}

			await addStatus(agent, "prone");
			await waitFor(() => app.element.querySelector("[data-stance=standUp]") && !app.element.querySelector("[data-stance=crouch]"), { message: "Stand Up" });
			await open();
			expect(rows(), "prone").toEqual([["standUp", "withdraw"], ...maneuvers]);
			checkFit();
			await agent.toggleStatusEffect("prone", { active: false });
			await waitFor(() => app.element.querySelector("[data-stance=crouch]"), { message: "standing again" });

			await addStatus(agent, "crouched");
			await waitFor(() => app.element.querySelector("[data-stance=standUp]") && app.element.querySelector("[data-stance=dropProne]"), { message: "crouched" });
			await open();
			expect(rows(), "crouched").toEqual([["dropProne", "standUp", "withdraw"], ...maneuvers]);
			checkFit();
			await app.close({ animate: false });

			// Before the fight starts there are no stances: Withdraw with the count rolled, nothing without it.
			const early = await CONFIG.Combat.documentClass.create({});
			const [waiting] = await early.createEmbeddedDocuments("Combatant", [{ actorId: agent.id, initiative: 12 }]);
			const before = await FluidInitiativeApp.open(waiting);
			await waitFor(() => before.element?.querySelector("details[data-fold=move] [data-action=withdraw]"), { message: "the panel before the fight" });
			before.element.querySelector("details[data-fold=move]").open = true;
			await frames();
			const drawn = [...before.element.querySelectorAll("details[data-fold=move] button")];
			expect(names(drawn), "before the fight").toEqual(["withdraw", ...MANEUVER_KEYS]);
			expect(new Set(drawn.map((button) => Math.round(button.getBoundingClientRect().top))).size, "three rows").toBe(3);
			await waiting.update({ initiative: null });
			await waitFor(() => !before.element.querySelector("[data-action=withdraw]"), { message: "no count, no buttons" });
			expect(before.element.querySelectorAll("details[data-fold=move] button").length, "an empty fold").toBe(0);
			await before.close({ animate: false });
			await early.delete();
		} finally {
			release();
		}
	}, SLOW);

	it("the panel stands wide and short: three columns side by side, every fold open (M193)", async () => {
		await game.settings.set(SYSTEM_ID, "turnPanelState", {});
		try {
			const { combatant } = await agentsTurn();
			const app = await FluidInitiativeApp.open(combatant);
			await waitFor(() => app.element?.querySelector("details[data-fold=initiative]"), { message: "the folds" });
			await frames();
			// The Soldier's class abilities give the Feats and abilities fold (F-104).
			const folds = [...app.element.querySelectorAll("details.spycraft-turn-fold")];
			expect(folds.map((fold) => [fold.dataset.fold, fold.open]), "every fold open").toEqual([["move", true], ["prepare", true], ["abilities", true], ["initiative", true]]);
			const tops = () => new Set([...app.element.querySelectorAll(".spycraft-turn-column")].map((column) => Math.round(column.getBoundingClientRect().top)));
			expect(app.element.querySelectorAll(".spycraft-turn-column").length, "three columns").toBe(3);
			expect(tops().size, "side by side").toBe(1);
			const box = app.element.getBoundingClientRect();
			expect(box.height < box.width * 0.6, `${Math.round(box.width)} by ${Math.round(box.height)}: wider than tall`).toBe(true);
			const page = app.element.querySelector(".spycraft-fluid");
			expect(page.scrollHeight <= page.clientHeight, "nothing to scroll to").toBe(true);

			// Narrowed, the columns go under one another, and no button loses any of its name.
			app.setPosition({ width: 360, height: "auto" });
			await waitFor(() => tops().size === 3, { message: "the columns stacked" });
			for (const button of app.element.querySelectorAll(".spycraft-fluid__buttons button")) {
				expect(button.scrollWidth <= button.clientWidth, `${button.textContent.trim()} fits`).toBe(true);
			}
			await app.close({ animate: false });
		} finally {
			release();
		}
	}, SLOW);

	it("the panel's strip shows the count, where it's going and whose turn (M186)", async () => {
		const { combat, combatant } = await agentsTurn();
		const app = await FluidInitiativeApp.open(combatant);
		const strip = () => app.element.querySelector(".spycraft-turn-strip");
		await waitFor(() => strip(), { message: "the strip" });
		expect(strip().querySelector(".spycraft-turn-strip__value").textContent.trim(), "the count").toBe(String(combatant.initiative));
		expect(strip().querySelector(".spycraft-turn-strip__next"), "nothing pending yet").toBeFalsy();
		expect(strip().textContent, "acting").toContain(game.i18n.localize("spycraft.turnPanel.acting"));
		app.element.querySelector("[data-action=aim]").click();
		await waitFor(() => combatant.system.pendingEntries.length > 0, { message: "the Aim's modifier" });
		const next = combatant.initiative + combatant.system.pendingTotal;
		await waitFor(() => strip()?.querySelector(".spycraft-turn-strip__next")?.textContent.includes(`→ ${next}`), { message: "the next count" });
		const other = combat.combatants.find((entry) => entry.id !== combatant.id);
		const theirs = await FluidInitiativeApp.open(other);
		await waitFor(() => theirs.element?.querySelector(".spycraft-turn-strip"), { message: "the other's strip" });
		expect(theirs.element.querySelector(".spycraft-turn-strip").textContent, "waiting").toContain(game.i18n.localize("spycraft.turnPanel.waiting"));
		await theirs.close({ animate: false });
		await app.close({ animate: false });
		release();
	}, SLOW);

	it("a Press is taken back until the character acts", async () => {
		const { combat, combatant } = await agentsTurn();
		const turn = combat.turn;
		await pressCombatant(combatant);
		await waitFor(() => combatant.initiative === 10, { message: "the Press" });
		await undoTurnChange(combatant);
		await waitFor(() => combatant.initiative === 30, { message: "the count back" });
		expect(combatant.system.pressed, "Press unused").toBe(false);
		expect(combat.turn, "the turn kept").toBe(turn);
		expect(combat.combatant.id, "still the agent's").toBe(combatant.id);
		release();
	}, SLOW);

	it("a Delay taken back after acting is warned of, or refused at enforce (M188)", async () => {
		const { combatant } = await agentsTurn();
		await delayCombatant(combatant, 25);
		await waitFor(() => combatant.initiative === 25, { message: "the Delay" });
		await combatant.update({ "system.spent": 1, "system.actions": 1 });
		const app = await FluidInitiativeApp.open(combatant);
		const undoButton = () => app.element?.querySelector("[data-action=undoTurn]");
		await withSetting("budgetDial", "enforce", async () => {
			await waitFor(() => app.element?.querySelector(".spycraft-turn") && !undoButton(), { message: "no take-back at enforce" });
			await undoTurnChange(combatant);
			await pause(200);
			expect(combatant.initiative, "the Delay stands").toBe(25);
		});
		// At the default the panel offers it, and it's taken back with a warning: the GC's call.
		await waitFor(() => undoButton(), { message: "the take-back offered at the default" });
		const shown = await warnedBy(() => undoTurnChange(combatant), "the warning");
		expect(shown, "warned").toContain(game.i18n.format("spycraft.turnPanel.undoAnyway", { name: combatant.name }));
		await waitFor(() => combatant.initiative === 30, { message: "the count back" });
		await app.close({ animate: false });
		release();
	}, SLOW);

	it("a quick attack rolls the dialog's defaults with no dialog, as the readout estimates", async () => {
		const { agent, rifle } = await agentsTurn();
		await refreshTargeting();
		await waitFor(() => targetReadouts().length === 1, { message: "the readout" });
		const estimate = targetReadouts()[0].rows.find((row) => row.id === rifle.id);
		const dialogs = dialogLog.length;
		const count = game.messages.size;
		await withDice(everyDie(10), () => quickAttack(agent, rifle.id));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		expect(dialogLog.length, "no dialog").toBe(dialogs);
		expect(cardState(card).bonus, "the bonus").toBe(estimate.bonus);
		expect(cardState(card).dc, "the DC").toBe(estimate.dc);
		release();
	}, SLOW);

	it("a readout row is a button for the attack", async () => {
		const { rifle } = await agentsTurn();
		await refreshTargeting();
		const row = await waitFor(() => document.querySelector(`#hud .spycraft-target-readout__row[data-weapon-id="${rifle.id}"][role=button]`), { message: "the row" });
		const count = game.messages.size;
		await withDice(everyDie(10), async () => {
			row.click();
			await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		});
		release();
	}, SLOW);

	it("the panel leaves special attacks to the readout, and the stand-off tick is with the defences (M197)", async () => {
		const { agentToken, combatant, combat } = await agentsTurn();
		const app = await FluidInitiativeApp.open(combatant);
		await waitFor(() => app.element?.querySelector("details[data-fold=prepare]"), { message: "the folds" });
		for (const gone of ["[data-action=attackAction]", "[data-action=event]", ".spycraft-fluid__events", "details[data-fold=attacks]"]) {
			expect(app.element.querySelector(gone), gone).toBe(null);
		}
		const ticks = () => [...app.element.querySelectorAll("[data-action=standOffAsk]")];
		expect(ticks().length, "one tick").toBe(1);
		expect(Boolean(ticks()[0].closest("details[data-fold=prepare]")), "in Prepare and defend").toBe(true);
		expect(ticks()[0].checked, "an agent with no player isn't asked").toBe(false);
		ticks()[0].click();
		await waitFor(() => combatant.system.standOffAsk === true, { message: "the tick kept" });

		// With no count in a started fight there's no Prepare and defend, and the tick stands under the weapons.
		await combatant.update({ initiative: null });
		await waitFor(() => !app.element.querySelector("details[data-fold=prepare]"), { message: "no Prepare and defend" });
		expect(ticks().length, "still one tick").toBe(1);
		expect(Boolean(ticks()[0].closest(".spycraft-turn-column--weapons")), "under the weapons").toBe(true);
		await app.close({ animate: false });
		await combat.delete();

		// Before the fight there's none.
		const early = await fight([agentToken], [20]);
		const before = await FluidInitiativeApp.open(early.combatants.contents[0]);
		await waitFor(() => before.element?.querySelector("details[data-fold=prepare]"), { message: "the panel before the fight" });
		expect(before.element.querySelector("[data-action=standOffAsk]"), "no tick before the fight").toBe(null);
		await before.close({ animate: false });
		release();
	}, SLOW);

	it("the GC files Slowed by terrain from the tracker's row menu, and only the GC takes it off (M197)", async () => {
		const label = game.i18n.format("spycraft.combat.slowedByTerrain", { value: "−2" });
		const { agent, agentToken, combatant, combat } = await agentsTurn();
		await givePlayer(agent);
		await waitFor(() => ui.combat.viewed?.id === combat.id, { message: "the fight in the tracker" });
		const entry = () => ui.combat._getEntryContextOptions().find((option) => option.label === label);
		const row = document.createElement("li");
		row.dataset.combatantId = combatant.id;
		expect(Boolean(entry()?.visible(row)), "in the GC's menu").toBe(true);
		// As core calls it: the click, then the row (both cores read the entry, module/foundry-compat.js contextMenuEntry).
		await entry().onClick(new PointerEvent("click"), row);
		await waitFor(() => combatant.system.pendingEntries.length === 1, { message: "the modifier" });
		const [filed] = combatant.system.pendingEntries;
		expect([filed.event, filed.value], "Table 5.2's").toEqual(["terrain", -2]);
		const app = await FluidInitiativeApp.open(combatant);
		await waitFor(() => app.element?.querySelector(".spycraft-fluid__pending [data-action=remove]"), { message: "the GC's ×" });

		// The owner's panel lists it without an ×, and takes off only what they typed themselves.
		const owners = await asPlayer(async ({ id, combat: combatId }) => {
			const { FluidInitiativeApp: App } = await import(`/systems/${game.system.id}/module/apps/FluidInitiativeApp.js`);
			const { waitFor: wait } = await import(`/systems/${game.system.id}/tests/foundry/dom.js`);
			const mine = game.combats.get(combatId).combatants.get(id);
			const panel = await App.open(mine);
			const removable = () => [...panel.element.querySelectorAll(".spycraft-fluid__pending li")].map((item) => Boolean(item.querySelector("[data-action=remove]")));
			await wait(() => removable().length === 1, { message: "the GC's modifier" });
			const first = removable();
			panel.element.querySelector("[name=otherLabel]").value = "Mine";
			panel.element.querySelector("[name=otherValue]").value = "1";
			panel.element.querySelector("[data-action=other]").click();
			await wait(() => removable().length === 2, { message: "the player's own" });
			const both = removable();
			const element = document.createElement("li");
			element.dataset.combatantId = id;
			const offered = ui.combat._getEntryContextOptions().filter((option) => option.icon.includes("fa-person-hiking")).map((option) => option.visible(element));
			await panel.close({ animate: false });
			return { first, both, offered };
		}, { id: combatant.id, combat: combat.id });
		expect(owners.first, "no × on the GC's").toEqual([false]);
		expect([...owners.both].sort(), "an × on their own alone").toEqual([false, true]);
		expect(owners.offered, "hidden in the player's menu").toEqual([false]);

		const remove = await waitFor(() => app.element.querySelector(`.spycraft-fluid__pending [data-action=remove][data-source="${filed.source}"]`), { message: "the ×" });
		remove.click();
		await waitFor(() => !combatant.system.pendingEntries.some(({ event }) => event === "terrain"), { message: "the GC takes it off" });
		await app.close({ animate: false });

		await withSetting("initiativeMode", "static", () => {
			expect(Boolean(entry()?.visible(row)), "not in the static variant").toBe(false);
		});
		await combat.delete();
		const early = await fight([agentToken], [20]);
		row.dataset.combatantId = early.combatants.contents[0].id;
		await waitFor(() => ui.combat.viewed?.id === early.id, { message: "the new fight in the tracker" });
		expect(Boolean(entry()?.visible(row)), "not before the fight starts").toBe(false);
		release();
	}, SLOW);

	it("a weapon row's dialog offers every special attack the panel used to (M197)", async () => {
		const { combatant, rifle } = await agentsTurn();
		// The actions the dialog of a weapon's row lists, and the dialog closed.
		const offered = async (weapon) => {
			let actions = [];
			answerDialog((_dialog, element) => {
				actions = [...element.querySelectorAll("[name=action] option")].map((option) => option.value);
				return null;
			});
			await FluidInitiativeApp.runAction(combatant, "attackWith", { weapon });
			return actions;
		};
		expect(rifle.system.ammoState.loaded >= 5, "a loaded rifle").toBe(true);
		const unarmed = await offered("");
		for (const action of ["grapple", "disarm"]) expect(unarmed, "unarmed").toContain(action);
		const armed = await offered(rifle.id);
		for (const action of ["disarm", "coverFire", "suppressiveFire"]) expect(armed, "the rifle").toContain(action);
		release();
		expect(await offered(""), "with no target").toContain("coupDeGrace");
	}, SLOW);

	it("a weapon dropped on the hotbar makes a quick attack macro", async () => {
		const { agent, pistol } = await agentsTurn();
		const made = macroData({ type: "Item", uuid: pistol.uuid });
		expect(made?.command, "the macro's command").toBe(`game.system.api.quickAttack(${JSON.stringify(agent.uuid)}, ${JSON.stringify(pistol.id)});`);
		expect(macroData({ type: "Item", uuid: agent.items.find((item) => item.type !== "weapon")?.uuid ?? "" }), "not a weapon").toBe(null);
		release();
	}, SLOW);

	it("the panel greys an action the gate refuses, with the reason", async () => {
		const { agent, combatant } = await agentsTurn();
		await addStatus(agent, "enraged");
		const app = await FluidInitiativeApp.open(combatant);
		const regroup = await waitFor(() => app.element.querySelector("[data-action=regroup].spycraft-barred"), { message: "Regroup greyed" });
		expect(regroup.dataset.tooltip, "the reason").not.toBe(game.i18n.localize("spycraft.combat.regroupHint"));
		expect(app.element.querySelector(".spycraft-turn__condition")?.textContent ?? "", "the condition's bars").toContain(game.i18n.localize("spycraft.combat.regroup"));
		await app.close({ animate: false });
		release();
	}, SLOW);

	it("the GC's NPC isn't asked about a stand off in a fight, unless ticked", async () => {
		const agent = await agentWithGear();
		const npc = await importFromPack("npcs", "Hitman");
		await viewScene([
			{ actor: agent, x: 5, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY },
			{ actor: npc, x: 7, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }
		]);
		const [agentToken, npcToken] = await tokensDrawn(agent, npc);
		npcToken.setTarget(true, { releaseOthers: true });
		await game.settings.set(SYSTEM_ID, "gcActionDice", 3);
		const combat = await fight([agentToken, npcToken], [30, 10]);
		await combat.startCombat();
		const pistol = agentToken.actor.items.find((item) => item.name === PISTOL);
		const count = game.messages.size;
		const dialogs = dialogLog.length;
		await withDice(everyDie(10), () => rollAttack(agentToken.actor, { weapon: pistol.id, quick: true }));
		await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		expect(dialogLog.slice(dialogs).some((entry) => entry.title === game.i18n.localize("spycraft.standOff.title")), "not asked").toBe(false);
		const npcCombatant = combat.combatants.find((entry) => entry.actor === npcToken.actor);
		await npcCombatant.update({ "system.standOffAsk": true });
		answerDialog(() => "no");
		await withDice(everyDie(10), () => rollAttack(agentToken.actor, { weapon: pistol.id, quick: true }));
		expect(dialogLog.slice(dialogs).some((entry) => entry.title === game.i18n.localize("spycraft.standOff.title")), "asked once ticked").toBe(true);
		release();
	}, SLOW);

	it("the drag ruler's band follows the round's movement", async () => {
		const { agentToken, combatant } = await agentsTurn();
		const at = (distance, stage = "planned") => waypointBand(agentToken, { stage, measurement: { distance }, previous: null });
		const speed = agentToken.actor.system.speed;
		expect(at(5), "the bonus step").toBe("step");
		expect(at(speed), "a Standard Move").toBe("standard");
		expect(at(speed + 5), "the second move").toBe("second");
		expect(at(speed * 2 + 5), "a Run").toBe("run");
		expect(at(speed * 10), "too far").toBe("over");
		expect(at(5, "passed"), "the move's history is core's").toBe(null);
		await combatant.update({ "system.travelled": speed });
		expect(at(5), "after a Standard Move").toBe("second");
		release();
	}, SLOW);

	// Live test 2026-12-22: the panel stood over the tracker's End Turn and had none of its own.
	it("the strip's End turn ends the turn, and is gone while another acts", async () => {
		const { combat, combatant } = await agentsTurn();
		const app = await FluidInitiativeApp.open(combatant);
		const end = await waitFor(() => app.element?.querySelector(".spycraft-turn-strip [data-action=endTurn]"), { message: "End turn on the strip" });
		end.click();
		await waitFor(() => combat.combatant?.id !== combatant.id, { message: "the next combatant's turn" });
		await waitFor(() => app.rendered && !app.element.querySelector("[data-action=endTurn]"), { message: "End turn gone from the agent's panel" });
		await app.close({ animate: false });
		release();
	}, SLOW);

	it("a fight's end lets go of the targets (so later checks aren't aimed at who was shot last)", async () => {
		const { combat } = await agentsTurn();
		expect(game.user.targets.size, "the Thug targeted").toBe(1);
		await combat.delete();
		await waitFor(() => game.user.targets.size === 0, { message: "the targets released" });
	}, SLOW);
});
