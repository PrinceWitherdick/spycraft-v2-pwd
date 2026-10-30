import { appendControls, flagState, postCard, postNote, renderCard } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { packEntries } from "../apps/pack-entries.js";
import { attackKind } from "../rules/combat.js";
import { PICKED_TYPES } from "../rules/gear.js";
import { caliberNumeral } from "../rules/wealth.js";
import { askOrRun } from "../queries.js";
import { SYSTEM_ID } from "../system-id.js";
import { chooseOption } from "./check.js";
import { registerActionPart } from "./feat-rules.js";
import { targetedActor } from "./scene.js";

/**
 * What an origin's actions do beyond spending their use (module/actions/feat-rules.js
 * useFeatAction): ask the GC for a free hint, hand out an item for the mission,
 * and have the GC roll a targeted NPC's pockets with a bonus (p20–28). Snoop's
 * Intuition asks for its hints the same way (p48).
 */

/** The hint card's flag. */
const HINT_FLAG = "hint";

/** The query a player's client sends the GC to roll an NPC's pockets with a bonus. */
const POCKETS_QUERY = `${SYSTEM_ID}.originPockets`;

/* -------------------------------------------- */
/*  Free hints (p23, p25, p28, p398)            */
/* -------------------------------------------- */

/**
 * Ask the GC for a hint that earns the GC no action dice. The card gives the GC
 * two buttons: give the hint, or refuse it, which gives the asker the rule's
 * bonus action dice.
 * @param {Actor} actor
 * @param {{name: string, hint: number}} rule
 * @returns {Promise<ChatMessage>}
 */
async function askHint(actor, rule) {
	const dice = Math.max(1, rule.hint || 1);
	const content = await renderCard("dice-note", { text: t("spycraft.origins.hint.asked", { name: actor.name, source: rule.name, dice }) });
	return postCard(actor, content, { flags: { [HINT_FLAG]: { actor: actor.uuid, dice, source: rule.name, answer: "" } } });
}

/**
 * The GC's answer to a hint card: give the hint, or refuse and give the asker
 * the bonus dice (an agent's own pool). GM only.
 * @param {ChatMessage} message
 * @param {"give"|"refuse"} answer
 * @returns {Promise<boolean>}
 */
async function answerHint(message, answer) {
	const state = flagState(message, HINT_FLAG);
	if (!game.user.isGM || !state || state.answer) return false;
	const actor = fromUuidSync(state.actor);
	await message.setFlag(SYSTEM_ID, HINT_FLAG, { ...state, answer });
	if (answer === "refuse" && actor) {
		const { giveRollerDice } = await import("./action-dice.js");
		await giveRollerDice(actor, state.dice);
	}
	const key = answer === "refuse" ? "spycraft.origins.hint.refused" : "spycraft.origins.hint.given";
	await postNote(actor ?? null, t(key, { name: actor?.name ?? "—", dice: state.dice }));
	return true;
}

/**
 * The GC's buttons on a hint card not yet answered.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateHint(message, html) {
	const state = flagState(message, HINT_FLAG);
	if (!state || state.answer || !game.user.isGM) return;
	appendControls(html, [
		{ action: "give", icon: "fa-solid fa-lightbulb", label: t("spycraft.origins.hint.give") },
		{ action: "refuse", icon: "fa-solid fa-hand", label: t("spycraft.origins.hint.refuse", { dice: state.dice }) }
	], "hintAction", (button) => answerHint(game.messages.get(message.id) ?? message, button.dataset.hintAction));
}

/* -------------------------------------------- */
/*  Free picks (p20)                            */
/* -------------------------------------------- */

/**
 * The pack entries a free pick may be: the one it names at its Caliber, or the
 * entries of its kind up to its Caliber. The kind "armor" is any armor (Armor
 * Use, p51, p71); the others are a weapon's attack kind.
 * @param {{pack: string, name?: string, caliber?: number, kind?: string, maxCaliber?: number}} pick
 * @returns {Promise<object[]>} Pack entries (packEntries), by name.
 */
async function freePickEntries(pick) {
	const entries = await packEntries(pick.pack, ["system.caliber", "system.category"], PICKED_TYPES);
	const wanted = String(pick.name ?? "").toLowerCase();
	const fits = (entry) => {
		const caliber = Number(entry.system?.caliber) || 0;
		if (pick.name) return entry.name.toLowerCase() === wanted && caliber === Number(pick.caliber);
		if (caliber < 1 || caliber > Number(pick.maxCaliber)) return false;
		return pick.kind === "armor" ? entry.type === "armor" : attackKind(entry.system?.category) === pick.kind;
	};
	return entries.filter(fits);
}

