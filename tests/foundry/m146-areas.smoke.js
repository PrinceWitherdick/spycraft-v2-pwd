/**
 * M146 (group C): areas and hang time in a live world. A trained flamethrower's unlit spray dousing a square that is
 * then set alight (p315), the hot casings of white phosphorus and smoke grenades (p306–307), a cruise missile shot down
 * in flight (p300), and a laser designator painting a laser-guided attack's target (p279, p302).
 */
import { AMMO_FLAG } from "../../module/actions/ammo.js";
import { placeArea, tokenCenter } from "../../module/actions/area.js";
import { rollAttack } from "../../module/actions/attack.js";
import { cardState } from "../../module/chat/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, messagesSince, stage, waitFor } from "./harness.js";
import {
	advanceClock, agentWithGear, attackFromSheet, cardElement, clickCard, everyDie, fight, fillNext, flagOf, loc, newMessage, pause, releaseTargets,
	setDc, tokenOf, tokensDrawn, viewScene, warnedBy, withDice, SLOW
} from "./helpers.js";

const HOSTILE = CONST.TOKEN_DISPOSITIONS.HOSTILE;
const FLAMETHROWER = "U.S. Arsenal M2A1";
const WP = "Grenade, white phosphorus (×2)";
const SMOKE = "Grenade, smoke (×5)";
const CRUISE = "Missile launcher, high explosive cruise missile";
const LASER = "Missile launcher, light laser-guided anti-surface";

/** A damage card's state. */
const damageOf = (message) => flagOf(game.messages.get(message.id ?? message), "damage");

/** The hang time note's flag, read fresh. */
const heldOf = (note) => flagOf(game.messages.get(note.id), "hangTime");

/** Give an agent proficiencies on top of the ones they hold. */
async function trainIn(agent, ...proficiencies) {
	await agent.update({ "system.proficiencies": [...new Set([...(agent.system.proficiencies ?? []), ...proficiencies])] });
}

/**
 * Answer the next attack dialog: tick the box whose words match, recording whether it was offered, then attack.
 * @param {RegExp} pattern
 * @param {{offered: boolean|null}} seen
 * @param {object} [values] Other fields.
 */
function tickRuleNext(pattern, seen, values = {}) {
	answerDialog((_dialog, element) => {
		const label = [...element.querySelectorAll(".spycraft-feat-toggles__entry")].find((entry) => pattern.test(entry.textContent));
		seen.offered = Boolean(label);
		if (label) label.querySelector("input").checked = true;
		for (const [name, value] of Object.entries(values)) {
			const field = element.querySelector(`[name="${name}"]`);
			if (field) field.value = value;
		}
	});
}

