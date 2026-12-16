import { FLUID_EVENTS } from "../rules/initiative.js";
import { countField, textField } from "./fields.js";

const fields = foundry.data.fields;

/** A round number, or null for none. */
const roundField = () => new fields.NumberField({ required: true, nullable: true, integer: true, initial: null });

/** A point on the scene in pixels, or null for none. */
const pointField = () => new fields.SchemaField({
	x: new fields.NumberField({ required: true, nullable: false, initial: 0 }),
	y: new fields.NumberField({ required: true, nullable: false, initial: 0 })
}, { required: true, nullable: true, initial: null });

/** Which of the explosive saves' movement bonuses a round's movement earns (module/rules/areas.js moveKind). */
const moveKindField = () => new fields.StringField({ required: true, initial: "none", choices: ["none", "half", "full"] });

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
			// What the count has risen by until the round ends, which the round's end takes back (Synchronized's +5, p39; M94).
			roundRise: countField(),
			// Conditions held at some point this round, which cost Initiative even if they end (Table 5.2 †).
			seen: new fields.SetField(new fields.StringField({ required: true, blank: false })),
			// Weapons used untrained this round, which cost −4 once each (Table 5.2 *).
			untrained: new fields.SetField(new fields.StringField({ required: true, blank: false })),
			// Weapons readied from where they're carried this combat, whose first readying a sling or grip speeds (p318–321).
			readied: new fields.SetField(new fields.StringField({ required: true, blank: false })),
			// Weapons attacked with this combat, which Snake Strike's draw may not take (p177; F-143).
			usedWeapons: new fields.SetField(new fields.StringField({ required: true, blank: false })),
			// Whether it attacked, and the squares it moved, this round: bleeding hurts more after either (p342).
			attacked: new fields.BooleanField({ initial: false }),
			moved: countField(),
			// Feet moved this round, against the Run a condition may forbid (p342–343).
			travelled: countField(),
			// The round's path so far, which a Run must keep straight (p361), or turn only as Combat Mobility allows (p174;
			// module/rules/running.js): the direction it last went in on a square grid, its turns, and whether one was
			// sharper than 90°.
			runHeading: pointField(),
			runTurns: countField(),
			runSharp: new fields.BooleanField({ initial: false }),
			// Whether its Initiative Count came round this round; one passed over saves against smoke as the round ends (p351).
			counted: new fields.BooleanField({ initial: false }),
			// The last rounds its turn started and ended in, so a turn stepped back to and on again doesn't run twice (M149).
			turnStarted: roundField(),
			turnEnded: roundField(),
			// The round's end sent it reeling, which goes on as the next round starts (p326). Kept here, not in one
			// client's memory, so another GC or a reload between the two still sees it (M149).
			reelingNext: new fields.BooleanField({ initial: false }),
			// Half actions spent this round, and actions taken, against actionBudget (p325).
			spent: countField(),
			actions: countField(),
			// Half actions gained this round beyond the budget: Surge of Speed's, a Tactician's Tempo given to a teammate
			// (p83, p177; F-241). The round's end takes them back.
			extraHalves: countField(),
			// Tempo's half action given to this teammate, taken on the giver's count (by combatant id) in that round (p83).
			surgeFrom: new fields.StringField({ required: true, blank: true, initial: "" }),
			surgeRound: roundField(),
			// The start of its count (module/rules/fight-timing.js): its actions as the count came round, moved on past each
			// count-start action, and those taken this count by key (Follow-Up Shot and the like, p178–190; F-111).
			countActions: countField(),
			countStarts: new fields.ArrayField(new fields.StringField({ required: true, blank: false })),
			// A round it may not act in at all: the one after its First Strike (p72; F-315).
			idleRound: roundField(),
			// The half actions this round's movement has been charged so far, and whether it took a Withdraw (p327–328, p363).
			movedHalves: countField(),
			withdrawing: new fields.BooleanField({ initial: false }),
			// Whether an Incidental action went free beside a movement action this round (p354).
			incidental: new fields.BooleanField({ initial: false }),
			// An Incidental action taken before any movement this round, whose half action comes back when one follows; and
			// a 1-handed Draw a second 1-handed weapon may join (p354, p358; M150).
			incidentalOwed: new fields.BooleanField({ initial: false }),
			drawOpen: new fields.BooleanField({ initial: false }),
			// The half or full action moves taken this round, where the token stood before them and where they left it,
			// then last round's, for an explosion's saves (p338).
			moveKind: moveKindField(),
			moveFrom: pointField(),
			moveTo: pointField(),
			// `last`: the round's last action was a move, which hides an invisible character as it ends (p344).
			lastMove: new fields.SchemaField({ kind: moveKindField(), from: pointField(), to: pointField(), last: new fields.BooleanField({ initial: false }) }),
			// Whether the round's last action so far was a move (p344), and the final attacks made this round (nauseated: 1, p344).
			movedLast: new fields.BooleanField({ initial: false }),
			finalAttacks: countField(),
			// The weapon each of this round's attacks was made with, by id, for Two-Weapon Basics' final attack (p178; M74).
			weaponAttacks: new fields.ArrayField(new fields.StringField({ required: true, blank: false })),
			// Token moves this round that a special surface slowed, for Table 5.2's −2 each (p326–327).
			slowedMoves: countField(),
			// Whether a flier did anything but fly straight and level this round, which costs 1 subdual as it ends (p449).
			flightManeuver: new fields.BooleanField({ initial: false }),
			// The last Press or Delay, which its owner may take back until they act again (module/rules/turn-panel.js; M153).
			turnUndo: new fields.ObjectField({ required: true, nullable: true, initial: null }),
			// Whether an attack from CQB Range asks this character about a stand off (p361; M153): null for the default, a
			// player's character asked and the GC's NPCs not.
			standOffAsk: new fields.BooleanField({ required: true, nullable: true, initial: null }),
			// The round a Ready action was taken in. Untriggered, it lasts to the start of the next round's turn (p361).
			readyRound: roundField(),
			// The target an Aim action is trained on, while it stays within 5 ft. of where it was (p356).
			aimTarget: new fields.StringField({ required: true, blank: true, initial: "" }),
			// Feet that target has moved since, which Aim allows up to 5 ft. of.
			aimMoved: countField(),
			// Refresh: the round it was taken in, and whether an attack has spoiled it since (p361).
			refreshRound: roundField(),
			refreshSpoiled: new fields.BooleanField({ initial: false }),
			// A Joint Action this combatant acts in, on its leader's count in that round (p360).
			jointLeader: new fields.StringField({ required: true, blank: true, initial: "" }),
			jointRound: roundField(),
			// The round a Diversion last succeeded against this combatant; another can't that round (p358).
			divertedRound: roundField(),
			// The round a once-a-round maneuver last succeeded against it, by maneuver (a Feint, p359).
			maneuvered: new fields.ObjectField(),
			// Anticipate actions this combatant has standing against opponents, until its count comes round again (p356).
			anticipated: new fields.ArrayField(new fields.SchemaField({
				opponent: new fields.StringField({ required: true, blank: false }),
				dodge: new fields.NumberField({ required: true, nullable: false, integer: true, initial: 0 }),
				threatCut: new fields.NumberField({ required: true, nullable: false, integer: true, initial: 0 })
			})),
			// Dodge bonuses for 1 full round, until its count comes round again: a Back Flip's or a Sway's after a hit, Dueling
			// Basics' against a chosen opponent, Mobile Defense's (p177, p180, p187, p189; module/rules/stance-moves.js). An
			// empty opponent counts against every attack.
			dodges: new fields.ArrayField(new fields.SchemaField({
				source: new fields.StringField({ required: true, blank: false }),
				opponent: new fields.StringField({ required: true, blank: true, initial: "" }),
				dodge: new fields.NumberField({ required: true, nullable: false, integer: true, initial: 0 }),
				// A bonus to Defense that isn't a dodge bonus, which adds to them (Fake Out's +2, p187).
				plain: new fields.BooleanField({ initial: false })
			})),
			// Bonuses with this combatant's next attack on one opponent: a critical Feint's +2 until the following round
			// ends, an opponent's beaten Taunt or Threaten for the rest of the combat (p359, p363; module/rules/maneuvers.js).
			nextAttacks: new fields.ArrayField(new fields.SchemaField({
				source: new fields.StringField({ required: true, blank: false }),
				opponent: new fields.StringField({ required: true, blank: false }),
				value: new fields.NumberField({ required: true, nullable: false, integer: true, initial: 0 }),
				until: roundField(),
				label: textField()
			})),
			// M65 (module/rules/hit-triggers.js). Opponents this combatant's attacks have dropped this combat, for Stone
			// Cold's Intimidate bonus (p207), and the Overrun final attacks its team has made from its Overrun (p46).
			drops: countField(),
			// M151: the round it last dropped an opponent, until Stare Down's free Threaten spends the drop (p68).
			dropRound: roundField(),
			overrunUsed: countField(),
			// Autofire Mastery's marks: teammates' ranged attacks on the opponent gain the value for 1 full round, until this
			// combatant's count comes round again; `round` is the round it was given, once a round per opponent (p182).
			teamMarks: new fields.ArrayField(new fields.SchemaField({
				source: new fields.StringField({ required: true, blank: false }),
				opponent: new fields.StringField({ required: true, blank: false }),
				value: new fields.NumberField({ required: true, nullable: false, integer: true, initial: 0 }),
				round: new fields.NumberField({ required: true, nullable: false, integer: true, initial: 0 })
			})),
			// This round's non-final unarmed hits, by attack card and opponent, for Brawling Supremacy's final attack (p187).
			unarmedHits: new fields.ArrayField(new fields.SchemaField({
				card: new fields.StringField({ required: true, blank: false }),
				opponent: new fields.StringField({ required: true, blank: false }),
				round: new fields.NumberField({ required: true, nullable: false, integer: true, initial: 0 })
			}))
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
