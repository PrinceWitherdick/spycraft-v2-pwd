/**
 * B7 of the live test's fixes: attack, defense and damage bonuses on the wrong weapon, at the wrong amount, or never
 * arriving (docs/plans/live-test-findings.md). Each test names the finding it would have caught. Page numbers are PDF
 * pages.
 */
import { defenseFor, defenseRulesFor, rollAttack } from "../../module/actions/attack.js";
import { addStatus } from "../../module/actions/conditions.js";
import { applyDamage } from "../../module/actions/damage.js";
import { standardDamage } from "../../module/actions/attack/damage.js";
import { rollRules, rollerContext, useFeatAction, usesLeftFor } from "../../module/actions/feat-rules.js";
import { weaponDescriptor } from "../../module/rules/feat-rules.js";
import { startManeuver } from "../../module/actions/maneuvers.js";
import { abilityKey } from "../../module/rules/classes.js";
import { cardState } from "../../module/chat/check-card.js";
import { dealDamage, postDamageCard } from "../../module/chat/damage-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, importFromPack, it, makeActor, waitFor } from "./harness.js";
import {
	PISTOL, RIFLE, SLOW, agentWithGear, attackFromSheet, cardElement, clickCard, setDc, setSetting, everyDie, fill, fillNext, giveFeats, linked, loc, newMessage, refusedWith, releaseTargets, rendered, tokenOf,
	tokensDrawn,
	viewScene, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

/**
 * An agent with levels in one compendium class, and options picked for its abilities.
 * @param {string} name
 * @param {number} levels
 * @param {[string, string][]} [picks] Ability names and option keys.
 * @returns {Promise<Actor>}
 */
async function classAgent(name, levels, picks = []) {
	const agent = await makeActor("agent", { ...linked, name: `Smoke ${name}` });
	const [cls] = await giveItems(agent, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	if (picks.length) await cls.update({ "system.picks": picks.map(([ability, option]) => ({ ability: abilityKey(ability), option })) });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	await waitFor(() => agent.system.careerLevel === levels, { message: `${name} ${levels}` });
	return agent;
}

const contestOf = (message) => message?.flags?.[SYSTEM_ID]?.contest ?? null;

/** The check card a contest's side rolled. */
const sideCard = (contest, side) => game.messages.contents.findLast((message) => cardState(message)?.contest?.message === contest.id && cardState(message).contest.side === side);

/** Roll a contest's side at a set natural. */
async function rollSide(contest, side, face) {
	await withDice(everyDie(face), async () => {
		await clickCard(contest, `[data-contest-action=roll][data-side=${side}]`);
		await waitFor(() => sideCard(contest, side), { message: `side ${side}'s check` });
	});
	return sideCard(contest, side);
}

/** An agent beside a special NPC, each with their token drawn. */
async function besideSpecial(agent) {
	releaseTargets();
	const npc = await makeActor("npc", { system: { category: "special" } });
	await viewScene([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: npc, x: 6, y: 5, disposition: HOSTILE }]);
	await tokensDrawn(agent, npc);
	return tokenOf(npc).actor;
}

/** The feat modifiers a check card counted, by name. */
const featLines = (card) => (cardState(card)?.modifiers ?? []).filter((modifier) => modifier.label === "feat").map((modifier) => `${modifier.name} ${modifier.value}`);

/** An agent and a Thug on a viewed scene, the Thug targeted. */
async function besideThug(agent, { gap = 1 } = {}) {
	const npc = await importFromPack("npcs", "Thug");
	await viewScene([{ actor: agent, x: 5, disposition: FRIENDLY }, { actor: npc, x: 5 + gap, disposition: HOSTILE }]);
	await tokensDrawn(agent, npc);
	tokenOf(npc).setTarget(true, { releaseOthers: true });
	return tokenOf(npc).actor;
}

describe("B7 final attacks with the right weapon", () => {
	it("F-112: Snap Shot's final attack opens with the weapon that dropped the opponent, not unarmed (p184)", async () => {
		const agent = await agentWithGear([PISTOL]);
		await giveFeats(agent, ["Snap Shot"]);
		await besideThug(agent, { gap: 2 });
		const pistol = agent.items.find((item) => item.name === PISTOL);
		const count = game.messages.size;
		fillNext({});
		await withDice(everyDie(19), () => rollAttack(agent, { weapon: pistol.id }));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		// The damage dropped the Thug (hit-triggers.js marks the card so as it's settled).
		await card.setFlag(SYSTEM_ID, "dropped", true);
		const element = await rendered(card, (html) => [...html.querySelectorAll("[data-card-extra^=reaction-]")].some((button) => button.textContent.includes("Snap")));
		let title = null;
		answerDialog((dialog) => {
			title = dialog.title;
			return "cancel";
		});
		[...element.querySelectorAll("[data-card-extra^=reaction-]")].find((button) => button.textContent.includes("Snap")).click();
		await waitFor(() => title, { message: "the final attack's dialog" });
		expect(title).toBe(loc("spycraft.attack.title", { weapon: PISTOL }));
	});

	it("F-112 (rules as written): Cleave after a shotgun's clubbing clubs again, as a melee attack (p179, p185)", async () => {
		const shotgun = "Winchester Model 1897, 12 gauge (shot)";
		const agent = await agentWithGear([shotgun]);
		await giveFeats(agent, ["This… is my Boom Stick!", "Cleave Basics"]);
		const gun = agent.items.find((item) => item.name === shotgun);
		await gun.update({ "system.ready": "drawn" });
		await waitFor(() => agent.system.featEffects?.shotgunClub, { message: "Boom Stick's club" });
		await besideThug(agent);
		const count = game.messages.size;
		fillNext({ choice: "club" });
		fillNext({});
		await withDice(everyDie(19), () => rollAttack(agent, { weapon: gun.id }));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the club attack");
		expect(cardState(card).attack.weapon.clubbing, "the card clubbed").toBe(true);
		await card.setFlag(SYSTEM_ID, "dropped", true);
		const element = await rendered(card, (html) => [...html.querySelectorAll("[data-card-extra^=reaction-]")].some((button) => button.textContent.includes("Cleave")));
		let title = null;
		answerDialog((dialog) => {
			title = dialog.title;
			return "cancel";
		});
		[...element.querySelectorAll("[data-card-extra^=reaction-]")].find((button) => button.textContent.includes("Cleave")).click();
		await waitFor(() => title, { message: "the cleave's dialog" });
		expect(title, "the club's attack, with no fire-or-club question").toBe(loc("spycraft.attack.title", { weapon: loc("spycraft.holds.clubName", { weapon: gun.name }) }));
	});
});

describe("B7 Defense", () => {
	it("F-091: Bloodstain Resistant adds the appearance modifier to Defense, but not in obvious armor (p203)", async () => {
		const agent = await makeActor("agent", linked);
		await agent.update({ "system.wealth.lifestyle": 10 });
		const appearance = agent.system.wealth.appearance;
		expect(appearance, "Lifestyle 10 looks good").toBeGreaterThan(0);
		const before = agent.system.defense.total;
		const [feat] = await giveFeats(agent, ["Bloodstain Resistant"]);
		await waitFor(() => agent.system.defense.total === before + appearance, { message: `Defense ${before} + ${appearance}` });
		// Dressed down, none; dressed to the Lifestyle again, back (rules as written).
		await agent.update({ "system.wealth.dressed": false });
		await waitFor(() => agent.system.defense.total === before, { message: `Defense ${before} dressed down` });
		await agent.update({ "system.wealth.dressed": true });
		await waitFor(() => agent.system.defense.total === before + appearance, { message: "Defense back once dressed to the Lifestyle" });
		const [suit] = await giveItems(agent, "armor", "Biohazard suit (sealed)");
		await suit.update({ "system.worn": true });
		const suited = agent.system.defense.total;
		await feat.delete();
		await waitFor(() => !agent.items.get(feat.id), { message: "the feat gone" });
		expect(agent.system.defense.total, "the feat gave nothing in obvious armor").toBe(suited);
	});
});

describe("B7 attack bonuses", () => {
	it("F-325: Serviceman's +1 counts on a final attack from Suppressive Fire (p27)", async () => {
		const agent = await agentWithGear([RIFLE]);
		await giveItems(agent, "specialties", "Serviceman");
		await waitFor(() => agent.system.rules?.some((rule) => rule.when?.finalFrom === "suppressiveFire"), { message: "the Serviceman's rule" });
		await besideThug(agent, { gap: 4 });
		const rifle = agent.items.find((item) => item.name === RIFLE);
		const count = game.messages.size;
		fillNext({});
		await withDice(everyDie(10), () => rollAttack(agent, { weapon: rifle.id, preset: { action: "finalAttack", finalFrom: "suppressiveFire", suppressed: true } }));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the final attack");
		const modifiers = cardState(card).modifiers;
		expect(modifiers.find((entry) => entry.name === "Serviceman")?.value, JSON.stringify(modifiers)).toBe(1 + Math.floor(agent.system.careerLevel / 5));
	}, SLOW);
});

describe("B7 vehicle weapons", () => {
	it("F-217: Vehicular Instinct's 1d4 goes with an M60 on a truck's firmpoint (p53–54, p295)", async () => {
		const wheelman = await classAgent("Wheelman", 20, [["Drivers Only", "vehicularInstinct"], ["Drivers Only", "mostLethal"], ["Drivers Only", "gunnery"]]);
		await waitFor(() => wheelman.system.rules?.some((rule) => rule.id === "vehicularInstinct"), { message: "Vehicular Instinct" });
		const [truck] = await giveItems(wheelman, "vehicles", "Truck, light tactical");
		const [m60] = await giveItems(wheelman, "weapons", "Saco M60, 7.62×51mm NATO");
		const damageWith = (item) => rollRules(wheelman, "damage", { ...rollerContext(wheelman), weapon: weaponDescriptor(item.system, { name: item.name, id: item.id }), increments: 1 })
			.modifiers.filter((modifier) => String(modifier.ref ?? "").endsWith("/vehicularInstinct")).length;
		expect(damageWith(m60), "carried: none").toBe(0);
		await m60.update({ "system.installedIn": truck.id });
		await waitFor(() => wheelman.items.get(m60.id).system.installedIn === truck.id, { message: "installed" });
		expect(damageWith(wheelman.items.get(m60.id)), "on the truck").toBe(1);
	}, SLOW);
});

describe("B7 armor", () => {
	it("F-255: Armor Grace raises a partial armor's Defense modifier past 0 (p80)", async () => {
		const raptor = await classAgent("Raptor", 6);
		const bare = raptor.system.defense.total;
		const grace = await waitFor(() => raptor.system.rules?.find((rule) => rule.target === "armorDefenseRaise"), { message: "Armor Grace" });
		const dice = Number(grace.value);
		expect(dice, "the starting action dice").toBeGreaterThan(1);
		const [vest] = await giveItems(raptor, "armor", "Duty vest, Class II");
		await vest.update({ "system.worn": true });
		const penalty = Number(vest.system.defense) || 0;
		await waitFor(() => raptor.system.defense.total === bare + penalty + dice, {
			message: `Defense ${bare} ${penalty} + ${dice}, not ${raptor.system.defense.total}`
		});
	}, SLOW);
});

describe("B7 legacy abilities", () => {
	it("F-310: Armor Use from Soldier 10 and Counter-Terrorist 10 counts once, at stage IV (p31, p51, p71)", async () => {
		const agent = await makeActor("agent", { ...linked, name: "Smoke Cnt" });
		const [soldier, counter] = await giveItems(agent, "classes", ["Soldier", "Counter-Terrorist"]);
		await counter.update({ "system.prerequisites": "" });
		const levels = (cls) => Array.from({ length: 10 }, () => ({ class: cls.id, vitality: 6, attribute: "" }));
		await agent.update({ "system.advancement": [...levels(soldier), ...levels(counter)].map((entry, index) => (index ? entry : { ...entry, vitality: 0 })) });
		await waitFor(() => agent.system.careerLevel === 20, { message: "Level 20" });
		const freeArmor = agent.system.rules.filter((rule) => rule.key === "armorUse");
		expect(freeArmor, "one free piece of armor").toHaveLength(1);
		const bare = agent.system.defense.total;
		const [vest] = await giveItems(agent, "armor", "Duty vest, Class IIA");
		await vest.update({ "system.worn": true });
		const penalty = Number(vest.system.defense) || 0;
		await waitFor(() => agent.system.defense.total === bare + penalty + 4, { message: `Defense ${bare} ${penalty} + 4, not ${agent.system.defense.total}` });
	}, SLOW);
});

describe("B7 dodge bonuses", () => {
	it("F-220: Eye of the Storm's dodge bonuses go while flat-footed (p86, p344)", async () => {
		const triggerman = await classAgent("Triggerman", 10);
		const thug = await importFromPack("npcs", "Thug");
		await viewScene([{ actor: triggerman, x: 5, y: 5, disposition: FRIENDLY }, { actor: thug, x: 6, y: 5, disposition: HOSTILE }]);
		const [, thugToken] = await tokensDrawn(triggerman, thug);
		const against = () => defenseFor(triggerman, thugToken.actor, {
			ignoreDodge: false, effects: {}, ranged: false, rules: defenseRulesFor(triggerman, { weapon: { kind: "unarmed", melee: true }, band: "melee", action: "standardAttack", trick: "" })
		});
		const ready = against();
		await addStatus(triggerman, "flatFooted");
		await waitFor(() => triggerman.statuses.has("flatFooted"), { message: "flat-footed" });
		expect(ready - against(), "the +6 adjacent dodge bonus gone").toBeGreaterThanOrEqual(6);
	}, SLOW);

	it("F-220 (rules as written): two round-long dodge bonuses add up, as dodge bonuses stack (p330)", async () => {
		const { fight } = await import("./helpers.js");
		const { setRoundDodge } = await import("../../module/actions/stance-moves.js");
		const agent = await makeActor("agent", linked);
		const thug = await importFromPack("npcs", "Thug");
		await viewScene([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: thug, x: 6, y: 5, disposition: HOSTILE }]);
		const tokens = await tokensDrawn(agent, thug);
		const combat = await fight(tokens, [20, 10]);
		await combat.startCombat();
		// Not flat-footed, which would take every dodge bonus away (p344).
		const { removeStatuses } = await import("../../module/actions/conditions.js");
		await removeStatuses(agent, ["flatFooted"]);
		await waitFor(() => !agent.statuses.has("flatFooted"), { message: "not flat-footed" });
		const against = () => defenseFor(agent, tokens[1].actor, {
			ignoreDodge: false, effects: {}, ranged: false, rules: defenseRulesFor(agent, { weapon: { kind: "unarmed", melee: true }, band: "melee", action: "standardAttack", trick: "" })
		});
		const before = against();
		expect(await setRoundDodge(agent, "smokeOne", { opponent: "", dodge: 2 })).toBe(true);
		expect(await setRoundDodge(agent, "smokeTwo", { opponent: "", dodge: 1 })).toBe(true);
		expect(against() - before, "+2 and +1 together").toBe(3);
		await combat.delete();
	}, SLOW);
});

