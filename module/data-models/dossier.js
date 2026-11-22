import { CONTACT_GRADES, SKILLS } from "../config.js";
import { CONTACT_CIRCLES, CONTACT_SOURCES, PERSON_KINDS, contactGrade, peopleWarnings } from "../rules/contacts.js";
import { CROSSROADS_ORDER } from "../rules/mission.js";
import { DOOM_FORMS, DOOM_STAKES, MAX_RAISE, SUBPLOT_KINDS, completionRefusal, doomContagionHolds, ledgerEntry } from "../rules/subplots.js";
import { countField, htmlField, signedField, textField } from "./fields.js";

const fields = foundry.data.fields;

/**
 * The record sheet's second page as items (p502): Subplots and contacts.
 * Each has its own sheet, drags between agents, and carries the state the
 * rules track for it.
 */

/** A choice among fixed keys, blank allowed when `blank` is set. */
function choiceField(choices, initial = choices[0], blank = false) {
	return new fields.StringField({ required: true, blank, initial, choices: blank ? ["", ...choices] : choices });
}

/** Fields every item type shares: a description and the book page it comes from. */
const describedFields = () => ({ description: htmlField(), source: textField() });

/**
 * A Subplot (p55–61): its kind and the plot details the player defines, and
 * what the GC and the rules track: whether the GC activated it this mission,
 * how far he raised its Threat Level, a Crossroads Subplot's Title, the
 * missions it's been active, and its progress towards completion.
 */
export class SubplotModel extends foundry.abstract.TypeDataModel {
	static defineSchema() {
		return {
			...describedFields(),
			kind: choiceField(Object.keys(SUBPLOT_KINDS), "custom"),
			// The "Required Plot Details" each kind asks for (the person hunting you, the debt's holder…).
			details: textField(),
			// The Title a Crossroads Subplot earns, which also raises its Threat Level (Table 1.16, p56).
			crossroads: choiceField(CROSSROADS_ORDER, "", true),
			// The GC decides each mission which Subplots are active, for a die each (p55); an inactive one earns
			// nothing. Paying the mission out clears it for the next.
			active: new fields.BooleanField({ initial: false }),
			// The GC's raise to its Threat Level this mission, 1 die each (p55); an Impending Doom's finale adds 1 (p58).
			raise: countField({ max: MAX_RAISE }),
			finale: new fields.BooleanField({ initial: false }),
			// Missions in which it has been active, for surprise dice, the climax roll and a nemesis' Tier (p57–60).
			missionsActive: countField(),
			// Challenges or Will saves won, and a Complex Task's length (3–7, p56–59).
			progress: countField(),
			challenges: countField({ max: 7 }),
			// What each Challenge or save card counted toward `progress`, so a card boosted or deleted later changes it
			// by the difference (module/chat/task-card.js, module/actions/subplot-play.js); `applied` is what it really
			// moved the count by, within 0 and need, `immune` whether a save card's critical success made the
			// character immune, and `activated` whether it was the save that activated the Subplot this mission.
			challengeCards: new fields.ArrayField(new fields.SchemaField({
				card: new fields.StringField({ required: true, blank: false }),
				delta: new fields.NumberField({ required: true, nullable: false, integer: true, initial: 0 }),
				applied: new fields.NumberField({ required: false, nullable: true, integer: true, initial: null }),
				immune: new fields.BooleanField({ initial: false }),
				activated: new fields.BooleanField({ initial: false })
			})),
			// A Discredited Subplot's Reputation or Net Worth to win back (p57), and what it cost when gained (0 until
			// charged, module/actions/subplot-play.js).
			target: signedField(),
			drop: countField(),
			// A critical success against a Compulsion or Fear makes the character immune until the mission ends (p56–57).
			immune: new fields.BooleanField({ initial: false }),
			// The nemesis the GC made from the sample special NPCs, whose Tier climbs with the missions (p60).
			npc: textField(),
			// An Impending Doom's form (p57–58; M139): an enemy force (surprise dice), a contagion of the GC's choice
			// (`contagion`, a contagion id, its save at each active mission's end) or a time limit (`deadline`, a world
			// time, which may sit on a contagion too). `stake` is what time running out or a failed finale costs, `contact`
			// the contact item it holds out of play; `lost` marks a finale failed (it still pays its XP), `stakePaid` the
			// stake taken, `timeUp` the GC told the time ran out. `lastActive` and `savedIn` are mission counts (missionNow): the last
			// mission it was active in, as a payout ends that, and the last whose end rolled its contagion's save.
			doom: new fields.SchemaField({
				form: choiceField(DOOM_FORMS, "force"),
				contagion: textField(),
				deadline: new fields.NumberField({ required: false, nullable: true, initial: null }),
				stake: choiceField(DOOM_STAKES, "", true),
				contact: textField(),
				lost: new fields.BooleanField({ initial: false }),
				stakePaid: new fields.BooleanField({ initial: false }),
				timeUp: new fields.BooleanField({ initial: false }),
				lastActive: textField(),
				savedIn: textField()
			}),
			// An Amnesia's second Subplot, of the GC's choice (p56; M139): `hides` is its item id on the same agent, and the
			// second is `hidden` from the player's Dossier, takes no slot and can't complete until the memory comes back.
			hides: textField(),
			hidden: new fields.BooleanField({ initial: false }),
			completed: new fields.BooleanField({ initial: false }),
			// A Complex Task or Conflict lost: the Subplot ends without XP (p56–61).
			failed: new fields.BooleanField({ initial: false }),
			// Its completion XP has been paid, so the mission ledger doesn't count it again (p55).
			awarded: new fields.BooleanField({ initial: false })
		};
	}