/**
 * Choose what a free pick brings, before its use is spent: the item it names,
 * or one the player picks from its kind. Null when there's nothing to take or
 * the player closes the prompt.
 * @param {object} pick The rule's `freePick`.
 * @param {string} title
 * @returns {Promise<object|null>} The pack entry.
 */
async function chooseFreePick(pick, title) {
	const entries = await freePickEntries(pick);
	if (!entries.length) {
		warn("spycraft.origins.pick.missing", { name: pick.name ?? t(`spycraft.origins.pick.kinds.${pick.kind}`) });
		return null;
	}
	if (pick.name || entries.length === 1) return entries[0];
	const choice = await chooseOption({
		title,
		label: t("spycraft.origins.pick.label"),
		options: entries.map((entry) => ({ value: entry.uuid, label: `${entry.name} (${caliberNumeral(entry.system?.caliber)})` })),
		ok: t("spycraft.origins.pick.take")
	});
	return entries.find((entry) => entry.uuid === choice) ?? null;
}

/**
 * Give an agent the item a free pick chose, as mission gear that came from the
 * origin or a class ability: it spends no pick, the mission's Caliber doesn't
 * hold it back, and it goes back when the mission ends (p20, p51, p71, p224).
 * @param {Actor} actor
 * @param {object} entry chooseFreePick's.
 * @param {object} [rule] The action rule, for what it came from.
 * @returns {Promise<Item|null>}
 */
async function takeFreePick(actor, entry, rule = null) {
	const source = await fromUuid(entry.uuid);
	if (!source) return null;
	const data = game.items.fromCompendium(source);
	data.system.pick = { ...(data.system.pick ?? {}), source: "origin" };
	const [item] = await actor.createEmbeddedDocuments("Item", [data]);
	const words = { name: actor.name, item: item?.name, caliber: caliberNumeral(item?.system.caliber), source: rule?.name ?? "" };
	if (item) await postNote(actor, t(rule && rule.source !== "origin" ? "spycraft.origins.pick.takenFrom" : "spycraft.origins.pick.taken", words));
	return item ?? null;
}

/* -------------------------------------------- */
/*  A bonus to random possession rolls (p24)    */
/* -------------------------------------------- */

/**
 * Have the GC roll the targeted NPC's pockets with a bonus (Grifter's +4,
 * maximum 20; Table 7.16, p462). The roll goes to the GC alone.
 * @param {Actor} npc
 * @param {{bonus: number}} pockets
 * @returns {Promise<boolean>}
 */
async function rollPocketsFor(npc, pockets) {
	return Boolean(await askOrRun(POCKETS_QUERY, onPocketsQuery, { npc: npc.uuid, bonus: pockets.bonus }));
}

/**
 * The GM's side of rollPocketsFor.
 * @param {{npc: string, bonus: number}} data
 * @returns {Promise<boolean>}
 */
async function onPocketsQuery({ npc, bonus }) {
	const target = fromUuidSync(npc);
	if (target?.type !== "npc") return false;
	const { rollPossessions } = await import("./possessions.js");
	return Boolean(await rollPossessions({ npc: target, bonus: Math.max(0, Number(bonus) || 0) }));
}

/** Called during init. */
export function registerOriginRules() {
	Hooks.on("renderChatMessageHTML", activateHint);
	CONFIG.queries[POCKETS_QUERY] = onPocketsQuery;
	// What an origin's action does beyond spending its use (module/actions/feat-rules.js useFeatAction).
	// A targeted NPC whose pockets the GC rolls with a bonus (Grifter, p24).
	registerActionPart({
		field: "pockets",
		prepare: () => {
			const searched = targetedActor();
			if (searched?.type === "npc") return searched;
			ui.notifications.warn(t("spycraft.origins.pockets.targetNpc"));
			return false;
		},
		run: (_actor, rule, searched) => rollPocketsFor(searched, rule.pockets)
	});
	// The item a free pick brings (p20), chosen before the use is spent.
	registerActionPart({
		field: "freePick",
		posts: true,
		prepare: async (_actor, rule) => (await chooseFreePick(rule.freePick, rule.text)) ?? false,
		run: (actor, rule, picked) => takeFreePick(actor, picked, rule)
	});
	// A hint from the GC that earns the GC no action dice.
	registerActionPart({
		field: "hint",
		applies: (rule) => rule.hint !== undefined,
		posts: true,
		prepare: () => true,
		run: (actor, rule) => askHint(actor, rule)
	});
}