describe("B7 bonuses on a contest card's check", () => {
	it("F-127: Equilibrium Mastery's dodge bonus counts on the check resisting a Trip, with no box to tick (p196)", async () => {
		const agent = await makeActor("agent", { ...linked, system: { skills: { acrobatics: { bought: [4, 4] } } } });
		await giveFeats(agent, ["Equilibrium Basics", "Equilibrium Mastery"]);
		const rule = await waitFor(() => agent.system.rules?.find((entry) => entry.id === "trip" && entry.name === "Equilibrium Mastery"), { message: "the rule" });
		const npc = await besideSpecial(agent);
		const count = game.messages.size;
		await startManeuver(npc, "trip", { free: true, against: { actor: agent, token: tokenOf(agent).document } });
		const contest = await newMessage(count, (message) => contestOf(message)?.kind === "maneuver", "the Trip card");
		const resisting = await rollSide(contest, "b", 10);
		expect(featLines(resisting)).toContain(`Equilibrium Mastery ${rule.value}`);
	}, SLOW);

	it("F-159: Mud in Your Eye is picked as the Feint starts and adds +4 to its check (p187)", async () => {
		const agent = await makeActor("agent", { ...linked, system: { skills: { sleightOfHand: { bought: [4] } } } });
		await giveFeats(agent, ["Dirty Fighting Moves"]);
		const npc = await besideSpecial(agent);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		answerDialog((_dialog, element) => {
			const select = element.querySelector("[name=choice]");
			select.value = "mudInYourEye";
			select.dispatchEvent(new Event("change", { bubbles: true }));
		});
		const count = game.messages.size;
		await startManeuver(agent, "feint", { free: true });
		const contest = await newMessage(count, (message) => contestOf(message)?.kind === "maneuver", "the Feint card");
		expect(contestOf(contest).trick?.key).toBe("mudInYourEye");
		const feinting = await rollSide(contest, "a", 10);
		expect(featLines(feinting)).toContain("Mud in Your Eye 4");
	}, SLOW);

	it("F-127: You Better Think Again counts on a Stand Off's Resolve check with the cargo near, and on no other (p85)", async () => {
		const transporter = await classAgent("Transporter", 10);
		const cargo = await makeActor("agent", { ...linked, name: "Smoke Cargo" });
		await viewScene([{ actor: transporter, x: 5, y: 5 }, { actor: cargo, x: 7, y: 5 }]);
		await tokensDrawn(transporter, cargo);
		await transporter.setFlag(SYSTEM_ID, "cargo", { uuid: cargo.uuid, name: cargo.name, before: [] });
		const bonus = (action) => rollRules(transporter, "skill", { ...rollerContext(transporter), skill: "resolve", attribute: "wis", action }).modifiers
			.filter((modifier) => modifier.ref?.includes("standOff")).reduce((sum, modifier) => sum + modifier.value, 0);
		expect(rollerContext(transporter).cargoNear, "10 ft. away").toBe(true);
		expect(bonus("standOff"), "½ of Level 10").toBe(5);
		expect(bonus(""), "an ordinary Resolve check").toBe(0);
	}, SLOW);

	it("F-127 (rules as written): an item cargo the Transporter carries is within 15 ft. of them (p85)", async () => {
		const transporter = await classAgent("Transporter", 10);
		const [briefcase] = await transporter.createEmbeddedDocuments("Item", [{ name: "Smoke briefcase", type: "gear", system: { category: "T", caliber: 1 } }]);
		await transporter.setFlag(SYSTEM_ID, "cargo", { uuid: briefcase.uuid, name: briefcase.name, before: [] });
		expect(rollerContext(transporter).cargoNear, "carried, so with them, map or no map").toBe(true);
	}, SLOW);
});

