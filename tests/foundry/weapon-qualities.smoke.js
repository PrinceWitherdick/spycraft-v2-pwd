/**
 * Weapon qualities, ammunition and thrown weapons (milestone M42, worker C): anti-aircraft weapons, launchers'
 * full action and −3 an increment, grenades readied one at a time and used up, darts' and shuriken's attacks, a
 * net's hold and a bola's trip, caltrops on the map, towed vehicle weapons and the threaded barrel a suppressor needs.
 */
import { defenseAgainst } from "../../module/actions/attack.js";
import { estimateTargets } from "../../module/actions/attack-estimate.js";
import { combatantOf } from "../../module/actions/initiative.js";
import { dropCaltrops } from "../../module/actions/weapon-handling.js";
import { cardState } from "../../module/chat/check-card.js";
import { CALTROPS_SPEED_FLAG } from "../../module/rules/weapon-handling.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, giveItems, importFromPack, it, makeActor, messagesSince, stage, waitFor } from "./harness.js";
import { agentWithGear, attackFromSheet, clickCard, everyDie, fight, newMessage, setDc, tokenOf, tokensDrawn, viewScene, warningKeys, withDice } from "./helpers.js";
import { cardOutcome } from "../../module/rules/check-card.js";

/** An owned item by name. */
const named = (actor, name) => actor.items.find((item) => item.name === name);

/** The agent and a sample NPC on a scene, the NPC targeted, `squares` apart. */
async function range(weapons, squares = 2) {
	stage("range: the agent");
	const agent = await agentWithGear(weapons);
	const npc = await importFromPack("npcs", "Thug");
	stage("range: the scene");
	await viewScene([
		{ actor: agent, x: 2, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY },
		{ actor: npc, x: 2 + squares, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }
	]);
	// Targeting right after the first canvas draws trips over core's target arrows; wait for them.
	const [agentToken, npcToken] = await tokensDrawn(agent, npc);
	npcToken.setTarget(true, { releaseOthers: true });
	return { agent: agentToken.actor, npc: npcToken.actor, agentToken, npcToken };
}

/** The buttons a card's extra controls show. */
const extraButtons = (message) => [...(document.querySelector(`#chat [data-message-id="${message.id}"]`)?.querySelectorAll("[data-card-extra]") ?? [])]
	.map((button) => button.dataset.cardExtra);

describe("weapon qualities", () => {
	it("an anti-aircraft weapon takes away an aircraft's Acceleration lead (p303)", async () => {
		const agent = await agentWithGear([]);
		const jet = await makeActor("vehicle", { system: { vehicleType: "performanceAir", accelerationTurning: "6/2", defenseSave: "10/+5" } });
		const car = await makeActor("vehicle", { system: { vehicleType: "standardGround", accelerationTurning: "6/2", defenseSave: "10/+5" } });
		const plain = defenseAgainst(jet, { attacker: agent });
		expect(defenseAgainst(jet, { attacker: agent, antiAircraft: true }), "the jet's Acceleration lead is gone").toBeLessThan(plain);
		// Only an aircraft loses it.
		expect(defenseAgainst(car, { attacker: agent, antiAircraft: true })).toBe(defenseAgainst(car, { attacker: agent }));
	});

	it("a rocket launcher takes −3 an increment, and its Standard Attack a full action (p317)", async () => {
		// The RPG-7's increment is 50 ft.; 120 ft. is the 3rd increment.
		const { agent, agentToken, npcToken } = await range(["RSA RPG-7"], 24);
		const [target] = estimateTargets(agent, agentToken, [{ token: npcToken, actor: npcToken.actor }]);
		const rpg = target.estimates.find((estimate) => estimate.name === "RSA RPG-7");
		expect(rpg.range?.increments).toBe(3);
		expect(rpg.range?.penalty, "−3 an increment past the first").toBe(-6);

		// Within its first increment there's no hang time, so the card posts at once.
		await npcToken.document.update({ x: 900 });
		const combat = await fight([agentToken]);
		await combat.startCombat();
		const launcher = named(agent, "RSA RPG-7");
		await withDice(everyDie(10), () => attackFromSheet(agent, launcher, {}));
		await waitFor(() => combatantOf(agent)?.system.spent === 3, { message: `a half action to draw and a full one to fire (${combatantOf(agent)?.system.spent})` });
	});

	it("a suppressor needs a threaded barrel (p304, Table 4.60)", async () => {
		const agent = await agentWithGear(["Glock 17, 9mm P", "Makarov PB, 9×18mm Makarov"]);
		const glock = named(agent, "Glock 17, 9mm P");
		const [suppressor] = await giveItems(agent, "upgrades", "Suppressor, handgun (removable)");
		await suppressor.update({ "system.installedIn": glock.id });
		await waitFor(() => warningKeys(agent).includes("spycraft.warnings.upgradeQuality"), { message: "the warning for a Glock without a threaded barrel" });
		const makarov = named(agent, "Makarov PB, 9×18mm Makarov");
		await agent.items.get(suppressor.id).update({ "system.installedIn": makarov.id });
		await waitFor(() => !warningKeys(agent).includes("spycraft.warnings.upgradeQuality"), { message: "no warning on the Makarov, which has TBR" });
	});

	it("a towable vehicle weapon costs 25% more towed (p304)", async () => {
		const agent = await agentWithGear([]);
		const [flamethrower] = await giveItems(agent, "upgrades", "Flamethrower, light");
		expect(flamethrower.system.mounts).toEqual(["towed"]);
		expect(flamethrower.system.mountedCost).toBe(2);
		await flamethrower.update({ "system.mount": "towed" });
		const towed = agent.items.get(flamethrower.id);
		expect(towed.system.mountedCost).toBe(3);
		expect(towed.system.mountedStreetValue).toBe("R$12,500");
	});
});

