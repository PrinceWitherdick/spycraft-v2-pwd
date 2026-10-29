import { signed, t } from "../i18n.js";
import { fluidChanges } from "../rules/initiative.js";
import { SYSTEM_ID } from "../system-id.js";

/**
 * Telling players what happens to their Initiative Count (p325–327, Table
 * 5.2). Every change goes through a combatant's update: the modifiers a
 * round earns, a count moved on the spot, a Ready action's trigger. The
 * client that makes it works out what changed and sends that with the update;
 * each player who owns the combatant then sees it as a notice. The GC follows
 * along on the tracker and the round's summary instead.
 *
 * module/actions/initiative.js imports from here, never the other way round.
 */

/**
 * The update option a combatant's change carries for its owners' notices;
 * `QUIET` marks a change that tells them some other way, such as Press's note,
 * a card's cost line or the round's end.
 */
export const NOTICE_OPTION = `${SYSTEM_ID}Initiative`;
export const QUIET_OPTION = `${SYSTEM_ID}InitiativeQuiet`;

/**
 * A label for a pending modifier on the tracker.
 * @param {{event: string, value: number, label?: string}} entry
 * @returns {string}
 */
export function fluidLabel(entry) {
	return entry.label || t(`spycraft.combat.events.${entry.event}`);
}

/**
 * Modifiers as a list for a line of text, e.g. "Kick −2, Triumph +10".
 * @param {{event: string, value: number, label?: string}[]} entries
 * @returns {string}
 */
export const fluidList = (entries) => entries.map((entry) => `${fluidLabel(entry)} ${signed(entry.value)}`).join(", ");

/**
 * @typedef {object} InitiativeNotice
 * @property {object[]} [added]   Modifiers earned for the round's end.
 * @property {object[]} [removed] Modifiers that no longer count, such as a failed save boosted to a success.
 * @property {{from: number, to: number}} [moved] The count changed on the spot.
 * @property {number} [readyAt]   A Ready action's trigger drops the count to this at the round's end.
 * @property {string} [round]     What the round's end did to the count (module/documents/combat.js).
 */

/**
 * What a combatant's update changes about their Initiative, before it's made.
 * @param {Combatant} combatant
 * @param {object} changed The update, expanded, as preUpdateCombatant has it.
 * @returns {InitiativeNotice|null}
 */
function noticeOf(combatant, changed) {
	const notice = {};
	const pending = changed.system?.pending;
	if (pending && typeof pending === "object") {
		const added = [];
		const removed = [];
		for (const [key, value] of Object.entries(pending)) {
			const change = fluidChanges(combatant.system.pending[key] ?? [], Array.isArray(value) ? value : []);
			added.push(...change.added);
			// A value changed on a card (a second error die) reads as the new one only; another source's loss still shows.
			if (!change.added.length) removed.push(...change.removed);
		}
		if (added.length) notice.added = added;
		if (removed.length) notice.removed = removed;
	}
	const from = combatant.initiative;
	if ("initiative" in changed && Number.isFinite(from) && Number.isFinite(changed.initiative) && changed.initiative !== from) {
		notice.moved = { from, to: changed.initiative };
	}
	const readyAt = changed.system?.readyAt;
	if (Number.isFinite(readyAt) && readyAt !== combatant.system.readyAt && readyAt < (changed.initiative ?? from)) notice.readyAt = readyAt;
	return foundry.utils.isEmpty(notice) ? null : notice;
}

/**
 * A notice's text.
 * @param {string} name
 * @param {InitiativeNotice} notice
 * @returns {string}
 */
function noticeText(name, notice) {
	if (notice.round) return notice.round;
	return [
		notice.added ? t("spycraft.combat.noticeGained", { name, list: fluidList(notice.added) }) : "",
		notice.removed ? t("spycraft.combat.noticeRemoved", { name, list: fluidList(notice.removed) }) : "",
		notice.moved ? t("spycraft.combat.noticeMoved", { name, ...notice.moved }) : "",
		Number.isFinite(notice.readyAt) ? t("spycraft.combat.noticeReady", { name, count: notice.readyAt }) : ""
	].filter(Boolean).join(" ");
}

/**
 * Whether this client's user is told about a combatant: a player who owns it,
 * while the combatant isn't hidden from the table.
 * @param {Combatant} combatant
 * @returns {boolean}
 */
const toldHere = (combatant) => !game.user.isGM && combatant.isOwner && !combatant.hidden;

/** Called during init. */
export function registerInitiativeNotices() {
	// On the client making the change. One update may move several combatants, so notices are kept by id.
	Hooks.on("preUpdateCombatant", (combatant, changed, options) => {
		if (options[QUIET_OPTION] || !combatant.combat?.started) return;
		const notice = noticeOf(combatant, changed);
		if (notice) (options[NOTICE_OPTION] ??= {})[combatant.id] = notice;
	});
	// On every client.
	Hooks.on("updateCombatant", (combatant, _changed, options) => {
		const notice = options[NOTICE_OPTION]?.[combatant.id];
		if (!notice || !toldHere(combatant)) return;
		const text = noticeText(combatant.name, notice);
		if (text) ui.notifications.info(text);
	});
}