describe("B7 tricks", () => {
	it("F-274: a fragmentation grenade is offered Bounce, a molotov cocktail isn't (p356)", async () => {
		const agent = await agentWithGear([]);
		await giveFeats(agent, ["Grenade Basics"]);
		const [grenade, molotov] = await giveItems(agent, "weapons", ["Grenade, fragmentation (×3)", "Molotov cocktail (×2)"]);
		await agent.updateEmbeddedDocuments("Item", [grenade, molotov].map((item) => ({ _id: item.id, "system.ready": "drawn" })));
		await besideThug(agent, { gap: 3 });
		const offered = async (item) => {
			let values = null;
			answerDialog((_dialog, element) => {
				values = [...element.querySelectorAll("[name=trick] option")].map((option) => option.value);
				return "cancel";
			});
			await rollAttack(agent, { weapon: item.id });
			await waitFor(() => values, { message: `${item.name}'s dialog` });
			return values;
		};
		expect(await offered(grenade)).toContain("bounce");
		expect(await offered(molotov)).not.toContain("bounce");
	}, SLOW);
});

describe("B7 cover", () => {
	it("F-275: CQB Supremacy and Sharpshooter Basics take 1/4 each off cover within CQB Range (p183, p184)", async () => {
		const agent = await agentWithGear([PISTOL]);
		await giveFeats(agent, ["CQB Supremacy", "Sharpshooter Basics"]);
		await waitFor(() => agent.system.rules?.filter((rule) => rule.key === "coverStep").length === 2, { message: "both feats' rules" });
		const steps = (band) => rollRules(agent, "attack", { ...rollerContext(agent), band, weapon: { kind: "handgun", ranged: true, melee: false } }, { scope: "attack" })
			.effects.coverStep;
		expect(steps("cqb")).toBe(2);
		expect(steps("long")).toBe(1);
	});
});

