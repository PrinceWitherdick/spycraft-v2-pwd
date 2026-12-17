/**
 * M44's vehicles, mounts and chases (vehicles): what a driver's feats do to their own numbers and checks and to the
 * vehicle they drive, the conflict moves taken from the sheet (calling a Strategy, holding one), The Great Escape's
 * ending, and a Wheelman's and a Stuntman's work on a vehicle (p39, p41, p54, p83, p194–195).
 *
 * The rules come on homemade Chase feats, so a test needs no particular class or feat from the compendium.
 */
import { autoCountdown, conflictAction, getConflict, readRoll, rollForSide, sideModifiers, sideName, sideStrategies, sidesToCall } from "../../module/actions/conflict.js";
import { applyDamage } from "../../module/actions/damage.js";
import { actorRules, useFeatAction } from "../../module/actions/feat-rules.js";
import { ConflictTracker } from "../../module/apps/ConflictTracker.js";
import { cardState } from "../../module/chat/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, stage, waitFor } from "./harness.js";
import { previewCheck, rollSkillCheck } from "../../module/actions/check.js";
import { SLOW, cardWith, fillNext, loc, newMessage, operatedFor, rollGcCheck, setSetting, setting, withDice } from "./helpers.js";

/**
 * Give an actor a homemade Chase feat carrying some rules, and wait for them to reach it.
 * @param {Actor} actor
 * @param {object[]} rules
 * @returns {Promise<object[]>} The actor's rules from the feat.
 */
async function chaseFeat(actor, rules) {
	await actor.createEmbeddedDocuments("Item", [{ name: "Smoke Chase Knack", type: "feat", system: { tree: "chase", rules } }]);
	return waitFor(() => {
		const held = (actor.system.rules ?? []).filter((rule) => rule.name === "Smoke Chase Knack");
		return held.length === rules.length ? held : null;
	}, { message: "the feat's rules" });
}

/** A mid-size car at a standstill, with a driver. */
const sedan = (driver) => makeActor("vehicle", {
	name: "Smoke sedan",
	system: { vehicleType: "standardGround", size: "M", mph: "50/100", accelerationTurning: "3/3", defenseSave: "10/+5", rangeFuel: "5/G", driver: driver.uuid }
});

/** Start a conflict and return it, freshly read. */
async function start(type, a, b) {
	const answer = await game.system.api.startConflict({ type, name: `Smoke ${type}`, sides: { a, b } });
	expect(answer?.id, `${type} started`).toBeTruthy();
	return getConflict(answer.id);
}

/** A side of characters, and a flat GC side. */
const side = (...actors) => ({ actors: actors.map((actor) => actor.uuid) });
const flat = (bonus, label) => ({ actors: [], bonus, label });

/** Wait until the conflict matches. */
const until = (id, predicate, message) => waitFor(() => {
	const conflict = getConflict(id);
	return conflict && predicate(conflict) ? conflict : null;
}, { message });

/** Both sides pick, and the GC reveals. */
async function pickAndReveal(id, strategies) {
	for (const [key, strategy] of Object.entries(strategies)) {
		expect((await conflictAction("pick", { id, side: key, strategy }))?.warning, `side ${key} picks ${strategy}`).toBeFalsy();
	}
	await conflictAction("reveal", { id });
	return until(id, (conflict) => conflict.step === "roll" || conflict.status === "ended", "the reveal");
}

/** The flat side rolls, the character's side rolls a 15 from the default dialog, and the GC resolves. */
async function rollAndResolve(id, flatSide, characterSide) {
	await conflictAction("flatRoll", { id, side: flatSide });
	await withDice([[15, 20]], () => rollForSide(getConflict(id), characterSide));
	await waitFor(() => readRoll(getConflict(id), characterSide), { message: "the character's roll" });
	await conflictAction("resolve", { id });
	return until(id, (conflict) => conflict.step !== "roll", "the round to resolve");
}

