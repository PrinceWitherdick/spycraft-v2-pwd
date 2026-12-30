/**
 * Two clients: what a player does that goes to the GM through CONFIG.queries (module/queries.js), driven
 * from the player's page and checked on the GM's. Strategies in a Dramatic Conflict, changing check cards,
 * Fluid Initiative's round, a grapple, stand offs, Cover and Suppressive Fire, areas and hazards, and the
 * GM's part a player is refused. The other way, the GC's roll requests pop up on the player's page.
 *
 * Functions sent to the player's page (asPlayer) are sent as source, so they can't use anything from this
 * file: each brings what it needs in its argument and imports the system's modules itself.
 */
import { placeArea } from "../../module/actions/area.js";
import { rollAttack } from "../../module/actions/attack.js";
import { refreshCombatant } from "../../module/actions/combat-actions.js";
import { addStatus } from "../../module/actions/conditions.js";
import { startGrapple } from "../../module/actions/grapple.js";
import { conflictAction, getConflict, readRoll, undoFor } from "../../module/actions/conflict.js";
import { fluidList } from "../../module/actions/initiative.js";
import { ConflictTracker } from "../../module/apps/ConflictTracker.js";
import { cardState } from "../../module/chat/check-card.js";
import { postRequestCard } from "../../module/chat/request-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, dialogLog, expect, giveItems, importFromPack, it, makeActor, messagesSince, stage, waitFor } from "./harness.js";
import {
	agentWithGear, clickCard, everyDie, fight, fillNext, flagOf, loc, newMessage, pause, PISTOL, refusedWith, RIFLE, setSetting, setting, SLOW, tokenOf,
	viewScene, withDice
} from "./helpers.js";
import { PLAYER_ID, asPlayer, expectPlayerClean, givePlayer, playerUser } from "./player.js";

const TRACKER_ID = `${SYSTEM_ID}-conflicts`;

// ---- The player's page ----

/**
 * Get the player's page ready for a test: its chat log in view (a card popping up as a notification
 * throws if it changes meanwhile), its dice random, no targets, and fresh records of the dialogs it
 * answered and the warnings it showed. Its dialogs are answered from a queue (playerAnswers), else with
 * their default button. Returns the windows open before the test.
 */
function preparePlayer() {
	return asPlayer(async () => {
		ui.sidebar?.expand?.();
		await ui.sidebar?.changeTab?.("chat", "primary");
		if (!window.smokeQueries) {
			const state = { answers: [], dialogs: [], warnings: [], infos: [], random: CONFIG.Dice.randomUniform, apps: [] };
			Hooks.on("renderDialogV2", (dialog) => {
				if (dialog.smokeAnswered) return;
				dialog.smokeAnswered = true;
				const answer = state.answers.shift() ?? {};
				const entry = { title: dialog.title, answered: null, missing: [] };
				state.dialogs.push(entry);
				setTimeout(() => {
					const element = dialog.element;
					if (!element?.isConnected) return;
					for (const [name, value] of Object.entries(answer.values ?? {})) {
						const field = element.querySelector(`[name="${name}"]`);
						if (!field) {
							entry.missing.push(name);
							continue;
						}
						if (field.type === "checkbox") field.checked = Boolean(value);
						else field.value = String(value);
						field.dispatchEvent(new Event("change", { bubbles: true }));
					}
					const buttons = [...element.querySelectorAll("footer button[data-action], .form-footer button[data-action]")];
					// "close" is the title bar's ✕, as in the harness: the dialogs have no Cancel.
					const button = answer.action === "close" ? element.querySelector(".window-header [data-action=close]")
						: (answer.action && buttons.find((b) => b.dataset.action === answer.action))
							?? buttons.find((b) => b.classList.contains("default") || b.autofocus) ?? buttons[0];
					entry.answered = button?.dataset.action ?? null;
					button?.click();
				}, 50);
			});
			const warn = ui.notifications.warn.bind(ui.notifications);
			ui.notifications.warn = (message, options) => {
				state.warnings.push(String(message));
				return warn(message, options);
			};
			const info = ui.notifications.info.bind(ui.notifications);
			ui.notifications.info = (message, options) => {
				state.infos.push(String(message));
				return info(message, options);
			};
			window.smokeQueries = state;
		}
		const state = window.smokeQueries;
		state.answers.length = 0;
		state.dialogs.length = 0;
		state.warnings.length = 0;
		state.infos.length = 0;
		state.apps = [...foundry.applications.instances.keys()];
		CONFIG.Dice.randomUniform = state.random;
		for (const token of [...game.user.targets]) token.setTarget(false, { releaseOthers: false });
	});
}

/** Put the player's page back after a test: random dice, no targets, and the windows it opened closed. */
function resetPlayer() {
	return asPlayer(async () => {
		const state = window.smokeQueries;
		if (!state) return;
		CONFIG.Dice.randomUniform = state.random;
		state.answers.length = 0;
		for (const token of [...game.user.targets]) token.setTarget(false, { releaseOthers: false });
		for (const [id, app] of foundry.applications.instances) {
			if (!state.apps.includes(id)) await app.close({ animate: false }).catch(() => {});
		}
	});
}

/**
 * A test with the player's page readied before and put back after, and the player's assigned character
 * cleared. A failure in the body isn't hidden by one in the clean-up.
 * @param {string} name
 * @param {() => Promise<void>} body
 * @param {object} [options]
 */
function playerTest(name, body, options = SLOW) {
	it(name, async () => {
		await preparePlayer();
		let failure = null;
		try {
			await body();
			// Let what the player's page set off finish, so its errors land on this test.
			await pause(300);
			await expectPlayerClean();
		} catch (error) {
			failure = error;
		}
		try {
			if (playerUser().character) await playerUser().update({ character: null });
			await resetPlayer();
		} catch (error) {
			failure ??= error;
		}
		if (failure) throw failure;
	}, options);
}

/**
 * Queue answers for the player's next dialogs: fields to fill by name, and the button to press (the
 * default if none).
 * @param {...{values?: object, action?: string}} answers
 */
const playerAnswers = (...answers) => asPlayer((list) => {
	window.smokeQueries.answers.push(...list);
}, answers);

/** The dialogs the player's page answered this test, and the warnings it showed. */
const playerLog = () => asPlayer(() => ({ dialogs: [...window.smokeQueries.dialogs], warnings: [...window.smokeQueries.warnings], infos: [...window.smokeQueries.infos] }));

/** Land every die the player rolls on one face, until the test ends. */
const playerDice = (face, sides = 20) => asPlayer((fixed) => {
	CONFIG.Dice.randomUniform = () => fixed;
}, everyDie(face, sides));

/**
 * Wait on the player's page for an enabled element and click it, as the player would.
 * @param {string} selector
 */
async function playerClick(selector) {
	const clicked = await asPlayer(async (css) => {
		for (let tries = 0; tries < 200; tries++) {
			const element = document.querySelector(css);
			if (element && !element.disabled) {
				element.click();
				return true;
			}
			await new Promise((resolve) => setTimeout(resolve, 50));
		}
		return false;
	}, selector);
	expect(clicked, `the player's ${selector}`).toBe(true);
}

/**
 * Fill fields in a window on the player's page and press one of its buttons, in one go so a redraw in
 * between can't lose what was typed.
 * @param {string} root The window's selector.
 * @param {Record<string, string|number>} values By field name.
 * @param {string} button
 */
async function playerFillClick(root, values, button) {
	const done = await asPlayer(({ root: css, values: fields, button: target }) => {
		const element = document.querySelector(css);
		if (!element) return "no window";
		for (const [name, value] of Object.entries(fields)) {
			const field = element.querySelector(`[name="${name}"]`);
			if (!field) return `no ${name} field`;
			field.value = String(value);
		}
		const pressed = element.querySelector(target);
		if (!pressed || pressed.disabled) return `no enabled ${target}`;
		pressed.click();
		return "done";
	}, { root, values, button });
	expect(done, `the player's ${button}`).toBe("done");
}

/** Whether an element is on the player's page. */
const playerHas = (selector) => asPlayer((css) => Boolean(document.querySelector(css)), selector);

/** A selector for a chat card in the chat log, by message. */
const card = (message, rest = "") => `#chat [data-message-id="${message.id ?? message}"] ${rest}`.trim();

/** The player's page's view of a world document, by uuid: whatever `read` picks out of it. */
const playerSees = (uuid, path) => asPlayer(({ uuid: id, path: key }) => foundry.utils.getProperty(fromUuidSync(id), key) ?? null, { uuid, path });

// ---- The world ----

/** An agent with three Soldier levels, some action dice, a rifle and a pistol, owned by the player. */
async function playerAgent() {
	const agent = await agentWithGear();
	await givePlayer(agent);
	return agent;
}

/**
 * The player's agent and a sample NPC on a scene 10 ft. apart, the agent friendly and the NPC hostile. The
 * scene is activated, so the player's page shows it too.
 */