describe("B7 actions", () => {
	it("F-287: Mow Down is refused against a special character (p52)", async () => {
		const soldier = await classAgent("Soldier", 20, [["Weapon Specialist", "mowDown"]]);
		const rule = await waitFor(() => soldier.system.rules?.find((entry) => entry.key === "mowDown"), { message: "Mow Down" });
		expect(rule.when.targetSpecial).toBe(false);
		const special = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: soldier, x: 5, y: 5, disposition: FRIENDLY }, { actor: special, x: 7, y: 5, disposition: HOSTILE }]);
		await tokensDrawn(soldier, special);
		tokenOf(special).setTarget(true, { releaseOthers: true });
		const left = usesLeftFor(soldier)(rule);
		expect(await useFeatAction(soldier, rule.ref), "refused at a special character").toBe(false);
		expect(usesLeftFor(soldier)(rule), "nothing spent").toBe(left);
	}, SLOW);
});

describe("B7 secret weapon", () => {
	it("F-257: before Level 5 the cyclone goes only with the weapon Favored Gear names, and a rifle named is warned of (p80)", async () => {
		const raptor = await classAgent("Raptor", 4);
		const [knife, sword] = await giveItems(raptor, "weapons", ["Knife, survival (dagger)", "Sword, short"]);
		await raptor.updateEmbeddedDocuments("Item", [{ _id: sword.id, "system.ready": "drawn" }, { _id: knife.id, "system.ready": "stowed" }]);
		const [favored] = await giveFeats(raptor, ["Favored Gear"]);
		await favored.update({ "system.pick": knife.name });
		await viewScene([{ actor: raptor, x: 5, y: 5 }]);
		await tokensDrawn(raptor);
		const cyclone = await waitFor(() => raptor.system.rules?.find((rule) => rule.kind === "action" && rule.key === "cyclone"), { message: "Cyclone" });
		await refusedWith("spycraft.sweeps.cycloneNoWeapon", { name: raptor.name }, () => useFeatAction(raptor, cyclone.ref));
		const [rifle] = await giveItems(raptor, "weapons", RIFLE);
		await favored.update({ "system.pick": rifle.name });
		await waitFor(() => raptor.system.warnings.some((entry) => entry.key === "spycraft.warnings.secretWeaponKind"), { message: "the rifle warned of" });
	}, SLOW);
});

