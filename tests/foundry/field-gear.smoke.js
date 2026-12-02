/**
 * M49, gear in the field: holsters, slings and grips readying weapons; night vision and thermal sights and goggles in
 * the dark; armor hidden under clothes; medical gear, acid, the grapple gun and the flare gun; the red man suit and the
 * flotation vest; bipods, heavy machine guns and mortars (p227, p285–287, p313–321).
 */
import { braceCombatant } from "../../module/actions/combat-actions.js";
import { rollQuickCheck } from "../../module/actions/check.js";
import { addStatus, addStatuses } from "../../module/actions/conditions.js";
import { applyDamage } from "../../module/actions/damage.js";
import { lightCheck, lightDefense } from "../../module/actions/map-reading.js";
import { drawWeapon, readyForAttack } from "../../module/actions/readiness.js";
import { cardState } from "../../module/chat/check-card.js";
import { runGearPlay } from "../../module/sheets/gear-play.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, giveItems, it, makeActor, renderSheet, stage, waitFor } from "./harness.js";
import { expectClean } from "./sheet-checks.js";
import {
	PISTOL, RIFLE, agentWithGear, applyResult, clickCard, everyDie, fight, loc, newMessage, releaseTargets, rollGcCheck, setSetting, setting, tokenOf,
	tokensDrawn, viewScene, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

/** A holdout pistol, for the holdout holster. */
const HOLDOUT = "Kel-Tec P3AT, .380 ACP";

/** An owned item by name. */
const named = (actor, name) => actor.items.find((item) => item.name === name);

/** Install upgrades from the pack in an owned weapon. */
async function install(actor, weapon, names) {
	const upgrades = await giveItems(actor, "upgrades", names);
	await actor.updateEmbeddedDocuments("Item", upgrades.map((upgrade) => ({ _id: upgrade.id, "system.installedIn": weapon.id })));
	return upgrades;
}

/**
 * An armed agent and a foe on a scene, in a fight started on the agent's turn.
 * @param {string[]} weapons
 */
async function battle(weapons = [PISTOL]) {
	releaseTargets();
	const agent = await agentWithGear(weapons);
	const foe = await makeActor("npc", { system: { category: "special" } });
	await viewScene([{ actor: agent, x: 2, y: 2, disposition: FRIENDLY }, { actor: foe, x: 6, y: 2, disposition: HOSTILE }]);
	await tokensDrawn(agent, foe);
	const combat = await fight([tokenOf(agent), tokenOf(foe)], [20, 10]);
	await combat.startCombat();
	return { agent, foe, combat, combatant: combat.combatants.find((entry) => entry.actorId === agent.id) };
}

/** The Initiative Count changes readying weapons has given a combatant this round. */
const readyFluid = (combatant) => Object.values(combatant.system.pending ?? {}).flat().filter((entry) => entry.event === "ready").map((entry) => entry.value);

describe("field-gear", () => {
	it("a concealed holster costs 2 count each draw, a tactical sling gives +4 the first time, a holdout holster takes a full action (p318–321)", async () => {
		const { agent, combatant } = await battle([PISTOL, RIFLE, HOLDOUT]);
		const pistol = named(agent, PISTOL);
		const rifle = named(agent, RIFLE);
		await install(agent, pistol, ["Holster, concealed"]);
		await install(agent, rifle, ["Sling, tactical"]);
		expect(pistol.system.handling.readyCount).toBe(-2);
		expect(rifle.system.handling.firstReadyCount).toBe(4);
		stage("drawing from the concealed holster");
		expect(await drawWeapon(agent, pistol)).toBe(true);
		await waitFor(() => readyFluid(combatant).includes(-2), { message: "the holster's −2" });
		expect(combatant.system.spent, "a half action").toBe(1);
		stage("the sling, twice");
		await pistol.update({ "system.ready": "stowed" });
		expect(await drawWeapon(agent, rifle)).toBe(true);
		await waitFor(() => readyFluid(combatant).includes(4), { message: "the sling's +4" });
		expect(combatant.system.readied.has(rifle.id)).toBe(true);
		await rifle.update({ "system.ready": "stowed" });
		const before = readyFluid(combatant).length;
		await combatant.update({ "system.spent": 0 });
		await drawWeapon(agent, rifle);
		expect(readyFluid(combatant).length, "no second +4 this combat").toBe(before);
		stage("a holdout holster");
		await rifle.update({ "system.ready": "stowed" });
		const holdout = named(agent, HOLDOUT);
		await install(agent, holdout, ["Holster, holdout"]);
		await combatant.update({ "system.spent": 0 });
		await drawWeapon(agent, holdout);
		await waitFor(() => combatant.system.spent === 2, { message: "a full action" });
	});

	it("a thermal sight sees a target in pitch black, and night-vision goggles see in faint light (p319, p321)", async () => {
		const was = setting("mapReadingLight");
		await setSetting("mapReadingLight", true);
		try {
			const agent = await agentWithGear([RIFLE]);
			const foe = await makeActor("npc", { system: { category: "special" } });
			await viewScene([{ actor: agent, x: 2, y: 2 }, { actor: foe, x: 6, y: 2 }]);
			await tokensDrawn(agent, foe);
			const rifle = named(agent, RIFLE);
			await canvas.scene.update({ "environment.darknessLevel": 1 });
			await waitFor(() => lightDefense(agent, tokenOf(foe).document, rifle) === 8, { message: "+8 Defense in the dark" });
			await install(agent, rifle, ["Sight, thermal (no magnification)"]);
			await waitFor(() => lightDefense(agent, tokenOf(foe).document, rifle) === 0, { message: "no darkness through the thermal sight" });
			expect(lightDefense(agent, tokenOf(foe).document, null), "not with another weapon").toBe(8);
			stage("goggles in faint light");
			await canvas.scene.update({ "environment.darknessLevel": 0.7 });
			await waitFor(() => lightCheck(agent) === -4, { message: "−4 to Vision checks in faint light" });
			const [goggles] = await giveItems(agent, "gear", ["Goggles"]);
			await goggles.update({ "system.optics": ["nightVision"] });
			expect(lightCheck(agent), "goggles switched off").toBe(-4);
			await goggles.update({ "system.power.on": true, "system.power.since": game.time.worldTime });
			expect(lightCheck(agent)).toBe(0);
			stage("the goggles' sheet");
			const sheet = await renderSheet(goggles);
			expect(sheet.element.querySelector("multi-checkbox[name='system.optics']"), "the optics boxes").toBeTruthy();
			expectClean(sheet.element, "the goggles' sheet");
			await sheet.close();
		} finally {
			await setSetting("mapReadingLight", was);
		}
	});

	it("a Notice check aimed at someone wearing armor under clothes gives the GC its DC to compare (p227)", async () => {
		releaseTargets();
		const agent = await agentWithGear([]);
		const [vest] = await giveItems(agent, "armor", ["Duty vest, Class IIA"]);
		await vest.update({ "system.worn": true, "system.under": "" });
		expect(vest.system.concealment.state, "nothing over it").toBe("seen");
		await vest.update({ "system.under": "clothing" });
		expect(vest.system.concealment).toEqual({ state: "hidden", dc: 16 });
		const sheet = await renderSheet(vest);
		expect(sheet.element.querySelector("select[name='system.under']"), "the Worn under select").toBeTruthy();
		expectClean(sheet.element, "the vest's sheet");
		await sheet.close();
		const guard = await makeActor("npc", { system: { category: "special" } });
		const count = game.messages.size;
		const card = await withDice(everyDie(19), () => rollQuickCheck(guard, { skill: "notice", check: "awareness", attribute: "wis", aimedAt: agent }));
		expect(cardState(card).armorSpot?.armor).toEqual([{ name: vest.name, dc: 16, disguised: false }]);
		await clickCard(card, "[data-check-action=armorSpot]");
		const report = await newMessage(count, (message) => message.content.includes(vest.name) && message.id !== card.id, "the GC's report");
		expect(report.whisper.length, "for the GC alone").toBeGreaterThan(0);
	});

	it("armor upgrades change the Notice DC, and protective gear worn on its own has one (Table 4.14, p235; M198)", async () => {
		releaseTargets();
		const agent = await agentWithGear([]);
		const [vest] = await giveItems(agent, "armor", ["Duty vest, Class IIA"]);
		await vest.update({ "system.worn": true, "system.under": "clothing" });
		const [plates] = await giveItems(agent, "upgrades", ["Trauma plates"]);
		await plates.update({ "system.installedIn": vest.id });
		await waitFor(() => vest.system.concealment.dc === 14, { message: "the plates' −2" });
		const [tailoring] = await giveItems(agent, "upgrades", ["Personal tailoring"]);
		await tailoring.update({ "system.installedIn": vest.id });
		await waitFor(() => vest.system.concealment.dc === 18, { message: "the tailoring's +4" });
		await tailoring.update({ "system.fittedTo": "someoneElse00000" });
		await waitFor(() => vest.system.concealment.dc === 14, { message: "none of it, fitted to someone else" });
		stage("pads worn on their own");
		const [pads] = await giveItems(agent, "upgrades", ["Knee and elbow pads"]);
		await pads.update({ "system.worn": true });
		expect(pads.system.concealment.state, "nothing over them").toBe("seen");
		const sheet = await renderSheet(pads);
		expect(sheet.element.querySelector("select[name='system.under']"), "the Worn under select").toBeTruthy();
		expectClean(sheet.element, "the pads' sheet");
		await sheet.close();
		await pads.update({ "system.under": "clothing" });
		const guard = await makeActor("npc", { system: { category: "special" } });
		const card = await withDice(everyDie(19), () => rollQuickCheck(guard, { skill: "notice", check: "awareness", attribute: "wis", aimedAt: agent }));
		const found = (cardState(card).armorSpot?.armor ?? []).map(({ name, dc }) => `${name} ${dc}`).sort();
		expect(found).toEqual([`${vest.name} 14`, `${pads.name} 16`].sort());
	});

	it("atropine stabilizes, a blood expander stops bleeding, and liquid skin heals 1d6 then 1d4 (p285)", async () => {
		const agent = await agentWithGear([]);
		const [atropine, expander, skin] = await giveItems(agent, "gear", [
			"Medical gear, atropine shot (×3)", "Medical gear, blood expander (×3)", "Medical gear, liquid skin patch (×3)"
		]);
		releaseTargets();
		await agent.update(agent.system.healthUpdate("wounds", -3));
		await addStatuses(agent, ["dying", "bleeding"]);
		await runGearPlay(atropine, "applyMedical");
		await waitFor(() => !agent.statuses.has("dying") && agent.statuses.has("unconscious"), { message: "stabilized" });
		expect(atropine.system.quantity).toBe(2);
		await runGearPlay(expander, "applyMedical");
		await waitFor(() => !agent.statuses.has("bleeding"), { message: "bleeding stopped" });
		await agent.update(agent.system.healthUpdate("vitality", 1));
		await withDice(everyDie(6, 6), () => runGearPlay(skin, "applyMedical"));
		await waitFor(() => agent.system.vitality.value === 7, { message: "1d6 healed" });
		await withDice(everyDie(4, 4), () => runGearPlay(skin, "applyMedical"));
		await waitFor(() => agent.system.vitality.value === 11, { message: "1d4 healed" });
		expect(agent.getFlag(SYSTEM_ID, "liquidSkin").count).toBe(2);
	});

	it("acid makes a damage card for the target; the grapple gun anchors at DC 20 and reels in (p285)", async () => {
		const agent = await agentWithGear([]);
		const foe = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: agent, x: 2, y: 2 }, { actor: foe, x: 3, y: 2 }]);
		await tokensDrawn(agent, foe);
		const [acid, grapple] = await giveItems(agent, "gear", ["Acid, mild", "Grapple gun, standard"]);
		tokenOf(foe).setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		await runGearPlay(acid, "applyAcid");
		const card = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.damage, "the acid's damage card");
		const damage = card.flags[SYSTEM_ID].damage;
		expect([damage.types, damage.ap, damage.formula]).toEqual([["acid"], 2, "1d6"]);
		await waitFor(() => !agent.items.get(acid.id), { message: "the acid used up" });
		releaseTargets();
		await withDice(everyDie(20), () => runGearPlay(grapple, "fireGrapple"));
		await waitFor(() => grapple.getFlag(SYSTEM_ID, "anchored") === true, { message: "anchored" });
		await runGearPlay(grapple, "reelGrapple");
		await waitFor(() => grapple.getFlag(SYSTEM_ID, "anchored") === false, { message: "reeled in" });
	});

	it("a flare lights the night where it's aimed, and spends a shot (p285)", async () => {
		const agent = await agentWithGear([]);
		await viewScene([{ actor: agent, x: 2, y: 2 }]);
		await canvas.scene.update({ "environment.darknessLevel": 1 });
		await waitFor(() => (canvas.environment?.darknessLevel ?? 0) > 0.9, { message: "night" });
		const [flare] = await giveItems(agent, "gear", ["Flare gun"]);
		const place = canvas.regions.placeRegion;
		canvas.regions.placeRegion = async () => ({ shapes: [{ x: 1000, y: 800 }] });
		try {
			const count = game.messages.size;
			await runGearPlay(flare, "fireFlare");
			await newMessage(count, (message) => message.content.includes(loc("spycraft.fieldGear.flareSignal", { name: agent.name, miles: 5, dc: 15 })), "the signal");
			await waitFor(() => canvas.scene.lights.some((light) => light.x === 1000 && light.y === 800), { message: "the flare's light" });
			expect(flare.system.power.used).toBe(1);
		} finally {
			canvas.regions.placeRegion = place;
		}
	});

	it("a red man suit spares the bruise of a blocked punch; a flotation vest keeps its wearer up (p286)", async () => {
		const agent = await agentWithGear([]);
		const [vest, suit] = await giveItems(agent, "armor", ["Duty vest, Class IIA", "Red man suit"]);
		// A duty vest's DR 1 against melee stops a 1-point punch and leaves the bruise; the red man suit's DR 5 doesn't.
		await vest.update({ "system.worn": true });
		await applyDamage(agent, { amounts: [1], types: ["lethal"], against: "melee" });
		await waitFor(() => agent.system.subdual === 1, { message: "the bruise under a duty vest" });
		await vest.update({ "system.worn": false });
		await suit.update({ "system.worn": true });
		await applyDamage(agent, { amounts: [3], types: ["lethal"], against: "melee" });
		expect(agent.system.subdual, "no bruise in the red man suit").toBe(1);
		await suit.update({ "system.worn": false });
		const [floater] = await giveItems(agent, "armor", ["Flotation vest"]);
		await floater.update({ "system.worn": true });
		expect(agent.system.featEffects.swimLighter).toBe(50);
		const count = game.messages.size;
		const card = await rollGcCheck(agent, "athletics", "swim", { values: { dc: 40 }, natural: 2 });
		await applyResult(card);
		await newMessage(count, (message) => message.content.includes(loc("spycraft.swim.afloat", { name: agent.name })), "afloat");
		expect(agent.statuses.has("holdingBreath")).toBe(false);
	});

	it("a bipod braces free while prone; a heavy machine gun fires only braced; a mortar must be assembled (p313, p317, p318)", async () => {
		const { agent, combatant } = await battle([RIFLE, "Browning M2hB, .50 BMG", "Watervliet Arsenal M224, 60mm"]);
		const rifle = named(agent, RIFLE);
		await install(agent, rifle, ["Bipod"]);
		await rifle.update({ "system.ready": "drawn" });
		// Dropping prone is a half action of its own (p358; M150): the brace adds nothing to it.
		await addStatus(agent, "prone");
		await waitFor(() => combatant.system.spent === 1, { message: "the drop's half action" });
		await braceCombatant(combatant);
		await waitFor(() => agent.statuses.has("braced"), { message: "braced" });
		expect(combatant.system.spent, "free").toBe(1);
		stage("the heavy machine gun");
		await rifle.update({ "system.ready": "stowed" });
		const hmg = named(agent, "Browning M2hB, .50 BMG");
		await agent.toggleStatusEffect("braced", { active: false });
		expect(await readyForAttack(agent, hmg), "not on its tripod").toBe(false);
		await addStatus(agent, "braced");
		await hmg.update({ "system.ready": "drawn" });
		expect(await readyForAttack(agent, hmg)).toBe(true);
		stage("the mortar");
		const mortar = named(agent, "Watervliet Arsenal M224, 60mm");
		expect(mortar.system.handling.assembly).toBe(6);
		await combatant.update({ "system.spent": 0 });
		await runGearPlay(mortar, "workAssembly");
		await waitFor(() => mortar.system.assemblySpent === 1, { message: "a half action's work" });
		expect(mortar.system.apart).toBe(false);
		expect(combatant.system.spent).toBe(1);
	});

	it("outside a fight a mortar comes apart at once, and can't fire until it's assembled (p317)", async () => {
		const agent = await agentWithGear(["Watervliet Arsenal M224, 60mm"]);
		const mortar = named(agent, "Watervliet Arsenal M224, 60mm");
		await runGearPlay(mortar, "workAssembly");
		await waitFor(() => mortar.system.apart === true, { message: "taken apart" });
		expect(await readyForAttack(agent, mortar), "not while apart").toBe(false);
		await runGearPlay(mortar, "workAssembly");
		await waitFor(() => mortar.system.apart === false, { message: "assembled" });
	});
});
