/**
 * Campaign qualities in play (p407–410): each test turns a quality on as the season's and watches the mechanic it
 * changes on live actors, checks, attacks and damage, against the same thing with no quality in play. The numbers
 * themselves are tested in tests/rules/campaign-qualities.test.js and campaign-wiring.test.js; this is the wiring.
 * Qualities with tests elsewhere: black and white's die and gladiators' stand offs (leftovers), revolving door
 * (m73-endurance), routine (gm-toolkit), wire fu's movement (m144-events), fast and slow growth (gc).
 */
import { tracksAmmo } from "../../module/actions/ammo.js";
import { activeCampaign, cqbRangeOf } from "../../module/actions/campaign.js";
import { buyFeat, campaignDefense, catchPhraseOffer, honorableOffer, natureModifier } from "../../module/actions/campaign-play.js";
import { applyDamage } from "../../module/actions/damage.js";
import { dispositionFor, setDisposition } from "../../module/actions/disposition.js";
import { cardState } from "../../module/chat/check-card.js";
import { XP_BY_LEVEL } from "../../module/rules/core-tables.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import {
	PISTOL, RIFLE, SLOW, agentWithGear, attackFromSheet, clickCard, linked, loc, releaseTargets, rollGcCheck, season, setSetting, tokenOf, tokensDrawn,
	viewScene, warnedBy
} from "./helpers.js";

/** An agent with a class's levels, each later level's vitality die showing 6. */
async function leveled(levels, data = {}, className = "Soldier") {
	const agent = await makeActor("agent", foundry.utils.mergeObject({ ...linked }, data));
	const [cls] = await giveItems(agent, "classes", className);
	await agent.update({ "system.advancement": Array.from({ length: levels }, () => ({ class: cls.id, vitality: 6 })), "system.actionDice.value": 6 });
	return agent;
}

/** Read a value off an actor with no quality in play, then with each set of qualities, the season cleared after. */
async function across(read, sets) {
	const values = {};
	await season();
	values.none = await read();
	for (const keys of sets) {
		await season(...[].concat(keys));
		values[[].concat(keys).join("+")] = await read();
	}
	await season();
	return values;
}

/** Heal an agent wholly, for the next hit. */
async function heal(agent) {
	await agent.update({ "system.vitality.damage": 0, "system.wounds.damage": 0, "system.stress": 0, "system.subdual": 0 });
	const gone = agent.effects.filter((effect) => effect.statuses.size).map((effect) => effect.id);
	if (gone.length) await agent.deleteEmbeddedDocuments("ActiveEffect", gone);
}

/** A card's DC, which the campaign has moved already (cakewalk, comedy of errors, and bulletproof or gritty for Medicine). */
const dcOf = (card) => cardState(card).dc;