describe("B7 critical misses", () => {
	it("F-313: with Safe Attack, 4 dice on a firearm's error buy the hit beside the target (p71, p332)", async () => {
		const agent = await classAgent("Counter-Terrorist", 4);
		await giveItems(agent, "weapons", PISTOL);
		await waitFor(() => agent.system.rules?.some((rule) => rule.key === "strayCost"), { message: "Safe Attack" });
		const pistol = agent.items.find((item) => item.name === PISTOL);
		await pistol.update({ "system.ready": "drawn" });
		await besideThug(agent, { gap: 2 });
		await setSetting("gcActionDice", 6);
		const card = await withDice([[1, 20]], () => attackFromSheet(agent, pistol, {}));
		await setDc(card, 30);
		const error = cardState(game.messages.get(card.id)).error;
		fillNext({ value: 4 });
		await clickCard(card, "[data-check-action=error]");
		await waitFor(() => cardState(game.messages.get(card.id))?.errorDice === 4, { message: "4 dice on the error" });
		const buttons = [...cardElement(game.messages.get(card.id)).querySelectorAll("[data-card-extra^=criticalMiss]")].map((button) => button.dataset.cardExtra);
		if (error >= 2) expect(buttons, `error range 1–${error}`).toContain("criticalMiss.hitsAdjacent");
		else expect(buttons, "a 1-only error range reaches no stray row").not.toContain("criticalMiss.hitsAdjacent");
	}, SLOW);
});

