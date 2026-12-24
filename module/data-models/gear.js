import { ARMOR_SLOTS, ATTRIBUTES, CATEGORY_LETTERS, PROFICIENCIES, UPGRADE_TARGETS, VEHICLE_TYPES } from "../config.js";
import { AMMO_KINDS, AMMO_LOADS, ammoKind, ammoState, ammoTubes, chosenAmmo, cylinderRounds, npcStockpiles } from "../rules/ammo.js";
import { AMMO_PAYMENTS, ARMOR_TYPES, DR_ONLY, PICK_MODES, PICK_SOURCES, defaultPickCategory } from "../rules/gear.js";
import {
	parseAmmo,
	parseArmorDr,
	parseComplexity,
	parseErrorThreat,
	parseNumber,
	parseOccupancy,
	parsePair,
	parseQualities,
	parseRangeFuel,
	parseResistances,
	parseSizeHands,
	parseSizeName,
	parseStreetValue,
	parseVehicleSize,
	vehicleMaxDepth,
	SIZE_ORDER
} from "../rules/gear-codes.js";
import { WEAPON_CATEGORIES, attackAsOf, scarredQualities } from "../rules/weapons.js";
import { WEAPON_MOUNTS, fullReloads, hardpointsNeeded, mountedPrice, mountedStreetValue, mountsFor } from "../rules/weapon-handling.js";
import { countField, htmlField, rulesField, textField } from "./fields.js";
import { FLAMETHROWER_FUELS, fittedRules, qualitiesText, upgradeEffects, upgradedWeapon } from "../rules/gear-rules.js";
import { parseRange } from "../rules/combat.js";
import { itemCondition, qualitySaveBonus } from "../rules/damage.js";
import { chargeTriggers, detonatorOf, directional, explosiveForm } from "../rules/explosives.js";
import { READINESS } from "../rules/readiness.js";
import { COVER_LAYERS, GOGGLE_OPTICS, armorConcealment, upgradedNoticeDc, weaponHandling } from "../rules/field-gear.js";
import { weaponQuirks } from "../rules/weapon-quirks.js";
import { ASIDE_FLAG, CONFRONT_FLAG, awayRecord, polishLapsed } from "../rules/own-gear.js";
import { markedIn } from "../rules/epochs.js";
import { ASSEMBLED_ERROR, FIELD_TEST_FLAG, testCut } from "../rules/workbench.js";
import { shoddyError, shoddyItem } from "../rules/events.js";
import { parseBattery, pluggedRecharging, restedPower, selfRecharging } from "../rules/battery.js";
import { computerPower, powerNumber, rangeFeet } from "../rules/electronics.js";
import { GEAR_KIND_CHOICES, gearKindOf, keptKind } from "../rules/gear-kinds.js";
import { optimizedBoost, sabotageError, workingPower } from "../rules/repair.js";
import { epochs, missionNow } from "../actions/feat-rules.js";
import { BOOST_FLAG, activeBoost, boostedPower, ownedNumbers } from "../rules/gear-feats.js";
import { carryConsequences, startsWorn, wearableGear } from "../rules/carrying.js";
import { SYSTEM_ID } from "../system-id.js";
import { REQUESTED_FLAG } from "../rules/requested-gear.js";
import { sealedSuit } from "../rules/sealed.js";
import { unbuckledDr } from "../rules/grapple.js";
import { PROTEUS, mechanismKind, miniatureChanges, miniatureRecoil, miniatureWeight, scaledBattery } from "../rules/gadgets.js";
import {
	TRAILER_KINDS, TRAILER_SLOTS, optionUpgrades, optionedColumns, trailerLimit, trailersTaken, upgradedVehicle, vehicleMounts
} from "../rules/vehicle-upgrades.js";
import { parseStandingCost } from "../rules/wealth.js";
import {
	SCALED_CATEGORIES, WEAPON_SCALES, launcherMayFire, scaledDamage, scaledWeapon, underbarrelLauncher, underbarrelRecoilCut, upgradedWeight
} from "../rules/gear-fit.js";

const fields = foundry.data.fields;

/** Category letters, with "" for none. */
const CATEGORY_CHOICES = ["", ...CATEGORY_LETTERS];

/**
 * The columns Electronic, Resource, Security and Tradecraft picks share with
 * gadget Mechanisms (Tables 4.9–4.12, 4.15).
 */
function electronicFields() {
	return {
		powerRating: textField(), cap: textField(), range: textField(), sizeHands: textField(), battery: textField(), damageSave: textField(),
		// On an agent: the battery's charge (module/rules/battery.js, p225–226).
		power: powerField()
	};
}

/**
 * An item's battery as it runs down (module/rules/battery.js Power): switched on since a world time, seconds or uses
 * spent, whether its charge was depleted, the uses since, and whether the power has run dry.
 */
function powerField() {
	return new fields.SchemaField({
		on: new fields.BooleanField({ required: true, initial: false }),
		since: new fields.NumberField({ required: true, nullable: true, initial: null }),
		used: new fields.NumberField({ required: true, nullable: false, min: 0, initial: 0 }),
		depleted: new fields.BooleanField({ required: true, initial: false }),
		rolls: countField(),
		dry: new fields.BooleanField({ required: true, initial: false }),
		// When a timed item was last switched off, for one that recharges by itself (the security drone, p233; M120), or
		// plugged in.
		offSince: new fields.NumberField({ required: true, nullable: true, initial: null }),
		// Plugged into a ready power source, for one that recharges free that way (Table 4.9 †, p229; M140).
		plugged: new fields.BooleanField({ required: true, initial: false })
	});
}

/**
 * The numbers the rules read from the armor columns (p235).
 * @param {object} system An armor's or armor upgrade's system data.
 */
function deriveArmorColumns(system) {
	system.dr = parseArmorDr(system.damageReduction);
	system.resistanceList = parseResistances(system.resistances);
	system.defense = parseNumber(system.defensePenalty) ?? 0;
	system.acp = parseNumber(system.armorCheckPenalty) ?? 0;
	system.speedModifier = parseNumber(system.speed) ?? 0;
	// DR that counts only against attacks at the eyes or head (tactical glasses, p235, p287; M137), or at the eyes alone
	// (tactical goggles, p287; module/rules/gear.js DR_ONLY).
	const own = upgradeEffects([], { own: system.rules ?? [] });
	system.drOnly = DR_ONLY.includes(own.drOnly?.against) ? own.drOnly.against : "";
	// Made for one wearer: a hobbyist's plate harness, personal tailoring (p286–287; M146). Who it was made for is
	// `fittedTo`, and the loadout reads it (module/rules/gear.js deriveLoadout).
	system.fitsOne = Boolean(own.fittedWearer);
}

/**
 * What an item only Reputation or Net Worth buys costs (p227; M120): the cost as the pick tables print it, such as
 * "15/$750,000" (the vehicle tables' Reputation with its Net Worth worked out, p242–246), and whether that's the only
 * way to come by it, which keeps it out of ordinary picks.
 */
function standingFields() {
	return { reputation: textField(), reputationOnly: new fields.BooleanField({ required: true, initial: false }) };
}

/** The armor columns (Table 4.13), which armor upgrades change too (Table 4.14). */
function armorColumnFields() {
	return {
		// e.g. "4/2": melee and hurled / everything else (p235).
		damageReduction: textField(),
		resistances: textField(),
		defensePenalty: textField(),
		armorCheckPenalty: textField(),
		speed: textField(),
		noticeDc: textField()
	};
}

/** A count of ammunition left, where null means full (module/rules/ammo.js). */
function ammoLeftField() {
	return new fields.NumberField({ required: true, nullable: true, integer: true, min: 0, initial: null });
}

/** Partly used magazines, belts or drums set aside, by the shots left in each (module/rules/ammo.js). */
function partialsField() {
	return new fields.ArrayField(new fields.NumberField({ required: true, nullable: false, integer: true, min: 1 }));
}

/** A weight in pounds, which may be a fraction. */
function weightField() {
	return new fields.NumberField({ required: true, nullable: false, min: 0, initial: 0 });
}

/**
 * The columns every pick table shares, and how an agent picked the item.
 * Columns are kept as the book prints them; each model reads the numbers it
 * needs in `prepareDerivedData`.
 */
