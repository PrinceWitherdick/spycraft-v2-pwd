import { appendControls, flagState, postCard, postNote, renderCard } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { packEntries } from "../apps/pack-entries.js";
import { PICKED_TYPES } from "../rules/gear.js";
import { freePickChoices, freePickSize } from "../rules/requested-gear.js";
import { caliberNumeral } from "../rules/wealth.js";
import { askOrRun } from "../queries.js";
import { SETTINGS, getSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { chooseOption } from "./check.js";
import { epochs, registerActionPart, ruleTitle } from "./feat-rules.js";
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

/** What a hint action may ask for besides a hint: a lucky break (Serendipity, p43; M106). */
const HINT_KINDS = Object.freeze(["luckyBreak"]);

/** The lucky breaks asked for this session, `{ref, session}` (Serendipity: asked for once a session, p43). */
const ASKED_FLAG = "luckyBreakAsked";

/**
 * A hint card's words, for a hint or one of HINT_KINDS.
 * @param {string} [kind]
 * @param {"asked"|"give"|"given"|"refused"} which
 * @returns {string}
 */
const hintKey = (kind, which) => (HINT_KINDS.includes(kind) ? `spycraft.origins.hint.${kind}.${which}` : `spycraft.origins.hint.${which}`);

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
	// What's asked for: a hint, or a lucky break (Serendipity, p43; M106).
	const kind = HINT_KINDS.includes(rule.hintAs) ? rule.hintAs : "";
	const content = await renderCard("dice-note", { text: t(hintKey(kind, "asked"), { name: actor.name, source: rule.name, dice }) });
	// A lucky break's use is spent only once it's granted or its dice are taken (p43; F-283), so the card keeps the rule.
	return postCard(actor, content, { flags: { [HINT_FLAG]: { actor: actor.uuid, dice, source: rule.name, answer: "", kind, ...(kind ? { rule: rule.ref } : {}) } } });
}

/**
 * Spend the use of the rule a lucky break's card was asked with (Serendipity, p43; F-283): once it's granted, or its
 * dice are taken.
 * @param {Actor|null} actor
 * @param {string} [ref]
 */
async function spendHintUse(actor, ref) {
	if (!actor || !ref) return;
	const { actorRules, spendRuleUses } = await import("./feat-rules.js");
	const rule = actorRules(actor).find((entry) => entry.ref === ref);
	if (rule) await spendRuleUses(actor, [rule]);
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
	// A lucky break the GC refuses is offered as dice, which the player may turn down and keep the use (p43; F-283).
	if (state.rule && answer === "refuse") {
		await message.setFlag(SYSTEM_ID, HINT_FLAG, { ...state, answer: "offered" });
		await postNote(actor ?? null, t(hintKey(state.kind, "offered"), { name: actor?.name ?? "—", dice: state.dice }));
		return true;
	}
	await message.setFlag(SYSTEM_ID, HINT_FLAG, { ...state, answer });
	if (state.rule && answer === "give") await spendHintUse(actor, state.rule);
	if (answer === "refuse" && actor) {
		const { giveRollerDice } = await import("./action-dice.js");
		await giveRollerDice(actor, state.dice);
	}
	const key = hintKey(state.kind, answer === "refuse" ? "refused" : "given");
	await postNote(actor ?? null, t(key, { name: actor?.name ?? "—", dice: state.dice }));
	return true;
}

/**
 * The player's answer to the dice a refused lucky break offers (Serendipity, p43; F-283): take them, which spends the
 * use, or turn them down and keep it. The agent's owner's.
 * @param {ChatMessage} message
 * @param {"take"|"decline"} answer
 * @returns {Promise<boolean>}
 */
async function answerOffer(message, answer) {
	const state = flagState(message, HINT_FLAG);
	const actor = fromUuidSync(state?.actor ?? "");
	if (!state || state.answer !== "offered" || !actor?.isOwner) return false;
	await message.setFlag(SYSTEM_ID, HINT_FLAG, { ...state, answer: answer === "take" ? "refuse" : "declined" });
	if (answer === "take") {
		await spendHintUse(actor, state.rule);
		const { giveRollerDice } = await import("./action-dice.js");
		await giveRollerDice(actor, state.dice);
	}
	await postNote(actor, t(hintKey(state.kind, answer === "take" ? "refused" : "declined"), { name: actor.name, dice: state.dice }));
	return true;
}

/**
 * The GC's buttons on a hint card not yet answered, and the owner's on a lucky break's offered dice.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateHint(message, html) {
	const state = flagState(message, HINT_FLAG);
	if (state?.answer === "offered" && fromUuidSync(state.actor ?? "")?.isOwner) {
		appendControls(html, [
			{ action: "take", icon: "fa-solid fa-dice", label: t("spycraft.origins.hint.luckyBreak.take", { dice: state.dice }) },
			{ action: "decline", icon: "fa-solid fa-hand", label: t("spycraft.origins.hint.luckyBreak.decline") }
		], "offerAction", (button) => answerOffer(game.messages.get(message.id) ?? message, button.dataset.offerAction));
		return;
	}
	if (!state || state.answer || !game.user.isGM) return;
	appendControls(html, [
		{ action: "give", icon: "fa-solid fa-lightbulb", label: t(hintKey(state.kind, "give")) },
		{ action: "refuse", icon: "fa-solid fa-hand", label: t("spycraft.origins.hint.refuse", { dice: state.dice }) }
	], "hintAction", (button) => answerHint(game.messages.get(message.id) ?? message, button.dataset.hintAction));
}

/* -------------------------------------------- */
/*  Free picks (p20)                            */
/* -------------------------------------------- */

