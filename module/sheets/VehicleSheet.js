import { VEHICLE_TYPES } from "../config.js";
import { t } from "../i18n.js";
import { hasQuality } from "../rules/gear-codes.js";
import { harmOf } from "../rules/vehicle-damage.js";
import { launchCountermeasures, launchedThisRound } from "../actions/vehicle-qualities.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { enrichNotes } from "./actor-sheets.js";
import { GEAR_COLUMNS } from "./gear-columns.js";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/**
 * A vehicle on the map (p289): the pick table's columns, the actor driving
 * it and those aboard (drop them on the sheet), its cargo, whether it's moving, the Damage saves it has
 * failed, and what vehicle damage results have done to it (p292–293).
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
			countermeasures: VehicleSheet.#onCountermeasures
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
		return Object.assign(context, {
			actor,
			system,
			typeOptions: Object.fromEntries(VEHICLE_TYPES.map((type) => [type, `spycraft.vehicleTypes.${type}`])),
			columns: GEAR_COLUMNS.vehicle.map((column) => {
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
				cruise: system.cruise ?? "—", top: system.top ?? "—", fuel: system.fuelHours ?? "—"
			}),
			// Chaff and flares, launched for the round (p294).
			countermeasures: hasQuality(system.qualityList, "CHF") ? { active: launchedThisRound(actor) } : null,
			enrichedNotes: await enrichNotes(actor)
		});
	}

	/**
	 * Dropping an actor on the sheet makes it the driver, or once there is one, an occupant.
	 * @override
	 */
	async _onDropActor(event, actor) {
		const system = this.actor.system;
		if (!this.isEditable || actor.uuid === this.actor.uuid || system.driver === actor.uuid || system.occupants.includes(actor.uuid)) return null;
		if (!system.driver) await this.actor.update({ "system.driver": actor.uuid });
		else await this.actor.update({ "system.occupants": [...system.occupants, actor.uuid] });
		return actor;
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