function gearSchema() {
	return {
		description: htmlField(),
		source: textField(),
		// The pick table's Caliber, I–V. 0 for things no pick buys alone, such as upgrades.
		caliber: countField({ initial: 1, max: 5 }),
		weight: weightField(),
		// How many come with one pick, e.g. 4 for "Bug, audio (×4)".
		quantity: countField({ initial: 1 }),
		complexity: textField(),
		year: textField(),
		// As printed, e.g. "R$2,500": an R marks a restricted item (p227).
		streetValue: textField(),
		// Other entries that come with this one, by name, e.g. a gas mask with NBC gear.
		includes: new fields.ArrayField(new fields.StringField({ required: true, blank: false })),
		// On an agent: the owned item this one came with, which costs no pick of its own and goes back with it.
		includedWith: textField(),
		// On an agent: where it came from (PICK_SOURCES) and the category it counts against,
		// when that isn't the item's own (a kit, say, comes from any category, p217).
		pick: new fields.SchemaField({
			source: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...PICK_SOURCES] }),
			category: new fields.StringField({ required: true, blank: true, initial: "", choices: CATEGORY_CHOICES }),
			// A mission pick that was one half of a split pick, or traded down for a lower item and upgrades (p214, p228).
			mode: new fields.StringField({ required: true, blank: true, initial: "", choices: PICK_MODES }),
			// Its details were left to be set later, declared when it was chosen in the Intel Phase (p222): it isn't
			// carried, and comes in half the delivery time once its owner sends to have it finalized.
			delayed: new fields.BooleanField({ required: true, initial: false })
		}),
		// On an agent: whether it counts toward the weight carried (p219).
		carried: new fields.BooleanField({ required: true, initial: true }),
		// A Possession of an owner with Clean and Polished (p199; module/rules/own-gear.js): the world time it was set down,
		// kept once it's picked up more than 24 hours later, until it's cleaned (`unpolished`).
		awaySince: new fields.NumberField({ required: true, nullable: true, initial: null }),
		// Damage saves the item has failed, as fire, acid and other harm make it save (p226, p335, p339).
		failedSaves: countField(),
		// Dice a Shoddy/Worthless Item event spent on it (p405): 2 error range a die on what's made with it; 4 is worthless.
		shoddy: countField({ max: 4 }),
		// A Sabotage check's outcome on it (module/rules/repair.js, p130, p143): who, the result (the DC to spot it), the
		// error range it adds, whether it was spotted, and whether a Repair check can no longer fix it.
		sabotage: new fields.ObjectField({ required: true, nullable: true, initial: null }),
		repairBarred: new fields.BooleanField({ required: true, initial: false }),
		// A Disable check's: off until someone sets it working again, though not broken (p128, p141).
		disabled: new fields.BooleanField({ required: true, initial: false }),
		// An Optimize check's boost, {boost, scene, noSaves, saved}, which lasts the scene it was made in (p122, p129, p142).
		optimized: new fields.ObjectField({ required: true, nullable: true, initial: null }),
		// A failed Modify's or Optimize's harm, {error, power}: it still works, but counts as broken until repaired (p129, p142).
		fault: new fields.ObjectField({ required: true, nullable: true, initial: null }),
		// What the item does, as data (module/rules/gear-rules.js), raised in rulesVersion whenever it changes.
		rules: rulesField(),
		rulesVersion: countField()
	};
}

/** The Mechanisms that name an item of their owner's, by the key of the map that holds them. */
const NAMING_MECHANISMS = Object.freeze({ gearPickMiniature: "miniatures", proteusModification: "proteus" });

/**
 * An actor's Mechanisms that aren't lost and name one of its items, by the id of the item each names, read from
 * source data since the items may not be prepared yet: its miniature gear picks (p281) and Proteus modifications
 * (p282). The first of each kind naming an item counts.
 * @param {Iterable<Item>} items
 * @returns {{miniatures: Map<string, Item>, proteus: Map<string, Item>}}
 */
export function namingMechanisms(items) {
	const maps = { miniatures: new Map(), proteus: new Map() };
	for (const entry of items) {
		const system = entry._source?.system ?? {};
		if (entry.type !== "mechanism" || !system.choice || system.lost) continue;
		const map = maps[NAMING_MECHANISMS[mechanismKind(entry.name)?.key]];
		if (map && !map.has(system.choice)) map.set(system.choice, entry);
	}
	return maps;
}

/**
 * What being built into a gadget as a miniature gear pick does to an owned item (p281–282): the Gear pick, miniature
 * Mechanism that names it, and the options in the same Housing. Read from the siblings' source data, since they may
 * not be prepared yet. Null when it isn't one.
 * @param {GearItemModel} model
 * @returns {ReturnType<typeof miniatureChanges>|null}
 */
function miniatureOf(model) {
	const item = model.parent;
	const items = item?.parent?.items;
	if (!items || !item.id) return null;
	const source = (entry) => entry._source?.system ?? {};
	// The actor maps them once as it prepares its items (module/documents/actor.js); an item prepared alone looks itself.
	const mechanism = (item.parent.miniatures ?? namingMechanisms(items).miniatures).get(item.id);
	if (!mechanism) return null;
	const housingId = source(mechanism).housing;
	const housing = housingId ? items.get(housingId) : null;
	const housingSize = source(mechanism).housingSize || (housing ? parseSizeHands(source(housing).sizeHands).size || parseSizeName(source(housing).size) : "");
	const options = items.filter((entry) => entry.type === "mechanism" && housingId && source(entry).housing === housingId && !source(entry).lost
		&& mechanismKind(entry.name)?.option)
		.map((entry) => ({
			key: mechanismKind(entry.name).key, battery: source(entry).battery, powerRating: source(entry).powerRating, cap: source(entry).cap, caliber: source(entry).caliber
		}));
	return miniatureChanges({ key: "gearPickMiniature", caliber: model.caliber, housingSize, itemSize: model.sizeCategory ?? "", options });
}

/**
 * A Proteus modification's second Housing (p282): an owned item a Proteus Mechanism that isn't lost names keeps its
 * numbers, but its Complexity rises by 15/+2. Read from the siblings' source data, as miniatureOf does.
 * @param {GearItemModel} model
 */
function applyProteus(model) {
	const item = model.parent;
	const items = item?.parent?.items;
	model.proteusOf = "";
	if (!items || !item.id) return;
	const proteus = (item.parent.proteusMechanisms ?? namingMechanisms(items).proteus).get(item.id);
	if (!proteus) return;
	// The gadget's Housing it stands in for (module/actions/gadgets.js gadgetOf).
	model.proteusOf = proteus._source.system.housing ?? "";
	const parts = model.complexityParts ?? { dc: null, error: null };
	model.complexityParts = { dc: parts.dc === null ? null : parts.dc + PROTEUS.complexity.dc, error: (parts.error ?? 0) + PROTEUS.complexity.error };
}

/**
 * A miniature's changes made to an item's derived numbers (p281–282): Complexity +15/+2, weight and battery halved
 * (rounded up), a Battery life boost's multiple, a Power Rating boost, and Recoil +5 in a smaller Housing. A Result cap
 * boost stays on `miniature.cap`, which a check made with the kit adds to its result cap (module/actions/check.js).
 * @param {GearItemModel} model
 */
function applyMiniature(model) {
	applyProteus(model);
	const changes = miniatureOf(model);
	model.miniature = changes;
	if (!changes) return;
	model.carriedWeight = miniatureWeight(model.carriedWeight ?? model.weight, changes.weightScale);
	const parts = model.complexityParts ?? { dc: null, error: null };
	model.complexityParts = { dc: parts.dc === null ? null : parts.dc + changes.complexity.dc, error: (parts.error ?? 0) + changes.complexity.error };
	if (model.batteryLife) model.batteryLife = scaledBattery(model.batteryLife, changes.batteryScale);
	if (changes.power && Number.isFinite(model.powerValue)) model.powerValue = Math.min(10, model.powerValue + changes.power);
	if (changes.recoil && Number.isFinite(model.recoilValue)) model.recoilValue += changes.recoil;
}

/**
 * The base for every pickable item. Subclasses name their own category in
 * `defaultCategory`, which `pick.category` overrides.
 */
class GearItemModel extends foundry.abstract.TypeDataModel {
	static defineSchema() {
		return gearSchema();
	}

	/**
	 * An item put on is carried, and one left behind is taken off and out of hand (module/rules/carrying.js). A Possession
	 * set down or picked up keeps Clean and Polished's record of when it left its owner (p199): picked up after more than
	 * 24 hours, the feat no longer counts for it until it's cleaned.
	 * @override
	 */
	async _preUpdate(changes, options, user) {
		if (changes.system) Object.assign(changes.system, carryConsequences(changes.system, this._source, { wearable: isWorn(this) }));
		const carried = changes.system?.carried;
		const owner = this.parent?.parent;
		if (typeof carried === "boolean" && carried !== this._source.carried && this.pick?.source === "possession"
			&& owner?.system?.featEffects?.polishedPossessions) {
			changes.system.awaySince = awayRecord(this._source.awaySince, carried, game.time.worldTime);
		}
		return super._preUpdate(changes, options, user);
	}

