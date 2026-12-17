/**
 * M137: fixes against the book, played through the system's own documents. The Sniper's hurled weapons (p82), feats'
 * dodge bonuses (p174–196), Wealth raised to 10 at most (p199), retries that count the whole mission (p134–147), Strut's
 * die lasting the combat (p68), Undesired Attention's blast and the Thief's prizes (p405–406), an NPC's Appearance from
 * its Wealth (p445), pepper spray's and the stun gun's training (p252), the EMP's one use (p231), the Thompson's
 * magazines (p260) and tactical glasses (p235).
 *
 * The classes, feats and gear come from the compendiums. Dice are set where an outcome is tested.
 */
import { rollAttack } from "../../module/actions/attack.js";
import { useCharge } from "../../module/actions/battery.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { attemptsAt, lastFailure } from "../../module/actions/check-fields.js";
import { detectTrigger, logEvent } from "../../module/actions/events.js";
import { gainReactionDice } from "../../module/actions/hit-triggers.js";
import { endScene } from "../../module/actions/scene.js";
import { attackBonus, basicsFor, standingAttack, weaponRange } from "../../module/actions/attack/weapons.js";
import { combatContext } from "../../module/sheets/combat-context.js";
import { cardState } from "../../module/chat/check-card.js";
import { abilityKey } from "../../module/rules/classes.js";
import { matchWhen } from "../../module/rules/feat-conditions.js";
import { weaponDescriptor } from "../../module/rules/feat-rules.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import { releaseTargets } from "./dom.js";
import {
	PISTOL, RIFLE, SLOW, attackFromSheet, everyDie, fight, fillNext, pause, giveFeats, linked, makePlayer, newMessage, setSetting, setting, tokenOf, tokensDrawn, viewScene,
	warnedBy, withDice
} from "./helpers.js";

