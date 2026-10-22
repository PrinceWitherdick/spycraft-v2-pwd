/**
 * NPCs (M6) in a live world: the sample NPCs imported from the pack, grades at the Threat Level,
 * qualities, XP, the stat block written out and read back in, skill checks, natural attacks and the
 * qualities played from the Combat tab.
 */
import { cardState } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { countedGrades } from "../../module/rules/npc.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, importFromPack, it, makeActor, messagesSince, sceneWithTokens, stage, waitFor } from "./harness.js";
import { click, clickCard, everyDie, fight, fill, fillNext, flagOf, newMessage, pause, rendered, setSetting, setting, sheetOn, tokenOf, tokensDrawn, withDice } from "./helpers.js";
import { checkSheet, expectClean } from "./sheet-checks.js";

// ---- Helpers ----

/** The sample NPCs' names. */
const sampleNames = () => game.packs.get(`${SYSTEM_ID}.npcs`).index.filter((row) => row.type === "npc").map((row) => row.name).sort();

/** An agent and an NPC on a scene, the agent targeted, as the NPC's GC would set up a scene. */
async function facingAgent(npcActor) {
	stage(`a scene with ${npcActor.name}`);
	const agent = await makeActor("agent", { prototypeToken: { actorLink: true } });
	await sceneWithTokens([agent, npcActor]);
	// Let the tokens finish drawing before targeting, or Foundry's target arrows have nothing to draw on.
	await tokensDrawn(agent, npcActor);
	await pause(250);
	tokenOf(agent).setTarget(true, { releaseOthers: true });
	return { agent, agentToken: tokenOf(agent), npcToken: tokenOf(npcActor), npc: tokenOf(npcActor).actor };
}

/** The finite numbers every NPC should derive. */
function expectNumbers(actor) {
	const system = actor.system;
	const label = actor.name;
	for (const [what, value] of Object.entries({
		defense: system.defense.total, initiative: system.initiative.total, damageSave: system.damageSaveTotal,
		melee: system.attackBonus.melee, ranged: system.attackBonus.ranged, xp: system.xp.total, mission: system.xp.mission,
		fortitude: system.saves.fortitude.total, reflex: system.saves.reflex.total, will: system.saves.will.total,
		speed: system.speed, knowledge: system.knowledge, gcDie: system.gcDie, vitality: system.vitality.max, wounds: system.wounds.max
	})) expect(value, `${label} ${what}`).toBeFinite();
	expect(system.xp.total >= 0, `${label} XP not below 0`).toBeTruthy();
	for (const [key, skill] of Object.entries(system.skills)) {
		for (const bonus of skill.bonuses) expect(bonus.total, `${label} ${key}`).toBeFinite();
	}
}

// ---- Tests ----

