/**
 * M144: GC events and NPCs. Nature's Fury's weather on the scene and its clock, the wind's attack penalty and Speed
 * loss, an earthquake's status and its save each round, a lightning strike, volcanic gas, a runaway vehicle's rams, the
 * join roll offered as a fight starts, a Responsibility's scenes and hurt, wire fu's fall, a mount's riders and a
 * trained animal's errands (p402–459).
 */
import { attackOptions } from "../../module/actions/attack/options.js";
import { currentMission } from "../../module/actions/campaign.js";
import { bringEvent, bringWeather, eventState } from "../../module/actions/events.js";
import { changeMission } from "../../module/actions/mission.js";
import { commandAnimal } from "../../module/actions/npc-play.js";
import { applyDamage } from "../../module/actions/damage.js";
import { clockSettled, endScene } from "../../module/actions/scene.js";
import { cardState } from "../../module/chat/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, it, makeActor, messagesSince, stage, waitFor } from "./harness.js";
import {
	clickCard, everyDie, fight, fillNext, flagOf, linked, loc, makePlayer, newMessage, releaseTargets, setSetting, setting, tokenOf, tokensDrawn,
	viewScene, warnedBy, withDice, SLOW
} from "./helpers.js";

/** An agent a player owns, with a linked token, so it's one of the team. */
async function ownedAgent(data = {}) {
	const user = await makePlayer();
	return makeActor("agent", foundry.utils.mergeObject({ ownership: { [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER }, ...linked }, data));
}

/** The event card posted since `count`. */
const eventCard = (count) => newMessage(count, (message) => eventState(message), "the event card");

/** A Nature's Fury card of an intensity, free. */
async function furyCard(fury) {
	const count = game.messages.size;
	await bringEvent("naturesFury", { fury, prompted: true });
	return eventCard(count);
}

/** The wind's arrow over the map, if it's drawn. */
const windArrow = () => document.getElementById(`${SYSTEM_ID}-wind-arrow`);

/** The save cards posted since `count`. */
const savesSince = (count) => messagesSince(count).filter((message) => cardState(message)?.save);

/** What a hurled attack's assembly adds up from the attacker's feats, the wind among them. */
const hurledFeats = (actor) => attackOptions(actor, {
	system: undefined, category: "hurled", kind: "hurled", attribute: "dex", ranged: true, adjacent: false, target: null, distancePenalty: 0,
	guide: null, unlocked: false, guided: null, delay: 0, rules: { modifiers: [], effects: {} },
	choices: { aim: false, brace: false, intoMelee: false, outOfMelee: false, flanking: false }
}).feats;

describe("m144-events", () => {
	it("a strong wind sets the scene's weather, costs hurled attacks and Speed, and clears when the clock passes it (p404)", async () => {
		const agent = await ownedAgent();
		const scene = await viewScene([{ actor: agent }]);
		const speed = agent.system.speed;
		const card = await furyCard("wind.strong");
		expect(eventState(card).controls).toContain("setWeather");
		fillNext({ choice: "e" });
		await clickCard(card, "[data-event-action=setWeather]");
		await waitFor(() => scene.getFlag(SYSTEM_ID, "weather.wind") === "strong", { message: "the strong wind on the scene" });
		expect(scene.getFlag(SYSTEM_ID, "weather.windTo"), "blowing east").toBe("e");
		await waitFor(() => agent.system.speed === speed - 10, { message: "Speed 10 ft. lower" });
		expect(hurledFeats(agent).map((modifier) => modifier.value)).toContain(-6);
		const held = scene.getFlag(SYSTEM_ID, "furyWeather");
		expect(held.ends - held.start).toBe(eventState(card).duration.count * 3600);
		// Halfway, the GC is asked to roll whether it worsens; at the end it's gone.
		const count = game.messages.size;
		await game.time.advance(held.halfway - game.time.worldTime + 1);
		await clockSettled();
		const halfway = await newMessage(count, (message) => flagOf(message, "furyHalfway"), "the halfway note");
		expect(flagOf(halfway, "furyHalfway").key).toBe("strong");
		await game.time.advance(held.ends - game.time.worldTime + 1);
		await clockSettled();
		await waitFor(() => !scene.getFlag(SYSTEM_ID, "weather.wind") && !scene.getFlag(SYSTEM_ID, "furyWeather"), { message: "the wind cleared" });
		expect(scene.getFlag(SYSTEM_ID, "weather.windTo"), "its direction cleared with it").toBeFalsy();
		expect(windArrow(), "no arrow once it's gone").toBe(null);
		await waitFor(() => agent.system.speed === speed, { message: "Speed back" });
		expect(hurledFeats(agent).some((modifier) => modifier.value === -6), "no wind penalty").toBe(false);
	}, SLOW);

	it("a tornado refuses a player's hurled attack and leaves only the bonus step (p404)", async () => {
		const agent = await ownedAgent();
		const scene = await viewScene([{ actor: agent }]);
		await scene.update({ [`flags.${SYSTEM_ID}.weather.wind`]: "tornado" });
		await waitFor(() => agent.system.speed === 0, { message: "no Speed but the bonus step" });
		const { windBars } = await import("../../module/actions/attack/options.js");
		expect(windBars(agent, { ranged: true, kind: "hurled", category: "hurled" }), "hurled barred").toBe(true);
		expect(windBars(agent, { ranged: true, kind: "firearm", category: "handgun" }), "firearms may fire").toBe(false);
	}, SLOW);

	it("a linked agent's Speed follows the wind of the scene their token stands on, whichever scene is viewed (p404)", async () => {
		const agent = await ownedAgent();
		const speed = agent.system.speed;
		const windy = await viewScene([{ actor: agent }]);
		await windy.update({ [`flags.${SYSTEM_ID}.weather.wind`]: "strong" });
		await waitFor(() => agent.system.speed === speed - 10, { message: "Speed 10 ft. lower in the wind" });
		// Another scene on the canvas: the agent still stands in the wind, as every client sees it.
		await viewScene([]);
		expect(agent.system.speed, "still in the wind").toBe(speed - 10);
		// Their token taken off the windy scene, they're out of it; put back, in it again.
		const token = windy.tokens.find((each) => each.actorId === agent.id);
		const data = token.toObject();
		await token.delete();
		await waitFor(() => agent.system.speed === speed, { message: "Speed back off the windy scene" });
		await windy.createEmbeddedDocuments("Token", [data]);
		await waitFor(() => agent.system.speed === speed - 10, { message: "Speed lower again back on it" });
	}, SLOW);

	it("the wind's arrow points the way it blows, a failed save blows a character that way, and a sailing vehicle's heading follows its token (p297, p403–404)", async () => {
		const agent = await ownedAgent();
		const boat = await makeActor("vehicle", {
			...linked, name: "Smoke sloop", system: { vehicleType: "standardWater", size: "L (1×3, D 3 ft.)", occupancy: "1+3", mph: "6/50", accelerationTurning: "4/3", qualities: "WND" }
		});
		const scene = await viewScene([{ actor: agent }, { actor: boat, x: 12, y: 10 }]);
		const card = await furyCard("wind.strong");
		fillNext({ choice: "e" });
		await clickCard(card, "[data-event-action=setWeather]");
		await waitFor(() => scene.getFlag(SYSTEM_ID, "weather.windTo") === "e", { message: "the wind blowing east" });
		// Every user sees the arrow: east, the canvas's 0°, is the up arrow turned a quarter.
		const arrow = await waitFor(() => windArrow(), { message: "the wind's arrow" });
		expect(arrow.querySelector(".spycraft-wind-arrow__icon").style.transform).toBe("rotate(90deg)");
		expect(arrow.textContent).toContain(loc("spycraft.events.weather.directions.e"));
		expect(arrow.dataset.tooltip).toContain("−10");

		stage("a failed save blows them east");
		tokenOf(agent).control({ releaseOthers: true });
		const count = game.messages.size;
		// The save rolls after the click's answered, so the dice stay fixed until the push.
		await withDice(everyDie(1), async () => {
			await clickCard(card, "[data-event-action=applyFury]");
			await waitFor(() => messagesSince(count).some((message) => message.content.includes(`${loc("spycraft.events.weather.directions.e")} (p403–404)`)), { message: "the push names the way" });
		});

		stage("the sloop's heading follows its token");
		const token = tokenOf(boat).document;
		await token.update({ x: token.x + 300 });
		await waitFor(() => boat.system.wind.heading === "with", { message: "sailing east, with the wind" });
		await token.update({ x: token.x - 600 });
		await waitFor(() => boat.system.wind.heading === "against", { message: "sailing west, against it" });
		await token.update({ y: token.y + 300 });
		await waitFor(() => boat.system.wind.heading === "across", { message: "sailing south, across it" });

		stage("a light wind shows no arrow");
		await scene.update({ [`flags.${SYSTEM_ID}.weather.wind`]: "light" });
		await waitFor(() => !windArrow(), { message: "the arrow gone in a light wind" });
	}, SLOW);

	it("rain set as snow worsens toward a blizzard, and fog sets Table 5.14's fog (p403)", async () => {
		const agent = await ownedAgent();
		const scene = await viewScene([{ actor: agent }]);
		const card = await furyCard("rainSnow.storm");
		fillNext({ choice: "snow" });
		await clickCard(card, "[data-event-action=setWeather]");
		await waitFor(() => scene.getFlag(SYSTEM_ID, "weather.storm") === "snowstorm", { message: "a snowstorm" });
		expect(scene.getFlag(SYSTEM_ID, "weather.fall")).toBe("snow");
		await waitFor(() => eventState(game.messages.get(card.id)).snow === true, { message: "the card knows it's snow" });
		const fog = await furyCard("fog.dense");
		await clickCard(fog, "[data-event-action=setWeather]");
		await waitFor(() => scene.getFlag(SYSTEM_ID, "weather.fog") === "dense", { message: "dense fog" });
		// The fog's card replaces the storm's: what the storm set gives way.
		await waitFor(() => !scene.getFlag(SYSTEM_ID, "weather.storm"), { message: "the storm gone" });
		expect(scene.getFlag(SYSTEM_ID, "weather.fall"), "the snow gone with it").toBeFalsy();
	}, SLOW);

	it("an earthquake leaves its penalty as a status and calls its save again each round (p403)", async () => {
		const agent = await ownedAgent();
		await viewScene([{ actor: agent }]);
		const token = tokenOf(agent);
		token.control({ releaseOthers: true });
		const card = await furyCard("earthquake.minor");
		const count = game.messages.size;
		await withDice(everyDie(20), async () => {
			await clickCard(card, "[data-event-action=applyFury]");
			await waitFor(() => agent.statuses.has("quaking") && savesSince(count).length >= 1, { message: "quaking, and the first save" });
		});
		const effect = agent.effects.find((entry) => entry.statuses.has("quaking"));
		expect(effect.getFlag(SYSTEM_ID, "adds")?.attack).toBe(-4);
		expect(effect.getFlag(SYSTEM_ID, "fury")?.key).toBe("minor");
		const combat = await fight([token]);
		await combat.startCombat();
		const before = game.messages.size;
		await withDice(everyDie(20), async () => {
			await combat.nextRound();
			await waitFor(() => savesSince(before).length >= 1, { message: "the quake's save as the round starts" });
		});
	}, SLOW);

	it("a direct lightning strike burns the target and leaves them sprawled (p403)", async () => {
		const agent = await ownedAgent();
		await viewScene([{ actor: agent }]);
		await tokensDrawn(agent);
		tokenOf(agent).setTarget(true, { releaseOthers: true });
		const card = await furyCard("lightning.direct");
		expect(eventState(card).controls).toContain("strike");
		const vitality = agent.system.vitality.value;
		await clickCard(card, "[data-event-action=strike]");
		await waitFor(() => agent.statuses.has("sprawled") && agent.system.vitality.value < vitality, { message: "struck down" });
		await waitFor(() => !eventState(game.messages.get(card.id)).controls.includes("strike"), { message: "once a card" });
		releaseTargets();
	}, SLOW);

	it("volcanic poison gas exposes the selected to its contagion (p404)", async () => {
		const agent = await ownedAgent();
		await viewScene([{ actor: agent }]);
		tokenOf(agent).control({ releaseOthers: true });
		// Poison gas comes only from a worsening eruption, so its card is posted as a worsening posts it.
		const count = game.messages.size;
		await bringWeather("volcano", "poisonGas", { source: "Smoke" });
		const card = await eventCard(count);
		await clickCard(card, "[data-event-action=applyFury]");
		await waitFor(() => (agent.getFlag(SYSTEM_ID, "hazards")?.contagions ?? []).some((entry) => entry.contagion === "nature.volcanicGas"), { message: "exposed to the gas" });
	}, SLOW);

	it("a runaway vehicle rams the selected as a ram against Defense, posting its collision damage (p402, Q13)", async () => {
		const agent = await ownedAgent();
		await viewScene([{ actor: agent }]);
		tokenOf(agent).control({ releaseOthers: true });
		await setSetting("gcActionDice", 6);
		const count = game.messages.size;
		await withDice([[1, 4]], () => bringEvent("hazard", { hazard: "runawayVehicle", dice: 1, agent: agent.id, vehicleSize: "L", mph: 30 }));
		const card = await eventCard(count);
		expect(eventState(card).runaway).toEqual({ count: 1, bonus: eventState(card).runaway.bonus, size: "L", mph: 30, grade: 2 });
		const before = game.messages.size;
		await withDice(everyDie(20), async () => {
			await clickCard(card, "[data-event-action=runaway]");
			const damage = await newMessage(before, (message) => flagOf(message, "damage")?.target === agent.uuid, "the collision's damage card");
			expect(flagOf(damage, "damage").formula).toBe("3d6");
		});
	}, SLOW);

	it("a fight starting offers the GC the join roll for the NPCs beside it, and not for those in it (p459)", async () => {
		const agent = await ownedAgent();
		const [watcher, villain] = await Promise.all([
			makeActor("npc", { name: "Smoke Onlooker" }),
			makeActor("npc", { name: "Smoke Villain", system: { qualities: [{ key: "mastermind", rank: 1, choice: "" }] } })
		]);
		await viewScene([{ actor: agent }, { actor: watcher }, { actor: villain }]);
		const combat = await fight([tokenOf(agent)]);
		const count = game.messages.size;
		await combat.startCombat();
		const card = await newMessage(count, (message) => flagOf(message, "joinCombat"), "the join card");
		const listed = flagOf(card, "joinCombat").npcs.map((entry) => entry.name);
		expect(listed).toContain("Smoke Onlooker");
		expect(listed.includes("Smoke Villain"), "villains ignore disposition").toBe(false);
		const before = game.messages.size;
		await clickCard(card, "[data-join-combat=join]");
		await newMessage(before, (message) => message.speaker?.actor === watcher.id || message.content.includes("Smoke Onlooker"), "the join roll");
		await waitFor(() => flagOf(game.messages.get(card.id), "joinCombat").npcs.every((entry) => entry.rolled), { message: "rolled once" });
	}, SLOW);

	it("a Responsibility lingers its scenes, and a hit on it flags the team's exposure (p402)", async () => {
		const agent = await ownedAgent();
		await viewScene([{ actor: agent }]);
		await setSetting("gcActionDice", 6);
		await setSetting("exposureFlags", true);
		await changeMission((ledger) => { ledger.exposure = [...new Set([...(ledger.exposure ?? []), "honorCode"])]; });
		const count = game.messages.size;
		await bringEvent("responsibility", { scenes: 2, hunters: 1 });
		const card = await eventCard(count);
		await clickCard(card, "[data-event-action=bringCast]");
		const ward = await waitFor(() => game.actors.find((actor) => actor.getFlag(SYSTEM_ID, "eventCast")?.role === "responsibility"), { message: "the Responsibility made" });
		await waitFor(() => (setting("eventLog")?.responsibilities ?? []).some((entry) => entry.actor === ward.uuid), { message: "its scenes logged" });
		const before = game.messages.size;
		await applyDamage(ward, { amounts: [3], types: ["lethal"], reason: "Smoke" });
		const flag = await newMessage(before, (message) => flagOf(message, "exposureFlag")?.actor === agent.uuid, "the exposure flag");
		expect(flagOf(flag, "exposureFlag").key).toBe("allowHarm");
		expect(currentMission().exposure).toContain("honorCode");
		await endScene();
		expect((setting("eventLog")?.responsibilities ?? []).length, "still here after the first scene").toBe(1);
		const ended = game.messages.size;
		await endScene();
		await newMessage(ended, (message) => message.content.includes(ward.name) && message.content.includes("p402"), "it leaves");
		expect((setting("eventLog")?.responsibilities ?? []).length).toBe(0);
		for (const actor of game.actors.filter((entry) => entry.getFlag(SYSTEM_ID, "eventCast"))) await actor.delete();
	}, SLOW);

	it("wire fu's move ending in the air offers the GC a fall from that height (p410)", async () => {
		const agent = await ownedAgent();
		await viewScene([{ actor: agent }]);
		const flight = setting("mapReadingFlight");
		await setSetting("mapReadingFlight", true);
		await setSetting("campaign", { qualities: ["wireFu"], year: null });
		try {
			const count = game.messages.size;
			await tokenOf(agent).document.move([{ x: 700, y: 500, elevation: 20 }]);
			const note = await newMessage(count, (message) => flagOf(message, "wireFuFall"), "the wire fu note");
			expect(flagOf(note, "wireFuFall").feet).toBe(20);
			// Along the roof at the same height asks nothing new; climbing higher asks again.
			const flat = game.messages.size;
			await tokenOf(agent).document.move([{ x: 800, y: 500, elevation: 20 }]);
			await tokenOf(agent).document.move([{ x: 900, y: 500, elevation: 30 }]);
			const climbed = await newMessage(flat, (message) => flagOf(message, "wireFuFall"), "the climb's note");
			expect(flagOf(climbed, "wireFuFall").feet, "no note for the move along the roof").toBe(30);
			const before = game.messages.size;
			fillNext({});
			await clickCard(note, "[data-note-action=fall]");
			const fall = await newMessage(before, (message) => flagOf(message, "fall"), "the fall card");
			expect(flagOf(fall, "fall").feet).toBe(20);
		} finally {
			await setSetting("mapReadingFlight", flight);
		}
	}, SLOW);

	it("a mount carries 2 riders a Size smaller and refuses a third (p450)", async () => {
		const riders = await Promise.all([1, 2, 3].map(() => ownedAgent()));
		const horse = await makeActor("npc", {
			name: "Smoke Horse", system: { category: "animal", qualities: [{ key: "mount", rank: 1, choice: "" }, { key: "hulking", rank: 1, choice: "" }] }
		});
		expect(horse.system.size).toBe("L");
		const warnings = await warnedBy(() => horse.update({ "system.rider": riders.map((actor) => actor.id) }), "too many riders");
		expect(warnings.length).toBeGreaterThan(0);
		expect(horse.system.rider).toEqual([riders[0].id, riders[1].id]);
	}, SLOW);

	it("a trained animal refuses to carry an item too big for it, and seeks within its scent range (p448, p452)", async () => {
		const dog = await makeActor("npc", {
			name: "Smoke Courier Dog", system: { category: "animal", qualities: [{ key: "carryOnCommand", rank: 1, choice: "" }, { key: "seekOnCommand", rank: 1, choice: "people" }] }
		});
		expect(dog.system.size).toBe("M");
		fillNext({ choice: "S" });
		const warnings = await warnedBy(() => commandAnimal(dog, "carryOnCommand"), "the item too big");
		expect(warnings.length).toBeGreaterThan(0);
		const count = game.messages.size;
		fillNext({ choice: "T" });
		await commandAnimal(dog, "carryOnCommand");
		await newMessage(count, (message) => message.speaker?.actor === dog.id, "the carry card");
		// Seek lists those its nose reaches.
		const agent = await ownedAgent();
		await viewScene([{ actor: dog, x: 5 }, { actor: agent, x: 6 }]);
		const before = game.messages.size;
		answerDialog(() => undefined);
		await commandAnimal(dog, "seekOnCommand");
		await newMessage(before, (message) => message.content.includes(agent.name) && message.content.includes("p452"), "what it smells");
	}, SLOW);
});
