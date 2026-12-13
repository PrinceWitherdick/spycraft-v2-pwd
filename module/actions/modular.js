import { postNote } from "../chat/cards.js";
import { cardState } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { hasQuality } from "../rules/gear-codes.js";
import { complexityOf } from "../rules/repair.js";
import { modularConfigurations, modularName } from "../rules/weapons.js";
import { registerGearPlay } from "../sheets/gear-play.js";
import { packId } from "../system-id.js";
import { chooseOption, rollSkillCheck } from "./check.js";
import { currentThreatLevel } from "./threat-level.js";

/**
 * Modular weapons (MOD, Bag Full of Guns: This Is My Gun p3, This Is My Rifle p4; F-063): rebuilt in the field without
 * tools into another configuration, each with a stat line of its own. Switching takes the time in brackets and a
 * Mechanics/Modify check against the weapon's Complexity, as fitting an upgrade does; on a success the weapon takes the
 * configuration's stat line, keeping what's its own (its pick, whether it's carried, its shots and where it's fitted).
 */

/** The fields of a configuration's catalogue entry that are the owned weapon's own, kept as it's rebuilt. */
const OWN_FIELDS = Object.freeze(["carried", "installedIn", "pick", "quantity"]);

/**
 * The time the quality's brackets give a switch, or "".
 * @param {Item} weapon
 * @returns {string}
 */
const switchTime = (weapon) => String((weapon.system.qualityList ?? []).find((quality) => quality.code === "MOD")?.param ?? "").trim();

/**
 * Rebuild a modular weapon into another configuration: choose it, then make the Modify check.
 * @param {Item} weapon
 * @returns {Promise<ChatMessage|null>}
 */
async function reconfigure(weapon) {
	const actor = weapon.parent;
	if (!actor?.isOwner) return null;
	const pack = game.packs.get(packId("weapons"));
	const index = pack ? await pack.getIndex() : [];
	const names = modularConfigurations(weapon.name, [...index].map((entry) => entry.name));
	if (!names.length) return warn("spycraft.modular.none", { item: weapon.name });
	const options = names.map((name) => ({ value: index.find((entry) => entry.name === name)._id, label: modularName(name).configuration }));
	const id = options.length === 1 ? options[0].value : await chooseOption({ title: weapon.name, label: t("spycraft.modular.to"), options });
	if (!id) return null;
	const configuration = await pack.getDocument(id);
	const complexity = complexityOf(weapon.system.complexity, currentThreatLevel());
	const time = switchTime(weapon);
	const reason = t(time ? "spycraft.modular.reasonTime" : "spycraft.modular.reason", { item: weapon.name, configuration: modularName(configuration.name).configuration, time });
	const card = await rollSkillCheck(actor, "mechanics", {
		check: "modify",
		parts: [{ ...(complexity.dc != null ? { dc: complexity.dc } : {}), error: complexity.error, reason }],
		cardExtra: { reconfigure: { item: weapon.uuid, to: configuration.uuid } }
	});
	if (!card) return null;
	const outcome = cardOutcome(cardState(card) ?? {});
	if (!outcome?.success) return card;
	const source = configuration.toObject();
	const stats = Object.fromEntries(Object.entries(source.system).filter(([key]) => !OWN_FIELDS.includes(key)));
	const from = weapon.name;
	await weapon.update({ name: source.name, img: source.img, system: stats });
	await postNote(actor, t("spycraft.modular.done", { name: actor.name, item: from, configuration: modularName(source.name).configuration }));
	return card;
}

/**
 * The gear sheet's line and button for a modular weapon.
 * @param {Item} item
 * @param {import("../sheets/gear-play.js").GearPlayHelpers} helpers
 */
function modularPlay(item, { editable, button }) {
	if (item.type !== "weapon" || !hasQuality(item.system.qualityList ?? [], "MOD")) return null;
	const time = switchTime(item);
	return {
		lines: [t(time ? "spycraft.modular.lineTime" : "spycraft.modular.line", { time })],
		buttons: editable ? [button("reconfigure", "spycraft.modular.reconfigure", "fa-solid fa-screwdriver-wrench")] : []
	};
}

/** Called during init. */
export function registerModular() {
	registerGearPlay("modular", { order: 40, context: modularPlay, actions: { reconfigure } });
}
