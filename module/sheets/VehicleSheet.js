import { GEAR_TYPES, VEHICLE_TYPES } from "../config.js";
import { t, warn } from "../i18n.js";
import { hasQuality } from "../rules/gear-codes.js";
import { fuelShown } from "../rules/vehicle-damage.js";
import { driverOf, hazardsOf, launchCountermeasures, launchedThisRound, sceneWindOf, signatureOf, speedsOf, turningOf } from "../actions/vehicle-qualities.js";
import { refillBoost, toggleJamming, triggerBoost, trimVtl } from "../actions/vehicle-upgrades.js";
import { REMINDER_QUALITIES, glideMultiplier, jammingPower, vehicleSensors } from "../rules/vehicle-qualities.js";
import { upgradeMisfits } from "../rules/vehicle-upgrades.js";
import {
	accelerateVehicle, bailOut, boardVehicle, cargoOf, collideVehicle, crashVehicle, fittingsOf, headsAboard, leaveVehicle, refuelVehicle,
	repairVehicle, stopVehicle, stowCargo
} from "../actions/vehicles.js";
import { CARGO_PER_SEAT, SIGNATURE_KINDS, WIND_BANDS, WIND_HEADINGS, cargoLoad, entryFeet, fittedToVehicle, movementOf } from "../rules/vehicles.js";
import { checkDroneLink, droneLinkLines, droneLinkNow } from "../actions/drone-links.js";
import { sweepWithSensors } from "../actions/vehicle-sensors.js";
import { travelVehicle } from "../actions/vehicle-travel.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { actorSheetActions, enrichNotes } from "./actor-sheets.js";
import { EditModeMixin } from "./edit-mode.js";
import { KeepTypingMixin } from "../apps/keep-typing.js";
import { GEAR_COLUMNS } from "./gear-columns.js";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/** The pick table's columns a vehicle types in, and its Complexity, which a Hotwire check reads (p159). */
const COLUMNS = Object.freeze([...GEAR_COLUMNS.vehicle, "complexity"]
	.map((column) => (typeof column === "string" ? { key: column, number: false } : column)));

/**
 * A stat line column as the vehicle's upgrades leave it (module/data-models/vehicle.js `printed`): its Acceleration and
 * Turning Ratings, and its cruising and top MPH. Any other column as typed.
 * @param {object} system
 * @param {string} key
 * @returns {string|number}
 */
function upgradedColumn(system, key) {
	const pair = (a, b) => (Number.isFinite(a) && Number.isFinite(b) ? `${a}/${b}` : system._source[key]);
	const printed = system.printed ?? {};
	if (key === "accelerationTurning") return pair(printed.acceleration, printed.turning);
	if (key === "mph") return pair(printed.cruise, printed.top);
	return system._source[key];
}

/**
 * The Modern vehicle sheet. A vehicle on the map (p289): the pick table's columns, the actor driving
 * it and those aboard (drop them on the sheet to get them in), its cargo, its
 * speed and fuel, the Damage saves it has failed, and what vehicle damage
 * results have done to it (p292–293). Those aboard get out or bail out from
 * here, and the vehicle speeds up, stops, refuels, collides and crashes
 * (module/actions/vehicles.js). It shows its signatures and what the terrain
 * and weather do to it (Tables 4.75–4.76). Vehicle upgrades and gadget
 * Mechanisms dropped on it change its numbers (module/rules/vehicle-upgrades.js),
 * and its boost, jamming gear and VTOL trim are worked from here (p283, p294–299).
 * Locked, its build reads as text; the title bar's edit switch shows the fields. What changes in play stays live. The
 * Classic sheet (ClassicVehicleSheet.js) lays the same context out in the record sheet's boxes.
 */