/** An agent with levels in one compendium class, and options picked for its abilities. */
async function classAgent(name, levels, picks = []) {
	const agent = await makeActor("agent", { ...linked, name: `Smoke ${name}` });
	const [cls] = await giveItems(agent, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	if (picks.length) await cls.update({ "system.picks": picks.map(([ability, option]) => ({ ability: abilityKey(ability), option })) });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	await waitFor(() => agent.system.careerLevel === levels, { message: `${name} ${levels}` });
	return agent;
}

/** A player's agent, which the event triggers count as the team's. */
async function ownedAgent() {
	const user = await makePlayer();
	return makeActor("agent", { ownership: { [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } });
}

describe("m137-fixes", () => {
	it("the Sniper's Surprise Shot, braced sneak dice, One Shot and Magic Touch reach a thrown axe, not a pistol (p82)", async () => {
		const sniper = await classAgent("Sniper", 9, [["Perfect Killer", "oneShot"]]);
		const [axe, pistol] = await giveItems(sniper, "weapons", ["Axe, throwing", PISTOL]);
		const ids = ["threat", "dice", "more", "oneShot", "attack"];
		// By the abilities' own names: a rule's name carries the option chosen, "Perfect Killer (One Shot)" (F-155).
		const abilities = ["Surprise Shot", "Ranged Sneak Attack", "Perfect Killer", "Magic Touch"];
		const rules = await waitFor(() => {
			const found = ids.map((id) => sniper.system.rules?.find((rule) => rule.id === id && rule.when?.weapon && abilities.includes(rule.baseName ?? rule.name)));
			return found.every(Boolean) ? found : null;
		}, { timeout: 20_000, message: `the Sniper's five rules (${(sniper.system.rules ?? []).filter((rule) => ids.includes(rule.id)).map((rule) => `${rule.id}/${rule.name}`).join(", ")})` });
		const descriptor = (item) => weaponDescriptor(item.system, { name: item.name, id: item.id });
		for (const rule of rules) {
			expect(matchWhen({ weapon: rule.when.weapon }, { weapon: descriptor(axe) }), `${rule.id} with the axe`).toBe(true);
			expect(matchWhen({ weapon: rule.when.weapon }, { weapon: descriptor(pistol) }), `${rule.id} with a 1-handed pistol`).toBe(false);
		}
	}, SLOW);

	it("a weapon row shows the forte, Magic Touch and One Shot with a rifle, and the bare numbers with a pistol (p30, p82; M209)", async () => {
		const sniper = await classAgent("Sniper", 9, [["Perfect Killer", "oneShot"]]);
		await sniper.update({ "system.proficiencies": ["rifle", "handgun"], "system.proficiencyFortes": ["rifle"] });
		const [rifle, pistol] = await giveItems(sniper, "weapons", ["AI AW, 7.62×51mm NATO", PISTOL]);
		await waitFor(() => sniper.system.rules?.some((rule) => rule.name === "Magic Touch" && rule.id === "attack"), { timeout: 20_000, message: "Magic Touch's rule" });
		const bare = (weapon) => attackBonus(sniper, weapon);
		const withRifle = standingAttack(sniper, rifle);
		expect(withRifle.bonus, "forte +1 and Magic Touch +2").toBe(bare(rifle) + 3);
		expect(withRifle.error, "One Shot takes the error range to 0").toBe(0);
		expect(withRifle.errorThreat).toBe("—/19–20");
		const withPistol = standingAttack(sniper, pistol);
		expect(withPistol.bonus).toBe(bare(pistol));
		expect(withPistol.errorThreat).toBe(pistol.system.errorThreat);
		// The rows the sheets draw read the same.
		const rows = combatContext(sniper).weapons;
		expect(rows.find((row) => row.id === rifle.id)).toMatchObject({ attack: `+${bare(rifle) + 3}`, errorThreat: "—/19–20" });
	}, SLOW);

	it("the attack dialog asks no box the roll settles: CQB Basics within CQB Range, Soldier of Fortune without Autofire (M209)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", { ...linked, name: "Smoke Soldier of Fortune" });
		await agent.update({ "system.proficiencies": ["rifle"] });
		await giveFeats(agent, ["CQB Basics"]);
		await giveItems(agent, "specialties", "Soldier of Fortune");
		const [boltAction, carbine] = await giveItems(agent, "weapons", ["AI AW, 7.62×51mm NATO", RIFLE]);
		await waitFor(() => ["CQB Basics", "Soldier of Fortune"].every((name) => agent.system.rules?.some((rule) => rule.name === name && rule.roll === "attack")),
			{ timeout: 20_000, message: "CQB Basics' and Soldier of Fortune's attack rules" });
		const target = await makeActor("npc");
		// 20 ft. apart: within CQB Range (p329).
		await viewScene([
			{ actor: agent, x: 5, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY },
			{ actor: target, x: 9, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }
		]);
		const [, targetToken] = await tokensDrawn(agent, target);
		targetToken.setTarget(true, { releaseOthers: true });
		let boxes = null;
		answerDialog((_dialog, element) => {
			boxes = [...element.querySelectorAll("[name^='featRules.']")].map((box) => box.closest("label")?.textContent.trim() ?? box.name);
		});
		const count = game.messages.size;
		await withDice(everyDie(15), () => rollAttack(agent, { weapon: boltAction.id }));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the bolt-action rifle's card");
		expect(boxes, "no box for either rule").toEqual([]);
		expect(cardState(card).modifiers.some((modifier) => modifier.name === "CQB Basics"), "CQB Basics counted").toBe(true);
		expect(cardState(card).modifiers.some((modifier) => modifier.name === "Soldier of Fortune"), "no Soldier of Fortune without Autofire").toBe(false);
		const autofire = await attackFromSheet(agent, carbine, { action: "autofire", volleys: 1 });
		expect(cardState(autofire).modifiers.some((modifier) => modifier.name === "Soldier of Fortune"), "Soldier of Fortune with Autofire").toBe(true);
		releaseTargets();
	}, SLOW);

	it("Dueling Supremacy's +2 is a dodge bonus, lost while vulnerable (p180, p344)", async () => {
		const agent = await makeActor("agent", linked);
		const before = agent.system.defense.total;
		await giveFeats(agent, ["Dueling Supremacy"]);
		await waitFor(() => agent.system.defense.dodge === 2, { message: `a dodge of 2 (${agent.system.defense.dodge})` });
		expect(agent.system.defense.total).toBe(before + 2);
		await agent.toggleStatusEffect("flatFooted", { active: true });
		await waitFor(() => agent.system.defense.dodge === 0, { message: "the dodge lost while flat-footed" });
	});

	it("Silver Spoon raises Spending Cash to 10 at most: $10,000, not $12,100 (p199)", async () => {
		const agent = await makeActor("agent", { ...linked, system: { wealth: { lifestyle: 1, possessions: 1, spendingCash: 9 } } });
		await giveFeats(agent, ["Silver Spoon"]);
		await waitFor(() => agent.system.wealth.cash === 10000, { message: `the mission's cash (${agent.system.wealth.cash})` });
	});

	it("a failed Detect Search still counts after the scene ends, so the retry's error range grows (p139)", async () => {
		const agent = await makeActor("agent", linked);
		const count = game.messages.size;
		fillNext({});
		await withDice([[2, 20]], () => rollSkillCheck(agent, "investigation", { check: "detectSearch", dc: 30 }));
		await newMessage(count, (message) => cardState(message)?.check === "detectSearch", "the failed search");
		await endScene();
		expect(lastFailure(agent, "investigation")?.check, "the retry box still offered").toBe("detectSearch");
		expect(attemptsAt(agent, "investigation", "detectSearch", "").failures).toBe(1);
	}, SLOW);

	it("Strut's die sits apart for the combat and is gone when it ends (p68)", async () => {
		const agent = await makeActor("agent", linked);
		await viewScene([{ actor: agent, x: 5, y: 5 }]);
		const combat = await fight([tokenOf(agent)], [20]);
		await combat.startCombat();
		const dice = agent.system.actionDice.value;
		await gainReactionDice(agent, { gainDice: 1, name: "Strut", time: "free", lasts: "combat" });
		await waitFor(() => agent.system.actionDice.value === dice + 1, { message: "the bonus die" });
		await combat.delete();
		await waitFor(() => agent.system.actionDice.value === dice, { message: `the die gone with the combat (${agent.system.actionDice.value})` });
	}, SLOW);

	it("a big blast earlier in the mission still sets off Undesired Attention (p406)", async () => {
		await ownedAgent();
		await setSetting("eventLog", {});
		await logEvent("blasts", { damage: 24 });
		await endScene();
		expect(detectTrigger("undesiredAttention")).toBeTruthy();
		await setSetting("eventLog", {});
	}, SLOW);

	it("the Thief's trigger reads prizes the team gains outside the Intel Phase, not a cheap item (p405)", async () => {
		const agent = await ownedAgent();
		await setSetting("eventLog", {});
		const mission = setting("mission") ?? {};
		// An Intel Phase pick is no prize.
		await setSetting("mission", { ...mission, intelPhase: true });
		await agent.createEmbeddedDocuments("Item", [{ name: "Smoke Intel Pick", type: "gear", system: { caliber: 3 } }]);
		await pause(500);
		expect(detectTrigger("thief")).toBe("");
		await setSetting("mission", { ...mission, intelPhase: false });
		await agent.createEmbeddedDocuments("Item", [{ name: "Smoke Trinket", type: "gear", system: { caliber: 1 } }]);
		await agent.createEmbeddedDocuments("Item", [{ name: "Smoke Prize", type: "gear", system: { caliber: 3 } }]);
		await waitFor(() => (setting("eventLog")?.prizes ?? []).length === 1, { message: `one prize logged (${JSON.stringify(setting("eventLog"))})` });
		expect(detectTrigger("thief")).toContain("Smoke Prize");
		await setSetting("mission", mission);
		await setSetting("eventLog", {});
	}, SLOW);

	it("an NPC's Wealth grade gives its Lifestyle row's Appearance modifier (p445, p218)", async () => {
		const rich = await makeActor("npc", { system: { grades: { wealth: 10 } } });
		const none = await makeActor("npc", { system: { grades: { wealth: 0 } } });
		expect(rich.system.skills.impress.appearance).toBe(4);
		expect(rich.system.skills.notice.appearance).toBe(0);
		expect(none.system.skills.impress.appearance).toBe(0);
	});

	it("pepper spray uses Handgun with Dex; the ranged stun gun Blunt in melee and Handgun fired, 4 increments out (p252)", async () => {
		const agent = await makeActor("agent", linked);
		const [spray, stunGun] = await giveItems(agent, "weapons", ["Pepper spray", "Stun gun, ranged"]);
		expect(spray.system.proficiency).toBe("handgun");
		expect(basicsFor(agent, spray).attribute).toBe("dex");
		expect(basicsFor(agent, spray).penalty).toBe(-2);
		expect(stunGun.system.proficiency).toBe("blunt");
		expect(basicsFor(agent, stunGun).attribute).toBe("dex");
		expect(basicsFor(agent, stunGun).penalty).toBe(-4);
		expect(stunGun.system.quirks.switchFree).toBe(true);
		await stunGun.update({ "system.switched": true });
		const fired = agent.items.get(stunGun.id).system;
		expect(fired.attackAs.proficiency).toBe("handgun");
		expect(fired.attackAs.ranged).toBe(true);
		expect(weaponRange(fired, fired.category, { thrown: 0, strMod: 0, effects: {} }).limit).toBe(4);
	});

	it("an EMP's one use is spent, and a second Fire is refused until it's recharged (p231)", async () => {
		const agent = await makeActor("agent", linked);
		const [emp] = await giveItems(agent, "gadgets", ["EMP"]);
		expect(await useCharge(emp)).toBe(true);
		const warnings = await warnedBy(() => useCharge(agent.items.get(emp.id)));
		expect(warnings.join(" ")).toContain("battery life");
	});

	it("the Thompson M1928 comes with a choice of four magazines (p260)", async () => {
		const agent = await makeActor("agent", linked);
		const [thompson] = await giveItems(agent, "weapons", ["Thompson M1928, .45 ACP"]);
		expect(thompson.system.ammoOptions).toHaveLength(4);
	});

	it("tactical glasses' DR counts only against a Called Shot (p235, p287)", async () => {
		const agent = await makeActor("agent", linked);
		const [glasses] = await giveItems(agent, "upgrades", ["Tactical glasses"]);
		await glasses.update({ "system.worn": true });
		await waitFor(() => agent.system.combat.calledShotDr?.ranged === 2, { message: "the glasses' Called Shot DR" });
		expect(agent.system.combat.dr).toEqual({ melee: 0, ranged: 0 });
	});
});

