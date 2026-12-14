/**
 * M120: gear picks and the loadout. What only Reputation or Net Worth buys, bought at its own cost and kept out of
 * ordinary picks (p227, p229–246); Table 4.10's three Caliber I Mechanisms to a pick (p231); armor traded down with 2
 * upgrades (p234–235); trauma plates in the armors that take them (p235); no upgrades on mounts (p238); an upgrade
 * installed twice (p214); kits' Sizes (p215–217); the security drone's 8-hour recharge (p233); a tractor-trailer's
 * sleeper cab and trailers (p240); Lifestyle 5's and 10's homes and vehicles (p218); the sample Common Items (p214);
 * a lodging's false name (p285); and Detention (p288). The gear comes from the compendiums.
 */
import { activeCampaign } from "../../module/actions/campaign.js";
import { powerStatus, togglePower } from "../../module/actions/battery.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { syncRules } from "../../module/actions/feat-rules.js";
import { buyPickWithStanding, buyStandingItem } from "../../module/actions/field-picks.js";
import { senseModifier } from "../../module/actions/map-reading.js";
import { addPickItem } from "../../module/actions/pick-items.js";
import { checkLodgingName, detain, detainee, lifestyleOf, lodgingCover } from "../../module/actions/resource-picks.js";
import { pickCatalog } from "../../module/apps/pack-entries.js";
import { cardState } from "../../module/chat/check-card.js";
import { cardModifiers } from "../../module/rules/check-card.js";
import { LODGING_NAME } from "../../module/rules/resource-picks.js";
import { gearPlayContext } from "../../module/sheets/gear-play.js";
import { answerDialog, describe, expect, fromPack, giveItems, it, makeActor, renderSheet, stage, waitFor } from "./harness.js";
import {
	itemForm, SLOW, advanceClock, clickCard, everyDie, fillNext, flagOf, linked, loc, newMessage, pause, releaseTargets, rendered, setEditMode, setSetting,
	tokenOf, tokensDrawn, viewScene, warnedBy, warningKeys, withDice
} from "./helpers.js";
import { expectClean } from "./sheet-checks.js";

/** Give an actor compendium items, each found again by its name. */
async function giveNamed(actor, pack, names) {
	const created = await giveItems(actor, pack, names);
	return names.map((name) => {
		const item = created.find((entry) => entry.name === name);
		expect(item, `the ${name} given`).toBeTruthy();
		return item;
	});
}

/**
 * Give an actor the very compendium entries named by uuid, since a name alone may be printed at several Calibers.
 * @returns {Promise<Item[]>} In the order asked for; the entries' names differ.
 */
async function giveEntries(actor, uuids) {
	const data = await Promise.all(uuids.map(async (uuid) => (await fromUuid(uuid)).toObject()));
	const created = await actor.createEmbeddedDocuments("Item", data);
	return data.map((entry) => created.find((item) => item.name === entry.name));
}

/** The play buttons an item's sheet offers now. */
const plays = (item) => (gearPlayContext(item)?.buttons ?? []).map((button) => button.play);

/** Press a play button on an item's sheet, once the sheet has settled. */
async function clickPlay(item, play) {
	const sheet = item.sheet;
	await sheet.render({ force: true });
	let seen = null;
	const button = await waitFor(async () => {
		const found = sheet.element?.querySelector(`[data-play="${play}"]`) ?? null;
		if (found && found === seen && found.isConnected) return found;
		seen = found;
		await pause(200);
		return null;
	}, { message: `the ${play} button, settled` });
	button.click();
}

/** A message's text as it reads. */
function textOf(message) {
	const holder = document.createElement("div");
	holder.innerHTML = message.content;
	return holder.textContent;
}

/** Wait for a card posted since `count` that reads a localized line. */
const reportWith = (count, key, data) => {
	const text = loc(key, data);
	return newMessage(count, (message) => textOf(message).includes(text), `a card saying "${text}"`);
};

