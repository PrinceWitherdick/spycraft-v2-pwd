import { t } from "../i18n.js";
import { SHIELD_BASH, SHIELD_BASH_FLAG, bashingShield, isShield, shieldDrLost } from "../rules/shields.js";
import { SYSTEM_ID } from "../system-id.js";
import { button, registerGearPlay } from "../sheets/gear-play.js";
import { registerAttackStep } from "./attack-steps.js";

/**
 * M146: a shield as a weapon (p287), the Foundry side of module/rules/shields.js.
 *
 * A worn shield's gear sheet has a Strike with it button in its In play part, which makes an attack with a stand-in
 * weapon of the bash's statistics (shieldStandIn), as the Boom Stick's club is made (module/actions/holds.js). The
 * attack keeps the shield's id. Once it's made in a fight, the shield's flag records the combat, round and turn, and the
 * loadout leaves the shield's DR out for 1 full round from then (module/rules/gear.js deriveLoadout). As the rounds
 * turn, the wielders of shields that struck are prepared again, so their DR comes back on time.
 *
 * Kept light: the agent's data model imports shieldDrLostNow from here.
 */

/**
 * Where a combat stands now, for a shield's DR: its id, round and turn, while it's under way. With a combatant, also
 * where that combatant stands in the order now (`own`), so a bash's round ends at the striker's turn even after the
 * order has moved.
 * @param {string|null|undefined} id A combat's id.
 * @param {string|null} [combatant] A combatant's id.
 * @returns {import("../rules/shields.js").CombatClock|null}
 */
export function combatClock(id, combatant = null) {
	const combat = id ? globalThis.game?.combats?.get?.(id) : null;
	if (!combat?.started) return null;
	const own = combatant ? (combat.turns ?? []).findIndex((entry) => entry.id === combatant) : -1;
	return { combat: combat.id, round: combat.round, turn: combat.turn ?? 0, ...(own >= 0 ? { own } : {}) };
}

/**
 * Whether a shield's DR is lost now, from its flag (p287).
 * @param {Item} item
 * @returns {boolean}
 */
export function shieldDrLostNow(item) {
	const bash = item?.getFlag?.(SYSTEM_ID, SHIELD_BASH_FLAG);
	return shieldDrLost(bash, combatClock(bash?.combat, bash?.combatant ?? null));
}

/**
 * A shield as it strikes (p287): a weapon of its holder's made for the one attack, never saved, with the bash's
 * statistics. It keeps the shield's id, and is in hand already, since the shield is worn.
 * @param {Actor} actor
 * @param {Item} shield
 * @returns {Item}
 */
export function shieldStandIn(actor, shield) {
	const source = shield.toObject();
	const stand = new CONFIG.Item.documentClass({
		_id: source._id, name: t("spycraft.shieldBash.name", { shield: shield.name }), type: "weapon", img: source.img, system: bashingShield(source.system)
	}, { parent: actor });
	stand.shieldBash = { shield: shield.id };
	return stand;
}

/**
 * The In play part of a shield's sheet: what striking with it does, whether its DR is lost now, and the button.
 * @param {Item} item
 * @param {import("../sheets/gear-play.js").GearPlayHelpers} helpers
 * @returns {{lines: string[], buttons: object[]}|null}
 */
function shieldPlay(item, { actor, editable }) {
	if (actor?.type !== "agent" || !isShield(item)) return null;
	const lines = [t("spycraft.shieldBash.line", { damage: SHIELD_BASH.damage, errorThreat: SHIELD_BASH.errorThreat, qualities: SHIELD_BASH.qualities })];
	const bash = item.getFlag(SYSTEM_ID, SHIELD_BASH_FLAG);
	if (shieldDrLostNow(item)) lines.push(t("spycraft.shieldBash.drLost", { round: (Number(bash.round) || 0) + 1 }));
	const buttons = editable && item.system.worn ? [button("shieldBash", "spycraft.shieldBash.button", "fa-solid fa-shield-halved")] : [];
	if (!item.system.worn) lines.push(t("spycraft.shieldBash.wearFirst"));
	return { lines, buttons };
}

/**
 * Strike with a worn shield: an attack with its stand-in (module/actions/attack/roll.js rollAttack).
 * @param {Item} item
 * @returns {Promise<ChatMessage|null>}
 */
async function strike(item) {
	const actor = item.parent;
	if (!actor?.isOwner) return null;
	const { rollAttack } = await import("./attack.js");
	return rollAttack(actor, { weapon: item.id });
}

/**
 * After a shield struck in a fight, record when on the shield: its DR is lost for 1 full round from then (p287).
 * @param {Actor} actor
 * @param {Item|null} weapon The stand-in.
 */
async function markBashed(actor, weapon) {
	const shield = weapon?.shieldBash ? actor.items.get(weapon.shieldBash.shield) : null;
	if (!shield?.isOwner) return;
	const { combatantOf } = await import("./initiative.js");
	const combatant = combatantOf(actor);
	// Who struck, and where they stood in the order as they did (`own`), so a bash on their own turn ends at their
	// turn wherever the order has put it by then, and one on someone else's turn a full round on.
	const clock = combatClock(combatant?.combat?.id, combatant?.id ?? null);
	if (clock) await shield.setFlag(SYSTEM_ID, SHIELD_BASH_FLAG, { own: null, ...clock, combatant: combatant.id });
}

/**
 * A round or turn passed, or a fight ended: the wielders of shields that struck in it are prepared again, so the
 * DR the shield lost comes back on time.
 * @param {Combat} combat
 */
function refreshBashers(combat) {
	for (const combatant of combat.combatants ?? []) {
		const actor = combatant.actor;
		const struck = actor?.items?.some((item) => isShield(item) && item.getFlag(SYSTEM_ID, SHIELD_BASH_FLAG)?.combat === combat.id);
		if (!struck) continue;
		actor.reset();
		for (const app of Object.values(actor.apps ?? {})) if (app.rendered) app.render();
	}
}

/** Called during init. */
export function registerShieldBash() {
	registerGearPlay("shieldBash", { order: 87, context: shieldPlay, actions: { shieldBash: strike } });
	registerAttackStep("shieldBash", {
		// The card says what striking costs (p287).
		rolled: ({ weapon, card }) => {
			if (weapon?.shieldBash) card.attack.notes.push(t("spycraft.shieldBash.cardNote"));
		},
		after: async ({ actor, weapon }) => {
			if (weapon?.shieldBash) await markBashed(actor, weapon);
		}
	});
	Hooks.on("updateCombat", (combat, changes) => {
		if ("round" in changes || "turn" in changes) refreshBashers(combat);
	});
	Hooks.on("deleteCombat", refreshBashers);
}