describe("m146-areas", () => {
	it("a trained flamethrower sprays unlit fuel: stress damage, a doused square, and Ignite sets it burning (p315)", async () => {
		releaseTargets();
		const agent = await agentWithGear([FLAMETHROWER]);
		await trainIn(agent, "tactical");
		const npc = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: agent, x: 3, y: 5 }, { actor: npc, x: 5, y: 5, disposition: HOSTILE }]);
		await tokensDrawn(agent, npc);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		const weapon = agent.items.find((item) => item.name === FLAMETHROWER);

		stage("spraying it unlit");
		const seen = { offered: null };
		tickRuleNext(/unlit/i, seen);
		const card = await withDice(everyDie(19), () => rollAttack(agent, { weapon: weapon.id }));
		expect(seen.offered, "the unlit box, for the trained").toBe(true);
		const before = game.messages.size;
		await clickCard(card, "[data-check-action=damage]");
		const damage = await newMessage(before, (message) => flagOf(message, "damage"), "the damage card");
		expect(damageOf(damage).types, "stress, not fire").toEqual(["stress"]);
		expect(damageOf(damage).unlit).toBe(true);
		expect(damageOf(damage).square, "everyone in the square").toBe(true);
		const stress = npc.system.stress?.value ?? null;
		await clickCard(damage, "[data-damage-action=apply]");
		await waitFor(() => damageOf(damage).applied.length === 1, { message: "the stress applied" });
		if (stress !== null) expect(npc.system.stress.value).not.toBe(stress);

		stage("dousing the square");
		const doused = () => canvas.scene.regions.find((region) => region.getFlag(SYSTEM_ID, "doused"));
		await clickCard(damage, "[data-area-action=douse]");
		const region = await waitFor(() => doused(), { message: "the doused Region" });
		const shape = region.shapes[0];
		expect([shape.x, shape.y], "on the target's square").toEqual([500, 500]);
		await waitFor(() => game.messages.get(damage.id).getFlag(SYSTEM_ID, "doused")?.region === region.uuid, { message: "the card to know it" });
		await waitFor(() => !cardElement(damage)?.querySelector("[data-area-action=douse]"), { message: "Douse gone" });

		stage("igniting it");
		await clickCard(damage, "[data-area-action=ignite]");
		const fire = await waitFor(() => canvas.scene.regions.find((other) => other.getFlag(SYSTEM_ID, "hazards")?.kind === "fire"), { message: "the fire" });
		expect(fire.getFlag(SYSTEM_ID, "hazards").squares).toEqual([{ x: 5, y: 5 }]);
		await waitFor(() => !doused(), { message: "the doused Region gone" });
		await waitFor(() => game.messages.get(damage.id).getFlag(SYSTEM_ID, "doused")?.lit, { message: "marked lit" });
		await waitFor(() => !cardElement(damage)?.querySelector("[data-area-action=ignite]"), { message: "Ignite gone" });

		stage("an untrained attacker isn't offered it");
		const novice = await agentWithGear([FLAMETHROWER]);
		await novice.update({ "system.proficiencies": (novice.system.proficiencies ?? []).filter((key) => key !== "tactical") });
		const untrained = { offered: null };
		tickRuleNext(/unlit/i, untrained);
		const plain = await withDice(everyDie(19), () => rollAttack(novice, { weapon: novice.items.find((item) => item.name === FLAMETHROWER).id }));
		expect(untrained.offered, "no unlit box").toBe(false);
		expect(cardState(plain).attack.damage.unlit ?? false).toBe(false);
	}, SLOW);

	it("a white phosphorus grenade's casing burns what touches it for a round, then cools (p307)", async () => {
		releaseTargets();
		const agent = await agentWithGear([WP]);
		const npc = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: agent, x: 3, y: 5 }, { actor: npc, x: 6, y: 5, disposition: HOSTILE }]);
		await tokensDrawn(agent, npc);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		const grenade = agent.items.find((item) => item.name === WP);
		const card = await withDice(everyDie(19), () => attackFromSheet(agent, grenade));
		const area = cardState(card).attack.damage.area;
		expect(area.casing, "the casing on the attack's area").toEqual({ dice: "1d6", rounds: 1 });

		stage("the blast goes off");
		const count = game.messages.size;
		await placeArea({
			actor: agent, area, damage: { formula: "3d6", types: ["fire"], ap: 20, qualities: [] }, amount: 9, name: WP,
			point: tokenCenter(tokenOf(npc).document), fixed: true
		});
		const note = await newMessage(count, (message) => flagOf(message, "casing"), "the casing's note");
		expect(flagOf(note, "casing").weapon).toBe(WP);
		expect(messagesSince(count).some((message) => flagOf(message, "area")), "the area card too").toBe(true);

		stage("touching the casing");
		const before = game.messages.size;
		await clickCard(note, "[data-area-action=casing]");
		const burn = await newMessage(before, (message) => flagOf(message, "damage"), "the casing's damage card");
		expect(damageOf(burn).types).toEqual(["fire"]);
		expect(damageOf(burn).formula).toBe("1d6");
		expect(damageOf(burn).target).toBe(tokenOf(npc).actor.uuid);
		const total = damageOf(burn).hits[0].total;
		expect(total >= 1 && total <= 6, `1d6 (${total})`).toBe(true);

		stage("after the round it cools");
		await advanceClock(30);
		const warnings = await warnedBy(() => clickCard(note, "[data-area-action=casing]"));
		expect(warnings.some((text) => text === loc("spycraft.area.casingCold", { weapon: WP }))).toBe(true);
	});

	it("a smoke grenade's casing is hot where its cloud goes up (p306)", async () => {
		releaseTargets();
		const agent = await agentWithGear([SMOKE]);
		const npc = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: agent, x: 3, y: 5 }, { actor: npc, x: 6, y: 5, disposition: HOSTILE }]);
		await tokensDrawn(agent, npc);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		const grenade = agent.items.find((item) => item.name === SMOKE);
		const card = await attackFromSheet(agent, grenade);
		expect(cardState(card).attack.damage.area.casing).toEqual({ dice: "1d6", rounds: 1 });
		await setDc(card, 1);
		fillNext({ density: "moderate" });
		const count = game.messages.size;
		await clickCard(card, "[data-area-action=deviate]");
		const note = await newMessage(count, (message) => flagOf(message, "casing"), "the casing's note");
		expect(flagOf(note, "casing").weapon).toBe(SMOKE);
		await clickCard(note, "[data-area-action=casing]");
		await newMessage(count, (message) => flagOf(message, "damage")?.types?.includes("fire"), "the casing's damage card");
	});

	it("a cruise missile flies the rounds the GC types, and one shot down in flight never lands (p300)", async () => {
		releaseTargets();
		const agent = await agentWithGear([]);
		await trainIn(agent, "guided");
		const [launcher] = await giveItems(agent, "upgrades", CRUISE);
		const shooter = await agentWithGear(["Glock 17, 9mm P"]);
		const vehicle = await makeActor("vehicle", { system: { sizeCategory: "H" } });
		await viewScene([{ actor: agent, x: 2, y: 5 }, { actor: shooter, x: 4, y: 5 }, { actor: vehicle, x: 20, y: 5, disposition: HOSTILE }]);
		await tokensDrawn(agent, shooter, vehicle);
		tokenOf(vehicle).setTarget(true, { releaseOthers: true });
		const combat = await fight([tokenOf(agent), tokenOf(shooter), tokenOf(vehicle)], [20, 15, 10]);
		await combat.startCombat();

		stage("launching it");
		const count = game.messages.size;
		fillNext({ cruiseRounds: 2 });
		await rollAttack(agent, { weapon: launcher.id });
		const note = await newMessage(count, (message) => flagOf(message, "hangTime"), "the missile's note");
		expect(heldOf(note).missile).toEqual({ weapon: CRUISE, defense: 20, save: 7 });
		expect(heldOf(note).round, "2 rounds of flight").toBe(3);

		stage("shooting at it");
		releaseTargets();
		tokenOf(shooter).control({ releaseOthers: true });
		const before = game.messages.size;
		fillNext({});
		await withDice(everyDie(20), () => clickCard(note, "[data-hang-time=shoot]").then(() => newMessage(before, (message) => cardState(message)?.attack, "the shot")));
		const shot = messagesSince(before).find((message) => cardState(message)?.attack);
		expect(cardState(shot).dc, "the missile's Defense").toBe(20);
		expect(cardState(shot).attack.missile).toEqual({ note: note.id, weapon: CRUISE });
		const later = game.messages.size;
		const damage = await withDice(everyDie(6), async () => {
			await clickCard(shot, "[data-check-action=damage]");
			return newMessage(later, (message) => flagOf(message, "damage"), "the shot's damage card");
		});
		expect(damageOf(damage).missile.note).toBe(note.id);

		stage("its Damage save fails");
		const report = game.messages.size;
		const result = await withDice([[1, 20]], async () => {
			await clickCard(damage, "[data-damage-extra=hitMissile]");
			return newMessage(report, (message) => message.content.includes(loc("spycraft.attack.missileReport", { weapon: CRUISE })), "the report");
		});
		expect(result.content.includes(loc("spycraft.attack.missileDown", { weapon: CRUISE })), `shot down (${result.content}; hits ${JSON.stringify(damageOf(damage).hits)})`).toBe(true);
		await waitFor(() => heldOf(note).shotDown && heldOf(note).rolled, { message: "the note shot down" });
		// A vehicle launcher's shots aren't counted on an agent, so there's no shot on the note to keep or give back.
		expect(flagOf(game.messages.get(note.id), AMMO_FLAG), "no shot given back").toBe(null);
		await waitFor(() => !cardElement(note)?.querySelector("[data-hang-time=shoot]"), { message: "Shoot it down gone" });

		stage("its rounds pass");
		const quiet = game.messages.size;
		await combat.nextRound();
		await combat.nextRound();
		await pause(500);
		expect(messagesSince(quiet).some((message) => cardState(message)?.attack?.weapon?.name === CRUISE), "no strike").toBe(false);
	}, SLOW);

	it("a teammate with a designator paints a laser-guided attack's target, the same one every round (p279, p302)", async () => {
		releaseTargets();
		const agent = await agentWithGear([]);
		await trainIn(agent, "guided");
		const [launcher] = await giveItems(agent, "upgrades", LASER);
		const painter = await agentWithGear([]);
		const [designator] = await giveItems(painter, "gear", "Laser designator");
		const other = await agentWithGear([]);
		await giveItems(other, "gear", "Laser designator");
		const npc = await makeActor("npc", { system: { category: "special" } });
		await viewScene([
			{ actor: agent, x: 2, y: 5 }, { actor: painter, x: 4, y: 5 }, { actor: other, x: 4, y: 7 }, { actor: npc, x: 20, y: 5, disposition: HOSTILE }
		]);
		await tokensDrawn(agent, painter, other, npc);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		const combat = await fight([tokenOf(agent), tokenOf(painter), tokenOf(other), tokenOf(npc)], [20, 15, 12, 10]);
		await combat.startCombat();

		stage("firing it unaimed");
		const count = game.messages.size;
		// 2,000 ft. is the launcher's second 1,500-ft. increment: 1 round of hang time.
		fillNext({ distance: 2000, aim: false });
		await rollAttack(agent, { weapon: launcher.id });
		const note = await newMessage(count, (message) => flagOf(message, "hangTime"), "the held attack's note");
		expect(heldOf(note).guided.laser).toBe(true);
		expect(heldOf(note).guided.aimed).toBe(false);
		expect(heldOf(note).guided.painter).toBe(null);

		stage("a designator switched off can't paint");
		tokenOf(painter).control({ releaseOthers: true });
		const off = await warnedBy(() => clickCard(note, "[data-hang-time=aim]"));
		expect(off.some((text) => text === loc("spycraft.attack.paintRefusal.designatorOff", { painter: painter.name, item: designator.name }))).toBe(true);

		stage("painting the first Aim in the round it was fired");
		await designator.update({ "system.power.on": true, "system.power.since": game.time.worldTime });
		await clickCard(note, "[data-hang-time=aim]");
		await waitFor(() => heldOf(note).guided.aimed && heldOf(note).guided.painter === painter.uuid, { message: "the painter's first Aim" });
		expect(heldOf(note).guided.paintedFirst).toBe(true);

		stage("another painter is refused");
		const [otherDesignator] = other.items.filter((item) => item.type === "gear");
		await otherDesignator.update({ "system.power.on": true, "system.power.since": game.time.worldTime });
		tokenOf(other).control({ releaseOthers: true });
		const refused = await warnedBy(() => clickCard(note, "[data-hang-time=aim]"));
		expect(refused.some((text) => text === loc("spycraft.attack.paintRefusal.otherPainter", { painter: other.name, recorded: painter.name }))).toBe(true);

		stage("the landing round's Aim rolls it");
		await combat.nextRound();
		await pause(300);
		expect(messagesSince(count).some((message) => cardState(message)?.attack), "it waits for the round's Aim").toBe(false);
		tokenOf(painter).control({ releaseOthers: true });
		const before = game.messages.size;
		await clickCard(note, "[data-hang-time=aim]");
		const card = await newMessage(before, (message) => cardState(message)?.attack, "the attack card");
		const modifiers = cardState(card).modifiers;
		expect(modifiers.some((modifier) => modifier.label === "aim" && modifier.value === 1), "the painted first Aim's +1").toBe(true);
		expect(modifiers.some((modifier) => modifier.label === "guidance" && modifier.value <= -20), "no −20").toBe(false);
		expect(heldOf(note).rolled).toBe(true);
		expect(heldOf(note).guided.aims).toEqual([2]);
	}, SLOW);
});
