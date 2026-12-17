/**
 * M92: gear you call your own (p199). Favored Gear's dice and costs as each session starts, Trademark Gear's doubled
 * boosts, Clean and Polished's 24 hours away, and Mother Hen's shielded Possession.
 */
import { startSession } from "../../module/actions/action-dice.js";
import { rollAttack } from "../../module/actions/attack/roll.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { checkItemChoices } from "../../module/actions/check-item.js";
import { useFeatAction } from "../../module/actions/feat-rules.js";
import { damageCarriedItem } from "../../module/actions/item-damage.js";
import { ASIDE_FLAG, shieldPossession } from "../../module/actions/own-gear.js";
import { saveBonusOf } from "../../module/actions/repair.js";
import { cardState } from "../../module/chat/check-card.js";
import { parseDamage } from "../../module/rules/damage.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, waitFor } from "./harness.js";
import {
	PISTOL, SLOW, advanceClock, agentWithGear, cardElement, clickCard, everyDie, fillNext, flagOf, giveFeats, newMessage, rendered, setDc, setSetting,
	setting, warningKeys, withDice
} from "./helpers.js";

/** An armed agent whose pistol is a Possession, holding the feats named, each picking it. */
async function ownGearAgent(feats) {
	const agent = await agentWithGear([PISTOL]);
	const pistol = agent.items.find((item) => item.name === PISTOL);
	await pistol.update({ "system.pick.source": "possession" });
	const held = await giveFeats(agent, feats);
	await agent.updateEmbeddedDocuments("Item", held.filter((feat) => feat.system.pickKind === "possession").map((feat) => ({ _id: feat.id, "system.pick": PISTOL })));
	return { agent, pistol };
}

/** The agent's dice held apart for an item. */
const heldFor = (agent, name) => (agent.system.actionDice.extra ?? []).filter((entry) => entry.item === name && entry.count > 0);

/** Run a test with the mission's Caliber set, putting it back after. */
async function withCaliber(caliber, run) {
	const was = setting("missionCaliber");
	await setSetting("missionCaliber", caliber);
	try {
		return await run();
	} finally {
		await setSetting("missionCaliber", was);
	}
}

/** Answer the next check dialog, picking the item it's made with in Made with ("" for none). */
function madeWith(item) {
	answerDialog((_dialog, element) => {
		const select = element.querySelector("select[name='madeWith']");
		expect(Boolean(select), "the check dialog's Made with").toBe(true);
		select.value = item?.id ?? "";
	});
}

/** A skill check made with an item or none, and its card's state. */
async function checkMadeWith(agent, item) {
	const count = game.messages.size;
	madeWith(item);
	await withDice(everyDie(10), () => rollSkillCheck(agent, "intimidate"));
	return newMessage(count, (message) => cardState(message)?.skill === "intimidate", "the check");
}

