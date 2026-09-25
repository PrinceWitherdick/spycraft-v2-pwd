import { activeCampaign } from "../actions/campaign.js";
import { organizationById } from "../actions/membership.js";
import { AGENT_DETAILS, ATTRIBUTES, CALIBERS, CATEGORY_LETTERS, CONTACT_GRADES, GEAR_TYPES, ORIGIN_TYPES, PROFICIENCIES, SKILLS } from "../config.js";
import { deriveAgent } from "../rules/agent.js";
import { CROSSROADS_ORDER, standing, standingKey } from "../rules/mission.js";
import { SETTINGS, getSetting } from "../settings.js";
import { STARTING_NET_WORTH, STARTING_REPUTATION, WEALTH_STAT_MAX, WEALTH_STAT_MIN } from "../rules/wealth.js";
import { HEALTH_TRACKS, countField, healthUpdate, htmlField, injuriesField, signedField, textField } from "./fields.js";
import { membershipField } from "./organization.js";

const fields = foundry.data.fields;

/** A set of free-text entries, edited with Foundry's `<string-tags>` element. */
function tagsField() {
	return new fields.SetField(new fields.StringField({ required: true, blank: false }));
}

/**
 * Fortes (p100): each belongs to a focus the agent has and names the part of
 * it studied, such as one country of a Cultures region. The record sheet
 * ticks a Forte box beside the focus; the detail says which part.
 */
function fortesField() {
	return new fields.ArrayField(new fields.SchemaField({ focus: textField(), detail: textField() }));
}

/** One of the three Wealth statistics (p217). */
function wealthStatField() {
	return countField({ initial: WEALTH_STAT_MIN, max: WEALTH_STAT_MAX });
}

/** A count for each gear category letter. */
function perCategoryField() {
	return new fields.SchemaField(Object.fromEntries(CATEGORY_LETTERS.map((letter) => [letter, countField()])));
}

/**
 * The mission's Caliber, a world setting the GC sets on the action dice
 * panel. Actors can be prepared before settings are ready, so fall back to I.
 * @returns {number}
 */
function missionCaliber() {
	try {
		return getSetting(SETTINGS.missionCaliber) ?? 1;
	} catch {
		return 1;
	}
}

/**
 * A player character. Only what is entered by hand is stored: bought
 * attributes, a record of each Career Level, skill ranks and focuses, the
 * Wealth split and so on. Everything the book derives from those (p61–62) is
 * worked out by `deriveAgent` in module/rules/agent.js, from the class,
 * Talent and Specialty items the agent owns.
 */
