import { combatProfile } from "../rules/character.js";
import { itemCondition } from "../rules/damage.js";
import { attributeModifier } from "../rules/core-tables.js";
import { hasQuality, parseVehicleSize } from "../rules/gear-codes.js";
import { footprintSquares } from "../rules/gear-fit.js";
import { optimizedVehicle } from "../rules/repair.js";
import { harmedVehicle } from "../rules/vehicle-damage.js";
import { musclePower, vtlRatings } from "../rules/vehicle-qualities.js";
import { boostedVehicle } from "../rules/vehicle-upgrades.js";
import { WIND_HEADINGS, cargoOnRecord, currentSpeed, vehicleSeats, windPower } from "../rules/vehicles.js";
import { scarredQualities } from "../rules/weapons.js";
import { SOUPED_FLAG, soupCounts, soupedNumbers } from "../rules/vehicle-feats.js";
import { SYSTEM_ID } from "../system-id.js";
import { epochs } from "../actions/feat-rules.js";
import { deriveVehicleStats, vehicleStatFields, vehicleUpgradesIn } from "./gear.js";
import { countField, htmlField, signedField, textField } from "./fields.js";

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
			// Firing ports, as an IFV has (p297; M146): its passengers shoot their own weapons out and keep ¾ cover.
			firingPorts: new fields.BooleanField({ initial: false }),
			// Its speed in MPH while moving; none recorded reads as its cruising speed (module/rules/vehicles.js).
			speed: new fields.NumberField({ required: false, nullable: true, initial: null, integer: true, min: 0 }),
			// Minutes of fuel burned since it was last refuelled: one a combat or chase round, and its travel as the clock
			// moves, twice as fast above cruising MPH (p227, p367). Fractions stay, so short ticks of the clock add up.
			fuelUsed: new fields.NumberField({ required: true, nullable: false, initial: 0, min: 0 }),
			// Failed Damage saves, which break and then destroy it by Size (p226).
			failedSaves: countField(),
			// A Repair check's critical failure: it can't be repaired by another check (p143; F-216).
			repairBarred: new fields.BooleanField({ initial: false }),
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
			// An acceleration boost: the Acceleration it still adds, and whether a natural 1 emptied it (p298).
			boost: countField(),
			boostEmpty: new fields.BooleanField({ initial: false }),
			// A Mechanics/Optimize check's boost to one of its two Power Ratings, for the scene (p142): {rating, boost,
			// noSaves, saved, scene}. One record, so only one rating is ever optimized (module/rules/repair.js).
			optimized: new fields.ObjectField({ required: true, nullable: true, initial: null }),
			// Jamming gear switched on (p296).
			jamming: new fields.BooleanField({ initial: false }),
			// A VTOL aircraft's Acceleration traded for Turning (positive) or back, up to 2 (p297).
			vtlShift: signedField(),
			// The Table 4.72 results its redundant systems have ignored since it was last repaired (p296).
			redundantSpent: new fields.ArrayField(textField()),
			// Passenger seats taken out to carry 200 lbs. of cargo each, and seats fitted into the cargo space for 200 lbs. of
			// its capacity each (p226–227; M121).
			seatsRemoved: countField(),
			cargoSeats: countField(),
			// Critical hits suffered since it was last repaired, which cost it hot at 1 and luxury at 2 (p296; M121).
			criticalsTaken: countField(),
			// The wind a wind-powered vehicle sails by: its speed in MPH, blank until the GC gives it, and how the vehicle
			// heads against it (p297; M121).
			wind: new fields.SchemaField({
				speed: new fields.NumberField({ required: false, nullable: true, initial: null, integer: true, min: 0 }),
				heading: new fields.StringField({ required: true, initial: "with", choices: WIND_HEADINGS })
			}),
			// Seconds of overland travel since it last stopped, which an uncomfortable or comfortable vehicle counts hours
			// of (p294, p296; M121). Cleared as it stops.
			travelSeconds: new fields.NumberField({ required: true, nullable: false, initial: 0, min: 0 }),
			notes: htmlField()
		};
	}

	/**
	 * The Strength modifier and Constitution of those aboard, driver first, for a muscle-powered vehicle (p296). An
	 * actor not yet prepared gives its scores as entered.
	 * @returns {{strMod: number, con: number}[]}
	 */
	#crewBodies() {
		const bodies = [];
		for (const uuid of [this.driver, ...(this.occupants ?? [])].filter(Boolean)) {
			let actor = null;
			try {
				actor = fromUuidSync(uuid);
			} catch {
				// A compendium or missing actor isn't aboard.
			}
			const attributes = actor?.system?.attributes;
			if (!attributes) continue;
			const score = (key) => attributes[key]?.value ?? attributes[key]?.base ?? 0;
			bodies.push({ strMod: attributes.str?.mod ?? attributeModifier(score("str")), con: score("con") });
		}
		return bodies;
	}

	/** @returns {boolean} Not a character: its driver rolls for it (p366). */
	get isCharacter() {
		return false;
	}

	/** @returns {"item"} How it takes damage (module/actions/damage.js): Damage saves, like any item (p226, p289). */
	get damageKind() {
		return "item";
	}

	/**
	 * A new vehicle's tokens cover its footprint (p227, p347), unless the data sized them.
	 * @override
	 */
	async _preCreate(data, options, user) {
		if ((await super._preCreate(data, options, user)) === false) return false;
		const squares = footprintSquares(parseVehicleSize(this._source.size).footprint);
		const token = data.prototypeToken ?? {};
		if (squares && token.width === undefined && token.height === undefined) this.parent.updateSource({ "prototypeToken.width": squares.width, "prototypeToken.height": squares.height });
	}

	/**
	 * A changed Size column resizes its tokens to the new footprint (p227, p347).
	 * @override
	 */
	async _preUpdate(changes, options, user) {
		if ((await super._preUpdate(changes, options, user)) === false) return false;
		// Stopping ends a stretch of continuous overland travel (p296; M121).
		if (changes.system?.moving === false && this._source.travelSeconds && changes.system.travelSeconds === undefined) changes.system.travelSeconds = 0;
		const size = changes.system?.size;
		if (size === undefined || size === this._source.size) return;
		const squares = footprintSquares(parseVehicleSize(size).footprint);
		if (!squares) return;
		foundry.utils.setProperty(changes, "prototypeToken.width", squares.width);
		foundry.utils.setProperty(changes, "prototypeToken.height", squares.height);
		options.spycraftFootprint = squares;
	}

	/** @override */
	_onUpdate(changed, options, userId) {
		super._onUpdate(changed, options, userId);
		// The tokens already on the map take the new footprint too.
		const squares = options.spycraftFootprint;
		if (!squares || userId !== game.user.id) return;
		for (const token of this.parent.getActiveTokens(false, true)) {
			if (token.width !== squares.width || token.height !== squares.height) token.update({ width: squares.width, height: squares.height });
		}
	}

	/** @override */
	prepareDerivedData() {
		// Its columns, as the upgrades and Mechanisms dropped on it leave them (module/rules/vehicle-upgrades.js).
		const items = this.parent?.items ?? [];
		deriveVehicleStats(this, vehicleUpgradesIn(items, (item) => item.type === "mechanism" || (item.system.target === "vehicle" && !item.system.installedIn)));
		// The critical hits it has suffered cost it hot, then luxury, until it's repaired (p296; M121).
		const scarred = scarredQualities(this.qualityList, this.criticalsTaken);
		this.qualityList = scarred.qualities;
		this.lostQualities = scarred.lost;
		// Its seats, with those taken out for cargo or fitted into the cargo space (p226–227; M121). What it holds is
		// worked out as it's read (module/actions/vehicles.js cargoOf), with who's aboard.
		// With neither column typed in, nothing is on record to hold it to.
		this.cargoListed = cargoOnRecord(this.cargo, this.crew);
		this.seats = vehicleSeats({ crew: this.crew, passengers: this.passengers, removed: this.seatsRemoved, fitted: this.cargoSeats, cargo: this.cargoListed });
		// Muscle powered: its crew's Strength and Constitution move it (p296).
		if (hasQuality(this.qualityList, "MUS")) Object.assign(this, musclePower(this.#crewBodies(), this.crew));
		// Wind powered: once the GC gives the wind's speed, its Acceleration Rating is that over 15 (p297; M121).
		const sailing = hasQuality(this.qualityList, "WND") && this.wind.speed !== null;
		if (sailing) this.acceleration = windPower({ wind: this.wind.speed }).acceleration;
		// The printed numbers, then what its harm leaves of them (p292–293).
		this.printed = { acceleration: this.acceleration, turning: this.turning, cruise: this.cruise, top: this.top };
		Object.assign(this, harmedVehicle({ ...this.printed, range: this.range }, this.harm, this.fuelUsed));
		// And the wind's speed is its own, by how it heads, never past the top MPH its harm leaves (p297).
		this.windPower = sailing ? windPower({ wind: this.wind.speed, heading: this.wind.heading, top: this.top }) : null;
		// A VTOL's trade between its Ratings, then a running acceleration boost (p297–298), while it can move at all.
		if (!this.immobilized) {
			if (hasQuality(this.qualityList, "VTL")) Object.assign(this, vtlRatings(this, this.vtlShift));
			if (this.hasBoost) Object.assign(this, boostedVehicle(this, this.boost));
		}
		// An Optimize check's boost to its Acceleration or Turning Rating, until the scene ends (p142). Most vehicles were
		// never optimized, so the scene is only read for those that were.
		if (this.optimized && !this.immobilized) Object.assign(this, optimizedVehicle(this, this.optimized, epochs().scene));
		// A Wheelman's improvements count while they drive it (Soup Her Up, p54; module/actions/vehicle-feats.js).
		const souped = this.parent?.flags?.[SYSTEM_ID]?.[SOUPED_FLAG];
		if (souped?.by && souped.by === this.driver && this.vehicleType !== "mount") Object.assign(this, soupedNumbers(this, soupCounts(souped)));
		// The speed it travels at, which a crash and a spin-out read (p293, p367). Its own name: `mph` is the typed
		// "cruise/top" column.
		// Under sail it goes as fast as the wind takes it, or as fast as it has got so far.
		const sail = this.windPower?.mph ?? 0;
		this.currentMph = !this.windPower ? currentSpeed(this) : !this.moving || !(sail > 0) ? 0 : this.speed > 0 ? Math.min(this.speed, sail) : sail;
		this.state = itemCondition(this.failedSaves, this.sizeCategory);
		// A vehicle takes hits as an item, with Damage saves rather than DR (p226).
		this.combat = combatProfile();
	}
}
