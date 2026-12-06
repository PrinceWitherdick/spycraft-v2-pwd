import { appendControls, flagState, postNote } from "../chat/cards.js";
import { t, unitText, warn } from "../i18n.js";
import { RATINGS } from "../rules/organizations.js";
import { doomContagionHolds, doomTimeUp, failurePays } from "../rules/subplots.js";
import { TIME_UNITS } from "../rules/time.js";
import { WEALTH_STAT_MIN } from "../rules/wealth.js";
import { SYSTEM_ID } from "../system-id.js";
import { playerAgents } from "./action-dice.js";
import { askFields, chooseOption } from "./check.js";
import { missionEpoch } from "./check-results.js";
import { addStatus } from "./conditions.js";
import { contagionName, doomRecord, exposeTo, releaseDoom, rollDoomSave } from "./hazards.js";
import { organizationOf } from "./membership.js";
import { MISSION_END_ORDER, registerMissionEnd } from "./mission-steps.js";
import { onClockTick } from "./scene.js";

/**
 * Impending Doom's forms (p57–58; M139). An enemy force brings surprise dice as it activates (module/actions/
 * subplot-play.js). A contagion of the GC's choice holds the agent while the Subplot is open: a record of its own in
 * their hazards (module/actions/hazards.js) whose save comes at the end of each mission the Subplot is active in, and
 * whose effects nothing recovers or treats until it ends. A time limit is a world time: when the clock passes it, the
 * GC gets a card that takes the stake. A finale marked failed still pays its XP, so it completes, and its card offers
 * the stake too. A contact at stake is out of play until the Subplot ends.
 */

/** The flag on a stake card: {subplot, paid}. */
const STAKE_FLAG = "doomStake";

/** What a contact at stake is while the Subplot holds it (module/data-models/dossier.js ContactModel). */
const HELD_CONTACT = "subplot";

/** @param {Item} item @returns {boolean} */
const isDoom = (item) => item?.type === "subplot" && item.system.kind === "impendingDoom";

/* -------------------------------------------- */
/*  The contagion                                */
/* -------------------------------------------- */

/**
 * Put an Impending Doom's contagion on its agent, or take an old one off, as the Subplot's form and contagion now
 * stand (p57). The active GM, as an item changes; at the mission's end, the GM who ends it (`endingMission`), since
 * the mission's steps run on that GM's client alone.
 * @param {Item} item
 * @param {object} [options]
 * @param {boolean} [options.endingMission=false]
 * @returns {Promise<void>}
 */
async function settleDoomContagion(item, { endingMission = false } = {}) {
	const actor = item.parent;
	if (!(endingMission ? game.user.isGM : game.user.isActiveGM) || actor?.type !== "agent") return;
	const record = doomRecord(actor, item.uuid);
	const wanted = item.system.doomHolds ? item.system.doom.contagion : "";
	if (record && record.contagion !== wanted) {
		const line = await releaseDoom(actor, item.uuid);
		if (line) await postNote(actor, line, { mode: "gm" });
	}
	if (wanted && (!record || record.contagion !== wanted)) {
		const line = await exposeTo(actor, wanted, t("spycraft.subplot.doom.reason", { subplot: item.name }), "", { doom: item.uuid });
		if (line) await postNote(actor, line, { mode: "gm" });
	}
}

/**
 * The end of a mission (p57): each Impending Doom contagion whose Subplot was active this mission calls for its save,
 * once. A payout earlier ends the activation but marks the mission it was active in (module/actions/dossier.js). GM
 * only.
 * @param {{agents: Actor[]}} context
 */
async function endMissionDooms({ agents }) {
	if (!game.user.isGM) return;
	const mission = missionEpoch();
	for (const actor of agents) {
		for (const item of actor.items.filter((entry) => isDoom(entry) && entry.system.doomHolds)) {
			const doom = item.system.doom;
			if (doom.savedIn === mission || !(item.system.active || doom.lastActive === mission)) continue;
			await settleDoomContagion(item, { endingMission: true });
			await item.update({ "system.doom.savedIn": mission });
			const lines = await rollDoomSave(actor, item.uuid);
			if (lines.length) await postNote(actor, lines.join(" "), { mode: "gm" });
		}
	}
}

/* -------------------------------------------- */
/*  The time limit                               */
/* -------------------------------------------- */

/**
 * Set an Impending Doom's time limit from now, or clear it (p57). The owner and the GC work it out together.
 * @param {Item} item
 * @param {boolean} [clear=false]
 * @returns {Promise<boolean>}
 */
