/**
 * M156: a round's and a fight's bookends, and the dials. A player hears their own bleeding in the round's whisper, the
 * world's public line names who fell, a fight that ends posts the GC's wrap-up card whose Reload fills the agent's
 * pistol, each dial does what its level says, and a player's attack card hides the Defense when the world does.
 *
 * Written in a cloud session with no Foundry: not yet run (docs/ROADMAP.md, M156).
 */
import { addStatus } from "../../module/actions/conditions.js";
import { actionRefusal, takeAction } from "../../module/actions/combat-actions.js";
import { postWrapUp } from "../../module/actions/wrap-up.js";
import { restTeam } from "../../module/actions/rest.js";
import { FluidInitiativeApp } from "../../module/apps/FluidInitiativeApp.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, dialogLog, expect, importFromPack, it, makeActor, stage, waitFor } from "./harness.js";
import { PISTOL, SLOW, agentWithGear, attackFromSheet, cardElement, fight, fillNext, flagOf, linked, loc, makePlayer, newMessage, pause, tokensDrawn, viewScene, warnedBy, withSetting } from "./helpers.js";

/** The agent and a Thug on a scene, the Thug hostile and targeted, in a started fight at counts 20 and 10. */
async function startedFight() {
	stage("the agent and the Thug");
	const agent = await agentWithGear([PISTOL]);
	const npc = await importFromPack("npcs", "Thug");
	await viewScene([{ actor: agent, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY }, { actor: npc, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }]);
	const [agentToken, npcToken] = await tokensDrawn(agent, npc);
	npcToken.setTarget(true, { releaseOthers: true });
	const combat = await fight([agentToken, npcToken], [20, 10]);
	await combat.startCombat();
	const combatant = combat.combatants.find((entry) => entry.tokenId === agentToken.id);
	const thug = combat.combatants.find((entry) => entry.tokenId === npcToken.id);
	return { combat, combatant, thug, agent: agentToken.actor, npcToken, pistol: agentToken.actor.items.find((item) => item.name === PISTOL) };
}

