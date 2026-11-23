/**
 * M145: gear in the packs. Team radios one per team member (Table 4.9 †, p229), First Aid Kit III's surgical tools as a
 * Surgery Kit I (p216), the dart guns' 12 doses (p257, p265), field glasses set up (Table 4.15, p236, p288), a flashlight
 * in the eyes (p214), the TEMPEST and cellular interceptors and the laser microphone (p279–280), and a glider's glide with
 * Wind Rider at the controls (p297, p195).
 */
import { rollSkillCheck } from "../../module/actions/check.js";
import { senseModifier } from "../../module/actions/map-reading.js";
import { cardState } from "../../module/chat/check-card.js";
import { POISON_FLAG } from "../../module/rules/covert-gear.js";
import { runGearPlay } from "../../module/sheets/gear-play.js";
import { SYSTEM_ID, packId } from "../../module/system-id.js";
import { describe, expect, fromPack, giveItems, it, makeActor, sceneWithTokens, stage, waitFor } from "./harness.js";
import {
	clickCard, fillNext, flagOf, giveFeats, linked, loc, makePlayer, newMessage, releaseTargets, rendered, setSetting, tokenOf, tokensDrawn,
	viewScene, withDice, SLOW
} from "./helpers.js";

/** The agents with a player owner: the team the per-team picks count (module/actions/action-dice.js playerAgents). */
const teamSize = () => game.actors.filter((actor) => actor.type === "agent" && actor.hasPlayerOwner).length;

/** A gear compendium entry's uuid by name and Caliber. */
async function gearUuid(name, caliber) {
	const pack = game.packs.get(packId("gear"));
	const index = await pack.getIndex({ fields: ["system.caliber"] });
	const entry = [...index].find((row) => row.name === name && Number(row.system?.caliber) === caliber);
	return entry ? pack.getUuid(entry._id) : null;
}

/** Switch an item with a timed battery on. */
const switchOn = (item) => item.update({ "system.power.on": true });

