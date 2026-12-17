/**
 * M115: environments on the clock, and the body's chemistry. A vacuum's first-round save halves it and its air is gone
 * (p342); cold air deals its dose at the interval the temperature sets, and a Survival success doubles the wait
 * (p336); treading water past Con hours calls for a save, and a long swim for Swim checks (p120); murky water deep down
 * blinds a diver whose sight falls below 0 ft. (p353); pressure saves come each minute at 100 ft., euphoria after an
 * hour below 50 ft., and surfacing too fast brings the bends (p351–352); a fire burns at the AP the GC picks (p339);
 * the shots last on their patient, and a stimulant blocks fatigue then crashes (p285); NBC gear reads a contagion's
 * Primary Phase (p287); and a construct takes no Int damage, won't rest, and heals by Mechanics (p449).
 */
import { damageAttribute } from "../../module/actions/attribute-damage.js";
import { diveTo, giveShot, shotsOf, startExposure } from "../../module/actions/environment.js";
import { addStatus, effectsToward } from "../../module/actions/conditions.js";
import { advanceHazards, exposeTo, hazardsOf, settleContagions, startFire, startVacuum } from "../../module/actions/hazards.js";
import { rangeIncrements, sightGone } from "../../module/actions/map-reading.js";
import { rest } from "../../module/actions/rest.js";
import { rollSave } from "../../module/actions/save.js";
import { clockSettled } from "../../module/actions/scene.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { cardState } from "../../module/chat/check-card.js";
import { contagionReasons } from "../../module/rules/contagions.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, giveItems, it, makeActor, messagesSince, stage, waitFor } from "./harness.js";
import {
	SLOW, advanceClock, clickCard, everyDie, fillNext, linked, loc, newMessage, tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

const { HOSTILE } = CONST.TOKEN_DISPOSITIONS;

/** A save card posted since `count` whose consequence is of a type. */
const saveCard = (count, type, what = `the ${type} save`) => newMessage(count, (message) => cardState(message)?.save?.consequence?.type === type, what);

/** Advance the clock and wait for the GC's tick to finish. */
async function tick(seconds) {
	await advanceClock(seconds);
	await clockSettled();
}

/** An environment card with a button of an action, posted since `count`. */
const environmentCard = (count, what) => newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.environmentCard, what);

