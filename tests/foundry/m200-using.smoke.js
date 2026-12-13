/**
 * M200: what each side of a new conflict uses, asked where the sides don't say: a chase's vehicle and driver, a vehicle
 * with no sheet, a hack's computer, an infiltrator's cover identity and the organization; nothing when it's clear, and
 * closing it starts nothing. Also the chase's fuel line, only where a vehicle burns any.
 */
import { conflictAction, getConflict } from "../../module/actions/conflict.js";
import { chaseInputs } from "../../module/actions/conflict/actions-endings.js";
import { conflictKind } from "../../module/actions/conflict/kinds.js";
import { sideFacts } from "../../module/actions/conflict/reading.js";
import { queued, save } from "../../module/actions/conflict/run.js";
import { ConflictTracker } from "../../module/apps/ConflictTracker.js";
import { askUsing } from "../../module/apps/conflict-using.js";
import { answerDialog, describe, dialogLog, expect, it, makeActor, stage } from "./harness.js";
import { SLOW, change, fill, loc, named, setSides, setting } from "./helpers.js";

/** Answer the new-conflict dialog: its type, name and sides by name. */
function newConflict(type, name, roles) {
	answerDialog((_dialog, element) => {
		change(element.querySelector("[name=type]"), type);
		fill(element, { name });
		setSides(element, roles);
	});
}

const field = (element, name) => element.querySelector(`[name="${name}"]`);
const shown = (element, name) => field(element, name)?.closest(".form-group").checkVisibility() ?? false;
const fuelSaid = (id) => conflictKind("chase").infoLines(getConflict(id)).map((line) => line.text ?? line).filter((line) => /fuel/i.test(line));
const CAR = { vehicleType: "standardGround", size: "M", mph: "50/100", accelerationTurning: "3/4", defenseSave: "10/+5", rangeFuel: "5/G" };