describe("npc", () => {
	it("every sample NPC imports with finite numbers and a clean sheet", async () => {
		const names = sampleNames();
		// 51 sample NPCs, 26 animals, the security drone and the vehicle crew member (p285, p291, p455–458).
		expect(names.length).toBe(79);
		for (const name of names) {
			const actor = await importFromPack("npcs", name);
			expectNumbers(actor);
			const sheet = await checkSheet(actor);
			await sheet.close({ animate: false });
		}
	}, { timeout: 480_000 });

	it("standard and special NPCs take damage differently", async () => {
		const thug = await importFromPack("npcs", "Thug");
		const hitman = await importFromPack("npcs", "Hitman");
		expect(thug.system.special).toBe(false);
		expect(thug.system.damageKind).toBe("standard");
		expect(thug.system.vitality.max).toBe(0);
		expect(hitman.system.special).toBe(true);
		expect(hitman.system.damageKind).toBe("special");
		expect(hitman.system.vitality.max).toBeGreaterThan(0);
		expect(hitman.system.wounds.max).toBeGreaterThan(0);
		// A special NPC counts ×4 toward the mission.
		expect(hitman.system.xp.mission).toBe(hitman.system.xp.total * 4);
		const thugSheet = await sheetOn(thug, "combat");
		expect(thugSheet.element.textContent).toContain(game.i18n.localize("spycraft.npc.stats.damageSave"));
		const hitmanSheet = await sheetOn(hitman, "combat");
		expect(hitmanSheet.element.textContent.includes(game.i18n.localize("spycraft.npc.stats.damageSave"))).toBe(false);
	});

	it("the Threat Level setting changes every NPC's numbers", async () => {
		await setSetting("threatLevel", 1);
		const thug = await importFromPack("npcs", "Thug");
		const hitman = await importFromPack("npcs", "Hitman");
		expect(thug.system.threatLevels.met).toBe(1);
		const low = { attack: thug.system.stats.attack, defense: thug.system.defense.total, vitality: hitman.system.vitality.max };
		const sheet = await sheetOn(thug, "combat");
		await setSetting("threatLevel", 15);
		await waitFor(() => thug.system.threatLevels.met === 15, { message: "the Thug to read Threat Level 15" });
		expect(thug.system.stats.attack).toBeGreaterThan(low.attack);
		expect(thug.system.defense.total).toBeGreaterThan(low.defense);
		expect(hitman.system.vitality.max).toBeGreaterThan(low.vitality);
		// An open sheet redraws with the new numbers.
		await waitFor(() => sheet.element.textContent.includes(game.i18n.format("spycraft.npc.usedLevel", { value: thug.system.threatLevels.used })),
			{ message: "the sheet to show the new level" });
		// A fixed Threat Level on the NPC wins over the mission's.
		await thug.update({ "system.threatLevel": 3 });
		expect(thug.system.threatLevels.met).toBe(3);
	});

	it("Tier and a grade picked on the sheet move the numbers", async () => {
		await setSetting("threatLevel", 8);
		const thug = await importFromPack("npcs", "Thug");
		const sheet = await sheetOn(thug, "build");
		const grade = thug.system.grades.attack;
		const attack = thug.system.attackBonus.melee;
		const next = Math.min(10, grade + 3);
		fill(sheet.element, { "system.grades.attack": next });
		await waitFor(() => thug.system.grades.attack === next, { message: "the grade to save" });
		expect(thug.system.attackBonus.melee).toBeGreaterThan(attack);
		const used = thug.system.threatLevels.used;
		await thug.update({ "system.tier": 5 });
		expect(thug.system.threatLevels.used).toBeGreaterThan(used);
		expectClean(sheet.element, "the build tab");
	});

	it("qualities added on the sheet apply, and deleting them takes them back", async () => {
		const thug = await importFromPack("npcs", "Thug");
		const sheet = await sheetOn(thug, "build");
		const speed = thug.system.speed;
		const xp = thug.system.xp.total;
		const add = async (key) => {
			const select = await waitFor(() => sheet.element.querySelector("[data-new-quality]"), { message: "the quality list" });
			select.value = key;
			await click(sheet.element, "[data-action=addQuality]");
			await waitFor(() => thug.system.qualities.some((entry) => entry.key === key), { message: `${key} to be added` });
		};
		await add("fleet");
		expect(thug.system.speed).toBe(speed + 10);
		expect(thug.system.xp.total).toBeGreaterThan(xp);
		await add("hulking");
		expect(thug.system.size).toBe("L");
		await add("damageReduction");
		expect(thug.system.dr).toBeGreaterThan(0);
		await waitFor(() => sheet.element.querySelectorAll("tr[data-index] [data-action=deleteQuality]").length >= 3, { message: "the rows" });
		expectClean(sheet.element, "the build tab with qualities");
		const index = thug.system.qualities.findIndex((entry) => entry.key === "fleet");
		await click(sheet.element, `tr[data-index="${index}"] [data-action=deleteQuality]`);
		await waitFor(() => !thug.system.qualities.some((entry) => entry.key === "fleet"), { message: "fleet to go" });
		expect(thug.system.speed).toBe(speed);
	});

	it("XP adds up and follows the GC's adjustment", async () => {
		for (const name of ["Thug", "Hitman", "Werewolf", "Zombie", "Giant Brute"]) {
			const actor = await importFromPack("npcs", name);
			const xp = actor.system.xp;
			expect(xp.total, `${name} XP`).toBeFinite();
			expect(xp.base, `${name} base`).toBeGreaterThan(0);
			const before = xp.total;
			await actor.update({ "system.xpAdjustment": Math.min(10, (actor.system.xpAdjustment ?? 0) + 2) });
			expect(actor.system.xp.total, `${name} adjusted`).toBe(before + 2);
			const sheet = await sheetOn(actor, "build");
			expect(sheet.element.textContent).toContain(String(actor.system.xp.total));
			await sheet.close({ animate: false });
		}
	});

	for (const name of ["Thug", "Giant Brute", "Femme Fatale", "Werewolf", "Special Forces Trooper"]) {
		it(`${name}'s stat block reads back into a blank NPC`, async () => {
			const original = await importFromPack("npcs", name);
			const source = await sheetOn(original, "build");
			const text = source.element.querySelector(".spycraft-npc__statblock").textContent.trim();
			expect(text).toContain(name);
			const copy = await makeActor("npc");
			const sheet = await sheetOn(copy, "build");
			fillNext({ text });
			await click(sheet.element, "[data-action=importStatBlock]");
			await waitFor(() => copy.name === original.name, { message: "the import" });
			await waitFor(() => copy.items.size === original.items.filter((item) => ["feat", "talent", "specialty"].includes(item.type)).length,
				{ message: "the feats and origins" });
			expect(copy.system.category).toBe(original.system.category);
			// A stat block lists only the grades the NPC's type counts (p445); the rest are left as they were.
			const counted = (actor) => Object.fromEntries(countedGrades(actor.system.category).map((key) => [key, actor.system.grades[key]]));
			expect(counted(copy)).toEqual(counted(original));
			const entries = (actor) => actor.system.qualities.map(({ key, rank, choice }) => `${key}/${rank}/${choice}`).sort();
			expect(entries(copy)).toEqual(entries(original));
			const skilled = (actor) => actor.system.skilled.map(({ skill, grade, focus }) => `${skill}/${grade}/${focus}`).sort();
			expect(skilled(copy)).toEqual(skilled(original));
			const names = (actor) => actor.items.map((item) => item.name).sort();
			expect(names(copy)).toEqual(names(original));
			// The GC's adjustment isn't in a stat block, so the XP differs by it.
			expect(copy.system.xp.total + (original.system.xpAdjustment ?? 0)).toBe(original.system.xp.total);
			await waitFor(() => sheet.element.querySelector(".spycraft-npc__statblock")?.textContent.trim().length > 0, { message: "the copy's stat block" });
		});
	}

	it("NPC skill checks roll from the Skills tab with Competence or the skilled grade", async () => {
		const thug = await importFromPack("npcs", "Thug");
		const sheet = await sheetOn(thug, "skills");
		const skill = Object.keys(thug.system.skills).find((key) => thug.system.skills[key].available && key === "athletics") ?? "notice";
		const count = game.messages.size;
		answerDialog(() => undefined);
		await click(sheet.element, `[data-action=rollSkill][data-skill="${skill}"]`);
		const card = await newMessage(count, (message) => cardState(message)?.skill === skill, "the skill check card");
		const state = cardState(card);
		expect(state.bonus).toBeFinite();
		// The ranks the card counts are the better of Competence and the skilled grade.
		expect(thug.system.skills[skill].ranks).toBe(Math.max(thug.system.stats.competence, thug.system.skills[skill].skilled ?? 0));
		expect(state.noCritical, "a standard NPC's threats stay threats").toBe(true);
		expectClean(await rendered(card), "the NPC's check card");
		expectClean(sheet.element, "the Skills tab");
	});

	it("a natural attack becomes a weapon the Combat tab rolls", async () => {
		const brute = await importFromPack("npcs", "Giant Brute");
		const { npc } = await facingAgent(brute);
		const sheet = await sheetOn(npc, "build");
		const index = npc.system.qualities.findIndex((entry) => entry.key === "naturalAttack");
		expect(index >= 0).toBeTruthy();
		await click(sheet.element, `tr[data-index="${index}"] [data-action=makeWeapon]`);
		const weapon = await waitFor(() => npc.items.find((item) => item.type === "weapon"), { message: "the claw weapon" });
		expect(weapon.system.category).toBe("unarmed");
		expect(weapon.system.damage).toBe("2d6");
		sheet.changeTab("combat", "primary", { force: true });
		const count = game.messages.size;
		answerDialog(() => undefined);
		await click(sheet.element, `[data-item-id="${weapon.id}"] [data-action=rollAttack]`);
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the claw attack");
		const attack = cardState(card).attack;
		expect(attack.weapon.id).toBe(weapon.id);
		expect(attack.damage.formula).toContain("2d6");
		expect(cardState(card).noCritical, "a special NPC may crit").toBe(false);
		expectClean(await rendered(card), "the claw attack card");
	});

	it("a feral NPC rages once per combat", async () => {
		const werewolf = await importFromPack("npcs", "Werewolf");
		const { npc, agentToken, npcToken } = await facingAgent(werewolf);
		const combat = await fight([agentToken, npcToken]);
		await combat.startCombat();
		const sheet = await sheetOn(npc, "combat");
		await click(sheet.element, "[data-action=feral]");
		await waitFor(() => npc.statuses.has("enraged"), { message: "the rage" });
		expect(npc.system.feralCombat).toBe(combat.id);
		await waitFor(() => sheet.element.querySelector("[data-action=feral]")?.disabled, { message: "the button to grey out" });
	});

	it("a fearsome NPC's presence calls for Will saves once a scene, and the GM applies a failure", async () => {
		const werewolf = await importFromPack("npcs", "Werewolf");
		const { npc, agent } = await facingAgent(werewolf);
		expect(npc.system.fearDc).toBeGreaterThan(10);
		const sheet = await sheetOn(npc, "combat");
		const count = game.messages.size;
		await withDice(everyDie(1), () => click(sheet.element, "[data-action=rollPresence][data-quality=fearsome]"));
		const save = await newMessage(count, (message) => cardState(message)?.save?.consequence?.type === "presence", "the Will save");
		expect(cardState(save).actor).toBe(agent.uuid);
		expect(cardState(save).dc).toBe(npc.system.fearDc);
		await waitFor(() => npc.system.presence.length === 1, { message: "the save recorded on the NPC" });
		await waitFor(() => cardOutcome(cardState(game.messages.get(save.id))).success !== null, { message: "the save's outcome" });
		if (cardOutcome(cardState(game.messages.get(save.id))).success === false) {
			await clickCard(save, "[data-check-action=resolve]");
			await waitFor(() => agent.statuses.has("frightened"), { message: "the agent to be frightened" });
		}
		// Fearsome asks once a scene.
		const again = game.messages.size;
		await click(sheet.element, "[data-action=rollPresence][data-quality=fearsome]");
		await pause();
		expect(messagesSince(again).some((message) => cardState(message)?.save)).toBe(false);
	});

	it("the GM promotes a standard NPC with 2 of the GC's dice", async () => {
		await setSetting("gcActionDice", 5);
		const thug = await importFromPack("npcs", "Thug");
		const sheet = await sheetOn(thug, "combat");
		await click(sheet.element, "[data-action=promote]");
		await waitFor(() => thug.system.promoted, { message: "the promotion" });
		expect(setting("gcActionDice")).toBe(3);
		expect(thug.system.damageKind).toBe("special");
		expect(thug.system.vitality.max).toBeGreaterThan(0);
		expect(thug.system.xp.perScene).toBeTruthy();
		await waitFor(() => !sheet.element.querySelector("[data-action=promote]"), { message: "Promote to go" });
		expectClean(sheet.element, "the promoted NPC's Combat tab");
	});

	it("spending Reputation adds a quarter of the cost to the XP", async () => {
		const hitman = await importFromPack("npcs", "Hitman");
		const sheet = await sheetOn(hitman, "combat");
		const xp = hitman.system.xp.total;
		fillNext({ label: "a favour", cost: 6 });
		await click(sheet.element, "[data-action=spendReputation]");
		await waitFor(() => hitman.system.reputationCosts.length === 1, { message: "the cost recorded" });
		expect(hitman.system.xp.total).toBe(xp + 2);
		await waitFor(() => sheet.element.querySelector("[data-action=deleteReputation]"), { message: "the cost's row" });
		expectClean(sheet.element, "the Combat tab with Reputation spent");
		await click(sheet.element, "[data-action=deleteReputation]");
		await waitFor(() => hitman.system.reputationCosts.length === 0, { message: "the cost removed" });
		expect(hitman.system.xp.total).toBe(xp);
	});

	it("a trained animal attacks on command, and a swarm hits automatically", async () => {
		const dog = await makeActor("npc", {
			name: "Smoke dog",
			system: {
				category: "animal",
				qualities: [{ key: "naturalAttack", rank: 2, choice: "bite" }, { key: "attackOnCommand", rank: 1, choice: "" }, { key: "swarm", rank: 1, choice: "" }]
			}
		});
		expect(dog.system.animal).toBe(true);
		const { npc, agent } = await facingAgent(dog);
		let sheet = await sheetOn(npc, "build");
		await click(sheet.element, "tr[data-index=\"0\"] [data-action=makeWeapon]");
		const bite = await waitFor(() => npc.items.find((item) => item.type === "weapon"), { message: "the bite" });
		sheet = await sheetOn(npc, "combat");
		let count = game.messages.size;
		answerDialog(() => undefined);
		await click(sheet.element, "[data-action=command][data-quality=attackOnCommand]");
		const attack = await newMessage(count, (message) => cardState(message)?.attack, "the commanded attack");
		expect(cardState(attack).attack.weapon.id).toBe(bite.id);
		count = game.messages.size;
		fillNext({ squares: 5 });
		await click(sheet.element, "[data-action=swarm]");
		const damage = await newMessage(count, (message) => flagOf(message, "damage"), "the swarm's damage card");
		expect(flagOf(damage, "damage").target).toBe(agent.uuid);
		expect(flagOf(damage, "damage").formula, "5 squares double the damage").toMatch(/\*\s*2$/);
		expectClean(await rendered(damage), "the swarm's damage card");
		expectClean(sheet.element, "the animal's Combat tab");
	});

	it("a clumsy NPC's move is marked from the Combat tab in combat", async () => {
		const zombie = await importFromPack("npcs", "Zombie");
		const { npc, agentToken, npcToken } = await facingAgent(zombie);
		const combat = await fight([agentToken, npcToken], [20, 19]);
		await combat.startCombat();
		const sheet = await sheetOn(npc, "combat");
		await click(sheet.element, "[data-action=toggleMoved]");
		const combatant = combat.combatants.find((entry) => entry.tokenId === npcToken.id);
		await waitFor(() => combatant.system.moved > 0, { message: "the move to be marked" });
		// A standard construct makes an item's Damage save and breaks.
		expect(npc.system.construct).toBe(true);
		expect(npc.system.constructCondition).toBe("intact");
		await expectClean(sheet.element, "the Zombie's Combat tab");
	});

	it("an NPC with feats and an origin renders every tab after play", async () => {
		const trooper = await importFromPack("npcs", "Special Forces Trooper");
		await giveItems(trooper, "feats", (await game.packs.get(`${SYSTEM_ID}.feats`).getIndex()).contents[0].name);
		await trooper.update({ "system.stress": 3, "system.subdual": 2 });
		const sheet = await checkSheet(trooper);
		expect(sheet.element.querySelector(".spycraft-npc__statblock").textContent).toContain("Special Forces Trooper");
	});
});
