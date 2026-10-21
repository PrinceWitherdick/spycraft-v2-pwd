import { combatProfile } from "../rules/character.js";
import { itemCondition } from "../rules/damage.js";
import { harmedVehicle } from "../rules/vehicle-damage.js";
import { currentSpeed } from "../rules/vehicles.js";
import { deriveVehicleStats, vehicleStatFields } from "./gear.js";
import { countField, htmlField, textField } from "./fields.js";

const fields = foundry.data.fields;

/**
 * A vehicle on the map. Its statistics are the vehicle pick tables' columns
 * (Tables 4.16–4.27), the same ones the vehicle item an agent picks carries,
 * so a picked vehicle can become a token. In combat it takes damage like any
 * item, with Damage saves (p226, p289), and while moving its driver's Dex
 * modifier adds to its Defense. A critical hit rolls on Table 4.72 (p292),
 * and what those results take off its Ratings, MPH, fuel and Lift is kept in
 * `harm`; the numbers it moves and defends with are worked out from it.
 * Its speed and the fuel it burns decide how it spins out and crashes
 * (module/actions/vehicles.js). Chases come with Dramatic Conflicts (M7).
 */
export class VehicleModel extends foundry.abstract.TypeDataModel {
	static defineSchema() {
		return {
			...vehicleStatFields(),
			// Its Complexity, as the vehicle tables give it, e.g. "17/+0": a Hotwire check's DC and error range (p159).
			complexity: textField(),
			// The driving actor, by UUID, whose Dex adds to Defense while the vehicle moves (p289).
			driver: textField(),
			// Everyone else aboard, by UUID, and what it carries and what pulls it: Table 4.72's results that need
			// them are rolled again without them (p291). Unknown draft animals (null) count as there.
			occupants: new fields.ArrayField(textField()),
			cargoAboard: textField(),
			draftAnimals: new fields.NumberField({ required: false, nullable: true, initial: null, integer: true, min: 0 }),
			moving: new fields.BooleanField({ initial: false }),
			// Its speed in MPH while moving; none recorded reads as its cruising speed (module/rules/vehicles.js).
			speed: new fields.NumberField({ required: false, nullable: true, initial: null, integer: true, min: 0 }),
			// Minutes of fuel burned since it was last refuelled: one a combat or chase round (p227, p367).
			fuelUsed: countField(),
			// Failed Damage saves, which break and then destroy it by Size (p226).
			failedSaves: countField(),
			// What Table 4.72's results have done (module/rules/vehicle-damage.js), until it's repaired (p292–293).
			harm: new fields.SchemaField({
				acceleration: countField(),
				turning: countField(),
				engine: countField(),
				fuel: countField(),
				lift: countField(),
				tires: countField(),
				flooded: countField(),
				rotors: new fields.BooleanField({ initial: false })
			}),
			// Burning: a fuel hit then sets off what's left in the tank (p292).
			onFire: new fields.BooleanField({ initial: false }),
			// The round it launched chaff and flares, "<combat>:<round>" (p294, module/actions/vehicle-qualities.js).
			countermeasures: textField(),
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
		// The printed numbers, then what its harm leaves of them (p292–293).
		this.printed = { acceleration: this.acceleration, turning: this.turning, cruise: this.cruise, top: this.top };
		Object.assign(this, harmedVehicle({ ...this.printed, range: this.range }, this.harm, this.fuelUsed));
		// The speed it travels at, which a crash and a spin-out read (p293, p367).
		this.mph = currentSpeed(this);
		this.state = itemCondition(this.failedSaves, this.sizeCategory);
		// A vehicle takes hits as an item, with Damage saves rather than DR (p226).
		this.combat = combatProfile();
	}
}