describe("m92-own-gear", () => {
	it("Favored Gear below the mission's Caliber gives dice that boost only checks made with it (p199)", async () => {
		const { agent, pistol } = await ownGearAgent(["Favored Gear"]);
		await waitFor(() => agent.system.rules?.some((rule) => rule.key === "favoredGear"), { message: "Favored Gear's rules" });
		expect(warningKeys(agent), "a Caliber II pistol is above a career level 3 agent's Caliber I").toContain("spycraft.warnings.favoredCaliber");
		await withCaliber(4, async () => {
			await startSession([agent]);
			await waitFor(() => heldFor(agent, PISTOL).length === 1, { message: "the pistol's dice" });
			const [entry] = heldFor(agent, PISTOL);
			expect([entry.count, entry.lasts]).toEqual([2, "session"]);

			// A check made with it offers them; one made with nothing doesn't.
			const made = await checkMadeWith(agent, pistol);
			expect(cardState(made).madeWith).toBe(PISTOL);
			await rendered(made);
			const pool = agent.system.actionDice.value;
			await withDice([[4, agent.system.actionDice.die]], async () => {
				await clickCard(made, `[data-check-action="reserve.held.${entry.id}"]`);
				await waitFor(() => cardState(game.messages.get(made.id)).boosts.length === 1, { message: "the boost" });
			});
			expect(heldFor(agent, PISTOL)[0]?.count, "one of its dice spent").toBe(1);
			expect(agent.system.actionDice.value, "the pool untouched").toBe(pool);

			const other = await checkMadeWith(agent, null);
			expect(cardState(other).madeWith).toBe(undefined);
			await rendered(other);
			expect(cardElement(other).querySelector(`[data-check-action="reserve.held.${entry.id}"]`), "not offered").toBe(null);

			// An attack with it may spend them only on a threat.
			const count = game.messages.size;
			fillNext({});
			await withDice(everyDie(10), () => rollAttack(agent, { weapon: pistol.id }));
			const attack = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
			expect(cardState(attack).madeWith).toBe(PISTOL);
			await rendered(attack);
			expect(cardElement(attack).querySelector(`[data-check-action="reserve.held.${entry.id}"]`), "no boost on an attack").toBe(null);
		});
	}, SLOW);

	it("Favored Gear above the mission's Caliber costs the dice, or the item for the mission (p199)", async () => {
		const aside = await ownGearAgent(["Favored Gear"]);
		const pays = await ownGearAgent(["Favored Gear"]);
		const plain = await agentWithGear([]);
		await waitFor(() => [aside, pays].every(({ agent }) => agent.system.featEffects !== undefined
			&& agent.items.some((item) => item.name === "Favored Gear" && item.system.pick === PISTOL)), { message: "the feats picked" });
		await withCaliber(1, async () => {
			answerDialog(() => "aside");
			await startSession([aside.agent]);
			await waitFor(() => aside.pistol.getFlag(SYSTEM_ID, ASIDE_FLAG)?.mission === String(setting("missionCount")), { message: "set aside" });
			fillNext({});
			expect(await rollAttack(aside.agent, { weapon: aside.pistol.id }), "out of reach this mission").toBe(null);
			// Set aside, it's as good as not carried: no checks with it, and nothing to do with it on its sheet.
			const held = aside.agent.items.get(aside.pistol.id);
			expect(held.system.setAside).toBe(true);
			expect(checkItemChoices(aside.agent).map((item) => item.id), "not offered for checks").not.toContain(held.id);
			const { gearPlayContext } = await import("../../module/sheets/gear-play.js");
			expect(gearPlayContext(held)?.buttons ?? [], "no gear-play buttons").toEqual([]);
			// The agent file's rows say it's set aside: no In hand, no draw or drop, no attack (F-154).
			const { readyControl, weaponRow } = await import("../../module/sheets/combat-context.js");
			expect(readyControl(aside.agent, held), "no ready control").toBe(null);
			expect(weaponRow(aside.agent, held)).toMatchObject({ aside: true, rollable: false });
			const sheet = await aside.agent.sheet.render({ force: true });
			const { openTab } = await import("./helpers.js");
			const field = await openTab(sheet, "main");
			const card = field.querySelector(`.spycraft-weapon-card[data-item-id="${held.id}"]`);
			if (card) {
				expect(card.textContent, "the Field row").toContain(game.i18n.localize("spycraft.agent.file.setAside"));
				expect(card.textContent).not.toContain(game.i18n.localize("spycraft.agent.file.inHand"));
			}
			await sheet.close({ animate: false });

			answerDialog(() => "discard");
			await startSession([pays.agent, plain]);
			await waitFor(() => pays.agent.system.actionDice.value === plain.system.actionDice.value - 1, { message: "1 die discarded" });
			expect(pays.pistol.getFlag(SYSTEM_ID, ASIDE_FLAG)).toBeFalsy();
		});
	}, SLOW);

	it("Trademark Gear's boosts roll 2 dice a die on its checks and damage (p199)", async () => {
		const { agent, pistol } = await ownGearAgent(["Favored Gear", "Signature Gear", "Trademark Gear"]);
		await waitFor(() => agent.system.rules?.some((rule) => rule.key === "damageDoubleBoost"), { message: "Trademark Gear's rules" });
		expect(warningKeys(agent).filter((key) => /signature|trademark/i.test(key)), "the picks hold together").toEqual([]);
		const check = await checkMadeWith(agent, pistol);
		expect(cardState(check).perDie).toBe(2);
		expect(cardState(await checkMadeWith(agent, null)).perDie, "not made with it").toBe(1);

		let count = game.messages.size;
		fillNext({});
		await withDice(everyDie(20), () => rollAttack(agent, { weapon: pistol.id }));
		const attack = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		// Signature's +1 and Trademark's +2 are both morale bonuses: the best counts, +2 in all (F-151, p98, p199).
		expect(cardState(attack).attack.damage.formula, "the damage's flat bonus").toMatch(/\+ 2$/);
		await setDc(attack, 1);
		count = game.messages.size;
		await clickCard(attack, "[data-check-action=damage]");
		const damage = await newMessage(count, (message) => flagOf(message, "damage"), "the damage card");
		expect(flagOf(damage, "damage").perDie).toBe(2);
	}, SLOW);

	it("The gear feats cover the Possession they name, not mission gear of its name (F-153, p199)", async () => {
		const { agent, pistol } = await ownGearAgent(["Favored Gear", "Signature Gear", "Trademark Gear"]);
		await waitFor(() => agent.system.rules?.some((rule) => rule.key === "damageDoubleBoost"), { message: "Trademark Gear's rules" });
		const [twin] = await giveItems(agent, "weapons", [PISTOL]);
		await twin.update({ "system.pick.source": "mission", "system.ready": "drawn" });
		const attackWith = async (weapon) => {
			const count = game.messages.size;
			fillNext({});
			await withDice(everyDie(10), () => rollAttack(agent, { weapon: weapon.id }));
			return cardState(await newMessage(count, (message) => cardState(message)?.attack, "the attack card"));
		};
		// The pistol's own damage, 1d10+1, before any feat's bonus.
		const base = parseDamage(pistol.system.damage).formula;
		const own = await attackWith(pistol);
		expect(own.attack.damage.formula, "the Possession's morale bonus").toBe(`${base} + 2`);
		expect(own.madeWithSource).toBe("possession");
		const copy = await attackWith(twin);
		expect(copy.attack.damage.formula, "the mission copy's damage: no bonus").toBe(base);
		expect(copy.madeWithSource).toBe("mission");
		const { cardDice } = await import("../../module/rules/own-gear.js");
		expect(cardDice([{ id: "a", item: PISTOL, count: 1 }], copy), "the favored dice aren't the copy's").toEqual([]);
		// Nor can a critical failure spare it.
		const { unbreakableItem } = await import("../../module/rules/gear-feats.js");
		expect(unbreakableItem(twin.name, agent.system.featEffects, twin.system.pick.source)).toBe(false);
		expect(unbreakableItem(pistol.name, agent.system.featEffects, pistol.system.pick.source)).toBe(true);
	}, SLOW);

	it("Each gear feat names 1 item: two Possessions of one name are favored apart, and Signature Gear covers only its own (F-153, p199)", async () => {
		const agent = await agentWithGear([PISTOL]);
		const first = agent.items.find((item) => item.name === PISTOL);
		await first.update({ "system.pick.source": "possession", "system.ready": "drawn" });
		const [second] = await giveItems(agent, "weapons", [PISTOL]);
		await second.update({ "system.pick.source": "possession", "system.ready": "drawn" });
		const [favoredA, favoredB, signature] = await giveFeats(agent, ["Favored Gear", "Favored Gear", "Signature Gear"]);
		// The pick's select sends the item's id; the feat keeps its name and its id.
		await agent.updateEmbeddedDocuments("Item", [
			{ _id: favoredA.id, "system.pick": first.id }, { _id: favoredB.id, "system.pick": second.id }, { _id: signature.id, "system.pick": second.id }
		]);
		expect(favoredB.system.pick).toBe(PISTOL);
		expect(favoredB.system.pickItem).toBe(second.id);
		await waitFor(() => [agent.system.featEffects?.unbreakable ?? []].flat().some((entry) => entry.item === second.id), { message: "Signature Gear's item" });
		const keys = (agent.system.warnings ?? []).map((warning) => warning.key);
		expect(keys, "two items, not one repeated").not.toContain("spycraft.warnings.favoredRepeated");
		expect(keys).not.toContain("spycraft.warnings.signatureNotFavored");
		const { favoredItems } = await import("../../module/actions/own-gear.js");
		expect(favoredItems(agent).map((item) => item.id).sort()).toEqual([first.id, second.id].sort());
		const attackWith = async (weapon) => {
			const count = game.messages.size;
			fillNext({});
			await withDice(everyDie(10), () => rollAttack(agent, { weapon: weapon.id }));
			return cardState(await newMessage(count, (message) => cardState(message)?.attack, "the attack card"));
		};
		// The pistol's own damage, 1d10+1, before any feat's bonus.
		const base = parseDamage(first.system.damage).formula;
		expect((await attackWith(second)).attack.damage.formula, "Signature Gear's item: +1 morale").toBe(`${base} + 1`);
		const other = await attackWith(first);
		expect(other.attack.damage.formula, "the other pistol of its name: none").toBe(base);
		expect(other.madeWithId).toBe(first.id);
		const { unbreakableItem } = await import("../../module/rules/gear-feats.js");
		expect(unbreakableItem(second.name, agent.system.featEffects, "possession", second.id)).toBe(true);
		expect(unbreakableItem(first.name, agent.system.featEffects, "possession", first.id), "not the other pistol").toBe(false);
	}, SLOW);

	it("A Possession's sheet shows what the owner's feats make of it: signal, device, save, lapsed polish (F-146, p199–200)", async () => {
		const { ownerNumberFacts } = await import("../../module/sheets/item-facts.js");
		const { agent, pistol } = await ownGearAgent(["Clean and Polished", "Mother Hen"]);
		await waitFor(() => pistol.system.owned.saveBonus === 4, { message: "Mother Hen's +4" });
		const label = (key) => game.i18n.localize(`spycraft.gear.ownedFacts.${key}`);
		expect(ownerNumberFacts(pistol).map((entry) => entry.label), "the save").toContain(label("save"));
		await pistol.update({ "system.carried": false });
		await advanceClock(25 * 3600);
		await pistol.update({ "system.carried": true });
		expect(ownerNumberFacts(pistol).map((entry) => entry.label), "the lapsed polish").toContain(label("polish"));
		await giveFeats(agent, ["Electronic Warrior"]);
		const [radio] = await giveItems(agent, "gear", "Radio, base");
		await radio.update({ "system.pick.source": "possession" });
		await waitFor(() => radio.system.owned.signal.power !== radio.system.powerValue, { message: "Electronic Warrior's signal" });
		expect(ownerNumberFacts(radio).map((entry) => entry.label), "the signal").toContain(label("signal"));
	}, SLOW);

	it("Clean and Polished lapses on a Possession away more than 24 hours, until it's cleaned (p199)", async () => {
		const { agent, pistol } = await ownGearAgent(["Clean and Polished"]);
		await waitFor(() => agent.system.featEffects?.polishedPossessions, { message: "Clean and Polished" });
		const errorCost = async () => {
			const count = game.messages.size;
			fillNext({});
			await withDice(everyDie(10), () => rollAttack(agent, { weapon: pistol.id }));
			return cardState(await newMessage(count, (message) => cardState(message)?.attack, "the attack card")).errorCost;
		};
		const polished = await errorCost();
		// A skill check made with it costs the extra die too; one made with nothing doesn't.
		expect(cardState(await checkMadeWith(agent, pistol)).errorCost, "a check with the polished pistol: 2 dice").toBe(2);
		expect(cardState(await checkMadeWith(agent, null)).errorCost, "a check with nothing: the usual 1").toBe(undefined);
		await pistol.update({ "system.carried": false });
		expect(pistol.system.awaySince).toBe(game.time.worldTime);
		await advanceClock(25 * 3600);
		await pistol.update({ "system.carried": true });
		expect(pistol.system.unpolished, "back after 25 hours").toBe(true);
		expect(await errorCost(), "an error costs no more").toBe(polished - 1);

		const action = agent.system.rules.find((rule) => rule.kind === "action" && rule.polish);
		const count = game.messages.size;
		const clock = game.time.worldTime;
		expect(await useFeatAction(agent, action.ref)).toBe(true);
		await newMessage(count, (message) => message.content.includes(pistol.name), "the cleaning note");
		// The hour passes on the game clock (F-156).
		await waitFor(() => game.time.worldTime === clock + 3600, { message: "the clock an hour on" });
		expect(pistol.system.unpolished).toBe(false);
		expect(await useFeatAction(agent, action.ref), "nothing left to clean").toBe(false);
		expect(await errorCost()).toBe(polished);
	}, SLOW);

	it("Tool Shed's hour at home moves the game clock on (F-156, p199)", async () => {
		const agent = await agentWithGear([]);
		await giveFeats(agent, ["Home Sweet Home", "Tool Shed"]);
		const action = await waitFor(() => agent.system.rules?.find((rule) => rule.kind === "action" && rule.key === "toolShed"), { message: "Tool Shed" });
		expect(action.hours).toBe(1);
		const clock = game.time.worldTime;
		const before = agent.items.size;
		fillNext({});
		expect(await useFeatAction(agent, action.ref)).toBe(true);
		await waitFor(() => agent.items.size === before + 1, { message: "the kit turned up" });
		await waitFor(() => game.time.worldTime === clock + 3600, { message: "the clock an hour on" });
	}, SLOW);

	it("Mother Hen takes half the damage to a carried Possession on a Reflex save (p199)", async () => {
		const { agent, pistol } = await ownGearAgent(["Clean and Polished", "Mother Hen"]);
		await waitFor(() => agent.system.featEffects?.shieldPossessions, { message: "Mother Hen" });
		const vitality = agent.system.vitality.value;
		answerDialog(() => "yes");
		const left = await withDice([[20, 20]], () => shieldPossession(pistol, 9));
		expect(left, "the item saves against the rest").toBe(4);
		// The 5 the owner takes, rounded up, less their DR, since the pistol isn't armor they wear.
		await waitFor(() => agent.system.vitality.value < vitality, { message: "vitality lost" });
		const lost = vitality - agent.system.vitality.value;
		expect(lost > 0 && lost <= 5, `lost ${lost}`).toBe(true);

		answerDialog(() => "no");
		expect(await shieldPossession(pistol, 9), "declined").toBe(9);
		await pistol.update({ "system.carried": false });
		expect(await shieldPossession(pistol, 9), "not carried").toBe(9);
	}, SLOW);

	it("Mother Hen raises a Possession's Damage save by 4 wherever it saves (F-150, p199)", async () => {
		const { agent, pistol } = await ownGearAgent(["Clean and Polished", "Mother Hen"]);
		await waitFor(() => agent.system.featEffects?.shieldPossessions, { message: "Mother Hen" });
		const printed = pistol.system.save ?? 0;
		expect(pistol.system.owned.saveBonus, "the derived bonus").toBe(4);
		expect(saveBonusOf(pistol), "the save every damage path rolls").toBe(printed + 4);
		answerDialog(() => "no");
		const save = await withDice([[10, 20]], () => damageCarriedItem(pistol, 10));
		expect(save.total, "1d20 + the printed save + 4").toBe(10 + printed + 4);
		// Mission gear isn't a Possession, so it keeps the printed save.
		await pistol.update({ "system.pick.source": "mission" });
		await waitFor(() => pistol.system.owned.saveBonus === 0, { message: "mission gear" });
		expect(saveBonusOf(pistol)).toBe(printed);
	}, SLOW);

	it("Mother Hen shields worn armor too, its owner taking their half past DR before it saves (p199)", async () => {
		const { agent } = await ownGearAgent(["Mother Hen"]);
		const [vest] = await giveItems(agent, "armor", "Tactical vest");
		await vest.update({ "system.worn": true, "system.pick.source": "possession" });
		await waitFor(() => agent.system.featEffects?.shieldPossessions, { message: "Mother Hen" });
		const vitality = agent.system.vitality.value;
		answerDialog(() => "yes");
		const save = await withDice([[20, 20], [20, 20]], () => damageCarriedItem(vest, 9, { types: ["lethal"] }));
		expect([save.damage, save.dc, save.spared, save.failed], "the vest saves against the other 4").toEqual([4, 12, false, false]);
		await waitFor(() => agent.system.vitality.value < vitality, { message: "vitality lost" });
		expect(vitality - agent.system.vitality.value, "all 5, the vest's DR not counting").toBe(5);
	}, SLOW);
});