	/** @override */
	prepareDerivedData() {
		this.kindRules = SUBPLOT_KINDS[this.kind] ?? {};
		this.open = !this.completed && !this.failed;
		// Why it can't complete now (an Amnesia hides it), and whether an Impending Doom's contagion holds its agent (p56–57).
		this.completionRefusal = completionRefusal(this);
		this.doomHolds = doomContagionHolds({ kind: this.kind, doom: this.doom, completed: this.completed, failed: this.failed });
		// What the mission ledger counts (subplotCounts in module/rules/mission.js).
		this.ledger = ledgerEntry({
			name: this.parent?.name ?? "",
			active: this.active,
			completed: this.completed,
			failed: this.failed,
			awarded: this.awarded,
			raise: this.raise,
			crossroads: this.crossroads,
			finale: this.finale
		});
	}
}

/**
 * A contact (p146, p460–461): the grade it entered play at and the
 * improvements bought for it, what gave it, the circle it moves in, whether a
 * contact feat favors it, the consultants and specialists it knows, and this
 * mission's state: errors that have it dodging the agent, and whether it's
 * unavailable for the scene or the mission.
 */
export class ContactModel extends foundry.abstract.TypeDataModel {
	static defineSchema() {
		return {
			...describedFields(),
			base: choiceField(CONTACT_GRADES),
			improvements: countField({ max: CONTACT_GRADES.length - 1 }),
			gainedFrom: choiceField(CONTACT_SOURCES),
			circle: choiceField(Object.keys(CONTACT_CIRCLES), "", true),
			favored: new fields.BooleanField({ initial: false }),
			// The Contacts feat whose theme a Networking contact has, which starts it at associate grade (p203–207).
			themeFeat: textField(),
			people: new fields.ArrayField(new fields.SchemaField({
				// Blank for a row from before contacts were items, until the player picks.
				kind: choiceField(PERSON_KINDS, "consultant", true),
				// Fixed at the contact's grade when introduced (p460).
				grade: choiceField(CONTACT_GRADES),
				name: textField(),
				// A consultant's one skill; a specialist's one class ability.
				skill: choiceField(Object.keys(SKILLS), "", true),
				ability: textField(),
				// Called on this mission: each comes once a mission (p461)…
				summoned: new fields.BooleanField({ initial: false }),
				// …and withdraws after helping, or unused at the scene's end.
				withdrawn: new fields.BooleanField({ initial: false })
			})),
			dodging: countField(),
			// "subplot": held out of play by an Impending Doom's stake until it ends (p57; M139, module/actions/impending-doom.js).
			unavailable: choiceField(["scene", "mission", "subplot"], "", true)
		};
	}

	/** @override */
	prepareDerivedData() {
		// Items are prepared before their actor's derived data, so count the Career Levels it stores.
		const actor = this.parent?.actor;
		const careerLevel = actor?.system?.advancement?.length ?? 0;
		// A Contacts feat's theme counts while the agent still holds the feat (p203–207).
		this.themed = Boolean(this.themeFeat) && (!actor || actor.items.some((item) => item.type === "feat" && item.name === this.themeFeat));
		this.grade = contactGrade({ base: this.base, improvements: this.improvements, source: this.gainedFrom, themed: this.themed }, careerLevel);
		this.peopleWarnings = peopleWarnings(this.grade, this.people);
	}
}
