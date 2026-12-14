import { formDialog } from "../actions/check.js";
import { coverItemsOf } from "../actions/conflict/changes.js";
import { workingComputers } from "../actions/electronics.js";
import { organizationOf } from "../actions/membership.js";
import { documentOf } from "../actions/vehicle-feats.js";
import { vehicleAboard } from "../actions/vehicle-qualities.js";
import { seatDriver } from "../actions/vehicles.js";
import { keyOptions, t } from "../i18n.js";
import { cantGoOn } from "../rules/chase-fleet.js";
import { ON_FOOT, OTHER_COMPUTER, UNLISTED, USING_NONE, firstDriver, firstVehicle, usingQuestions, withUsing } from "../rules/conflict-using.js";
import { CHASE_DISTANCE } from "../rules/conflicts.js";
import { hasQuality } from "../rules/gear-codes.js";

/** Table 6.2's rows a vehicle with no sheet may be. */
const VEHICLE_CLASSES = Object.freeze(Object.keys(CHASE_DISTANCE).filter((key) => key !== "foot"));

/**
 * @param {string} uuid
 * @returns {string} The name of whoever or whatever it is.
 */
const nameOf = (uuid) => documentOf(uuid)?.name ?? "?";

/**
 * @param {Actor} vehicle
 * @returns {{uuid: string, name: string, driver: string, occupants: string[]}}
 */
const vehicleFacts = (vehicle) => ({
	uuid: vehicle.uuid, name: vehicle.name, driver: vehicle.system.driver ?? "", occupants: vehicle.system.occupants ?? [],
	// A drone (DRN, p291) is flown, not ridden (F-046).
	drone: hasQuality(vehicle.system.qualityList ?? [], "DRN")
});

/**
 * A side's facts, for what there is to ask of it (usingQuestions).
 * @param {string} key
 * @param {"predator"|"prey"} role
 * @param {{actors?: string[], roller?: string, label?: string}} input
 * @returns {object}
 */
function groupFacts(key, role, input) {
	const actors = (input.actors ?? []).map(documentOf).filter(Boolean);
	const characters = actors.filter((actor) => actor.system?.isCharacter);
	const roller = documentOf(input.roller) ?? characters[0] ?? null;
	const computers = characters.flatMap((actor) => workingComputers(actor)
		.map((item) => ({ uuid: item.uuid, name: item.name, power: item.system.powerValue ?? 0, owner: actor.name, roller: actor === roller })));
	return {
		key, role,
		label: input.label?.trim() || actors.map((actor) => actor.name).join(", "),
		characters: characters.map((actor) => ({ uuid: actor.uuid, name: actor.name })),
		vehicles: actors.filter((actor) => actor.type === "vehicle").map(vehicleFacts),
		// The roller's first, best first: the one a hack uses unasked.
		computers: computers.sort((a, b) => Number(b.roller) - Number(a.roller) || b.power - a.power),
		covers: coverItemsOf({ actors: characters.map((actor) => actor.uuid) }).sort((a, b) => b.rating - a.rating),
		organization: (actors.find((actor) => actor.type === "organization") ?? organizationOf(roller))?.uuid ?? ""
	};
}

/**
 * The vehicles on the scene and in the world that can go, the scene's first, none already on a side.
 * @param {Set<string>} listed
 * @returns {object[]}
 */
function freeVehicles(listed) {
	const found = new Map();
	for (const actor of [...[...(canvas?.scene?.tokens ?? [])].map((token) => token.actor), ...game.actors]) {
		if (actor?.type !== "vehicle" || found.has(actor.uuid) || listed.has(actor.uuid)) continue;
		if (cantGoOn({ vehicle: true, state: actor.system.state, immobilized: Boolean(actor.system.immobilized) })) continue;
		found.set(actor.uuid, vehicleFacts(actor));
	}
	return [...found.values()];
}

/**
 * The dialog's rows for one side.
 * @param {object} question usingQuestions'.
 * @param {object} group groupFacts'.
 * @param {object} choices
 * @param {object[]} choices.vehicles freeVehicles'.
 * @param {Set<string>} choices.taken The vehicles earlier sides start on; added to.
 * @param {Actor[]} choices.organizations
 * @returns {object[]}
 */
