/**
 * M81: one-off weapon rules. The Striker's spring (p312), the SPAS-12's pump action (p312) and manual action's first
 * attack after a reload (p304), the M2hB's slow Single-Shot fire (p313), the Hecate II's suppressor (p310), and
 * thermite's and white phosphorus' lasting fire (p307, p315).
 *
 * The weapons and upgrades come from the compendium.
 */
import { reloadWeapon } from "../../module/actions/ammo.js";
import { rollAttack } from "../../module/actions/attack.js";
import { addStatus } from "../../module/actions/conditions.js";
import { makeBomb } from "../../module/actions/explosives.js";
import { advanceHazards, afterHit, hazardsOf, startFire } from "../../module/actions/hazards.js";
import { FIRED_FLAG, SINGLE_FLAG } from "../../module/actions/weapon-quirks.js";
import { cardState } from "../../module/chat/check-card.js";
import { parseErrorThreat, qualityValue } from "../../module/rules/gear-codes.js";
import { gearPlayContext, runGearPlay } from "../../module/sheets/gear-play.js";
import { WEAPON_CATEGORIES } from "../../module/rules/weapons.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, importFromPack, it, makeActor, stage, waitFor } from "./harness.js";
import {
	clickCard, everyDie, fight, fill, fillNext, loc, newMessage, releaseTargets, rendered, tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
const STRIKER = "Reutech Striker, 12 gauge (shot)";
const SPAS = "Franchi SPAS-12, 12 gauge (shot)";
const M2 = "Browning M2hB, .50 BMG";
const HECATE = "FN Hecate II, .50 BMG";
const HECATE_SUBSONIC = "FN Hecate II, .50 BMG Subsonic";
const SUPPRESSOR = "Suppressor, rifle (removable)";
const linked = { prototypeToken: { actorLink: true } };
const isAttack = (message) => cardState(message)?.attack;

/** An agent with weapons from the packs, drawn unless told otherwise. */
async function armedAgent(weapons, { data = {}, ready = "drawn" } = {}) {
	const agent = await makeActor("agent", foundry.utils.mergeObject({ ...linked, system: { actionDice: { value: 0 } } }, data));
	const items = await giveItems(agent, "weapons", weapons);
	await agent.updateEmbeddedDocuments("Item", items.map((item) => ({ _id: item.id, "system.ready": ready })));
	// Trained in them, since some are trained only (the Striker's TRO).
	const proficiencies = [...new Set(items.map((item) => WEAPON_CATEGORIES[item.system.category]?.proficiency).filter(Boolean))];
	await agent.update({ "system.proficiencies": [...new Set([...(agent.system.proficiencies ?? []), ...proficiencies])] });
	return { agent, weapons: items.map((item) => agent.items.get(item.id)) };
}

/** The agent at 5,5 and a standard NPC at 7,5, targeted; in a started fight on the agent's turn, if asked. */
async function face(agent, { combat = false } = {}) {
	releaseTargets();
	const foe = await makeActor("npc", { system: { category: "standard" } });
	await viewScene([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: foe, x: 7, y: 5, disposition: HOSTILE }]);
	await tokensDrawn(agent, foe);
	tokenOf(foe).setTarget(true, { releaseOthers: true });
	if (!combat) return { foe, combat: null };
	const fightOn = await fight([tokenOf(agent), tokenOf(foe)], [20, 10]);
	await fightOn.startCombat();
	await waitFor(() => fightOn.combatant?.actorId === agent.id, { message: "the agent's turn" });
	return { foe, combat: fightOn, combatant: fightOn.combatants.find((entry) => entry.actorId === agent.id) };
}

/** Move a fight on a round and give the agent the turn, whatever the counts have become. */
async function nextRoundFor(combat, agent, round) {
	await combat.nextRound();
	await waitFor(() => combat.round === round, { message: `round ${round}` });
	const turn = combat.turns.findIndex((entry) => entry.actorId === agent.id);
	if (combat.turn !== turn) await combat.update({ turn });
	await waitFor(() => combat.combatant?.actorId === agent.id, { message: `round ${round}, the agent's turn` });
}

/** Attack, answering the dialog, at a set natural roll; resolves with the attack card. */
async function attack(actor, weapon, values = {}, natural = 15) {
	const count = game.messages.size;
	fillNext(values);
	await withDice(everyDie(natural), () => rollAttack(actor, { weapon: weapon?.id ?? null }));
	return newMessage(count, isAttack, "the attack card");
}

