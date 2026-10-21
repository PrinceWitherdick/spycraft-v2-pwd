import { VEHICLE_TYPES } from "../config.js";
import { t } from "../i18n.js";
import { hasQuality } from "../rules/gear-codes.js";
import { fuelShown, harmOf } from "../rules/vehicle-damage.js";
import { hazardsOf, launchCountermeasures, launchedThisRound, signatureOf, speedsOf } from "../actions/vehicle-qualities.js";
import {
	accelerateVehicle, bailOut, boardVehicle, collideVehicle, crashVehicle, leaveVehicle, refuelVehicle, stopVehicle
} from "../actions/vehicles.js";
import { SIGNATURE_KINDS, entryFeet, movementOf } from "../rules/vehicles.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { enrichNotes } from "./actor-sheets.js";
import { GEAR_COLUMNS } from "./gear-columns.js";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/**
 * A vehicle on the map (p289): the pick table's columns, the actor driving
 * it and those aboard (drop them on the sheet to get them in), its cargo, its
 * speed and fuel, the Damage saves it has failed, and what vehicle damage
 * results have done to it (p292–293). Those aboard get out or bail out from
 * here, and the vehicle speeds up, stops, refuels, collides and crashes
 * (module/actions/vehicles.js). It shows its signatures and what the terrain
 * and weather do to it (Tables 4.75–4.76).
 */
export class VehicleSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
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
			collide: VehicleSheet.#onCollide,
			crash: VehicleSheet.#onCrash
		}
	};

	static PARTS = {
		sheet: { template: templatePath("actor/vehicle-sheet.hbs"), scrollable: [""] }
	};

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const actor = this.actor;
		const system = actor.system;
		const driver = system.driver ? fromUuidSync(system.driver) : null;
		const hazards = hazardsOf(actor);
		const speeds = speedsOf(actor, hazards);
		const movement = movementOf(system.vehicleType);
		return Object.assign(context, {
			actor,
			system,
			typeOptions: Object.fromEntries(VEHICLE_TYPES.map((type) => [type, `spycraft.vehicleTypes.${type}`])),
			// The pick table's columns, and its Complexity, which a Hotwire check reads (p159).
			columns: [...GEAR_COLUMNS.vehicle, "complexity"].map((column) => {
				const key = typeof column === "string" ? column : column.key;
				return { key, label: t(`spycraft.gearColumns.${key}`), value: system[key], number: typeof column !== "string" && column.number };
			}),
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
			harmedNow: t("spycraft.vehicle.now", {
				acceleration: system.acceleration ?? "—", turning: system.turning ?? "—",
				cruise: system.cruise ?? "—", top: system.top ?? "—", fuel: system.fuelHours == null ? "—" : fuelShown(system.fuelHours)
			}),
			// Chaff and flares, launched for the round (p294).
			countermeasures: hasQuality(system.qualityList, "CHF") ? { active: launchedThisRound(actor) } : null,
			// Getting in or out, speed and fuel (p291–293, p227).
			entryHint: t("spycraft.vehicle.entryHint", { feet: entryFeet(system.vehicleType, system.qualityList ?? []) }),
			speedNow: t("spycraft.vehicle.speedNow", { mph: system.mph, cruise: speeds.cruise ?? "—", top: speeds.top ?? "—" }),
			fuelNow: system.fuelHours == null ? "" : t("spycraft.vehicle.fuelNow", {
				hours: fuelShown(system.fuelHours), minutes: system.fuelUsed
			}),
			isGM: game.user.isGM,
			// Table 4.75's signatures, as Defense and search DC, and Table 4.76's hazards where it stands.
			signatures: SIGNATURE_KINDS[movement].map((kind) => `${t(`spycraft.vehicle.signatureKinds.${kind}`)} ${signatureOf(actor, kind, { speeds })}`).join(", "),
			hazards: {
				parts: hazards.parts.map((part) => `${t(`spycraft.vehicleHazards.parts.${part.key}`)} ${part.value >= 0 ? "+" : ""}${part.value}`).join(", "),
				modifier: hazards.modifier,
				error: hazards.error,
				impassable: hazards.impassable,
				damage: hazards.damage,
				slow: hazards.slow
			},
			enrichedNotes: await enrichNotes(actor)
		});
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

	/** Repaired, as a broken vehicle is (p292–293): its vehicle damage is gone. */
	static async #onRepair() {
		await this.actor.update({ "system.harm": harmOf() });
	}
}