describe("m145-gear", () => {
	it("a tactical radio pick comes one to each team member (Table 4.9 †, p229)", async () => {
		const player = await makePlayer();
		const OWNER = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
		const team = [];
		for (const name of ["Smoke Radio A", "Smoke Radio B", "Smoke Radio C"]) team.push(await makeActor("agent", { name, ownership: { [player.id]: OWNER } }));
		expect(teamSize(), "a team of 3 at least").toBeGreaterThan(2);
		const radio = (await fromPack("gear", "Radio, tactical or headset")).toObject();
		expect(radio.system.perTeam, "the † row").toBe(true);
		radio.system.pick = { source: "mission", category: "E", mode: "" };
		const [item] = await team[0].createEmbeddedDocuments("Item", [radio]);
		await waitFor(() => item.getFlag(SYSTEM_ID, "teamSized"), { message: "the radios counted out" });
		expect(item.system.quantity, "one each").toBe(teamSize());
		stage("not a laptop");
		const laptop = (await fromPack("gear", "Computer, laptop")).toObject();
		laptop.system.pick = { source: "mission", category: "E", mode: "" };
		const [computer] = await team[0].createEmbeddedDocuments("Item", [laptop]);
		const { arrivalsSettled } = await import("../../module/actions/gear-arrivals.js");
		await arrivalsSettled();
		expect(computer.system.quantity, "Q16: laptops stay one a pick").toBe(1);
	});

	it("First Aid Kit III serves as a Surgery Kit I, so Surgery takes no −4 (p216)", async () => {
		const surgeon = await makeActor("agent", linked);
		const patient = await makeActor("agent", { name: "Smoke Surgery", ...linked });
		const [kit] = await giveItems(surgeon, "gear", ["First Aid Kit III"]);
		await waitFor(() => surgeon.system.loadout.kits["Surgery Kit"] === 1, { message: "the kit counted as a Surgery Kit I" });
		expect(surgeon.system.loadout.kits["First Aid Kit"]).toBe(3);
		await sceneWithTokens([{ actor: surgeon, x: 2, y: 2 }, { actor: patient, x: 3, y: 2 }]);
		await patient.update({ "system.attributeDamage.str.temporary": 2 });
		await tokensDrawn(surgeon, patient);
		tokenOf(patient).setTarget(true, { releaseOthers: true });
		fillNext({ gearGrade: "auto" });
		const card = await withDice([[15, 20]], () => rollSkillCheck(surgeon, "medicine", { check: "surgery" }));
		expect(cardState(card).kitItem, "made with the first aid kit").toBe(kit.id);
		releaseTargets();
	});

	it("a dart pistol's note chooses its 12 doses, and a Caliber II poison spends its upgrade (p257, p265)", async () => {
		const agent = await makeActor("agent");
		const count = game.messages.size;
		const [gun] = await giveItems(agent, "weapons", ["Distinject Model 35, 13mm dart"]);
		const note = await newMessage(count, (message) => flagOf(message, "dartPoisonNote")?.weapon === gun.id, "the gun's poison note");
		await rendered(note);
		const knockout = await gearUuid("Basic poison, knockout", 2);
		expect(Boolean(knockout), "a Caliber II poison in the pack").toBe(true);
		fillNext({ choice: knockout });
		await clickCard(note, "[data-dart-poison=choose]");
		const poison = await waitFor(() => agent.items.find((item) => item.system.includedWith === gun.id), { message: "the poison arrives" });
		expect(poison.name).toBe("Basic poison, knockout");
		expect(poison.getFlag(SYSTEM_ID, POISON_FLAG), "12 doses, no antidotes").toEqual({ doses: 12, antidotes: 0 });
		expect(gun.getFlag(SYSTEM_ID, "dartPoison")).toEqual({ caliber: 2 });
		await waitFor(() => agent.system.loadout.upgrades.W.used === 1, { message: "the gun's upgrade spent" });
		stage("no second poison");
		await (await import("../../module/actions/gear-arrivals.js")).chooseDartPoison(gun);
		expect(agent.items.filter((item) => item.system.includedWith === gun.id)).toHaveLength(1);
	});

	it("field glasses set up make the visual base Wis × 100 ft. (Table 4.15, p236, p288)", async () => {
		const agent = await makeActor("agent");
		const [glasses] = await giveItems(agent, "gear", ["Field glasses"]);
		expect(agent.system.senses.vision, "stowed").toBe(0);
		await runGearPlay(glasses, "useGear");
		await waitFor(() => glasses.system.ready === "drawn", { message: "the glasses set up" });
		await waitFor(() => agent.system.senses.vision === agent.system.attributes.wis.value * 100, { message: "Wis × 100 ft." });
		await runGearPlay(glasses, "useGear");
		await waitFor(() => agent.system.senses.vision === 0, { message: "put away" });
	});

	it("a flashlight shone in the eyes dazzles: −1 with Vision-tagged checks (p214)", async () => {
		releaseTargets();
		const agent = await makeActor("agent");
		const npc = await makeActor("npc", { name: "Smoke Dazzled" });
		await viewScene([{ actor: agent, x: 2, y: 2 }, { actor: npc, x: 4, y: 2 }]);
		await tokensDrawn(agent, npc);
		const [flashlight] = await giveItems(agent, "gear", ["Flashlight"]);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		// The NPC's token isn't linked: the status goes on the token's actor.
		const target = tokenOf(npc).actor;
		await withDice([[20, 20]], () => runGearPlay(flashlight, "shineFlashlight"));
		await waitFor(() => target.statuses.has("dazzled"), { message: "dazzled" });
		await newMessage(count, (message) => message.content.includes(loc("spycraft.fieldGear.dazzled", { name: target.name, penalty: -1, rounds: 1 })), "the card");
		expect(target.system.conditionEffects?.tags?.VIS ?? null, "−1 with Vision-tagged checks").toBe(-1);
		releaseTargets();
	});

	it("a TEMPEST interceptor tunes in with Electronics at DC 30, a minute on the clock (p280)", async () => {
		releaseTargets();
		const agent = await makeActor("agent");
		const mark = await makeActor("npc", { name: "Smoke Mark" });
		await viewScene([{ actor: agent, x: 2, y: 2 }, { actor: mark, x: 10, y: 2 }]);
		await tokensDrawn(agent, mark);
		const [tempest] = await giveItems(agent, "gear", ["TEMPEST interceptor"]);
		await switchOn(tempest);
		const [laptop] = await giveItems(mark, "gear", ["Computer, laptop"]);
		expect(laptop.system.computer, "the mark's computer").toBe(true);
		tokenOf(mark).setTarget(true, { releaseOthers: true });
		const before = game.time.worldTime;
		const count = game.messages.size;
		fillNext({});
		await withDice([[15, 20]], () => runGearPlay(tempest, "tuneTempest"));
		const card = await newMessage(count, (message) => cardState(message)?.skill === "electronics", "the Electronics check");
		expect(cardState(card).dc).toBe(30);
		await waitFor(() => game.time.worldTime >= before + 60, { message: "a minute on the clock" });
		releaseTargets();
	});

	it("the cellular interceptor takes 10 minutes to set up (p279)", async () => {
		const agent = await makeActor("agent");
		const [cellular] = await giveItems(agent, "gear", ["Cellular interceptor"]);
		const before = game.time.worldTime;
		await runGearPlay(cellular, "setUpTap");
		await waitFor(() => cellular.getFlag(SYSTEM_ID, "tapSetUp") === true, { message: "set up" });
		expect(game.time.worldTime - before, "10 minutes").toBeGreaterThan(599);
	});

	it("a laser microphone moves its user's hearing to where it's aimed, until they move (p279)", async () => {
		releaseTargets();
		await setSetting("mapReadingSenses", true);
		// Wis 4: a 20 ft. hearing increment.
		const agent = await makeActor("agent", { ...linked, system: { attributes: { wis: { base: 4 } } } });
		const far = await makeActor("npc", { name: "Smoke Overheard", ...linked });
		await viewScene([{ actor: agent, x: 1, y: 2 }, { actor: far, x: 28, y: 2 }]);
		await tokensDrawn(agent, far);
		const [mic] = await giveItems(agent, "gear", ["Microphone, laser"]);
		await switchOn(mic);
		const hearing = () => senseModifier(agent, { tags: ["HER"], aimedAt: far }).modifier;
		const before = hearing();
		expect(before, "135 ft. off at 20 ft. increments").toBeLessThan(0);
		const place = canvas.regions.placeRegion;
		canvas.regions.placeRegion = async () => ({ shapes: [{ x: 2850, y: 250 }] });
		try {
			fillNext({ inches: 0.25, save: 2 });
			await runGearPlay(mic, "aimLaser");
		} finally {
			canvas.regions.placeRegion = place;
		}
		await waitFor(() => agent.getFlag(SYSTEM_ID, "listeningPoint")?.item === mic.id, { message: "the listening point" });
		expect(hearing(), "heard from the point beside them").toBe(0);
		stage("moving ends it");
		await tokenOf(agent).document.update({ x: 200 });
		await waitFor(() => hearing() < 0, { message: "hearing back where they stand" });
		stage("too thick a surface");
		await runGearPlay(mic, "stopListening");
		fillNext({ inches: 3, save: 2 });
		await runGearPlay(mic, "aimLaser");
		expect(agent.getFlag(SYSTEM_ID, "listeningPoint") ?? null, "refused").toBeNull();
	});

	it("a glider's sheet gives its glide, 2 more with Wind Rider at the controls (p297, p195)", async () => {
		const pilot = await makeActor("agent", { name: "Smoke Pilot" });
		await giveFeats(pilot, ["Wind Rider"]);
		await waitFor(() => pilot.system.featEffects?.glideMultiplier === 2, { message: "Wind Rider's 2" });
		const glider = await makeActor("vehicle", { name: "Smoke Glider", system: { vehicleType: "serviceAir", qualities: "UNP", driver: pilot.uuid } });
		const sheet = glider.sheet;
		await sheet.render({ force: true });
		await waitFor(() => sheet.rendered, { message: "the vehicle sheet" });
		const text = loc("spycraft.vehicleUpgrades.reminders.glidePilot", { base: 6, multiplier: 8, name: pilot.name });
		await waitFor(() => sheet.element.textContent.includes(text), { message: "the glide line" });
		await sheet.close();
	}, SLOW);
});
