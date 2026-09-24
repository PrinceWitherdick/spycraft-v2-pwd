import { deriveVehicleStats, vehicleStatFields } from "./gear.js";
import { htmlField } from "./fields.js";

/**
 * A vehicle on the map. Its statistics are the vehicle pick tables' columns
 * (Tables 4.16–4.27), the same ones the vehicle item an agent picks carries,
 * so a picked vehicle can become a token. Milestone M5 in docs/ROADMAP.md
 * adds the driver link, damage and chases.
 */
export class VehicleModel extends foundry.abstract.TypeDataModel {
	static defineSchema() {
		return {
			...vehicleStatFields(),
			notes: htmlField()
		};
	}

	/** @override */
	prepareDerivedData() {
		deriveVehicleStats(this);
	}
}