/** The index fields a free pick's entries are read with (module/rules/requested-gear.js freePickChoices). */
const PICK_FIELDS = Object.freeze([
	"system.caliber", "system.category", "system.sizeHands", "system.size", "system.powerRating", "system.grade", "system.reputationOnly"
]);

/**
 * The pack entries a free pick may be: the one it names at its Caliber, or the
 * entries it lets the player choose from (module/rules/requested-gear.js freePickChoices), from its `pack` or each of its
 * `packs` (Wildcard Gear's gear, weapons and gadgets, p41; M107).
 * @param {object} pick The rule's `freePick`.
 * @returns {Promise<object[]>} Pack entries (packEntries), by name.
 */
async function freePickEntries(pick) {
	const packs = [pick.packs ?? pick.pack].flat().filter(Boolean);
	const entries = (await Promise.all(packs.map((pack) => packEntries(pack, PICK_FIELDS, PICKED_TYPES)))).flat();
	const now = { missionCaliber: getSetting(SETTINGS.missionCaliber) };
	return freePickChoices(entries, pick, now).sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
}

/**
 * Choose what a free pick brings, before its use is spent: the item it names,
 * or one the player picks from its kind. Null when there's nothing to take or
 * the player closes the prompt.
 * @param {object} pick The rule's `freePick`.
 * @param {string} title
 * @param {string} [hint] The rule's words, under the title (F-157).
 * @returns {Promise<object|null>} The pack entry.
 */
export async function chooseFreePick(pick, title, hint = "") {
	const entries = await freePickEntries(pick);
	if (!entries.length) {
		warn("spycraft.origins.pick.missing", { name: pick.name ?? (pick.kind ? t(`spycraft.origins.pick.kinds.${pick.kind}`) : t("spycraft.origins.pick.kinds.any")) });
		return null;
	}
	if (pick.name || entries.length === 1) return entries[0];
	const choice = await chooseOption({
		title,
		label: t("spycraft.origins.pick.label"),
		// Its Caliber, unless its name ends with it already ("Appraisal Kit III", F-157).
		options: entries.map((entry) => {
			const caliber = caliberNumeral(entry.system?.caliber);
			return { value: entry.uuid, label: entry.name.endsWith(` ${caliber}`) ? entry.name : `${entry.name} (${caliber})` };
		}),
		...(hint ? { hint } : {}),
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
export async function takeFreePick(actor, entry, rule = null) {
	const source = await fromUuid(entry.uuid);
	if (!source) return null;
	const data = game.items.fromCompendium(source);
	data.system.pick = { ...(data.system.pick ?? {}), source: "origin" };
	// A gadget's one Mechanism comes in a Housing of the Size the pick allows (Wildcard Gear, Wildcard Gadget, p41, p78;
	// M107), a Common Item named for it (module/actions/gadgets.js gadgetOf).
	if (data.type === "mechanism" && rule?.freePick) {
		const size = freePickSize(rule.freePick.maxSize, rule.freePick.stage) || "T";
		data.system.housing = t("spycraft.origins.pick.housing", { size: t(`spycraft.sizes.${size}`) });
		data.system.housingSize = size;
	}
	const [item] = await actor.createEmbeddedDocuments("Item", [data]);
	const words = { name: actor.name, item: item?.name, caliber: caliberNumeral(item?.system.caliber), source: rule?.name ?? "" };
	// A pick that takes time moves the game clock on: Tool Shed's hour at home (p199; F-156).
	const hours = Math.max(0, Number(rule?.hours) || 0);
	const { clockHoursLine } = await import("./own-gear.js");
	const clock = item && hours ? ` ${await clockHoursLine(actor, hours)}` : "";
	if (item) await postNote(actor, `${t(rule && rule.source !== "origin" ? "spycraft.origins.pick.takenFrom" : "spycraft.origins.pick.taken", words)}${clock}`);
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
		prepare: async (_actor, rule) => (await chooseFreePick(rule.freePick, ruleTitle(rule), rule.text)) ?? false,
		run: (actor, rule, picked) => takeFreePick(actor, picked, rule)
	});
	// A hint from the GC that earns the GC no action dice.
	registerActionPart({
		field: "hint",
		applies: (rule) => rule.hint !== undefined && !HINT_KINDS.includes(rule.hintAs),
		posts: true,
		run: (actor, rule) => askHint(actor, rule)
	});
	// A lucky break spends its use only once it's granted or its dice are taken (Serendipity, p43; F-283). It may be asked
	// for once a session, whatever the answer, though the use stays for the GC's own lucky break when the dice are turned
	// down (rules as written).
	registerActionPart({
		field: "hintAs",
		applies: (rule) => rule.hint !== undefined && HINT_KINDS.includes(rule.hintAs),
		posts: true,
		spendsUse: true,
		prepare: (actor, rule) => {
			const session = epochs().session;
			if (!(actor.getFlag(SYSTEM_ID, ASKED_FLAG) ?? []).some((entry) => entry.ref === rule.ref && entry.session === session)) return true;
			warn("spycraft.origins.hint.luckyBreak.askedAlready", { name: rule.name });
			return false;
		},
		run: async (actor, rule) => {
			const session = epochs().session;
			const kept = (actor.getFlag(SYSTEM_ID, ASKED_FLAG) ?? []).filter((entry) => entry.ref !== rule.ref && entry.session === session);
			await actor.setFlag(SYSTEM_ID, ASKED_FLAG, [...kept, { ref: rule.ref, session }]);
			return askHint(actor, rule);
		}
	});
}
