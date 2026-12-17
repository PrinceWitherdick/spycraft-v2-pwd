/**
 * M52: gear fit and the loadout. Upgrades and ammunition against Available For and Table 4.80's locations (p317),
 * scaled melee weapons (p302), weight from upgrades (p287, p318–321), what an item comes with, per-team picks (p238),
 * a vehicle's footprint as its token (p227), fitted grips (p318), restricted sales (p227), Tuxedo liner tailoring
 * (p287), Modify's install time, and the item a Request, Reputation pick or gear swap brings (p221–224).
 */
import { giveArrivals } from "../../module/actions/gear-arrivals.js";
import { pickItemFlag } from "../../module/actions/pick-items.js";
import { postNote } from "../../module/chat/cards.js";
import { gearEntryOf } from "../../module/rules/gear-rules.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, fromPack, giveItems, it, makeActor, stage, waitFor } from "./harness.js";
import { itemForm, RIFLE, clickCard, flagOf, loc, rendered, warningKeys } from "./helpers.js";

/** An owned item by name. */
const owned = (actor, name) => actor.items.find((item) => item.name === name);

describe("m52", () => {
	it("a melee weapon scaled for a Small or Large character changes its Size, threat and damage, and Large costs an upgrade (p302)", async () => {
		const agent = await makeActor("agent");
		const [machete] = await giveItems(agent, "weapons", "Machete");
		await machete.update({ "system.pick.source": "mission" });
		expect(machete.system.damageText).toBe("1d8+1");
		stage("small");
		await machete.update({ "system.scale": "small" });
		expect(machete.system.damageText).toBe("1d8");
		expect(machete.system.threatRange, "19–20 narrows to 20").toBe(20);
		expect(machete.system.sizeCategory, "Tiny to Diminutive").toBe("D");
		stage("large");
		await machete.update({ "system.scale": "large" });
		expect(machete.system.damageText).toBe("1d10+1");
		expect(machete.system.sizeCategory).toBe("S");
		expect(agent.system.loadout.upgrades.W.used, "1 more upgrade").toBe(1);
		stage("the sheet");
		const sheet = await itemForm(machete);
		expect(Boolean(sheet.element.querySelector("select[name='system.scale']")), "the Scale select").toBe(true);
		expect(sheet.element.textContent).toContain(loc("spycraft.gear.scaled.large", { size: loc("spycraft.sizes.S"), threat: "19–20", damage: "1d10+1" }));
		await sheet.close();
	});

	it("upgrades are checked against Available For and Table 4.80, and a heavy barrel adds weight (p317–318)", async () => {
		const agent = await makeActor("agent");
		const [rifle] = await giveItems(agent, "weapons", RIFLE);
		const [barrel, machete] = [...await giveItems(agent, "upgrades", "Barrel, heavy"), ...await giveItems(agent, "weapons", "Machete")];
		stage("the heavy barrel");
		await barrel.update({ "system.installedIn": rifle.id });
		await waitFor(() => rifle.system.carriedWeight === 9, { message: "7.5 lbs. plus 15%, rounded up" });
		expect(warningKeys(agent)).not.toContain("spycraft.warnings.upgradeFit");
		stage("on a machete");
		await barrel.update({ "system.installedIn": machete.id });
		await waitFor(() => warningKeys(agent).includes("spycraft.warnings.upgradeFit"), { message: "a rifle barrel on a machete" });
		expect(rifle.system.carriedWeight).toBe(7.5);
		stage("two optics");
		const scopes = await giveItems(agent, "upgrades", ["Sight, telescopic (1.5×–4×)", "Sight, telescopic (4.1×–8×)"]);
		await barrel.update({ "system.installedIn": "" });
		await agent.updateEmbeddedDocuments("Item", scopes.map((scope) => ({ _id: scope.id, "system.installedIn": rifle.id })));
		await waitFor(() => warningKeys(agent).includes("spycraft.warnings.upgradeLocation"), { message: "two sights in one optics location" });
	});

	it("an item's inclusions arrive with it, cost no pick, and go back with it", async () => {
		const agent = await makeActor("agent");
		const [suit] = await giveItems(agent, "armor", "NBC gear, Level 1");
		await waitFor(() => owned(agent, "Gas mask"), { message: "the gas mask" });
		const mask = owned(agent, "Gas mask");
		expect(mask.system.includedWith, "it came with the suit").toBe(suit.id);
		expect(suit.getFlag(SYSTEM_ID, "includesGiven")).toBe(true);
		stage("no second mask");
		await giveArrivals(agent, [suit]);
		expect(agent.items.filter((item) => item.name === "Gas mask")).toHaveLength(1);
		stage("returned with it");
		const { removeGear } = await import("../../module/actions/gear.js");
		await removeGear(agent, [suit]);
		expect(owned(agent, "Gas mask"), "the mask goes back too").toBeFalsy();
	});

	it("a per-team vehicle pick comes one per team member (p238)", async () => {
		const agent = await makeActor("agent");
		const bike = (await fromPack("vehicles", "Bicycle, street")).toObject();
		bike.system.pick = { source: "mission", category: "V", mode: "" };
		const [item] = await agent.createEmbeddedDocuments("Item", [bike]);
		const team = Math.max(1, game.actors.filter((actor) => actor.type === "agent" && actor.hasPlayerOwner).length);
		await waitFor(() => item.getFlag(SYSTEM_ID, "teamSized"), { message: "the bikes counted out" });
		expect(item.system.quantity).toBe(team);
	});

	it("a vehicle's footprint sizes its token, and a new Size resizes it (p227)", async () => {
		const vehicle = await makeActor("vehicle", { system: { size: "L (2×3)" } });
		expect(vehicle.prototypeToken.width).toBe(2);
		expect(vehicle.prototypeToken.height).toBe(3);
		await vehicle.update({ "system.size": "H (2×5)" });
		expect(vehicle.prototypeToken.height).toBe(5);
	});

	it("a custom grip helps whoever it was fitted to, and gives anyone else its penalty (p318)", async () => {
		const [owner, other] = [await makeActor("agent"), await makeActor("agent")];
		const [pistol] = await giveItems(owner, "weapons", "Glock 17, 9mm P");
		// The handgun's grip: the melee one shares the name.
		const grips = await game.packs.get(`${SYSTEM_ID}.upgrades`).getDocuments({ name: "Custom grip" });
		const grip = grips.find((doc) => doc.system.availableFor === "any handgun").toObject();
		grip.system.installedIn = pistol.id;
		const [installed] = await owner.createEmbeddedDocuments("Item", [grip]);
		expect(installed.system.fittedTo, "fitted to who installed it").toBe(owner.id);
		const values = () => gearEntryOf(installed).rules.filter((rule) => rule.kind === "modifier").map((rule) => rule.value);
		expect(values(), "the owner's +1 aimed").toEqual([1]);
		stage("someone else's");
		await installed.update({ "system.fittedTo": other.id });
		expect(installed.system.foreign).toBe(true);
		expect(values(), "only the −2 for anyone else").toEqual([-2]);
	});

	it("personal tailoring on a Tuxedo liner costs half, rounded up (p287)", async () => {
		const agent = await makeActor("agent");
		const [liner] = await giveItems(agent, "armor", "Tuxedo liner");
		const [tailoring] = await giveItems(agent, "upgrades", "Personal tailoring");
		await agent.updateEmbeddedDocuments("Item", [{ _id: liner.id, "system.pick.source": "mission" }, { _id: tailoring.id, "system.installedIn": liner.id, "system.pick.source": "mission" }]);
		await waitFor(() => agent.system.loadout.upgrades.S.used === Math.ceil(tailoring.system.cost / 2), { message: "half the tailoring's cost" });
	});

	it("a delivery card adds its item from the compendiums, in its category and Caliber (p221–224)", async () => {
		const agent = await makeActor("agent");
		const target = await fromPack("weapons", "Machete");
		const message = await postNote(agent, "A Request is granted.", { flags: pickItemFlag(agent, { category: "W", caliber: target.system.caliber, source: "request" }) });
		const element = await rendered(message, (card) => card.querySelector("[data-pick-item-action]"));
		expect(element.textContent).toContain(loc("spycraft.pickItem.button"));
		answerDialog((_dialog, form) => {
			const select = form.querySelector("select[name=choice]");
			select.value = target.uuid;
		});
		await clickCard(message, "[data-pick-item-action=add]");
		await waitFor(() => owned(agent, "Machete"), { message: "the machete on the sheet" });
		expect(owned(agent, "Machete").system.pick.source).toBe("request");
		await waitFor(() => flagOf(game.messages.get(message.id), "pickItem")?.item, { message: "the card marked done" });
	});

	it("a limited upgrades rifle takes no optic but the ones it came with (LUG; F-063)", async () => {
		const agent = await makeActor("agent");
		const [rifle] = await giveItems(agent, "weapons", RIFLE);
		await rifle.update({ "system.qualities": "LUG" });
		const [scope] = await giveItems(agent, "upgrades", "Sight, telescopic (1.5×–4×)");
		await scope.update({ "system.installedIn": rifle.id });
		await waitFor(() => warningKeys(agent).includes("spycraft.warnings.upgradeLimited"), { message: "the optic refused" });
		// One that came with the rifle (its UPG quality's) is its own.
		await scope.update({ "system.includedWith": rifle.id });
		await waitFor(() => !warningKeys(agent).includes("spycraft.warnings.upgradeLimited"), { message: "the rifle's own optic kept" });
	});

	it("a modular rifle is rebuilt into another configuration with a Modify check (MOD; F-063)", async () => {
		const { runGearPlay } = await import("../../module/sheets/gear-play.js");
		const { everyDie, withDice } = await import("./helpers.js");
		// A Wheelman 3 trained in Mechanics, 6 ranks and Wis 14, so a 20 beats the rifle's DC 22 without a kit's −4 (an
		// untrained check stops at 15).
		const agent = await makeActor("agent", { system: { attributes: { wis: { base: 14 } }, skills: { mechanics: { bought: [4, 1, 1] } } } });
		const [wheelman] = await giveItems(agent, "classes", "Wheelman");
		await agent.update({ "system.advancement": [1, 2, 3].map(() => ({ class: wheelman.id, vitality: 6 })) });
		const [scar] = await giveItems(agent, "weapons", "FN S.C.A.R.-L (Mk. 16), 5.56×45mm NATO, Standard");
		// Choose the Sniper configuration, then the check's dialog.
		answerDialog((_dialog, element) => {
			const select = element.querySelector("select[name=choice]");
			select.value = [...select.options].find((option) => option.textContent.trim() === "Sniper")?.value ?? select.value;
		});
		answerDialog(() => undefined);
		const card = await withDice(everyDie(20), () => runGearPlay(scar, "reconfigure"));
		expect(card, "the Modify check").toBeTruthy();
		await waitFor(() => agent.items.get(scar.id)?.name.endsWith(", Sniper"), { message: "the rifle rebuilt" });
		const rebuilt = agent.items.get(scar.id);
		expect(rebuilt.system.range).toBe("125 ft.");
		expect(rebuilt.system.carried, "still carried").toBe(true);
	});

	it("a weapon with non-standard proficiencies is handled as the category it names (NSP; F-063)", async () => {
		const { basicsFor } = await import("../../module/actions/attack/weapons.js");
		const agent = await makeActor("agent", { system: { proficiencies: ["rifle"] } });
		const [saw] = await giveItems(agent, "weapons", "H&K XM8 Lightweight Modular Carbine, 5.56×45mm NATO, SAW");
		// Its NSP (tactical): a rifleman lacks Tactical, so it's untrained at a machine gun's −8.
		expect(basicsFor(agent, saw)).toMatchObject({ proficiency: "tactical", trained: false, penalty: -8 });
		await agent.update({ "system.proficiencies": ["rifle", "tactical"] });
		expect(basicsFor(agent, agent.items.get(saw.id)).trained, "trained with Tactical").toBe(true);
	});
});
