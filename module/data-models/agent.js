import { ATTRIBUTES } from "../config.js";
import { attributeModifier } from "../rules/core-tables.js";
import { countField, htmlField, trackField } from "./fields.js";

const fields = foundry.data.fields;

/**
 * A player character. Only what is entered by hand is stored; everything the
 * book derives (saves, Defense, Initiative, attack bonuses, skill bonuses) is
 * worked out in prepareDerivedData from classes, origin and gear.
 *
 * Milestone M1 in docs/ROADMAP.md fills this out; docs/design/architecture.md
 * has the plan for each part.
 */
export class AgentModel extends foundry.abstract.TypeDataModel {
	static defineSchema() {
		return {
			attributes: new fields.SchemaField(Object.fromEntries(ATTRIBUTES.map((key) => [
				key,
				new fields.SchemaField({ value: countField({ initial: 10 }) })
			]))),
			// Vitality absorbs ordinary hits; wounds take critical hits and equal
			// the Con score (p61). Both can drop below zero.
			vitality: trackField(0),
			wounds: trackField(10),
			// TODO(M1): career level from class items; XP; action dice pool
			// (rules/core-tables.js actionDice); Faction Reputation or Freelance
			// Net Worth; Wealth split into Lifestyle, Possessions and Spending Cash.
			xp: countField(),
			notes: htmlField()
		};
	}

	/** @override */
	prepareDerivedData() {
		for (const attribute of Object.values(this.attributes)) {
			attribute.mod = attributeModifier(attribute.value);
		}
	}
}