function rowsFor(question, group, { vehicles, taken, organizations }) {
	const rows = [];
	const row = (name, options, value, label = t(`spycraft.conflict.using.${name}`)) => rows.push({
		name: `${group.key}.${name}`, id: `${group.key}-${name.replace(/\./g, "-")}`, label, options, value
	});
	const people = [...group.characters.map(({ uuid, name }) => ({ value: uuid, label: name })), { value: "", label: t("spycraft.conflict.using.noDriver") }];
	for (const ask of question.asks) {
		if (ask === "vehicle") {
			const first = firstVehicle(vehicles, group.characters, taken);
			if (first !== ON_FOOT) taken.add(first);
			row("vehicle", [
				{ value: ON_FOOT, label: t("spycraft.conflict.using.onFoot") },
				...vehicles.map(({ uuid, name, driver }) => ({
					value: uuid, label: driver ? t("spycraft.conflict.using.drivenBy", { name, driver: nameOf(driver) }) : name
				})),
				{ value: UNLISTED, label: t("spycraft.conflict.using.unlisted") }
			], first);
			// These show for the vehicle picked (wireUsing).
			row("driver", people, "");
			row("chaseClass", keyOptions(VEHICLE_CLASSES, "spycraft.conflict.chaseClasses"), "standardGround");
			for (const stat of ["acceleration", "turning", "top"]) row(stat, null, "", t(`spycraft.conflict.fields.${stat}`));
		} else if (ask === "driver") {
			const busy = new Set(group.vehicles.map(({ driver }) => driver).filter(Boolean));
			for (const vehicle of question.drivers) {
				const first = firstDriver(vehicle, group.characters, busy);
				busy.add(first);
				// Someone off the side at its wheel stays a choice, after the side's own (F-044).
				const outsider = vehicle.driver && !group.characters.some(({ uuid }) => uuid === vehicle.driver)
					? [{ value: vehicle.driver, label: t("spycraft.conflict.using.offSide", { name: nameOf(vehicle.driver) }) }] : [];
				const options = [...people.slice(0, -1), ...outsider, people.at(-1)];
				row(`drivers.${group.vehicles.indexOf(vehicle)}`, options, first, t("spycraft.conflict.using.driverOf", { name: vehicle.name }));
			}
		} else if (ask === "computer") {
			row("computer", [
				...group.computers.map(({ uuid, name, power, owner }) => ({ value: uuid, label: t("spycraft.conflict.using.computerOption", { name, power, owner }) })),
				{ value: OTHER_COMPUTER, label: t("spycraft.conflict.using.otherComputer") },
				// With none to choose from, one they get hold of later is still read.
				{ value: group.computers.length ? USING_NONE : "", label: t("spycraft.conflict.noComputer") }
			], group.computers[0]?.uuid ?? "");
			row("power", null, "");
		} else if (ask === "cover") {
			row("cover", group.covers.map(({ id, rating, owner }) => ({
				value: id, label: t("spycraft.conflict.using.coverOption", { name: nameOf(id), power: rating, owner: nameOf(owner) })
			})), group.covers[0].id);
		} else if (ask === "organization") {
			row("organization", [{ value: "", label: t("spycraft.conflict.using.noOrganization") }, ...organizations.map(({ uuid, name }) => ({ value: uuid, label: name }))], "");
		}
	}
	return rows;
}

/**
 * Wire the dialog: a vehicle picked by one side is closed to the others, its driver is asked for when no one of the
 * side drives it, and a vehicle with no sheet or a computer with no item shows its Ratings.
 * @param {HTMLElement} root
 * @param {object[]} groups
 * @param {object[]} vehicles
 * @param {{setPosition?: Function}} dialog
 */
function wireUsing(root, groups, vehicles, dialog) {
	const field = (key, name) => root.querySelector(`[name="${key}.${name}"]`);
	const show = (key, name, on) => {
		const line = field(key, name)?.closest(".form-group");
		if (line) line.hidden = !on;
	};
	const pickers = groups.map(({ key }) => field(key, "vehicle")).filter(Boolean);
	const pickedBy = (group) => vehicles.find(({ uuid }) => uuid === field(group.key, "vehicle")?.value);
	const drives = (group, vehicle) => group.characters.some(({ uuid }) => uuid === vehicle.driver);
	const seat = (group) => {
		const select = field(group.key, "driver");
		const vehicle = pickedBy(group);
		select?.querySelector("[data-outsider]")?.remove();
		if (!select || !vehicle) return;
		// Someone not on the side at its wheel: they may stay there, or hand it over.
		if (vehicle.driver && !drives(group, vehicle)) {
			const option = new Option(t("spycraft.conflict.using.offSide", { name: nameOf(vehicle.driver) }), vehicle.driver);
			option.dataset.outsider = "";
			// After the side's own, who come first (F-044); before "No one".
			select.insertBefore(option, select.querySelector("option[value='']"));
		}
		select.value = firstDriver(vehicle, group.characters);
	};
	const update = () => {
		for (const picker of pickers) {
			const others = pickers.filter((entry) => entry !== picker).map((entry) => entry.value);
			for (const option of picker.options) option.disabled = ![ON_FOOT, UNLISTED].includes(option.value) && others.includes(option.value);
		}
		for (const group of groups) {
			const vehicle = pickedBy(group);
			const unlisted = field(group.key, "vehicle")?.value === UNLISTED;
			show(group.key, "driver", Boolean(vehicle) && !drives(group, vehicle) && group.characters.length > 0);
			for (const name of ["chaseClass", "acceleration", "turning", "top"]) show(group.key, name, unlisted);
			show(group.key, "power", field(group.key, "computer")?.value === OTHER_COMPUTER);
		}
		dialog.setPosition?.({ height: "auto" });
	};
	for (const group of groups) {
		field(group.key, "vehicle")?.addEventListener("change", () => {
			seat(group);
			update();
		});
		field(group.key, "computer")?.addEventListener("change", update);
		seat(group);
	}
	update();
}

