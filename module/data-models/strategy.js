import { findStrategy } from "../rules/conflict-strategies.js";
import { CONFLICT_KEYS } from "../rules/conflicts.js";
import { htmlField, textField } from "./fields.js";

const fields = foundry.data.fields;

/**
 * A Dramatic Conflict Strategy card (p478–493). The item names its conflict
 * and the Strategy's key; its side, modifier, requirements and Advantages
 * are read from the rules table (module/rules/conflict-strategies.js), so
 * the compendium and the Dramatic Conflicts window can't disagree.
 */
export class StrategyModel extends foundry.abstract.TypeDataModel {
	static defineSchema() {
		return {
			description: htmlField(),
			source: textField(),
			conflict: new fields.StringField({ required: true, blank: false, initial: CONFLICT_KEYS[0], choices: CONFLICT_KEYS }),
			key: textField()
		};
	}

	/** @override */
	prepareDerivedData() {
		super.prepareDerivedData();
		// The rules row, or null when the key names no Strategy of this conflict.
		this.rules = findStrategy(this.conflict, this.key);
	}
}
