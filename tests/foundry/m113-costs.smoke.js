/**
 * M113: critical misses applied (Table 5.4, p332), broken and maimed limbs (p334), Proficiency actions untrained
 * (p354), electrical critical injuries (p338), Diversion's backfire (p358), Called Shot and Cover Fire's limits
 * (p357–358), Total Defense and Fight Defensively from the Fluid Initiative window (p359, p363), Brace prone and its
 * cone (p344, p356), and shedding gear against acid (p335).
 */
import { rollAttack } from "../../module/actions/attack.js";
import { aimCombatant, braceCombatant, braceCovers, divert } from "../../module/actions/combat-actions.js";
import { applyDamage } from "../../module/actions/damage.js";
import { handsFreeFor, readyForAttack } from "../../module/actions/readiness.js";
import { FluidInitiativeApp } from "../../module/apps/FluidInitiativeApp.js";
import { cardState } from "../../module/chat/check-card.js";
import { dealDamage } from "../../module/chat/damage-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, giveItems, it, makeActor, messagesSince, stage, waitFor } from "./harness.js";
import {
	PISTOL, SLOW, agentWithGear, attackFromSheet, cardElement, clickCard, everyDie, fight, fillNext, flagOf, giveFeats, newMessage, refusedWith, releaseTargets, setDc, setSetting,
	tokenOf, tokensDrawn, viewScene, withDice, withSetting
} from "./helpers.js";

const { FRIENDLY, HOSTILE, NEUTRAL } = CONST.TOKEN_DISPOSITIONS;

const isAttack = (message) => cardState(message)?.attack;
const current = (message) => cardState(game.messages.get(message.id));
const jamOf = (weapon) => weapon.getFlag(SYSTEM_ID, "jammed") ?? null;

/**
 * An agent with a pistol at 2,2 and a special NPC at 4,2, the NPC targeted, and a bystander beside the NPC; in a
 * started combat, the agent's turn first, if asked.
 */
async function range({ combat = false, agent = null } = {}) {
	releaseTargets();
	const shooter = agent ?? await agentWithGear([PISTOL]);
	const foe = await makeActor("npc", { name: "Smoke Foe", prototypeToken: { actorLink: true }, system: { category: "special" } });
	const bystander = await makeActor("npc", { name: "Smoke Bystander", prototypeToken: { actorLink: true }, system: { category: "special" } });
	await viewScene([
		{ actor: shooter, x: 2, y: 2, disposition: FRIENDLY },
		{ actor: foe, x: 4, y: 2, disposition: HOSTILE },
		{ actor: bystander, x: 5, y: 2, disposition: NEUTRAL }
	]);
	await tokensDrawn(shooter, foe, bystander);
	tokenOf(foe).setTarget(true, { releaseOthers: true });
	let fighting = null;
	if (combat) {
		fighting = await fight([tokenOf(shooter), tokenOf(foe)], [20, 10]);
		await fighting.startCombat();
	}
	const combatant = fighting?.combatants.find((entry) => entry.actorId === shooter.id) ?? null;
	return { agent: shooter, foe, bystander, combat: fighting, combatant, pistol: shooter.items.find((item) => item.type === "weapon") };
}

/** A natural 1 with the pistol at the target, its Defense set, and the GC's dice spent on the error. */
async function missBadly(agent, pistol, dice, values = {}) {
	await setSetting("gcActionDice", 6);
	const card = await withDice([[1, 20]], () => attackFromSheet(agent, pistol, values));
	await setDc(card, 30);
	stage(`activating the error with ${dice}`);
	fillNext({ value: dice });
	await clickCard(card, "[data-check-action=error]");
	await waitFor(() => current(card)?.errorDice === dice && cardOutcome(current(card)).criticalFailure, { message: "the critical miss" });
	return game.messages.get(card.id);
}