export async function setDoomDeadline(item, clear = false) {
	if (!isDoom(item) || !item.isOwner) return false;
	if (clear) return Boolean(await item.update({ "system.doom.deadline": null, "system.doom.timeUp": false }));
	const units = ["day", "hour", "minute"];
	const form = await askFields({
		title: t("spycraft.subplot.doom.deadlineTitle"), icon: "fa-solid fa-hourglass-half", hint: t("spycraft.subplot.doom.deadlineHint"),
		ok: t("spycraft.subplot.doom.setDeadline"),
		fields: [
			{ name: "count", label: t("spycraft.subplot.doom.deadlineCount"), value: 1, min: 1 },
			{ name: "unit", label: t("spycraft.subplot.doom.deadlineUnit"), value: "day", options: units.map((unit) => ({ value: unit, label: t(`spycraft.time.${unit}`) })) }
		]
	});
	const count = Math.trunc(Number(form?.count));
	if (!form || !(count >= 1) || !units.includes(form.unit)) return false;
	const deadline = game.time.worldTime + count * TIME_UNITS[form.unit];
	await item.update({ "system.doom.deadline": deadline, "system.doom.timeUp": false });
	await postNote(item.parent, t("spycraft.subplot.doom.deadlineSet", { subplot: item.name, time: unitText(count, form.unit) }), { mode: "gm" });
	return true;
}

/**
 * The clock passes an Impending Doom's time limit (p57): the GC is told once, with a card that takes the stake.
 * Active GM only, as a clock tick (onClockTick), so ticks close together are taken one after another and can't both
 * find the time limit unmarked.
 */
async function checkDeadlines() {
	if (!game.user.isActiveGM) return;
	const now = game.time.worldTime;
	for (const actor of playerAgents()) {
		for (const item of actor.items.filter((entry) => isDoom(entry) && entry.system.open && !entry.system.doom.timeUp)) {
			if (!doomTimeUp(item.system, now)) continue;
			await item.update({ "system.doom.timeUp": true });
			await postStakeCard(item, "spycraft.subplot.doom.timeUp");
		}
	}
}

/* -------------------------------------------- */
/*  The stake                                    */
/* -------------------------------------------- */

/**
 * Tell the GC what an Impending Doom costs now, with a button that takes it (p57–58).
 * @param {Item} item
 * @param {string} key The card's line.
 * @returns {Promise<ChatMessage|null>}
 */
async function postStakeCard(item, key) {
	const stake = item.system.doom.stake;
	const what = stake ? t(`spycraft.subplot.doom.stakes.${stake}`) : t("spycraft.subplot.doom.noStake");
	return postNote(item.parent, t(key, { name: item.parent.name, subplot: item.name, stake: what }), {
		mode: "gm", flags: stake && !item.system.doom.stakePaid ? { [STAKE_FLAG]: { subplot: item.uuid, paid: false } } : undefined
	});
}

/**
 * Take an Impending Doom's stake (p57–58): 1 point of a Wealth statistic, 1 of the Faction's Ratings, the contact
 * (who dies), the agent (dead), or something the GC plays out. GM only.
 * @param {Item} item
 * @returns {Promise<string|null>} The line saying what was lost, or null if called off.
 */
export async function takeStake(item) {
	if (!game.user.isGM || !isDoom(item)) return null;
	const actor = item.parent;
	const doom = item.system.doom;
	if (doom.stakePaid) {
		warn("spycraft.subplot.doom.stakeTaken", { subplot: item.name });
		return null;
	}
	let line;
	switch (doom.stake) {
		case "wealth": {
			const stats = ["lifestyle", "possessions"];
			const choice = await chooseOption({
				title: t("spycraft.subplot.doom.stakes.wealth"), label: t("spycraft.subplot.doom.wealthStat"),
				options: stats.map((key) => ({ value: key, label: `${t(`spycraft.wealth.${key}`)} (${actor.system._source.wealth[key]})` }))
			});
			if (!stats.includes(choice)) return null;
			const value = Math.max(WEALTH_STAT_MIN, actor.system._source.wealth[choice] - 1);
			await actor.update({ [`system.wealth.${choice}`]: value });
			line = t("spycraft.subplot.doom.lostWealth", { name: actor.name, stat: t(`spycraft.wealth.${choice}`), value });
			break;
		}
		case "faction": {
			const organization = organizationOf(actor);
			if (!organization) {
				warn("spycraft.subplot.doom.noFaction", { name: actor.name });
				return null;
			}
			const choice = await chooseOption({
				title: t("spycraft.subplot.doom.stakes.faction"), label: t("spycraft.subplot.doom.factionRating"),
				options: RATINGS.map((key) => ({ value: key, label: `${t(`spycraft.organization.ratings.${key}`)} (${organization.system._source.ratings[key]})` }))
			});
			if (!RATINGS.includes(choice)) return null;
			const value = Math.max(0, organization.system._source.ratings[choice] - 1);
			await organization.update({ [`system.ratings.${choice}`]: value });
			line = t("spycraft.subplot.doom.lostRating", { organization: organization.name, rating: t(`spycraft.organization.ratings.${choice}`), value });
			break;
		}
		case "contact": {
			const contact = actor.items.get(doom.contact);
			if (!contact) {
				warn("spycraft.subplot.doom.noContact", { subplot: item.name });
				return null;
			}
			await contact.delete();
			line = t("spycraft.subplot.doom.lostContact", { name: actor.name, contact: contact.name });
			break;
		}
		case "death":
			await addStatus(actor, "dead");
			line = t("spycraft.subplot.doom.lostLife", { name: actor.name });
			break;
		default:
			line = t("spycraft.subplot.doom.lostOther", { name: actor.name, subplot: item.name });
	}
	await item.update({ "system.doom.stakePaid": true });
	await postNote(actor, line, { mode: "gm" });
	return line;
}