	/** The gear category an item of this type belongs to, if it has one. */
	get defaultCategory() {
		return defaultPickCategory(this.parent?.type, this.category);
	}

	/** Intact, broken or destroyed, from the Damage saves it has failed and its Size (p226). A worthless item is as good as destroyed (p405). */
	get condition() {
		if (this.worthless) return "destroyed";
		return this.failedSaves ? itemCondition(this.failedSaves, this.sizeCategory || "M") : "intact";
	}

	/** A Shoddy/Worthless Item event's 4 dice leave it worthless and unusable (p405). */
	get worthless() {
		return shoddyItem(this.shoddy ?? 0).worthless;
	}

	/** What a Shoddy Item event alone adds to the item's error range (p405). Sabotage is secret, so it isn't counted here. */
	get shoddyError() {
		return shoddyError(this.shoddy ?? 0);
	}

	/** Built with an Inventor's Assembly (p77; M93): its pick's source says so. */
	get assembled() {
		return this.pick?.source === "assembly";
	}

	/** Whether Clean and Polished has lapsed on the item, until it's cleaned (p199; M92). */
	get unpolished() {
		return polishLapsed({ awaySince: this.awaySince, carried: this.carried }, game.time?.worldTime ?? 0);
	}

	/** The error range Field Test takes off the item this mission (p77; M93): 0 when it isn't under test. */
	get underTest() {
		const mark = this.parent?.flags?.[SYSTEM_ID]?.[FIELD_TEST_FLAG];
		return mark ? testCut(mark, missionNow()) : 0;
	}

	/**
	 * Everything that changes the error range of the attacks and checks made with the item: a Shoddy Item event
	 * (p405), sabotage (p130, p143) and a fault from a failed Modify or Optimize check (p129, p142) add to it, as an
	 * assembled pick's +2 does (p77); Field Test takes its 1 or 2 off (p77). The check holds the range to 0 at least.
	 */
	get addedError() {
		return this.shoddyError + sabotageError(this.sabotage) + Math.max(0, this.fault?.error ?? 0) + (this.assembled ? ASSEMBLED_ERROR : 0) - this.underTest;
	}

	/**
	 * Whether the item does nothing for now though it's intact: its battery has run dry (p225), or it's software
	 * that isn't running (p278), or it's a favored item set aside for the mission (p199). Its rules don't apply
	 * (module/rules/gear-rules.js gearInUse).
	 */
	get idle() {
		// One that recharges by itself is no longer dry once it has rested its time (p233; M120).
		const dry = this.batteryLife && this.power?.dry && restedPower(this.batteryLife, this.power, game.time?.worldTime ?? 0).dry;
		return Boolean(this.disabled || dry || this.setAside);
	}

	/**
	 * A favored item set aside for the mission rather than pay for it as a session starts (Favored Gear, p199; M92):
	 * out of reach until the mission ends, so it counts as neither carried nor worn (module/data-models/agent.js), its
	 * rules don't apply (`idle`), it can't attack or be picked for a check, and its gear-play buttons are gone.
	 */
	get setAside() {
		const flags = this.parent?.flags?.[SYSTEM_ID];
		const mark = flags?.[ASIDE_FLAG];
		// Left behind for a Confront's fight while it lasts: only Possessions are carried there (p387; M123). The mark is
		// cleared as the combat ends (module/actions/conflict-scenes.js returnConfrontGear); this check covers one missed.
		const confront = flags?.[CONFRONT_FLAG];
		return (Boolean(mark) && markedIn(mark, missionNow())) || (Boolean(confront) && Boolean(game.combats?.has(confront)));
	}

	/**
	 * A Power Rating as worked on: the printed one, boosted by an Optimize check this scene (to 10 at most), less what a
	 * fault took (to no less than 0).
	 * @param {number|null} printed
	 * @returns {number|null}
	 */
	workedPower(printed) {
		// Most items were never optimized, so the setting is only read for those that were.
		const boost = this.optimized ? optimizedBoost(this.optimized, epochs().scene) : 0;
		return workingPower(printed, { boost, lost: this.fault?.power ?? 0 });
	}

	/**
	 * The upgrades installed in this item on its owner, with their rules (module/rules/gear-rules.js): a weapon's, and an
	 * armor's, whose weight they change (p287).
	 * @returns {{name: string, rules: object[]}[]}
	 */
	get installedUpgrades() {
		return this.installedUpgradeItems.map(upgradeWithRules);
	}

	/** @returns {Item[]} The intact upgrade Items installed in this item on its owner. */
	get installedUpgradeItems() {
		const id = this.parent?.id;
		const items = this.parent?.parent?.items;
		if (!id || !items) return [];
		return items.filter((item) => item.type === "upgrade" && item.system.installedIn === id && item.system.condition === "intact");
	}

	/** The category this item's pick counts against (p213). */
	get pickCategory() {
		return this.pick.category || this.defaultCategory;
	}

	/**
	 * The item's numbers as its owner uses it, with their feats' and abilities' effects (module/rules/gear-feats.js
	 * ownedNumbers): its signal, as a security device, its Damage save's bonus, and a weapon's Recoil. The owner's
	 * prepareDerivedData works them out (prepareOwnedGear), since an actor's items are prepared before it; as printed
	 * for an item no agent or NPC holds.
	 * @returns {ReturnType<typeof ownedNumbers> & {recoil: number|null}}
	 */
	get owned() {
		return this.ownerNumbers ?? this.ownedWith({});
	}

	/**
	 * The item's numbers with some owner's effects.
	 * @param {object} effects The owner's "actor" effects (`system.featEffects`).
	 * @returns {ReturnType<typeof ownedNumbers> & {recoil: number|null}}
	 */
	ownedWith(effects) {
		return {
			...ownedNumbers({
				power: this.powerValue ?? 0, increment: rangeFeet(this.range), source: this.pick?.source ?? "", category: this.pickCategory ?? "",
				kind: this.itemKind ?? ""
			}, effects),
			recoil: ownedRecoil(this, effects)
		};
	}

	/** @override */
	prepareDerivedData() {
		const value = parseStreetValue(this.streetValue);
		this.price = value.value;
		this.restricted = value.restricted;
		this.complexityParts = parseComplexity(this.complexity);
		this.carriedWeight = this.weight;
		// What it costs in Reputation or Net Worth when only they buy it (p227; M120).
		this.standingCost = parseStandingCost(this.reputation);
	}
}

/**
 * An installed upgrade as its effects read it: its name and its rules, as fitted (module/rules/gear-rules.js).
 * @param {Item} item
 * @returns {{name: string, rules: object[]}}
 */
const upgradeWithRules = (item) => ({ name: item.name, rules: fittedRules(item.system.rules, item.system.foreign) });

/**
 * An item's carried weight as its upgrades' weight rules leave it (p287, p318–321).
 * @param {GearItemModel} model
 * @param {object} effects upgradeEffects' for what's installed in it.
 */
function applyUpgradeWeight(model, effects) {
	if (effects.weightScale === undefined) return;
	model.carriedWeight = upgradedWeight(model.weight, [{ scale: effects.weightScale, round: effects.weightRoundUp ? "up" : "down" }]);
}

/**
 * Work out the numbers every gear item an agent or NPC holds has as they use it (GearItemModel#owned), once their
 * effects are known. Called by their prepareDerivedData, which runs after the items'.
 * @param {Iterable<Item>} items
 * @param {object} [effects] The owner's "actor" effects.
 */
export function prepareOwnedGear(items, effects = {}) {
	for (const item of items) {
		if (item.system instanceof GearItemModel) item.system.ownerNumbers = item.system.ownedWith(effects);
	}
}

/**
 * A weapon's Recoil as its owner fires it (null for an item with none): its own, less a miniature's +5 for a smaller
 * Housing when the owner counts its Mechanism smaller and it fits after all (Micro-Miniaturized, p199, p281; M93).
 * @param {GearItemModel} model
 * @param {object} effects The owner's "actor" effects.
 * @returns {number|null}
 */
function ownedRecoil(model, effects) {
	const recoil = Number.isFinite(model.recoilValue) ? model.recoilValue : null;
	const changes = model.miniature;
	const cut = Number(effects.mechanismSizeCut) || 0;
	if (recoil === null || !cut || !changes?.recoil) return recoil;
	return recoil + miniatureRecoil(changes.housingSize, changes.itemSize, cut) - changes.recoil;
}