export class VehicleSheet extends EditModeMixin(KeepTypingMixin(HandlebarsApplicationMixin(ActorSheetV2))) {
	static DEFAULT_OPTIONS = {
		classes: [SYSTEM_ID, "spycraft", "spycraft-actor-window", "spycraft-vehicle"],
		position: { width: 560, height: 640 },
		window: { resizable: true },
		form: { submitOnChange: true },
		actions: {
			clearDriver: VehicleSheet.#onClearDriver,
			removeOccupant: VehicleSheet.#onRemoveOccupant,
			repair: VehicleSheet.#onRepair,
			countermeasures: VehicleSheet.#onCountermeasures,
			leave: VehicleSheet.#onLeave,
			bailOut: VehicleSheet.#onBailOut,
			accelerate: VehicleSheet.#onAccelerate,
			stop: VehicleSheet.#onStop,
			refuel: VehicleSheet.#onRefuel,
			travel: VehicleSheet.#onTravel,
			checkLink: VehicleSheet.#onCheckLink,
			sensorSweep: VehicleSheet.#onSensorSweep,
			collide: VehicleSheet.#onCollide,
			crash: VehicleSheet.#onCrash,
			boost: VehicleSheet.#onBoost,
			refillBoost: VehicleSheet.#onRefillBoost,
			jamming: VehicleSheet.#onJamming,
			vtl: VehicleSheet.#onVtl,
			startChase: VehicleSheet.#onStartChase,
			viewItem: actorSheetActions.viewItem,
			removeItem: actorSheetActions.deleteItem
		}
	};

	static PARTS = {
		sheet: { template: templatePath("actor/vehicle-sheet.hbs"), scrollable: [""] }
	};

	static EDIT_MODE_HINT = "spycraft.vehicle.editMode";

