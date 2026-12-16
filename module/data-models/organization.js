import { CATEGORY_LETTERS } from "../config.js";
import {
	BASE_TOOL_CALIBER,
	DEFAULT_IMAGE_LEVEL,
	DICE_PER_GOAL,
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
	holdTools,
	memberPicks,
	toolsDistributed
} from "../rules/organizations.js";
import { countField, htmlField, textField } from "./fields.js";

const fields = foundry.data.fields;

/** An entry chosen from one of the organization tables. */
const keyField = (table) => new fields.StringField({ required: true, blank: false, initial: Object.keys(table)[0], choices: Object.keys(table) });

/** Who has found something out: the UUIDs of the characters and organizations that know it (module/rules/intel.js). */
const knowersField = () => new fields.ArrayField(new fields.StringField({ required: true, blank: false }));

/** A Caliber for each gear category, from II (p396). */
const toolsField = () => new fields.SchemaField(Object.fromEntries(CATEGORY_LETTERS.map((letter) => [
	letter,
	new fields.NumberField({ required: true, nullable: false, integer: true, min: BASE_TOOL_CALIBER, max: MAX_TOOL_CALIBER, initial: BASE_TOOL_CALIBER })
])));

/**
 * An organization (p391–397): a Faction, the Agency, a rival or a front
 * company. The GC records its five Ratings and what they unfold into; the
 * members are agents and NPCs whose `organization` names it. The totals,
 * Table 6.22's pool and what's over its Ratings are derived.
 */
export class OrganizationModel extends foundry.abstract.TypeDataModel {
	static defineSchema() {
		return {
			// What the organization is, in a line: the worksheet's Organization Concept (p496).
			concept: textField(),
			ratings: new fields.SchemaField(Object.fromEntries(RATINGS.map((key) => [
				key,
				countField({ initial: FOUNDING_RATING, max: RATING_MAX })
			]))),
			// Table 6.18 (p391): up to the Goals Rating, each with the means the GC gives it.
			goals: new fields.ArrayField(new fields.SchemaField({
				key: keyField(GOALS),
				means: textField(),
				known: knowersField()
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
			// The GC's note on each facet: the Organization Record Worksheet's Image notes (p496).
			imageNotes: new fields.SchemaField(Object.fromEntries(IMAGE_FACETS.map((facet) => [facet, textField()]))),
			// Table 6.21 (p395): up to the Sites Rating. A Site that's been shut down gives nothing.
			sites: new fields.ArrayField(new fields.SchemaField({
				key: keyField(SITES),
				name: textField(),
				operational: new fields.BooleanField({ initial: true }),
				// Who knows the Site exists, and who knows where it is (p380–381).
				known: knowersField(),
				located: knowersField()
			})),
			// Where the headquarters are, which Transfer finds once every Site is found (p381).
			headquarters: textField(),
			// What outsiders have learned of its history, Ratings, HQ and characters (p372, p379–381).
			known: new fields.SchemaField({
				history: knowersField(),
				hq: knowersField(),
				ratings: new fields.SchemaField(Object.fromEntries(RATINGS.map((key) => [key, knowersField()]))),
				characters: new fields.ArrayField(new fields.SchemaField({
					// An actor id.
					actor: textField(),
					profile: knowersField(),
					stats: knowersField(),
					codeName: knowersField()
				}))
			}),
			// The highest Caliber members may have in each gear category (p396).
			tools: toolsField(),
			// Once the Tools are all distributed they're fixed (p396): the Calibers given then, which
			// only the GM may unlock. A new point of Tools can still raise a category.
			toolsLocked: new fields.BooleanField({ initial: false }),
			toolsFixed: toolsField(),
			// The organization this one answers to, by actor id (p152, p396). Not `parent`: that is DataModel's own
			// read-only property, which v13 throws on assigning (F-321; migrateData moves the old key).
			parentOrganization: textField(),
			// Whether the leaders have granted this session's goal dice (p391).
			goalDiceGranted: new fields.BooleanField({ initial: false }),
			// World time it last grew, or the clock first saw it with a player among its members: the GC is asked to raise
			// a Rating every three months of game time after (p397; M143). Null until then.
			grownAt: new fields.NumberField({ required: false, nullable: true, initial: null }),
			notes: htmlField(),
			source: textField()
		};
	}

	/** @override */
	static migrateData(source) {
		// The parent organization was stored as `parent`, DataModel's own property (F-321).
		if (source && typeof source.parent === "string") {
			source.parentOrganization ||= source.parent;
			delete source.parent;
		}
		return super.migrateData(source);
	}

	/**
	 * The parent organization's id.
	 * @returns {string}
	 */
	get parentId() {
		return this.parentOrganization ?? "";
	}

	/** @returns {boolean} Not a character: it never rolls, and gives a side its Ratings (p391). */
	get isCharacter() {
		return false;
	}

	/** @returns {null} It can't be hurt. */
	get damageKind() {
		return null;
	}

	/**
	 * Distributed Tools stay put (p396): a change can't lower a Caliber below
	 * what's fixed while they're locked, and the Tools lock, with the Calibers
	 * given, as soon as the Rating is all spent. Only the GM unlocks them.
	 * @override
	 */
	async _preUpdate(changes, options, user) {
		const system = changes.system;
		if (system && ("tools" in system || "toolsLocked" in system || "toolsFixed" in system || "ratings" in system)) {
			const source = this._source;
			if (system.toolsLocked === false && !user.isGM) delete system.toolsLocked;
			const locked = system.toolsLocked ?? source.toolsLocked;
			const fixed = { ...source.toolsFixed, ...system.toolsFixed };
			const tools = holdTools({ ...source.tools, ...system.tools }, locked ? fixed : null);
			const rating = system.ratings?.tools ?? source.ratings.tools;
			if ("tools" in system || locked) system.tools = tools;
			// An update that unlocks them leaves them unlocked until the next change to the Tools.
			if (system.toolsLocked !== false && toolsDistributed(tools, rating)) Object.assign(system, { toolsLocked: true, toolsFixed: tools });
		}
		return super._preUpdate(changes, options, user);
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
 * time, by actor id, and whether it's one of the leaders. `goalDice` are the
 * action dice its leaders granted it this session, by goal, which may only
 * pay for what that goal supports (p391). An NPC's are the GC's to spend.
 */
export function membershipField() {
	return new fields.SchemaField({
		id: textField(),
		leader: new fields.BooleanField({ initial: false }),
		goalDice: new fields.ArrayField(new fields.SchemaField({
			goal: keyField(GOALS),
			count: countField({ initial: DICE_PER_GOAL })
		}))
	});
}