/**
 * Electronic, Resource, Security and Tradecraft picks (Tables 4.9, 4.11,
 * 4.12, 4.15): Power Rating, result cap modifier, range, Size/Hands,
 * battery, Damage save and, for Resources, the Reputation or Net Worth cost.
 */
export class GearModel extends GearItemModel {
	static defineSchema() {
		return {
			...super.defineSchema(),
			category: new fields.StringField({ required: true, initial: "E", choices: CATEGORY_LETTERS }),
			...electronicFields(),
			// The Reputation/Net Worth column (p227): Resources print one of their own, and the other tables give the cost
			// of an item only they buy in place of its street value.
			...standingFields(),
			// A pick gives one to each team member: the radios, receivers and transceivers (Table 4.9 †, p229; Q16; M145).
			perTeam: new fields.BooleanField({ required: true, initial: false }),
			// On an agent: in use ("drawn": a parabolic microphone in hand, field glasses set up on their tripod) or put away,
			// which a rule marked `drawn` needs (module/rules/gear-rules.js heldGear; p279, p288; M145).
			ready: new fields.StringField({ required: true, initial: "stowed", choices: READINESS }),
			// What it works as: a computer, software, a jammer or a resource pick (module/rules/gear-kinds.js). Blank reads
			// it from the name, as the packs print it; "none" is none of them whatever the name.
			gearKind: new fields.StringField({ required: true, blank: true, initial: "", choices: GEAR_KIND_CHOICES }),
			// On an agent: the computer a program runs on, "" when it isn't running (p278).
			runsOn: textField(),
			// On an agent: a computer's Power Rating lost to viruses (p279): typed by hand, and those infecting it now.
			powerLost: countField(),
			viruses: new fields.ArrayField(new fields.SchemaField({ name: textField(), power: countField(), lost: countField() })),
			// On an agent: the programs a hacker's core commands uploaded to a computer, with who uploaded each, whether
			// it runs and whether it ever ran (a Virus's infection stays after it stops), and a computer a core command
			// powered down until its owner powers it up (p376).
			foreign: new fields.ArrayField(new fields.SchemaField({
				name: textField(), power: countField(), kind: textField(), by: textField(),
				running: new fields.BooleanField({ required: true, initial: false }),
				ran: new fields.BooleanField({ required: true, initial: false })
			})),
			poweredDown: new fields.BooleanField({ required: true, initial: false }),
			// On an agent: the optics a pair of goggles carries, each working as the standalone sight (p279): night vision,
			// telescopic vision and thermal imaging (module/actions/field-gear.js).
			optics: new fields.SetField(new fields.StringField({ required: true, blank: false, choices: GOGGLE_OPTICS })),
			// On an agent: Skill training's ranks by skill (p284), and the temporary feat Feat training gave (p283).
			trainingRanks: new fields.ArrayField(new fields.SchemaField({ skill: textField(), ranks: countField({ max: 10 }) })),
			trainingFeat: textField()
		};
	}

	/**
	 * A pick whose kind is read from its name keeps it when renamed (F-227): a cover identity given its own name is still
	 * one (p288).
	 * @override
	 */
	async _preUpdate(changes, options, user) {
		const name = changes.name;
		const kept = typeof name === "string" && keptKind({ stored: this._source.gearKind, changed: changes.system?.gearKind, from: this.parent?.name ?? "", to: name });
		if (kept) {
			changes.system ??= {};
			changes.system.gearKind = kept;
		}
		return super._preUpdate(changes, options, user);
	}

	/** A computer at a Power Rating of 0 or less is broken until it's repaired (p278). */
	get condition() {
		const condition = super.condition;
		return condition === "intact" && this.powerBroken ? "broken" : condition;
	}

	/** @override */
	get idle() {
		return super.idle || (this.software && !this.runsOn) || (this.computer && this.poweredDown);
	}

	/** @override */
	prepareDerivedData() {
		super.prepareDerivedData();
		const { size, hands } = parseSizeHands(this.sizeHands);
		Object.assign(this, { sizeCategory: size, hands });
		this.save = parseNumber(this.damageSave);
		// A battery that recharges while the item is off, as its own rule says (the security drone, p233; M120), or free
		// while plugged in (Table 4.9 †, p229; M140).
		const own = upgradeEffects([], { own: this.rules });
		this.batteryLife = pluggedRecharging(selfRecharging(parseBattery(this.battery), own.rechargeOff), own.rechargePlugged);
		// Computer, software (and which program), jammer or resource pick: as entered, or by name (p278–279, p283–290).
		Object.assign(this, gearKindOf(this.gearKind, this.parent?.name));
		// The printed Power Rating, which Optimize checks and their saves read (p122, p129).
		this.basePower = powerNumber(this.powerRating);
		// An ability's boost for the scene or mission (Custom 'Ware, Perfect Cover, p37–38, p76), to 10 at most.
		const boosts = this.parent?.flags?.[SYSTEM_ID]?.[BOOST_FLAG];
		const boosted = boosts ? boostedPower(this.workedPower(this.basePower), activeBoost(boosts, epochs())) : this.workedPower(this.basePower);
		// What it gained as it was requested (Superior Documentation's cover identity, p211, M71), to 10 at most.
		const requested = Number(this.parent?.flags?.[SYSTEM_ID]?.[REQUESTED_FLAG]?.power) || 0;
		const worked = requested && Number.isFinite(boosted) ? boostedPower(boosted, requested) : boosted;
		// A computer loses Power Rating to viruses, and at 0 or less is broken (p278–279).
		const virusLost = (this.viruses ?? []).reduce((sum, virus) => sum + (virus.lost ?? 0), 0);
		const { power, broken } = this.computer ? computerPower(worked, this.powerLost + virusLost) : { power: worked, broken: false };
		this.powerValue = power;
		this.powerBroken = broken;
		applyMiniature(this);
	}
}

/**
 * A kit (p215–217): Grade I removes the no-gear penalty from checks with its
 * Gear tag, II adds +1, III also raises the result cap by 5. Any pick of
 * Caliber I, II or III buys a kit of that grade or lower, in any category.
 */
export class KitModel extends GearItemModel {
	static defineSchema() {
		return {
			...super.defineSchema(),
			// The name the checks' Gear tags use, e.g. "Forensics Kit" (module/rules/checks-table.js).
			kit: textField(),
			grade: new fields.NumberField({ required: true, nullable: false, integer: true, initial: 1, choices: [1, 2, 3] }),
			// Size as printed ("Small"); a non-portable kit stays where it's set up.
			size: textField(),
			portable: new fields.BooleanField({ required: true, initial: true })
		};
	}

	/** @override */
	prepareDerivedData() {
		super.prepareDerivedData();
		// The Size letter, for a gadget housing (Table 4.66, p280).
		this.sizeCategory = parseSizeName(this.size);
		// Another kit it serves as (First Aid Kit III's Surgery Kit I, p216; M145), or null.
		const also = upgradeEffects([], { own: this.rules ?? [] }).alsoKit;
		this.alsoKit = also?.kit ? { kit: String(also.kit), grade: Number(also.grade) || 1 } : null;
		applyMiniature(this);
	}
}

/**
 * A gadget Mechanism (Table 4.10, p230–231). Each costs 1 Gadget pick and
 * goes into a Housing: any Common Item or other pick of Nuisance Size or
 * larger, which Table 4.66 limits to a number of Mechanisms (p280).
 */
export class MechanismModel extends GearItemModel {
	static defineSchema() {
		return {
			...super.defineSchema(),
			...electronicFields(),
			...standingFields(),
			// On an agent: the owned item it's built into, or the name of a Common Item.
			housing: textField(),
			// On an agent: the housing's Size, for one with none on record (a Common Item, armor) or to overrule it (Table 4.66).
			housingSize: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...SIZE_ORDER] }),
			// On an agent: what was chosen when it was requested (module/rules/gadgets.js MechanismKind `choice`): an
			// attribute, a skill, a damage type, a check, the item it shields or miniaturizes; a Sensor mask names 2.
			choice: textField(),
			secondChoice: textField(),
			// On an agent: lost to one of the gadget's failed Damage saves (p281).
			lost: new fields.BooleanField({ required: true, initial: false })
		};
	}

	/** A Mechanism lost to a failed Damage save is gone (p281). */
	get condition() {
		return this.lost ? "destroyed" : super.condition;
	}

	/** A † Mechanism that's left on does nothing while it's off (p280); a dry battery switches it off too. */
	get idle() {
		return super.idle || Boolean(this.mechanism?.standing && !this.power?.on);
	}

	/** @override */
	prepareDerivedData() {
		super.prepareDerivedData();
		this.mechanism = mechanismKind(this.parent?.name);
		const battery = parseBattery(this.battery);
		// An EMP can't run on past its battery life without a recharge (Table 4.10 ††, p230–231; M137).
		this.batteryLife = battery && this.mechanism?.noOverrun ? { ...battery, noOverrun: true } : battery;
		this.basePower = powerNumber(this.powerRating);
		this.powerValue = this.workedPower(this.basePower);
		// A Damage save boost's column is what it adds to the gadget's save (p281), not a save of its own.
		this.saveBoost = parseNumber(this.damageSave);
	}
}

