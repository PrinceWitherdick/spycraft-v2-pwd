/**
 * M146 (group D): armor, detection and Wanted. A worn shield strikes as a blunt weapon and loses its DR for 1 full round
 * (p287; Q18), personal tailoring and the hobbyist's plate harness serve only the wearer they were made for (p286–287),
 * a metal detector meets someone whose every weapon is composite with an Awareness check (p303), and a weapon converted
 * to full auto makes the Wanted event cheaper, an unmarked one dearer (p319, p285).
 */
import { bringEvent, promptEvent } from "../../module/actions/events.js";
import { rollAttack } from "../../module/actions/attack.js";
import { deviceState, placeDevice } from "../../module/actions/security.js";
import { cardState } from "../../module/chat/check-card.js";
import { SHIELD_BASH_FLAG } from "../../module/rules/shields.js";
import { gearPlayContext, runGearPlay } from "../../module/sheets/gear-play.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, stage, waitFor } from "./harness.js";
import {
	itemForm, PISTOL, agentWithGear, fight, fillNext, loc, makePlayer, newMessage, pause, releaseTargets, setSetting, setting, tokenOf, tokensDrawn, viewScene,
	warnedBy, warningKeys, withDice, SLOW
} from "./helpers.js";

/** An agent's DR from what's worn, as "melee/ranged". */
const drOf = (agent) => `${agent.system.loadout.protection.dr.melee}/${agent.system.loadout.protection.dr.ranged}`;

