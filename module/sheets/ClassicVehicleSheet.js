import { templatePath } from "../system-id.js";
import { RailSheetMixin, blankRows } from "./actor-sheets.js";
import { VEHICLE_RECORD_HEADS } from "./gear-columns.js";
import { bookTable } from "../importer/book-text.js";
import { qualityTags } from "./quality-tags.js";
import { VehicleSheet } from "./VehicleSheet.js";

/** At most this many ruled Upgrades rows, however many its Upgrades column allows. */
const MAX_UPGRADE_LINES = 6;

/**
 * The Classic vehicle sheet: the record sheet's Vehicle box (p502) as the
 * head of its first page, Record, with the vehicle's crew, damage and
 * upgrades boxed under it in the same look, and Notes after it. The book has
 * no vehicle worksheet, so the agent's record sheet sets the look. The Modern
 * sheet (VehicleSheet) supplies the context and actions; this one only lays
 * them out.
 */
export class ClassicVehicleSheet extends RailSheetMixin(VehicleSheet) {
	static DEFAULT_OPTIONS = {
		classes: ["spycraft-vehicle-classic", "spycraft-rail-sheet", "spycraft-classic", "spycraft-worksheet-sheet"],
		position: { width: 640, height: 720 }
	};

	static PARTS = {
		tabs: { template: templatePath("actor/tab-rail.hbs") },
		record: { template: templatePath("actor/vehicle/classic/record.hbs"), scrollable: [""] },
		notes: { template: templatePath("actor/notes.hbs"), scrollable: [""] }
	};

	static TABS = {
		primary: {
			initial: "record",
			labelPrefix: "spycraft.vehicle.classicTabs",
			tabs: [
				{ id: "record", icon: "fa-solid fa-file" },
				{ id: "notes", icon: "fa-solid fa-book-open" }
			]
		}
	};

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const system = this.actor.system;
		// The columns as typed, to edit, and read as the vehicle's upgrades leave them (F-067), as the Modern sheet has them.
		const byKey = new Map(context.columns.map((column) => [column.key, column]));
		const [head, band] = [VEHICLE_RECORD_HEADS.head, VEHICLE_RECORD_HEADS.band].map((columns) => columns.map((column) => ({
			...column, value: byKey.get(column.key)?.value ?? "", shown: byKey.get(column.key)?.shown ?? ""
		})));
		return Object.assign(context, {
			vehicleHead: head,
			vehicleBand: band,
			qualities: qualityTags(this.actor, await bookTable("gearQualities")),
			upgradeBlanks: blankRows(Math.min(Number(system.upgrades) || 0, MAX_UPGRADE_LINES), context.upgrades.length)
		});
	}
}
