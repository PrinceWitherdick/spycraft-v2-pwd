import { postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { countStartRefusal, firstStandardRound, openingRound, overrunMoment, roundUnderWay } from "../rules/fight-timing.js";
import { registerActionPart } from "./feat-rules.js";
import { combatantOf } from "./initiative.js";

/**
 * When in a fight a feat's or ability's action may be taken (B6 of the live test's fixes; module/rules/fight-timing.js
 * holds the pure parts):
 * - `countStart`: at the start of the character's own Initiative Count, before anything else they do in it, and once a
 *   count (Follow-Up Shot, Darting Weapon, Two-Hit Combo, Two-Weapon Basics and their second attacks, p178–191; F-111).
 *   It goes with `ownCount`, whose own part (module/actions/strikes.js) refuses another's count first.
 * - `opening`: as the fight's surprise round or first standard round starts, before anyone has acted (Overrun, p46;
 *   F-282); `coveredTerrain`: where one of the character's Terrain feats covers the ground, asked when the map
 *   doesn't say.
 * - Tempo's half action given to a teammate lapses as the Tactician's count ends, if it wasn't taken (p83; F-241).
 * Rounds under way (Synchronized, First Strike) are read by roundActed; the opening rounds by inOpeningRound.
 */

/**
 * Whether anyone in a fight has acted this round (module/rules/fight-timing.js roundUnderWay).
 * @param {Combat|null|undefined} combat
 * @param {object} [options] As roundUnderWay's.
 * @returns {boolean}
 */
export function roundActed(combat, options) {
	if (!combat?.started) return false;
	return roundUnderWay(combat.combatants.map((member) => ({ id: member.id, spent: member.system?.spent, actions: member.system?.actions })), options);
}

/**
 * Whether a fight's round under way is its surprise round or its first standard round (Shoot First, p71).
 * @param {Combat|null|undefined} combat
 * @returns {boolean}
 */
export function inOpeningRound(combat) {
	if (!combat?.started) return false;
	const firstStandard = combat.firstStandardRound ?? firstStandardRound({});
	return openingRound({ round: combat.round, surprise: Boolean(combat.isSurpriseRound), firstStandard });
}

/**
 * A count-start action may be taken now (countStartRefusal), warning if not. Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {boolean|{combatant: Combatant}}
 */
function prepareCountStart(actor, rule) {
	const combatant = combatantOf(actor);
	const combat = combatant?.combat;
	if (!combat?.started) return true;
	const system = combatant.system;
	const refusal = countStartRefusal({
		started: true, ownTurn: combat.combatant?.id === combatant.id, round: combat.round, turnStarted: system.turnStarted,
		actions: system.actions, countActions: system.countActions, taken: system.countStarts, key: rule.key ?? rule.ref
	});
	if (!refusal) return { combatant };
	if (refusal === "notYourTurn") warn("spycraft.combat.notYourTurn", { name: combatant.name });
	else warn(refusal === "already" ? "spycraft.featRules.countAlready" : "spycraft.featRules.countLate", { name: rule.text });
	return false;
}

/**
 * Once the count-start action is taken, its final attack made: the count's start moves on past it, so another such
 * action may still follow (Hail of Fire's second shot, p184), and it's kept as taken this count.
 * @param {Actor} actor
 * @param {object} rule
 * @param {boolean|{combatant: Combatant}} state
 */
async function runCountStart(actor, rule, state) {
	const combatant = state?.combatant;
	if (!combatant?.isOwner || !combatant.combat?.started) return;
	const system = combatant.system;
	await combatant.update({
		"system.countActions": system.actions,
		"system.countStarts": [...new Set([...(system.countStarts ?? []), rule.key ?? rule.ref])]
	});
}

/**
 * Overrun's moment (p46): as the fight's first round starts (its opening surprise round, if there was one), before
 * anyone has acted in it, and never after (overrunMoment). Out of a fight it's refused too: it's declared as one begins.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {boolean}
 */
function prepareOpening(actor, rule) {
	const combat = combatantOf(actor)?.combat;
	if (combat?.started && overrunMoment({ round: combat.round, acted: roundActed(combat) })) return true;
	warn("spycraft.featRules.openingOnly", { name: rule.text });
	return false;
}

/**
 * Ground one of the character's Terrain feats covers (Overrun, p46): refused where the map's terrain is another, and
 * asked where it isn't set.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<boolean>}
 */
async function prepareCoveredTerrain(actor, rule) {
	const covers = [...(actor.system.featEffects?.terrainCovers ?? [])];
	const { mapTerrain } = await import("./map-reading.js");
	const terrain = mapTerrain(actor);
	const names = covers.map((key) => t(`spycraft.npc.terrains.${key}`)).join(", ");
	if (!covers.length || (terrain && !covers.includes(terrain))) {
		warn("spycraft.featRules.notNow", { name: rule.name, text: rule.text });
		return false;
	}
	if (terrain) return true;
	const { confirm } = await import("./check.js");
	return confirm(rule.name ?? rule.text, t("spycraft.featRules.terrainAsk", { name: rule.text, terrains: names }));
}

/**
 * As a Tactician's count ends, a teammate who didn't take the half action Tempo gave them on it loses it (p83; F-241).
 * The active GC's client, from the turn's end (module/documents/combat.js).
 * @param {Combat} combat
 * @param {Combatant} giver Whose count ended.
 */
export async function lapseSurgeGifts(combat, giver) {
	if (!game.users.activeGM?.isSelf || !combat?.started) return;
	const unused = combat.combatants.filter((member) => member.system?.surgeFrom === giver.id && member.system.surgeRound === combat.round);
	if (!unused.length) return;
	await combat.updateEmbeddedDocuments("Combatant", unused.map((member) => ({
		_id: member.id, "system.surgeFrom": "", "system.surgeRound": null, "system.extraHalves": Math.max(0, (member.system.extraHalves ?? 0) - 1)
	})), { turnEvents: false });
	for (const member of unused.filter((entry) => entry.actor)) await postNote(member.actor, t("spycraft.strikes.surgeLapsed", { name: member.name }));
}

/** Called during init, after module/actions/strikes.js registers `ownCount`. */
export function registerFightTiming() {
	registerActionPart({ field: "countStart", prepare: prepareCountStart, run: runCountStart });
	registerActionPart({ field: "opening", prepare: prepareOpening, run: async () => {} });
	registerActionPart({ field: "coveredTerrain", prepare: prepareCoveredTerrain, run: async () => {} });
}