describe("thrown weapons", () => {
	it("a grenade is readied with a half action, used up when thrown, and the next isn't in hand (p306)", async () => {
		const { agent, agentToken } = await range(["Grenade, fragmentation (×3)"], 4);
		const combat = await fight([agentToken]);
		await combat.startCombat();
		const grenade = named(agent, "Grenade, fragmentation (×3)");
		await withDice(everyDie(10), () => attackFromSheet(agent, grenade, {}));
		await waitFor(() => agent.items.get(grenade.id)?.system.quantity === 2, { message: "one grenade gone" });
		const left = agent.items.get(grenade.id);
		expect(left.name).toBe("Grenade, fragmentation (×2)");
		expect(left.system.ready, "the next grenade isn't in hand").toBe("stowed");
		await waitFor(() => combatantOf(agent)?.system.spent === 2, { message: `a half action to ready it and one to throw it (${combatantOf(agent)?.system.spent})` });
	});

	it("darts make 2 Standard Attacks in one half action, a dart each (p306)", async () => {
		const { agent } = await range(["Dart"], 2);
		const dart = named(agent, "Dart");
		const loaded = dart.system.ammoState.loaded;
		const count = game.messages.size;
		await withDice(everyDie(10), () => attackFromSheet(agent, dart, {}));
		await waitFor(() => messagesSince(count).filter((message) => cardState(message)?.attack).length === 2, { message: "two attack cards" });
		await waitFor(() => agent.items.get(dart.id).system.ammoState.loaded === loaded - 2, { message: "two darts thrown" });
	});

	it("a net's hit leaves its target held, with no damage to roll (p307)", async () => {
		const { agent, npc } = await range(["Net (×2)"], 1);
		const net = named(agent, "Net (×2)");
		const card = await withDice(everyDie(19), () => attackFromSheet(agent, net, {}));
		// An untrained net throw may still miss; the GC's DC makes it a hit.
		await setDc(card, 1);
		const state = () => cardState(game.messages.get(card.id));
		await waitFor(() => extraButtons(card).includes("weaponHold"), {
			message: `the net's button (${JSON.stringify({ outcome: cardOutcome(state()).success, dc: state().dc, hitStatus: state().attack.hitStatus, noDamage: state().attack.noDamage })})`
		});
		expect(document.querySelector(`#chat [data-message-id="${card.id}"] [data-check-action="damage"]`), "no damage to roll").toBe(null);
		await clickCard(card, "[data-card-extra=weaponHold]");
		await waitFor(() => npc.statuses.has("held"), { message: "the target held" });
	});

	it("a bola's hit trips its target: a Trip contest with the attack result (p307)", async () => {
		const { agent } = await range(["Bola (×3)"], 2);
		const bola = named(agent, "Bola (×3)");
		const card = await withDice(everyDie(19), () => attackFromSheet(agent, bola, {}));
		await waitFor(() => extraButtons(card).includes("weaponTrip"), { message: "the bola's button" });
		const count = game.messages.size;
		await clickCard(card, "[data-card-extra=weaponTrip]");
		const contest = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.contest?.maneuver === "trip", "the Trip contest");
		const result = cardOutcomeOf(card);
		const side = await newMessage(count, (message) => cardState(message)?.contest?.message === contest.id, "the attack's side of it");
		expect(cardOutcomeOf(side), "the acting side's check is the attack result").toBe(result);
	});

	it("caltrops cover a square: a second set adds nothing, and stepping in makes a Reflex save (p307)", async () => {
		const agent = await agentWithGear([]);
		const npc = await makeActor("npc", { name: "Smoke Runner", prototypeToken: { actorLink: true } });
		await viewScene([{ actor: agent, x: 2, y: 5 }, { actor: npc, x: 2, y: 8 }]);
		const point = { x: 650, y: 850 };
		const region = await dropCaltrops({ actor: agent, point, name: "Caltrops, 1 set (×3)" });
		expect(Boolean(region?.getFlag(SYSTEM_ID, "caltrops")), "a caltrops Region").toBe(true);
		expect(await dropCaltrops({ actor: agent, point, name: "Caltrops, 1 set (×3)" }), "no second Region").toBe(null);
		const count = game.messages.size;
		await tokenOf(npc).document.update({ x: 600, y: 800 });
		const save = await newMessage(count, (message) => cardState(message)?.save?.consequence?.type === "caltrops", "the Reflex save");
		expect(cardState(save).dc).toBe(12);
		// Failing it slows them to the end of the scene.
		const speed = npc.system.speed;
		await npc.setFlag(SYSTEM_ID, CALTROPS_SPEED_FLAG, String(game.settings.get(SYSTEM_ID, "sceneCount")));
		await waitFor(() => npc.system.speed === Math.max(0, speed - 5), { message: `5 ft. off its Speed (${speed} → ${npc.system.speed})` });
	});
});

/** A check card's result. */
function cardOutcomeOf(message) {
	const state = cardState(message);
	return state.natural + state.bonus + (state.boosts ?? []).reduce((sum, value) => sum + value, 0);
}