async function battlefield(npcName = "Thug") {
	stage("battlefield: the actors");
	const agent = await playerAgent();
	const npc = await importFromPack("npcs", npcName);
	stage("battlefield: the scene");
	const scene = await viewScene([{ actor: agent, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY }, { actor: npc, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }]);
	stage("battlefield: the player's canvas");
	await scene.activate();
	await waitFor(() => asPlayer((id) => canvas.ready && canvas.scene?.id === id && canvas.tokens.placeables.length === 2, scene.id), {
		message: "the player's canvas to show the scene", timeout: 30_000
	});
	const agentToken = tokenOf(agent);
	const npcToken = tokenOf(npc);
	return {
		scene, agent: agentToken.actor, npc: npcToken.actor, agentToken, npcToken,
		rifle: agent.items.find((item) => item.name === RIFLE),
		pistol: agent.items.find((item) => item.name === PISTOL)
	};
}

/** Target a token on the player's canvas, as the player would before attacking. */
const playerTargets = (token) => asPlayer((id) => {
	canvas.tokens.get(id).setTarget(true, { releaseOthers: true });
	return game.user.targets.size;
}, token.id);

/**
 * Attack from the player's page with the player's agent, answering the attack dialog with `values`.
 * @param {Actor} agent
 * @param {Item|null} weapon
 * @param {object} values
 * @returns {Promise<string|null>} The attack's message id, if it made one.
 */
async function playerAttack(agent, weapon, values = {}) {
	await playerAnswers({ values });
	return asPlayer(async ({ actor, weapon: id }) => {
		const { rollAttack: attack } = await import(`/systems/${game.system.id}/module/actions/attack.js`);
		const message = await attack(game.actors.get(actor), { weapon: id });
		return message?.id ?? null;
	}, { actor: agent.id, weapon: weapon?.id ?? null });
}

// ---- Tests ----