describe("m156-bookends", () => {
	it("a player's whisper tells them their own bleeding as the round ends", async () => {
		const { combat, agent } = await startedFight();
		const player = await makePlayer();
		await agent.update({ [`ownership.${player.id}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER });
		await addStatus(agent, "bleeding");
		const count = game.messages.size;
		await combat.nextRound();
		const whisper = await newMessage(count, (message) => message.whisper.includes(player.id) && message.content.includes(agent.name), "the player's whisper");
		expect(whisper.content, "the bleed in it").toContain(foundry.utils.escapeHTML(game.i18n.format("spycraft.combat.bleeds", { name: agent.name, amount: 1 })));
		await player.delete();
	}, SLOW);

	it("the round's public line names who fell, with the world's tick on", async () => {
		await withSetting("roundHeadline", true, async () => {
			const { combat, thug } = await startedFight();
			await addStatus(thug.actor, "unconscious");
			const count = game.messages.size;
			await combat.nextRound();
			const line = await newMessage(count, (message) => !message.whisper.length && message.content.includes(game.i18n.format("spycraft.bookends.headline.fell", { names: thug.name })), "the public line");
			expect(line.content).toContain(game.i18n.format("spycraft.bookends.headline.round", { round: 1 }));
		});
	}, SLOW);

	it("a fight that ends posts the wrap-up card, whose Reload fills the pistol", async () => {
		const { combat, agent, pistol } = await startedFight();
		await attackFromSheet(agent, pistol);
		const fired = pistol.system.ammoState.loaded;
		expect(fired, "a shot spent").toBeLessThan(pistol.system.ammoState.capacity);
		await combat.nextRound();
		await waitFor(() => combat.round === 2, { message: "round 2" });
		const count = game.messages.size;
		await combat.delete();
		const card = await newMessage(count, (message) => flagOf(message, "wrapUp"), "the wrap-up card");
		expect(card.whisper.length, "the GC's card").toBeGreaterThan(0);
		expect(card.content, "the rounds fought").toContain(game.i18n.format("spycraft.bookends.wrapUp.rounds", { count: 2 }));
		const element = await waitFor(() => cardElement(card)?.querySelector("[data-wrap-up-action=reload]") && cardElement(card), { message: "the card's buttons" });
		expect(element.querySelector("[data-wrap-up-action=endScene]"), "End scene").toBeTruthy();
		expect(element.querySelector("[data-wrap-up-action=rest]"), "Rest").toBeTruthy();
		element.querySelector("[data-wrap-up-action=reload]").click();
		await waitFor(() => agent.items.get(pistol.id).system.ammoState.loaded === pistol.system.ammoState.capacity, { message: "the pistol full" });
	}, SLOW);

	it("the wrap-up's Rest asks once for the team and moves the clock once (F-073)", async () => {
		const first = await makeActor("agent", { name: "Smoke Rester A" });
		const second = await makeActor("agent", { name: "Smoke Rester B" });
		for (const actor of [first, second]) await actor.update(actor.system.healthUpdate("vitality", 1));
		const asked = dialogLog.length;
		const start = game.time.worldTime;
		fillNext({ amount: 1, unit: "hour", advance: true });
		await restTeam([first, second]);
		expect(dialogLog.length - asked, "one question").toBe(1);
		expect(dialogLog.at(-1).title).toBe(loc("spycraft.rest.teamTitle"));
		await waitFor(() => game.time.worldTime === start + 3600, { message: "the clock on by 1 hour, once" });
		await waitFor(() => first.system.vitality.value > 1 && second.system.vitality.value > 1, { message: "both healed" });
	}, SLOW);

	it("names a fire still burning, and posts nothing for a fight that never started", async () => {
		const agent = await makeActor("agent", { name: "Smoke Wrap-up", ...linked });
		await viewScene([agent]);
		const [token] = await tokensDrawn(agent);
		const unstarted = await fight([token]);
		expect(await postWrapUp(unstarted), "no card before the fight starts").toBeNull();
		await unstarted.delete();
		const scene = canvas.scene;
		await scene.createEmbeddedDocuments("Region", [{
			name: "Smoke fire", shapes: [{ type: "rectangle", x: 0, y: 0, width: scene.grid.size, height: scene.grid.size }],
			flags: { [SYSTEM_ID]: { hazards: { kind: "fire", name: "Smoke fire", squares: [{ x: 0, y: 0 }], damage: 2, totals: {} } } }
		}]);
		const combat = await fight([token], [10]);
		await combat.startCombat();
		const count = game.messages.size;
		await combat.delete();
		const card = await newMessage(count, (message) => flagOf(message, "wrapUp"), "the wrap-up card");
		expect(card.content).toContain("Smoke fire");
	}, SLOW);

	it("the budget dial refuses at enforce, and shows nothing at off", async () => {
		const { combatant, agent } = await startedFight();
		await combatant.update({ "system.spent": 2 });
		await withSetting("budgetDial", "enforce", async () => {
			expect(actionRefusal(agent, "aim", { turn: false })?.key, "no room").toBe("spycraft.bookends.noRoom");
		});
		await withSetting("budgetDial", "off", async () => {
			expect(actionRefusal(agent, "aim", { turn: false }), "let through").toBeNull();
			const shown = [];
			const original = ui.notifications.warn;
			ui.notifications.warn = (text, ...rest) => {
				shown.push(String(text));
				return original.call(ui.notifications, text, ...rest);
			};
			try {
				await takeAction(agent, "half", { combatant });
				await pause(100);
			} finally {
				ui.notifications.warn = original;
			}
			expect(shown, "no over-budget warning").toEqual([]);
		});

		// Off is the default (M188), and shows no half actions in the tracker or the turn panel.
		expect(game.settings.settings.get(`${SYSTEM_ID}.budgetDial`).default, "off by default").toBe("off");
		const row = () => ui.combat.element?.querySelector(`li.combatant[data-combatant-id="${combatant.id}"]`);
		await withSetting("budgetDial", "off", async () => {
			await ui.combat.render();
			await waitFor(() => row()?.querySelector(".spycraft-fluid-badge"), { message: "the row drawn" });
			expect(row().querySelector(".spycraft-fluid-actions"), "no dots").toBeFalsy();
			const app = await FluidInitiativeApp.open(combatant);
			await waitFor(() => app.element?.querySelector(".spycraft-turn-strip__state"), { message: "the strip" });
			expect(app.element.querySelector(".spycraft-fluid__pip"), "no pips").toBeFalsy();
			expect(app.element.querySelector(".spycraft-turn-strip__budget"), "no budget block").toBeFalsy();
			// Turned up with the panel open, the pips come without opening it again (the dial's onChange).
			await game.settings.set(SYSTEM_ID, "budgetDial", "warn");
			// The half action taken at off still counted (M188): three spent, so three pips, each spent.
			const spent = combatant.system.spent;
			expect(spent, "the count kept at off").toBe(3);
			await waitFor(() => app.element?.querySelectorAll(".spycraft-fluid__pip").length === spent, { message: "the pips drawn" });
			expect(app.element.querySelectorAll(".spycraft-fluid__pip--spent").length, "all spent").toBe(spent);
			await waitFor(() => row()?.querySelector(".spycraft-fluid-actions"), { message: "the dots drawn" });
			await app.close({ animate: false });
		});
	}, SLOW);

	it("the can't-act dial lets the GC act for a stunned Thug at warn", async () => {
		const { thug } = await startedFight();
		await addStatus(thug.actor, "stunned");
		expect(actionRefusal(thug.actor, "aim", { turn: false })?.key, "refused by default").toBe("spycraft.combat.cantAct");
		await withSetting("npcCantActDial", "warn", async () => {
			expect(actionRefusal(thug.actor, "aim", { turn: false }), "the GC may act").toBeNull();
			const { canAct } = await import("../../module/actions/combat-actions.js");
			await warnedBy(() => canAct(thug.actor), "the warning");
		});
	}, SLOW);

	it("the flat-footed dial at warn leaves the start alone and tells the GC", async () => {
		await withSetting("flatFootedDial", "warn", async () => {
			const agent = await makeActor("agent", { name: "Smoke Footing", ...linked });
			await viewScene([agent]);
			const tokens = await tokensDrawn(agent);
			const combat = await fight(tokens, [10]);
			const count = game.messages.size;
			await combat.startCombat();
			await newMessage(count, (message) => message.content.includes(agent.name) && message.whisper.length, "the GC's note");
			expect(agent.statuses.has("flatFooted"), "not flat-footed").toBe(false);
			await combat.delete();
		});
	}, SLOW);

	it("the notes dial at none posts no Total Defense note", async () => {
		const { combat, combatant } = await startedFight();
		await waitFor(() => combat.combatant?.id === combatant.id, { message: "the agent's turn" });
		await withSetting("actionNotes", "none", async () => {
			const { totalDefenseCombatant } = await import("../../module/actions/combat-actions.js");
			const count = game.messages.size;
			await totalDefenseCombatant(combatant);
			await pause(500);
			const said = game.i18n.format("spycraft.combat.totalDefenseTaken", { name: combatant.name });
			expect([...game.messages].slice(count).some((message) => message.content.includes(said)), "no note").toBe(false);
		});
	}, SLOW);

	it("a player's attack card hides the Defense when the world does", async () => {
		await withSetting("targetReadoutDefense", false, async () => {
			const { agent, pistol } = await startedFight();
			const card = await attackFromSheet(agent, pistol);
			const element = await waitFor(() => cardElement(card), { message: "the card" });
			// The GC sees the number, so the drawn card keeps it; the veiled line is what a player's client keeps.
			expect(element.querySelector("[data-spycraft-defense=veiled]"), "the GC's card drops the veiled line").toBeNull();
			expect(card.content, "the veiled line is on the card").toContain("data-spycraft-defense=\"veiled\"");
		});
	}, SLOW);
});