/**
 * A weapon (Tables 4.29–4.59). Its category decides the proficiency, key
 * attribute, untrained penalty, Damage save and fire modes (Table 4.77).
 * Vehicle weapons are bought with vehicle upgrades (`upgradeCost`, p248).
 */
export class WeaponModel extends GearItemModel {
	static defineSchema() {
		return {
			...super.defineSchema(),
			category: new fields.StringField({ required: true, initial: "blunt", choices: Object.keys(WEAPON_CATEGORIES) }),
			damage: textField(),
			// Error/threat as printed, e.g. "1–2/19–20".
			errorThreat: textField(),
			// Ammunition codes, e.g. "20M8, 30M5" (p225).
			ammo: textField(),
			recoil: textField(),
			range: textField(),
			sizeHands: textField(),
			// e.g. "AP (2), TRP (+2)" (p303–304).
			qualities: textField(),
			// The kind of animation it plays, where its category can't tell (a blowgun from a bola): a key of EFFECT_ROWS
			// (module/rules/effect-catalogue.js), or blank for its category's.
			animation: textField(),
			// Melee and hurled sub-category, e.g. "KN" for knife (p227). A vehicle weapon's
			// type instead, which sets its proficiency and untrained penalty (VEHICLE_WEAPON_TYPES).
			subCategory: textField(),
			// Upgrades that come with the weapon (Upg).
			upgrades: countField(),
			// Vehicle weapons: upgrades the weapon costs, and installation time (Table 4.29).
			upgradeCost: countField(),
			time: textField(),
			// On an agent: the vehicle it's installed in.
			installedIn: textField(),
			// On an agent: which ammo code the pick came with (p225), the shots in the weapon and
			// the reloads left in the stockpile that came with it (null is full), with its partly
			// used magazines, and the owned ammunition item loaded now ("" for that first stockpile).
			ammoChoice: countField(),
			shots: ammoLeftField(),
			reloads: ammoLeftField(),
			partials: partialsField(),
			loadedAmmo: textField(),
			// On an agent: a new id each time the weapon is reloaded or refilled, so an attack card
			// deleted later gives its shots back only to the magazine they came from.
			magazine: textField(),
			// On an agent (M146): a twin-magazine weapon's other magazine, as the first three are kept (the Truvelo
			// Neostead, p312), switched in by swapping them; and a revolving launcher's rounds in the order they were loaded,
			// each by its stockpile ("" the one it came with), of which the last `shots` are still in it (p316).
			secondShots: ammoLeftField(),
			secondAmmo: textField(),
			secondMagazine: textField(),
			chambers: new fields.ArrayField(new fields.StringField({ required: true, blank: true, initial: "" })),
			// On an agent: an owned ammunition item saying what the first stockpile is, when it isn't
			// standard, e.g. a pistol's non-lethal rounds or a launcher's HE (p322).
			stockpileAmmo: textField(),
			// On an agent: an overheating weapon's run of Full Auto rounds and the error range it gained (module/rules/gear-rules.js heatAfter, p304).
			heat: new fields.ObjectField({ required: true, nullable: true, initial: null }),
			// On an agent or NPC: stowed, drawn (in hand) or dropped on the ground (module/rules/readiness.js, p358).
			ready: new fields.StringField({ required: true, initial: "stowed", choices: READINESS }),
			// An explosive's form when its name doesn't say it: a pre-made charge or mine, a raw explosive or a bomb (p314).
			explosive: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", "charge", "raw", "bomb"] }),
			// A towable or tripod-mountable vehicle weapon acquired towed or on a tripod, for a share more (p304).
			mount: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...Object.keys(WEAPON_MOUNTS)] }),
			// On an agent: the full reloads installed with a hardpoint-mounted weapon, each on a hardpoint of its own (p303).
			hardpointReloads: countField(),
			// On an agent or NPC: a weapon that comes apart (a mortar, p317) taken apart, and the half actions spent so far
			// assembling it or taking it apart (module/actions/field-gear.js).
			apart: new fields.BooleanField({ required: true, initial: false }),
			assemblySpent: countField(),
			// On an agent or NPC (module/actions/weapon-quirks.js, M81): a weapon switched to its other way of working (a
			// SPAS-12's pump action, p312); and a spring that needs winding since the last reload, with the full actions
			// spent winding it so far (a Striker, p312).
			switched: new fields.BooleanField({ required: true, initial: false }),
			unwound: new fields.BooleanField({ required: true, initial: false }),
			windSpent: countField(),
			// A melee weapon scaled for a Small or Large character (p302): Size, threat range and damage change.
			scale: new fields.StringField({ required: true, blank: true, initial: "", choices: WEAPON_SCALES }),
			// On an agent or NPC (M119): the rifle an underbarrel launcher is mounted on, and whether its detachable stock is
			// fitted so it fires alone (p272, p316).
			mountedOn: textField(),
			standalone: new fields.BooleanField({ required: true, initial: false }),
			// A flamethrower's fuel: napalm, or gasoline or another field fuel (p315).
			fuel: new fields.StringField({ required: true, blank: true, initial: "", choices: FLAMETHROWER_FUELS }),
			// Critical hits it has suffered since it was last repaired: the first costs it its ornament (p304; M121).
			criticalsTaken: countField()
		};
	}

	/**
	 * The underbarrel launchers mounted on this weapon on its owner (p272; M119).
	 * @returns {Item[]}
	 */
	get mountedLaunchers() {
		const id = this.parent?.id;
		const items = this.parent?.parent?.items;
		if (!id || !items) return [];
		return items.filter((item) => item.type === "weapon" && item.system.mountedOn === id && underbarrelLauncher(item.name));
	}

	/**
	 * A different ammo code is a different weapon model, so it comes full.
	 * @override
	 */
	async _preUpdate(changes, options, user) {
		const system = changes.system ?? {};
		const changed = (key) => (key in system) && (system[key] !== this._source[key]);
		if (changed("ammo") || changed("ammoChoice")) {
			// A form sends every field, so only counts typed along with the change stand.
			if (!changed("shots")) system.shots = null;
			if (!changed("reloads")) system.reloads = null;
			system.partials = [];
		}
		return super._preUpdate(changes, options, user);
	}

	/** @override */
	prepareDerivedData() {
		super.prepareDerivedData();
		const category = WEAPON_CATEGORIES[this.category];
		const ranges = parseErrorThreat(this.errorThreat);
		const printedSize = parseSizeHands(this.sizeHands);
		const hands = printedSize.hands;
		// Scaled for a Small or Large character, a melee weapon's Size, threat range and damage change (p302).
		this.weaponScale = SCALED_CATEGORIES.includes(this.category) ? this.scale : "";
		const scaled = scaledWeapon({ sizeCategory: printedSize.size, threatRange: ranges.threat }, this.weaponScale);
		const size = scaled.sizeCategory;
		this.damageText = scaledDamage(this.damage, this.weaponScale);
		this.hands = hands;
		this.threatRange = scaled.threatRange;
		this.ammoOptions = parseAmmo(this.ammo);
		// An NPC's weapon holds the stockpiles it carries (p447; M125). Items are prepared before their actor, so read its source.
		const owner = this.parent?.actor;
		const stockpiles = owner?.type === "npc"
			? npcStockpiles({ special: owner._source.system?.category === "special" || owner._source.system?.promoted === true, extra: owner._source.system?.equipment?.ammo }) : 1;
		this.ammoState = ammoState(chosenAmmo(this.ammoOptions, this.ammoChoice), { shots: this.shots, reloads: this.reloads, partials: this.partials, stockpiles });
		// The weapon's own rules may set its proficiency and key attribute apart from its category's, and switch them with
		// how it's used (pepper spray, the ranged stun gun, p252; M137). Read after its effects below.
		this.proficiency = category.proficiency;
		this.attribute = category.attribute;
		// What an explosive is, from the form entered or its name (p314).
		this.explosiveForm = this.category === "explosive" ? explosiveForm(this.parent?.name, this.explosive) : null;
		// What sets off a charge or mine, which comes with its own detonator, and whether it sprays one way (p314).
		this.chargeTriggers = this.explosiveForm === "charge" ? chargeTriggers(this.parent?.name) : [];
		this.directional = this.category === "explosive" && directional(this.parent?.name);
		this.save = category.save;
		// The columns as printed, then as the weapon's own rules and the upgrades installed in it leave them
		// (Table 4.60, p317–321). The printed qualities stay in `qualities`; `qualityList` is what the rules read.
		const printed = parseQualities(this.qualities);
		const effects = upgradeEffects(this.installedUpgrades, { caliber: this.caliber, own: this.rules, context: { switched: this.switched } });
		this.attackAs = attackAsOf(effects.attackAs, { proficiencies: PROFICIENCIES, attributes: ATTRIBUTES });
		if (this.attackAs) {
			this.proficiency = this.attackAs.proficiency;
			this.attribute = this.attackAs.attribute;
		}
		const upgraded = upgradedWeapon({
			category: this.category, subCategory: this.subCategory, qualityList: printed, recoil: parseNumber(this.recoil), errorRange: ranges.error,
			increment: parseRange(this.range).increment, sizeCategory: size, fuel: this.category === "flamethrower" ? this.fuel : ""
		}, effects);
		// A critical hit it suffered costs it its ornament until a Repair check restores it (p304; M121).
		const scarred = scarredQualities(upgraded.qualityList, this.criticalsTaken);
		this.qualityList = scarred.qualities;
		this.lostQualities = scarred.lost;
		this.upgradedQualities = scarred.lost.length ? qualitiesText(scarred.qualities) : upgraded.qualities;
		this.qualitiesChanged = this.upgradedQualities !== qualitiesText(printed);
		this.errorRange = upgraded.errorRange;
		// An underbarrel launcher mounted on it cuts its Recoil by the launcher's weight, rounded up, or the Masterkey's 6
		// (p272, p312; M119).
		const launchers = this.mountedLaunchers;
		const launcherCut = launchers.reduce((sum, item) => sum + underbarrelRecoilCut({ name: item.name, weight: item.system.weight }), 0);
		this.recoilValue = upgraded.recoil == null || !launcherCut ? upgraded.recoil : Math.max(0, upgraded.recoil - launcherCut);
		this.launcherRecoilCut = launcherCut;
		// An underbarrel launcher, and whether it may fire: mounted, or with its detachable stock fitted (p272, p316).
		const launcher = underbarrelLauncher(this.parent?.name);
		this.launcher = launcher ? { hosts: launcher.hosts, stock: Boolean(launcher.stock) } : null;
		// The rifle it's mounted on, while its owner still has it: a host deleted or given away leaves the id behind.
		const host = launcher && this.mountedOn ? this.parent?.parent?.items?.get(this.mountedOn) : null;
		this.mountedHost = host?.type === "weapon" && host.id !== this.parent?.id ? host.id : "";
		this.mayFire = launcherMayFire({ name: this.parent?.name, mountedOn: this.mountedHost, standalone: this.standalone });
		this.rangeIncrement = upgraded.increment;
		this.sizeCategory = upgraded.sizeCategory;
		this.fireModes = upgraded.fireModes;
		this.locations = upgraded.locations;
		this.speedloader = upgraded.speedloader;
		// Readying it, seeing in the dark, bracing and assembling it, as its upgrades and own rules leave them (M49).
		this.handling = weaponHandling(effects);
		// Its one-off rules: a spring to wind, a pump action, slow Single-Shot fire, a suppressor, a lasting fire (M81).
		this.quirks = weaponQuirks(effects);
		// Two magazines, each holding its share of the code's shots, switched between (p312; M146); a cylinder's rounds,
		// the next first (p316; M146).
		this.otherMagazine = null;
		if (this.quirks.twin && this.ammoState?.tracked) {
			const option = chosenAmmo(this.ammoOptions, this.ammoChoice);
			const [first, second = first] = ammoTubes(option);
			this.ammoState = ammoState({ ...option, shots: first }, { shots: this.shots, reloads: this.reloads, partials: this.partials, stockpiles });
			const other = ammoState({ ...option, shots: second }, { shots: this.secondShots, reloads: this.reloads, partials: this.partials, stockpiles });
			this.otherMagazine = { loaded: other.loaded, capacity: other.capacity, ammo: this.secondAmmo };
		}
		this.cylinder = this.quirks.cylinder && this.ammoState?.tracked ? cylinderRounds(this.chambers, this.ammoState.loaded, this.loadedAmmo) : null;
		applyUpgradeWeight(this, effects);
		// A launcher's missiles, rockets or grenades weigh apart from it, as its own rules say (its roundWeight effect): those
		// loaded and in the stockpile it came with (p272–273; M119).
		this.roundWeight = Math.max(0, Number(effects.roundWeight) || 0);
		const rounds = this.roundWeight > 0 && this.ammoState ? (this.ammoState.loaded ?? 0) + (this.ammoState.feed === "supply" ? this.ammoState.reloads ?? 0 : 0) : 0;
		if (rounds) this.carriedWeight = Math.round((this.carriedWeight + rounds * this.roundWeight) * 10) / 10;
		// Rugged and fragile change the weapon's Damage saves (p304).
		if (this.save != null) this.save += qualitySaveBonus(this.qualityList, this.sizeCategory);
		// Towed costs 25% more, a tripod 10%, rounded up, for a weapon with the quality that allows it (p304).
		this.mounts = mountsFor(this.qualityList);
		const mount = this.mounts.includes(this.mount) ? this.mount : "";
		this.mountedCost = mountedPrice(this.upgradeCost, mount);
		this.mountedStreetValue = mountedStreetValue(this.streetValue, mount);
		// A hardpoint-mounted weapon takes 1 hardpoint, and 1 more for each full reload installed with it (p303); a
		// cruise missile takes 2 for each (p300).
		this.fullReloads = fullReloads(chosenAmmo(this.ammoOptions, this.ammoChoice));
		this.hardpoints = hardpointsNeeded({
			qualities: this.qualityList, reloads: Math.min(this.hardpointReloads, this.fullReloads), each: effects.hardpointsEach ?? 1
		});
		applyMiniature(this);
	}
}