describe("m115 environments on the clock", () => {
	it("a vacuum's first-round save halves it, the air goes, and air again ends it (p342)", async () => {
		const special = await makeActor("npc", { name: "Smoke Spacer", ...linked, system: { category: "special" } });
		const standard = await makeActor("npc", { name: "Smoke Crewman", ...linked, system: { category: "standard" } });
		await viewScene([{ actor: special, x: 2, y: 2, disposition: HOSTILE }, { actor: standard, x: 4, y: 2, disposition: HOSTILE }]);
		await startVacuum([special, standard], "2d6");
		expect(hazardsOf(special).vacuum, "the vacuum kept").toEqual({ dice: "2d6", rounds: 0, total: 0 });
		expect(special.statuses.has("holdingBreath"), "holding their breath").toBe(true);
		stage("the first round");
		const count = game.messages.size;
		await withDice(everyDie(6, 6), () => advanceHazards(canvas.scene));
		const save = await saveCard(count, "vacuum");
		expect(cardState(save).dc).toBe(15);
		const vitality = special.system.vitality.value;
		// Every d6 a 6: 12, which a success halves to 6.
		await clickCard(save, "[data-check-action=resolve]");
		await waitFor(() => hazardsOf(special).vacuum?.total > 0, { message: "the vacuum's damage" });
		const total = hazardsOf(special).vacuum.total;
		expect(total === 6 || total === 12, `halved on a success, whole on a failure (${total})`).toBe(true);
		expect(special.system.vitality.value).toBeLessThan(vitality);
		expect(hazardsOf(standard).vacuum.rounds, "the standard NPC's round").toBe(1);
		stage("air again");
		const { endVacuum } = await import("../../module/actions/hazards.js");
		await endVacuum(special);
		expect(hazardsOf(special).vacuum, "the vacuum gone").toBe(null);
		expect(special.statuses.has("holdingBreath"), "breathing again").toBe(false);
	});

	it("cold air at 0°F deals a dose every 10 minutes, and a Survival success doubles the wait (p336)", async () => {
		// A Soldier with 4 Survival ranks and Wis 16, so a result may pass 20 (an untrained check's cap is 15).
		const agent = await makeActor("agent", { name: "Smoke Mountaineer", system: { attributes: { wis: { base: 16 } } } });
		const [soldier] = await giveItems(agent, "classes", "Soldier");
		await agent.update({ "system.advancement": [{ class: soldier.id, vitality: 0, attribute: "" }], "system.skills.survival.bought": [4] });
		expect(agent.system.skills.survival.ranks).toBe(4);
		await startExposure([agent], { kind: "cold", medium: "air", degrees: 0, dice: "1d4" });
		const start = game.time.worldTime;
		expect(agent.getFlag(SYSTEM_ID, "environment").next, "the first dose in 10 minutes").toBe(start + 600);
		const count = game.messages.size;
		await tick(600);
		const card = await environmentCard(count, "the dose card");
		expect(card.content).toContain(loc("spycraft.damageTypes.cold"));
		await waitFor(() => agent.getFlag(SYSTEM_ID, "environment")?.doses === 1, { message: "one dose dealt" });
		stage("the Survival check");
		const before = game.messages.size;
		fillNext({});
		const check = await withDice([[20, 20]], async () => {
			await clickCard(card, "[data-environment-action=survival]");
			return newMessage(before, (message) => cardState(message)?.exposureSurvival, "the Survival check");
		});
		expect([cardState(check).check ?? "", cardState(check).attribute], "an untyped Survival (Wis) check").toEqual(["", "wis"]);
		await waitFor(() => agent.getFlag(SYSTEM_ID, "environment")?.next === start + 600 + 1200, {
			message: `the next dose 20 minutes on (${JSON.stringify(agent.getFlag(SYSTEM_ID, "environment"))}, ${JSON.stringify(cardState(game.messages.get(check.id)))})`
		});
		const { endExposure } = await import("../../module/actions/environment.js");
		await endExposure(agent);
		expect(agent.getFlag(SYSTEM_ID, "environment") ?? null).toBe(null);
	}, SLOW);

	it("treading water past Con hours calls for a Fortitude save, and an hour's treading a Swim check (p120)", async () => {
		const agent = await makeActor("agent", { name: "Smoke Treader", system: { attributes: { con: { base: 10 } } } });
		await addStatus(agent, "treading");
		await waitFor(() => agent.getFlag(SYSTEM_ID, "swim")?.mode === "tread", { message: "the treading recorded" });
		const count = game.messages.size;
		await tick(10 * 3600);
		const save = await saveCard(count, "tread", "the save to keep treading");
		expect(cardState(save).dc).toBe(10);
		const tiring = await environmentCard(count, "the Swim checks' card");
		expect(tiring.content).toContain(loc("spycraft.environment.swim.tiring.tread", { name: agent.name, count: 10, dc: 20, damage: "1d4" }));
		expect(agent.getFlag(SYSTEM_ID, "swim")).toEqual({ mode: "tread", since: agent.getFlag(SYSTEM_ID, "swim").since, checks: 10, saves: 1 });
	}, SLOW);

	it("murky water 130 ft. down blinds a diver whose sight falls below 0 ft. (p353)", async () => {
		const agent = await makeActor("agent", { name: "Smoke Diver", ...linked, system: { attributes: { wis: { base: 10 } } } });
		await viewScene([{ actor: agent, x: 2, y: 2 }]);
		await canvas.scene.setFlag(SYSTEM_ID, "water", { clarity: "murky" });
		await diveTo([agent], 20);
		await waitFor(() => agent.statuses.has("underwater"), { message: "underwater" });
		// Murky (−20 ft.) and 1–30 ft. (−20 ft.): 60 ft. left.
		expect(rangeIncrements(agent)).toEqual({ visual: 60, hearing: 30, blinded: false });
		expect(sightGone(agent)).toBe(false);
		await diveTo([agent], 130);
		expect(rangeIncrements(agent).blinded, "−20 and −100 ft. take 120 off 100").toBe(true);
		const mods = effectsToward(agent, null);
		expect(mods.caps.VIS, "blinded's cap").toBe(-20);
		expect(mods.caps.HER, "underwater's Hearing cap").toBe(-20);
		expect(mods.vulnerable, "vulnerable as blinded is").toBe(true);
	});

	it("pressure saves come each minute at 100 ft., euphoria after an hour below 50 ft., and a quick ascent brings the bends (p351–352)", async () => {
		const agent = await makeActor("agent", { name: "Smoke Frogman", ...linked });
		await viewScene([{ actor: agent, x: 2, y: 2 }]);
		await diveTo([agent], 120);
		let count = game.messages.size;
		await tick(60);
		const pressure = await saveCard(count, "pressure", "the pressure save");
		expect(cardState(pressure).dc).toBe(15);
		expect(cardState(pressure).save.consequence.damage).toBe("3d6");
		stage("euphoria at 60 ft.");
		await diveTo([agent], 60);
		await tick(3601);
		await waitFor(() => agent.statuses.has("euphoric"), { message: "euphoric" });
		stage("the bends");
		await agent.setFlag(SYSTEM_ID, "dive", { depth: 150, since: game.time.worldTime - 7200, deepest: 150, pressure: null, euphoric: true });
		count = game.messages.size;
		const { postCard } = await import("../../module/chat/cards.js");
		const card = await postCard(agent, "<p>dive</p>", { flags: { environmentCard: { actor: agent.uuid, kind: "dive" } } });
		fillNext({ value: 10 });
		await clickCard(card, "[data-environment-action=ascend]");
		// The flag is written first, then the status: wait for both.
		await waitFor(() => hazardsOf(agent).bends && agent.statuses.has("stunned"), { message: "the bends, and stunned by them" });
		expect(agent.statuses.has("underwater"), "surfaced").toBe(false);
		const vitality = agent.system.vitality.value;
		await withDice(everyDie(3, 6), () => advanceHazards(canvas.scene));
		await waitFor(() => agent.system.vitality.value < vitality, { message: "the bends' damage" });
		const { endBends } = await import("../../module/actions/hazards.js");
		await endBends(agent);
		expect(hazardsOf(agent).bends).toBe(false);
		expect(messagesSince(count).length).toBeGreaterThan(0);
	}, SLOW);

	it("a fire burns at the AP the GC picks from Table 5.7 (p339)", async () => {
		const agent = await makeActor("agent", { name: "Smoke Fireman", ...linked });
		await viewScene([{ actor: agent, x: 2, y: 2 }]);
		fillNext({ damage: 12, ap: "24" });
		await startFire({ scene: canvas.scene, name: "Thermite fire", squares: [{ x: 6, y: 6 }], damage: 12 });
		const region = await waitFor(() => canvas.scene.regions.find((entry) => entry.getFlag(SYSTEM_ID, "hazards")?.kind === "fire"), { message: "the fire" });
		expect(region.getFlag(SYSTEM_ID, "hazards").ap).toBe(24);
	});

	it("an antibiotic adds +2 against disease for days; a stimulant blocks fatigue for 4 hours, then crashes (p285)", async () => {
		const agent = await makeActor("agent", { name: "Smoke Medic" });
		const plain = await withDice([[10, 20]], () => rollSave(agent, "fortitude", { against: ["disease"] }));
		await giveShot(agent, "antibiotic");
		expect(shotsOf(agent).antibiotic).toBeGreaterThan(game.time.worldTime);
		const helped = await withDice([[10, 20]], () => rollSave(agent, "fortitude", { against: ["disease", "primary"] }));
		expect(cardState(helped).bonus - cardState(plain).bonus, "+2 gear against disease").toBe(2);
		const poison = await withDice([[10, 20]], () => rollSave(agent, "fortitude", { against: ["poison"] }));
		expect(cardState(poison).bonus, "nothing against poison").toBe(cardState(plain).bonus);
		stage("the stimulant");
		await giveShot(agent, "stimulant");
		expect(agent.statuses.has("stimulated")).toBe(true);
		await addStatus(agent, "fatigued");
		expect(agent.statuses.has("fatigued"), "no fatigue while it lasts").toBe(false);
		const count = game.messages.size;
		await tick(4 * 3600);
		await waitFor(() => agent.statuses.has("fatigued") && !agent.statuses.has("stimulated"), { message: "worn off and fatigued" });
		const crash = await saveCard(count, "stimulantCrash", "the crash's save");
		expect(cardState(crash).dc).toBe(15);
	}, SLOW);

	it("NBC gear adds its Level's bonus against a contagion's Primary Phase, unasked (p287)", async () => {
		const agent = await makeActor("agent", { name: "Smoke Hazmat" });
		const [suit] = await giveItems(agent, "armor", "NBC Gear, Level 4");
		await suit.update({ "system.worn": true });
		// Its gas mask comes with it and is worn too (+4 against contagion, p286–287): every roll counts it.
		const { arrivalsSettled } = await import("../../module/actions/gear-arrivals.js");
		await arrivalsSettled();
		const primary = await withDice([[10, 20]], () => rollSave(agent, "fortitude", { against: contagionReasons({ contagion: "basic.lethalPoison", stage: "primary" }), consequence: { type: "contagion" } }));
		const secondary = await withDice([[10, 20]], () => rollSave(agent, "fortitude", { against: contagionReasons({ contagion: "basic.lethalPoison", stage: "secondary" }), consequence: { type: "contagion" } }));
		expect(cardState(primary).bonus - cardState(secondary).bonus, "+10 against the Primary Phase only").toBe(10);
		stage("a running contagion's save");
		await exposeTo(agent, "basic.lethalPoison", "smoke");
		const hazards = hazardsOf(agent);
		hazards.contagions[0].due = game.time.worldTime;
		await agent.setFlag(SYSTEM_ID, "hazards", hazards);
		const count = game.messages.size;
		await withDice([[10, 20]], () => settleContagions([agent]));
		const card = await saveCard(count, "contagion", "the contagion's save");
		expect(cardState(card).save.against).toEqual(["poison", "primary"]);
		// One dose: no dose penalty, so the bonus is the Primary Phase's, +10 and all.
		expect(cardState(card).bonus).toBe(cardState(primary).bonus);
	});

	it("a construct takes no Int damage, won't rest, and heals by a Mechanics check in place of First Aid (p449)", async () => {
		const robot = await makeActor("npc", { name: "Smoke Robot", ...linked, system: { category: "special", qualities: [{ key: "construct", rank: 1, choice: "" }] } });
		const agent = await makeActor("agent", { name: "Smoke Engineer", ...linked });
		expect(robot.system.construct, "a construct").toBe(true);
		const lines = await damageAttribute(robot, { attribute: "int", amount: 2 });
		expect(robot.system.attributeDamage.int.temporary, "no Int damage").toBe(0);
		expect(lines[0]).toBe(loc("spycraft.damage.constructImmune", { name: robot.name, attribute: loc("spycraft.attributes.int") }));
		const rested = await rest(robot);
		expect(rested instanceof ChatMessage, "rest refused").toBe(false);
		await robot.update({ "system.vitality.value": Math.max(0, robot.system.vitality.max - 5) });
		await viewScene([{ actor: agent, x: 2, y: 2 }, { actor: robot, x: 3, y: 2 }]);
		await tokensDrawn(agent, robot);
		tokenOf(robot).setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		const warned = [];
		const warn = ui.notifications.warn;
		ui.notifications.warn = (text, ...rest) => { warned.push(String(text)); return warn.call(ui.notifications, text, ...rest); };
		// Only the Mechanics check's dialog: asked for by name on a construct, First Aid is Mechanics from the start.
		fillNext({});
		try {
			await withDice([[15, 20]], () => rollSkillCheck(agent, "medicine", { check: "firstAid" }));
		} finally {
			ui.notifications.warn = warn;
		}
		const seen = () => messagesSince(count).map((message) => JSON.stringify({ skill: cardState(message)?.skill, check: cardState(message)?.check, standIn: cardState(message)?.standIn, text: message.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 120) }));
		const card = await waitFor(() => messagesSince(count).find((message) => cardState(message)?.standIn === "medicine.firstAid"), { message: "the Mechanics check in its place" })
			.catch((error) => { throw new Error(`${error.message}: ${seen().join("; ")}; warned ${warned.join(" | ")}; targets ${[...game.user.targets].map((token) => token.name)}`); });
		expect(cardState(card).skill).toBe("mechanics");
		expect(cardState(card).apply?.kind).toBe("firstAid");
	});
});