export class AgentModel extends foundry.abstract.TypeDataModel {
	static defineSchema() {
		return {
			attributes: new fields.SchemaField(Object.fromEntries(ATTRIBUTES.map((key) => [
				key,
				new fields.SchemaField({
					// The score bought at creation, before the Talent (Table 1.1, p17).
					base: countField({ initial: 8 }),
					// Everything else that isn't a Talent or a Career Level increase.
					bonus: signedField()
				})
			]))),
			// One entry per Career Level, in the order they were gained (p66).
			advancement: new fields.ArrayField(new fields.SchemaField({
				class: textField(),
				// The vitality die's roll; Career Level 1 takes the maximum instead (p61).
				vitality: countField(),
				// The attribute raised at Career Levels 4, 8, 12, 16 and 20 (Table 1.3, p29).
				attribute: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...ATTRIBUTES] })
			})),
			xp: countField(),
			// The dice left this session, and how many the GC has awarded this serial (25 XP each, p65).
			// The session's starting count and die type are derived.
			actionDice: new fields.SchemaField({
				value: countField(),
				awarded: countField()
			}),
			// Vitality and wound maximums are derived, so the damage taken is stored and
			// the current value follows the maximum as it changes. `healthUpdate` turns
			// a new current value into damage; CONFIG.Actor.trackableAttributes offers
			// both as token bars.
			vitality: new fields.SchemaField({ damage: countField() }),
			wounds: new fields.SchemaField({ damage: countField() }),
			// Stress and subdual damage build up against Wis and Con and wear off outside combat (p341).
			stress: countField(),
			subdual: countField(),
			// Critical injuries still healing (Table 5.5, p334): missions left (0 heals at the scene's end),
			// and the attribute an internal rupture or brain damage lowered.
			injuries: injuriesField(),
			skills: new fields.SchemaField(Object.fromEntries(Object.entries(SKILLS).map(([key, { focus }]) => [
				key,
				new fields.SchemaField({
					ranks: countField(),
					misc: signedField(),
					...(focus ? { focuses: tagsField(), fortes: fortesField() } : {})
				})
			]))),
			proficiencies: new fields.SetField(new fields.StringField({ choices: PROFICIENCIES })),
			proficiencyFortes: new fields.SetField(new fields.StringField({ choices: PROFICIENCIES })),
			interests: tagsField(),
			// The description step (p14, p62–63): all free text, since none of it feeds a rule.
			details: new fields.SchemaField(Object.fromEntries(AGENT_DETAILS.map((key) => [key, textField()]))),
			// Subplots (p55–61); the active limit is derived from Career Level.
			subplots: new fields.ArrayField(new fields.SchemaField({
				name: textField(),
				completed: new fields.BooleanField({ initial: false }),
				// Its completion XP has been paid, so the mission ledger doesn't count it again (p55).
				awarded: new fields.BooleanField({ initial: false })
			})),
			// The highest Crossroads Title earned (Table 1.16, p56): more XP each mission and dice each session.
			crossroads: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...CROSSROADS_ORDER] }),
			// Consecutive missions spent targeted for liquidation (p442).
			liquidationMissions: countField(),
			// Contacts (p459–461): who they are, and what they offer at each grade reached.
			contacts: new fields.ArrayField(new fields.SchemaField({
				name: textField(),
				...Object.fromEntries(CONTACT_GRADES.map((grade) => [grade, textField()]))
			})),
			// Faction characters track Reputation, Freelancers Net Worth (p14, p62).
			allegiance: new fields.StringField({ required: true, initial: "faction", choices: ["faction", "freelance"] }),
			faction: textField(),
			// The organization the agent belongs to (p391), whose Tools limit a Faction agent's gear (p221).
			organization: membershipField(),
			reputation: signedField(STARTING_REPUTATION),
			netWorth: signedField(STARTING_NET_WORTH),
			wealth: new fields.SchemaField({
				lifestyle: wealthStatField(),
				possessions: wealthStatField(),
				spendingCash: wealthStatField(),
				// Points given up moving Wealth between statistics, which costs 2 for 1 (p217).
				liquidated: countField()
			}),
			// What the player records about gear in the Intel Phase (p219–221); the items
			// themselves are owned Items, each noting the pick it came from.
			gear: new fields.SchemaField({
				reserve: new fields.SchemaField({
					// Reserve picks held back, per category, and Reserve Common Items.
					picks: perCategoryField(),
					items: countField(),
					// Extra ones from Caliber rises, which the Wisdom limit doesn't count (p223).
					bonusPicks: countField(),
					bonusItems: countField()
				}),
				// The category this agent gave to the team pick, if any (p221).
				teamPick: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...CATEGORY_LETTERS] }),
				// Picks traded for upgrades at 2 × Caliber each (p214).
				upgradeTrades: perCategoryField(),
				// Common Items by name: personal ones (Wisdom score at creation) and this mission's.
				commonItems: tagsField(),
				missionItems: tagsField()
			}),
			notes: htmlField()
		};
	}

	/** @override */
	static migrateData(source) {
		// Fortes were free text; each keeps its text as the detail, with its focus left to choose.
		for (const skill of Object.values(source.skills ?? {})) {
			if (Array.isArray(skill?.fortes)) {
				skill.fortes = skill.fortes.map((forte) => (typeof forte === "string" ? { focus: "", detail: forte } : forte));
			}
		}
		// The scaffold stored attribute scores as `value`.
		for (const attribute of Object.values(source.attributes ?? {})) {
			if (attribute && ("value" in attribute) && !("base" in attribute)) attribute.base = attribute.value;
		}
		// The scaffold stored health tracks as a current value and a maximum.
		for (const track of HEALTH_TRACKS) {
			const stored = source[track];
			if (stored && ("value" in stored) && !("damage" in stored)) {
				stored.damage = Math.max(0, (Number(stored.max) || 0) - (Number(stored.value) || 0));
			}
		}
		return super.migrateData(source);
	}

	/**
	 * The update that sets a health track's current value (module/data-models/fields.js).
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

	/** @returns {"special"} How it takes damage (module/actions/damage.js): wounds and critical injuries (p331). */
	get damageKind() {
		return "special";
	}

	/** @override */
	prepareDerivedData() {
		const items = this.parent.items;
		const ofType = (type) => items.filter((item) => item.type === type);
		// A Faction agent can't have gear above their organization's Tools (p221, p396). The world's
		// actors may not all be loaded yet; they're worked out again once they are.
		this.toolLimits = this.allegiance === "faction" ? (organizationById(this.organization.id)?.system.tools ?? null) : null;
		const derived = deriveAgent({
			attributes: this.attributes,
			advancement: this.advancement,
			classes: Object.fromEntries(ofType("class").map((item) => [item.id, {
				name: item.name,
				tier: item.system.tier,
				vitalityDie: item.system.vitalityDie,
				skillPoints: item.system.skillPoints,
				proficiencies: item.system.proficiencies,
				classSkills: [...item.system.classSkills],
				requirements: item.system.requirements,
				table: item.system.rows
			}])),
			grants: items.filter((item) => ORIGIN_TYPES.includes(item.type)).flatMap((item) => item.system.grants),
			skills: Object.fromEntries(Object.entries(this.skills).map(([key, skill]) => [key, {
				ranks: skill.ranks,
				misc: skill.misc,
				focuses: [...(skill.focuses ?? [])],
				fortes: (skill.fortes ?? []).map((forte) => ({ focus: forte.focus, detail: forte.detail }))
			}])),
			wealth: this.wealth,
			interestsTaken: this.interests.size,
			feats: ofType("feat").map((item) => ({
				id: item.id,
				name: item.name,
				tree: item.system.tree,
				requirements: item.system.requirements,
				waived: item.system.waived
			})),
			proficiencies: [...this.proficiencies],
			proficiencyFortes: [...this.proficiencyFortes],
			xp: this.xp,
			allegiance: this.allegiance,
			inventory: items.filter((item) => GEAR_TYPES.includes(item.type)).map(inventoryEntry),
			gear: {
				reserve: this.gear.reserve,
				teamPick: this.gear.teamPick,
				upgradeTrades: this.gear.upgradeTrades,
				commonItems: this.gear.commonItems.size,
				missionItems: this.gear.missionItems.size
			},
			// Big budget and shoe string budget move every pick's Caliber (p408, p410).
			missionCaliber: Math.clamp(missionCaliber() + activeCampaign().caliberShift, Math.min(...CALIBERS), Math.max(...CALIBERS)),
			// Statuses are gathered from Active Effects before this runs (Actor#prepareEmbeddedDocuments).
			conditions: [...(this.parent.statuses ?? [])],
			stress: this.stress,
			subdual: this.subdual,
			injuries: this.injuries,
			campaign: activeCampaign(),
			crossroads: this.crossroads,
			toolLimits: this.toolLimits
		});

		const { attributes, skills, wealth, actionDice, vitality, wounds, ...rest } = derived;
		for (const key of ATTRIBUTES) Object.assign(this.attributes[key], attributes[key]);
		for (const key of Object.keys(SKILLS)) Object.assign(this.skills[key], skills[key]);
		Object.assign(this.wealth, wealth);
		Object.assign(this.actionDice, actionDice);
		Object.assign(this.vitality, vitality, { value: vitality.max - this.vitality.damage });
		Object.assign(this.wounds, wounds, { value: wounds.max - this.wounds.damage });
		Object.assign(this, rest);
		// Burned below 0, targeted for liquidation below −20 or −$1,000,000 (p442).
		const key = standingKey(this.allegiance);
		this.standing = standing(this[key], key);
	}
}

/**
 * An owned gear item as deriveLoadout reads it (module/rules/gear.js).
 * @param {Item} item
 * @returns {import("../rules/gear.js").OwnedGear}
 */
function inventoryEntry(item) {
	const system = item.system;
	const vehicleWeapon = (item.type === "weapon") && (system.category === "vehicle");
	return {
		id: item.id,
		type: item.type,
		caliber: system.caliber,
		category: system.pickCategory,
		source: system.pick.source,
		weight: system.weight,
		quantity: system.quantity,
		carried: system.carried,
		upgrades: system.upgrades ?? 0,
		cost: item.type === "upgrade" ? system.cost : (vehicleWeapon ? system.upgradeCost : 0),
		vehicleWeapon,
		size: system.sizeCategory ?? "",
		housing: system.housing,
		kit: system.kit,
		grade: system.grade,
		portable: system.portable,
		installedIn: system.installedIn,
		worn: system.worn,
		slot: system.slot,
		armorType: system.armorType,
		dr: system.dr,
		resistances: system.resistanceList,
		defense: system.defense,
		acp: system.acp,
		speed: system.speedModifier
	};
}