describe("m200-using", () => {
	it("a chase asks for the vehicles and drivers, and says the fuel only where some burns", async () => {
		const hunter = await makeActor("agent", { name: "M200 hunter" });
		const quarry = await makeActor("agent", { name: "M200 quarry" });
		const car = await makeActor("vehicle", { name: "M200 car", system: CAR });

		stage("a vehicle picked, its driver asked for, and one with no sheet");
		newConflict("chase", "M200 chase", { [hunter.name]: "predator", [quarry.name]: "prey" });
		answerDialog((_dialog, element) => {
			expect(field(element, "a.vehicle").value, "on foot at first").toBe("foot");
			expect(shown(element, "a.driver"), "no driver on foot").toBe(false);
			change(field(element, "a.vehicle"), car.uuid);
			expect(shown(element, "a.driver"), "the driver").toBe(true);
			expect(field(element, "a.driver").value, "the side's own character").toBe(hunter.uuid);
			expect([...field(element, "b.vehicle").options].find((option) => option.value === car.uuid).disabled, "closed to the Prey").toBe(true);
			change(field(element, "b.vehicle"), "unlisted");
			expect(shown(element, "b.acceleration"), "its Ratings").toBe(true);
			fill(element, { "b.chaseClass": "personalGround", "b.acceleration": 5, "b.turning": 6, "b.top": 140 });
		});
		await ConflictTracker.startNew();
		const conflict = await named("M200 chase");
		expect(conflict.sides.a.vehicles).toEqual([car.uuid]);
		expect(conflict.sides.a.roller).toBe(hunter.uuid);
		expect(car.system.driver, "at the wheel").toBe(hunter.uuid);
		expect(conflict.sides.a.stats.acceleration).toBe(3);
		await conflictAction("refreshSides", { id: conflict.id });
		const { b } = getConflict(conflict.id).sides;
		expect([b.stats.chaseClass, b.stats.mode, b.stats.acceleration, b.stats.turning, b.stats.top], "the one with no sheet").toEqual(["personalGround", "personal", 5, 6, 140]);
		expect(fuelSaid(conflict.id)).toEqual([loc("spycraft.conflict.info.fuel", { minutes: 0 })]);

		stage("it starts on what they drive; on foot, no fuel");
		newConflict("chase", "M200 foot", { [quarry.name]: "predator", [hunter.name]: "prey" });
		answerDialog((_dialog, element) => {
			expect(field(element, "b.vehicle").value, "what they drive").toBe(car.uuid);
			expect(shown(element, "b.driver"), "they drive it already").toBe(false);
			change(field(element, "b.vehicle"), "foot");
		});
		await ConflictTracker.startNew();
		expect(fuelSaid((await named("M200 foot")).id), "no fuel on foot").toEqual([]);

		stage("closing it starts nothing");
		newConflict("chase", "M200 closed", { [hunter.name]: "predator", [quarry.name]: "prey" });
		answerDialog(async (dialog, element) => {
			await dialog.close({ animate: false });
			element.replaceChildren();
		});
		expect(await ConflictTracker.startNew()).toBe(null);
		expect(Object.values(setting("conflicts")).some((entry) => entry.name === "M200 closed")).toBe(false);
	}, SLOW);

	it("a parked vehicle on a side is given a driver, and a manhunt's chase is asked the same", async () => {
		const hunter = await makeActor("agent", { name: "M200 parker" });
		const quarry = await makeActor("agent", { name: "M200 runner" });
		const car = await makeActor("vehicle", { name: "M200 parked", system: CAR });
		newConflict("chase", "M200 parked chase", { [hunter.name]: "predator", [car.name]: "predator", [quarry.name]: "prey" });
		answerDialog((_dialog, element) => {
			expect(field(element, "a.vehicle"), "the vehicle is clear").toBe(null);
			expect(field(element, "a.drivers.0").value).toBe(hunter.uuid);
		});
		await ConflictTracker.startNew();
		expect((await named("M200 parked chase")).sides.a.drivers).toEqual([hunter.uuid]);

		const { id } = await game.system.api.startConflict({ type: "manhunt", name: "M200 hunt", sides: { a: { actors: [hunter.uuid] }, b: { actors: [quarry.uuid] } } });
		// In the conflicts' queue, as a handler would.
		await queued(async () => {
			const hunt = getConflict(id);
			Object.assign(hunt, { step: "outside", applied: { choices: { chase: 1 }, lead: { from: 5, to: 5 } } });
			await save(hunt);
		});
		answerDialog((_dialog, element) => expect(field(element, "a.vehicle").value, "what they drive").toBe(car.uuid));
		const using = await askUsing("chase", { sides: chaseInputs(getConflict(id)) });
		const answer = await conflictAction("startChase", { id, using: using.sides });
		expect(answer?.warning, "the chase started").toBe(undefined);
		expect(getConflict(answer.id).sides.a.vehicles).toEqual([car.uuid]);
		expect(getConflict(answer.id).sides.a.roller).toBe(hunter.uuid);
	}, SLOW);

	it("a vehicle driven by someone off the side asks who drives, the side's own first (F-044)", async () => {
		const hunter = await makeActor("agent", { name: "M200 hitman" });
		const quarry = await makeActor("agent", { name: "M200 prey" });
		const stranger = await makeActor("agent", { name: "M200 stranger" });
		const car = await makeActor("vehicle", { name: "M200 sedan", system: { ...CAR, driver: stranger.uuid } });
		const bike = await makeActor("vehicle", { name: "M200 bike", system: { ...CAR, driver: stranger.uuid } });

		stage("a vehicle on the side, its driver off it");
		newConflict("chase", "M200 outsider chase", { [hunter.name]: "predator", [car.name]: "predator", [quarry.name]: "prey" });
		answerDialog((_dialog, element) => {
			const drivers = field(element, "a.drivers.0");
			expect(drivers, "asked who drives").toBeTruthy();
			expect(drivers.value, "the side's own character").toBe(hunter.uuid);
			expect([...drivers.options].map((option) => option.value), "the stranger still a choice").toContain(stranger.uuid);
			change(field(element, "b.vehicle"), "foot");
		});
		await ConflictTracker.startNew();
		const conflict = await named("M200 outsider chase");
		expect(conflict.sides.a.drivers).toEqual([hunter.uuid]);
		expect(conflict.sides.a.actors, "the stranger didn't join").not.toContain(stranger.uuid);
		expect(conflict.sides.a.roller, "the GC's character rolls").toBe(hunter.uuid);
		expect(car.system.driver, "at the wheel").toBe(hunter.uuid);

		stage("a vehicle picked, its driver off the side");
		newConflict("chase", "M200 outsider pick", { [quarry.name]: "predator", [hunter.name]: "prey" });
		answerDialog((_dialog, element) => {
			change(field(element, "a.vehicle"), bike.uuid);
			expect(shown(element, "a.driver"), "the driver asked").toBe(true);
			expect(field(element, "a.driver").value, "the side's own character").toBe(quarry.uuid);
			expect([...field(element, "a.driver").options].map((option) => option.value), "the stranger still a choice").toContain(stranger.uuid);
			change(field(element, "b.vehicle"), "foot");
		});
		await ConflictTracker.startNew();
		expect((await named("M200 outsider pick")).sides.a.actors).not.toContain(stranger.uuid);
		expect(bike.system.driver).toBe(quarry.uuid);
	}, SLOW);

	it("a hack asks which computer and keeps to it, and one that's clear asks nothing", async () => {
		const pc = (name, power) => ({ name, type: "gear", system: { category: "E", caliber: 1, powerRating: String(power) } });
		const hacker = await makeActor("agent", { name: "M200 hacker" });
		const admin = await makeActor("agent", { name: "M200 admin" });
		await hacker.createEmbeddedDocuments("Item", [pc("Computer, laptop", 2), pc("Computer, desktop", 6)]);
		await admin.createEmbeddedDocuments("Item", [pc("Computer, desktop", 4)]);
		const slow = hacker.items.getName("Computer, laptop");
		const fast = hacker.items.getName("Computer, desktop");
		expect(slow.system.computer, "a computer").toBeTruthy();
		newConflict("hacking", "M200 hack", { [hacker.name]: "predator", [admin.name]: "prey" });
		answerDialog((_dialog, element) => {
			expect(field(element, "b.computer"), "the Prey's is clear").toBe(null);
			expect(field(element, "a.computer").value, "the best first").toBe(fast.uuid);
			change(field(element, "a.computer"), slow.uuid);
		});
		await ConflictTracker.startNew();
		const conflict = await named("M200 hack");
		expect([conflict.sides.a.computer, conflict.sides.a.stats.computer]).toEqual([slow.uuid, 2]);
		await slow.update({ "system.powerRating": "3" });
		await conflictAction("refreshSides", { id: conflict.id });
		expect(getConflict(conflict.id).sides.a.stats.computer, "still the chosen one, as it is now").toBe(3);

		stage("both clear");
		await fast.delete();
		const before = dialogLog.length;
		newConflict("hacking", "M200 clear", { [hacker.name]: "predator", [admin.name]: "prey" });
		await ConflictTracker.startNew();
		await named("M200 clear");
		expect(dialogLog.length - before, "one dialog").toBe(1);

		stage("one with no item");
		await slow.delete();
		newConflict("hacking", "M200 borrowed", { [hacker.name]: "predator", [admin.name]: "prey" });
		answerDialog((_dialog, element) => {
			change(field(element, "a.computer"), "other");
			expect(shown(element, "a.power"), "its Power Rating").toBe(true);
			fill(element, { "a.power": 5 });
		});
		await ConflictTracker.startNew();
		const borrowed = await named("M200 borrowed");
		await conflictAction("refreshSides", { id: borrowed.id });
		expect(getConflict(borrowed.id).sides.a.stats.computer).toBe(5);
	}, SLOW);

	it("an infiltration asks for the cover identity and the organization", async () => {
		const cover = (power) => ({ name: `Cover identity ${power}`, type: "gear", system: { powerRating: String(power) } });
		const spy = await makeActor("agent", { name: "M200 spy" });
		await spy.createEmbeddedDocuments("Item", [cover(5), cover(2)]);
		const guard = await makeActor("npc", { name: "M200 guard" });
		const org = await makeActor("organization", { name: "M200 firm" });
		newConflict("infiltration", "M200 inside", { [spy.name]: "predator", [guard.name]: "prey" });
		answerDialog((_dialog, element) => {
			expect(field(element, "a.cover").value, "the best first").toBe(spy.items.getName("Cover identity 5").uuid);
			change(field(element, "a.cover"), spy.items.getName("Cover identity 2").uuid);
			change(field(element, "b.organization"), org.uuid);
		});
		await ConflictTracker.startNew();
		const conflict = await named("M200 inside");
		expect(conflict.sides.b.organization).toBe(org.uuid);
		expect(sideFacts(getConflict(conflict.id), "a").stats.coverIdentity, "the cover gone in under").toBe(2);
	}, SLOW);
});