/**
 * Whether an item's model is of something worn on its own, as it's stored.
 * @param {GearItemModel} model
 * @returns {boolean}
 */
const isWorn = (model) => wearableGear({ type: model.parent?.type, target: model._source.target, slot: model._source.slot });

/**
 * Armor and protective gear added to an agent starts worn, and so carried, unless something worn already takes its slot
 * (module/rules/carrying.js). An agent made with its items in hand (a premade, an import) keeps them as they came.
 * Pieces added together (a kit, a drop of several) share their creation's options, which remember the slots the batch
 * has filled, so only the first in each slot starts worn.
 * @param {ArmorModel|UpgradeModel} model The item's system data, before it's created.
 * @param {object} options The creation's options, one object for the whole batch.
 */
function wearOnArrival(model, options) {
	const holder = model.parent?.parent;
	const slot = model._source.slot;
	if (holder?.type !== "agent" || !isWorn(model) || model._source.installedIn) return;
	if (!holder.isToken && !holder.collection?.has(holder.id)) return;
	if (!BATCH_WORN.has(options)) BATCH_WORN.set(options, new Set());
	const batch = BATCH_WORN.get(options);
	const wornSlots = [...batch, ...holder.items.filter((item) => item.system?.worn && item.system.slot).map((item) => item.system.slot)];
	if (model._source.worn || startsWorn(slot, wornSlots)) {
		batch.add(slot);
		if (!model._source.worn) model.updateSource({ worn: true, carried: true });
	}
}

/** Each creation batch's slots filled so far, by its options object (wearOnArrival). */
const BATCH_WORN = new WeakMap();

/**
 * Armor and protective gear (Table 4.13): type, DR, resistances, Defense and
 * armor check penalties, Speed and the Notice/Search DC to spot it.
 */
