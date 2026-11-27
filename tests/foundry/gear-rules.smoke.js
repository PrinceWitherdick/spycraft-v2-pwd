/**
 * Gear rules as data (milestone M28): upgrades installed in a weapon change it and its attacks;
 * weapon qualities and gear carried bring rules as feats do; an overheating weapon's error range;
 * a vehicle's qualities for the people aboard, and its chaff and flares.
 */
import { actorRules } from "../../module/actions/feat-rules.js";
import { launchCountermeasures, launchedThisRound } from "../../module/actions/vehicle-qualities.js";
import { cardState } from "../../module/chat/check-card.js";
import { describe, expect, giveItems, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { RIFLE, agentWithGear, attackFromSheet, fight, tokenOf, viewScene } from "./helpers.js";

/** An agent with the weapons on the viewed scene, in a started combat. */
async function inCombat(weapons) {
	const agent = await agentWithGear(weapons);
	await viewScene([{ actor: agent, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY }]);
	const combat = await fight([tokenOf(agent)]);
	await combat.startCombat();
	return { agent, combat };
}
import { checkSheet, expectClean } from "./sheet-checks.js";

/** Install some upgrades from the compendium in an owned weapon, and wait for the weapon to take them. */
async function install(agent, weapon, names) {
	const upgrades = await giveItems(agent, "upgrades", names);
	await agent.updateEmbeddedDocuments("Item", upgrades.map((upgrade) => ({ _id: upgrade.id, "system.installedIn": weapon.id })));
	return upgrades;
}

const has = (weapon, code) => weapon.system.qualityList.some((quality) => quality.code === code);
const named = (state, name) => state.modifiers.filter((modifier) => modifier.name === name);

describe("gear rules", () => {
	it("an upgrade installed in a rifle changes it and the attacks made with it", async () => {
		const agent = await agentWithGear([RIFLE]);
		const rifle = agent.items.find((item) => item.type === "weapon");
		const recoil = rifle.system.recoilValue;
		expect(has(rifle, "ACC"), "the rifle starts without accurized").toBe(false);
		await install(agent, rifle, ["Laser sight, standard", "Precision upgrade I", "Bipod", "Recoil pad"]);
		const upgraded = () => agent.items.get(rifle.id);
		await waitFor(() => has(upgraded(), "ACC"), { message: "Precision Upgrade I to make the rifle accurized" });
		expect(upgraded().system.recoilValue, "the recoil pad's −1").toBe(recoil - 1);

		const close = cardState(await attackFromSheet(agent, upgraded(), { distance: 30 }));
		expect(named(close, "Laser sight, standard").map((modifier) => modifier.value), "the laser sight within 50 ft.").toEqual([2]);
		// Brace reads the bipod itself, so the attack card doesn't remind of it (M151).
		expect(close.attack.notes.some((note) => note.startsWith("Bipod")), "no bipod reminder on the card").toBe(false);
		const far = cardState(await attackFromSheet(agent, upgraded(), { distance: 80 }));
		expect(named(far, "Laser sight, standard"), "no laser sight bonus past 50 ft.").toEqual([]);

		// Taken out of the rifle, the upgrade does nothing more.
		const laser = agent.items.find((item) => item.name === "Laser sight, standard");
		await laser.update({ "system.installedIn": "" });
		const loose = cardState(await attackFromSheet(agent, upgraded(), { distance: 30 }));
		expect(named(loose, "Laser sight, standard")).toEqual([]);

		const sheet = await renderSheet(upgraded());
		expect(sheet.element.textContent, "the weapon sheet lists its qualities with the upgrades").toContain("ACC");
		expectClean(sheet.element, "the sheet");
		await checkSheet(sheet.document);
	});

	it("a weapon that overheats takes more error range from Full Auto in rounds running", async () => {
		const { agent, combat } = await inCombat(["Colt M16, 5.56x45mm NATO"]);
		const rifle = agent.items.find((item) => item.type === "weapon");
		expect(has(rifle, "OVH")).toBe(true);
		const first = cardState(await attackFromSheet(agent, rifle, { action: "autofire", volleys: 1 }));
		await waitFor(() => agent.items.get(rifle.id).system.heat?.streak === 1, { message: "the first Full Auto round recorded" });
		await combat.nextRound();
		const second = cardState(await attackFromSheet(agent, agent.items.get(rifle.id), { action: "autofire", volleys: 1 }));
		await waitFor(() => agent.items.get(rifle.id).system.heat?.extra === 1, { message: "a second round running to overheat it" });
		const third = cardState(await attackFromSheet(agent, agent.items.get(rifle.id), { action: "autofire", volleys: 1 }));
		expect(second.error, "the second round's attack before it heats").toBe(first.error);
		expect(third.error, "1 more error range once it's hot").toBe(first.error + 1);
	});

	it("a vehicle's qualities reach the people aboard, and its chaff and flares last the round", async () => {
		const { agent, combat } = await inCombat([]);
		const vehicle = await makeActor("vehicle", { name: "Strike Jet", system: { qualities: "CHF, CMF (urban), EJS, LUX" } });
		const passenger = await makeActor("agent", { name: "Back-seater" });
		expect(actorRules(agent).some((rule) => rule.ref.startsWith(`vehicle:${vehicle.id}`))).toBe(false);
		await vehicle.update({ "system.driver": agent.uuid, "system.occupants": [passenger.uuid] });
		const aboard = (actor) => actorRules(actor).filter((rule) => rule.ref.startsWith(`vehicle:${vehicle.id}`)).map((rule) => rule.roll).sort();
		// The agent has no Drive ranks, so Table 4.71's untrained penalty joins them (M42).
		expect(aboard(agent), "camouflage, the ejection seat's save, luxury's Impress and the untrained penalty").toEqual(["save", "skill", "skill", "skill"]);
		expect(aboard(passenger), "the ejection seat and luxury, but not camouflage").toEqual(["save", "skill"]);

		await launchCountermeasures(vehicle);
		expect(launchedThisRound(vehicle)).toBe(true);
		await combat.nextRound();
		expect(launchedThisRound(vehicle), "gone once the round ends").toBe(false);
		const sheet = await renderSheet(vehicle);
		expect(sheet.element.querySelector("[data-action=countermeasures]"), "the sheet's button").toBeTruthy();
		expectClean(sheet.element, "the sheet");
		await checkSheet(sheet.document);
	});
});