/** Warnings shown while the body runs, once one has been. */
async function warningsDuring(body) {
	const shown = [];
	const original = ui.notifications.warn;
	ui.notifications.warn = (message, options) => {
		shown.push(String(message));
		return original.call(ui.notifications, message, options);
	};
	try {
		await body();
		// The warning that marks the refusal, which a card button's handler shows after the click returns.
		await waitFor(() => shown.length, { message: "the refusal's warning" });
	} finally {
		ui.notifications.warn = original;
	}
	return shown;
}

/** An attack the weapon refuses, answering its dialog: the warnings shown, and no card posted. */
async function refused(actor, weapon, values = {}) {
	const count = game.messages.size;
	fillNext(values);
	const shown = await warningsDuring(() => rollAttack(actor, { weapon: weapon?.id ?? null }));
	expect(game.messages.contents.slice(count).some(isAttack), "no attack card").toBe(false);
	return shown;
}

/** The Initiative events an attack card charged. */
const fluidEvents = (card) => (cardState(card).attack.fluid ?? []).map((entry) => entry.event);

describe("m81 one-off weapon rules", () => {
	it("a Striker's spring is wound after each reload before it fires: 2 full actions below Strength 11 (p312)", async () => {
		const { agent, weapons: [striker] } = await armedAgent([STRIKER], { data: { system: { attributes: { str: { base: 10 } } } } });
		const { combatant } = await face(agent, { combat: true });
		expect(striker.system.quirks.spring).toBe(true);
		expect(striker.system.unwound, "it comes wound").toBe(false);
		stage("reloading");
		await striker.update({ "system.shots": 0 });
		await reloadWeapon(agent, striker);
		await waitFor(() => striker.system.unwound === true, { message: "the reload to unwind it" });
		expect(gearPlayContext(striker).lines).toContain(loc("spycraft.quirks.unwoundLine", { needed: 2, strength: 11 }));
		const shown = await refused(agent, striker);
		expect(shown).toContain(loc("spycraft.quirks.unwound", { weapon: striker.name }));
		stage("winding");
		await combatant.update({ "system.spent": 0 });
		await runGearPlay(striker, "windSpring");
		await waitFor(() => striker.system.windSpent === 1, { message: "a full action's winding" });
		expect(striker.system.unwound, "Strength 10 needs a second full action").toBe(true);
		expect(combatant.system.spent, "a full action").toBe(2);
		await combatant.update({ "system.spent": 0 });
		await runGearPlay(striker, "windSpring");
		await waitFor(() => striker.system.unwound === false, { message: "the spring wound" });
		expect(striker.system.windSpent).toBe(0);
		await combatant.update({ "system.spent": 0 });
		const card = await attack(agent, striker);
		expect(isAttack(card)).toBeTruthy();
	});

	it("a SPAS-12 switches to pump action with a half action while ready; manual action spares the first attack after a reload (p304, p312)", async () => {
		const { agent, weapons: [spas] } = await armedAgent([SPAS], { ready: "stowed" });
		const { combatant } = await face(agent, { combat: true });
		const printed = parseErrorThreat(spas.system.errorThreat).error;
		expect(spas.system.errorRange).toBe(printed);
		stage("not held ready");
		const notReady = await warningsDuring(() => runGearPlay(spas, "switchOperation"));
		expect(notReady).toContain(loc("spycraft.quirks.switchReady", { weapon: spas.name }));
		expect(spas.system.switched).toBe(false);
		stage("switching");
		await spas.update({ "system.ready": "drawn" });
		await combatant.update({ "system.spent": 0 });
		await runGearPlay(spas, "switchOperation");
		await waitFor(() => spas.system.switched === true, { message: "pump action" });
		expect(combatant.system.spent, "a half action").toBe(1);
		expect(spas.system.errorRange, "1 less error range").toBe(printed - 1);
		expect(Math.abs(qualityValue(spas.system.qualityList, "MAC")), "manual action (−2)").toBe(2);
		expect(gearPlayContext(spas).lines).toContain(loc("spycraft.quirks.switchedLine.pump"));
		stage("the first attack since it was loaded");
		await combatant.update({ "system.spent": 0 });
		const first = await attack(agent, spas);
		expect(fluidEvents(first), "no manual action on the first attack").not.toContain("manualAction");
		await waitFor(() => spas.getFlag(SYSTEM_ID, FIRED_FLAG) === (spas.system.magazine ?? ""), { message: "the magazine fired from" });
		await combatant.update({ "system.spent": 0 });
		const second = await attack(agent, spas);
		expect(cardState(second).attack.fluid.find((entry) => entry.event === "manualAction")?.value, "−2 on the next").toBe(-2);
		stage("after a reload");
		await combatant.update({ "system.spent": 0 });
		await reloadWeapon(agent, spas);
		await waitFor(() => spas.getFlag(SYSTEM_ID, FIRED_FLAG) !== (spas.system.magazine ?? ""), { message: "a new magazine" });
		await combatant.update({ "system.spent": 0 });
		const third = await attack(agent, spas);
		expect(fluidEvents(third), "free again after the reload").not.toContain("manualAction");
		stage("switching back");
		await runGearPlay(spas, "switchOperation");
		await waitFor(() => spas.system.switched === false, { message: "semi-automatic" });
		expect(spas.system.errorRange).toBe(printed);
		expect(qualityValue(spas.system.qualityList, "MAC")).toBeFalsy();
	});

	it("an M2hB fires Single-Shot once every other round, Burst any time (p313)", async () => {
		const { agent, weapons: [m2] } = await armedAgent([M2]);
		const { combat } = await face(agent, { combat: true });
		await addStatus(agent, "braced");
		const first = await attack(agent, m2);
		expect(isAttack(first)).toBeTruthy();
		await waitFor(() => m2.getFlag(SYSTEM_ID, SINGLE_FLAG)?.round === combat.round, { message: "the round it fired Single-Shot" });
		stage("the next round");
		await nextRoundFor(combat, agent, 2);
		if (!agent.statuses.has("braced")) await addStatus(agent, "braced");
		const shown = await refused(agent, m2);
		expect(shown).toContain(loc("spycraft.quirks.slowSingle", { weapon: m2.name }));
		const burst = await attack(agent, m2, { trick: "burst" });
		expect(cardState(burst).attack, "a Burst isn't limited").toBeTruthy();
		expect(m2.getFlag(SYSTEM_ID, SINGLE_FLAG).round, "a Burst isn't Single-Shot").toBe(1);
		stage("the round after");
		await nextRoundFor(combat, agent, 3);
		if (!agent.statuses.has("braced")) await addStatus(agent, "braced");
		const again = await attack(agent, m2);
		expect(isAttack(again), "Single-Shot again every other round").toBeTruthy();
	});

	it("a Hecate II's suppressor is destroyed by a round that isn't subsonic, and spared by a subsonic one (p310)", async () => {
		const { agent, weapons: [hecate, subsonic] } = await armedAgent([HECATE, HECATE_SUBSONIC]);
		await face(agent);
		const [first] = await giveItems(agent, "upgrades", [SUPPRESSOR]);
		const [second] = await giveItems(agent, "upgrades", [SUPPRESSOR]);
		await agent.updateEmbeddedDocuments("Item", [{ _id: first.id, "system.installedIn": hecate.id }, { _id: second.id, "system.installedIn": subsonic.id }]);
		const count = game.messages.size;
		await attack(agent, hecate);
		await waitFor(() => agent.items.get(first.id).system.condition === "destroyed", { message: "the suppressor destroyed" });
		await newMessage(count, (message) => message.content.includes(loc("spycraft.quirks.suppressorDestroyed", { weapon: hecate.name, suppressor: SUPPRESSOR })),
			"the note");
		stage("subsonic");
		await attack(agent, subsonic);
		expect(agent.items.get(second.id).system.condition, "spared by subsonic rounds").toBe("intact");
	});

	it("Cover Fire with a Hecate II destroys its suppressor too, and counts as its attack for manual action (p304, p311, p358)", async () => {
		const { agent, weapons: [hecate] } = await armedAgent([HECATE]);
		await face(agent);
		const [suppressor] = await giveItems(agent, "upgrades", [SUPPRESSOR]);
		await agent.updateEmbeddedDocuments("Item", [{ _id: suppressor.id, "system.installedIn": hecate.id }]);
		expect(hecate.getFlag(SYSTEM_ID, FIRED_FLAG), "never fired").toBeFalsy();
		fillNext({ action: "coverFire" });
		await withDice(everyDie(1), () => rollAttack(agent, { weapon: hecate.id }));
		await waitFor(() => agent.items.get(suppressor.id).system.condition === "destroyed", { message: "the suppressor destroyed by Cover Fire" });
		await waitFor(() => hecate.getFlag(SYSTEM_ID, FIRED_FLAG) === (hecate.system.magazine ?? ""), { message: "the magazine fired from" });
	});

	it("a bomb built from raw thermite keeps its lasting fire (p315)", async () => {
		const { agent, weapons: [thermite] } = await armedAgent(["Thermite, 1 lb. (×4)"], { ready: "stowed" });
		expect(thermite.system.explosiveForm).toBe("raw");
		expect(thermite.system.quirks.lastingFire).toBe("thermite");
		const id = await makeBomb(agent, { explosive: thermite.id, units: 2, parts: [] });
		const bomb = agent.items.get(id);
		expect(bomb.system.explosiveForm).toBe("bomb");
		expect(bomb.system.quirks.lastingFire, "the bomb burns as thermite").toBe("thermite");
	});

	it("thermite's fire neither spreads nor goes out as fire does, and only drops by 1 on a 4; rolling doesn't lower phosphorus (p307, p315)", async () => {
		const agent = await makeActor("agent", linked);
		const thug = await importFromPack("npcs", "Thug");
		const goon = await importFromPack("npcs", "Thug");
		releaseTargets();
		await viewScene([
			{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: thug, x: 8, y: 5, disposition: HOSTILE }, { actor: goon, x: 8, y: 8, disposition: HOSTILE }
		]);
		const thugToken = await waitFor(() => canvas.tokens.placeables.find((token) => token.document.actorId === thug.id && token.document.x === 800 && token.document.y === 500),
			{ message: "the Thug's token" });
		const goonToken = await waitFor(() => canvas.tokens.placeables.find((token) => token.document.actorId === goon.id && token.document.y === 800),
			{ message: "the second Thug's token" });
		stage("thermite on the Thug");
		await withDice([[1, 20]], () => afterHit(thugToken.actor, { amounts: [12], types: ["fire"], reason: "Thermite", lasting: "thermite" }, true));
		await waitFor(() => hazardsOf(thugToken.actor).burning?.lasting === "thermite", { message: "the Thug alight with thermite" });
		stage("a thermite fire");
		// Tinder all round: an ordinary fire's Damage save would fail and spread.
		fillNext({ saveBonus: -30 });
		await startFire({ scene: canvas.scene, name: "Smoke thermite", squares: [{ x: 12, y: 3 }], damage: 12, lasting: "thermite" });
		const fire = await waitFor(() => canvas.scene.regions.find((region) => region.name === "Smoke thermite"), { message: "the fire's Region" });
		const hazardOf = () => canvas.scene.regions.get(fire.id)?.getFlag(SYSTEM_ID, "hazards");
		expect(hazardOf().lasting).toBe("thermite");
		const count = game.messages.size;
		// Every die lands high: each 1d4 is a 4.
		await withDice(everyDie(4, 4), () => advanceHazards(canvas.scene));
		const card = await newMessage(count, (message) => message.content.includes(loc("spycraft.area.roundTitle")), "the round's hazard card");
		expect(hazardOf().squares, "no spread").toHaveLength(1);
		expect(hazardOf().damage, "1 less on the 4").toBe(11);
		expect(hazardsOf(thugToken.actor).burning.damage, "the Thug's thermite too").toBe(11);
		expect(card.content).toContain(loc("spycraft.quirks.thermiteFades", { name: "Smoke thermite", damage: 11 }));
		await withDice(everyDie(3, 4), () => advanceHazards(canvas.scene));
		expect(hazardOf().damage, "no drop on a 3").toBe(11);
		stage("nothing puts it out");
		await rendered(card);
		const shown = await warningsDuring(() => clickCard(card, `[data-hazard-action=tend][data-uuid="${thugToken.actor.uuid}"]`));
		expect(shown).toContain(loc("spycraft.quirks.cantPutOut", { name: thugToken.actor.name }));
		expect(hazardsOf(thugToken.actor).burning.damage).toBe(11);
		stage("white phosphorus");
		await withDice([[1, 20]], () => afterHit(goonToken.actor, { amounts: [12], types: ["fire"], reason: "White phosphorus", lasting: "phosphorus" }, true));
		await waitFor(() => hazardsOf(goonToken.actor).burning?.lasting === "phosphorus", { message: "the second Thug alight with phosphorus" });
		const next = game.messages.size;
		await withDice(everyDie(4, 4), () => advanceHazards(canvas.scene));
		const round = await newMessage(next, (message) => message.content.includes(loc("spycraft.area.roundTitle")), "the next hazard card");
		expect(hazardsOf(goonToken.actor).burning.damage, "phosphorus doesn't fade by the die").toBe(12);
		let methods = [];
		answerDialog((_dialog, element) => {
			methods = [...element.querySelectorAll("[name=method] option")].map((option) => option.value);
			fill(element, { method: "water", times: 1 });
		});
		await rendered(round);
		// 1d6 on a 3: 3 off. The dice stay fixed until the tend's roll is made.
		await withDice(everyDie(3, 6), async () => {
			await clickCard(round, `[data-hazard-action=tend][data-uuid="${goonToken.actor.uuid}"]`);
			await waitFor(() => (hazardsOf(goonToken.actor).burning?.damage ?? 12) < 12, { message: "water to lower it" });
		});
		expect(hazardsOf(goonToken.actor).burning.damage, "water takes 3 off").toBe(9);
		for (const method of ["water", "blanket", "extinguisher"]) expect(methods, method).toContain(method);
		expect(methods, "no rolling").not.toContain("roll");
	});
});