export class ArmorModel extends GearItemModel {
	static defineSchema() {
		return {
			...super.defineSchema(),
			slot: new fields.StringField({ required: true, initial: "armor", choices: ARMOR_SLOTS }),
			// P, M or F; blank for helmets, shields and other protective gear.
			armorType: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...Object.keys(ARMOR_TYPES)] }),
			...armorColumnFields(),
			upgrades: countField(),
			// Whether it accepts trauma plates (Table 4.13 **, p235; M120).
			traumaPlates: new fields.BooleanField({ required: true, initial: false }),
			// On an agent: whether it's being worn.
			worn: new fields.BooleanField({ required: true, initial: false }),
			// On an agent or NPC: what's worn over it to hide it, clothing or an overcoat (p227, module/rules/field-gear.js).
			under: new fields.StringField({ required: true, blank: true, initial: "", choices: COVER_LAYERS }),
			// On an agent: a sealed suit's breach, as the damage that breached it (the DC to re-seal it, 0 while sealed),
			// and the minutes of air it has used or lost (p286).
			breach: countField(),
			airUsed: new fields.NumberField({ required: true, nullable: false, min: 0, initial: 0 }),
			// On an agent: unbuckled by an opponent's Manipulate Opponent's Gear, until a half action adjusts it (p359).
			unbuckled: new fields.BooleanField({ required: true, initial: false }),
			// On an agent: the character armor made for one wearer was made for, which nobody else can wear (a hobbyist's
			// plate harness, p286; M146). Blank fits anyone.
			fittedTo: textField()
		};
	}

	/** Made for one wearer, and that's not the character holding it (p286; M146). */
	get foreign() {
		const holder = this.parent?.parent;
		return Boolean(this.fittedTo && holder && this.fittedTo !== holder.id);
	}

	/**
	 * Armor made for one wearer is made for whoever first has it, unless it was made for someone already (p286; M146).
	 * @override
	 */
	async _preCreate(data, options, user) {
		if ((await super._preCreate(data, options, user)) === false) return false;
		const holder = this.parent?.parent;
		if (holder?.type === "agent" && !this._source.fittedTo && upgradeEffects([], { own: this._source.rules ?? [] }).fittedWearer) {
			this.updateSource({ fittedTo: holder.id });
		}
		wearOnArrival(this, options);
	}

	/** @override */
	static migrateData(source) {
		// The scaffold stored DR as a number.
		if (typeof source.damageReduction === "number") source.damageReduction = String(source.damageReduction);
		return super.migrateData(source);
	}

	/** @override */
	prepareDerivedData() {
		super.prepareDerivedData();
		deriveArmorColumns(this);
		// Weight reduction lightens it (p287).
		const upgrades = this.installedUpgradeItems;
		const installed = upgrades.map(upgradeWithRules);
		if (installed.some((upgrade) => upgrade.rules.length)) applyUpgradeWeight(this, upgradeEffects(installed, { caliber: this.caliber }));
		// A sealed suit's air, and while it's breached, what's left of its protection (p286).
		const sealed = sealedSuit({ rules: this.rules, breach: this.breach, airUsed: this.airUsed, dr: this.dr, resistanceList: this.resistanceList });
		this.sealed = sealed.sealed;
		this.airMinutes = sealed.air;
		this.airLeft = sealed.airLeft;
		this.airOnDemand = sealed.onDemand;
		if (sealed.breached) Object.assign(this, { dr: sealed.dr, resistanceList: sealed.resistanceList });
		// Unbuckled in a grapple, it protects with ½ its DR, rounded down (p359). `buckledDr` is what it gives once
		// adjusted: the loadout halves that together with the upgrades built into it (module/rules/gear.js).
		this.buckledDr = this.dr;
		if (this.unbuckled && this.dr) this.dr = unbuckledDr(this.dr);
		// Whether it shows under what's worn over it, and the Notice/Search DC to spot it (p227), with the upgrades built
		// into it (Table 4.14, p235; M198).
		// Personal tailoring fitted to someone else gives none of its columns (p287), as in the loadout. Read from source
		// data, since the upgrades may not be prepared yet.
		const noticeDcs = upgrades
			.filter(({ system }) => !system.slot && !(system.foreign && upgradeEffects([], { own: system._source.rules ?? [] }).fittedWearer))
			.map((item) => item.system.noticeDc);
		this.spotColumn = upgradedNoticeDc(this.noticeDc, noticeDcs);
		this.concealment = armorConcealment({ noticeDc: this.spotColumn, armorType: this.armorType, under: this.under });
		applyMiniature(this);
	}
}

/** One vehicle kind's price, time and Complexity for a vehicle upgrade (Table 4.28). */
function upgradeVariantField() {
	return new fields.SchemaField({ streetValue: textField(), time: textField(), complexity: textField() });
}

/**
 * An upgrade for a weapon, armor or a vehicle (Tables 4.14, 4.28, 4.60 and
 * the detonators of 4.61). It costs upgrades rather than picks, isn't bound
 * to the mission's Caliber, and stays with the item it came with (p214).
 * Table 4.14 mixes true upgrades, installed in a piece of armor or protective
 * gear to change its columns, with helmets, shields and other protective gear
 * worn on their own (p286–288); those have a `slot`.
 */
export class UpgradeModel extends GearItemModel {
	static defineSchema() {
		return {
			...super.defineSchema(),
			// Armor upgrades worn on their own: the slot they take, and on an agent, whether they're worn.
			slot: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...ARMOR_SLOTS] }),
			worn: new fields.BooleanField({ required: true, initial: false }),
			// Those worn on their own: what's worn over them to hide them (p227; M198).
			under: new fields.StringField({ required: true, blank: true, initial: "", choices: COVER_LAYERS }),
			// Upgrades aren't bound to the mission's Caliber (p214).
			caliber: countField({ initial: 0, max: 5 }),
			target: new fields.StringField({ required: true, initial: "weapon", choices: UPGRADE_TARGETS }),
			// Upgrades it uses up.
			cost: countField({ initial: 1 }),
			// Weapons: what it fits and where it goes (optics, rail, underbarrel…).
			availableFor: textField(),
			location: textField(),
			time: textField(),
			// Vehicles: the table's group, e.g. "Engine Modifications", and each vehicle kind's columns.
			group: textField(),
			ground: upgradeVariantField(),
			air: upgradeVariantField(),
			water: upgradeVariantField(),
			// Vehicles: what was chosen as it went in: camouflage's terrain or weatherproofing's hazard (p298–299).
			choice: textField(),
			// Armor upgrades change these columns.
			...armorColumnFields(),
			// Detonators have weapon columns.
			damage: textField(),
			errorThreat: textField(),
			sizeHands: textField(),
			qualities: textField(),
			// On an agent: the owned item it's installed on, and the character it was fitted to as it went in, whose
			// grips and stocks help only them (p318).
			installedIn: textField(),
			fittedTo: textField(),
			// What a Modify critical failure left owing (p129, p142; M140): its materials are lost and must be paid for
			// again before it's tried again; 0 when it had no price on record. Null when nothing is owed.
			materialsLost: new fields.NumberField({ required: true, nullable: true, initial: null, integer: true, min: 0 }),
			// Vehicles: the full loads of fuel used from a fuel upgrade's 2 (Table 4.28, p247; M140).
			loadsUsed: countField()
		};
	}

	/** Fitted to a character other than the one holding it: a custom grip's or stock's penalty is theirs (p318). */
	get foreign() {
		const holder = this.parent?.parent;
		return Boolean(this.fittedTo && holder && this.fittedTo !== holder.id);
	}

	/**
	 * An upgrade that arrives installed is fitted to whoever has it, unless it was fitted to someone already. Protective
	 * gear worn on its own (a helmet, a shield) starts worn, as armor does.
	 * @override
	 */
	async _preCreate(data, options, user) {
		if ((await super._preCreate(data, options, user)) === false) return false;
		const holder = this.parent?.parent;
		if (holder && this._source.installedIn && !this._source.fittedTo) this.updateSource({ fittedTo: holder.id });
		wearOnArrival(this, options);
	}

	/**
	 * Installing an upgrade fits it to its holder, unless it was fitted to someone already (p318).
	 * @override
	 */
	async _preUpdate(changes, options, user) {
		const system = changes.system ?? {};
		const holder = this.parent?.parent;
		if (holder && system.installedIn && !this._source.fittedTo && !("fittedTo" in system)) system.fittedTo = holder.id;
		return super._preUpdate(changes, options, user);
	}

	/** @override */
	get defaultCategory() {
		return { weapon: "W", armor: "S", vehicle: "V" }[this.target];
	}

	/** @override */
	prepareDerivedData() {
		super.prepareDerivedData();
		if (this.target === "armor") deriveArmorColumns(this);
		// Protective gear worn on its own has a Notice/Search DC of its own (Table 4.14, p235; M198).
		this.concealment = this.target === "armor" && this.slot ? armorConcealment({ noticeDc: this.noticeDc, under: this.under }) : null;
		// A detonator or blasting cap of Table 4.61, from its name (p276, p315); null for any other upgrade.
		this.detonator = detonatorOf(this.parent?.name);
	}
}