/** Press one of the critical miss's Apply buttons. */
const applyMiss = (card, key) => clickCard(card, `[data-card-extra="criticalMiss.${key}"]`);

describe("m113-costs", () => {
	it("a jam stops the next attack until its owner clears it, a full action, and the aim and brace go (p332)", async () => {
		const { agent, combatant, pistol } = await range({ combat: true });
		await agent.toggleStatusEffect("braced", { active: true });
		const card = await missBadly(agent, pistol, 2);
		const buttons = [...cardElement(card).querySelectorAll("[data-card-extra^=criticalMiss]")].map((button) => button.dataset.cardExtra);
		expect(buttons, "the rows 2 dice reach").toContain("criticalMiss.jam");
		expect(buttons.some((key) => ["criticalMiss.dud", "criticalMiss.chamberExplosion"].includes(key)), "nothing a row out").toBe(false);
		const count = game.messages.size;
		await applyMiss(card, "jam");
		await waitFor(() => jamOf(pistol)?.clear === "full" && !agent.statuses.has("braced"), { message: "jammed, the brace gone" });
		await waitFor(() => !cardElement(game.messages.get(card.id))?.querySelector("[data-card-extra^=criticalMiss]"), { message: "applied once" });
		expect(await readyForAttack(agent, pistol), "no attack while jammed").toBe(false);
		stage("clearing it");
		const jamCard = await newMessage(count, (message) => flagOf(message, "jamCard"), "the jam's card");
		const spent = combatant.system.spent;
		await clickCard(jamCard, "[data-jam-action=clear]");
		await waitFor(() => !jamOf(pistol), { message: "cleared" });
		await waitFor(() => combatant.system.spent === spent + 2, { message: `a full action to clear (${combatant.system.spent})` });
		expect(await readyForAttack(agent, pistol)).toBe(true);
	}, SLOW);

	it("a chamber explosion destroys the gun, hurts the shooter for 2d6 and calls for a Fortitude save at DC 20 (p332)", async () => {
		const { agent, pistol } = await range();
		// Two more points of error range let 4 dice reach the last rows.
		// A fault widens the pistol's error range by 2, where the game reads it (the dialog's Error range + went in M187).
		await pistol.update({ "system.fault": { error: 2 } });
		const card = await missBadly(agent, pistol, 4);
		const vitality = agent.system.vitality.value;
		const count = game.messages.size;
		await applyMiss(card, "chamberExplosion");
		const save = await newMessage(count, (message) => cardState(message)?.save?.key === "fortitude", "the Fortitude save");
		expect(cardState(save).dc).toBe(20);
		expect(cardState(save).save.consequence).toEqual({ type: "condition", condition: "blinded", rounds: "1d4" });
		await waitFor(() => pistol.system.condition === "destroyed", { message: "the pistol destroyed" });
		await waitFor(() => agent.system.vitality.value < vitality, { message: "the shooter hurt" });
		expect(await readyForAttack(agent, pistol), "useless until repaired").toBe(false);
	}, SLOW);

	it("a chamber explosion leaves a Signature Gear Possession as it was, neither destroyed nor broken (F-152, p199, p332)", async () => {
		const shooter = await agentWithGear([PISTOL]);
		const gun = shooter.items.find((item) => item.type === "weapon");
		await gun.update({ "system.pick.source": "possession" });
		const feats = await giveFeats(shooter, ["Favored Gear", "Signature Gear"]);
		await shooter.updateEmbeddedDocuments("Item", feats.map((feat) => ({ _id: feat.id, "system.pick": gun.name })));
		await waitFor(() => [shooter.system.featEffects?.unbreakable ?? []].flat().length > 0, { message: "Signature Gear's pick" });
		const { agent, pistol } = await range({ agent: shooter });
		await pistol.update({ "system.fault": { error: 2 } });
		const card = await missBadly(agent, pistol, 4);
		const count = game.messages.size;
		const before = pistol.system.condition;
		await applyMiss(card, "chamberExplosion");
		// The 2d6 and the Fortitude save still come (p332).
		await newMessage(count, (message) => cardState(message)?.save?.key === "fortitude", "the Fortitude save");
		await newMessage(count, (message) => message.content?.includes("Signature Gear"), "the spared note");
		expect(pistol.system.condition, "neither destroyed nor broken (rules as written)").toBe(before);
		expect(before).toBe("intact");
	}, SLOW);

	it("a stray hit's damage card goes to the token the GC targets (p332)", async () => {
		const { agent, foe, bystander, pistol } = await range();
		// A fault widens the pistol's error range by 1 (the dialog's Error range + went in M187).
		await pistol.update({ "system.fault": { error: 1 } });
		const card = await missBadly(agent, pistol, 2);
		releaseTargets();
		tokenOf(bystander).setTarget(true, { releaseOthers: true });
		let count = game.messages.size;
		await applyMiss(card, "hitsAdjacent");
		const damage = await newMessage(count, (message) => flagOf(message, "damage"), "the damage card");
		expect(flagOf(damage, "damage").target).toBe(bystander.uuid);

		stage("with nobody targeted, the GC picks from those in reach of the foe shot at (M151)");
		tokenOf(foe).setTarget(true, { releaseOthers: true });
		const second = await missBadly(agent, pistol, 2);
		releaseTargets();
		fillNext({ choice: tokenOf(bystander).id });
		count = game.messages.size;
		await applyMiss(second, "hitsAdjacent");
		const picked = await newMessage(count, (message) => flagOf(message, "damage"), "the picked one's damage card");
		expect(flagOf(picked, "damage").target).toBe(bystander.uuid);
	}, SLOW);

	it("Aim takes a full action without the weapon's proficiency, and nothing shortens it (p354)", async () => {
		const novice = await makeActor("agent", { prototypeToken: { actorLink: true } });
		await giveItems(novice, "weapons", [PISTOL]);
		const { combatant, pistol } = await range({ combat: true, agent: novice });
		await pistol.update({ "system.ready": "drawn" });
		await aimCombatant(combatant);
		await waitFor(() => combatant.system.aimTarget && combatant.system.spent === 2, { message: `a full action to aim (${combatant.system.spent})` });
	}, SLOW);

	it("a broken leg costs 20 ft. of Speed, and a broken arm leaves one hand (p334)", async () => {
		const agent = await agentWithGear([PISTOL, PISTOL]);
		const speed = agent.system.speed;
		const [first, second] = agent.items.filter((item) => item.type === "weapon");
		await agent.update({ "system.injuries": [{ key: "brokenLimb", missions: 2, attribute: "", limb: "leg" }] });
		expect(agent.system.speed).toBe(speed - 20);
		await agent.update({ "system.injuries": [{ key: "maimedLimb", missions: 2, attribute: "", limb: "arm" }] });
		expect(agent.system.speed).toBe(speed);
		await first.update({ "system.ready": "drawn" });
		expect(handsFreeFor(agent, second), "one hand, holding the first").toBe(false);
	});

	it("25 or more electrical damage calls for the nerve damage save, and 50 or more the paralysis save (p338)", async () => {
		const agent = await agentWithGear([]);
		const count = game.messages.size;
		await withDice(everyDie(1), () => applyDamage(agent, { amounts: [55], types: ["electric"], reason: "Smoke current" }));
		const saves = await waitFor(() => {
			const found = messagesSince(count).filter((message) => ["attribute", "condition"].includes(cardState(message)?.save?.consequence?.type));
			return found.length === 2 && found;
		}, { message: "the two Fortitude saves" });
		const nerve = saves.find((message) => cardState(message).save.consequence.type === "attribute");
		expect(cardState(nerve).dc).toBe(15);
		await clickCard(nerve, "[data-check-action=resolve]");
		await waitFor(() => agent.system.attributeDamage.dex.permanent === 1, { message: "a point of Dex lost for good" });
		const paralysis = saves.find((message) => cardState(message).save.consequence.type === "condition");
		await clickCard(paralysis, "[data-check-action=resolve]");
		await waitFor(() => agent.statuses.has("paralyzed"), { message: "paralyzed" });
	}, SLOW);

	it("a Diversion's critical failure gives the opponent +2 on their next attack at the diverter (p358)", async () => {
		const { agent, foe, combat, combatant } = await range({ combat: true });
		await setSetting("gcActionDice", 4);
		const count = game.messages.size;
		await divert(combatant);
		const contest = await newMessage(count, (message) => flagOf(message, "contest")?.kind === "diversion", "the Diversion");
		const sideCard = (side) => messagesSince(count).find((message) => cardState(message)?.contest?.message === contest.id && cardState(message).contest.side === side);
		await withDice(everyDie(1), async () => {
			await clickCard(contest, "[data-contest-action=roll][data-side=a]");
			await waitFor(() => sideCard("a"), { message: "the diverter's check" });
		});
		fillNext({ value: 1 });
		await clickCard(sideCard("a"), "[data-check-action=error]");
		await waitFor(() => cardOutcome(cardState(game.messages.get(sideCard("a").id))).criticalFailure, { message: "the critical failure" });
		await withDice(everyDie(15), async () => {
			await clickCard(contest, "[data-contest-action=roll][data-side=b]");
			await waitFor(() => sideCard("b"), { message: "the opponent's check" });
		});
		await clickCard(game.messages.get(contest.id), "[data-contest-action=resolve]");
		const theirs = combat.combatants.find((entry) => entry.actorId === foe.id);
		await waitFor(() => theirs.system.nextAttacks?.length === 1, { message: "the opponent's bonus" });
		const [held] = theirs.system.nextAttacks;
		expect([held.opponent, held.value, held.until]).toEqual([agent.uuid, 2, combat.round + 1]);
	}, SLOW);

	it("a Called Shot needs an Aim with a ranged weapon, and Cover Fire a target out of melee (p357–358)", async () => {
		const { agent, pistol, foe } = await range();
		// The GC is told and may go on; a player would be stopped. Neither attack is aimed, so the warning comes.
		const warned = [];
		const original = ui.notifications.warn.bind(ui.notifications);
		ui.notifications.warn = (text, options) => (warned.push(String(text)), original(text, options));
		try {
			const count = game.messages.size;
			fillNext({ action: "standardAttack", trick: "calledShot", aim: false });
			await withDice(everyDie(10), () => rollAttack(agent, { weapon: pistol.id }));
			await newMessage(count, isAttack, "the GC's Called Shot");
			expect(warned.some((text) => text === game.i18n.localize("spycraft.attack.calledShotAim")), warned.join(" | ")).toBe(true);
			warned.length = 0;
			fillNext({ action: "coverFire", intoMelee: true });
			await rollAttack(agent, { weapon: pistol.id });
			expect(warned.some((text) => text === game.i18n.format("spycraft.attack.coverFireMelee", { name: tokenOf(foe).name })), warned.join(" | ")).toBe(true);
		} finally {
			ui.notifications.warn = original;
		}
	}, SLOW);

	it("Total Defense is a full action from the Fluid window, and Fight Defensively after acting is warned of, or refused at enforce (p359, p363; M188)", async () => {
		const { agent, combatant } = await range({ combat: true });
		const app = await FluidInitiativeApp.open(combatant);
		const press = async (action) => {
			const button = await waitFor(() => app.element?.querySelector(`[data-action=${action}]`), { message: `the ${action} button` });
			button.click();
		};
		await press("totalDefense");
		await waitFor(() => agent.statuses.has("totalDefense") && combatant.system.spent === 2 && combatant.system.movedHalves === 2, { message: "Total Defense" });
		// Too late once a full action is spent (module/actions/combat-actions.js fightDefensivelyCombatant): refused at
		// enforce, else warned of and allowed, the GC's call.
		const pressWarned = (key) => refusedWith(key, { name: combatant.name }, () => press("fightDefensively"));
		await withSetting("budgetDial", "enforce", async () => {
			await pressWarned("spycraft.combat.fightDefensivelyLate");
			expect(agent.statuses.has("fightDefensively"), "refused at enforce").toBe(false);
		});
		await pressWarned("spycraft.combat.fightDefensivelyAnyway");
		await waitFor(() => agent.statuses.has("fightDefensively"), { message: "allowed anyway at the default" });
		await agent.toggleStatusEffect("fightDefensively", { active: false });
		await waitFor(() => !agent.statuses.has("fightDefensively"), { message: "the status taken off" });
		await combatant.update({ "system.spent": 0, "system.movedHalves": 0 });
		await press("fightDefensively");
		await waitFor(() => agent.statuses.has("fightDefensively"), { message: "fighting defensively" });
		expect(combatant.system.spent, "a free action").toBe(0);
	}, SLOW);

	it("a prone character braces as a free action, and the brace's +1 counts only inside its cone (p344, p356)", async () => {
		const { agent, foe, bystander, combatant } = await range({ combat: true });
		// Dropping prone is a half action of its own (p358; M150): the brace adds nothing to it.
		await agent.toggleStatusEffect("prone", { active: true });
		await waitFor(() => combatant.system.spent === 1, { message: "the drop's half action" });
		// Facing the targeted foe, straight east.
		await braceCombatant(combatant);
		await waitFor(() => agent.statuses.has("braced"), { message: "braced" });
		expect(combatant.system.spent, "free while prone").toBe(1);
		expect(braceCovers(agent, tokenOf(foe)), "the foe, in the cone").toBe(true);
		expect(braceCovers(agent, tokenOf(bystander)), "the bystander, further along the same line").toBe(true);
		const effect = agent.effects.find((each) => each.statuses.has("braced"));
		await effect.setFlag(SYSTEM_ID, "braceFacing", 180);
		expect(braceCovers(agent, tokenOf(foe)), "behind the cone").toBe(false);
	}, SLOW);

	it("shedding armor before the acid's save gives +1 a half action, costs them from the next count and leaves the armor's DR out (p335)", async () => {
		const { agent, combat, combatant } = await range({ combat: true });
		const [vest] = await giveItems(agent, "armor", ["Duty vest, Class IIA"]);
		await vest.update({ "system.worn": true });
		tokenOf(agent).control({ releaseOthers: true });
		const damageCard = await dealDamage({ formula: "12", type: "acid", hits: 1 });
		const count = game.messages.size;
		fillNext({ choice: "armor:2" });
		await withDice(everyDie(5), async () => {
			await clickCard(damageCard, "[data-area-action=acid]");
			await waitFor(() => game.messages.get(damageCard.id).getFlag(SYSTEM_ID, "halfSaves"), { message: "the saves noted on the card" });
		});
		const save = await newMessage(count, (message) => cardState(message)?.save?.key === "reflex", "the Reflex save");
		expect(cardState(save).modifiers.some((modifier) => modifier.label === "unnamed" && modifier.value === 2), JSON.stringify(cardState(save).modifiers)).toBe(true);
		const held = Object.values(game.messages.get(damageCard.id).getFlag(SYSTEM_ID, "halfSaves"));
		expect(held[0].shed).toBe("armor");
		await waitFor(() => combatant.getFlag(SYSTEM_ID, "forfeitHalves") === 2, { message: "two half actions given up" });
		stage("the next count");
		await combat.nextRound();
		await waitFor(() => combatant.system.spent === 2 && !combatant.getFlag(SYSTEM_ID, "forfeitHalves"), { message: `spent at the count (${combatant.system.spent})` });
	}, SLOW);
});
