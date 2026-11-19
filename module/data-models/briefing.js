import { BRIEFING_SPEEDS, BRIEFING_STYLES, CLASSIFICATIONS, STAMPS } from "../rules/briefing.js";

/**
 * A briefing journal page (module/sheets/BriefingPageSheet.js): what the GC writes for the Intel Phase, and how it
 * plays out for the players (module/apps/BriefingViewer.js). The words themselves are the page's own `text`, so the
 * journal's editor, images and headings all work; this holds only the dressing around them.
 */
export class BriefingPageModel extends foundry.abstract.TypeDataModel {
	static defineSchema() {
		const fields = foundry.data.fields;
		const line = () => new fields.StringField({ required: true, blank: true, initial: "" });
		return {
			style: new fields.StringField({ required: true, blank: false, initial: BRIEFING_STYLES[0], choices: [...BRIEFING_STYLES] }),
			classification: new fields.StringField({ required: true, blank: false, initial: "secret", choices: [...CLASSIFICATIONS] }),
			// The stamps a dossier shows (and the terminal and cipher name in their headers).
			stamps: new fields.SetField(new fields.StringField({ required: true, blank: false, choices: [...STAMPS] }), { initial: ["topSecret"] }),
			from: line(),
			to: line(),
			subject: line(),
			// The opening line: the terminal's login, the cipher's channel, the memo's reference.
			preamble: line(),
			speed: new fields.NumberField({ required: true, nullable: false, min: BRIEFING_SPEEDS.min, max: BRIEFING_SPEEDS.max, step: 0.25, initial: 1 })
		};
	}
}
