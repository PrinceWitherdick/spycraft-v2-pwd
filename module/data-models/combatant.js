import { FLUID_EVENTS } from "../rules/initiative.js";
import { countField, textField } from "./fields.js";

const fields = foundry.data.fields;

/**
 * A combatant's fluid Initiative for the round under way (p326, Table 5.2).
 * The count itself is the combatant's `initiative`; the modifiers it has
 * earned wait here until the round ends. They're kept by the source that
 * gave them (a chat card, an injury, an action), so a source can rewrite its
 * own without counting twice, and two clients writing different sources at
 * once don't overwrite each other.
 */
export class CombatantModel extends foundry.abstract.TypeDataModel {
	static defineSchema() {
		return {
			pending: new fields.TypedObjectField(new fields.ArrayField(new fields.SchemaField({
				event: new fields.StringField({ required: true, initial: "other", choices: Object.keys(FLUID_EVENTS) }),
				value: new fields.NumberField({ required: true, nullable: false, integer: true, initial: 0 }),
				label: textField()
			}))),
			// Press is once a round; a count of 50 or more makes it next round's first action (p326, p360).
			pressed: new fields.BooleanField({ initial: false }),
			mustPress: new fields.BooleanField({ initial: false }),
			// Steps delayed this round (p358).
			delayed: countField(),
			// A readied action's trigger at a lower count, which becomes the count when the round ends (p361).
			readyAt: new fields.NumberField({ required: true, nullable: true, integer: true, initial: null }),
			// The d20 that breaks ties the Initiative bonus doesn't (p325).
			rollOff: countField(),
			// Conditions held at some point this round, which cost Initiative even if they end (Table 5.2 †).
			seen: new fields.SetField(new fields.StringField({ required: true, blank: false })),
			// Weapons used untrained this round, which cost −4 once each (Table 5.2 *).
			untrained: new fields.SetField(new fields.StringField({ required: true, blank: false })),
			// Whether it attacked, and the squares it moved, this round: bleeding hurts more after either (p342).
			attacked: new fields.BooleanField({ initial: false }),
			moved: countField(),
			// Whether its Initiative Count came round this round; one passed over saves against smoke as the round ends (p351).
			counted: new fields.BooleanField({ initial: false })
		};
	}

	/** Every pending modifier, with the source it's filed under. */
	get pendingEntries() {
		return Object.entries(this.pending).flatMap(([source, entries]) => entries.map((entry, index) => ({ ...entry, source, index })));
	}

	/** The round's modifiers added up, before the ±10 limit. */
	get pendingTotal() {
		return this.pendingEntries.reduce((sum, entry) => sum + entry.value, 0);
	}
}