	/**
	 * Open the new-conflict dialog as a chase with this vehicle on the Predator's side, alongside the fight it's in
	 * (M161 item 4). The GC moves it to the Prey's as the story has it.
	 * @this {VehicleSheet}
	 */
	static async #onStartChase() {
		const { ConflictTracker } = await import("../apps/ConflictTracker.js");
		const combat = game.combats.find((entry) => entry.started && entry.combatants.some((combatant) => combatant.actor?.uuid === this.actor.uuid));
		await ConflictTracker.startNew({ type: "chase", combat: combat?.id ?? "", sides: { a: [this.actor.uuid] } });
	}

	/**
	 * A new, empty vehicle opens unlocked: none of its columns typed, and nothing installed.
	 * @override
	 */
	_startsUnlocked() {
		const source = this.actor.system._source;
		return COLUMNS.every(({ key }) => [undefined, null, "", 0].includes(source[key]))
			&& !this.actor.items.some((item) => item.type === "upgrade" || item.type === "mechanism");
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const actor = this.actor;
		const system = actor.system;
		const driver = driverOf(actor);
		const hazards = hazardsOf(actor);
		const speeds = speedsOf(actor, hazards);
		const movement = movementOf(system.vehicleType);
		return Object.assign(context, {
			actor,
			system,
			typeOptions: Object.fromEntries(VEHICLE_TYPES.map((type) => [type, `spycraft.vehicleTypes.${type}`])),
			typeLabel: t(`spycraft.vehicleTypes.${system.vehicleType}`),
			// As typed, from the source data rather than what the model derives from it, to edit; read, the speeds and Ratings
			// as its upgrades leave them, before harm (F-067).
			// A maximum depth is a submarine's or a submersible's alone (p244, p246): read, it shows only where there is one.
			columns: COLUMNS.filter(({ key }) => key !== "maxDepth" || this.editMode || system._source.maxDepth).map(({ key, number }) => ({
				key, label: t(`spycraft.gearColumns.${key}`), value: system._source[key], number: Boolean(number), shown: upgradedColumn(system, key)
			})),
			driver: driver?.name ?? "",
			// Everyone else aboard (p291).
			occupants: system.occupants.map((uuid) => ({ uuid, name: fromUuidSync(uuid)?.name ?? t("spycraft.vehicle.gone") })),
			driverDex: driver?.system.attributes?.dex?.mod ?? null,
			state: t(`spycraft.damage.item.${system.state}`),
			// What Table 4.72's results have done, and the numbers they leave (p292–293).
			harm: Object.entries(system.harm).map(([key, value]) => ({
				key, value, label: t(`spycraft.vehicle.harmFields.${key}`), flag: typeof value === "boolean"
			})),
			harmed: Object.values(system.harm).some(Boolean),
			// Critical hits suffered since it was last repaired, and the qualities they cost it (p296; M121).
			lostQualities: (system.lostQualities ?? []).length
				? t("spycraft.vehicle.qualitiesLost", { qualities: system.lostQualities.map((code) => t(`spycraft.vehicleQualities.${code}.name`)).join(", ") }) : "",
			// Something for a repair to put right: its vehicle damage, its redundant systems, or a critical hit's mark.
			needsRepair: Object.values(system.harm).some(Boolean) || system.criticalsTaken > 0 || (system.redundantSpent ?? []).length > 0,
			harmedNow: t("spycraft.vehicle.now", {
				acceleration: system.acceleration ?? "—", turning: system.turning ?? "—",
				cruise: system.cruise ?? "—", top: system.top ?? "—", fuel: system.fuelHours == null ? "—" : fuelShown(system.fuelHours)
			}),
			// Chaff and flares, launched for the round (p294).
			countermeasures: hasQuality(system.qualityList, "CHF") ? { active: launchedThisRound(actor) } : null,
			// Getting in or out, speed and fuel (p291–293, p227).
			entryHint: t("spycraft.vehicle.entryHint", { feet: entryFeet(system.vehicleType, system.qualityList ?? []) }),
			speedNow: t("spycraft.vehicle.speedNow", { mph: system.currentMph, cruise: speeds.cruise ?? "—", top: speeds.top ?? "—" }),
			fuelNow: system.fuelHours == null ? "" : t("spycraft.vehicle.fuelNow", {
				hours: fuelShown(system.fuelHours), minutes: fuelShown(system.fuelUsed)
			}),
			isGM: game.user.isGM,
			// A drone's control link and how it stands (p294, p297).
			drone: this.#droneContext(),
			// Table 4.75's signatures, as Defense and search DC, and Table 4.76's hazards where it stands.
			signatures: SIGNATURE_KINDS[movement].map((kind) => `${t(`spycraft.vehicle.signatureKinds.${kind}`)} ${signatureOf(actor, kind, { speeds })}`).join(", "),
			hazards: {
				parts: hazards.parts.map((part) => `${t(`spycraft.vehicleHazards.parts.${part.key}`)} ${part.value >= 0 ? "+" : ""}${part.value}`).join(", "),
				modifier: hazards.modifier,
				error: hazards.error,
				impassable: hazards.impassable,
				damage: hazards.damage,
				slow: hazards.slow,
				// Race tires' Turning and snow tires' off-road column where it stands (p298–299; M146).
				tires: this.#tiresHere(hazards)
			},
			...this.#upgradesContext(),
			...this.#loadContext(),
			wind: this.#windContext(),
			// Its sensors, for the sweep that finds another vehicle by its signature (p293, p296; M121).
			sensors: vehicleSensors(system.qualityList ?? []).map((sensor) => t(sensor.power === null ? "spycraft.vehicle.sensors.unrated" : "spycraft.vehicle.sensors.rated", {
				kind: t(`spycraft.vehicle.signatureKinds.${sensor.kind}`), power: sensor.power
			})).join(", "),
			enrichedNotes: await enrichNotes(actor)
		});
	}

	/**
	 * Its seats and its cargo (p226–227; M121): who fills how many of its seats, the seats taken out for cargo or fitted
	 * into the cargo space, the items stowed in it with their weight, and what it may hold.
	 * @returns {object}
	 */
	#loadContext() {
		const system = this.actor.system;
		const seats = system.seats;
		const held = cargoOf(this.actor);
		const misfits = new Set(held.misfits);
		const taken = headsAboard(this.actor);
		const { capacity } = held;
		return {
			seatsLine: seats ? t("spycraft.vehicle.seats.line", { taken, total: seats.total, crew: seats.crew, passengers: seats.passengers }) : "",
			seatsOver: Boolean(seats) && taken > seats.total,
			// Seats taken out or fitted, typed in edit mode: no more than it prints, or its cargo capacity pays for.
			conversions: seats ? [
				{ key: "seatsRemoved", label: t("spycraft.vehicle.seats.removed"), hint: t("spycraft.vehicle.seats.removedHint"), value: system.seatsRemoved, max: system.passengers ?? 0 },
				{
					key: "cargoSeats", label: t("spycraft.vehicle.seats.fitted"), hint: t("spycraft.vehicle.seats.fittedHint"), value: system.cargoSeats,
					max: Math.floor(Math.max(0, system.cargoListed ?? 0) / CARGO_PER_SEAT)
				}
			] : [],
			cargo: {
				rows: held.items.sort((a, b) => a.sort - b.sort).map((item) => {
					const quantity = item.system.quantity ?? 1;
					const size = item.system.sizeCategory ?? "";
					return {
						id: item.id, name: quantity > 1 ? t("spycraft.vehicle.cargo.many", { name: item.name, quantity }) : item.name,
						size: size ? t(`spycraft.sizes.${size}`) : "—",
						weight: t("spycraft.vehicle.cargo.weight", { weight: cargoLoad([{ weight: item.system.carriedWeight ?? item.system.weight, quantity }]) }),
						problem: [
							...(misfits.has(item) ? [t("spycraft.vehicle.cargo.misfit")] : []),
							...(item.system.condition && item.system.condition !== "intact" ? [t(`spycraft.gear.conditions.${item.system.condition}`)] : [])
						].join(" · ")
					};
				}),
				total: capacity
					? t("spycraft.vehicle.cargo.total", { load: held.load, limit: capacity.total, hold: capacity.hold, seats: capacity.seats, removed: capacity.removed })
					: t("spycraft.vehicle.cargo.totalUnlisted", { load: held.load }),
				over: held.over
			}
		};
	}

	/**
	 * A wind-powered vehicle's wind (p297; M121): its speed as the GC gives it, how the vehicle heads against it, what
	 * that makes of its speed and Acceleration Rating, and the grade of wind the scene's weather sets. Null for any other.
	 * @returns {object|null}
	 */
	#windContext() {
		const system = this.actor.system;
		if (!hasQuality(system.qualityList ?? [], "WND")) return null;
		const power = system.windPower;
		const grade = sceneWindOf(this.actor);
		const [low, high] = WIND_BANDS[grade] ?? [];
		return {
			speed: system.wind.speed,
			heading: system.wind.heading,
			headings: Object.fromEntries(WIND_HEADINGS.map((key) => [key, `spycraft.vehicle.wind.headings.${key}`])),
			line: !power ? t("spycraft.vehicle.wind.unset")
				: !power.possible ? t("spycraft.vehicle.wind.impossible", { name: this.actor.name })
					: t("spycraft.vehicle.wind.line", { mph: power.mph, acceleration: power.acceleration }),
			bad: Boolean(power) && !power.possible,
			scene: grade ? t(Number.isFinite(high) ? "spycraft.vehicle.wind.scene" : "spycraft.vehicle.wind.sceneOpen", {
				grade: t(`spycraft.vehicleHazards.weather.wind.${grade}`), low, high
			}) : ""
		};
	}

	/**
	 * Its upgrades and Mechanisms, what they make of its qualities, where weapons could go, the boost, jamming gear and
	 * VTOL trim, and reminders for the qualities the GC runs (p283, p294–299).
	 * @returns {object}
	 */
	#upgradesContext() {
		const system = this.actor.system;
		const qualities = system.qualityList ?? [];
		const target = { vehicleType: system.vehicleType, size: system.sizeCategory, fuel: system.fuel, qualityList: system.printedQualityList ?? [] };
		// What's fitted to it; any other upgrade aboard is cargo (#loadContext).
		const installed = fittingsOf(this.actor).sort((a, b) => a.sort - b.sort);
		const vehicleUpgrades = installed.filter((item) => item.type === "upgrade" && item.system.target === "vehicle");
		const misfits = new Map(upgradeMisfits(target, vehicleUpgrades.map((item) => ({
			name: item.name, group: item.system.group, ground: item.system.ground, air: item.system.air, water: item.system.water
		}))).map((reason, index) => [vehicleUpgrades[index], reason]));
		const upgrades = installed.map((item) => {
			const vehicleUpgrade = misfits.has(item);
			const misfit = misfits.get(item) ?? "";
			const asksChoice = (item.system.rules ?? []).some((rule) => (rule.value ?? []).toString().includes("@choice"));
			return {
				id: item.id, name: item.name, choice: item.system.choice ?? "", asksChoice,
				problem: misfit ? t(`spycraft.vehicleUpgrades.misfit.${misfit}`) : (vehicleUpgrade || item.type === "mechanism" ? "" : t("spycraft.vehicleUpgrades.notVehicle"))
			};
		});
		const mounts = system.mounts ?? {};
		const power = jammingPower(qualities);
		return {
			upgrades,
			upgradedQualities: system.upgradedQualities ?? "",
			mountsText: t("spycraft.vehicleUpgrades.mounts", { spots: mounts.spots ?? 0, hardpoints: mounts.hardpoints ?? 0, hidden: mounts.hidden ?? 0, firmpoints: mounts.firmpoints ?? 0 }),
			boost: system.hasBoost ? { running: system.boost > 0, amount: system.boost, empty: system.boostEmpty } : null,
			jamming: power ? { on: system.jamming, power } : null,
			vtl: hasQuality(qualities, "VTL") ? { shift: system.vtlShift ?? 0 } : null,
			reminders: REMINDER_QUALITIES.filter((code) => hasQuality(qualities, code))
				.map((code) => (code === "UNP" ? this.#glideReminder(qualities) : null)
					?? t(`spycraft.vehicleUpgrades.reminders.${code}`, { param: qualities.find((quality) => quality.code === code).param ?? "" }))
		};
	}

	/**
	 * What its tires do where it stands (p298–299; M146): race tires' Turning Rating there, and snow tires reading the
	 * off-road column in snow. "" for neither.
	 * @param {import("../rules/vehicles.js").HazardReading} hazards
	 * @returns {string}
	 */
	#tiresHere(hazards) {
		const system = this.actor.system;
		const ground = movementOf(system.vehicleType) === "ground";
		return [
			ground && system.raceTires && Number.isFinite(system.turning) ? t("spycraft.vehicleHazards.raceTires", { turning: turningOf(this.actor, hazards) }) : "",
			ground && system.snowTires && hazards.snowTires ? t("spycraft.vehicleHazards.snowTires") : ""
		].filter(Boolean).join(" ");
	}

	/**
	 * An unpowered air vehicle's glide (p297; M145): so many feet sideways for each foot of height lost, with what its
	 * pilot's options add (Wind Rider, p195). Null for one that doesn't glide, which keeps the plain reminder.
	 * @param {{code: string}[]} qualities
	 * @returns {string|null}
	 */
	#glideReminder(qualities) {
		const vehicleType = this.actor.system.vehicleType;
		const base = glideMultiplier({ qualities, vehicleType });
		if (!base) return null;
		const driver = driverOf(this.actor);
		const multiplier = glideMultiplier({ qualities, vehicleType, bonus: driver?.system?.featEffects?.glideMultiplier ?? 0 });
		return multiplier > base
			? t("spycraft.vehicleUpgrades.reminders.glidePilot", { base, multiplier, name: driver.name })
			: t("spycraft.vehicleUpgrades.reminders.glide", { multiplier: base });
	}

	/**
	 * A drone's control link in words (p294, p297), or null for a vehicle that isn't a drone.
	 * @returns {{text: string, lost: boolean}|null}
	 */
	#droneContext() {
		const now = droneLinkNow(this.actor);
		if (!now) return null;
		return { text: droneLinkLines(this.actor, now).join(" "), lost: now.status === "outOfRange" || now.status === "jammed" };
	}

	/**
	 * Vehicle upgrades and gadget Mechanisms are fitted to the vehicle (p283, p298); any other gear dropped on it is
	 * stowed as cargo, if it's smaller than the vehicle and the vehicle can hold its weight (p226–227; M121). Nothing
	 * else goes on a vehicle.
	 * @override
	 */
	async _onDropItem(event, item) {
		if (!GEAR_TYPES.includes(item?.type)) {
			warn("spycraft.vehicleUpgrades.dropRefused", { name: item?.name ?? "" });
			return null;
		}
		// Fitted, or already aboard and only moved in the list.
		if (fittedToVehicle(item) || item.parent === this.actor) return super._onDropItem(event, item);
		return this.isEditable ? stowCargo(this.actor, item) : null;
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		// An upgrade's choice (a camouflage terrain, a weatherproofed hazard) is its own item's field.
		for (const input of this.element.querySelectorAll("input[data-item-choice]")) {
			input.addEventListener("change", (event) => {
				event.stopPropagation();
				this.actor.items.get(input.dataset.itemChoice)?.update({ "system.choice": input.value });
			});
		}
	}

	/**
	 * Dropping an actor on the sheet gets it in (p291): the driver, or once there is one, an occupant. In a fight it
	 * takes a move action.
	 * @override
	 */
	async _onDropActor(event, actor) {
		if (!this.isEditable || actor.uuid === this.actor.uuid) return null;
		return (await boardVehicle(this.actor, actor)) ? actor : null;
	}

	/**
	 * The character a button names: the driver's, or an occupant's.
	 * @param {HTMLElement} target
	 * @returns {Actor|null}
	 */
	#aboardFrom(target) {
		return fromUuidSync(target.closest("[data-uuid]")?.dataset.uuid ?? "") ?? null;
	}

	/** Get out (p291). */
	static async #onLeave(_event, target) {
		const actor = this.#aboardFrom(target);
		if (actor) await leaveVehicle(this.actor, actor);
	}

	/** Bail out: a Reflex save at DC 15 (p291). */
	static async #onBailOut(_event, target) {
		const actor = this.#aboardFrom(target);
		if (actor) await bailOut(this.actor, actor);
	}

	/** Speed up a round's worth (Table 4.74, p293). */
	static async #onAccelerate() {
		await accelerateVehicle(this.actor);
	}

	static async #onStop() {
		await stopVehicle(this.actor);
	}

	static async #onRefuel() {
		await refuelVehicle(this.actor);
	}

	/** Travel for a while at a speed: the clock moves on and the fuel burns (p227). */
	static async #onTravel() {
		await travelVehicle(this.actor);
	}

	/** Check a drone's control link (p294, p297). */
	static async #onCheckLink() {
		await checkDroneLink(this.actor);
	}

	/** Run into the targeted tokens (p336). */
	static async #onCollide() {
		await collideVehicle(this.actor);
	}

	/** Crash, as into something immovable (p367): the GC's call. */
	static async #onCrash() {
		if (game.user.isGM) await crashVehicle(this.actor);
	}

	static async #onRemoveOccupant(_event, target) {
		await this.actor.update({ "system.occupants": this.actor.system.occupants.filter((uuid) => uuid !== target.dataset.uuid) });
	}

	static async #onClearDriver() {
		await this.actor.update({ "system.driver": "" });
	}

	/** Launch chaff and flares (p294). */
	static async #onCountermeasures() {
		await launchCountermeasures(this.actor);
	}

	/**
	 * Repaired, as a broken vehicle is (p292–293): its vehicle damage is gone, its redundant systems are whole again, and
	 * the qualities critical hits cost it are back (p296).
	 */
	static async #onRepair() {
		await repairVehicle(this.actor);
	}

	/** Look for another vehicle with its sensors (p293, p296). */
	static async #onSensorSweep() {
		await sweepWithSensors(this.actor);
	}

	/** Trigger the acceleration boost (p298). */
	static async #onBoost() {
		await triggerBoost(this.actor);
	}

	static async #onRefillBoost() {
		await refillBoost(this.actor);
	}

	/** Switch the jamming gear on or off (p296). */
	static async #onJamming() {
		await toggleJamming(this.actor);
	}

	/** Trade Acceleration for Turning or back (p297). */
	static async #onVtl() {
		await trimVtl(this.actor);
	}
}