/**
 * Ammunition (Table 4.62): what it's for, what it does to damage, ranges and
 * qualities, and its cost per stockpile in upgrades or Common Items, e.g.
 * "1/3" (p321–322).
 */
export class AmmunitionModel extends GearItemModel {
	static defineSchema() {
		return {
			...super.defineSchema(),
			caliber: countField({ initial: 0, max: 5 }),
			availableFor: textField(),
			damage: textField(),
			errorThreat: textField(),
			qualities: textField(),
			// Upgrades / Common Items per stockpile.
			cost: textField(),
			// One of a weapon's first-stockpile choices (p322).
			firstStockpile: new fields.BooleanField({ required: true, initial: false }),
			// On an agent: stockpiles held, and the weapon they're for.
			stockpiles: countField({ initial: 1 }),
			weapon: textField(),
			// On an agent: whether they were paid for with upgrades or this mission's Common Items (p322).
			paidWith: new fields.StringField({ required: true, initial: "upgrades", choices: AMMO_PAYMENTS }),
			// Reloads left across those stockpiles, or null for all of them, and partly used
			// magazines set aside (module/rules/ammo.js).
			reloads: ammoLeftField(),
			partials: partialsField(),
			// What it does to an attack (p322–323): "" reads it from the name.
			kind: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...Object.keys(AMMO_KINDS)] }),
			load: new fields.StringField({ required: true, blank: true, initial: "", choices: AMMO_LOADS })
		};
	}

	/** @override */
	prepareDerivedData() {
		super.prepareDerivedData();
		const [upgrades, commonItems] = parsePair(this.cost);
		this.costParts = { upgrades, commonItems };
		this.qualityList = parseQualities(this.qualities);
		// The kind and load chosen, or else what the name says (p322–323).
		const named = ammoKind(this.parent?.name, this.availableFor);
		this.ammoKind = this.kind || named.kind;
		this.ammoLoad = this.load || named.load;
	}
}

/**
 * The vehicle columns (Tables 4.16–4.27, key on p225–227), shared by the
 * vehicle item an agent picks and the vehicle actor on the map.
 */
export function vehicleStatFields() {
	return {
		vehicleType: new fields.StringField({ required: true, initial: "standardGround", choices: VEHICLE_TYPES }),
		// Size and footprint, e.g. "L (2×3)".
		size: textField(),
		// Crew + passengers, e.g. "1+4".
		occupancy: textField(),
		accelerationTurning: textField(),
		mph: textField(),
		defenseSave: textField(),
		upgrades: countField(),
		cargo: textField(),
		rangeFuel: textField(),
		qualities: textField(),
		// The deepest it can travel, e.g. "500 ft.": a submarine's and the submersible sled's (Tables 4.24 †, 4.27 *, p244, p246).
		maxDepth: textField()
	};
}

/**
 * The upgrades and Mechanisms in a vehicle, in sheet order, as upgradedVehicle reads them (p298–299, p283): each
 * one's "item" effects and what was chosen as it went in. Broken or destroyed ones do nothing (p226).
 * @param {Iterable<Item>} items Its owner's items, or a vehicle actor's own.
 * @param {(item: Item) => boolean} inVehicle Which of them are in it.
 * @returns {import("../rules/vehicle-upgrades.js").InstalledUpgrade[]}
 */
export function vehicleUpgradesIn(items, inVehicle) {
	return [...(items ?? [])]
		.filter((item) => ["upgrade", "mechanism"].includes(item.type) && inVehicle(item) && (item.system.condition ?? "intact") === "intact")
		.sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0))
		.map((item) => ({ name: item.name, effects: upgradeEffects([{ name: item.name, rules: item.system.rules ?? [] }]), choice: item.system.choice ?? "" }));
}

/**
 * Derived vehicle numbers from the printed columns, and what its upgrades make of them (module/rules/vehicle-upgrades.js):
 * its Ratings, MPH, range, Damage save bonus and qualities, and where its weapons can go. The printed `qualities`
 * stay; `upgradedQualities` is set when the upgrades change them.
 * @param {object} system A vehicle item's or actor's system data.
 * @param {import("../rules/vehicle-upgrades.js").InstalledUpgrade[]} [upgrades]
 * @param {object} [columns=system] The text columns to read, when they aren't the printed ones: a tractor-trailer's
 *   with its sleeper cab and trailers (module/rules/vehicle-upgrades.js optionedColumns; M120).
 */
export function deriveVehicleStats(system, upgrades = [], columns = system) {
	const [acceleration, turning] = parsePair(columns.accelerationTurning);
	const [cruise, top] = parsePair(columns.mph);
	const [defense, save] = parsePair(columns.defenseSave);
	const { size, footprint } = parseVehicleSize(columns.size);
	const printed = parseQualities(columns.qualities);
	const { range, fuel } = parseRangeFuel(columns.rangeFuel);
	const upgraded = upgradedVehicle({ acceleration, turning, cruise, top, save, range, qualityList: printed, vehicleType: system.vehicleType }, upgrades);
	Object.assign(system, parseOccupancy(columns.occupancy), {
		fuel, sizeCategory: size, footprint, defense,
		// Its maximum depth in feet, from its own column or a submarine's Size column (p244, p246); null with none.
		maxDepthFeet: vehicleMaxDepth(system.maxDepth, columns.size),
		acceleration: upgraded.acceleration, turning: upgraded.turning, cruise: upgraded.cruise, top: upgraded.top,
		save: upgraded.save, range: upgraded.range, qualityList: upgraded.qualityList, printedQualityList: printed,
		upgradedQualities: upgrades.length && upgraded.qualities !== qualitiesText(printed) ? upgraded.qualities : "",
		// Weapon spots by Size, hardpoints (a hidden turret's apart), firmpoints (p283, p295–296, p299).
		mounts: vehicleMounts({ size, qualities: upgraded.qualityList, hidden: upgraded.hidden }),
		tireTurning: upgraded.tireTurning, raceTires: upgraded.raceTires, hasBoost: upgraded.accelerationBoost,
		// Snow tires and a police package's seat shield (p298–299; M146).
		snowTires: upgraded.snowTires, partitionDr: upgraded.partitionDr
	});
}

/**
 * A vehicle as a pick (Tables 4.16–4.27). A pick marked `perTeam` gives one
 * per team member (e.g. bicycles, p238).
 */
export class VehicleItemModel extends GearItemModel {
	static defineSchema() {
		return {
			...super.defineSchema(),
			...vehicleStatFields(),
			...standingFields(),
			perTeam: new fields.BooleanField({ required: true, initial: false }),
			// The option rows printed under it (a tractor-trailer's sleeper cab and trailers, Table 4.19, p240; M120): each
			// a key and the columns it prints (module/rules/vehicle-upgrades.js VehicleOption).
			optionRows: new fields.ArrayField(new fields.ObjectField()),
			// On an agent: the options taken, each for 1 of the vehicle's upgrades (Table 4.19 *): the sleeper cab, and what
			// each trailer towed is.
			sleeperCab: new fields.BooleanField({ required: true, initial: false }),
			trailers: new fields.SchemaField(Object.fromEntries(TRAILER_SLOTS.map((slot) => [slot,
				new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...TRAILER_KINDS] })])))
		};
	}

	/** @override */
	prepareDerivedData() {
		super.prepareDerivedData();
		// What's installed in it on its owner: upgrades, and Mechanisms with it as their Housing (p283, p298).
		const id = this.parent?.id;
		const items = id ? this.parent.parent?.items : null;
		// With its options taken, the columns are the rig's: the sleeper cab's and the trailers' rows (p240, p298; M120).
		const chosen = { sleeperCab: this.sleeperCab, trailers: this.trailers };
		this.equipped = this.optionRows.length ? optionedColumns(this, this.optionRows, chosen) : null;
		this.trailerLimit = trailerLimit(this.optionRows);
		this.trailersTowed = trailersTaken(this.trailers).slice(0, this.trailerLimit);
		this.optionUpgrades = optionUpgrades(chosen, this.optionRows);
		deriveVehicleStats(this, items ? vehicleUpgradesIn(items, (item) => (item.type === "upgrade" ? item.system.installedIn : item.system.housing) === id) : [],
			this.equipped ?? this);
	}
}

