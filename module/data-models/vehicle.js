import { combatProfile } from "../rules/character.js";
import { itemCondition } from "../rules/damage.js";
import { deriveVehicleStats, vehicleStatFields } from "./gear.js";
import { countField, htmlField, textField } from "./fields.js";

const fields = foundry.data.fields;

/**
 * A vehicle on the map. Its statistics are the vehicle pick tables' columns
 * (Tables 4.16–4.27), the same ones the vehicle item an agent picks carries,
 * so a picked vehicle can become a token. In combat it takes damage like any
 * item, with Damage saves (p226, p289), and while moving its driver's Dex
 * modifier adds to its Defense. Chases come with Dramatic Conflicts (M7).
 */
export class VehicleModel extends foundry.abstract.TypeDataModel {
	static defineSchema() {
		return {
			...vehicleStatFields(),
			// The driving actor, by UUID, whose Dex adds to Defense while the vehicle moves (p289).
			driver: textField(),
			moving: new fields.BooleanField({ initial: false }),
			// Failed Damage saves, which break and then destroy it by Size (p226).
			failedSaves: countField(),
			notes: htmlField()
		};
	}

	/** @returns {boolean} Not a character: its driver rolls for it (p366). */
	get isCharacter() {
		return false;
	}

	/** @returns {"item"} How it takes damage (module/actions/damage.js): Damage saves, like any item (p226, p289). */
	get damageKind() {
		return "item";
	}

	/** @override */
	prepareDerivedData() {
		deriveVehicleStats(this);
		this.state = itemCondition(this.failedSaves, this.sizeCategory);
		// A vehicle takes hits as an item, with Damage saves rather than DR (p226).
		this.combat = combatProfile();
	}
}