describe("m120-gear-picks", () => {
	it("keeps what only Reputation or Net Worth buys out of ordinary picks, each with its cost (p227)", async () => {
		const picks = await pickCatalog();
		expect(picks.some((entry) => entry.name === "Battleship"), "no pick takes a battleship").toBe(false);
		expect(picks.some((entry) => entry.name.startsWith("Weather control")), "nor weather control").toBe(false);
		expect(picks.some((entry) => entry.name === "Tank, main battle"), "a Caliber V pick is still one").toBe(true);
		const standing = await pickCatalog({ standing: true });
		expect(standing).toHaveLength(57);
		const cost = (name) => standing.find((entry) => entry.name === name).standingCost;
		expect(cost("Battleship")).toEqual({ reputation: 40, netWorth: 2000000 });
		expect(cost("Attack submarine, nuclear")).toEqual({ reputation: 50, netWorth: 2500000 });
		expect(cost("Bomber, supersonic")).toEqual({ reputation: 15, netWorth: 750000 });
		expect(cost("Sensor mask")).toEqual({ reputation: 12, netWorth: 600000 });
		// Nothing a pick doesn't buy is offered either way: the Common Items and the trailers.
		for (const name of ["Binoculars", "Trailer, tanker"]) expect([...picks, ...standing].some((entry) => entry.name === name), name).toBe(false);
	});

	it("buys one at its own cost whatever the mission's Caliber, adds that item from the card, and refunds a denial (p223, p227)", async () => {
		await setSetting("missionCaliber", 1);
		const actor = await makeActor("agent", { system: { allegiance: "faction", reputation: 20 } });
		const standing = await pickCatalog({ standing: true });
		const mask = standing.find((entry) => entry.name === "Sensor mask");
		stage("through the Spend Reputation dialog");
		fillNext({ category: "G", caliber: "only", location: "city" });
		fillNext({ choice: mask.uuid });
		const message = await buyPickWithStanding(actor);
		expect(message, "the delivery card").toBeTruthy();
		expect(actor.system.reputation, "12 Reputation paid").toBe(8);
		expect(flagOf(message, "standingPick")).toEqual({ actor: actor.uuid, key: "reputation", cost: 12, refunded: false });
		expect(flagOf(message, "pickItem").uuid).toBe(mask.uuid);
		const element = await rendered(message, (html) => html.querySelector("[data-pick-item-action=add]") && html.querySelector("[data-standing-action=deny]"));
		expectClean(element, "the Reputation-only card");
		stage("adding the item");
		// The card asks nothing, so a second click lands while the first is still adding the item: one payment, one item.
		const added = await Promise.all([addPickItem(message), addPickItem(message)]);
		expect(added.filter(Boolean), "one item for the two clicks").toHaveLength(1);
		const item = await waitFor(() => actor.items.find((entry) => entry.name === "Sensor mask"), { message: "the Sensor mask on the sheet" });
		expect(actor.items.filter((entry) => entry.name === "Sensor mask")).toHaveLength(1);
		expect(item.system.pick.source).toBe("reputation");
		expect(item.system.reputationOnly).toBe(true);
		expect(item.system.standingCost).toEqual({ reputation: 12, netWorth: 600000 });
		// It sits past the Calibers: the Caliber I mission doesn't hold it, and it's no pick's to count.
		expect(warningKeys(actor)).not.toContain("spycraft.warnings.caliberOver");
		expect(warningKeys(actor)).not.toContain("spycraft.warnings.standingOnly");
		stage("the GC's denial");
		await clickCard(message, "[data-standing-action=deny]");
		await waitFor(() => actor.system.reputation === 20 && !actor.items.get(item.id), { message: "the refund, and the item gone" });
		stage("a denial before the item is added");
		const second = await buyStandingItem(actor, { uuid: mask.uuid, location: "city" });
		expect(actor.system.reputation).toBe(8);
		await rendered(second, (html) => html.querySelector("[data-standing-action=deny]"));
		await clickCard(second, "[data-standing-action=deny]");
		await waitFor(() => actor.system.reputation === 20 && flagOf(game.messages.get(second.id), "pickItem")?.denied, { message: "the second refund" });
		// Refunded, the card brings nothing: a button still on screen adds no item.
		expect(await addPickItem(game.messages.get(second.id)), "nothing from a denied card").toBe(null);
		expect(actor.items.some((entry) => entry.name === "Sensor mask")).toBe(false);
		stage("one the agent can't pay for");
		const carrier = standing.find((entry) => entry.name === "Battleship");
		await warnedBy(() => buyStandingItem(actor, { uuid: carrier.uuid, location: "city" }));
		expect(actor.system.reputation, "nothing paid").toBe(20);
	}, SLOW);

	it("at a 1/100 Net Worth scale a pick and a Net Worth-only item cost 1/100 as much (p223, p442; F-060)", async () => {
		await setSetting("missionCaliber", 1);
		await setSetting("netWorthScale", 100);
		try {
			await waitFor(() => activeCampaign().money === 0.01, { message: "the campaign's multiplier at 1/100" });
			const actor = await makeActor("agent", { system: { allegiance: "freelance", netWorth: 50000 } });
			fillNext({ category: "G", caliber: "1", location: "city" });
			const pick = await buyPickWithStanding(actor);
			expect(flagOf(pick, "standingPick").cost, "a Caliber I pick: $1,000").toBe(1000);
			expect(actor.system.netWorth).toBe(49000);
			const standing = await pickCatalog({ standing: true });
			const ship = standing.find((entry) => entry.name === "Battleship");
			const message = await buyStandingItem(actor, { uuid: ship.uuid, location: "town" });
			expect(flagOf(message, "standingPick").cost, "the Battleship: $20,000").toBe(20000);
			expect(actor.system.netWorth).toBe(29000);
		} finally {
			await setSetting("netWorthScale", 1);
		}
	}, SLOW);

	it("takes Net Worth from a Freelance agent, and warns when such an item came from a pick (p223, p227)", async () => {
		const actor = await makeActor("agent", { system: { allegiance: "freelance", netWorth: 2500000 } });
		const standing = await pickCatalog({ standing: true });
		const ship = standing.find((entry) => entry.name === "Battleship");
		const message = await buyStandingItem(actor, { uuid: ship.uuid, location: "town" });
		expect(actor.system.netWorth, "$2,000,000 paid").toBe(500000);
		expect(flagOf(message, "standingPick")).toEqual({ actor: actor.uuid, key: "netWorth", cost: 2000000, refunded: false });
		// The card's button adds that very ship, with no choice to make.
		await clickCard(message, "[data-pick-item-action=add]");
		const bought = await waitFor(() => actor.items.find((entry) => entry.name === "Battleship"), { message: "the Battleship on the sheet" });
		expect([bought.system.pick.source, bought.system.reputationOnly]).toEqual(["reputation", true]);
		expect(warningKeys(actor)).not.toContain("spycraft.warnings.standingOnly");
		const [taken] = await giveEntries(actor, [standing.find((entry) => entry.name === "Silence").uuid]);
		expect(taken.system.reputationOnly, "the Silence that only Reputation or Net Worth buys").toBe(true);
		await taken.update({ "system.pick.source": "mission" });
		await waitFor(() => warningKeys(actor).includes("spycraft.warnings.standingOnly"), { message: "the warning for one taken with a pick" });
		await taken.update({ "system.pick.source": "reputation" });
		await waitFor(() => !warningKeys(actor).includes("spycraft.warnings.standingOnly"), { message: "no warning once it's bought" });
	}, SLOW);

	it("counts three Caliber I Mechanisms as one Gadget pick at Caliber IV (Table 4.10, p231)", async () => {
		await setSetting("missionCaliber", 4);
		const actor = await makeActor("agent");
		const catalog = await pickCatalog();
		const entries = catalog.filter((entry) => entry.type === "mechanism" && entry.caliber === 1).slice(0, 3);
		expect(entries).toHaveLength(3);
		const mechanisms = await giveEntries(actor, entries.map((entry) => entry.uuid));
		for (const item of mechanisms) expect(item.system.caliber, item.name).toBe(1);
		await actor.updateEmbeddedDocuments("Item", mechanisms.map((item) => ({ _id: item.id, "system.pick.source": "mission", "system.pick.mode": "split3" })));
		const gadgets = () => actor.system.loadout.picks.categories.find((category) => category.key === "G");
		await waitFor(() => gadgets().spent === 1, { message: `one Gadget pick spent (${gadgets().spent})` });
		expect(warningKeys(actor)).not.toContain("spycraft.warnings.caliberOver");
		expect(warningKeys(actor)).not.toContain("spycraft.warnings.pickModeCategory");
		// The sheet offers it with the other ways a pick is made.
		const sheet = await itemForm(mechanisms[0]);
		const mode = await waitFor(() => sheet.element?.querySelector("select[name='system.pick.mode']"), { message: "the pick mode select" });
		expect([...mode.options].map((option) => option.value)).toContain("split3");
		expect(mode.value).toBe("split3");
		expectClean(sheet.element, "the Mechanism's sheet");
		await sheet.close();
		// Below Caliber IV the entry isn't on the table.
		await setSetting("missionCaliber", 3);
		await waitFor(() => warningKeys(actor).includes("spycraft.warnings.caliberOver"), { message: "the Caliber warning at Caliber III" });
	}, SLOW);

	it("gives armor traded down 2 upgrades, takes trauma plates only in the armors marked, and warns on a repeat (p214, p234–235)", async () => {
		await setSetting("missionCaliber", 2);
		const actor = await makeActor("agent");
		const [vest, jacket] = await giveNamed(actor, "armor", ["Corrections vest", "Motorcycle jacket"]);
		expect(vest.system.traumaPlates, "Table 4.13's ** on the corrections vest").toBe(true);
		expect(jacket.system.traumaPlates).toBe(false);
		await actor.updateEmbeddedDocuments("Item", [vest, jacket].map((item) => ({ _id: item.id, "system.pick.source": "mission", "system.pick.mode": "down" })));
		await waitFor(() => actor.system.loadout.itemUpgrades[vest.id]?.allowed === 2, { message: "2 upgrades with the armor traded down" });
		stage("trauma plates");
		const [plates] = await giveNamed(actor, "upgrades", ["Trauma plates"]);
		await plates.update({ "system.installedIn": vest.id });
		await waitFor(() => actor.system.loadout.itemUpgrades[vest.id]?.used === 2, { message: "the plates' 2 upgrades used" });
		expect(warningKeys(actor)).not.toContain("spycraft.warnings.traumaPlates");
		expect(warningKeys(actor)).not.toContain("spycraft.warnings.upgradesOver");
		await plates.update({ "system.installedIn": jacket.id });
		await waitFor(() => warningKeys(actor).includes("spycraft.warnings.traumaPlates"), { message: "the warning in a jacket that takes none" });
		stage("an upgrade twice");
		const [first] = await giveNamed(actor, "upgrades", ["Weight reduction"]);
		const [second] = await giveNamed(actor, "upgrades", ["Weight reduction"]);
		await actor.updateEmbeddedDocuments("Item", [first, second].map((item) => ({ _id: item.id, "system.installedIn": vest.id })));
		await waitFor(() => warningKeys(actor).includes("spycraft.warnings.upgradeRepeated"), { message: "the warning for the repeat" });
		// The armor's sheet shows the flag as a tick.
		const sheet = await itemForm(vest);
		const tick = await waitFor(() => sheet.element?.querySelector("input[name='system.traumaPlates']"), { message: "the trauma plates tick" });
		expect(tick.checked).toBe(true);
		expectClean(sheet.element, "the armor's sheet");
		await sheet.close();
	}, SLOW);

	it("brings gear owned before the marks up to its compendium entry's (p227, p235; rulesVersion)", async () => {
		const actor = await makeActor("agent");
		const standing = await pickCatalog({ standing: true });
		const sources = [
			await fromPack("armor", "Tactical vest"), await fromPack("armor", "Motorcycle jacket"),
			await fromUuid(standing.find((entry) => entry.name === "Silence").uuid)
		];
		const versions = [sources[0].system.rulesVersion, sources[2].system.rulesVersion];
		const rules = sources[0].system.rules.length;
		expect(Math.min(...versions), "both entries' versions were raised").toBeGreaterThan(1);
		// Copies as a drop makes them, linked to their entries, and as a world from before M120 holds them: neither
		// mark, and the version their entries had then. The jacket's tick is the GC's own, on an armor whose entry
		// hasn't moved.
		const data = sources.map((source) => game.items.fromCompendium(source));
		Object.assign(data[0].system, { traumaPlates: false, rulesVersion: versions[0] - 1 });
		Object.assign(data[1].system, { traumaPlates: true });
		Object.assign(data[2].system, { reputationOnly: false, rulesVersion: versions[1] - 1, pick: { ...data[2].system.pick, source: "mission" } });
		const made = await actor.createEmbeddedDocuments("Item", data);
		const [vest, jacket, silence] = sources.map((source) => made.find((item) => item.name === source.name));
		expect([vest, jacket, silence].map((item) => item?._stats.compendiumSource)).toEqual(sources.map((source) => source.uuid));
		const [plates] = await giveNamed(actor, "upgrades", ["Trauma plates"]);
		await plates.update({ "system.installedIn": vest.id });
		await waitFor(() => warningKeys(actor).includes("spycraft.warnings.traumaPlates"), { message: "the plates warning in the unmarked vest" });
		expect(warningKeys(actor)).not.toContain("spycraft.warnings.standingOnly");
		await syncRules();
		await waitFor(() => vest.system.traumaPlates && silence.system.reputationOnly, { message: "the copies marked" });
		expect([vest.system.rulesVersion, silence.system.rulesVersion]).toEqual(versions);
		expect(vest.system.rules.length, "the vest's own rules stay").toBe(rules);
		expect(jacket.system.traumaPlates, "a copy that isn't behind its entry is left alone").toBe(true);
		await waitFor(() => !warningKeys(actor).includes("spycraft.warnings.traumaPlates"), { message: "no plates warning once the vest is marked" });
		expect(warningKeys(actor), "the Silence taken with a pick now warns").toContain("spycraft.warnings.standingOnly");
		// Once level with its entry, a copy is the GC's to change.
		await vest.update({ "system.traumaPlates": false });
		await syncRules();
		expect(vest.system.traumaPlates).toBe(false);
	}, SLOW);

	it("takes no upgrade on a mount or animal-drawn vehicle (Table 4.17, p238)", async () => {
		const actor = await makeActor("agent");
		const [wagon] = await giveNamed(actor, "vehicles", ["Wagon, 1-horse/ox"]);
		expect(wagon.system.vehicleType).toBe("mount");
		const catalog = game.packs.find((pack) => pack.metadata.name === "upgrades");
		const index = await catalog.getIndex({ fields: ["system.target", "system.group"] });
		const paint = index.find((entry) => entry.type === "upgrade" && entry.system?.target === "vehicle" && /Appearance/.test(entry.system.group ?? ""));
		expect(paint, "a vehicle upgrade in the pack").toBeTruthy();
		const [upgrade] = await giveNamed(actor, "upgrades", [paint.name]);
		await upgrade.update({ "system.installedIn": wagon.id });
		await waitFor(() => warningKeys(actor).includes("spycraft.warnings.vehicleUpgrade.mount"), { message: "the warning on the wagon" });
	});

	it("reads every kit's Size (p215–217)", async () => {
		const actor = await makeActor("agent");
		const [picks, shop] = await giveNamed(actor, "gear", ["Lockpicking Kit I", "Mechanics Kit III"]);
		expect([picks.system.size, picks.system.sizeCategory]).toEqual(["Tiny", "T"]);
		expect([shop.system.size, shop.system.sizeCategory]).toEqual(["Large", "L"]);
	});

	it("recharges the security drone fully after 8 hours switched off (Table 4.12, p233)", async () => {
		const hour = 3600;
		const actor = await makeActor("agent");
		const [drone] = await giveNamed(actor, "gear", ["Drone, security"]);
		expect(drone.system.batteryLife).toEqual({ kind: "time", seconds: 24 * hour, rechargeOff: 8 * hour });
		expect(gearPlayContext(drone).lines.join(" ")).toContain(loc("spycraft.battery.rechargesOff", { time: loc("spycraft.battery.hours", { count: 8 }) }));
		stage("ten hours on");
		expect(await togglePower(drone)).toBe(true);
		await advanceClock(10 * hour);
		expect(await togglePower(drone)).toBe(false);
		await waitFor(() => !drone.system.power.on && drone.system.power.used === 10 * hour, { message: "the 10 hours spent" });
		expect(powerStatus(drone).left).toBe(14 * hour);
		stage("seven hours off, then the eighth");
		await advanceClock(7 * hour);
		expect(powerStatus(drone).left, "not yet").toBe(14 * hour);
		await advanceClock(hour);
		expect(powerStatus(drone).left, "full after 8 hours off").toBe(24 * hour);
		expect(await togglePower(drone)).toBe(true);
		await waitFor(() => drone.system.power.on && drone.system.power.used === 0, { message: "switched on from a full charge" });
		const sheet = await renderSheet(drone);
		await waitFor(() => sheet.element?.querySelector(".spycraft-gear-play"), { message: "the drone's play section" });
		expectClean(sheet.element, "the drone's sheet");
		await sheet.close();
	}, SLOW);

	it("takes a tractor-trailer with a sleeper cab and trailers, each for 1 of its upgrades (Table 4.19, p240)", async () => {
		await setSetting("missionCaliber", 2);
		const actor = await makeActor("agent");
		const pack = game.packs.find((entry) => entry.metadata.name === "vehicles");
		const index = await pack.getIndex({ fields: ["system.caliber"] });
		const entry = index.find((row) => row.name === "Tractor-trailer" && row.system.caliber === 2);
		const [rig] = await actor.createEmbeddedDocuments("Item", [(await pack.getDocument(entry._id)).toObject()]);
		await rig.update({ "system.pick.source": "mission" });
		expect(rig.system.optionRows.map((row) => row.key)).toEqual(["sleeperCab", "trailers1", "trailers2"]);
		expect(rig.system.equipped, "the cab alone").toBe(null);
		expect(rig.system.trailerLimit).toBe(2);
		stage("the sheet's options");
		const sheet = await itemForm(rig);
		await waitFor(() => sheet.element?.querySelector("input[name='system.sleeperCab']"), { message: "the sleeper cab tick" });
		expect(sheet.element.querySelectorAll("select[name^='system.trailers.']"), "a select for each trailer it may tow").toHaveLength(2);
		expectClean(sheet.element, "the tractor-trailer's sheet");
		stage("a sleeper cab and one trailer");
		await rig.update({ "system.sleeperCab": true, "system.trailers.first": "tanker" });
		await waitFor(() => actor.system.loadout.itemUpgrades[rig.id]?.used === 2, { message: "2 of its upgrades used" });
		expect(rig.system.optionUpgrades).toBe(2);
		expect(rig.system.equipped).toEqual({
			size: "H (2×16)", occupancy: "1+2", accelerationTurning: "0/2", mph: "55/90", defenseSave: "8/+15", cargo: "500 lbs.", rangeFuel: "1/D", qualities: "TRO, LVQ"
		});
		// The numbers the rules read follow the rig, the printed columns stay the cab's.
		expect([rig.system.sizeCategory, rig.system.passengers, rig.system.cruise, rig.system.size]).toEqual(["H", 2, 55, "H (2×5)"]);
		expect(warningKeys(actor)).not.toContain("spycraft.warnings.upgradesOver");
		await waitFor(() => sheet.element?.textContent.includes("H (2×16)"), { message: "the rig's statistics on the sheet" });
		expectClean(sheet.element, "the rig's sheet");
		stage("a second trailer is one upgrade too many");
		await rig.update({ "system.trailers.second": "flatbed" });
		await waitFor(() => warningKeys(actor).includes("spycraft.warnings.upgradesOver"), { message: "the upgrades warning" });
		expect(rig.system.equipped.size).toBe("C (2×28)");
		await sheet.close();
		// The agent's own sheet shows the rig's columns in its vehicle box.
		const agentSheet = await renderSheet(actor);
		expectClean(agentSheet.element, "the agent's sheet");
		await agentSheet.close();
	}, SLOW);

	it("lets Lifestyle 5 keep two lower homes and two vehicles of different Calibers (Table 4.1, p218)", async () => {
		const actor = await makeActor("agent", { system: { wealth: { lifestyle: 5 } } });
		expect(actor.system.wealth.alternatives).toBe(2);
		expect(actor.system.wealth.vehicleCalibers).toEqual([2, 1]);
		expect(actor.system.wealth.homeOptions).toEqual([1, 2, 3, 4]);
		stage("the picker, in edit mode");
		const sheet = await renderSheet(actor);
		await setEditMode(sheet, true);
		const selects = () => [...sheet.element.querySelectorAll("select[name^='system.wealth.homes.']")];
		await waitFor(() => selects().length === 2, { message: `a select for each of the two homes (${selects().length})` });
		expect([...selects()[0].options].map((option) => Number(option.value))).toEqual([0, 1, 2, 3, 4]);
		expectClean(sheet.element, "the Wealth panel");
		await actor.update({ "system.wealth.homes": { first: 4, second: 3 } });
		await waitFor(() => actor.system.wealth.homesTaken.length === 2, { message: "the two homes kept" });
		expect(actor.system.wealth.homesTaken).toEqual([{ lifestyle: 4, housing: 8 }, { lifestyle: 3, housing: 6 }]);
		await waitFor(() => sheet.element?.textContent.includes(loc("spycraft.agent.homeOption", { lifestyle: 4, count: 8 })), { message: "the homes on the sheet" });
		expect(warningKeys(actor)).not.toContain("spycraft.warnings.lifestyleHomes");
		expectClean(sheet.element, "the Wealth panel with its homes");
		stage("the same home twice");
		await actor.update({ "system.wealth.homes": { first: 4, second: 4 } });
		await waitFor(() => warningKeys(actor).includes("spycraft.warnings.lifestyleHomes"), { message: "the warning for an identical option" });
		stage("a home left over from a higher Lifestyle");
		// It's no longer on offer, so its select lists it too: the warning's home shows, and can be changed.
		await actor.update({ "system.wealth.homes": { first: 9, second: 3 } });
		await waitFor(() => selects()[0]?.value === "9", { message: `the select showing the home that can't be kept (${selects()[0]?.value})` });
		expect(warningKeys(actor)).toContain("spycraft.warnings.lifestyleHomes");
		expectClean(sheet.element, "the Wealth panel with a home it can't keep");
		await sheet.close();
		stage("a Lifestyle with no such choice");
		// There's no select to clear them with, so homes chosen at another Lifestyle count for nothing there.
		await actor.update({ "system.wealth.lifestyle": 6 });
		await waitFor(() => actor.system.wealth.alternatives === 0 && !warningKeys(actor).includes("spycraft.warnings.lifestyleHomes"), { message: "no warning at Lifestyle 6" });
		expect(actor.system.wealth.homesTaken).toEqual([]);
		await actor.update({ "system.wealth": { lifestyle: 5, homes: { first: 4, second: 3 } } });
		await waitFor(() => actor.system.wealth.homesTaken.length === 2, { message: "the two homes kept again" });
		stage("vehicles");
		const pack = game.packs.find((entry) => entry.metadata.name === "vehicles");
		const index = await pack.getIndex({ fields: ["system.caliber", "system.reputationOnly"] });
		const ofCaliber = (caliber, count) => index.filter((row) => row.type === "vehicle" && row.system.caliber === caliber && !row.system.reputationOnly).slice(0, count);
		const give = async (rows) => actor.createEmbeddedDocuments("Item", await Promise.all(rows.map(async (row) => {
			const data = (await pack.getDocument(row._id)).toObject();
			data.system.pick = { ...data.system.pick, source: "lifestyle" };
			return data;
		})));
		expect(actor.system.loadout.vehicles.room, "the best place open").toBe(2);
		const [second] = await give(ofCaliber(2, 1));
		// With the Caliber II place taken, what picks a vehicle (the builder's gear step) has room for a Caliber I one only.
		await waitFor(() => actor.system.loadout.vehicles?.held === 1, { message: "the first vehicle held" });
		expect(actor.system.loadout.vehicles.room).toBe(1);
		// A second Caliber II vehicle is the same option again, though Lifestyle 5 gives two vehicles.
		const [twin] = await give(ofCaliber(2, 2).filter((row) => row.name !== second.name).slice(0, 1));
		await waitFor(() => warningKeys(actor).includes("spycraft.warnings.lifestyleVehicleOver"), { message: "the warning for two of Caliber II" });
		expect([actor.system.loadout.vehicles.held, actor.system.loadout.vehicles.over]).toEqual([2, 1]);
		await twin.delete();
		await give(ofCaliber(1, 1));
		await waitFor(() => actor.system.loadout.vehicles?.held === 2 && !warningKeys(actor).includes("spycraft.warnings.lifestyleVehicleOver"),
			{ message: "a Caliber II and a Caliber I vehicle, with no warning" });
		expect(actor.system.loadout.vehicles.room).toBe(0);
		await give(ofCaliber(1, 2).slice(1));
		await waitFor(() => warningKeys(actor).includes("spycraft.warnings.lifestyleVehicleOver"), { message: "the warning for a third" });
	}, SLOW);

	it("gives the sample Common Items their rules: binoculars, fatigues, the radio and the torch (p214)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", { ...linked, system: { attributes: { wis: { base: 4 } } } });
		const far = await makeActor("npc", { system: { category: "special" } });
		const [binoculars, fatigues, radio, torch, flashlight] = await giveNamed(agent, "gear", ["Binoculars", "Fatigues", "Tactical/headset radio, basic", "Torch", "Flashlight"]);
		for (const item of [binoculars, fatigues, radio, torch, flashlight]) expect(item.system.caliber, `${item.name} takes no pick`).toBe(0);
		expect(warningKeys(agent), "they count against no pick").not.toContain("spycraft.warnings.pickCategory");
		expect([radio.system.powerValue, radio.system.batteryLife, radio.system.save]).toEqual([1, { kind: "time", seconds: 4 * 3600 }, 5]);
		expect(torch.system.batteryLife).toEqual({ kind: "time", seconds: 1800 });
		expect(plays(torch)).toContain("power");
		stage("binoculars at range");
		await viewScene([{ actor: agent, x: 1, y: 2 }, { actor: far, x: 28, y: 2 }]);
		await tokensDrawn(agent, far);
		const aimed = tokenOf(far).actor;
		const without = senseModifier(agent, { tags: ["HER", "VIS"], aimedAt: aimed, skill: "notice" }).modifier;
		const through = senseModifier(agent, { tags: ["HER", "VIS"], aimedAt: aimed, skill: "notice", ignoredVisual: [2, 4] }).modifier;
		expect(through - without, `the 2nd and 4th increments ignored (${through} against ${without})`).toBe(4);
		tokenOf(far).setTarget(true, { releaseOthers: true });
		fillNext({});
		const plain = await withDice(everyDie(10), () => rollSkillCheck(agent, "notice", { check: "awareness" }));
		answerDialog((_dialog, element) => {
			const box = [...element.querySelectorAll("input[name^='featRules.']")]
				.find((input) => input.closest("label, .form-group")?.textContent.toLowerCase().includes("binoculars"));
			expect(box, "the binoculars' box").toBeTruthy();
			box.checked = true;
		});
		const looked = await withDice(everyDie(10), () => rollSkillCheck(agent, "notice", { check: "awareness" }));
		expect(cardModifiers(cardState(looked)).bonus - cardModifiers(cardState(plain)).bonus).toBe(4);
		releaseTargets();
		stage("fatigues in their terrain");
		fillNext({});
		const hidden = await withDice(everyDie(10), () => rollSkillCheck(agent, "sneak", { check: "hide" }));
		answerDialog((_dialog, element) => {
			const box = [...element.querySelectorAll("input[name^='featRules.']")]
				.find((input) => input.closest("label, .form-group")?.textContent.toLowerCase().includes("fatigues"));
			expect(box, "the fatigues' box").toBeTruthy();
			box.checked = true;
		});
		const camouflaged = await withDice(everyDie(10), () => rollSkillCheck(agent, "sneak", { check: "hide" }));
		expect(cardModifiers(cardState(camouflaged)).bonus - cardModifiers(cardState(hidden)).bonus, "the +1 gear bonus").toBe(1);
		stage("their sheets");
		for (const item of [binoculars, fatigues, radio, torch, flashlight]) {
			const sheet = await renderSheet(item);
			expectClean(sheet.element, item.name);
			await sheet.close();
		}
	}, SLOW);

	it("has the GC check a lodging's false name at DC 20, unless a cover identity is put up (p285)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", linked);
		const snoop = await makeActor("agent", { name: "Smoke Snoop", ...linked });
		const [lodging] = await giveNamed(agent, "gear", ["Lodging, 3-star hotel/loft"]);
		expect(lodging.system.pickKind).toBe("lodging");
		expect(gearPlayContext(lodging).lines).toContain(loc("spycraft.support.lodgingLine", { dc: LODGING_NAME.dc }));
		expect(plays(lodging)).toEqual(["putUpCover", "checkLodging"]);
		await viewScene([agent, snoop]);
		await tokensDrawn(agent, snoop);
		stage("no one to check");
		await warnedBy(() => checkLodgingName(lodging));
		stage("the check");
		tokenOf(snoop).setTarget(true, { releaseOthers: true });
		fillNext({});
		const card = await withDice(everyDie(10), () => checkLodgingName(lodging));
		const state = cardState(card);
		expect([state.skill, state.check, state.dc]).toEqual(["investigation", "research", 20]);
		expect(state.extraTags, "the Bribe tag added to Research's own Language").toEqual(["BRB"]);
		expect(state.reason).toContain(loc("spycraft.support.lodgingReason", { item: lodging.name, owner: agent.name }));
		stage("a cover identity put up");
		const catalog = await pickCatalog();
		const cover = catalog.find((entry) => entry.gearKind === "coverIdentity" || /^cover identity/i.test(entry.name));
		expect(cover, "a cover identity in the packs").toBeTruthy();
		const [identity] = await agent.createEmbeddedDocuments("Item", [(await fromUuid(cover.uuid)).toObject()]);
		fillNext({ choice: identity.uuid });
		const count = game.messages.size;
		await clickPlay(lodging, "putUpCover");
		await reportWith(count, "spycraft.support.lodgingCovered", { name: agent.name, item: identity.name });
		await waitFor(() => lodgingCover(lodging)?.item === identity.id, { message: "the cover on the booking" });
		expect(plays(lodging)).toEqual(["withdrawCover", "checkLodging"]);
		const before = game.messages.size;
		await checkLodgingName(lodging);
		const holds = await reportWith(before, "spycraft.support.lodgingHolds", { name: agent.name });
		expect(cardState(holds)?.skill, "nothing is rolled").toBe(undefined);
		expectClean((await renderSheet(lodging)).element, "the lodging's sheet");
		await lodging.sheet.close();
		stage("the cover identity blown, then gone");
		// A blown cover identity serves no purpose (p288), so the booking's name can be spotted again; so can one given up.
		await identity.setFlag(game.system.id, "blown", true);
		expect(lodgingCover(lodging), "a blown cover covers nothing").toBe(null);
		expect(plays(lodging)).toEqual(["putUpCover", "checkLodging"]);
		expect(gearPlayContext(lodging).lines).toContain(loc("spycraft.support.lodgingLine", { dc: LODGING_NAME.dc }));
		await warnedBy(() => clickPlay(lodging, "putUpCover"), "no cover identity left to put up");
		await identity.unsetFlag(game.system.id, "blown");
		expect(lodgingCover(lodging)?.item).toBe(identity.id);
		await identity.delete();
		expect(lodgingCover(lodging)).toBe(null);
		await lodging.sheet.close();
		releaseTargets();
	}, SLOW);

	it("detains a target whose Lifestyle the pick can hold, for its days (p288)", async () => {
		const day = 86400;
		const agent = await makeActor("agent");
		const [pick] = await agent.createEmbeddedDocuments("Item", [{ name: "Detention", type: "gear", system: { category: "T", caliber: 2, powerRating: "4" } }]);
		expect(pick.system.pickKind).toBe("detention");
		expect(plays(pick)).toEqual(["detain"]);
		expect(gearPlayContext(pick).lines).toContain(loc("spycraft.support.detentionLine", { limit: 8, power: 4 }));
		stage("whose Lifestyle the dialog starts from");
		// An agent's is the statistic with their origin's bonus (the Celebrity's +1); an NPC's is their Wealth grade (p445).
		const star = await makeActor("agent", { system: { wealth: { lifestyle: 3 } } });
		await giveNamed(star, "specialties", ["Celebrity"]);
		await waitFor(() => star.system.wealth.lifestyleTotal === 4, { message: `the Celebrity's Lifestyle of 4 (${star.system.wealth.lifestyleTotal})` });
		expect(lifestyleOf(star)).toBe(4);
		expect(lifestyleOf(await makeActor("npc", { system: { grades: { wealth: 6 } } }))).toBe(6);
		expect(lifestyleOf(await makeActor("npc", { system: { grades: { wealth: 0 } } })), "an NPC with no Wealth").toBe(null);
		stage("too rich to hold");
		const refused = game.messages.size;
		await detain(pick, { name: "Smoke Baron", lifestyle: 9 });
		await reportWith(refused, "spycraft.support.cantDetain", { name: "Smoke Baron", lifestyle: 9, limit: 8, power: 4 });
		expect(detainee(pick)).toBe(null);
		stage("held, from the sheet's button");
		fillNext({ name: "Smoke Fence", lifestyle: 2 });
		const count = game.messages.size;
		await clickPlay(pick, "detain");
		await reportWith(count, "spycraft.support.detained", { name: "Smoke Fence", days: 2, lifestyle: 2, power: 4 });
		await waitFor(() => detainee(pick)?.name === "Smoke Fence", { message: "the prisoner on the pick" });
		expect([detainee(pick).days, detainee(pick).left, detainee(pick).lifestyle]).toEqual([2, 2, 2]);
		expect(plays(pick)).toEqual(["endDetention"]);
		await advanceClock(day);
		expect(detainee(pick).left).toBe(1);
		await advanceClock(day);
		expect(detainee(pick).left).toBe(0);
		expect(gearPlayContext(pick).lines).toContain(loc("spycraft.support.detentionUp", { name: "Smoke Fence", left: 0, days: 2 }));
		expectClean((await renderSheet(pick)).element, "the Detention pick's sheet");
		stage("let go");
		const ended = game.messages.size;
		await clickPlay(pick, "endDetention");
		await reportWith(ended, "spycraft.support.detentionOver", { name: "Smoke Fence" });
		await waitFor(() => !detainee(pick), { message: "the pick free again" });
		await pick.sheet.close();
	}, SLOW);
});
