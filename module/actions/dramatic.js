import { postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { GC_COSTS, dramaticInitiative } from "../rules/action-dice.js";
import { dispositionSide } from "../rules/combat.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { sceneKindThisRound } from "../rules/team-marks.js";
import { rollActionDice, rollerDice, spendGcDice } from "./action-dice.js";
import { chooseOption } from "./check.js";
import { coolCustomerScene } from "./cool-customer.js";
import { MISSION_START_ORDER, registerMissionStart } from "./mission-steps.js";

/**
 * Dramatic scenes (p426): the GC's dice explode on a 1 too, opponents'
 * Initiative is doubled and the GC's dice may raise it, the GC may put up to
 * 3 dice on a DC and dice on an NPC's Defense against a hit, and anyone who
 * dies stays dead. The scene is a world setting the GC turns on from the
 * Mission page of Game Control, by script or for 4 dice (p400).
 */

/** Flag on a character who died in a dramatic scene, who can't return (p426). */
export const DIED_DRAMATIC_FLAG = "diedDramatic";

/** The combat flag that names the round a Tactician made their critical moment (Seize the Moment, p84): {round}. */
export const FLIPPED_FLAG = "flippedRound";

/**
 * Whether the current scene counts as dramatic now: the setting, flipped for the round a Tactician made their critical
 * moment (Seize the Moment, p84; M107; module/actions/class-dice.js). The flip is read from the started combat it was
 * made in, whichever combat the GC is viewing: the viewed one first, then any other whose current round it names.
 * @returns {boolean}
 */
export function dramaticScene() {
	// A Level 8 Cool Customer's scene is standard, whatever else would make it dramatic (p70; M109).
	if (coolCustomerScene().standard) return false;
	const dramatic = Boolean(getSetting(SETTINGS.dramaticScene));
	let combats;
	try {
		combats = [game.combat, ...(game.combats ?? [])].filter((combat) => combat?.started);
	} catch {
		combats = [];
	}
	const round = combats.find((combat) => combat.getFlag(SYSTEM_ID, FLIPPED_FLAG)?.round === combat.round)?.round ?? null;
	return sceneKindThisRound({ dramatic, flipped: round, round });
}

/**
 * Whether a character died in a dramatic scene, and so can't return: not by
 * revolving door, nor by the GC's dice cheating fate (p426). Only the flag
 * noteDeath sets counts: someone who died in a standard scene may still
 * return after the scene turns dramatic.
 * @param {Actor|null|undefined} actor
 * @returns {boolean}
 */
export function diedInDramaticScene(actor) {
	return Boolean(actor?.getFlag(SYSTEM_ID, DIED_DRAMATIC_FLAG));
}

/**
 * An opponent facing the player characters: a combatant no player owns whose
 * token is hostile, as the GC's group Initiative counts them (p325).
 * @param {Combatant} combatant
 * @returns {boolean}
 */
export function isOpponent(combatant) {
	return !combatant.hasPlayerOwner && Boolean(combatant.actor) && dispositionSide(combatant.token?.disposition) < 0;
}

/**
 * Whether a combatant's Initiative is doubled now (p426).
 * @param {Combatant} combatant
 * @returns {boolean}
 */
export const doublesInitiative = (combatant) => dramaticScene() && isOpponent(combatant);

/**
 * A combatant's count from its Initiative check's result: doubled for an
 * opponent in a dramatic scene, at most 50 (p426).
 * @param {Combatant} combatant
 * @param {number} result
 * @returns {number}
 */
export const initiativeCount = (combatant, result) => (doublesInitiative(combatant) ? dramaticInitiative(result) : result);

/**
 * Double the counts of every opponent with one, in each combat (p426): the
 * scene has just turned dramatic.
 */
async function doubleOpponents() {
	for (const combat of game.combats) {
		const updates = combat.combatants.filter((combatant) => isOpponent(combatant) && Number.isFinite(combatant.initiative))
			.map((combatant) => ({ _id: combatant.id, initiative: dramaticInitiative(combatant.initiative), was: combatant.initiative }))
			.filter((update) => update.initiative !== update.was)
			.map(({ _id, initiative }) => ({ _id, initiative }));
		if (updates.length) await combat.keepTurn(() => combat.updateEmbeddedDocuments("Combatant", updates, { turnEvents: false }));
	}
}

/** What runs as a dramatic scene starts (onDramaticSceneStart). */
const SCENE_START_LISTENERS = [];

/**
 * Run a listener on the GC's client each time a dramatic scene starts, once its opponents' counts are doubled (the dead
 * with Guts coming back 2d10 rounds in, p176). Listeners run in the order they were added; one failing doesn't stop
 * the rest.
 * @param {() => Promise<void>} listener
 */
export function onDramaticSceneStart(listener) {
	SCENE_START_LISTENERS.push(listener);
}

/**
 * Make the current scene dramatic (p400, p426): scripted as a complication,
 * which the mission ledger prices, or prompted in play for 4 of the GC's
 * dice. Opponents' counts double. GM only.
 * @param {object} [options]
 * @param {"scripted"|"prompted"} [options.how] Skip the question: the ledger's scene list scripts it (M125).
 * @returns {Promise<boolean>} Whether the scene is dramatic now.
 */
export async function startDramaticScene({ how: preset } = {}) {
	if (!game.user.isGM) return false;
	if (getSetting(SETTINGS.dramaticScene)) return true;
	// Nothing turns a Level 8 Cool Customer's scene dramatic (p70; M109).
	if (coolCustomerScene().standard) {
		warn("spycraft.classAbilities.coolCustomer.noDramatic");
		return false;
	}
	const how = preset ?? await chooseOption({
		title: t("spycraft.dramatic.startTitle"),
		options: [
			{ value: "prompted", label: t("spycraft.dramatic.prompted", { cost: GC_COSTS.dramaticScene }) },
			{ value: "scripted", label: t("spycraft.dramatic.scripted") }
		],
		hint: t("spycraft.dramatic.startHint")
	});
	if (!how) return false;
	if (how === "prompted" && !(await spendGcDice(GC_COSTS.dramaticScene))) return false;
	await setSetting(SETTINGS.dramaticScene, true);
	await doubleOpponents();
	for (const listener of SCENE_START_LISTENERS) {
		try {
			await listener();
		} catch (error) {
			console.error(error);
		}
	}
	await postNote(null, t(`spycraft.dramatic.${how}Note`, { cost: GC_COSTS.dramaticScene }), { mode: "gm" });
	return true;
}

/** The scene is standard again. Doubled counts stay as they are. GM only. */
export async function endDramaticScene() {
	if (game.user.isGM && getSetting(SETTINGS.dramaticScene)) await setSetting(SETTINGS.dramaticScene, false);
}

/**
 * Spend a GC die raising an opponent's Initiative Count by its roll, at any
 * time in a dramatic scene, even mid-combat (p426). GM only.
 * @param {Combatant} combatant
 * @returns {Promise<boolean>}
 */
export async function raiseOpponentCount(combatant) {
	if (!game.user.isGM || !Number.isFinite(combatant?.initiative)) return false;
	if (!doublesInitiative(combatant)) {
		warn("spycraft.dramatic.notOpponent", { name: combatant.name });
		return false;
	}
	if (!(await spendGcDice(1))) return false;
	const { die } = rollerDice(combatant.actor);
	const roll = await rollActionDice({ count: 1, die, dramatic: true });
	const count = combatant.initiative + roll.total;
	await combatant.combat.keepTurn(() => combatant.update({ initiative: count }, { turnEvents: false }));
	await postNote(combatant.actor, t("spycraft.dramatic.raised", { name: combatant.name, total: roll.total, count }), { rolls: [roll], mode: "gm" });
	return true;
}

/**
 * Remember a death in a dramatic scene, and forget it if the GC takes the
 * dead status off by hand. Active GM.
 * @param {ActiveEffect} effect
 * @param {boolean} created
 */
async function noteDeath(effect, created) {
	const actor = effect.parent;
	if (!game.user.isActiveGM || !(actor instanceof Actor) || !effect.statuses?.has("dead")) return;
	const flagged = Boolean(actor.getFlag(SYSTEM_ID, DIED_DRAMATIC_FLAG));
	if (created && !flagged && dramaticScene()) await actor.setFlag(SYSTEM_ID, DIED_DRAMATIC_FLAG, true);
	else if (!created && flagged && !actor.statuses.has("dead")) await actor.unsetFlag(SYSTEM_ID, DIED_DRAMATIC_FLAG);
}

/** Called during init. */
export function registerDramatic() {
	Hooks.on("createActiveEffect", (effect) => noteDeath(effect, true));
	Hooks.on("deleteActiveEffect", (effect) => noteDeath(effect, false));
	// A dramatic scene lasts its scene (p426): the new mission's Intel Phase starts standard (F-079).
	registerMissionStart(endDramaticScene, { order: MISSION_START_ORDER.resets });
}