/**
 * Put those said to drive at the wheel.
 * @param {object} group groupFacts'.
 * @param {object} answer The form's fields for the side.
 * @param {object[]} vehicles freeVehicles'.
 * @param {Map<Actor, object>} before Each vehicle touched, with its seats as they were, added to here.
 */
async function seatDrivers(group, answer, vehicles, before) {
	const seats = Object.entries(answer.drivers ?? {}).map(([index, driver]) => [group.vehicles[Number(index)]?.uuid, driver]);
	// Only a vehicle whose driver was asked for: one a member already drives keeps them.
	const picked = vehicles.find(({ uuid }) => uuid === answer.vehicle);
	if (picked && !group.characters.some(({ uuid }) => uuid === picked.driver)) seats.push([picked.uuid, answer.driver]);
	const keep = (vehicle) => {
		if (vehicle && !before.has(vehicle)) before.set(vehicle, { "system.driver": vehicle.system.driver, "system.occupants": [...vehicle.system.occupants] });
	};
	for (const [vehicleUuid, driverUuid] of seats) {
		const vehicle = documentOf(vehicleUuid);
		const driver = documentOf(driverUuid);
		if (!vehicle || !driver) continue;
		// The vehicle, and the one the driver leaves.
		keep(vehicle);
		keep(vehicleAboard(driver)?.vehicle);
		await seatDriver(vehicle, driver);
	}
}

/**
 * Ask the GC what the sides of a new conflict use, where they don't say (M200), and put those they said at the wheel.
 * Asks nothing when it's all clear.
 * @param {string} type
 * @param {{sides: {a: object, b: object}, hunters?: object[]}} input As startConflict's.
 * @param {{access?: string}} [setup] The type's setup from the new-conflict dialog.
 * @returns {Promise<{sides: {a: object, b: object}, hunters: object[], unseat: () => Promise<void>}|null>} The sides with
 *   what they use, and what puts the drivers back where they were, for a conflict that then doesn't start; null when the
 *   GC closed the dialog.
 */
export async function askUsing(type, { sides, hunters = [] }, setup = {}) {
	const groups = [
		groupFacts("a", "predator", sides.a),
		...hunters.map((input, index) => (input.actors?.length ? groupFacts(`h${index}`, "predator", input) : null)).filter(Boolean),
		groupFacts("b", "prey", sides.b)
	];
	const organizations = game.actors.filter((actor) => actor.type === "organization");
	const questions = usingQuestions(type, groups, { access: setup.access, organizations });
	if (!questions.length) return { sides, hunters, unseat: async () => {} };
	const vehicles = type === "chase" ? freeVehicles(new Set(groups.flatMap((group) => group.vehicles.map(({ uuid }) => uuid)))) : [];
	const taken = new Set();
	const asked = questions.map((question) => groups.find(({ key }) => key === question.key));
	const form = await formDialog("conflict-using", {
		intro: t(`spycraft.conflict.using.intro.${type}`),
		groups: questions.map((question, index) => {
			const group = asked[index];
			const role = t(`spycraft.conflict.roles.${group.role}`);
			return {
				legend: group.label ? t("spycraft.conflict.using.side", { name: group.label, role }) : role,
				rows: rowsFor(question, group, { vehicles, taken, organizations })
			};
		})
	}, t("spycraft.conflict.using.title", { type: t(`spycraft.conflict.types.${type}`) }), {
		label: t("spycraft.conflict.start"), icon: "fa-solid fa-chess-knight", okIcon: "fa-solid fa-flag", width: 520,
		render: (_event, dialog) => wireUsing(dialog.element, asked, vehicles, dialog)
	});
	if (!form) return null;
	const answers = foundry.utils.expandObject(form);
	// Seated now, as the start reads each vehicle's driver (buildSide); put back if the start is refused.
	const before = new Map();
	for (const group of asked) await seatDrivers(group, answers[group.key] ?? {}, vehicles, before);
	return {
		sides: { a: withUsing(sides.a, answers.a), b: withUsing(sides.b, answers.b) },
		hunters: hunters.map((input, index) => withUsing(input, answers[`h${index}`])),
		unseat: async () => {
			for (const [vehicle, seats] of before) if (vehicle.isOwner) await vehicle.update(seats);
		}
	};
}