describe("campaign-qualities", () => {
	it("fast and slow attributes, feats, Interests and proficiencies move Table 1.3's progressions on a live agent", async () => {
		const agent = await leveled(12);
		const read = () => ({
			attributes: agent.system.levels.filter((level) => level.increase).length,
			feats: agent.system.allowances.feats.allowed,
			interests: agent.system.allowances.interests.allowed,
			proficiencies: agent.system.allowances.proficiencies.allowed
		});
		const got = await across(read, [
			"fastAttributes", "slowAttributes", "fastFeats", "slowFeats", "fastInterests", "slowInterests", "fastProficiencies", "slowProficiencies"
		]);
		// At Level 12: attributes every 4 (3), 3 (4) or 5 (2); feats at 1 and every 3 (5), 2 (7) or 4 (4).
		expect(got.none.attributes).toBe(3);
		expect(got.fastAttributes.attributes, "fast attributes").toBe(4);
		expect(got.slowAttributes.attributes, "slow attributes").toBe(2);
		expect(got.fastFeats.feats - got.none.feats, "fast feats").toBe(2);
		expect(got.slowFeats.feats - got.none.feats, "slow feats").toBe(-1);
		// Interests at 2 and every 4 (2, 6, 10), 3 (2, 5, 8, 11) or 5 (2, 7, 12).
		expect(got.fastInterests.interests - got.none.interests, "fast Interests").toBe(1);
		expect(got.slowInterests.interests - got.none.interests, "slow Interests").toBe(0);
		expect(got.fastProficiencies.proficiencies, "fast proficiencies").toBeGreaterThan(got.none.proficiencies);
		expect(got.slowProficiencies.proficiencies, "slow proficiencies").toBeLessThan(got.none.proficiencies);
	}, SLOW);

	it("fast and slow growth change the XP a level needs", async () => {
		const agent = await leveled(2);
		const got = await across(() => agent.system.nextLevel.xp, ["fastGrowth", "slowGrowth"]);
		expect(got.fastGrowth, "half").toBe(Math.floor(got.none / 2));
		expect(got.slowGrowth, "double").toBe(got.none * 2);
	});

	it("small screen, jack-of-all-trades, soap, big budget, fragile, bleak and spirited change a live agent", async () => {
		const agent = await leveled(3);
		const offClass = () => Object.entries(agent.system.skills).filter(([, skill]) => skill.classSkill === false).length;
		const read = () => ({
			budget: agent.system.pointBuy.budget, offClass: offClass(), subplots: agent.system.allowances.subplots, wealth: agent.system.wealth.total,
			vitality: agent.system.vitality.max, dice: { ...agent.system.actionDice }
		});
		const got = await across(read, ["smallScreen", "jackOfAllTrades", "soap", "bigBudget", "fragile", "bleak", "spirited"]);
		expect(got.none.budget).toBe(36);
		expect(got.smallScreen.budget, "small screen").toBe(32);
		expect(got.none.offClass, "a Soldier has skills off its list").toBeGreaterThan(0);
		expect(got.jackOfAllTrades.offClass, "jack-of-all-trades").toBe(0);
		expect(got.soap.subplots - got.none.subplots, "soap").toBe(1);
		expect(got.bigBudget.wealth - got.none.wealth, "big budget").toBe(4);
		// A Soldier's d12 over two later levels: the 6 rolled here, or 4 under fragile, each with the Con modifier.
		expect(got.none.vitality - got.fragile.vitality, "fragile").toBe(4);
		expect(got.bleak.dice.count - got.none.dice.count, "bleak").toBe(-2);
		expect(got.bleak.dice.explode).toBe("none");
		expect(got.spirited.dice.count - got.none.dice.count, "spirited").toBe(2);
		expect(got.spirited.dice.explode).toBe("both");
		expect(got.spirited.dice.die, "a die size up").toBeGreaterThan(got.none.dice.die);
	}, SLOW);

	it("small screen warns of a starting score over 18, and modular trades feats for points", async () => {
		const agent = await leveled(1, { system: { attributes: { str: { base: 19 } } } });
		const keys = () => agent.system.warnings.map((warning) => warning.key);
		const over = await across(() => keys().includes("spycraft.warnings.startingScoreOver"), ["smallScreen"]);
		expect(over.none).toBe(false);
		expect(over.smallScreen, "small screen").toBe(true);
		await agent.update({ "system.modularFeats": 1 });
		const got = await across(() => ({ budget: agent.system.pointBuy.budget, feats: agent.system.allowances.feats.allowed }), ["modular"]);
		expect(got.modular.budget - got.none.budget, "a feat costs 2 points").toBe(-2);
		expect(got.modular.feats - got.none.feats, "and is a feat more").toBe(1);
	});

	it("faction, freelance and hybrid hold agents to the campaign's allegiance", async () => {
		const agent = await leveled(1, { system: { allegiance: "faction" } });
		const warned = () => agent.system.warnings.some((warning) => warning.key === "spycraft.warnings.allegianceCampaign");
		const got = await across(warned, ["faction", "freelance", "hybrid"]);
		expect(got).toEqual({ none: false, faction: false, freelance: true, hybrid: false });
	});

	it("big budget and shoe string budget move the Caliber of agents' picks and NPCs' equipment", async () => {
		const agent = await leveled(3);
		const npc = await makeActor("npc", { system: { category: "special" } });
		await setSetting("missionCaliber", 3);
		const got = await across(() => ({ pick: agent.system.loadout.missionCaliber, npc: JSON.stringify(npc.system.equipmentCarried) }), ["bigBudget", "shoeStringBudget"]);
		expect([got.none.pick, got.bigBudget.pick, got.shoeStringBudget.pick], "an agent's picks").toEqual([3, 4, 2]);
		expect(got.bigBudget.npc === got.none.npc, `an NPC's equipment under big budget: ${got.none.npc} to ${got.bigBudget.npc}`).toBe(false);
		expect(got.shoeStringBudget.npc === got.none.npc, `an NPC's equipment under shoe string: ${got.none.npc} to ${got.shoeStringBudget.npc}`).toBe(false);
	});

	it("the feat-tree qualities open their tree to any feat choice", async () => {
		const TREES = { theCircuit: "chase", clandestine: "covert", eliteOps: "basicSkill", theGreatGame: "tradecraft", guerillaWarfare: "terrain",
			theMarket: "gear", mercenary: "basicCombat", strangeProvidence: "chance", styleOverSubstance: "style" };
		for (const [key, tree] of Object.entries(TREES)) {
			await season(key);
			expect(activeCampaign().featTrees, key).toEqual([tree]);
		}
		// A Chase feat in a choice held to another tree: outside its tree, until The Circuit.
		const agent = await leveled(1);
		const pack = game.packs.get(`${game.system.id}.feats`);
		const index = await pack.getIndex({ fields: ["system.tree"] });
		const chase = index.find((entry) => entry.system?.tree === "chase");
		expect(chase, "a Chase feat in the pack").toBeTruthy();
		const data = (await pack.getDocument(chase._id)).toObject();
		const [feat] = await agent.createEmbeddedDocuments("Item", [foundry.utils.mergeObject(data, { "system.choiceTree": "covert" })]);
		const outside = () => agent.system.feats?.find?.((row) => row.id === feat.id)?.outsideTree
			?? agent.system.warnings.some((warning) => /tree/i.test(warning.key));
		const got = await across(outside, ["theCircuit", "clandestine"]);
		expect(got.none, "outside its tree as standard").toBe(true);
		expect(got.theCircuit, "The Circuit lets it in").toBe(false);
	}, SLOW);

	it("cakewalk and comedy of errors move skill DCs, errors and taking 10; spectacle moves the Triumph", async () => {
		// Strength is this agent's lowest score, so a Jump errs more under comedy of errors.
		const agent = await leveled(3, { system: { attributes: { str: { base: 8 }, dex: { base: 12 }, con: { base: 12 }, int: { base: 14 }, wis: { base: 12 }, cha: { base: 12 } } } });
		const read = async () => {
			const card = await rollGcCheck(agent, "acrobatics", "jump", { values: { dc: 20 } });
			const state = cardState(card);
			return { dc: dcOf(card), raw: state.dc, error: state.error, errorLimit: state.errorLimit, triumphAt: state.triumphAt, mode: state.mode, cap: state.cap };
		};
		const got = await across(read, ["cakewalk", "comedyOfErrors", "commonSpectacle", "rareSpectacle", "omniCompetent"]);
		expect(got.cakewalk.dc - got.none.dc, "cakewalk").toBe(-5);
		expect(got.comedyOfErrors.dc - got.none.dc, "comedy of errors").toBe(5);
		expect(got.comedyOfErrors.error - got.none.error, "the lowest attribute's checks").toBe(2);
		expect(got.none.errorLimit).toBe(null);
		expect(got.comedyOfErrors.errorLimit).toBe(2);
		expect([got.none.triumphAt, got.commonSpectacle.triumphAt, got.rareSpectacle.triumphAt]).toEqual([75, 60, 90]);
		expect(got.omniCompetent.cap, "no result cap").toBe(null);
		expect(got.omniCompetent.mode).toBe("active");
	}, { timeout: 150_000 });

	it("cakewalk never takes a DC below 10", async () => {
		const agent = await leveled(1);
		await season("cakewalk");
		expect(dcOf(await rollGcCheck(agent, "acrobatics", "jump", { values: { dc: 12 } }))).toBe(10);
		expect(dcOf(await rollGcCheck(agent, "acrobatics", "jump", { values: { dc: 8 } })), "one already lower stays").toBe(8);
		await season();
	});

	it("bulletproof and gritty move Medicine's DC and error range, and tense forbids taking 10", async () => {
		releaseTargets();
		const agent = await leveled(3);
		// First Aid is once a scene for each patient (p143), so each roll has its own, hurt alike.
		const patients = [];
		for (const y of [1, 2, 3]) patients.push(await makeActor("npc", { name: `Smoke Patient ${y}`, system: { category: "special" }, ...linked }));
		await viewScene([{ actor: agent, x: 2, y: 2 }, ...patients.map((actor, index) => ({ actor, x: 3, y: index + 1 }))]);
		for (const patient of patients) await patient.update(patient.system.healthUpdate("vitality", patient.system.vitality.max - 6));
		await tokensDrawn(agent, ...patients);
		const read = async () => {
			tokenOf(patients.shift()).setTarget(true, { releaseOthers: true });
			const card = await rollGcCheck(agent, "medicine", "firstAid", { values: { gearGrade: "1" } });
			return { dc: dcOf(card), error: cardState(card).error };
		};
		const got = await across(read, ["bulletproof", "gritty"]);
		expect(got.bulletproof.dc - got.none.dc).toBe(-5);
		expect(got.gritty.dc - got.none.dc).toBe(5);
		expect(got.gritty.error - got.none.error).toBe(2);
		expect(got.bulletproof.error, "never wider").toBeLessThan(got.none.error + 1);
		releaseTargets();

		// Trained, so the error range is 1 and taking 10 is allowed as standard (p98).
		await agent.update({ "system.skills.acrobatics.ranks": 4 });
		const taken = await rollGcCheck(agent, "acrobatics", "balance", { values: { dc: 15, take: "10" } });
		expect(cardState(taken).take, "taking 10 as standard").toBe(10);
		await season("tense");
		let refused = null;
		const warnings = await warnedBy(async () => {
			refused = await rollGcCheck(agent, "acrobatics", "balance", { values: { dc: 15, take: "10" } });
		}, "tense's refusal");
		expect(refused ?? null, "no card under tense").toBe(null);
		expect(warnings.length).toBeGreaterThan(0);
		await season();
	}, { timeout: 150_000 });

	it("mellow and tense scale stress; bulletproof and gritty move the massive damage save", async () => {
		const agent = await leveled(6);
		const stress = async () => {
			await heal(agent);
			await applyDamage(agent, { amounts: [6], types: ["stress"], ignoreDr: true, reason: "smoke" });
			return agent.system.stress;
		};
		const got = await across(stress, ["mellow", "tense"]);
		expect(got).toEqual({ none: 6, mellow: 3, tense: 12 });

		const asksSave = (amount) => async () => {
			await heal(agent);
			const count = game.messages.size;
			await applyDamage(agent, { amounts: [amount], types: ["lethal"], ignoreDr: true, reason: "smoke" });
			const text = loc("spycraft.damage.massive", { amount });
			return game.messages.contents.slice(count).some((message) => JSON.stringify(message.toObject()).includes(text));
		};
		const at30 = await across(asksSave(30), ["bulletproof", "gritty"]);
		const at20 = await across(asksSave(20), ["bulletproof", "gritty"]);
		expect(at30, "30 points: a save as standard and under gritty, none under bulletproof").toEqual({ none: true, bulletproof: false, gritty: true });
		expect(at20, "20 points: only under gritty").toEqual({ none: false, bulletproof: false, gritty: true });
	}, { timeout: 150_000 });

	it("blockbuster's saved halves resist it all, and wire fu halves a fall", async () => {
		const agent = await leveled(6);
		const lost = (hit) => async () => {
			await heal(agent);
			await applyDamage(agent, { ignoreDr: true, reason: "smoke", ...hit });
			return agent.system.vitality.damage + agent.system.wounds.damage;
		};
		const blast = await across(lost({ amounts: [10], types: ["explosive"], half: true }), ["blockbuster"]);
		expect(blast.none, "hurt as standard").toBeGreaterThan(0);
		expect(blast.blockbuster, "resisted entirely").toBe(0);
		const fall = await across(lost({ amounts: [11], types: ["falling"] }), ["wireFu"]);
		expect(fall.none).toBe(11);
		expect(fall.wireFu, "half, rounded down").toBe(5);
	}, SLOW);

	it("subtle, violent and black and white change an attack; bloodbath makes its threat a critical", async () => {
		releaseTargets();
		const agent = await agentWithGear([PISTOL]);
		await agent.update({ "system.nature": "good" });
		const target = await makeActor("npc", { ...linked, system: { category: "special", nature: "evil" } });
		await viewScene([{ actor: agent, x: 2, y: 2 }, { actor: target, x: 4, y: 2 }]);
		await tokensDrawn(agent, target);
		tokenOf(target).setTarget(true, { releaseOthers: true });
		const pistol = agent.items.find((item) => item.type === "weapon");
		const read = async () => {
			await pistol.update({ "system.ammo.shots": null }).catch(() => null);
			const card = await attackFromSheet(agent, pistol, {});
			const state = cardState(card);
			return { bonus: state.bonus, threat: state.threat, auto: Boolean(state.autoCritical), nature: natureModifier(agent, target) };
		};
		const got = await across(read, ["subtle", "violent", "blackAndWhite", "bloodbath"]);
		expect(got.subtle.bonus - got.none.bonus, "subtle").toBe(-1);
		expect(got.none.threat - got.violent.threat, "violent: the threat range 2 wider").toBe(2);
		expect(got.blackAndWhite.nature).toBe(2);
		expect(got.blackAndWhite.bonus - got.none.bonus, "black and white").toBe(2);
		expect([got.none.auto, got.bloodbath.auto]).toEqual([false, true]);
		releaseTargets();
	}, { timeout: 180_000 });

	it("bottomless clip stops a magazine weapon counting shots", async () => {
		const agent = await agentWithGear([RIFLE]);
		const rifle = agent.items.find((item) => item.type === "weapon");
		const got = await across(() => tracksAmmo(agent, rifle), ["bottomlessClip"]);
		expect(got).toEqual({ none: true, bottomlessClip: false });
	});

	it("gladiators and gunmen move CQB Range and Defense against ranged attacks", async () => {
		const agent = await leveled(3);
		const pack = game.packs.get(`${game.system.id}.feats`);
		const index = await pack.getIndex({ fields: ["system.tree"] });
		const melee = index.find((entry) => entry.system?.tree === "meleeCombat");
		expect(melee, "a Melee Combat feat in the pack").toBeTruthy();
		await agent.createEmbeddedDocuments("Item", [(await pack.getDocument(melee._id)).toObject()]);
		const read = () => ({
			cqb: cqbRangeOf(agent), ranged: campaignDefense(agent, { ranged: true }), close: campaignDefense(agent, { ranged: false }),
			increments: activeCampaign().rangeIncrements, aim: activeCampaign().aimWhileMoving
		});
		const got = await across(read, ["gladiators", "gunmen"]);
		expect([got.none.cqb, got.gladiators.cqb, got.gunmen.cqb]).toEqual([30, 20, 60]);
		expect(got.gladiators.ranged - got.none.ranged, "a point for the Melee Combat feat").toBe(1);
		expect(got.gladiators.close, "not against melee").toBe(0);
		expect(got.gunmen.increments).toBe(2);
		expect(got.gunmen.aim).toBe(true);
	});

	it("catch phrase: a threat offers it once a session, and it adds to Defense", async () => {
		const agent = await leveled(4, { system: { attributes: { cha: { base: 14 } } } });
		await season();
		expect(catchPhraseOffer(agent), "nothing without the quality").toBe(null);
		await season("catchPhrase");
		expect(catchPhraseOffer(agent), "twice the Charisma modifier, half the level in rounds").toEqual({ bonus: 4, rounds: 2 });
		const card = await rollGcCheck(agent, "acrobatics", "jump", { values: { dc: 15 }, natural: 20 });
		expect(cardState(card).catchPhrase, "on the card").toEqual({ bonus: 4, rounds: 2 });
		await clickCard(card, "[data-check-action=catchPhrase]");
		await waitFor(() => agent.statuses.has("catchPhrase"), { message: "the catch phrase said" });
		expect(campaignDefense(agent, { ranged: false }), "its Defense bonus").toBe(4);
		expect(catchPhraseOffer(agent), "once a session").toBe(null);
		await season();
	}, SLOW);

	it("paranoid, diplomatic, corrupt and virtuous change dealings with people", async () => {
		const agent = await leveled(3);
		const npc = await makeActor("npc", { system: { category: "standard" } });
		const persuade = async () => cardState(await rollGcCheck(agent, "impress", "persuasion", { values: { dc: 20 } })).bonus;
		const talk = await across(persuade, ["paranoid"]);
		expect(talk.paranoid - talk.none, "paranoid").toBe(-4);

		await setDisposition(npc, agent.id, "friendly", { force: true });
		const friendly = await across(() => dispositionFor(agent, npc, "impress", "persuasion")?.modifier ?? null, ["diplomatic"]);
		expect(friendly.none, "a friendly NPC helps").toBeGreaterThan(0);
		expect(friendly.diplomatic - friendly.none, "diplomatic").toBe(1);
		// Every NPC has a disposition toward every other (p459); diplomatic's +1 is a special character's, not a standard one's.
		const special = await makeActor("npc", { system: { category: "special" } });
		const standard = await makeActor("npc", { system: { category: "standard" } });
		for (const roller of [special, standard]) await setDisposition(npc, roller.id, "friendly", { force: true });
		const toward = (roller) => () => dispositionFor(roller, npc, "impress", "persuasion")?.modifier ?? null;
		const bySpecial = await across(toward(special), ["diplomatic"]);
		const byStandard = await across(toward(standard), ["diplomatic"]);
		expect(bySpecial.none, "an NPC's check reads it too").toBe(friendly.none);
		expect(bySpecial.diplomatic - bySpecial.none, "a special NPC's bonus").toBe(1);
		expect(byStandard.diplomatic - byStandard.none, "not a standard NPC's").toBe(0);
		expect(dispositionFor(npc, npc, "impress", "persuasion"), "none toward itself").toBe(null);

		const bribe = await across(() => honorableOffer(npc, "bribe"), ["corrupt"]);
		expect(bribe.none?.dice, "the GC may make a bribe's target honorable").toBeGreaterThan(0);
		expect(bribe.corrupt, "not under corrupt").toBe(null);
		const honor = await across(() => activeCampaign().honorExposure, ["corrupt", "virtuous"]);
		expect(honor).toEqual({ none: 1, corrupt: 0.5, virtuous: 2 });
	}, { timeout: 150_000 });

	it("speed-frame and thriller move Complex Tasks and Lead Advantages; feat purchase sells a feat for XP", async () => {
		const got = await across(() => ({ challenges: activeCampaign().complexChallenges, lead: activeCampaign().leadAdvantage }), ["speedFrame", "thriller"]);
		expect(got).toEqual({ none: { challenges: 0, lead: 0 }, speedFrame: { challenges: -1, lead: 1 }, thriller: { challenges: 1, lead: -1 } });

		const agent = await leveled(2);
		await agent.update({ "system.xp": XP_BY_LEVEL[2] + 2500 });
		await season();
		expect((await warnedBy(() => buyFeat(agent), "no feats for sale")).length, "refused without the quality").toBeGreaterThan(0);
		await season("featPurchase");
		answerDialog((dialog, element) => (element.querySelector("[data-action=yes]") ?? element.querySelector("button[data-action]")).click());
		expect(await buyFeat(agent), "bought").toBe(true);
		expect(agent.system.xp, "1,000 XP a Career Level").toBe(XP_BY_LEVEL[2] + 500);
		expect(agent.system.purchasedFeats).toBe(1);
		expect((await warnedBy(() => buyFeat(agent), "too little XP left")).length, "not below the level's XP").toBeGreaterThan(0);
		await season();
	}, SLOW);
});
