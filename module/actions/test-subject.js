import { postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { ALTERNATE_IDENTITY, NATURAL_KIND_FLAG, naturalAttack } from "../rules/npc-qualities.js";
import { registerGearPlay } from "../sheets/gear-play.js";
import { SYSTEM_ID } from "../system-id.js";
import { registerCheckSituation } from "./check.js";
import { refuse } from "./check-results.js";
import { registerActionPart } from "./feat-rules.js";
import { FITTED_FLAG } from "./readiness.js";
import { sourceFor } from "../rules/books.js";

/**
 * M138: Test Subject's NPC qualities that were notes (p27; the qualities on p448–450), played for an agent.
 * - Augmented: the player builds in 1 owned Caliber I item from its gear sheet. The agent is then always proficient
 *   with it, readies it as a free action, and can't be disarmed of it (module/actions/readiness.js fittedWeapon).
 * - Natural attack: the option's pick is a Table 7.12 row; its action makes the Caliber II unarmed weapon an NPC's
 *   quality makes (module/actions/npc.js makeNaturalWeapon), built in as augmented's is.
 * - Alternate identity: an action puts the agent in it (2 full rounds), and while they're in it, a check aimed at them
 *   to see through it has its DC raised by 10 (p448), as an NPC's does (module/actions/covert-gear.js).
 * - Hulking is a `sizeSteps` effect the agent's Size reads (module/rules/agent.js).
 * The qualities' GC approval stays the table's.
 */

/** The status an agent in their alternate identity holds (module/rules/conditions.js). */
export const ALTERNATE_IDENTITY_STATUS = "alternateIdentity";

/** The most an augmented agent's built-in item may be (p27: Caliber I). */
const AUGMENTED_CALIBER = 1;

/** The flag on a natural attack's weapon, naming the rule that made it. */
const NATURAL_FLAG = "naturalAttack";

/**
 * The gear sheet's part for an augmented agent's item: build it in, or take it out (p27, p448).
 * @param {Item} item
 * @param {import("../sheets/gear-play.js").GearPlayHelpers} helpers
 */
function augmentedPlay(item, { actor, editable, button }) {
	if (actor?.type !== "agent" || !actor.system.featEffects?.augmentedItem) return null;
	const fitted = Boolean(item.getFlag(SYSTEM_ID, FITTED_FLAG));
	if (fitted) {
		return { lines: [t("spycraft.testSubject.builtInLine")], buttons: editable ? [button("takeOut", "spycraft.testSubject.takeOut", "fa-solid fa-screwdriver")] : [] };
	}
	if ((Number(item.system.caliber) || 0) > AUGMENTED_CALIBER) return null;
	return { lines: [], buttons: editable ? [button("buildIn", "spycraft.testSubject.buildIn", "fa-solid fa-microchip")] : [] };
}

/**
 * Build an item in: only one at a time, of Caliber I (p27).
 * @param {Item} item
 */
async function buildIn(item) {
	const actor = item.parent;
	if (!actor?.isOwner) return null;
	const other = actor.items.find((entry) => entry !== item && entry.getFlag(SYSTEM_ID, FITTED_FLAG) && !entry.getFlag(SYSTEM_ID, NATURAL_FLAG));
	if (other) return warn("spycraft.testSubject.oneBuiltIn", { item: other.name });
	if ((Number(item.system.caliber) || 0) > AUGMENTED_CALIBER) return warn("spycraft.testSubject.tooHigh", { item: item.name });
	await item.setFlag(SYSTEM_ID, FITTED_FLAG, true);
	return postNote(actor, t("spycraft.testSubject.builtIn", { name: actor.name, item: item.name }));
}

/**
 * Take a built-in item out.
 * @param {Item} item
 */
async function takeOut(item) {
	if (!item.parent?.isOwner) return null;
	await item.unsetFlag(SYSTEM_ID, FITTED_FLAG);
	return postNote(item.parent, t("spycraft.testSubject.takenOut", { name: item.parent.name, item: item.name }));
}

/**
 * A natural attack's weapon: refused once the agent has the one this rule made, or without the attack picked.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {object|false}
 */
function prepareNaturalWeapon(actor, rule) {
	const spec = rule.naturalWeapon ?? {};
	const attack = naturalAttack(spec.attack, spec.caliber);
	if (!attack?.damage) return refuse("spycraft.testSubject.pickAttack", { source: rule.name });
	if (actor.items.some((item) => item.getFlag(SYSTEM_ID, NATURAL_FLAG) === rule.ref)) return refuse("spycraft.testSubject.hasAttack", { source: rule.name });
	return { attack, key: spec.attack, caliber: Number(spec.caliber) || 1 };
}

/**
 * Make the natural attack's weapon: an unarmed weapon with Table 7.12's damage, ranges and quality (p451), built in.
 * @param {Actor} actor
 * @param {object} rule
 * @param {object} state prepareNaturalWeapon's.
 */
async function runNaturalWeapon(actor, rule, { attack, key, caliber }) {
	const name = t(`spycraft.npc.naturalAttacks.${key}`);
	const [item] = await actor.createEmbeddedDocuments("Item", [{
		type: "weapon",
		name,
		img: "icons/skills/melee/unarmed-punch-fist.webp",
		system: { category: "unarmed", caliber, damage: attack.damage, errorThreat: attack.errorThreat, qualities: attack.qualities, source: sourceFor(451) },
		// Which attack it is, for its attack type, grapple and target Size (module/actions/attack/roll.js).
		flags: { [SYSTEM_ID]: { [NATURAL_FLAG]: rule.ref, [NATURAL_KIND_FLAG]: key, [FITTED_FLAG]: true } }
	}]);
	if (item) await postNote(actor, t("spycraft.testSubject.attackMade", { name: actor.name, item: name, source: rule.name }));
}

/**
 * An agent in their alternate identity raises the DC of a check aimed at them to see through it by 10 (p448).
 * @param {Actor} _actor
 * @param {{aimedAt: Actor|null}} context
 */
function seeThroughAgent(_actor, { aimedAt }) {
	if (aimedAt?.type !== "agent" || !aimedAt.statuses?.has(ALTERNATE_IDENTITY_STATUS)) return null;
	return { addedDc: ALTERNATE_IDENTITY.dc, reason: t("spycraft.covert.seeThrough", { dc: ALTERNATE_IDENTITY.dc }) };
}

/** Called during init. */
export function registerTestSubject() {
	registerGearPlay("augmented", { order: 7, context: augmentedPlay, actions: { buildIn, takeOut } });
	registerActionPart({ field: "naturalWeapon", posts: true, prepare: prepareNaturalWeapon, run: runNaturalWeapon });
	for (const key of ["notice.awareness", "search.perception", "investigation.research"]) {
		registerCheckSituation(key, seeThroughAgent, { everyRoll: true, quick: true });
	}
}
