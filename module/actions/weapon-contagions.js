import { postNote } from "../chat/cards.js";
import { t } from "../i18n.js";
import { LOADED_CONTAGION_FLAG, weaponExposure } from "../rules/contagions.js";
import { SYSTEM_ID } from "../system-id.js";
import { onHitLanded, registerSaveConsequence, targetKind } from "./damage.js";
import { contagionName, exposeTo } from "./hazards.js";
import { rollSave } from "./save.js";

/**
 * Contagions on weapons (p303, p337; M117). A Poison pick's dose button may load a dose on one of its owner's weapons
 * (module/actions/covert-gear.js), kept as the weapon's LOADED_CONTAGION_FLAG; the attack's damage carries it
 * (module/actions/attack/damage.js) onto the damage card and the hit. When the hit lands (onHitLanded):
 * - an injector (INJ) exposes a target the hit cost wounds, and otherwise calls for a Reflex save at 10 + the damage
 *   before DR, whose failure exposes them (the save card's `weaponContagion` consequence);
 * - any other contaminated weapon needs lethal damage: it exposes a special character it cost a wound or more after DR,
 *   and a standard one who made the Damage save by 5 or less (the hit's `savedBy`).
 * The dose is used once a hit with it lands, whether or not it exposed anyone.
 */

/**
 * Expose a character to a weapon's contagion, and say so.
 * @param {Actor} actor
 * @param {{contagion: string, name?: string}} load
 * @returns {Promise<string>}
 */
async function exposeToLoad(actor, load) {
	const line = await exposeTo(actor, load.contagion, load.name ?? contagionName(load.contagion), load.delivery === "contact" ? "contact" : "injury");
	return line || t("spycraft.covert.shrugged", { name: actor.name });
}

/**
 * A hit landed: a contaminated weapon's contagion may expose its target, and its dose is used.
 * @param {Actor} actor
 * @param {import("../rules/hits.js").Hit} hit
 * @param {{vitality: number, wounds: number, savedBy?: number}} lost
 */
async function onContaminatedHit(actor, hit, lost) {
	const load = hit.contagion;
	if (!load?.contagion || !actor?.system?.saves) return;
	const injector = (hit.qualities ?? []).includes("INJ");
	const damage = (hit.amounts ?? []).reduce((sum, amount) => sum + (Number(amount) || 0), 0);
	const exposure = weaponExposure({
		injector, special: targetKind(actor) === "special", lethal: (hit.types ?? ["lethal"]).includes("lethal"),
		wounds: lost.wounds ?? 0, savedBy: Number.isFinite(lost.savedBy) ? lost.savedBy : null, damage,
		contact: load.delivery === "contact", touch: Boolean(load.touch)
	});
	const name = load.name || contagionName(load.contagion);
	if (exposure.exposed) await postNote(actor, await exposeToLoad(actor, load), { mode: "gm" });
	else if (exposure.save) {
		await rollSave(actor, exposure.save.key, {
			dc: exposure.save.dc, reason: t("spycraft.weaponContagion.injectorReason", { contagion: name }),
			consequence: { type: "weaponContagion", contagion: load.contagion, name }
		});
	} else await postNote(actor, t("spycraft.weaponContagion.notExposed", { name: actor.name, contagion: name }), { mode: "gm" });
	// The dose went in with the hit.
	const weapon = load.weapon ? fromUuidSync(load.weapon) : null;
	if (weapon?.isOwner && weapon.getFlag(SYSTEM_ID, LOADED_CONTAGION_FLAG)) await weapon.unsetFlag(SYSTEM_ID, LOADED_CONTAGION_FLAG);
}

/**
 * Load a dose of a contagion on a weapon (p337): the next hit with it that lands carries it.
 * @param {Item} weapon
 * @param {{contagion: string, name: string, item?: string}} load
 */
export async function loadWeapon(weapon, load) {
	await weapon.setFlag(SYSTEM_ID, LOADED_CONTAGION_FLAG, {
		contagion: load.contagion, name: load.name, item: load.item ?? "", weapon: weapon.uuid,
		// On contact, any melee or unarmed hit delivers it; otherwise it must get into a wound (p337; M150).
		delivery: load.delivery === "contact" ? "contact" : "injury"
	});
}

/**
 * The contagion a weapon carries, if any.
 * @param {Item|null} weapon
 * @returns {{contagion: string, name: string}|null}
 */
export const loadedContagion = (weapon) => weapon?.getFlag?.(SYSTEM_ID, LOADED_CONTAGION_FLAG) ?? null;

/** Called during init. */
export function registerWeaponContagions() {
	onHitLanded(onContaminatedHit);
	// A failed injector save exposes the character (p303).
	registerSaveConsequence("weaponContagion", async (actor, consequence, { lines }) => {
		lines.push(await exposeToLoad(actor, consequence));
	});
}