describe("m44 vehicles", () => {
	it("at the controls: Death Ride's DR, and tight Room read as close on the Maneuver table (Lane Dancer, p194)", async () => {
		const agent = await makeActor("agent");
		await chaseFeat(agent, [
			{ id: "dr", kind: "modifier", roll: "derived", target: "drMelee", value: "@featCount.chase", when: { driving: true } },
			{
				id: "room", kind: "effect", key: "tableRows", value: [{ table: "maneuver", group: "room", row: "tight", as: "close" }],
				when: { check: ["maneuverVehicle"], driving: ["standardGround"] }
			}
		]);
		const base = agent.system.combat.dr.melee;
		stage("taking the wheel");
		const car = await sedan(agent);
		await waitFor(() => agent.system.combat.dr.melee === base + 1, { message: "Death Ride's DR" });
		const table = JSON.stringify({ name: "maneuver", picks: [{ group: "room", row: "tight" }] });
		const card = await rollGcCheck(agent, "drive", "maneuverVehicle", { values: { dcTable: table } });
		expect(cardState(card).dc, "tight Room's DC 40 read as close's 20").toBe(20);
		stage("leaving the wheel");
		await car.update({ "system.driver": "" });
		await waitFor(() => agent.system.combat.dr.melee === base, { message: "the DR gone" });
	});

	it("a driver's Demolition Derby raises the vehicle's Damage save and cuts collision damage a die (p194)", async () => {
		const agent = await makeActor("agent");
		await chaseFeat(agent, [
			{ id: "save", kind: "effect", key: "drivenSave", value: 2 },
			{ id: "collision", kind: "effect", key: "drivenCollisionCut", value: 1 }
		]);
		const car = await sedan(agent);
		const count = game.messages.size;
		// 12 collision damage on 4 dice is 8 after the cut: DC 14, and a 10 rolls 10 + 5 + 2.
		await withDice([[10, 20]], () => applyDamage(car, { amounts: [12], types: ["collision"], dice: 4 }));
		await cardWith(loc("spycraft.damage.itemSaveLine", { amount: 8, result: 17, dc: 14, failures: 0 }), count);
		expect(car.system.failedSaves).toBe(0);
	});

	it("Driving Instincts calls the Strategy from the sheet, and a right call costs the opponent's Maneuver check (p195)", async () => {
		const agent = await makeActor("agent");
		const [rule] = await chaseFeat(agent, [{ id: "call", kind: "action", key: "smokeCall", text: "Call their Strategy", time: "free", conflictMove: "call", value: 3 }]);
		const conflict = await start("chase", side(agent), flat(0, "Smoke couriers"));
		for (const [key, strategy] of Object.entries({ a: "buyTime", b: "setUp" })) await conflictAction("pick", { id: conflict.id, side: key, strategy });
		await until(conflict.id, (entry) => entry.picked.a && entry.picked.b, "both picks");
		stage("the call");
		fillNext({ choice: "setUp" });
		expect(await useFeatAction(agent, rule.ref)).toBe(true);
		await until(conflict.id, (entry) => entry.calls?.a?.strategy === "setUp", "the call kept");
		const count = game.messages.size;
		await conflictAction("reveal", { id: conflict.id });
		const revealed = await until(conflict.id, (entry) => entry.step === "roll", "the reveal");
		expect(revealed.sides.b.called).toBe(-3);
		await cardWith("called it", count);
		expect(sideModifiers(revealed, "b").rows.find((row) => row.label === "called")?.value).toBe(-3);
		await conflictAction("flatRoll", { id: conflict.id, side: "b" });
		const rolled = await until(conflict.id, (entry) => entry.flat.b, "the couriers' roll");
		expect(rolled.flat.b.bonus, "Set Up's −4 and the call's −3").toBe(-7);
		// A second call this round is refused, and spends nothing.
		expect(await useFeatAction(agent, rule.ref)).toBe(false);
	}, SLOW);

	it("F-085: the round's reveal waits by itself while a side may still call the other's Strategy, and the rail says so (p194)", async () => {
		const agent = await makeActor("agent", { name: "Smoke caller" });
		const [rule] = await chaseFeat(agent, [{ id: "call", kind: "action", key: "smokeCall", text: "Call their Strategy", time: "free", conflictMove: "call", value: 3 }]);
		const auto = setting("conflictAutoAdvance");
		await setSetting("conflictAutoAdvance", true);
		try {
			const conflict = await start("chase", side(agent), flat(0, "Smoke couriers"));
			for (const [key, strategy] of Object.entries({ a: "buyTime", b: "setUp" })) await conflictAction("pick", { id: conflict.id, side: key, strategy });
			await until(conflict.id, (entry) => entry.picked.a && entry.picked.b, "both picks");
			expect(sidesToCall(getConflict(conflict.id))).toEqual(["a"]);
			stage("no count while the call is open");
			await ConflictTracker.show(conflict.id);
			const cta = await waitFor(() => foundry.applications.instances.get(`${SYSTEM_ID}-conflicts`)?.element?.querySelector(".spycraft-conflict__cta"), { message: "the rail's call to action" });
			await waitFor(() => cta.isConnected && cta.textContent.includes(loc("spycraft.conflict.cta.callStrategy", { name: sideName(getConflict(conflict.id), "a"), other: sideName(getConflict(conflict.id), "b") })) || null, { message: "the call offered on the rail" });
			expect(autoCountdown(getConflict(conflict.id)), "no count to reveal").toBe(null);
			await new Promise((resolve) => setTimeout(resolve, 6000));
			expect(getConflict(conflict.id).step, "still before the reveal").toBe("choose");
			stage("the call made: the count runs and reveals");
			fillNext({ choice: "setUp" });
			expect(await useFeatAction(agent, rule.ref)).toBe(true);
			const revealed = await waitFor(() => (getConflict(conflict.id)?.step === "roll" ? getConflict(conflict.id) : null), { message: "the reveal by itself", timeout: 15_000 });
			expect(revealed.sides.b.called).toBe(-3);
		} finally {
			await setSetting("conflictAutoAdvance", auto);
		}
	}, SLOW);

	it("The Great Escape ends a chase when the Prey wins the round by 4 or more (p41)", async () => {
		const agent = await makeActor("agent");
		await chaseFeat(agent, [{ id: "escape", kind: "effect", key: "preyEscape", value: 4, when: { conflict: "chase", role: "prey" } }]);
		const conflict = await start("chase", flat(-100, "Smoke stragglers"), side(agent));
		await pickAndReveal(conflict.id, { a: "buyTime", b: "buyTime" });
		const count = game.messages.size;
		const resolved = await rollAndResolve(conflict.id, "a", "b");
		expect(resolved.status).toBe("ended");
		expect(resolved.winner).toBe("b");
		await cardWith(loc("spycraft.conflict.greatEscape"), count);
	}, SLOW);

	it("Ghost in the Machine holds the beaten opponent to their Strategy next round (p39)", async () => {
		const agent = await makeActor("agent");
		const [rule] = await chaseFeat(agent, [{ id: "lock", kind: "action", key: "smokeLock", text: "Hold their Strategy", time: "free", conflictMove: "lock" }]);
		const conflict = await start("hacking", side(agent), flat(-100, "Smoke sysop"));
		await pickAndReveal(conflict.id, { a: "codeSlinging", b: "playThrough" });
		const resolved = await rollAndResolve(conflict.id, "b", "a");
		expect(resolved.outcome.winner).toBe("a");
		stage("the lock");
		expect(await useFeatAction(agent, rule.ref)).toBe(true);
		await until(conflict.id, (entry) => entry.lockNext?.b === "same", "the lock kept");
		await conflictAction("advantages", { id: conflict.id, choices: {} });
		await until(conflict.id, (entry) => entry.step !== "advantages", "the Advantages");
		await conflictAction("nextRound", { id: conflict.id });
		const next = await until(conflict.id, (entry) => entry.round === 2, "round 2");
		expect(next.previous.b).toBe("playThrough");
		expect(sideStrategies(next, "b").filter((option) => option.met).map((option) => option.strategy.key)).toEqual(["playThrough"]);
		expect((await conflictAction("pick", { id: conflict.id, side: "b", strategy: "codeSlinging" }))?.warning).toBe("spycraft.conflict.requirementsUnmet");
		// F-209: a card the lock closes says why.
		await ConflictTracker.show(conflict.id);
		const card = await waitFor(() => foundry.applications.instances.get(`${SYSTEM_ID}-conflicts`)?.element
			?.querySelector(".spycraft-strategy-card:has([data-action=pick][data-side=b][data-strategy=codeSlinging])"), { message: "a closed card in the sysop's hand" });
		expect(card.querySelector(".spycraft-strategy-card__reason")?.textContent).toBe(loc("spycraft.strategy.barred.same"));
	}, SLOW);

	it("F-209: Change Strategies is taken once a round, and last round's card says why it's closed (p48, p70)", async () => {
		const agent = await makeActor("agent");
		const [rule] = await chaseFeat(agent, [{ id: "change", kind: "action", key: "smokeChange", text: "Change Strategies", time: "free", conflictMove: "change", conflict: "manhunt" }]);
		const conflict = await start("manhunt", side(agent), flat(0, "Smoke trackers"));
		const open = (key) => sideStrategies(getConflict(conflict.id), key).filter((option) => option.met !== false).map((option) => option.strategy.key);
		const previous = { a: open("a")[0], b: open("b")[0] };
		const all = foundry.utils.deepClone(setting("conflicts"));
		Object.assign(all[conflict.id], { round: 2, previous });
		await setSetting("conflicts", all);
		await until(conflict.id, (entry) => entry.round === 2, "round 2");
		expect(await useFeatAction(agent, rule.ref)).toBe(true);
		await until(conflict.id, (entry) => entry.locks?.a === "different" && entry.locks?.b === "different", "both sides told to change");
		const count = game.messages.size;
		expect(await useFeatAction(agent, rule.ref), "a second press is refused").toBe(false);
		expect(game.messages.size, "and posts no second card").toBe(count);
		await ConflictTracker.show(conflict.id);
		const card = await waitFor(() => foundry.applications.instances.get(`${SYSTEM_ID}-conflicts`)?.element
			?.querySelector(`.spycraft-strategy-card:has([data-action=pick][data-side=a][data-strategy=${previous.a}])`), { message: "last round's card" });
		expect(card.querySelector(".spycraft-strategy-card__reason")?.textContent).toBe(loc("spycraft.strategy.barred.different"));
	}, SLOW);

	it("It's All Relative halves the untrained penalty, and Soup Her Up improves the car while its Wheelman drives (p54, p83)", async () => {
		const agent = await makeActor("agent");
		const [feel, soup, pick] = await chaseFeat(agent, [
			{ id: "feel", kind: "action", key: "smokeFeel", text: "Learn the controls", time: "full", familiarize: true },
			{ id: "soup", kind: "action", key: "smokeSoup", text: "Soup her up", soupUp: true, value: 14 },
			{ id: "pick", kind: "action", key: "smokePick", text: "Pick familiar", familiarPick: true, value: 4 }
		]);
		const car = await sedan(agent);
		const untrained = () => actorRules(agent).find((rule) => rule.ref === `vehicle:${car.id}/vehicle-untrained`)?.value;
		expect(untrained()).toBe(-4);
		stage("getting the feel");
		for (let index = 0; index < 3; index++) expect(await useFeatAction(agent, feel.ref)).toBe(true);
		await waitFor(() => untrained() === -2, { message: "the penalty halved" });
		stage("souping it up");
		// Only a vehicle the Wheelman picked as familiar (p54, M76).
		expect(await useFeatAction(agent, soup.ref), "not familiar yet").toBe(false);
		// A mission-gear vehicle needs hours at the controls before it's picked (p53; M126).
		await operatedFor(car, agent);
		fillNext({ choice: car.uuid });
		expect(await useFeatAction(agent, pick.ref)).toBe(true);
		fillNext({ acceleration: 1, turning: 1, top: 2 });
		expect(await useFeatAction(agent, soup.ref)).toBe(true);
		await waitFor(() => car.system.acceleration === 4 && car.system.turning === 4 && car.system.top === 120, { message: "the improvements" });
		// Two more: only they take time, 30 minutes each (F-219, p54).
		let count = game.messages.size;
		const clock = game.time.worldTime;
		fillNext({ acceleration: 2, turning: 2, top: 2 });
		expect(await useFeatAction(agent, soup.ref)).toBe(true);
		await newMessage(count, (message) => message.content.includes(car.name) && /\b60\b/.test(message.content), "the card's 60 minutes");
		// The minutes pass on the game clock (F-156).
		await waitFor(() => game.time.worldTime === clock + 60 * 60, { message: "the clock 60 minutes on" });
		count = game.messages.size;
		fillNext({ acceleration: 1, turning: 1, top: 2 });
		expect(await useFeatAction(agent, soup.ref)).toBe(true);
		await newMessage(count, (message) => message.content.includes(car.name) && /\b60\b/.test(message.content), "taking 2 off: 60 minutes");
		await car.update({ "system.driver": "" });
		expect(car.system.acceleration, "only while the Wheelman drives").toBe(3);
		expect(car.system.top).toBe(100);
		// One statistic may take only half the improvements: a lone one is refused.
		await car.update({ "system.driver": agent.uuid });
		fillNext({ acceleration: 1, turning: 0, top: 0 });
		expect(await useFeatAction(agent, soup.ref)).toBe(false);
	}, SLOW);

	it("a Drive check for the car goes with its focus, and its card names the untrained penalty (F-046)", async () => {
		// Trained in Drive, but focused on boats, not cars: untrained with the sedan (Table 4.71).
		const agent = await makeActor("agent", { system: { skills: { drive: { bought: [4], focuses: ["Standard Watercraft"] } } } });
		const car = await sedan(agent);
		let focus = null;
		answerDialog((_dialog, element) => {
			focus = element.querySelector("select[name=focus]")?.value ?? null;
		});
		const count = game.messages.size;
		await rollSkillCheck(agent, "drive");
		const card = await waitFor(() => game.messages.contents.slice(count).find((message) => cardState(message)?.skill === "drive"), { message: "the Drive card" });
		expect(focus, "not the boat focus").not.toBe("Standard Watercraft");
		expect(card.content).toContain(`${car.name}: untrained`);
	}, SLOW);

	// F-046 (e), book check (p100, Table 4.71 p291): only the vehicle's category's focus counts; another does nothing.
	it("a focus in another vehicle category does nothing for a driver's Maneuver check (Table 4.71)", async () => {
		// Ranks count from Career Level 1 (a Level 0 agent's wait for it), so each driver takes a Soldier level.
		const driver = async (focuses) => {
			const actor = await makeActor("agent", { system: { skills: { drive: { bought: [4], focuses } } } });
			const [soldier] = await giveItems(actor, "classes", "Soldier");
			await actor.update({ "system.advancement": [{ class: soldier.id, vitality: 12, attribute: "" }] });
			await waitFor(() => actor.system.skills.drive.ranks === 4, { message: "4 ranks of Drive" });
			return actor;
		};
		const boats = await driver(["Standard Watercraft"]);
		const none = await driver([]);
		const cars = await driver(["Standard Watercraft", "Standard Ground Vehicles"]);
		for (const driver of [boats, none, cars]) await sedan(driver);
		// The roll dialog offers only the car's focus, if held, and none.
		let offered = [];
		answerDialog((_dialog, element) => {
			offered = [...element.querySelectorAll("select[name=focus] option")].map((option) => option.value);
		});
		await rollSkillCheck(boats, "drive");
		expect(offered, "the boat focus isn't offered").toEqual([""]);
		answerDialog((_dialog, element) => {
			offered = [...element.querySelectorAll("select[name=focus] option")].map((option) => option.value);
		});
		await rollSkillCheck(cars, "drive");
		expect(offered).toEqual(["Standard Ground Vehicles", ""]);
		// A check rolled with no dialog (a contest's) counts it the same: half ranks for the boat focus, as for none.
		const bonus = (actor) => previewCheck(actor, "drive", "maneuverVehicle", "dex").bonus;
		expect(bonus(boats), "the boat focus does nothing").toBe(bonus(none));
		expect(bonus(cars)).toBeGreaterThan(bonus(boats));
	}, SLOW);

	// F-046 (e): a personal vehicle is driven with Acrobatics, its focuses from Drive (Table 4.71's footnote, p291, p110).
	// Without the focus the check is untrained, at full Acrobatics ranks (p100's halving is for focus skills alone).
	it("a personal vehicle's driver without its Drive focus is untrained: full ranks, a wider error range and the table's penalty (p110)", async () => {
		const rider = async (focuses) => {
			const actor = await makeActor("agent", { system: { skills: { acrobatics: { bought: [4] }, drive: { bought: [4], focuses } } } });
			const [soldier] = await giveItems(actor, "classes", "Soldier");
			await actor.update({ "system.advancement": [{ class: soldier.id, vitality: 12, attribute: "" }] });
			await waitFor(() => actor.system.skills.acrobatics.ranks === 4, { message: "4 ranks of Acrobatics" });
			await makeActor("vehicle", {
				name: "Smoke motorcycle",
				system: { vehicleType: "personalGround", size: "S", mph: "60/120", accelerationTurning: "4/4", defenseSave: "12/+2", rangeFuel: "2/G", driver: actor.uuid }
			});
			return actor;
		};
		const focused = await rider(["Personal Ground Vehicles"]);
		const none = await rider(["Standard Ground Vehicles"]);
		const check = (actor) => previewCheck(actor, "acrobatics", "maneuverPersonalVehicle", "dex");
		await waitFor(() => actorRules(none).some((rule) => rule.ref?.endsWith("/vehicle-untrained")), { message: "the untrained rider's vehicle rules" });
		// Untrained (p94): 2 more error range.
		expect(check(none).error, "2 more error range").toBe(check(focused).error + 2);
		expect(check(none).bonus, "full ranks, less only Table 4.71's penalty").toBe(check(focused).bonus - 6);
	}, SLOW);
});