describe("B7 reactions", () => {
	it("F-177: Hand of God isn't offered on a miss from 20 ft. away (p189)", async () => {
		const agent = await agentWithGear([]);
		await giveFeats(agent, ["Spirit Supremacy"]);
		await addStatus(agent, "totalDefense");
		const npc = await importFromPack("npcs", "Thug");
		await viewScene([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: npc, x: 9, y: 5, disposition: HOSTILE }]);
		const [agentToken, npcToken] = await tokensDrawn(agent, npc);
		agentToken.setTarget(true, { releaseOthers: true });
		const [gun] = await giveItems(npcToken.actor, "weapons", PISTOL);
		const count = game.messages.size;
		fillNext({});
		await withDice(everyDie(2), () => rollAttack(npcToken.actor, { weapon: gun.id }));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the Thug's missed attack");
		agentToken.setTarget(false);
		const element = await rendered(card);
		const buttons = [...element.querySelectorAll("[data-card-extra]")].map((button) => button.textContent).join(" ");
		expect(buttons, "no Hand of God at 20 ft.").not.toContain("Hand of God");
	}, SLOW);
});

describe("B7 damage", () => {
	it("F-239: Fall Guy takes 2 off each die of dealt collision damage, never under 1 (p83)", async () => {
		const stuntman = await classAgent("Stuntman", 10);
		await waitFor(() => stuntman.system.featEffects?.collisionCut > 0, { message: "Fall Guy" });
		const card = await withDice([[1, 6], [6, 6], [2, 6], [5, 6], [3, 6]], () => dealDamage({ formula: "5d6", type: "collision", hits: 1 }));
		const hit = card.flags[SYSTEM_ID].damage.hits[0];
		expect(hit.rolled, "the dice kept on the card").toEqual([1, 6, 2, 5, 3]);
		await stuntman.update({ "system.vitality.value": stuntman.system.vitality.max });
		const before = stuntman.system.vitality.value;
		await applyDamage(stuntman, { amounts: [hit.total], types: ["collision"], dice: 5, rolled: [hit.rolled], ignoreDr: true, reason: "Smoke" });
		await waitFor(() => stuntman.system.vitality.value === before - 10, { message: `10 vitality lost, not ${before - stuntman.system.vitality.value}` });
	}, SLOW);

	it("F-273: Martial Arts with Dexterity puts it in both of a Kick's Strength modifiers (p188, p360)", async () => {
		const agent = await makeActor("agent", { ...linked, system: { attributes: { str: { base: 12 }, dex: { base: 18 } } } });
		const [feat] = await giveFeats(agent, ["Martial Arts"]);
		await feat.update({ "system.choice": "dex" });
		await waitFor(() => agent.system.rules?.some((rule) => rule.id === "dexKick"), { message: "Martial Arts with Dex" });
		const sum = (action) => rollRules(agent, "damage", { ...rollerContext(agent), weapon: { kind: "unarmed", melee: true, ranged: false }, action })
			.modifiers.filter((modifier) => String(modifier.ref ?? "").includes(feat.id)).reduce((total, modifier) => total + modifier.value, 0);
		const { str, dex } = agent.system.attributes;
		expect(sum("standardAttack")).toBe(dex.mod - str.mod);
		expect(sum("kick"), "the doubled Strength swapped too").toBe(2 * dex.mod - 2 * str.mod);
	}, SLOW);

	it("F-256: a cyclone's standard damage counts Signature and Trademark Gear's morale bonus (p80, p199)", async () => {
		const agent = await agentWithGear([PISTOL]);
		const gun = agent.items.find((item) => item.type === "weapon");
		await gun.update({ "system.pick.source": "possession" });
		const plain = standardDamage(agent, agent.items.get(gun.id), { feats: true }).formula;
		const feats = await giveFeats(agent, ["Favored Gear", "Signature Gear", "Trademark Gear"]);
		await agent.updateEmbeddedDocuments("Item", feats.map((feat) => ({ _id: feat.id, "system.pick": gun.name })));
		await waitFor(() => agent.system.rules?.some((rule) => rule.key === "damageDoubleBoost"), { message: "Trademark Gear's rules" });
		const most = (formula) => new Roll(formula).evaluateSync({ maximize: true }).total;
		expect(most(standardDamage(agent, agent.items.get(gun.id), { feats: true }).formula), "+2, the best morale bonus").toBe(most(plain) + 2);
		expect(standardDamage(agent, agent.items.get(gun.id)).formula, "without feats asked, as before").toBe(plain);
	}, SLOW);

	it("F-256 (rules as written): a grapple's Injure deals the same standard damage, Signature and Trademark Gear's bonus in it (p359)", async () => {
		const { dealTrickDamage } = await import("../../module/actions/grapple.js");
		const agent = await agentWithGear(["Knife, survival (dagger)"]);
		const knife = agent.items.find((item) => item.type === "weapon");
		await knife.update({ "system.pick.source": "possession", "system.ready": "drawn" });
		const plain = standardDamage(agent, agent.items.get(knife.id)).formula;
		const feats = await giveFeats(agent, ["Favored Gear", "Signature Gear", "Trademark Gear"]);
		await agent.updateEmbeddedDocuments("Item", feats.map((feat) => ({ _id: feat.id, "system.pick": knife.name })));
		await waitFor(() => agent.system.rules?.some((rule) => rule.key === "damageDoubleBoost"), { message: "Trademark Gear's rules" });
		const npc = await makeActor("npc", { name: "Smoke Held" });
		const count = game.messages.size;
		await dealTrickDamage(agent, npc, { title: "Injure", from: "weapon", weapon: agent.items.get(knife.id) });
		const card = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.damage, "the Injure damage card");
		const most = (formula) => new Roll(formula).evaluateSync({ maximize: true }).total;
		expect(most(card.flags[SYSTEM_ID].damage.formula), "+2, the best morale bonus").toBe(most(plain) + 2);
	}, SLOW);

	it("F-253: Juggernaut asks how much of the lethal damage to turn to subdual (p68)", async () => {
		const brawler = await classAgent("Brawler", 10);
		await waitFor(() => brawler.system.featEffects?.lethalToSubdual, { message: "Juggernaut" });
		await brawler.update({ "system.vitality.value": brawler.system.vitality.max, "system.subdual": 0 });
		let asked = null;
		answerDialog((dialog, element) => {
			asked = dialog.title;
			fill(element, { value: "2" });
		});
		await applyDamage(brawler, { amounts: [12], types: ["lethal"], reason: "Smoke" });
		expect(asked, "the player was asked").toBe(loc("spycraft.damage.juggernautTitle", { name: brawler.name }));
		await waitFor(() => brawler.system.subdual === 2, { message: `2 subdual, not ${brawler.system.subdual}` });
	}, SLOW);

	it("F-250: the threat's button goes once the attack's damage is rolled (p68, p331)", async () => {
		const agent = await agentWithGear([PISTOL]);
		await besideThug(agent, { gap: 2 });
		const pistol = agent.items.find((item) => item.name === PISTOL);
		const count = game.messages.size;
		fillNext({});
		await withDice(everyDie(20), () => rollAttack(agent, { weapon: pistol.id }));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		const threatButton = () => document.querySelector(`#chat [data-message-id="${card.id}"] [data-check-action=threat]`);
		await rendered(card, (html) => html.querySelector("[data-check-action=threat]"));
		await clickCard(card, "[data-check-action=damage]");
		await waitFor(() => cardState(game.messages.get(card.id))?.attack?.damageMessage, { message: "the attack card marked rolled" });
		await waitFor(() => !threatButton(), { message: "no threat to activate after the damage" });
	}, SLOW);

	it("F-160: Head Butt follows unarmed damage to an opponent held with twice it as flash, once (p187)", async () => {
		const agent = await makeActor("agent", { ...linked, name: "Smoke Butter" });
		await giveFeats(agent, ["Brawling Basics"]);
		await waitFor(() => agent.system.featEffects?.headButt === 2, { message: "Head Butt" });
		const npc = await makeActor("npc", { name: "Smoke Held" });
		await agent.setFlag(SYSTEM_ID, "grapple", { holding: [npc.uuid], heldBy: [], muting: null });
		await npc.setFlag(SYSTEM_ID, "grapple", { holding: [], heldBy: [agent.uuid], muting: null });
		const card = await postDamageCard(agent, {
			attacker: agent.uuid, attackerName: agent.name, target: npc.uuid, targetName: npc.name, weapon: "Unarmed", formula: "1d4 + 4",
			hits: [{ total: 7, boosted: false }], types: ["lethal"], against: "melee", touch: true
		});
		const count = game.messages.size;
		await clickCard(card, "[data-damage-extra=headButt]");
		const flash = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.damage?.types?.includes("flash"), "the flash card");
		const state = flash.flags[SYSTEM_ID].damage;
		expect(state.hits[0].total).toBe(14);
		expect(state.target).toBe(npc.uuid);
		// Once: the card is drawn again without its button.
		await rendered(game.messages.get(card.id), (element) => !element.querySelector("[data-damage-extra=headButt]"));
		expect(document.querySelector(`#chat [data-message-id="${card.id}"] [data-damage-extra=headButt]`), "once").toBe(null);
		// A weapon's damage brings none.
		const knife = await postDamageCard(agent, {
			attacker: agent.uuid, target: npc.uuid, targetName: npc.name, weapon: "Smoke knife", formula: "1d4", hits: [{ total: 3, boosted: false }], types: ["lethal"]
		});
		await rendered(knife);
		expect(document.querySelector(`#chat [data-message-id="${knife.id}"] [data-damage-extra=headButt]`)).toBe(null);
		await agent.unsetFlag(SYSTEM_ID, "grapple");
		await npc.unsetFlag(SYSTEM_ID, "grapple");
	});
});
