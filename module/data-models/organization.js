import { CATEGORY_LETTERS } from "../config.js";
import {
	BASE_TOOL_CALIBER,
	DEFAULT_IMAGE_LEVEL,
	FOUNDING_RATING,
	GOALS,
	IMAGE_FACETS,
	IMAGE_LEVELS,
	MAX_TOOL_CALIBER,
	RATINGS,
	RATING_MAX,
	SITES,
	TURNING_POINTS,
	deriveOrganization,
	memberPicks
} from "../rules/organizations.js";
import { countField, htmlField, textField } from "./fields.js";

const fields = foundry.data.fields;

/** An entry chosen from one of the organization tables. */
const keyField = (table) => new fields.StringField({ required: true, blank: false, initial: Object.keys(table)[0], choices: Object.keys(table) });

/**
 * An organization (p391–397): a Faction, the Agency, a rival or a front
 * company. The GC records its five Ratings and what they unfold into; the
 * members are agents and NPCs whose `organization` names it. The totals,
 * Table 6.22's pool and what's over its Ratings are derived.
 */
export class OrganizationModel extends foundry.abstract.TypeDataModel {
	static defineSchema() {
		return {
			ratings: new fields.SchemaField(Object.fromEntries(RATINGS.map((key) => [
				key,
				countField({ initial: FOUNDING_RATING, max: RATING_MAX })
			]))),
			// Table 6.18 (p391): up to the Goals Rating, each with the means the GC gives it.
			goals: new fields.ArrayField(new fields.SchemaField({
				key: keyField(GOALS),
				means: textField()
			})),
			// Table 6.19 (p393): up to the History Rating. Triumphant names its check as "skill.check".
			turningPoints: new fields.ArrayField(new fields.SchemaField({
				key: keyField(TURNING_POINTS),
				check: textField(),
				details: textField()
			})),
			// Table 6.20 (p395): how well the public knows each facet.
			image: new fields.SchemaField(Object.fromEntries(IMAGE_FACETS.map((facet) => [
				facet,
				new fields.StringField({ required: true, initial: DEFAULT_IMAGE_LEVEL, choices: Object.keys(IMAGE_LEVELS) })
			]))),
			// Table 6.21 (p395): up to the Sites Rating. A Site that's been shut down gives nothing.
			sites: new fields.ArrayField(new fields.SchemaField({
				key: keyField(SITES),
				name: textField(),
				operational: new fields.BooleanField({ initial: true })
			})),
			// The highest Caliber members may have in each gear category (p396).
			tools: new fields.SchemaField(Object.fromEntries(CATEGORY_LETTERS.map((letter) => [
				letter,
				new fields.NumberField({ required: true, nullable: false, integer: true, min: BASE_TOOL_CALIBER, max: MAX_TOOL_CALIBER, initial: BASE_TOOL_CALIBER })
			]))),
			// The organization this one answers to, by actor id (p152, p396).
			parent: textField(),
			// Whether the leaders have granted this session's goal dice (p391).
			goalDiceGranted: new fields.BooleanField({ initial: false }),
			notes: htmlField(),
			source: textField()
		};
	}

	/** @returns {boolean} Not a character: it never rolls, and gives a side its Ratings (p391). */
	get isCharacter() {
		return false;
	}

	/** @returns {null} It can't be hurt. */
	get damageKind() {
		return null;
	}

	/** @override */
	prepareDerivedData() {
		Object.assign(this, deriveOrganization({
			ratings: this.ratings,
			goals: this.goals,
			turningPoints: this.turningPoints,
			image: this.image,
			sites: this.sites,
			tools: this.tools
		}));
		// Only as many goals, turning points and Sites as the Ratings allow do anything (p391–396).
		this.active = {
			goals: this.goals.slice(0, this.ratings.goals),
			turningPoints: this.turningPoints.slice(0, this.ratings.history),
			sites: this.sites.slice(0, this.ratings.sites).filter((site) => site.operational)
		};
	}

	/**
	 * The bonus Tradecraft picks a leader or member gets (Table 6.20, p394).
	 * @param {boolean} [leader=false]
	 * @returns {{coverIdentity: number, legalImmunity: number}}
	 */
	memberPicks(leader = false) {
		return memberPicks(this.image, leader);
	}
}

/**
 * The field an agent or NPC names its organization with (p396): one at a
 * time, by actor id, and whether it's one of the leaders.
 */
export function membershipField() {
	return new fields.SchemaField({
		id: textField(),
		leader: new fields.BooleanField({ initial: false })
	});
}