/** An agent a player owns, so the events count them as the team (module/actions/action-dice.js playerAgents). */
async function teamAgent(weapons = []) {
	const user = await makePlayer();
	const agent = await makeActor("agent", { ownership: { [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER }, prototypeToken: { actorLink: true } });
	if (weapons.length) await giveItems(agent, "weapons", weapons);
	return agent;
}

describe("m146-armor", () => {
	it("a worn shield strikes as a blunt weapon, and loses its DR for 1 full round (p287)", async () => {
		releaseTargets();
		const agent = await agentWithGear([]);
		// Q18: trained with it through Blunt.
		await agent.update({ "system.proficiencies": [...new Set([...(agent.system.proficiencies ?? []), "blunt"])] });
		const npc = await makeActor("npc", { name: "Smoke Bashed" });
		const [shield] = await giveItems(agent, "armor", ["Shield, tactical"]);
		stage("not worn");
		// Armor added to an agent starts worn; carried in hand only, it can't strike.
		await shield.update({ "system.worn": false });
		expect((await warnedBy(() => rollAttack(agent, { weapon: shield.id }))).join(" "), "worn first")
			.toContain(loc("spycraft.shieldBash.notWorn", { shield: shield.name }));
		await shield.update({ "system.worn": true });
		await waitFor(() => drOf(agent) === "3/3", { message: `the shield's DR (${drOf(agent)})` });
		const defense = agent.system.loadout.protection.defense;
		expect(gearPlayContext(shield).buttons.map((entry) => entry.play), "the In play button").toContain("shieldBash");
		await viewScene([{ actor: agent, x: 2, y: 2 }, { actor: npc, x: 3, y: 2 }]);
		await tokensDrawn(agent, npc);
		const combat = await fight([tokenOf(agent), tokenOf(npc)], [20, 10]);
		await combat.startCombat();
		expect(combat.combatant?.actor?.id, "the agent's turn").toBe(agent.id);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		stage("striking");
		const count = game.messages.size;
		fillNext({});
		await withDice([[15, 20]], () => runGearPlay(shield, "shieldBash"));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the bash's attack card");
		const state = cardState(card);
		const { id, category, proficiency, shieldBash } = state.attack.weapon;
		expect({ id, category, proficiency, shieldBash }, "the shield, as a blunt weapon").toEqual({ id: shield.id, category: "blunt", proficiency: "blunt", shieldBash: true });
		expect(state.attack.damage.types, "subdual").toContain("subdual");
		expect(JSON.stringify(state.attack.damage), "1d4").toContain("1d4");
		expect(state.error, "an error range of 1–2").toBe(2);
		expect(state.attack.notes ?? [], "the card's note").toContain(loc("spycraft.shieldBash.cardNote"));
		stage("DR lost");
		await waitFor(() => shield.getFlag(SYSTEM_ID, SHIELD_BASH_FLAG)?.round === combat.round, { message: "the strike recorded" });
		await waitFor(() => drOf(agent) === "0/0", { message: `no DR from the shield (${drOf(agent)})` });
		expect(agent.system.loadout.protection.defense, "its Defense bonus stays").toBe(defense);
		expect(gearPlayContext(shield).lines.join(" ")).toContain(loc("spycraft.shieldBash.drLost", { round: combat.round + 1 }));
		await combat.nextTurn();
		await pause(100);
		expect(drOf(agent), "the NPC's turn: still lost").toBe("0/0");
		await combat.nextTurn();
		await waitFor(() => combat.round === 2 && drOf(agent) === "3/3", { message: `a full round on, the DR back (${drOf(agent)})` });
		releaseTargets();
	}, SLOW);

	it("personal tailoring serves only the wearer it was fitted to, and trims 5% of the weight (p287, Table 4.14)", async () => {
		const agent = await makeActor("agent");
		const other = await makeActor("agent", { name: "Smoke Other Wearer" });
		const [suit, tailoring] = [...await giveItems(agent, "armor", ["Military flight suit"]), ...await giveItems(agent, "upgrades", ["Personal tailoring"])];
		await suit.update({ "system.worn": true });
		await waitFor(() => agent.system.loadout.protection.defense === -2, { message: "the suit's −2" });
		await tailoring.update({ "system.installedIn": suit.id });
		await waitFor(() => tailoring.system.fittedTo === agent.id, { message: "fitted as it went in" });
		await waitFor(() => agent.system.loadout.protection.defense === -1 && agent.system.loadout.protection.acp === -1, { message: "tailored to −1/−1" });
		expect(suit.system.carriedWeight, "8 lbs. less 5%, rounded down").toBe(7);
		stage("the fitted-to select");
		const sheet = await itemForm(tailoring);
		await waitFor(() => sheet.element.querySelector("select[name='system.fittedTo']"), { message: "who it's fitted to" });
		await sheet.close();
		stage("someone else's");
		await tailoring.update({ "system.fittedTo": other.id });
		await waitFor(() => agent.system.loadout.protection.defense === -2 && agent.system.loadout.protection.acp === -2, { message: "no tailoring for another wearer" });
		expect(suit.system.carriedWeight, "the suit is lighter still").toBe(7);
	});

	it("a hobbyist's plate harness can't be worn by anyone it wasn't made for (p286)", async () => {
		const maker = await makeActor("agent");
		const other = await makeActor("agent", { name: "Smoke Not Measured" });
		const [harness] = await giveItems(maker, "armor", ["Hobbyist’s plate harness"]);
		expect(harness.system.fittedTo, "made for whoever first has it").toBe(maker.id);
		await harness.update({ "system.worn": true });
		await waitFor(() => maker.system.loadout.protection.dr.melee === 8, { message: "its DR for its maker" });
		stage("on someone else");
		const [theirs] = await other.createEmbeddedDocuments("Item", [harness.toObject()]);
		expect(theirs.system.fittedTo, "still made for its maker").toBe(maker.id);
		await waitFor(() => warningKeys(other).includes("spycraft.warnings.madeForOther"), { message: "the warning" });
		expect(other.system.loadout.protection.dr, "no protection").toEqual({ melee: 0, ranged: 0 });
		await theirs.update({ "system.fittedTo": "" });
		await waitFor(() => other.system.loadout.protection.dr.melee === 8, { message: "blank fits anyone" });
	});

	it("a metal detector meets a composite weapon's carrier with Awareness at PR × 2 (p303)", async () => {
		const agent = await teamAgent([PISTOL]);
		await viewScene([{ actor: agent, x: 5, y: 5 }]);
		const detector = await placeDevice({ key: "metalDetector", pr: 2 }, { values: { label: "Smoke Detector" }, point: { x: 850, y: 550 } });
		expect(game.messages.get(detector.id).content, "the card's rule").toContain("Sleight of Hand/Stash Item (p303)");
		stage("slipping past");
		let count = game.messages.size;
		// The detector rolls 1 (+4), the carrier 20.
		const note = await withDice([[1, 20], [20, 20]], async () => {
			await tokenOf(agent).document.move([{ x: 800, y: 500 }]);
			return newMessage(count, (message) => message.content.includes(agent.name) && message.content.includes("(p303)"), "the composite check's note");
		});
		expect(note.content, "the carrier wins").toContain("composite weapon slips past");
		const logged = () => JSON.stringify(deviceState(game.messages.get(detector.id)).log ?? []);
		await waitFor(() => logged().includes(agent.name), { message: `got past (${logged()})` });
		expect(deviceState(game.messages.get(detector.id)).status, "still armed").toBe("armed");
		stage("with a knife too");
		await tokenOf(agent).document.move([{ x: 500, y: 500 }]);
		await giveItems(agent, "weapons", ["Knife, long"]);
		count = game.messages.size;
		await tokenOf(agent).document.move([{ x: 800, y: 500 }]);
		await waitFor(() => deviceState(game.messages.get(detector.id)).status === "triggered", { message: "a metal weapon trips it" });
		expect(game.messages.contents.slice(count).some((message) => message.content.includes("(p303)")), "no composite check").toBe(false);
	}, SLOW);

	it("a full auto adjustment makes the Wanted event cheaper, and an unmarked weapon dearer (p319, p285)", async () => {
		const agent = await teamAgent([PISTOL]);
		const glock = agent.items.find((item) => item.name === PISTOL);
		const [adjustment] = await giveItems(agent, "upgrades", ["Full auto, adjustment"]);
		await adjustment.update({ "system.installedIn": glock.id });
		await setSetting("gcActionDice", 6);
		stage("the form's weapon");
		let offered = [];
		answerDialog((_dialog, element) => {
			const select = element.querySelector("select[name=weapon]");
			offered = [...(select?.options ?? [])].map((option) => option.value);
			select.value = `${agent.id}.${glock.id}`;
			element.querySelector("input[name=dice]").value = "2";
		});
		const count = game.messages.size;
		await promptEvent("wanted");
		expect(offered, "the converted Glock offered").toContain(`${agent.id}.${glock.id}`);
		const card = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.gcEvent?.event === "wanted", "the Wanted card");
		expect(card.flags[SYSTEM_ID].gcEvent.cost, "2 dice less 1").toBe(1);
		expect(setting("gcActionDice")).toBe(5);
		expect(card.content).toContain(loc("spycraft.events.lines.wantedCheaper", { weapon: glock.name, dice: 1 }));
		stage("unmarked");
		await setSetting("wanted", {});
		await adjustment.update({ "system.installedIn": "" });
		await glock.setFlag(SYSTEM_ID, "unmarked", "Smoke.unmarked");
		await bringEvent("wanted", { dice: 2, escapes: 0, weapon: `${agent.id}.${glock.id}` });
		expect(setting("gcActionDice"), "2 dice and 1 more").toBe(2);
	}, SLOW);
});
