import { VEHICLE_TYPES } from "../config.js";
import { t } from "../i18n.js";
import { harmOf } from "../rules/vehicle-damage.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { enrichNotes } from "./actor-sheets.js";
import { GEAR_COLUMNS } from "./gear-columns.js";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/**
 * A vehicle on the map (p289): the pick table's columns, the actor driving
 * it (drop one on the sheet), whether it's moving, the Damage saves it has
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
			repair: VehicleSheet.#onRepair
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
			enrichedNotes: await enrichNotes(actor)
		});
	}

	/**
	 * Dropping an actor on the sheet makes it the driver.
	 * @override
	 */
	async _onDropActor(event, actor) {
		if (!this.isEditable || actor.uuid === this.actor.uuid) return null;
		await this.actor.update({ "system.driver": actor.uuid });
		return actor;
	}

	static async #onClearDriver() {
		await this.actor.update({ "system.driver": "" });
	}

	/** Repaired, as a broken vehicle is (p292–293): its vehicle damage is gone. */
	static async #onRepair() {
		await this.actor.update({ "system.harm": harmOf() });
	}
}