describe("queries", () => {
	playerTest("the player picks their Strategy in secret, rolls once the GM reveals, and takes the Advantages", async () => {
		const agent = await playerAgent();
		const answer = await game.system.api.startConflict({
			type: "chase", name: "Smoke two-client chase", sides: { a: { actors: [agent.uuid] }, b: { actors: [], bonus: -100, label: "Stragglers" } }
		});
		const id = answer.id;
		const until = (predicate, message) => waitFor(() => {
			const conflict = getConflict(id);
			return conflict && predicate(conflict) ? conflict : null;
		}, { message });

		stage("the player's tracker");
		// The tracker opens by itself on the player's page for a conflict their agent is in.
		const tracker = `#${TRACKER_ID}`;
		await waitFor(() => playerHas(`${tracker} [data-action=pick][data-side=a]`), { message: "the player's tracker with their Strategies" });
		expect(await playerHas(`${tracker} [data-action=pick][data-side=b]`), "the other side's Strategies").toBe(false);
		expect(await playerHas(`${tracker} [data-action=reveal]`), "the GM's reveal").toBe(false);
		expect(await playerHas(`${tracker} .spycraft-conflict__drawer`), "the GC's drawer").toBe(false);
		expect(await playerHas(`${tracker} .spycraft-conflict__rail`), "the player's rail").toBe(true);
		expect(await playerHas(`${tracker} [data-action=gcControls]`), "the GC's way to the controls").toBe(false);
		expect(await playerHas(`${tracker} [data-path]`), "the GC's setup fields").toBe(false);
		expect(await playerHas(`${tracker} .spycraft-strategy-card--back[data-side=b]`), "the other side face down").toBe(true);

		stage("the player's pick");
		await playerClick(`${tracker} [data-action=pick][data-side=a][data-strategy=goGoGo]`);
		const picked = await until((conflict) => conflict.picked.a, "the player's pick to reach the GM");
		// The world only knows a pick was made; the GM's client holds which.
		expect(picked.strategies.a).toBe("");
		expect(setting("conflictPicks")[id]?.a?.strategy, "the pick on the GM's client").toBe("goGoGo");
		// The player's own client remembers which card they picked, and only that.
		await waitFor(() => playerHas(`${tracker} .spycraft-strategy-card--picked[data-strategy=goGoGo]`), { message: "the player's pick marked" });
		// Conflicts are in the world store (module/world-store.js), which the player's client reads through settings.js.
		const seen = await asPlayer(async ({ id: conflictId, system }) => ({
			strategy: (await import(foundry.utils.getRoute(`systems/${system}/module/settings.js`))).getSetting("conflicts")[conflictId]?.strategies.a,
			picks: game.settings.get(system, "conflictPicks")[conflictId] ?? null
		}), { id, system: SYSTEM_ID });
		expect(seen).toEqual({ strategy: "", picks: { a: { round: picked.round, strategy: "goGoGo", pick: picked.picked.a } } });

		stage("the GC picks again for the player's side");
		await conflictAction("pick", { id, side: "a", strategy: "goGoGo" });
		await until((conflict) => conflict.picked.a && conflict.picked.a !== picked.picked.a, "the GC's pick");
		// The player's client no longer knows the side's pick, so it marks no card.
		await waitFor(async () => !(await playerHas(`${tracker} .spycraft-strategy-card--picked`)), { message: "the player's mark cleared" });

		stage("what the player may not do");
		const refused = await asPlayer(async (conflictId) => {
			const { conflictAction } = await import(`/systems/${game.system.id}/module/actions/conflict.js`);
			return {
				otherSide: await conflictAction("pick", { id: conflictId, side: "b", strategy: "buyTime" }),
				reveal: await conflictAction("reveal", { id: conflictId })
			};
		}, id);
		expect(refused.otherSide?.warning).toBe("spycraft.conflict.notYourSide");
		expect(refused.reveal?.warning).toBe("spycraft.conflict.gmOnly");
		const { warnings } = await playerLog();
		expect(warnings).toContain(loc("spycraft.conflict.notYourSide"));
		expect(warnings).toContain(loc("spycraft.conflict.gmOnly"));
		expect(getConflict(id).picked.b, "side b untouched").toBe(false);

		stage("the GM's pick and reveal");
		await ConflictTracker.show(id);
		const app = await waitFor(() => {
			const found = foundry.applications.instances.get(TRACKER_ID);
			return found?.rendered && found.selected === id ? found : null;
		}, { message: "the GM's tracker" });
		const pick = await waitFor(() => app.element.querySelector("[data-action=pick][data-side=b][data-strategy=buyTime]"), { message: "the GM's pick for side b" });
		pick.click();
		await until((conflict) => conflict.picked.b, "the GM's pick");
		await waitFor(() => app.element.querySelector("[data-action=reveal]:not([disabled])"), { message: "the reveal button" }).then((button) => button.click());
		const revealed = await until((conflict) => conflict.step === "roll", "the reveal");
		expect(revealed.strategies).toEqual({ a: "goGoGo", b: "buyTime" });

		stage("the player's roll");
		await waitFor(() => playerHas(`${tracker} .spycraft-conflict__faceoff .spycraft-strategy-card[data-strategy=buyTime]`), { message: "the other side's card face up" });
		const before = game.messages.size;
		await playerClick(`${tracker} [data-action=roll][data-side=a]`);
		await waitFor(() => readRoll(getConflict(id), "a"), { message: "the player's roll on the GM's client" });
		const linked = messagesSince(before).find((message) => cardState(message)?.conflict?.id === id);
		expect(linked?.author?.id, "the player rolled it").toBe(PLAYER_ID);
		expect(linked.speaker.actor).toBe(agent.id);

		stage("the GM's roll and resolution");
		await waitFor(() => app.element.querySelector("[data-action=roll][data-side=b]"), { message: "the flat side's roll" }).then((button) => button.click());
		await waitFor(() => readRoll(getConflict(id), "b"), { message: "the flat side's roll" });
		await waitFor(() => app.element.querySelector("[data-action=resolve]"), { message: "the resolve button" }).then((button) => button.click());
		const resolved = await until((conflict) => conflict.step === "advantages", "the round to resolve");
		expect(resolved.outcome.winner).toBe("a");

		stage("the player's Advantages");
		await waitFor(() => playerHas(`${tracker} .spycraft-conflict__picker [data-action=applyAdvantages]`), { message: "the player's Advantage picker" });
		// Every Advantage earned goes on the Lead, so applying asks nothing on the player's page (M160).
		const earned = resolved.outcome.advantages;
		const applied = await asPlayer(({ selector, count }) => {
			const picker = document.querySelector(`${selector} .spycraft-conflict__picker`);
			const input = picker.querySelector("input[name=lead]");
			if (!input) return false;
			input.value = String(count);
			input.dispatchEvent(new Event("input", { bubbles: true }));
			picker.querySelector("[data-action=applyAdvantages]").click();
			return true;
		}, { selector: tracker, count: earned });
		expect(applied, "the Lead Advantage offered").toBe(true);
		const after = await until((conflict) => conflict.step !== "advantages", "the Advantages to apply");
		expect(after.applied?.choices).toEqual({ lead: earned });
		// Lead taken n times moves 1, and 1 more for every 2 beyond the first (p369), within 0–10.
		expect(after.lead, "the Predator drives the Lead down").toBe(Math.max(0, resolved.lead - (1 + Math.floor((earned - 1) / 2))));
		// The Stragglers' −100 earns the Predator so many that the Lead reaches 0, which ends the chase (p369). A step that
		// ends a conflict isn't kept for Undo (M162): the GC takes back a player's step that doesn't, as the Stress test
		// below shows (F-053).
		expect(after.lead, "the Lead at 0").toBe(0);
		await until((conflict) => conflict.status === "ended", "the chase over");
		// The resolve's Undo goes too, once the GC's client has run the step.
		await waitFor(() => undoFor(id).entry === null, { message: "no Undo across the ending" });
	});

	// F-054: on a side two players share, the leader's player rolls its check; the other helps or sits out (p93).
	playerTest("a teammate on the side has no Roll for the leader's check (F-054)", async () => {
		const helper = await playerAgent();
		// The leader is the GC's here, standing for another player's agent.
		const leader = await makeActor("agent", { name: "Smoke leader" });
		const answer = await game.system.api.startConflict({
			type: "interrogation", name: "Smoke shared side", sides: { a: { actors: [leader.uuid, helper.uuid] }, b: { actors: [], bonus: 0, label: "Smoke suspect" } }
		});
		const id = answer.id;
		const until = (predicate, message) => waitFor(() => {
			const conflict = getConflict(id);
			return conflict && predicate(conflict) ? conflict : null;
		}, { message });
		expect(getConflict(id).sides.a.roller, "the leader rolls for the side").toBe(leader.uuid);
		for (const side of ["a", "b"]) await conflictAction("pick", { id, side, strategy: "waitingGame" });
		await until((conflict) => conflict.picked.a && conflict.picked.b, "both picks");
		await conflictAction("reveal", { id });
		await until((conflict) => conflict.step === "roll", "the reveal");
		const tracker = `#${TRACKER_ID}`;
		await waitFor(() => playerHas(`${tracker} .spycraft-conflict__rail`), { message: "the player's tracker" });
		await pause(300);
		expect(await playerHas(`${tracker} [data-action=roll][data-side=a]`), "no Roll for the leader's check on the teammate's page").toBe(false);
		// Pressed anyway (an old window, a macro), it's refused and rolls nothing.
		const before = game.messages.size;
		const refused = await asPlayer(async ({ id: conflictId }) => {
			const { getConflict: read, rollForSide: roll } = await import(`/systems/${game.system.id}/module/actions/conflict.js`);
			await roll(read(conflictId), "a");
			return window.smokeQueries?.warnings?.at(-1) ?? "";
		}, { id });
		await pause(500);
		expect(game.messages.size, "no card rolled").toBe(before);
		expect(readRoll(getConflict(id), "a"), "no roll for the side").toBeFalsy();
		expect(refused).toBe(loc("spycraft.conflict.notYourLeader", { name: leader.name }));
		await conflictAction("delete", { id });
	});

	// F-055: players on one side see the card a teammate picked, by name, and are asked before picking over it. The GC
	// stands in for the teammate here: the suite has one player.
	playerTest("a side's players see the teammate's pick and are asked before changing it (F-055)", async () => {
		const agent = await playerAgent();
		const partner = await makeActor("agent", { name: "Smoke partner" });
		const answer = await game.system.api.startConflict({
			type: "interrogation", name: "Smoke agreed pick", sides: { a: { actors: [partner.uuid, agent.uuid] }, b: { actors: [], bonus: 0, label: "Smoke suspect" } }
		});
		const id = answer.id;
		const tracker = `#${TRACKER_ID}`;
		await waitFor(() => playerHas(`${tracker} [data-action=pick][data-side=a][data-strategy=goad]`), { message: "the player's hand" });
		await conflictAction("pick", { id, side: "a", strategy: "waitingGame" });
		const picked = `${tracker} .spycraft-strategy-card--picked[data-strategy=waitingGame]`;
		await waitFor(() => playerHas(picked), { message: "the teammate's pick on the player's page" });
		const ribbon = await asPlayer((css) => document.querySelector(`${css} .spycraft-strategy-card__ribbon`)?.textContent.trim() ?? "", picked);
		expect(ribbon, "whose pick it is").toBe(loc("spycraft.conflict.table.pickedBy", { user: game.user.name }));

		// The player picks Goad over it, and is asked first.
		await playerAnswers({ action: "yes" });
		await playerClick(`${tracker} [data-action=pick][data-side=a][data-strategy=goad]`);
		await waitFor(() => (setting("conflictPicks")[id]?.a?.strategy === "goad" ? true : null), { message: "the player's pick on the GC's client" });
		const { dialogs } = await playerLog();
		expect(dialogs.at(-1)?.title, "asked before changing it").toBe(loc("spycraft.conflict.table.replacePickTitle"));
		expect(getConflict(id).pickedBy.a).toBe(PLAYER_ID);
		await conflictAction("delete", { id });
	});

	// F-053: a player's Stress Advantages leave the GC an Undo, as their Lead Advantages do.
	playerTest("the GC can undo a player's Stress Advantages (F-053)", async () => {
		await setSetting("conflictAutoAdvance", false);
		const agent = await playerAgent();
		// Special, so the stress lands on its track: a standard NPC makes a Damage save against it instead (p334).
		const prisoner = await makeActor("npc", { name: "Smoke prisoner", system: { category: "special" } });
		const answer = await game.system.api.startConflict({
			type: "interrogation", name: "Smoke stress undo", sides: { a: { actors: [agent.uuid] }, b: { actors: [prisoner.uuid] } }
		});
		const id = answer.id;
		const until = (predicate, message) => waitFor(() => {
			const conflict = getConflict(id);
			return conflict && predicate(conflict) ? conflict : null;
		}, { message });
		for (const side of ["a", "b"]) await conflictAction("pick", { id, side, strategy: "waitingGame" });
		await until((conflict) => conflict.picked.a && conflict.picked.b, "both picks");
		await conflictAction("reveal", { id });
		await until((conflict) => conflict.step === "roll", "the reveal");
		const all = foundry.utils.deepClone(setting("conflicts"));
		all[id] = { ...all[id], step: "advantages", outcome: { winner: "a", margin: 4, advantages: 2, shift: 0, ruined: [] } };
		await setSetting("conflicts", all);
		await until((conflict) => conflict.step === "advantages", "the Advantages step");
		const before = prisoner.system.stress ?? 0;
		// The player applies them from their own client, as Riley did.
		await asPlayer(async ({ id: conflictId }) => {
			const { conflictAction: act } = await import(`/systems/${game.system.id}/module/actions/conflict.js`);
			await act("advantages", { id: conflictId, choices: { stress: 2 } });
			return true;
		}, { id });
		await until((conflict) => conflict.step !== "advantages", "the player's Advantages");
		await waitFor(() => (prisoner.system.stress ?? 0) > before || prisoner.statuses.size, { message: "the stress on the prisoner" });
		await waitFor(() => undoFor(id).refusal === "" || null, { message: "the GC's Undo" });
		const app = await (async () => {
			await ConflictTracker.show(id);
			return waitFor(() => {
				const open = foundry.applications.instances.get(TRACKER_ID);
				return open?.rendered && open.selected === id && open.element?.querySelector("[data-action=undo]") ? open : null;
			}, { message: "the board's Undo" });
		})();
		expect(app.element.querySelector("[data-action=undo]")).toBeTruthy();
		await conflictAction("delete", { id });
	});

	playerTest("the player boosts a check the GM rolled for their agent, and one of their own", async () => {
		const agent = await playerAgent();
		stage("the GM's roll");
		let before = game.messages.size;
		await game.system.api.rollSkillCheck(agent, "athletics", { check: "", dc: 10 });
		const gmCard = await newMessage(before, (message) => cardState(message)?.actor === agent.uuid, "the GM's card");
		expect(gmCard.author.id).not.toBe(PLAYER_ID);

		stage("the player's boost of the GM's card");
		// The player may boost and activate threats, not set the DC.
		await waitFor(() => playerHas(card(gmCard, "[data-check-action=boost]")), { message: "the boost button on the player's page" });
		// Asked once the card has reached the player's page.
		expect(await asPlayer((id) => game.messages.get(id).isOwner, gmCard.id), "the player doesn't own the GM's card").toBe(false);
		expect(await playerHas(card(gmCard, "[data-check-action=dc]")), "the GM's DC button").toBe(false);
		const result = cardOutcome(cardState(gmCard)).result;
		await playerClick(card(gmCard, "[data-check-action=boost]"));
		await waitFor(() => cardState(game.messages.get(gmCard.id)).boosts.length === 1, { message: "the boost on the GM's copy" });
		expect(cardOutcome(cardState(game.messages.get(gmCard.id))).result).toBeGreaterThan(result);
		expect(agent.system.actionDice.value, "the player's die spent").toBe(5);

		stage("the player's own card");
		before = game.messages.size;
		await asPlayer(async (id) => {
			const { rollSkillCheck } = await import(`/systems/${game.system.id}/module/actions/check.js`);
			await rollSkillCheck(game.actors.get(id), "athletics", { check: "", dc: 10 });
		}, agent.id);
		const own = await newMessage(before, (message) => cardState(message)?.actor === agent.uuid, "the player's card");
		expect(own.author.id).toBe(PLAYER_ID);
		await playerClick(card(own, "[data-check-action=boost]"));
		await waitFor(() => cardState(game.messages.get(own.id)).boosts.length === 1, { message: "the player's boost of their own card" });
		expect(agent.system.actionDice.value).toBe(4);

		stage("the player activates the threat on the GM's natural 20");
		before = game.messages.size;
		await withDice(everyDie(20), () => game.system.api.rollSkillCheck(agent, "athletics", { check: "", dc: 10 }));
		const threat = await newMessage(before, (message) => cardState(message)?.actor === agent.uuid, "the GM's natural 20");
		expect(cardOutcome(cardState(threat)).canActivateThreat, "a threat to activate").toBe(true);
		await playerClick(card(threat, "[data-check-action=threat]"));
		await waitFor(() => cardState(game.messages.get(threat.id)).threatDice > 0, { message: "the threat on the GM's copy" });
		expect(cardOutcome(cardState(game.messages.get(threat.id))).critical, "a critical success").toBe(true);
		expect(agent.system.actionDice.value, "paid from the player's agent").toBe(4 - cardState(game.messages.get(threat.id)).threatDice);
	});

	playerTest("the player's agent activates another agent's error, and the player can't change a card that isn't theirs", async () => {
		const mine = await playerAgent();
		const other = await makeActor("agent", { system: { actionDice: { value: 3 } } });
		await playerUser().update({ character: mine.id });
		stage("the GM rolls a natural 1 for an agent the player doesn't own");
		const before = game.messages.size;
		await withDice(everyDie(1), () => game.system.api.rollSkillCheck(other, "athletics", { check: "", dc: 15 }));
		const message = await newMessage(before, (entry) => cardState(entry)?.actor === other.uuid, "the other agent's card");
		expect(cardOutcome(cardState(message)).canActivateError, "an error to activate").toBe(true);

		stage("the player's view of the card");
		await waitFor(() => playerHas(card(message, "[data-check-action=error]")), { message: "the error button on the player's page" });
		expect(await playerHas(card(message, "[data-check-action=boost]")), "a boost on someone else's roll").toBe(false);

		stage("asking for what the card doesn't allow them");
		const refused = await asPlayer(async ({ id, system }) => {
			const gm = game.users.activeGM;
			return {
				boost: await gm.query(`${system}.changeCheck`, { messageId: id, change: { type: "boost", total: 6 } }),
				dc: await gm.query(`${system}.changeCheck`, { messageId: id, change: { type: "dc", dc: 2 } })
			};
		}, { id: message.id, system: SYSTEM_ID });
		expect(refused).toEqual({ boost: false, dc: false });
		expect(cardState(game.messages.get(message.id)).boosts).toHaveLength(0);
		expect(cardState(game.messages.get(message.id)).dc).toBe(15);

		stage("the player's error");
		await playerClick(card(message, "[data-check-action=error]"));
		await waitFor(() => cardState(game.messages.get(message.id)).errorDice === 1, { message: "the error on the GM's copy" });
		// The GM's client names who activated it, whatever the player sent.
		expect(cardState(game.messages.get(message.id)).errorBy).toBe(mine.name);
		expect(mine.system.actionDice.value, "paid from the player's agent").toBe(5);
		expect(other.system.actionDice.value, "not from the roller").toBe(3);
	});

	playerTest("the player presses, delays, readies and regroups, and ending the last turn has the GM end the round", async () => {
		const { agent, agentToken, npcToken } = await battlefield();
		const combat = await fight([agentToken, npcToken], [40, 30]);
		await combat.startCombat();
		const combatant = combat.combatants.find((entry) => entry.tokenId === agentToken.id);
		const npcCombatant = combat.combatants.find((entry) => entry.tokenId === npcToken.id);
		expect(combat.combatant.id, "the agent goes first").toBe(combatant.id);

		stage("the player's Fluid Initiative window");
		await asPlayer(() => ui.combat.render({ force: true }).then(() => true));
		await playerClick(`#combat [data-combatant-id="${combatant.id}"] [data-action=spycraftFluid]`);
		// The bolt is only on the player's own combatant.
		expect(await playerHas(`#combat [data-combatant-id="${npcCombatant.id}"] [data-action=spycraftFluid]`), "a bolt for the NPC").toBe(false);
		const fluid = `#${SYSTEM_ID}-fluid-${combatant.id}`;
		await waitFor(() => playerHas(`${fluid} [data-action=press]`), { message: "the player's Fluid Initiative window" });

		stage("Press");
		await playerClick(`${fluid} [data-action=press]`);
		await waitFor(() => combatant.initiative === 20 && combatant.system.pressed, { message: "Press to reach the GM" });
		// Pressing hands the turn on to whoever now stands where the agent stood.
		expect(combat.combatant.id, "the NPC's turn").toBe(npcCombatant.id);
		// Press's own note says where the count went, so it brings no notice.
		expect((await playerLog()).infos.includes(loc("spycraft.combat.noticeMoved", { name: combatant.name, from: 40, to: 20 })), "a notice for Press").toBe(false);

		stage("Delay out of turn");
		await playerFillClick(fluid, { delayTo: 18 }, "[data-action=delay]");
		await waitFor(async () => (await playerLog()).warnings.includes(loc("spycraft.combat.notYourTurn", { name: combatant.name })), {
			message: "the player told it isn't their turn"
		});
		expect(combatant.initiative, "the count unmoved").toBe(20);
		await combat.nextTurn();
		await waitFor(() => combat.combatant?.id === combatant.id, { message: "the agent's turn, last in the round" });

		stage("Delay, Ready and Regroup");
		await playerFillClick(fluid, { delayTo: 18 }, "[data-action=delay]");
		await waitFor(() => combatant.initiative === 18 && combatant.system.delayed === 2, { message: "Delay to reach the GM" });
		expect(combat.combatant?.id, "still the agent's turn").toBe(combatant.id);
		// Regroup first: it takes the whole round, so it needs nothing spent yet.
		await playerClick(`${fluid} [data-action=regroup]`);
		const gain = 5 + Math.max(0, agent.system.attributes.int.mod);
		await waitFor(() => combatant.system.pendingEntries.some((entry) => entry.event === "regroup" && entry.value === gain), { message: "Regroup to be pending" });
		// The player is told about each change to their count (module/actions/initiative-notices.js).
		const told = (text, message) => waitFor(async () => (await playerLog()).infos.includes(text), { message });
		await told(loc("spycraft.combat.noticeMoved", { name: combatant.name, from: 20, to: 18 }), "the player told of the Delay");
		await told(loc("spycraft.combat.noticeGained", { name: combatant.name, list: `${loc("spycraft.combat.events.regroup")} +${gain}` }), "the player told of Regroup's gain");
		// A Ready action, then its trigger, which comes on the agent's own count, 18 (p361).
		await playerClick(`${fluid} [data-action=ready]`);
		await waitFor(() => combatant.system.readyRound === 1, { message: "Ready to reach the GM" });
		await playerClick(`${fluid} [data-action=trigger]`);
		await waitFor(() => combatant.system.readyAt === 18 && combatant.system.readyRound === null, { message: "the trigger to reach the GM" });

		stage("the player ends the round");
		const before = game.messages.size;
		await asPlayer((id) => game.combats.get(id).nextTurn().then(() => true), combat.id);
		await waitFor(() => combat.round === 2, { message: "round 2" });
		// The new round starts from the Ready trigger's count, plus Regroup (p361).
		await waitFor(() => combatant.initiative === 18 + gain, { message: "the new count from the GM's end of the round" });
		expect(combatant.system.pressed, "Press is spent only for a round").toBe(false);
		expect(combatant.system.delayed).toBe(0);
		expect(combatant.system.readyAt).toBe(null);
		expect(combatant.system.pendingEntries).toHaveLength(0);
		expect(messagesSince(before).some((message) => message.content.includes(loc("spycraft.combat.roundEnds", { round: 1 }))), "the GM's summary").toBe(true);
		// The player gets their own line, as a notice and a whisper.
		// It names what moved the count: Regroup's gain (F-125).
		const notes = loc("spycraft.combat.roundSources", { list: fluidList([{ event: "regroup", value: gain }]) });
		const ownLine = loc("spycraft.combat.roundOwnLine", { name: combatant.name, from: 18, to: 18 + gain, change: `+${gain}`, notes, round: 1 }).trim();
		await told(ownLine, "the player told of their new count");
		const whisper = await waitFor(() => messagesSince(before).find((message) => message.content.includes(ownLine)), { message: "the player's whisper" });
		expect(whisper.whisper, "whispered to the player").toEqual([PLAYER_ID]);
		// The GM's chat leaves it out, since the summary says it already (F-043); the player's shows it.
		await waitFor(() => ui.chat.element?.querySelector(`[data-message-id="${whisper.id}"]`), { message: "the whisper drawn in the GM's chat" });
		expect(ui.chat.element.querySelector(`[data-message-id="${whisper.id}"]`).hidden, "hidden from the GM").toBe(true);
		const shown = await asPlayer((id) => {
			const row = ui.chat.element?.querySelector(`[data-message-id="${id}"]`);
			return row ? !row.hidden : null;
		}, whisper.id);
		expect(shown, "shown to the player").toBe(true);
		await waitFor(() => asPlayer((id) => game.combats.get(id).round, combat.id).then((round) => round === 2), { message: "the player's copy in round 2" });
	});

	playerTest("the player's Initiative count follows their boosts, on their own card and on the GM's", async () => {
		const { agent, agentToken, npcToken } = await battlefield();
		const combat = await fight([agentToken, npcToken]);
		const combatant = combat.combatants.find((entry) => entry.tokenId === agentToken.id);
		const initiativeCard = (count) => newMessage(count, (message) => cardState(message)?.initiative?.combatant === combatant.id, "the agent's Initiative card");
		const follows = (message) => {
			const state = cardState(game.messages.get(message.id));
			return state.boosts.length === 1 && combatant.initiative === cardOutcome(state).result;
		};

		stage("the player's own roll");
		let before = game.messages.size;
		await asPlayer(({ combat: id, combatant: who }) => game.combats.get(id).rollInitiative([who]).then(() => true), { combat: combat.id, combatant: combatant.id });
		const own = await initiativeCard(before);
		expect(own.author.id).toBe(PLAYER_ID);
		await waitFor(() => combatant.initiative === cardOutcome(cardState(own)).result, { message: "the player's count" });
		await playerClick(card(own, "[data-check-action=boost]"));
		await waitFor(() => follows(own), { message: "the count to follow the player's boost of their own card" });

		stage("the GM's roll for the agent");
		before = game.messages.size;
		await combat.rollInitiative([combatant.id]);
		const gmCard = await initiativeCard(before);
		expect(gmCard.author.id).not.toBe(PLAYER_ID);
		await waitFor(() => combatant.initiative === cardOutcome(cardState(gmCard)).result, { message: "the GM's count" });
		await playerClick(card(gmCard, "[data-check-action=boost]"));
		await waitFor(() => follows(gmCard), { message: "the count to follow the player's boost of the GM's card" });
		expect(agent.system.actionDice.value, "a die for each boost").toBe(4);
	});

	playerTest("the player can't end the round on someone else's turn", async () => {
		const { agentToken, npcToken } = await battlefield();
		const combat = await fight([agentToken, npcToken], [10, 30]);
		await combat.startCombat();
		expect(combat.combatant.tokenId, "the NPC's turn").toBe(npcToken.id);
		// The player's nextRound resolves once the GM's client has answered, and warns of a refusal before it does
		// (module/documents/combat.js): a refused round changes nothing.
		await asPlayer((id) => game.combats.get(id).nextRound().then(() => true), combat.id);
		const { warnings } = await playerLog();
		expect(warnings, "the player is told").toContain(loc("spycraft.combat.notYourRound"));
		expect(combat.round, "still round 1").toBe(1);
		expect(combat.combatant.tokenId, "still the NPC's turn").toBe(npcToken.id);
	});

	playerTest("the player spends a Refresh the GM's client offered, and only once (p361)", async () => {
		const { agent, agentToken, npcToken } = await battlefield();
		await agent.update({ "system.vitality.damage": 10 });
		const combat = await fight([agentToken, npcToken], [40, 30]);
		await combat.startCombat();
		const combatant = combat.combatants.find((entry) => entry.tokenId === agentToken.id);
		await waitFor(() => !agent.statuses.has("flatFooted"), { message: "the agent's turn to end flat-footed" });
		await refreshCombatant(combatant);
		await waitFor(() => combatant.system.refreshRound === 1, { message: "the Refresh" });

		stage("the next round's card, posted by the GM");
		const before = game.messages.size;
		await combat.nextRound();
		const offer = await newMessage(before, (message) => flagOf(message, "refresh"), "the Refresh card");
		expect(offer.author.id).not.toBe(PLAYER_ID);
		const dice = agent.system.actionDice.value;

		stage("the player spends it");
		await playerClick(card(offer, "[data-refresh-action=vitality]"));
		await waitFor(() => flagOf(game.messages.get(offer.id), "refresh")?.used === true, { message: "the GM to mark the card used" });
		await waitFor(() => agent.system.vitality.damage < 10, { message: "the vitality to heal" });
		expect(agent.system.actionDice.value, "one die").toBe(dice - 1);
		const healed = agent.system.vitality.damage;
		await waitFor(async () => !(await playerHas(card(offer, "[data-refresh-action]"))), { message: "the card's buttons to go" });
		// Asked as the system asks (askerData): Foundry 13 names no asker, so the sender's id goes in the data.
		const again = await asPlayer(({ id, system }) => game.users.activeGM.query(`${system}.refresh`, { messageId: id, userId: game.user.id }), { id: offer.id, system: SYSTEM_ID });
		expect(again, "a second claim").toBe(false);
		expect(agent.system.vitality.damage, "no second heal").toBe(healed);
	});

	playerTest("the player starts a grapple and rolls their half, and the GM rolls the NPC's and resolves it", async () => {
		const { agent, npc, npcToken } = await battlefield("Thug");
		expect(await playerTargets(npcToken)).toBe(1);
		const before = game.messages.size;
		await playerAttack(agent, null, { action: "grapple", distance: 5 });
		const contest = await newMessage(before, (message) => flagOf(message, "contest")?.kind === "grapple", "the grapple card");
		expect(contest.author.id, "the player posted it").toBe(PLAYER_ID);
		stage("the player's roll");
		await playerClick(card(contest, "[data-contest-action=roll][data-side=a]"));
		// The player rolls only their own side, and resolving is the GM's.
		expect(await playerHas(card(contest, "[data-contest-action=roll][data-side=b]")), "a roll for the NPC").toBe(false);
		await waitFor(() => messagesSince(before).some((message) => cardState(message)?.contest?.message === contest.id && message.author?.id === PLAYER_ID),
			{ message: "the player's grapple check" });
		stage("the GM's roll");
		await clickCard(contest, "[data-contest-action=roll][data-side=b]");
		await waitFor(() => messagesSince(before).filter((message) => cardState(message)?.contest?.message === contest.id).length === 2, { message: "both grapple checks" });
		expect(await playerHas(card(contest, "[data-contest-action=resolve]")), "the GM's Resolve on the player's page").toBe(false);
		await clickCard(contest, "[data-contest-action=resolve]");
		await waitFor(() => flagOf(game.messages.get(contest.id), "contest").over, { message: "the grapple to resolve" });
		const held = npc.statuses.has("held");
		const pushed = agent.statuses.has("flatFooted") || agent.statuses.has("sprawled");
		expect(held || pushed, "the Thug held, or the agent pushed back").toBe(true);
		await waitFor(() => playerSees(contest.uuid, `flags.${SYSTEM_ID}.contest.over`), { message: "the player's copy to show it over" });
	});

	playerTest("the winner's player chooses their grapple benefit on their own page (p359–360; F-032)", async () => {
		const { npc, agentToken, npcToken } = await battlefield("Thug");
		const contestOf = async () => {
			const count = game.messages.size;
			await startGrapple(agentToken.actor, { target: { token: npcToken, actor: npc }, weapon: null, distance: 5 });
			return newMessage(count, (message) => flagOf(message, "contest")?.kind === "grapple", "the grapple card");
		};
		const rollSide = (contest, side, face) => withDice(everyDie(face), async () => {
			const count = game.messages.size;
			await clickCard(contest, `[data-contest-action=roll][data-side=${side}]`);
			await newMessage(count, (message) => cardState(message)?.contest?.message === contest.id && cardState(message).contest.side === side, `side ${side}'s check`);
		});
		stage("the hold");
		const start = await contestOf();
		await rollSide(start, "a", 20);
		await rollSide(start, "b", 1);
		await clickCard(start, "[data-contest-action=resolve]");
		await waitFor(() => npc.statuses.has("held"), { message: "the hold" });
		stage("the benefit");
		const contest = await contestOf();
		expect(flagOf(contest, "contest").phase).toBe("hold");
		await rollSide(contest, "a", 20);
		await rollSide(contest, "b", 1);
		await playerAnswers({ values: { choice: "pin" } });
		const asked = dialogLog.length;
		await clickCard(contest, "[data-contest-action=resolve]");
		await waitFor(() => npc.statuses.has("pinned"), { message: "pinned, as the player chose" });
		const { dialogs } = await playerLog();
		const benefit = (name) => loc("spycraft.grapple.chooseBenefit", { name, count: 1, of: 1 });
		expect(dialogs.some((entry) => [agentToken.name, agentToken.actor.name].map(benefit).includes(entry.title)), JSON.stringify(dialogs)).toBe(true);
		expect(dialogLog.slice(asked).some((entry) => [agentToken.name, agentToken.actor.name].map(benefit).includes(entry.title)), "nothing asked on the GC's page").toBe(false);
	});

	playerTest("the GM's attack offers the player a stand off, which they take, then surrender from the card", async () => {
		const { agent, npc, agentToken } = await battlefield("Hitman");
		agentToken.setTarget(true, { releaseOthers: true });
		// The Reflex save succeeds; the stand off's dialog is answered yes.
		await playerDice(20);
		await playerAnswers({ action: "yes" });
		const before = game.messages.size;
		fillNext({});
		stage("the Hitman's attack");
		const result = await rollAttack(npc, { weapon: null });
		expect(result ?? null, "the attack is cancelled").toBe(null);
		const { dialogs } = await playerLog();
		expect(dialogs[0]?.answered, "the player accepted").toBe("yes");
		const save = messagesSince(before).find((message) => cardState(message)?.save?.key === "reflex");
		expect(save?.author?.id, "the player rolled the save").toBe(PLAYER_ID);
		expect(cardOutcome(cardState(save)).success).toBe(true);
		expect(agent.system.actionDice.value, "the stand off's die").toBe(5);
		const contest = await newMessage(before, (message) => flagOf(message, "contest")?.kind === "standOff", "the stand off card");
		expect(flagOf(contest, "contest").sides[1].members[0].uuid).toBe(agent.uuid);
		expect(messagesSince(before).some((message) => cardState(message)?.attack), "no attack card").toBe(false);
		await waitFor(() => agent.statuses.has("vulnerable") && npc.statuses.has("vulnerable"), { message: "both vulnerable" });

		stage("the GM's part, refused");
		expect(await playerHas(card(contest, "[data-contest-action=\"kind:round\"]")), "the GM's round button").toBe(false);
		// Asked as the system asks (askerData): Foundry 13 names no asker, so the sender's id goes in the data.
		const round = await asPlayer(({ id, system }) => game.users.activeGM.query(`${system}.contest`, { messageId: id, action: "round", data: {}, userId: game.user.id }), {
			id: contest.id, system: SYSTEM_ID
		});
		expect(round, "a player starting the round").toBe(false);

		stage("a round of Resolve checks");
		await clickCard(contest, "[data-contest-action=\"kind:round\"]");
		await waitFor(() => flagOf(game.messages.get(contest.id), "contest").waiting === false, { message: "the round to start" });
		await playerClick(card(contest, "[data-contest-action=roll][data-side=b]"));
		expect(await playerHas(card(contest, "[data-contest-action=roll][data-side=a]")), "a roll for the Hitman on the player's page").toBe(false);
		await clickCard(contest, "[data-contest-action=roll][data-side=a]");
		const checks = await waitFor(() => {
			const found = messagesSince(before).filter((message) => cardState(message)?.contest?.message === contest.id);
			return found.length === 2 ? found : null;
		}, { message: "both Resolve checks" });
		expect(checks.find((message) => cardState(message).contest.side === "b")?.author?.id, "the player's check").toBe(PLAYER_ID);
		const lines = flagOf(game.messages.get(contest.id), "contest").lines.length;
		await clickCard(contest, "[data-contest-action=resolve]");
		await waitFor(() => flagOf(game.messages.get(contest.id), "contest").waiting === true, { message: "the round to resolve" });
		const resolved = flagOf(game.messages.get(contest.id), "contest");
		expect(resolved.over, "the stand off goes on").toBe(false);
		expect(resolved.lines.length, "the round's result on the card").toBeGreaterThan(lines);

		stage("the player surrenders");
		await playerClick(card(contest, `[data-contest-action="kind:surrender"][data-uuid="${agent.uuid}"]`));
		await waitFor(() => flagOf(game.messages.get(contest.id), "contest").over, { message: "the stand off to end" });
		expect(flagOf(game.messages.get(contest.id), "contest").lines.join(" ")).toContain(loc("spycraft.standOff.surrendered", { name: agentToken.name }));
		await waitFor(() => !agent.statuses.has("vulnerable"), { message: "the agent no longer vulnerable" });
	});

	playerTest("the player's attack offers the GM's special NPC a stand off", async () => {
		await setSetting("gcActionDice", 3);
		const { agent, npc, npcToken, pistol } = await battlefield("Hitman");
		expect(await playerTargets(npcToken)).toBe(1);
		answerDialog(() => "yes");
		const before = game.messages.size;
		// The GM's client rolls the Hitman's save while the player's attack waits on it.
		const result = await withDice(everyDie(20), () => playerAttack(agent, pistol, {}));
		expect(result, "the player's attack is cancelled").toBe(null);
		expect(dialogLog.some((entry) => entry.answered === "yes"), "the GM accepted").toBe(true);
		const contest = await newMessage(before, (message) => flagOf(message, "contest")?.kind === "standOff", "the stand off card");
		expect(contest.author.id, "posted from the player's attack").toBe(PLAYER_ID);
		expect(flagOf(contest, "contest").sides[1].members[0].uuid).toBe(npc.uuid);
		expect(setting("gcActionDice"), "the GC's die spent").toBe(2);
		await waitFor(() => agent.statuses.has("vulnerable"), { message: "the agent vulnerable" });
	});

	playerTest("the player turns the stand off down, and the GM's attack goes ahead", async () => {
		const { agent, npc, agentToken } = await battlefield("Hitman");
		agentToken.setTarget(true, { releaseOthers: true });
		await playerAnswers({ action: "no" });
		const before = game.messages.size;
		fillNext({});
		const result = await rollAttack(npc, { weapon: null });
		expect(cardState(result)?.attack, "the attack card").toBeTruthy();
		expect(cardState(result).attack.target?.uuid).toBe(agent.uuid);
		expect((await playerLog()).dialogs[0]?.answered, "the player declined").toBe("no");
		expect(agent.system.actionDice.value, "no die spent").toBe(6);
		expect(messagesSince(before).some((message) => flagOf(message, "contest")), "no stand off").toBe(false);
	});

	playerTest("an unconscious agent's player isn't asked for a stand off, and the attack goes straight on (p340, p363; F-034)", async () => {
		const { agent, npc, agentToken } = await battlefield("Hitman");
		await addStatus(agent, "unconscious");
		await waitFor(() => agent.system.conditionEffects?.noActions, { message: "unable to act" });
		agentToken.setTarget(true, { releaseOthers: true });
		const before = game.messages.size;
		fillNext({});
		const result = await rollAttack(npc, { weapon: null });
		expect(cardState(result)?.attack, "the attack card").toBeTruthy();
		expect((await playerLog()).dialogs, "nothing asked of the player").toEqual([]);
		expect(messagesSince(before).some((message) => flagOf(message, "contest")), "no stand off").toBe(false);
	});

	playerTest("the player's attack past the weapon's maximum range is refused (p349; F-039)", async () => {
		const { agent, npcToken } = await battlefield("Thug");
		const [knife] = await giveItems(agent, "weapons", "Knife, throwing");
		// 15 ft. × 4, and one more increment for the agent's Str 12 (+1, p227): 75 ft. at most. The Thug stands 90 ft. off.
		expect(agent.system.attributes.str.mod, "Str's +1").toBe(1);
		await npcToken.document.update({ x: 2300 });
		await waitFor(() => asPlayer((id) => canvas.tokens.get(id)?.document.x === 2300, npcToken.id), { message: "the player's canvas to see the move" });
		expect(await playerTargets(npcToken)).toBe(1);
		const before = game.messages.size;
		const posted = await playerAttack(agent, knife);
		expect(posted, "nothing rolled").toBe(null);
		expect(messagesSince(before).some((message) => cardState(message)?.attack), "no attack card").toBe(false);
		expect((await playerLog()).warnings, "told why").toContain(loc("spycraft.attack.outOfRange"));
	});

	playerTest("the player's Strafe with a target past the weapon's maximum range is refused (p349; F-039)", async () => {
		const { agent, npcToken, rifle } = await battlefield("Thug");
		expect(await playerTargets(npcToken)).toBe(1);
		const loaded = rifle.system.ammoState.loaded;
		const before = game.messages.size;
		// The rifle's 100 ft. increment reaches 10 increments, 1,000 ft.; the Thug's distance typed past it.
		const posted = await playerAttack(agent, rifle, { action: "strafe", squares: 1, [`square-${npcToken.id}`]: 1, [`distance-${npcToken.id}`]: 1200 });
		expect(posted, "nothing rolled").toBe(null);
		expect(messagesSince(before).some((message) => cardState(message)?.attack), "no attack card").toBe(false);
		expect(rifle.system.ammoState.loaded, "no shots spent").toBe(loaded);
		expect((await playerLog()).warnings, "told why").toContain(loc("spycraft.attack.strafeOutOfRange", { name: npcToken.name }));
	});

	playerTest("the player's Cover Fire makes the NPC save, and the GM applies suppressed", async () => {
		const { agent, npc, npcToken, rifle } = await battlefield("Thug");
		expect(await playerTargets(npcToken)).toBe(1);
		await playerDice(1);
		const loaded = rifle.system.ammoState.loaded;
		const before = game.messages.size;
		await playerAttack(agent, rifle, { action: "coverFire" });
		const save = await newMessage(before, (message) => cardState(message)?.save?.consequence?.type === "coverFire", "the Will save");
		expect(save.author.id, "the player's client rolled it").toBe(PLAYER_ID);
		expect(cardOutcome(cardState(save)).success).toBe(false);
		expect(rifle.system.ammoState.loaded, "5 shots").toBe(loaded - 5);
		// Applying it is the GM's.
		expect(await playerHas(card(save, "[data-check-action=resolve]")), "the GM's apply button on the player's page").toBe(false);
		await clickCard(save, "[data-check-action=resolve]");
		await waitFor(() => npc.statuses.has("suppressed"), { message: "the Thug to be suppressed" });
	});

	playerTest("the player's final attack from Suppressive Fire asks the GM to suppress the target", async () => {
		const { agent, npc, npcToken, rifle } = await battlefield("Thug");
		expect(await playerTargets(npcToken)).toBe(1);
		const before = game.messages.size;
		const id = await playerAttack(agent, rifle, { action: "finalAttack", finalFrom: "suppressiveFire" });
		expect(id, "the attack card").toBeTruthy();
		const message = game.messages.get(id);
		expect(cardState(message).attack.finalFrom).toBe("suppressiveFire");
		await waitFor(() => npc.statuses.has("suppressed"), { message: "the GM to suppress the Thug" });
		await waitFor(() => flagOf(game.messages.get(id), "suppressed"), { message: "the card marked" });
		// Each card suppresses once.
		// Asked as the system asks (askerData): Foundry 13 names no asker, so the sender's id goes in the data.
		const again = await asPlayer(({ messageId, system }) => game.users.activeGM.query(`${system}.suppress`, { messageId, userId: game.user.id }), { messageId: id, system: SYSTEM_ID });
		expect(again, "a second ask").toBe(false);
		expect(messagesSince(before).filter((entry) => cardState(entry)?.attack)).toHaveLength(1);
	});

	playerTest("the player lays down Suppressive Fire, and an NPC crossing it draws the player's final attack", async () => {
		const { agent, npc, npcToken, rifle } = await battlefield("Thug");
		const before = game.messages.size;
		// An empty square two to the right of the Thug.
		const square = { i: canvas.grid.getOffset(npcToken.center).i, j: canvas.grid.getOffset(npcToken.center).j + 2 };
		await playerAnswers({ values: { action: "suppressiveFire" } });
		stage("the player picks the square");
		const placed = await asPlayer(async ({ actor, weapon, square: at, prompt }) => {
			const { rollAttack: attack } = await import(`/systems/${game.system.id}/module/actions/attack.js`);
			const going = attack(game.actors.get(actor), { weapon });
			for (let tries = 0; tries < 200 && !document.querySelector("#notifications")?.textContent.includes(prompt); tries++) {
				await new Promise((resolve) => setTimeout(resolve, 50));
			}
			const client = canvas.clientCoordinatesFromCanvas(canvas.grid.getCenterPoint(at));
			canvas.app.view.dispatchEvent(new PointerEvent("pointerdown", { clientX: client.x, clientY: client.y, button: 0, bubbles: true }));
			const note = await going;
			return note?.id ?? null;
		}, { actor: agent.id, weapon: rifle.id, square, prompt: loc("spycraft.attack.pickSquare") });
		expect(placed, "the Suppressive Fire note").toBeTruthy();
		const note = game.messages.get(placed);
		expect(flagOf(note, "suppression").square).toEqual(square);

		stage("the Thug walks through");
		// The player takes the final attack it offers, with the attack dialog's choices as it opens.
		await playerAnswers({ action: "yes" }, {});
		const through = canvas.grid.getTopLeftPoint(square);
		const beyond = canvas.grid.getTopLeftPoint({ i: square.i, j: square.j + 2 });
		await npcToken.document.move([{ x: through.x, y: through.y }, { x: beyond.x, y: beyond.y }]);
		await waitFor(() => canvas.scene.tokens.get(npcToken.id).actor.statuses.has("suppressed"), { message: "the GM to suppress the Thug" });
		expect(flagOf(game.messages.get(note.id), "suppression").triggered).toContain(npcToken.id);
		const attack = await newMessage(before, (message) => cardState(message)?.attack?.finalFrom === "suppressiveFire", "the player's final attack");
		expect(attack.author.id).toBe(PLAYER_ID);
		expect(cardState(attack).attack.target?.uuid).toBe(npc.uuid);
		const { dialogs } = await playerLog();
		expect(dialogs.map((entry) => entry.answered)).toContain("yes");
	});

	playerTest("the player's blast goes on the map through the GM, and the GM applies it", async () => {
		const { agent, npc, npcToken } = await battlefield("Hitman");
		// Players may place Regions by default. Take that away, and the GM places the blast's for them.
		const permissions = game.settings.get("core", "permissions");
		const { TRUSTED, ASSISTANT, GAMEMASTER } = CONST.USER_ROLES;
		await game.settings.set("core", "permissions", { ...foundry.utils.deepClone(game.permissions), REGION_CREATE: [TRUSTED, ASSISTANT, GAMEMASTER] });
		try {
			await waitFor(() => asPlayer(() => !game.user.can("REGION_CREATE")), { message: "the player to lose Region placing" });
			const before = game.messages.size;
			const posted = await asPlayer(async ({ actor, point }) => {
				const { placeArea: place } = await import(`/systems/${game.system.id}/module/actions/area.js`);
				const message = await place({
					actor: game.actors.get(actor), area: { kind: "blast", increment: 2, feet: 10 }, damage: { types: ["explosive"], ap: null, qualities: [] },
					amount: 12, name: "Smoke two-client grenade", point, fixed: true
				});
				return message?.id ?? null;
			}, { actor: agent.id, point: { x: npcToken.center.x, y: npcToken.center.y } });
			expect(posted, "the player's area card").toBeTruthy();
			const area = game.messages.get(posted) ?? await newMessage(before, (message) => flagOf(message, "area"), "the area card");
			expect(area.author.id).toBe(PLAYER_ID);
			const state = flagOf(area, "area");
			const region = fromUuidSync(state.region);
			expect(region?.parent?.id, "the Region on the scene").toBe(canvas.scene.id);
			expect(state.targets.some((entry) => entry.actor === npc.uuid), "the Hitman caught").toBe(true);
			// The area's buttons are the GM's.
			expect(await playerHas(card(area, "[data-area-action=apply]")), "Apply on the player's page").toBe(false);
			const vitality = npc.system.vitality.value;
			await clickCard(area, "[data-area-action=apply]");
			await waitFor(() => flagOf(game.messages.get(area.id), "area").applied, { message: "the blast to apply" });
			expect(npc.system.vitality.value).toBeLessThan(vitality);
		} finally {
			await game.settings.set("core", "permissions", permissions);
		}
	});

	playerTest("the player boosts their Reflex save against the GM's blast", async () => {
		const { agent, agentToken, npc } = await battlefield("Thug");
		const before = game.messages.size;
		answerDialog(() => undefined);
		await placeArea({
			actor: npc, area: { kind: "blast", increment: 2, feet: 10 }, damage: { types: ["explosive"], ap: null, qualities: [] },
			amount: 12, name: "Smoke two-client charge", point: agentToken.center, fixed: true
		});
		const area = await newMessage(before, (message) => flagOf(message, "area"), "the area card");
		expect(flagOf(area, "area").targets.some((entry) => entry.actor === agent.uuid), "the agent caught").toBe(true);
		stage("the saves");
		// A save that passes with nothing left to do on it is folded into the area card, with no card to boost (M152), so
		// the agent's save fails here (a 3 against the blast's DC 12) and posts the card the player boosts.
		const reflex = await withDice(everyDie(3), async () => {
			await clickCard(area, "[data-area-action=saves]");
			return newMessage(before, (message) => cardState(message)?.save?.key === "reflex" && cardState(message)?.actor === agent.uuid, "the agent's Reflex save");
		});
		const result = cardOutcome(cardState(reflex)).result;
		stage("the player's boost");
		await playerClick(card(reflex, "[data-check-action=boost]"));
		await waitFor(() => cardState(game.messages.get(reflex.id)).boosts.length === 1, { message: "the boost on the GM's copy" });
		expect(cardOutcome(cardState(game.messages.get(reflex.id))).result).toBeGreaterThan(result);
		expect(agent.system.actionDice.value).toBe(5);
		const vitality = agent.system.vitality.value;
		await waitFor(() => flagOf(game.messages.get(area.id), "area").targets.find((entry) => entry.actor === agent.uuid)?.reflex, { message: "the save on the area card" });
		await clickCard(area, "[data-area-action=apply]");
		await waitFor(() => flagOf(game.messages.get(area.id), "area").applied, { message: "the blast to apply" });
		expect(agent.system.vitality.value).toBeLessThan(vitality);
	});

	playerTest("the player's gas, fire and flare go to the GM, who places them", async () => {
		const { agent, npcToken, scene } = await battlefield("Thug");
		const center = { x: npcToken.center.x, y: npcToken.center.y };
		const size = scene.grid.size;
		stage("the gas");
		await asPlayer(async ({ actor, point }) => {
			const { placeArea: place } = await import(`/systems/${game.system.id}/module/actions/area.js`);
			await place({
				actor: game.actors.get(actor), area: { kind: "gas", increment: 2, smoke: true, contagion: null }, damage: { types: [], ap: null, qualities: [] },
				amount: 0, name: "Smoke two-client smoke", point, fixed: true
			});
		}, { actor: agent.id, point: center });
		await waitFor(() => scene.regions.some((region) => region.name === "Smoke two-client smoke" && flagOf(region, "hazards")?.kind === "gas"), { message: "the gas Region" });
		stage("the fire and the flare");
		await asPlayer(async ({ scene: id, square, point }) => {
			const { startFire, startLight } = await import(`/systems/${game.system.id}/module/actions/hazards.js`);
			const where = game.scenes.get(id);
			await startFire({ scene: where, name: "Smoke two-client fire", squares: [square], damage: 10 });
			await startLight({ scene: where, name: "Smoke two-client flare", point, feet: 50, rounds: 3 });
		}, { scene: scene.id, square: { x: Math.round(npcToken.document.x / size) + 2, y: Math.round(npcToken.document.y / size) }, point: center });
		await waitFor(() => scene.regions.some((region) => region.name === "Smoke two-client fire"), { message: "the fire's Region" });
		await waitFor(() => scene.lights.some((light) => flagOf(light, "hazards")?.name === "Smoke two-client flare"), { message: "the flare's light" });
		// The GM filled in the gas and fire dialogs.
		expect(dialogLog.length, "the GM's dialogs").toBeGreaterThan(1);
	});

	playerTest("the GM's side refuses a player's asks it shouldn't grant, with no errors", async () => {
		const { scene } = await battlefield("Thug");
		const answers = await asPlayer(async ({ scene: id, system }) => {
			const gm = game.users.activeGM;
			return {
				// Only the system's own areas may be placed for a player.
				region: await gm.query(`${system}.region`, { scene: id, data: { name: "Smoke stray region", shapes: [{ type: "circle", x: 500, y: 500, radius: 100 }] } }),
				hazard: await gm.query(`${system}.hazard`, { action: "flood", args: { scene: id } }),
				change: await gm.query(`${system}.changeCheck`, { messageId: "missing000000000", change: { type: "boost", total: 3 } }),
				suppress: await gm.query(`${system}.suppress`, { messageId: "missing000000000" }),
				contest: await gm.query(`${system}.contest`, { messageId: "missing000000000", action: "surrender", data: {} })
			};
		}, { scene: scene.id, system: SYSTEM_ID });
		expect(answers).toEqual({ region: null, hazard: false, change: false, suppress: false, contest: false });
		expect(scene.regions.some((region) => region.name === "Smoke stray region")).toBe(false);
	});

	playerTest("the GC's roll request pops up on the player's page, and they roll from it against the GC's DC", async () => {
		const agent = await playerAgent();
		await playerDice(15);
		// The pop-up's Roll, which rolls at once (M217).
		await playerAnswers({ action: "roll0" });
		const before = game.messages.size;
		const request = await postRequestCard({
			kind: "skill", skill: "athletics", check: null, attribute: "str", dc: 10, hideDc: false, threat: 1, error: 0, modifier: 0,
			mode: "", participants: [{ actor: agent.uuid, name: agent.name }]
		});
		const roll = await newMessage(before, (message) => cardState(message)?.rollRequest?.message === request.id, "the player's roll");
		expect(roll.author.id, "rolled on the player's page").toBe(PLAYER_ID);
		expect(cardState(roll).dc).toBe(10);
		expect(cardState(roll).threat, "the GC's threat range").toBe(19);
		expect((await playerLog()).dialogs[0]?.answered, "the player took the pop-up's Roll").toBe("roll0");
		await waitFor(() => flagOf(game.messages.get(request.id), "rollRequest").rolled?.includes(agent.uuid), { message: "the request to record the roll" });
		await waitFor(async () => !(await playerHas(card(request, "[data-request-action=roll]"))), { message: "the player's button to go" });
	});

	playerTest("a player with two agents in a request gets one pop-up, which asks again for the agent left (F-072)", async () => {
		const first = await playerAgent();
		const second = await playerAgent();
		await playerDice(15);
		// The pop-up's first Roll, which rolls at once (M217), then the pop-up again for the second agent alone: closed.
		await playerAnswers({ action: "roll0" }, { action: "close" });
		const before = game.messages.size;
		const request = await postRequestCard({
			kind: "skill", skill: "athletics", check: null, attribute: "str", dc: 10, hideDc: false, threat: 0, error: 0, modifier: 0,
			mode: "", participants: [{ actor: first.uuid, name: first.name }, { actor: second.uuid, name: second.name }]
		});
		await newMessage(before, (message) => cardState(message)?.rollRequest?.message === request.id, "the first agent's roll");
		// Logged as it opens, and answered a moment later.
		await waitFor(async () => (await playerLog()).dialogs[1]?.answered, { message: "the pop-up asking again" });
		const popups = (await playerLog()).dialogs.filter((entry) => entry.title === loc("spycraft.rollRequest.cardTitle"));
		expect(popups.map((entry) => entry.answered), "one pop-up, then one for the agent left").toEqual(["roll0", "close"]);
		expect(messagesSince(before).filter((message) => cardState(message)?.rollRequest).length, "one roll made").toBe(1);
	});

	playerTest("the player puts the pop-up off and rolls from the card, which offers only their own agent", async () => {
		const agent = await playerAgent();
		const gcAgent = await makeActor("agent", { name: "Smoke GC's agent" });
		await playerAnswers({ action: "close" });
		const before = game.messages.size;
		const request = await postRequestCard({
			kind: "save", save: "will", dc: 12, hideDc: true, threat: 0, error: 0, modifier: 0,
			mode: "",
			participants: [{ actor: agent.uuid, name: agent.name }, { actor: gcAgent.uuid, name: gcAgent.name }]
		});
		await waitFor(async () => (await playerLog()).dialogs[0]?.answered, { message: "the pop-up on the player's page" });
		expect((await playerLog()).dialogs[0].answered, "the player closed it").toBe("close");
		expect(messagesSince(before).some((message) => cardState(message)?.rollRequest), "no roll yet").toBe(false);
		expect(await playerHas(card(request, `[data-request-action=roll][data-actor="${gcAgent.uuid}"]`)), "a button for the GC's agent").toBe(false);
		await playerClick(card(request, `[data-request-action=roll][data-actor="${agent.uuid}"]`));
		const save = await newMessage(before, (message) => cardState(message)?.rollRequest?.message === request.id, "the player's save");
		expect(save.author.id).toBe(PLAYER_ID);
		// The hidden DC reaches the card through the GC's client.
		await waitFor(() => cardState(game.messages.get(save.id)).dc === 12, { message: "the hidden DC on the save" });
	});

	it("a second GC on Foundry 13 is told who can start a conflict or end the round, before anything is asked (F-324)", async () => {
		const { askerUnheard } = await import("../../module/foundry-compat.js");
		if (game.release.generation >= 14) {
			// v14 names the asker, so a second GC is asked as one.
			expect(askerUnheard(), "never on v14").toBe(false);
			return;
		}
		const agent = await agentWithGear();
		const thug = await importFromPack("npcs", "Thug");
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: thug, x: 7, y: 5 }]);
		const combat = await fight(canvas.tokens.placeables.filter((token) => [agent.id, thug.id].includes(token.document.actorId)), [20, 10]);
		await combat.startCombat();
		// This client stands as a second GC: another GC's client runs the game.
		const first = await CONFIG.User.documentClass.create({ name: "Smoke first GC", role: CONST.USER_ROLES.GAMEMASTER });
		Object.defineProperty(game.users, "activeGM", { configurable: true, get: () => first });
		try {
			expect(askerUnheard(), "a second GC on v13").toBe(true);
			const { askNewConflict } = await import("../../module/apps/conflict-start.js");
			const before = dialogLog.length;
			await refusedWith("spycraft.conflict.secondGc", { name: first.name }, () => askNewConflict());
			expect(dialogLog.length, "no start dialog to fill in").toBe(before);
			await refusedWith("spycraft.conflict.secondGc", { name: first.name }, () => conflictAction("create", { type: "chase", name: "Smoke second GC" }));
			await refusedWith("spycraft.combat.secondGcRound", { name: first.name }, () => combat.nextRound());
			expect(combat.round, "the round stays").toBe(1);
		} finally {
			delete game.users.activeGM;
			await first.delete();
		}
	});
});
