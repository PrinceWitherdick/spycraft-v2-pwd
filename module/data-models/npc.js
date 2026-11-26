import { epochs, isImprovised, runningCombats } from "../actions/feat-rules.js";
import { conditionAddsOf } from "../actions/conditions.js";
import { markValues, marksInForce } from "../rules/feat-uses.js";
import { lentInForce } from "../rules/lent-feats.js";
import { LENT_TRAINING_FLAG, lentTrainingInForce } from "../rules/team-marks.js";
import { exertionBonuses } from "../rules/athletics.js";
import { CALTROPS_SPEED_FLAG, caltropsSpeed } from "../rules/weapon-handling.js";
import { windSlows } from "../rules/events.js";
import { actorWind } from "../actions/weather.js";
import { SYSTEM_ID } from "../system-id.js";
import { drivingOf } from "../actions/vehicle-feats.js";
import { classAbilityDefinition } from "../actions/class-abilities.js";
import { currentThreatLevel } from "../actions/threat-level.js";
import { partnerThreatLevel } from "../rules/partners.js";
import { ATTRIBUTES, CALIBERS, GEAR_TYPES, ORIGIN_TYPES, SKILLS } from "../config.js";
import { DEFAULT_DISPOSITION, DISPOSITION_ORDER, dispositionOrNeutral, friendlyStartSteps, startingDisposition } from "../rules/disposition.js";
import { ANIMAL_INT, EQUIPMENT_KINDS, NPC_ATTRIBUTE, NPC_CATEGORIES, NPC_GRADES, XP_ADJUSTMENT_LIMIT, deriveNpc, shiftedEquipment } from "../rules/npc.js";
import { activeCampaign } from "../actions/campaign.js";
import { NPC_QUALITIES, NPC_SIZE, PRESENCE_QUALITIES, mountHolds } from "../rules/npc-qualities.js";
import { EXPOSURE } from "../rules/mission.js";
import { standardHealthBar, toughLeft } from "../rules/crowd.js";
import { REGIONS } from "../rules/talk.js";
import { featCountByTree } from "../rules/feat-rules.js";
import { hostileStartSteps } from "../rules/standing.js";
import { DEFAULT_TIER, MAX_GRADE, MIN_GRADE, TIER_OFFSETS } from "../rules/npc-tables.js";
import { attributeDamageField, countField, exposureField, featStateFields, featUsesField, healthUpdate, htmlField, injuriesField, signedField, textField } from "./fields.js";
import { membershipField } from "./organization.js";
import { gearEntryOf } from "../rules/gear-rules.js";
import { carryingCapacity } from "../rules/gear.js";
import { natureField, personalShiftsField } from "./campaign-fields.js";
import { prepareOwnedGear } from "./gear.js";

const fields = foundry.data.fields;

/** Store keys for an item count per Caliber, "c1" to "c5". */
export const CALIBER_KEYS = Object.freeze(CALIBERS.map((caliber) => `c${caliber}`));

/**
 * A grade I–X; Wealth may also be 0, "None" (p445).
 * @param {object} [options]
 * @param {number} [options.initial=5]
 * @param {number} [options.min=1]
 */
function gradeField({ initial = 5, min = MIN_GRADE } = {}) {
	return new fields.NumberField({ required: true, nullable: false, integer: true, min, max: MAX_GRADE, initial });
}

/**
 * A Game Control character (p443–454): a standard NPC, special NPC or
 * animal, stored the way the book writes a stat block. Its grades, quality
 * entries, skilled skills and gear by Caliber are all that's typed; the
 * bonuses at the Threat Level, Size, Speed, DR, health, GC die and XP reward
 * are worked out by `deriveNpc` (module/rules/npc.js). Owned feats, Talent
 * and Specialty items count as those qualities.
 */
