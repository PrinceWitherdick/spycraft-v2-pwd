import { VEHICLE_TYPES } from "../config.js";
import { t, warn } from "../i18n.js";
import { hasQuality } from "../rules/gear-codes.js";
import { fuelShown, harmOf } from "../rules/vehicle-damage.js";
import { driverOf, hazardsOf, launchCountermeasures, launchedThisRound, signatureOf, speedsOf } from "../actions/vehicle-qualities.js";
import { refillBoost, toggleJamming, triggerBoost, trimVtl } from "../actions/vehicle-upgrades.js";
import { REMINDER_QUALITIES, jammingPower } from "../rules/vehicle-qualities.js";
import { upgradeMisfits } from "../rules/vehicle-upgrades.js";
import {
	accelerateVehicle, bailOut, boardVehicle, collideVehicle, crashVehicle, leaveVehicle, refuelVehicle, stopVehicle
} from "../actions/vehicles.js";
import { SIGNATURE_KINDS, entryFeet, movementOf } from "../rules/vehicles.js";
import { checkDroneLink, droneLinkLines, droneLinkNow } from "../actions/drone-links.js";
import { travelVehicle } from "../actions/vehicle-travel.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { actorSheetActions, enrichNotes } from "./actor-sheets.js";
import { EditModeMixin } from "./edit-mode.js";
import { GEAR_COLUMNS } from "./gear-columns.js";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/** The pick table's columns a vehicle types in, and its Complexity, which a Hotwire check reads (p159). */
const COLUMNS = Object.freeze([...GEAR_COLUMNS.vehicle, "complexity"]
	.map((column) => (typeof column === "string" ? { key: column, number: false } : column)));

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
export class VehicleSheet extends EditModeMixin(HandlebarsApplicationMixin(ActorSheetV2)) {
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
			collide: VehicleSheet.#onCollide,
			crash: VehicleSheet.#onCrash,
			boost: VehicleSheet.#onBoost,
			refillBoost: VehicleSheet.#onRefillBoost,
			jamming: VehicleSheet.#onJamming,
			vtl: VehicleSheet.#onVtl,
			openItem: actorSheetActions.editItem,
			removeItem: actorSheetActions.deleteItem
		}
	};

	static PARTS = {
		sheet: { template: templatePath("actor/vehicle-sheet.hbs"), scrollable: [""] }
	};

	static EDIT_MODE_HINT = "spycraft.vehicle.editMode";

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
			// As typed, from the source data rather than what the model derives from it.
			columns: COLUMNS.map(({ key, number }) => ({ key, label: t(`spycraft.gearColumns.${key}`), value: system._source[key], number: Boolean(number) })),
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
				slow: hazards.slow
			},
			...this.#upgradesContext(),
			enrichedNotes: await enrichNotes(actor)
		});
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
		const installed = this.actor.items.filter((item) => item.type === "upgrade" || item.type === "mechanism").sort((a, b) => a.sort - b.sort);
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
				.map((code) => t(`spycraft.vehicleUpgrades.reminders.${code}`, { param: qualities.find((quality) => quality.code === code).param ?? "" }))
		};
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
	 * Vehicle upgrades and gadget Mechanisms go on the vehicle (p283, p298); other items belong to a character.
	 * @override
	 */
	async _onDropItem(event, item) {
		if (!["upgrade", "mechanism"].includes(item?.type) || (item.type === "upgrade" && item.system.target !== "vehicle")) {
			warn("spycraft.vehicleUpgrades.dropRefused", { name: item?.name ?? "" });
			return null;
		}
		return super._onDropItem(event, item);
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

	/** Repaired, as a broken vehicle is (p292–293): its vehicle damage is gone, and its redundant systems are whole again (p296). */
	static async #onRepair() {
		await this.actor.update({ "system.harm": harmOf(), "system.redundantSpent": [] });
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
