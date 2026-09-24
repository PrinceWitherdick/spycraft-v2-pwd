import { countField, htmlField } from "./fields.js";

const fields = foundry.data.fields;

/**
 * A Game Control character. NPCs are built from grades (I–X) that Table 7.11
 * turns into numbers for the mission's Threat Level, not from classes.
 * Milestone M6 in docs/ROADMAP.md.
 */
export class NpcModel extends foundry.abstract.TypeDataModel {
	static defineSchema() {
		return {
			// Standard NPCs fall to one failed Damage save; special NPCs track
			// vitality and wounds like agents (Injury, p333 onward).
			special: new fields.BooleanField({ initial: false }),
			threatLevel: countField({ initial: 1, max: 20 }),
			// TODO(M6): grades for Initiative, Attack, Defense, Resilience,
			// Damage Save and Competence; NPC qualities; XP value.
			notes: htmlField()
		};
	}
}