export class NpcModel extends foundry.abstract.TypeDataModel {
	static defineSchema() {
		return {
			category: new fields.StringField({ required: true, initial: "standard", choices: NPC_CATEGORIES }),
			// A type met in numbers, such as a squad (p445): it starts with a vehicle and may take group qualities.
			group: new fields.BooleanField({ initial: true }),
			// 0 follows the mission's Threat Level; anything else holds the NPC at that one.
			threatLevel: countField({ initial: 0, max: 20 }),
			tier: new fields.NumberField({
				required: true, nullable: false, integer: true, initial: DEFAULT_TIER,
				choices: Object.keys(TIER_OFFSETS).map(Number)
			}),
			// This member leads its squad, with the commander quality (p449).
			commander: new fields.BooleanField({ initial: false }),
			// The squad a commander leads, by actor id; empty when the commander is one of the squad's own tokens.
			squad: textField(),
			// Their superior, by actor id, whose incapacitation is a Morale trigger and toward whom their disposition counts (Table 2.38, p150; M117).
			leader: textField(),
			// How many people a standard NPC stands for: 10 or more are a crowd, with Table 2.7's one skill bonus (p103–104).
			crowd: countField(),
			// An animal's legs: 4 or more carry 50% more at each load (p349).
			legs: countField({ initial: 2, max: 100 }),
			grades: new fields.SchemaField(Object.fromEntries(NPC_GRADES.map((key) => [
				key, key === "wealth" ? gradeField({ initial: 0, min: 0 }) : gradeField()
			]))),
			// Scores the GC set with the superior and inferior attribute qualities.
			attributes: new fields.SchemaField(Object.fromEntries(ATTRIBUTES.map((key) => [
				key, new fields.SchemaField({ base: countField({ initial: NPC_ATTRIBUTE, max: 30 }) })
			]))),
			// Quality entries (module/rules/npc-qualities.js).
			qualities: new fields.ArrayField(new fields.SchemaField({
				key: new fields.StringField({ required: true, blank: false, initial: "aquatic" }),
				rank: signedField(1),
				choice: textField(),
				// A removable quality's item is lost, taking the quality it names with it (p450).
				lost: new fields.BooleanField({ initial: false }),
				// The drain (1st, 2nd…) that took it from a standard NPC, until that level is recovered; 0 if none (p343).
				drained: countField()
			})),
			// Levels drained (p342–343): a special NPC's Threat Level drops, a standard NPC's grades and qualities.
			drained: countField(),
			// The skilled quality (p452): one entry per skill.
			skilled: new fields.ArrayField(new fields.SchemaField({
				skill: new fields.StringField({ required: true, initial: "notice", choices: Object.keys(SKILLS) }),
				grade: gradeField(),
				focus: textField()
			})),
			// Weapons, gear picks and vehicles by Caliber, and extra ammunition stockpiles (p445–447).
			equipment: new fields.SchemaField({
				...Object.fromEntries(EQUIPMENT_KINDS.map((kind) => [kind, new fields.SchemaField(Object.fromEntries(
					CALIBER_KEYS.map((key) => [key, countField({ initial: key === "c1" ? 1 : 0 })])
				))])),
				ammo: countField()
			}),
			xpAdjustment: new fields.NumberField({
				required: true, nullable: false, integer: true, initial: 0, min: -XP_ADJUSTMENT_LIMIT, max: XP_ADJUSTMENT_LIMIT
			}),
			// Special NPCs only; damage taken is stored, as for agents.
			// Temporary vitality (Blood of Heroes, p84; M94), which a hit's vitality damage takes first and the combat's end clears.
			vitality: new fields.SchemaField({ damage: countField(), temp: countField() }),
			wounds: new fields.SchemaField({ damage: countField() }),
			// Standard NPCs and animals: damage this scene, which sets the Damage save's DC, and failures tough absorbed (p334).
			sceneDamage: countField(),
			toughUsed: countField(),
			// A standard construct's failed Damage saves, which break and destroy it as an item's do (p449, p226).
			failedSaves: countField(),
			stress: countField(),
			subdual: countField(),
			injuries: injuriesField(),
			// Promoted to a special NPC for the mission by the GC's 2 action dice (p400).
			promoted: new fields.BooleanField({ initial: false }),
			// In its alternate identity or form (p448).
			alternateForm: new fields.BooleanField({ initial: false }),
			// Standing in a terrain it's camouflaged for (p448).
			inTerrain: new fields.BooleanField({ initial: true }),
			// Reputation costs of abilities and resources it used this mission, and the exposure each counts as (p454).
			reputationCosts: new fields.ArrayField(new fields.SchemaField({
				cost: countField({ initial: 1 }),
				exposure: new fields.StringField({ required: true, initial: "incidents", choices: Object.keys(EXPOSURE) }),
				label: textField()
			})),
			// Saves made against its captivating, fearsome or horrific quality (npc-qualities.js PresenceRecord).
			presence: new fields.ArrayField(new fields.SchemaField({
				actor: new fields.StringField({ required: true, blank: false }),
				quality: new fields.StringField({ required: true, initial: "fearsome", choices: Object.keys(PRESENCE_QUALITIES) }),
				scope: new fields.StringField({ required: true, initial: "scene", choices: ["mission", "scene"] }),
				resisted: new fields.BooleanField({ initial: false })
			})),
			// The combat it last raged in, for feral (p449).
			feralCombat: textField(),
			// An animal's trainer, who gives its commands, and its riders (p447–453), by actor id: a mount carries 2 a Size
			// smaller, 4 two smaller and so on (p450; M144). The first rides it, and their Charisma feeds its Morale.
			trainer: textField(),
			rider: new fields.ArrayField(new fields.StringField({ required: true, blank: false })),
			// The agent whose animal partner it is, by actor id (Animal Partner, p203; M96): a special character at their
			// career level − 2, its vitality grade a step higher, spending their action dice.
			partner: textField(),
			// Where it guards on command (p449); an empty scene is no guard.
			guard: new fields.SchemaField({
				scene: textField(),
				x: new fields.NumberField({ required: true, nullable: false, initial: 0 }),
				y: new fields.NumberField({ required: true, nullable: false, initial: 0 })
			}),
			// Attribute damage (p19), and the cold and heat still being endured, which deal it (p336, p339).
			attributeDamage: attributeDamageField(),
			exposure: exposureField(),
			// How it feels about each agent and each other NPC, by actor id (p459); `start` is where the mission began, which
			// no shift may move more than 2 grades from.
			dispositions: new fields.ArrayField(new fields.SchemaField({
				actor: new fields.StringField({ required: true, blank: false }),
				grade: new fields.StringField({ required: true, initial: DEFAULT_DISPOSITION, choices: DISPOSITION_ORDER }),
				start: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...DISPOSITION_ORDER] }),
				// Grades gained only until the mission ends, as a Triumph's are (p99).
				temporary: signedField(),
				// Grades gained only until the scene ends, as an interrogation's Charm's are (p382).
				scene: signedField(),
				// The session in which a Triumph last moved this special NPC toward the agent, once a session (p99).
				triumphSession: countField(),
				// Shifts a social check made that end on their own terms (M27): with the scene or mission, or sooner
				// when the roller's next check of the kind fails or succeeds; Domination's `after` is set for good as it
				// ends (p121–141).
				holds: new fields.ArrayField(new fields.SchemaField({
					check: new fields.StringField({ required: true, blank: false }),
					steps: signedField(),
					lasts: new fields.StringField({ required: true, initial: "scene", choices: ["scene", "mission"] }),
					endsOn: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", "fail", "succeed"] }),
					after: signedField()
				}))
			})),
			// The mission count in which an ability last shifted its disposition without a check; once a mission (p459).
			automaticShift: countField(),
			// A villain has no disposition; shifts give others bonuses against it instead, until the scene ends (p460).
			personalShifts: personalShiftsField(),
			// Black and white's nature (p408), and whether the GC has made it immune to bribes (p123).
			nature: natureField(),
			honorable: new fields.BooleanField({ initial: false }),
			// What drives it and how it looks, a line each, as the NPC/Animal Record Sheet has them (p444–445, p495).
			motivation: textField(),
			appearance: textField(),
			// What it cares about: an agent who shares one may win it over more easily (p55).
			interests: new fields.SetField(new fields.StringField({ required: true, blank: false })),
			// Its home region, which sets a Communication check's DC and counts as a Cultures focus (p125).
			region: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...REGIONS] }),
			// The languages it speaks, under the optional Linguistics rule (p126).
			languages: new fields.SetField(new fields.StringField({ required: true, blank: false })),
			// Its feats' and class abilities' uses this round, scene, session… (module/rules/feat-uses.js).
			featUses: featUsesField(),
			...featStateFields(),
			// The organization it belongs to (p391), whose turning points help its boosts (p392).
			organization: membershipField(),
			notes: htmlField(),
			// Where a compendium NPC comes from, e.g. "Spycraft 2.0 Rulebook p455" (OGL §8).
			source: textField()
		};
	}

	/**
	 * NPCs from milestone M5 stored a special flag, a GC die kind, and typed
	 * tough, treacherous and DR. Their qualities say those now. Their Threat
	 * Level only labelled the typed bonuses, so they follow the mission's.
	 * @override
	 */
	static migrateData(source) {
		if (typeof source.special === "boolean" && !source.category) source.category = source.special ? "special" : "standard";
		if (source.stats && !source.grades) source.threatLevel = 0;
		// One rider's id, before a mount carried several (M144).
		if (typeof source.rider === "string") source.rider = source.rider ? [source.rider] : [];
		if (!Array.isArray(source.qualities) && ("kind" in source || "tough" in source || "dr" in source)) {
			const qualities = [];
			if (["minion", "henchman", "mastermind"].includes(source.kind)) qualities.push({ key: source.kind, rank: 1, choice: "" });
			if (source.tough > 0) qualities.push({ key: "tough", rank: source.tough, choice: "" });
			if (source.treacherous) qualities.push({ key: "treacherous", rank: 1, choice: "" });
			if (source.dr > 0) qualities.push({ key: "damageReduction", rank: source.dr, choice: "" });
			source.qualities = qualities;
		}
		return super.migrateData(source);
	}

	/**
	 * The update that sets a special NPC's current vitality or wounds (module/data-models/fields.js).
	 * @param {"vitality"|"wounds"} track
	 * @param {number} value
	 * @returns {object}
	 */
	healthUpdate(track, value) {
		return healthUpdate(this, track, value);
	}

	/** @returns {boolean} A character: it rolls checks and suffers stress and conditions. */
	get isCharacter() {
		return true;
	}

	/** @returns {"special"|"standard"} How it takes damage (module/actions/damage.js). */
	get damageKind() {
		return this.special ? "special" : "standard";
	}

	/** @returns {boolean} Villains ignore disposition (p459). */
	get dispositionImmune() {
		return (this.villain ?? "standard") !== "standard";
	}

	/**
	 * @param {string} actorId An agent's id, or another NPC's: every NPC feels something toward each character (p459).
	 * @returns {string} This NPC's disposition toward them; neutral until something shifts it (p459), or better toward
	 *   an agent whose class abilities make NPCs in their field start friendlier (p33, p39, p44, p87).
	 */
	dispositionToward(actorId) {
		const entry = this.dispositions.find((other) => other.actor === actorId);
		return entry ? dispositionOrNeutral(entry.grade) : this.startingDispositionToward(actorId);
	}

	/**
	 * Where this NPC's disposition toward a character starts before anything shifts it (p459): Neutral, or better
	 * for an agent's `friendlyStart` effects (Professional Recognition, Hacker Culture, Professional Courtesy), and
	 * worse for their `hostileStart` ones when this NPC holds the feats they name (the Marks, p192).
	 * @param {string} actorId
	 * @returns {string}
	 */
	startingDispositionToward(actorId) {
		const holder = globalThis.game?.actors?.get?.(actorId);
		if (holder?.type !== "agent" || !this.skills) return DEFAULT_DISPOSITION;
		const entries = holder.system.featEffects?.friendlyStart ?? [];
		const hostile = holder.system.featEffects?.hostileStart ?? [];
		if (!entries.length && !hostile.length) return DEFAULT_DISPOSITION;
		const better = entries.length ? friendlyStartSteps(entries, { npcSkills: this.skills, holderSkills: holder.system.skills, fields: holder.system.featEffects?.expertField ?? [] }) : 0;
		const feats = (this.parent?.items ?? []).filter((item) => item.type === "feat").map((item) => ({ tree: item.system.tree }));
		return startingDisposition(better, hostile.length ? hostileStartSteps(hostile, featCountByTree(feats)) : 0);
	}

	/**
	 * An animal's Int starts at 2 rather than 10, and it starts with no gear
	 * (p447): follow the category while those are still the defaults.
	 */
	async _preUpdate(changes, options, user) {
		const allowed = await super._preUpdate(changes, options, user);
		if (allowed === false) return false;
		// Riders past what the mount carries are refused, the first ones kept (p450; M144).
		if (foundry.utils.hasProperty(changes, "system.rider")) foundry.utils.setProperty(changes, "system.rider", this.#ridersThatFit(foundry.utils.getProperty(changes, "system.rider")));
		const category = changes.system?.category;
		if (!category || category === this.category) return allowed;
		const toAnimal = category === "animal";
		if (toAnimal || this.category === "animal") {
			const int = this._source.attributes.int.base;
			const [from, to] = toAnimal ? [NPC_ATTRIBUTE, ANIMAL_INT] : [ANIMAL_INT, NPC_ATTRIBUTE];
			if (int === from && !foundry.utils.hasProperty(changes, "system.attributes.int.base")) {
				foundry.utils.setProperty(changes, "system.attributes.int.base", to);
			}
			const equipment = this._source.equipment;
			const start = (count) => EQUIPMENT_KINDS.every((kind) => CALIBER_KEYS.every((key) => equipment[kind][key] === (key === "c1" ? count : 0)));
			if (start(toAnimal ? 1 : 0) && !foundry.utils.hasProperty(changes, "system.equipment")) {
				for (const kind of EQUIPMENT_KINDS) foundry.utils.setProperty(changes, `system.equipment.${kind}.c1`, toAnimal ? 0 : 1);
			}
		}
		return allowed;
	}

	/**
	 * The riders a change names, each once, as many as the mount carries (mountHolds, p450): those past it are dropped
	 * with a warning.
	 * @param {string|string[]} value
	 * @returns {string[]}
	 */
	#ridersThatFit(value) {
		const ids = [...new Set([].concat(value ?? []).filter(Boolean))];
		const sizeOf = (id) => game.actors?.get(id)?.system?.size ?? NPC_SIZE;
		const kept = [];
		for (const id of ids) {
			if (!mountHolds(this.size ?? NPC_SIZE, [...kept, id].map(sizeOf))) {
				ui.notifications?.warn(game.i18n.format("spycraft.npc.play.tooManyRiders", { name: this.parent.name, rider: game.actors?.get(id)?.name ?? id }));
				continue;
			}
			kept.push(id);
		}
		return kept;
	}

	/** @override */
	prepareDerivedData() {
		const items = this.parent.items;
		const origins = items.filter((item) => ORIGIN_TYPES.includes(item.type));
		// Item counts by kind, one per Caliber.
		this.equipmentCounts = Object.fromEntries(EQUIPMENT_KINDS.map((kind) => [kind, CALIBER_KEYS.map((key) => this.equipment[kind][key])]));
		// What it carries: big budget and shoe string move every gear pick's Caliber, NPCs' too (p408, p410; M125).
		const caliberShift = activeCampaign().caliberShift;
		this.equipmentCarried = Object.fromEntries(EQUIPMENT_KINDS.map((kind) => [kind, shiftedEquipment(this.equipmentCounts[kind], caliberShift)]));
		// The periods feats' marks last (module/actions/feat-rules.js).
		const now = epochs();
		// A feat lent for a combat counts while that combat runs, viewed or not (p73).
		const running = runningCombats();
		// An animal partner reads its statistics at its holder's career level − 2, whatever its Tier (p203). The holder may
		// not be prepared yet as the world loads; module/actions/partners.js works it out again once they are.
		const holder = this.partner ? globalThis.game?.actors?.get?.(this.partner) : null;
		const partner = this.category === "animal" && holder?.type === "agent";
		const derived = deriveNpc({
			category: this.category,
			group: this.group,
			threatLevel: partner ? partnerThreatLevel(holder.system.careerLevel ?? 0) : this.threatLevel || currentThreatLevel(),
			tier: partner ? DEFAULT_TIER : this.tier,
			partner,
			commander: this.commander,
			crowd: this.crowd,
			drained: this.drained,
			grades: this.grades,
			attributes: Object.fromEntries(ATTRIBUTES.map((key) => [key, this.attributes[key].base])),
			qualities: this.qualities.filter((entry) => NPC_QUALITIES[entry.key]),
			skilled: this.skilled,
			// A focus or weapon proficiency a Pointman shared for the session (Lead, p42; M138).
			lentTraining: lentTrainingInForce(this.parent.flags?.[SYSTEM_ID]?.[LENT_TRAINING_FLAG], now.session),
			equipment: { ...this.equipmentCounts, ammo: this.equipment.ammo },
			grants: origins.flatMap((item) => item.system.grants),
			origins: origins.map((item) => ({ id: item.id, name: item.name, rules: item.system.rules })),
			feats: items.filter((item) => item.type === "feat").length,
			// Class ability qualities with their written data, once the classes compendium is read (p448).
			classAbilities: this.qualities.filter((entry) => entry.key === "classAbility" && entry.choice)
				.map((entry) => ({ choice: entry.choice, definition: classAbilityDefinition(entry.choice) })),
			// A feat lent for a session or combat that's over does nothing (module/rules/lent-feats.js).
			featItems: items.filter((item) => item.type === "feat" && lentInForce(item.flags?.[SYSTEM_ID]?.lent, now, running)).map((item) => ({
				id: item.id, name: item.name, tree: item.system.tree, grants: item.system.grants, rules: item.system.rules, choice: item.system.choice, pick: item.system.pick
			})),
			// Gear in use brings its rules, as feats do (module/rules/gear-rules.js).
			gearItems: items.filter((item) => GEAR_TYPES.includes(item.type)).map(gearEntryOf),
			specialty: origins.some((item) => item.type === "specialty"),
			talent: origins.some((item) => item.type === "talent"),
			xpAdjustment: this.xpAdjustment,
			vitality: this.vitality,
			wounds: this.wounds,
			// Statuses are gathered from Active Effects before this runs (Actor#prepareEmbeddedDocuments).
			conditions: [...(this.parent.statuses ?? [])],
			// The numbers some held statuses add to their own, from each effect's `adds` flag (a doubled Cheap Shot's, an
			// Atemi's, Undermine's; M65, module/actions/conditions.js statusAdds).
			conditionAdds: conditionAddsOf(this.parent),
			// Its feats' marks in force, such as a rage's (module/actions/feat-rules.js).
			marks: marksInForce(this.marks, now),
			// The weapons carried, which deriveNpc narrows to those held ready, for feats that ask what the character holds
			// (module/rules/feat-rules.js armedWith).
			weapons: items.filter((item) => item.type === "weapon")
				.map((item) => ({ id: item.id, name: item.name, system: item.system, improvised: isImprovised(item) })),
			// The vehicle or mount it drives (module/actions/vehicle-feats.js).
			driving: drivingOf(this.parent),
			stance: this.stance,
			markValues: markValues(this.marks, now),
			// Speed Push and Power Lifting in force (p118–119).
			exertion: exertionBonuses(this.parent.flags?.[SYSTEM_ID]?.exertion, game.time?.worldTime ?? 0),
			// Caltrops slow whoever failed their save to the end of the scene (p307).
			// The wind where they stand slows them too (Table 7.3, p404; M144): a tornado to the 5-ft. step alone.
			hampered: caltropsSpeed(this.parent.flags?.[SYSTEM_ID]?.[CALTROPS_SPEED_FLAG], now.scene) + windSlows(actorWind(this.parent)),
			stress: this.stress,
			subdual: this.subdual,
			injuries: this.injuries,
			attributeDamage: this.attributeDamage,
			promoted: this.promoted,
			alternateForm: this.alternateForm,
			reputationCosts: this.reputationCosts,
			failedSaves: this.failedSaves
		});
		const { attributes, vitality, wounds, ...rest } = derived;
		for (const key of ATTRIBUTES) Object.assign(this.attributes[key], attributes[key]);
		Object.assign(this.vitality, vitality);
		Object.assign(this.wounds, wounds);
		Object.assign(this, rest);
		// The token's health bar (M154): a special NPC's vitality; a standard one's scene damage against the damage that
		// makes its Damage save DC 20 (p334), with tough's failures left as pips (toughLeft).
		this.health = this.special ? { value: this.vitality.value ?? 0, max: this.vitality.max ?? 0 } : standardHealthBar(this.sceneDamage);
		this.toughLeft = this.special ? 0 : toughLeft(this.tough, this.toughUsed);
		// What it carries at each load, by Strength and Size, and 50% more on 4 or more legs (p219, p349).
		this.carrying = carryingCapacity(this.attributes.str.value ?? 0, this.size || "M", { legs: this.legs });
		// The gear's numbers as the NPC uses it, with its feats' and abilities' effects (p199–200).
		prepareOwnedGear(items, this.featEffects);
	}
}