/**
 * The stake card's button, for the GC until it's taken.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateStakeCard(message, html) {
	const state = flagState(message, STAKE_FLAG);
	if (!state?.subplot || state.paid || !game.user.isGM) return;
	const item = fromUuidSync(state.subplot);
	if (!isDoom(item) || item.system.doom.stakePaid) return;
	appendControls(html, [{ action: "take", icon: "fa-solid fa-skull", label: t("spycraft.subplot.doom.takeStake") }], "doomStake", async () => {
		if (await takeStake(item)) await message.update({ [`flags.${SYSTEM_ID}.${STAKE_FLAG}.paid`]: true });
	});
}

/* -------------------------------------------- */
/*  Changes to the Subplot                       */
/* -------------------------------------------- */

/**
 * A failed Impending Doom finale still pays its completion XP (p58), so marking it failed completes it as lost.
 * @param {Item} item
 * @param {object} changes
 */
function failedFinale(item, changes) {
	if (item.type !== "subplot" || foundry.utils.getProperty(changes, "system.failed") !== true) return;
	const kind = foundry.utils.getProperty(changes, "system.kind") ?? item.system.kind;
	if (!failurePays(kind)) return;
	foundry.utils.setProperty(changes, "system.failed", false);
	foundry.utils.setProperty(changes, "system.completed", true);
	foundry.utils.setProperty(changes, "system.doom.lost", true);
}

/**
 * The contact an Impending Doom holds out of play (p57): its stake's, while the Subplot is open, or after time ran out
 * or the finale was lost until the stake is taken.
 * @param {Item} item
 * @returns {string} The contact's item id, or "".
 */
function heldContactOf(item) {
	if (!isDoom(item)) return "";
	const doom = item.system.doom;
	if (doom.stake !== "contact" || doom.stakePaid) return "";
	return item.system.open || doom.lost || doom.timeUp ? doom.contact : "";
}

/**
 * Hold the contacts an agent's Impending Dooms have at stake out of play, and free the rest (p57). Active GM only.
 * @param {Actor} actor
 */
async function settleHeldContacts(actor) {
	if (!game.user.isActiveGM || actor?.type !== "agent") return;
	const held = new Set(actor.items.map(heldContactOf).filter(Boolean));
	const updates = actor.items.filter((entry) => entry.type === "contact").flatMap((contact) => {
		const holding = held.has(contact.id);
		if (holding && contact.system.unavailable !== HELD_CONTACT) return [{ _id: contact.id, "system.unavailable": HELD_CONTACT }];
		if (!holding && contact.system.unavailable === HELD_CONTACT) return [{ _id: contact.id, "system.unavailable": "" }];
		return [];
	});
	if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
}

/**
 * After an Impending Doom changes (p57–58): its contagion follows its form, an ended one releases its contagion, a
 * contact at stake is held or freed, and a finale lost posts the stake card. Active GM only.
 * @param {Item} item
 * @param {object} changes
 */
async function afterDoomChange(item, changes) {
	if (!game.user.isActiveGM || item.type !== "subplot" || item.parent?.type !== "agent") return;
	const touched = foundry.utils.getProperty(changes, "system") ?? {};
	if (!("kind" in touched || "doom" in touched || "completed" in touched || "failed" in touched)) return;
	await settleDoomContagion(item);
	await settleHeldContacts(item.parent);
	if (foundry.utils.getProperty(changes, "system.doom.lost") === true && isDoom(item)) {
		await postStakeCard(item, "spycraft.subplot.doom.finaleLost");
	}
}

/** Called during init. */
export function registerImpendingDoom() {
	registerMissionEnd((context) => endMissionDooms(context), { order: MISSION_END_ORDER.doom });
	Hooks.on("preUpdateItem", (item, changes) => failedFinale(item, changes));
	// A Subplot deleted lets its contact and its contagion go.
	Hooks.on("deleteItem", (item) => {
		if (!isDoom(item) || !game.user.isActiveGM || item.parent?.type !== "agent") return;
		releaseDoom(item.parent, item.uuid).then(() => settleHeldContacts(item.parent)).catch((error) => console.error(error));
	});
	Hooks.on("updateItem", (item, changes) => afterDoomChange(item, changes).catch((error) => console.error(error)));
	Hooks.on("createItem", (item) => {
		if (isDoom(item)) afterDoomChange(item, { system: item.system.toObject() }).catch((error) => console.error(error));
	});
	onClockTick(() => checkDeadlines());
	Hooks.on("renderChatMessageHTML", activateStakeCard);
}

/**
 * Whether an Impending Doom's contagion holds its agent now, for the sheet (p57).
 * @param {Item} item
 * @returns {string} The contagion's name, or "".
 */
export function heldContagion(item) {
	if (!isDoom(item) || !doomContagionHolds(item.system)) return "";
	return doomRecord(item.parent, item.uuid) ? contagionName(item.system.doom.contagion) : "";
}
