import { appendControls, flagState, postNote } from "../chat/cards.js";
import { t } from "../i18n.js";
import { BLEEDING_RELAPSE, firstRelapse, relapseHours } from "../rules/inventions.js";
import { SYSTEM_ID } from "../system-id.js";
import { addStatus } from "./conditions.js";
import { onClockTick } from "./scene.js";

/**
 * A contagion's bleeding that begins again (Table 2.41 **, p155). An invented contagion may bring bleeding that lasts
 * until it's stopped, and even then each hour after has a 1 in 6 chance that it starts again.
 *
 * The bleeding status a contagion gives carries a `relapse` flag naming the contagion (module/actions/hazards.js
 * contagionEffect). When that status goes, however it was stopped, the active GC's client notes the time on the
 * character (the `bleedRelapse` flag: {source, checked}) and whispers the GC a card saying so. As the game clock moves,
 * the same client rolls 1d6 for each whole hour gone by, in order: the first 1 gives the bleeding back, with its flag,
 * so stopping it again starts the hours over. The table sets no end to this, so the card has the GC's button to end it,
 * when the contagion has run its course or been cured.
 */

/** The actor flag for a stopped bleed that may begin again, and the chat flag on the card that says so. */
const FLAG = "bleedRelapse";
const CARD_FLAG = "bleedRelapseCard";
const STATUS = "bleeding";

/** The most hours rolled for at once: past it a 1 is all but sure, and the clock may have moved by months. */
const MOST_HOURS = 100;

/**
 * A contagion's bleeding status is gone: from now it may begin again. The active GC's client.
 * @param {ActiveEffect} effect
 * @param {object} [options] The deletion's: a status replaced by another of itself isn't stopped.
 */
async function onBleedingStopped(effect, options) {
	const actor = effect.parent;
	if (!game.user.isActiveGM || !(actor instanceof Actor) || !effect.statuses?.has(STATUS)) return;
	const relapse = effect.flags?.[SYSTEM_ID]?.relapse;
	if (!relapse || options?.[SYSTEM_ID]?.replaced) return;
	// Still bleeding from another effect, or dead: nothing has been stopped.
	if (actor.statuses.has(STATUS) || actor.statuses.has("dead")) return;
	await actor.setFlag(SYSTEM_ID, FLAG, { source: relapse.source ?? "", checked: game.time.worldTime });
	await postNote(actor, t("spycraft.bleedRelapse.stopped", { name: actor.name, source: relapse.source ?? "" }), {
		mode: "gm", flags: { [CARD_FLAG]: { actor: actor.uuid } }
	});
}

/**
 * As the game clock moves, roll for each whole hour since a contagion's bleeding was stopped (p155 **).
 * @param {{inPlay: () => Actor[]}} tick
 */
async function tickRelapses({ inPlay }) {
	const now = game.time.worldTime;
	for (const actor of inPlay()) {
		const record = actor.getFlag(SYSTEM_ID, FLAG);
		if (!record) continue;
		if (actor.statuses.has("dead")) {
			await actor.unsetFlag(SYSTEM_ID, FLAG);
			continue;
		}
		const hours = Math.min(MOST_HOURS, relapseHours(record.checked, now));
		if (hours < 1) continue;
		const roll = await new Roll(`${hours}d${BLEEDING_RELAPSE.faces}`).evaluate();
		const hour = firstRelapse(roll.dice[0].results.map((result) => result.result));
		if (!hour) {
			await actor.setFlag(SYSTEM_ID, FLAG, { ...record, checked: record.checked + hours * BLEEDING_RELAPSE.seconds });
			continue;
		}
		await actor.unsetFlag(SYSTEM_ID, FLAG);
		await addStatus(actor, STATUS, { flags: { relapse: { source: record.source ?? "" } } });
		await postNote(actor, t("spycraft.bleedRelapse.again", { name: actor.name, source: record.source ?? "", hour }), { rolls: [roll] });
	}
}

/**
 * The GC's button on the card: the contagion is over, so the bleeding won't come back.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateCard(message, html) {
	const state = flagState(message, CARD_FLAG);
	const actor = state ? fromUuidSync(state.actor) : null;
	if (!game.user.isGM || !actor?.getFlag(SYSTEM_ID, FLAG)) return;
	appendControls(html, [{ action: "end", icon: "fa-solid fa-droplet-slash", label: t("spycraft.bleedRelapse.end") }], "bleedRelapseAction", async () => {
		await actor.unsetFlag(SYSTEM_ID, FLAG);
		await postNote(actor, t("spycraft.bleedRelapse.ended", { name: actor.name }), { mode: "gm" });
	});
}

/** Called during init. */
export function registerBleedRelapse() {
	Hooks.on("deleteActiveEffect", (effect, options) => onBleedingStopped(effect, options).catch((error) => console.error(error)));
	onClockTick(tickRelapses);
	Hooks.on("renderChatMessageHTML", activateCard);
}
