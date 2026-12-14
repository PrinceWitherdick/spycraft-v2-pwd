/**
 * M142: combat, injuries and conditions, played through the system's own documents. Critical injuries healing before
 * a mission and over a month's rest (Table 5.5, p334), what rest ends (p343–344), a won Taunt's must-attack (p363), a
 * full-action check split over two rounds (p326), enraged and fixated compulsions (p343), invisibility lost to rain
 * (p344), ice's Balance check and stairs as diagonal movement (Table 5.3, p327), an attack from hiding on an unaware
 * target (p344), height above a fire (p339), which of stacked cover a hit strikes (p347), and acid on carried items
 * (p335).
 */
import { rollAttack } from "../../module/actions/attack.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { setSpent } from "../../module/actions/combat-actions.js";
import { noteCompulsions, tauntBlock, tauntBy } from "../../module/actions/condition-play.js";
import { addStatus, addStatuses, hasCondition, hideFrom, statusFocus } from "../../module/actions/conditions.js";
import { newMission } from "../../module/actions/gear.js";
import { advanceHazards, hazardsOf, startFire } from "../../module/actions/hazards.js";
import { startManeuver } from "../../module/actions/maneuvers.js";
import { passTimeFor, rest } from "../../module/actions/rest.js";
import { cardState } from "../../module/chat/check-card.js";
import { postDamageCard } from "../../module/chat/damage-card.js";
import { HEALING_SECONDS } from "../../module/rules/healing.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, messagesSince, stage, waitFor } from "./harness.js";
import {
	SLOW, agentWithGear, attackFromSheet, cardElement, clickCard, everyDie, fight, fillNext, flagOf, linked, loc, newMessage, releaseTargets, rendered, tokenOf,
	tokensDrawn, viewScene, warnedBy, withDice, withSetting
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
const HOUR = HEALING_SECONDS.hour;

const contestOf = (message) => message?.flags?.[SYSTEM_ID]?.contest ?? null;

/** A message's text as it reads. */
function textOf(message) {
	const holder = document.createElement("div");
	holder.innerHTML = message.content;
	return holder.textContent;
}

/** Wait for a message since `count` holding a localized line. */
const lineSince = (count, key, data) => {
	const text = loc(key, data);
	return newMessage(count, (message) => textOf(message).includes(text), `a card saying "${text}"`);
};

/**
 * An agent and others on a scene, in a fight started on the agent's turn (the agent at 2,2).
 * @param {{actor: Actor, x: number, y: number, disposition?: number}[]} others
 */
async function battle(others = [], { statuses = [], agent = null } = {}) {
	releaseTargets();
	const self = agent ?? await makeActor("agent", linked);
	// Given before the token is drawn: core's filter for invisible fails on a token drawn a moment ago.
	if (statuses.length) await addStatuses(self, statuses);
	await viewScene([{ actor: self, x: 2, y: 2, disposition: FRIENDLY }, ...others.map((entry) => ({ disposition: HOSTILE, ...entry }))]);
	await tokensDrawn(self, ...others.map((entry) => entry.actor));
	const tokens = [self, ...others.map((entry) => entry.actor)].map(tokenOf);
	const combat = await fight(tokens, tokens.map((_token, index) => 20 - index * 5));
	await combat.startCombat();
	return { agent: self, combat, combatant: combat.combatants.find((entry) => entry.actorId === self.id) };
}

/** Start a maneuver, roll both sides at set naturals and resolve it (as m64's batch does). */
async function maneuver(actor, key, { actorRoll, targetRoll }) {
	const count = game.messages.size;
	await startManeuver(actor, key);
	const contest = await newMessage(count, (message) => contestOf(message)?.kind === "maneuver", `the ${key} card`);
	const sideCards = () => messagesSince(count).filter((message) => cardState(message)?.contest?.message === contest.id).length;
	await withDice(everyDie(actorRoll), async () => {
		await clickCard(contest, "[data-contest-action=roll][data-side=a]");
		await waitFor(() => sideCards() === 1, { message: "the actor's check" });
	});
	await withDice(everyDie(targetRoll), async () => {
		await clickCard(contest, "[data-contest-action=roll][data-side=b]");
		await waitFor(() => sideCards() === 2, { message: "the target's check" });
	});
	await clickCard(game.messages.get(contest.id), "[data-contest-action=resolve]");
	return waitFor(() => (contestOf(game.messages.get(contest.id))?.over ? game.messages.get(contest.id) : null), { message: "the contest over" });
}

describe("m142-combat", () => {
	it("New Mission heals every critical injury an increment, and one at 0 takes its condition with it (Table 5.5, p334)", async () => {
		const agent = await makeActor("agent");
		await agent.update({ "system.injuries": [{ key: "systemTrauma", missions: 1 }, { key: "maimedLimb", missions: 3, limb: "arm" }] });
		await addStatus(agent, "sickened");
		const count = game.messages.size;
		await newMission();
		await waitFor(() => agent.system.injuries.length === 1, { message: "the trauma healed" });
		expect([agent.system.injuries[0].key, agent.system.injuries[0].missions, agent.system.injuries[0].limb]).toEqual(["maimedLimb", 2, "arm"]);
		await waitFor(() => !agent.statuses.has("sickened"), { message: "the trauma's sickened gone" });
		const card = await lineSince(count, "spycraft.recovery.injuryHealed", { name: agent.name, injury: loc("spycraft.injuries.systemTrauma") });
		expect(textOf(card)).toContain(loc("spycraft.recovery.injuryLeft", { name: agent.name, injury: loc("spycraft.injuries.maimedLimb"), count: 2 }));
	}, SLOW);

	it("a month's rest heals an increment, and the Rest dialog offers months (Table 5.5, p334)", async () => {
		const agent = await makeActor("agent");
		await agent.update({ "system.injuries": [{ key: "brokenLimb", missions: 2, limb: "leg" }] });
		fillNext({ amount: 1, unit: "month" });
		await rest(agent);
		await waitFor(() => agent.system.injuries[0]?.missions === 1, { message: "an increment healed" });
		fillNext({ amount: 31, unit: "day" });
		await rest(agent);
		await waitFor(() => !agent.system.injuries.length, { message: "the broken limb healed" });
	});

	it("rest ends fatigued, exhausted, drunk and a knockout, unless their cause holds (p343–344)", async () => {
		// Soldier levels and a Con score, so the agent has vitality and wounds to be awake with.
		const agent = await agentWithGear([]);
		expect(agent.system.wounds.value, "wounds to stand on").toBeGreaterThan(0);
		await addStatus(agent, "fatigued");
		await passTimeFor(agent, { seconds: 7 * HOUR, resting: true });
		expect(agent.statuses.has("fatigued"), "7 hours aren't enough").toBe(true);
		const count = game.messages.size;
		await passTimeFor(agent, { seconds: 8 * HOUR, resting: true });
		await waitFor(() => !agent.statuses.has("fatigued"), { message: "fatigue ended" });
		await lineSince(count, "spycraft.recovery.lifted", { name: agent.name, condition: loc("spycraft.conditions.fatigued") });

		stage("asleep");
		await addStatuses(agent, ["exhausted", "drunk"], { swap: false });
		await passTimeFor(agent, { seconds: 4 * HOUR, resting: true, slept: true });
		await waitFor(() => !agent.statuses.has("exhausted") && !agent.statuses.has("drunk"), { message: "exhausted and drunk ended" });

		stage("knocked out");
		await addStatus(agent, "unconscious");
		await passTimeFor(agent, { seconds: HOUR, resting: true });
		const knockout = agent.effects.find((effect) => effect.statuses.has("unconscious"));
		const kept = Number(knockout?.getFlag(SYSTEM_ID, "wakeAfter"));
		expect(agent.statuses.has("unconscious"), "an hour is less than 2d4").toBe(true);
		expect(kept, "the knockout's time kept, 1 to 7 hours of 2d4 left").toBeGreaterThan(HOUR - 1);
		await passTimeFor(agent, { seconds: 8 * HOUR, resting: true });
		await waitFor(() => !agent.statuses.has("unconscious"), { message: "awake" });

		stage("lost wounds");
		await agent.update(agent.system.healthUpdate("wounds", agent.system.wounds.max - 2));
		await addStatus(agent, "fatigued");
		await passTimeFor(agent, { seconds: 9 * HOUR, resting: true });
		expect(agent.statuses.has("fatigued"), "wounds still down").toBe(true);
	}, SLOW);

	it("a won Taunt makes the loser attack the taunter next, and that attack ends it (p363)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", linked);
		const npc = await makeActor("npc", { system: { category: "special" } });
		const bystander = await makeActor("agent", linked);
		await viewScene([
			{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: npc, x: 6, y: 5, disposition: HOSTILE }, { actor: bystander, x: 5, y: 6, disposition: FRIENDLY }
		]);
		await tokensDrawn(agent, npc, bystander);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		const combat = await fight([tokenOf(agent), tokenOf(npc), tokenOf(bystander)], [20, 10, 5]);
		await combat.startCombat();
		await maneuver(agent, "taunt", { actorRoll: 18, targetRoll: 2 });
		const foe = tokenOf(npc).actor;
		await waitFor(() => foe.statuses.has("taunted"), { message: "taunted" });
		expect(statusFocus(foe, "taunted", "source")).toBe(agent.uuid);
		expect(tauntBlock(foe, { attack: true, target: bystander })?.key).toBe("spycraft.conditions.play.tauntedTarget");
		expect(tauntBlock(foe, { attack: false })?.key).toBe("spycraft.conditions.play.tauntedAction");
		expect(tauntBlock(foe, { attack: true, target: agent })).toBe(null);
		stage("attacking the taunter");
		releaseTargets();
		tokenOf(agent).setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		fillNext({ action: "standardAttack" });
		await withDice(everyDie(10), () => rollAttack(foe));
		await newMessage(count, (message) => cardState(message)?.attack, "the NPC's attack");
		await waitFor(() => !foe.statuses.has("taunted"), { message: "the Taunt answered" });
		stage("the taunter drops");
		await tauntBy(bystander, agent);
		expect(bystander.statuses.has("taunted")).toBe(true);
		await addStatus(agent, "unconscious");
		await waitFor(() => !bystander.statuses.has("taunted"), { message: "freed when the taunter drops" });
		stage("the combat ends");
		await tauntBy(bystander, foe);
		await combat.delete();
		await waitFor(() => !bystander.statuses.has("taunted"), { message: "freed when the combat ends" });
	}, SLOW);

	it("a full-action check with a half action left is split, and rolled on the next count (p326)", async () => {
		// The prompt asks from the count the budget dial shows (M188).
		await withSetting("budgetDial", "warn", async () => {
			const foe = await makeActor("npc", { system: { category: "special" } });
			const { agent, combat, combatant } = await battle([{ actor: foe, x: 9, y: 2 }]);
			await setSpent(combatant, 1);
			fillNext({});
			answerDialog(() => "yes");
			const note = await rollSkillCheck(agent, "search", { check: "perception" });
			expect(flagOf(note, "splitCheck")?.check).toBe("perception");
			await waitFor(() => combatant.system.spent === 2 && combatant.getFlag(SYSTEM_ID, "forfeitHalves") === 1, { message: "the half spent, and the next count's ahead" });
			const finishOn = (message, what) => waitFor(() => cardElement(message)?.querySelector("[data-note-action=finish]"), { message: what });
			await finishOn(note, "the note's Finish button");
			const early = await warnedBy(() => clickCard(note, "[data-note-action=finish]"));
			expect(early).toContain(loc("spycraft.combat.split.notYet", { name: agent.name }));
			expect(Boolean(flagOf(game.messages.get(note.id), "splitCheck")?.used), "the early try doesn't spend the note").toBe(false);
			stage("the next round");
			await combat.nextRound();
			await waitFor(() => combat.combatant?.id === combatant.id && combatant.system.spent === 1, { message: "the next count, its first half given" });
			await finishOn(note, "the note's Finish button on the next count");
			const count = game.messages.size;
			fillNext({});
			await clickCard(game.messages.get(note.id), "[data-note-action=finish]");
			const card = await newMessage(count, (message) => cardState(message)?.check === "perception", "the check rolled");
			expect(cardState(card).splitCheck).toBe(true);
			await waitFor(() => flagOf(game.messages.get(note.id), "splitCheck")?.used, { message: "the note used" });
		});
	}, SLOW);

	it("with the budget dial off a full-action check isn't split (M188)", async () => {
		const foe = await makeActor("npc", { system: { category: "special" } });
		const { agent, combatant } = await battle([{ actor: foe, x: 9, y: 2 }]);
		await setSpent(combatant, 1);
		fillNext({});
		const message = await rollSkillCheck(agent, "search", { check: "perception" });
		expect(flagOf(message, "splitCheck"), "no split note").toBeFalsy();
		expect(cardState(message)?.check, "rolled at once").toBe("perception");
		expect(combatant.getFlag(SYSTEM_ID, "forfeitHalves"), "nothing given up ahead").toBeFalsy();
	}, SLOW);

	it("an enraged or fixated character's count ends with a note of what they didn't do (p343)", async () => {
		const foe = await makeActor("npc", { system: { category: "special" } });
		const { agent, combatant } = await battle([{ actor: foe, x: 9, y: 2 }]);
		await addStatus(agent, "enraged");
		let count = game.messages.size;
		await noteCompulsions(combatant);
		await lineSince(count, "spycraft.conditions.play.compulsion.enraged", { name: agent.name });
		await combatant.update({ "system.attacked": true });
		count = game.messages.size;
		await noteCompulsions(combatant);
		await addStatus(agent, "fixated");
		await noteCompulsions(combatant);
		const fixated = await lineSince(count, "spycraft.conditions.play.compulsion.fixated", { name: agent.name });
		expect(messagesSince(count).some((message) => textOf(message).includes(loc("spycraft.conditions.play.compulsion.enraged", { name: agent.name }))),
			"no rage note once they attacked").toBe(false);
		expect(fixated).toBeTruthy();
	});

	it("an invisible character moving through moderate rain loses the condition, in a fight or not (p344)", async () => {
		const foe = await makeActor("npc", { system: { category: "special" } });
		const { agent, combat } = await battle([{ actor: foe, x: 12, y: 2 }], { statuses: ["invisible"] });
		await canvas.scene.setFlag(SYSTEM_ID, "weather.precipitation", "moderate");
		stage("a 5-ft. step");
		await tokenOf(agent).document.move([{ x: 300, y: 200 }]);
		await waitFor(() => combat.combatants.find((entry) => entry.actorId === agent.id)?.system.travelled === 5, { message: "the step counted" });
		expect(agent.statuses.has("invisible"), "5 ft. isn't more than 5 ft.").toBe(true);
		stage("moving on");
		let count = game.messages.size;
		await tokenOf(agent).document.move([{ x: 500, y: 200 }]);
		await waitFor(() => !agent.statuses.has("invisible"), { message: "no longer invisible" });
		await lineSince(count, "spycraft.conditions.play.invisibleRevealed", { name: agent.name });
		await combat.nextRound();
		expect(hasCondition(agent, "invisible"), "still visible next round").toBe(false);
		stage("outside a fight");
		// Ended straight after the round's start: its turn events, still running, mustn't write to the fight once it's gone.
		await combat.delete();
		await addStatus(agent, "invisible");
		count = game.messages.size;
		await tokenOf(agent).document.move([{ x: 800, y: 200 }]);
		await waitFor(() => !agent.statuses.has("invisible"), { message: "no longer invisible out of the fight" });
		await lineSince(count, "spycraft.conditions.play.invisibleRevealed", { name: agent.name });
	});

	it("ice asks for a Balance check from its note, and stairs count as diagonal movement (Table 5.3, p327)", async () => {
		const foe = await makeActor("npc", { system: { category: "special" } });
		const { agent, combatant } = await battle([{ actor: foe, x: 20, y: 15 }]);
		await canvas.scene.createEmbeddedDocuments("Region", [
			{ name: "Stairs", shapes: [{ type: "rectangle", x: 300, y: 200, width: 400, height: 100 }], flags: { [SYSTEM_ID]: { surface: "stairs" } } },
			{ name: "Ice", shapes: [{ type: "rectangle", x: 700, y: 200, width: 100, height: 100 }], flags: { [SYSTEM_ID]: { surface: "ice" } } }
		]);
		const token = tokenOf(agent).document;
		stage("up the stairs");
		await token.move([{ x: 600, y: 200 }]);
		// Four squares of stairs: the 5/10 rule makes the second and fourth 10 ft.
		await waitFor(() => combatant.system.travelled === 30, { message: `30 ft. of Speed used (${combatant.system.travelled})` });
		expect(combatant.system.slowedMoves, "stairs don't slow").toBe(0);
		stage("onto the ice");
		let count = game.messages.size;
		await token.move([{ x: 700, y: 200 }]);
		const note = await newMessage(count, (message) => flagOf(message, "surfaceChecks"), "the ice's note");
		expect(flagOf(note, "surfaceChecks").checks).toEqual([{ surface: "ice", skill: "acrobatics", check: "balance" }]);
		await rendered(note, (element) => element.querySelector("[data-surface-check]"));
		count = game.messages.size;
		fillNext({});
		await withDice([[15, 20]], () => clickCard(note, "[data-surface-check='acrobatics.balance']"));
		const card = await newMessage(count, (message) => cardState(message)?.check === "balance", "the Balance check");
		expect(cardState(card).skill).toBe("acrobatics");
	}, SLOW);

	it("an attack from hiding on a target unaware of any enemy finds them vulnerable (p344)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", linked);
		const target = await makeActor("agent", { ...linked, system: { attributes: { dex: { base: 16 } } } });
		await viewScene([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: target, x: 6, y: 5, disposition: HOSTILE }]);
		await tokensDrawn(agent, target);
		tokenOf(target).setTarget(true, { releaseOthers: true });
		const defenseWith = async (unaware) => {
			await hideFrom(agent, []);
			await waitFor(() => agent.statuses.has("hidden"), { message: "hidden" });
			const card = await withDice([[10, 20]], () => attackFromSheet(agent, null, { unaware }));
			return cardState(card).dc;
		};
		const aware = await defenseWith(false);
		const unaware = await defenseWith(true);
		expect(aware - unaware, "the Dex bonus lost").toBe(target.system.defense.mod);
		expect(target.system.defense.mod).toBeGreaterThan(0);
	}, SLOW);

	it("a character 10 ft. or more above a fire is immune to it (p339)", async () => {
		const low = await makeActor("agent", linked);
		const high = await makeActor("agent", linked);
		await viewScene([{ actor: low, x: 10, y: 5 }, { actor: high, x: 10, y: 5 }]);
		await tokensDrawn(low, high);
		await tokenOf(high).document.update({ elevation: 10 });
		fillNext({ saveBonus: 30 });
		await startFire({ scene: canvas.scene, name: "Smoke bonfire", squares: [{ x: 10, y: 5 }], damage: 10 });
		await waitFor(() => canvas.scene.regions.find((region) => region.name === "Smoke bonfire"), { message: "the fire" });
		const count = game.messages.size;
		await withDice(everyDie(20), () => advanceHazards(canvas.scene));
		// The fire may burn down as its round ends, so the burn is read up to its damage.
		const burns = (actor) => loc("spycraft.area.burns", { name: actor.name, damage: "@" }).split("@")[0];
		const card = await newMessage(count, (message) => textOf(message).includes(burns(low)), "the low agent burning");
		expect(textOf(card), "the high agent untouched").not.toContain(burns(high));
		expect(high.system.vitality.value).toBe(high.system.vitality.max);
	}, SLOW);

	it("a hit on stacked cover rolls which it struck, and both means the scenery then the personal cover (p347)", async () => {
		const target = await makeActor("npc", { system: { category: "special" } });
		const card = await postDamageCard(null, {
			target: target.uuid, targetName: target.name, formula: "30", hits: [{ total: 30, boosted: false }], cover: { total: false, parts: { personal: 2, scenery: 1 } }
		});
		await rendered(card, (element) => element.querySelector("[data-damage-action=cover]"));
		const count = game.messages.size;
		fillNext({ bonus: -50 });
		fillNext({ bonus: -50 });
		const report = await withDice([[5, 6]], async () => {
			await clickCard(card, "[data-damage-action=cover]");
			return lineSince(count, "spycraft.damage.coverStruck.both", { roll: 5 });
		});
		// The die, then the scenery's save and the personal cover's.
		expect((report.content.match(/<li>/g) ?? []).length, "a line each").toBe(3);
		await waitFor(() => flagOf(game.messages.get(card.id), "damage").applied.length === 1, { message: "the damage to reach the target" });
	});

	it("a reach weapon's −5 is for a target in the next square only, and only trained (p304; F-062)", async () => {
		const reachOf = async (proficiencies, squares) => {
			const attacker = await makeActor("agent", { ...linked, system: { proficiencies } });
			const [halberd] = await giveItems(attacker, "weapons", "Halberd");
			await halberd.update({ "system.ready": "drawn" });
			const target = await makeActor("agent", linked);
			await viewScene([{ actor: attacker, x: 4, y: 4, disposition: FRIENDLY }, { actor: target, x: 4 + squares, y: 4, disposition: HOSTILE }]);
			await tokensDrawn(attacker, target);
			tokenOf(target).setTarget(true, { releaseOthers: true });
			const card = await withDice(everyDie(10), () => attackFromSheet(attacker, halberd));
			releaseTargets();
			return cardState(card).modifiers.find((modifier) => modifier.label === "reach")?.value ?? 0;
		};
		expect(await reachOf(["exoticEdged"], 1), "trained, adjacent").toBe(-5);
		expect(await reachOf(["exoticEdged"], 2), "trained, 10 ft. off in Reach").toBe(0);
		expect(await reachOf([], 1), "untrained, adjacent: no Reach, no penalty").toBe(0);
	}, SLOW);

	it("the selected attacker never becomes the cover, and a wall alone has no one in it to take the hit (p347; F-028)", async () => {
		const attacker = await makeActor("npc", { ...linked, system: { category: "standard" } });
		const target = await makeActor("agent", linked);
		await viewScene([{ actor: attacker, x: 2, y: 2, disposition: HOSTILE }, { actor: target, x: 6, y: 2 }]);
		await tokensDrawn(attacker, target);
		// The GC acts with the attacker, so it's the token selected.
		tokenOf(attacker).control({ releaseOthers: true });
		const vitality = attacker.system.vitality?.value;
		const card = await postDamageCard(attacker, {
			attacker: attacker.uuid, attackerName: attacker.name, target: target.uuid, targetName: target.name, formula: "6",
			hits: [{ total: 6, boosted: false }], cover: { total: true, parts: { personal: 0, scenery: 4 } }
		});
		await rendered(card, (element) => element.querySelector("[data-damage-action=cover]"));
		const count = game.messages.size;
		// The wall's own save is asked for, with a bonus low enough that the hit gets through.
		fillNext({ bonus: -50 });
		await clickCard(card, "[data-damage-action=cover]");
		await newMessage(count, (message) => message.content.includes(loc("spycraft.damage.coverTitle")), "the cover's report");
		await waitFor(() => flagOf(game.messages.get(card.id), "damage").applied.length === 1, { message: "the damage to reach the target" });
		const hurtAsCover = game.messages.contents.slice(count).some((message) => textOf(message).includes(loc("spycraft.damage.asCover", { name: target.name })));
		expect(hurtAsCover, "no card hurts the attacker as the cover").toBe(false);
		expect(attacker.system.vitality?.value, "the attacker is untouched").toBe(vitality);
		expect(attacker.statuses.has("dead"), "and alive").toBe(false);
		const applied = flagOf(game.messages.get(card.id), "damage").applied.map((entry) => entry.uuid);
		expect(applied, "the damage went to the target").toContain(target.uuid);
	});

	it("acid on a threat hits carried items for the attacker's dice, and they save each round it lingers (p335)", async () => {
		const attacker = await makeActor("agent", { ...linked, system: { actionDice: { value: 3 } } });
		const target = await makeActor("agent", linked);
		const [kit] = await target.createEmbeddedDocuments("Item", [{ name: "Smoke radio", type: "gear", system: { category: "E", caliber: 1 } }]);
		await viewScene([{ actor: attacker, x: 2, y: 2 }, { actor: target, x: 4, y: 2, disposition: HOSTILE }]);
		await tokensDrawn(attacker, target);
		const card = await postDamageCard(attacker, {
			attacker: attacker.uuid, attackerName: attacker.name, target: target.uuid, targetName: target.name, formula: "12",
			hits: [{ total: 12, boosted: false }], types: ["acid"], acidThreat: true
		});
		await rendered(card, (element) => element.querySelector("[data-damage-action=acidItems]"));
		fillNext({ [kit.id]: true });
		await clickCard(card, "[data-damage-action=acidItems]");
		await waitFor(() => flagOf(game.messages.get(card.id), "damage").acidItems?.length === 1, { message: "the radio picked" });
		await waitFor(() => attacker.system.actionDice.value === 2, { message: "a die spent" });
		stage("applying");
		let count = game.messages.size;
		await clickCard(game.messages.get(card.id), "[data-damage-action=apply]");
		await waitFor(() => hazardsOf(target).acid[0]?.items?.length === 1, { message: "the acid on the radio" });
		// No save as the acid lands: only at the start of each round (p335).
		const saveLine = new RegExp(`${kit.name} (holds against|fails its Damage save against) the acid`);
		expect(messagesSince(count).some((message) => saveLine.test(textOf(message))), "no save at the hit").toBe(false);
		expect(kit.system.failedSaves ?? 0).toBe(0);
		stage("the next round");
		count = game.messages.size;
		await advanceHazards(canvas.scene);
		const round = await newMessage(count, (message) => textOf(message).includes(loc("spycraft.area.acidEats", { name: target.name, damage: 6 })), "the acid eating");
		expect(textOf(round)).toMatch(saveLine);
	}, SLOW);
});
