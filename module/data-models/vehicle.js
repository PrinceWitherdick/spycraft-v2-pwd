import { htmlField, textField } from "./fields.js";

/**
 * A vehicle on the map. Its statistics mirror the vehicle pick tables
 * (Tables 4.16–4.27): Size, occupancy, Acceleration/Turning, speed,
 * Defense/Save and qualities. Milestone M5 in docs/ROADMAP.md.
 */
export class VehicleModel extends foundry.abstract.TypeDataModel {
	static defineSchema() {
		return {
			size: textField(),
			// TODO(M5): occupancy, A/T, MPH, D/S, upgrades, qualities, driver link.
			notes: htmlField()
		};
	}
}
