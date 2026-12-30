import { forceHitSaves } from "../actions/feat-rules.js";
import { refundRollerDice, rollBoost, rollerDice, spendRollerDice } from "../actions/action-dice.js";
import { generousHelper, spendHelperDie } from "../actions/check-feats.js";
import { askActiveGm, askOrRun, noteNoGm, onceAtATime, serialQueue } from "../queries.js";
import { acidShare, shedArmor } from "../actions/area.js";
import { applyDamage, applyReportedDamage, targetKind } from "../actions/damage.js";
import { closeDrAgainst } from "../actions/style-moves.js";
import { weaponDrAgainst } from "../rules/guarding.js";
import { afterHit, spreadByTouch } from "../actions/hazards.js";
import { damageWords, t, warn } from "../i18n.js";
import { COVER_STRUCK, SPLASH, coverStruck, footprintAdjacent, footprintsOverlap, holdsPersonalCover, injuryPrice } from "../rules/combat.js";
import { actorToken } from "../actions/scene.js";
import { footprint } from "../actions/attack/situation.js";
import { DAMAGE_KINDS, damageSaveDc, itemSaveBonus, parseDamage, sneakTaken } from "../rules/damage.js";
import { ACID_ITEMS, acidItemCount, splashDamage } from "../rules/areas.js";
import { formulaDice } from "../rules/falling.js";
import { SYSTEM_ID } from "../system-id.js";
import { appendControls, flagState, flaggedMessages, postCard, postNote, renderCard, showDice } from "./cards.js";
import { wholeNumber } from "../rules/modifiers.js";
import { AREA_DAMAGE, PLAYERS_APPLY, PLAYERS_APPLY_DEFAULT, applyHitRefusal, appliesItself, plainHit, unapplied } from "../rules/apply-hits.js";
import { safeSetting } from "../settings.js";
import { noteLingering, settleReport } from "../actions/hit-undo.js";
import { saveUnits } from "../actions/gadgets.js";
import { damageCarriedItem } from "../actions/item-damage.js";
import { damageAimedItem } from "../actions/item-defense.js";
import { afterDamageApplied } from "../actions/hit-triggers.js";
import { hurtPrior, noteHurt, noteMeleeHurt } from "../actions/standing.js";
import { spycraftDialog } from "../dialogs.js";
import { chooseMany } from "../actions/check.js";

/**
 * The damage card: a hit's rolled damage, one total per shot, with buttons
 * to boost a result (1 die each, lethal damage only, p63) and to apply it to
 * the target or to selected tokens (module/actions/damage.js). The state
 * lives in the message's `damage` flag.
 */

/** Flag holding the card's state. */
const FLAG = "damage";

/** Damage types a GC may deal by hand from the panel. */
export const MANUAL_TYPES = Object.freeze(Object.keys(DAMAGE_KINDS).filter((type) => type !== "sneakAttack"));


/** World setting: whether players apply their own hits (M152; module/rules/apply-hits.js). */
const PLAYERS_APPLY_SETTING = "playersApply";

/** World setting: whether the GC's own hits land as their damage is rolled (M217). */
const GC_AUTO_APPLY_SETTING = "gcAutoApply";

/** The GC's query applying a player's hit to its card's target (M152). */
const APPLY_QUERY = `${SYSTEM_ID}.applyHit`;

/** @returns {string} The `playersApply` setting. */
const playersApply = () => safeSetting(PLAYERS_APPLY_SETTING, PLAYERS_APPLY_DEFAULT);

/**
 * @param {ChatMessage|undefined} message
 * @returns {object|null}
 */
const damageState = (message) => flagState(message, FLAG);

/**
 * The actor a card's hit is bound to, if it's still there.
 * @param {object|null|undefined} state
 * @returns {Actor|null}
 */
const cardTarget = (state) => (state?.target ? fromUuidSync(state.target) : null);

/**
 * The actor who dealt a card's hit, if it's still there.
 * @param {object|null|undefined} state
 * @returns {Actor|null}
 */
const cardAttacker = (state) => (state?.attacker ? fromUuidSync(state.attacker) : null);

/**
 * Whether action dice may boost a hit's damage: plain lethal damage only (p335–342).
 * @param {string[]} types
 * @returns {boolean}
 */
const boostable = (types) => types.every((type) => DAMAGE_KINDS[type]?.boost);

/**
 * @param {object} state
 * @returns {Promise<string>}
 */
function renderDamageCard(state) {
	return renderCard("damage-card", {
		title: state.weapon || t("spycraft.damage.title"),
		attacker: state.attackerName,
		target: state.targetName,
		formula: damageWords(state.formula),
		hits: state.hits.map((hit, index) => ({ index: index + 1, total: hit.total, boosted: hit.boosted })),
		total: state.hits.reduce((sum, hit) => sum + hit.total, 0),
		many: state.hits.length > 1,
		types: state.types.map((type) => t(`spycraft.damageTypes.${type}`)).join(", "),
		ap: state.ap ? `AP ${state.ap}` : "",
		critical: state.criticalDice > 0 ? t("spycraft.damage.criticalTag", { dice: state.criticalDice }) : "",
		calledShot: state.calledShot,
		drDoubled: (state.drMultiplier ?? 1) > 1,
		cover: state.cover ? t(state.cover.total ? "spycraft.damage.coverTotal" : "spycraft.damage.coverMissed") : "",
		applied: state.applied.map((entry) => entry.name).join(", "),
		// Trick Shot's hold took the damage's place (p185; M90).
		heldInstead: state.heldInstead ? t("spycraft.holds.heldInstead", { name: state.targetName }) : ""
	});
}

/**
 * A card's state before its caller fills in the hit: no one's, ranged, with
 * none of a weapon's extras, and applied to no one yet.
 * @returns {object}
 */
const cardDefaults = () => ({
	attacker: null, attackerName: "", target: null, targetName: "", weapon: "", formula: "", hits: [], types: ["lethal"],
	ap: null, against: "ranged", criticalDice: 0, injuryCost: 0, cover: null, calledShot: false, ignoreDr: false, drMultiplier: 1, perDie: 1,
	blast: false, qualities: [], keen: 0, subdualDcBonus: 0, saveDcBonus: 0, sneak: false, muscle: false, source: "", applied: []
});

/**
 * Post a damage card.
 * @param {Actor|null} actor Who dealt it; null for the GC's own damage.
 * @param {object} state Whatever differs from the defaults above.
 * @param {Roll[]} rolls
 * @returns {Promise<ChatMessage>}
 */
export async function postDamageCard(actor, state, rolls = []) {
	const full = { ...cardDefaults(), ...state };
	return postCard(actor, await renderDamageCard(full), { rolls, flags: { [FLAG]: full } });
}

/**
 * Save a new state to the card.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function saveState(message, state) {
	if (!message.isOwner) return;
	await message.update({ content: await renderDamageCard(state), [`flags.${SYSTEM_ID}.${FLAG}`]: state });
}

/**
 * A hold takes the place of the card's damage (Trick Shot, p185; M90): nothing on it is applied any more.
 * @param {ChatMessage} message
 * @returns {Promise<number|null>} The damage held in its place, or null when it was applied already.
 */
export async function holdInsteadOfDamage(message) {
	const state = message ? damageState(message) : null;
	if (!state || state.applied.length || state.heldInstead || !message.isOwner) return null;
	await saveState(message, { ...state, heldInstead: true });
	return state.hits.reduce((sum, hit) => sum + hit.total, 0);
}

/**
 * The hit a card deals, for module/actions/damage.js.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {object} [options]
 * @param {boolean} [options.half=false]
 * @param {"wounds"|"injury"} [options.critical="wounds"]
 * @param {number[]|null} [options.amounts] The shots that land, if not all of them.
 * @param {number} [options.criticalDice] The critical's dice, if not the card's.
 * @returns {import("../actions/damage.js").Hit}
 */
function hitFrom(message, state, { half = false, critical = "wounds", amounts = null, criticalDice = state.criticalDice } = {}) {
	return {
		amounts: amounts ?? state.hits.map((hit) => hit.total),
		// Each shot's dice as they fell, where the card kept them, for a cut a die (Fall Guy, p83; F-239).
		...(!amounts && state.hits.some((hit) => hit.rolled?.length) ? { rolled: state.hits.map((hit) => hit.rolled ?? null) } : {}),
		types: state.types,
		ap: state.ap,
		against: state.against,
		criticalDice,
		injuryCost: state.injuryCost ?? 0,
		critical,
		calledShot: state.calledShot,
		ignoreDr: state.ignoreDr,
		drMultiplier: state.drMultiplier ?? 1,
		// A tactical weapon's HE or HEAT warhead, which reactive armor answers (p296).
		warhead: Boolean(state.warhead),
		blast: state.blast,
		qualities: state.qualities,
		keen: state.keen,
		subdualDcBonus: state.subdualDcBonus,
		saveDcBonus: state.saveDcBonus ?? 0,
		// A contaminated weapon's contagion (p303, p337; M117).
		...(state.contagion ? { contagion: state.contagion } : {}),
		takedownDcBonus: state.takedownDcBonus ?? 0,
		sneak: state.sneak,
		strength: state.strength,
		muscle: state.muscle,
		half,
		reason: state.weapon || "",
		source: message.id,
		// The dice each shot rolled, for damage cut a die (Fall Guy's collisions, p83), and whether an attacker dealt it
		// (Adrenaline Junkie, p83).
		dice: formulaDice(state.formula),
		attack: Boolean(state.attacker),
		// Whose Initiative Count the rounds of a condition the hit brings run to (p348).
		prompter: state.attacker || null,
		// Incorporeal characters affect each other normally (p282).
		fromIncorporeal: Boolean(cardAttacker(state)?.system?.featEffects?.incorporeal),
		// The carried items the acid hit, which save every round it lingers (p335; M142).
		...(state.acidItems?.length ? { acidItems: state.acidItems } : {})
	};
}

/**
 * Each hit's total with the sneak attack damage the target resists taken off, never below 1 (p331).
 * @param {{total: number, sneak?: number}[]} hits
 * @param {object|undefined} effects The target's feat effects.
 * @returns {number[]}
 */
const sneakResisted = (hits, effects) => hits.map((hit) => (hit.sneak ? Math.max(1, hit.total - hit.sneak + sneakTaken(hit.sneak, effects)) : hit.total));

/**
 * By card id, the applies running on this client. A hit's report is posted before the card records its target, and the
 * apply's later steps save the card again, so an Undo clicked on the report meanwhile waits for them (unmarkApplied).
 * @type {Map<string, Set<Promise<unknown>>>}
 */
const APPLYING = new Map();

/**
 * Apply the card to some actors and note who's been hit.
 * @param {ChatMessage} message
 * @param {Actor[]} actors
 * @param {object} [options] As for hitFrom, and `hits`: only some of the card's hits, such as those past cover.
 */
async function applyTo(message, actors, options) {
	const running = applyNow(message, actors, options);
	const set = APPLYING.get(message.id) ?? new Set();
	APPLYING.set(message.id, set.add(running));
	try {
		return await running;
	} finally {
		set.delete(running);
		if (!set.size && APPLYING.get(message.id) === set) APPLYING.delete(message.id);
	}
}

/**
 * Apply the card to some actors, as applyTo.
 * @param {ChatMessage} message
 * @param {Actor[]} actors
 * @param {object} [options]
 */
async function applyNow(message, actors, options) {
	const state = damageState(message);
	if (!state || !actors.length) return warn("spycraft.damage.noTargets");
	const hit = [];
	for (const actor of new Set(actors)) {
		if (actor.isOwner) hit.push(actor);
		else warn("spycraft.damage.notOwner", { name: actor.name });
	}
	// Each target takes the hit on its own, so they can all take it at once.
	// A Reflex save rolled against acid halves it (p335); acid and fire then linger (module/actions/hazards.js).
	// The targets hit, as they stood before, for what a drop gives once the card records them (M65).
	const landedOn = [];
	// Each target is recorded as its hit is dealt, not once all are, so a failure on one doesn't leave Apply live over
	// those already hit (M149). The saves go one after another, each with everyone recorded so far.
	const saves = serialQueue();
	const record = (actor) => {
		state.applied.push({ uuid: actor.uuid, name: actor.name });
		return saves(() => saveState(message, state));
	};
	await Promise.all(hit.map(async (actor) => {
		// The target's own resistance to sneak attack damage takes it off each hit (p174, p187, p190).
		const hits = options?.hits ?? state.hits;
		const amounts = options?.amounts ?? (hits.some((entry) => entry.sneak) ? sneakResisted(hits, actor.system.featEffects) : hits.map((entry) => entry.total));
		// A made Reflex save against acid with Evasion leaves nothing (p39, p335; F-198).
		const share = acidShare(message, actor);
		if (share === "none") {
			await postNote(actor, t("spycraft.damage.evaded", { name: actor.name, source: state.weapon || t("spycraft.damageTypes.acid") }));
			await record(actor);
			return;
		}
		const dealt = hitFrom(message, state, { ...options, amounts, half: Boolean(options?.half) || share === "half" });
		// Its report waits for the card's record and what the hit leaves lingering before it may be undone, on any client.
		dealt.settling = true;
		const total = dealt.amounts.reduce((sum, amount) => sum + amount, 0);
		// Acid hits the armor or the clothes (p335).
		if (state.types.includes("acid") && (await acidOnArmor(actor, total, state.types))) dealt.ignoreArmorDr = true;
		// Armor taken off before the Reflex save gives no DR against the acid (p335).
		if (state.types.includes("acid") && shedArmor(message, actor)) dealt.ignoreArmorDr = true;
		// DR against an attacker close by: Closed Stance's in a shared square, Sticky Fingers' beside them (p186, p189).
		const near = state.attacker ? closeDrAgainst(actor, fromUuidSync(state.attacker)) : 0;
		// And against an attack with a weapon of the proficiencies Foibles names (p51; M80), added the same way.
		const foibles = state.attacker ? weaponDrAgainst(actor.system.featEffects?.weaponDr, { proficiency: state.proficiency }) : 0;
		if (near + foibles) dealt.closeDr = near + foibles;
		// A barrier the hit came through, added the same way: a police package's seat shield (p298; M146).
		if (options?.barrierDr > 0) dealt.closeDr = (dealt.closeDr ?? 0) + options.barrierDr;
		const health = () => (actor.system.vitality?.value ?? 0) + (actor.system.wounds?.value ?? 0);
		const before = health();
		const prior = { wounds: actor.system.wounds?.value ?? 0, statuses: [...actor.statuses], total };
		const hurtFrom = hurtPrior(actor);
		let applied;
		try {
			applied = await applyReportedDamage(actor, dealt);
		} finally {
			await record(actor);
		}
		const { landed, reportId } = applied;
		if (landed) landedOn.push({ actor, prior, hurtFrom });
		// What the hit leaves lingering, for its report's undo (M152): acid it starts, and a fire it sets.
		let lingering;
		try {
			lingering = await afterHit(actor, dealt, landed);
			if (reportId && (lingering.acid || lingering.burning)) await noteLingering(reportId, actor, lingering);
		} finally {
			if (reportId) await settleReport(reportId);
		}
		// A trick's or feat's saves on a hit, at the damage dealt (module/actions/feat-rules.js). Some need the hit to have cost
		// a special character vitality or wounds (`hurt`, Fatal Attack, p69).
		const hurt = actor.system.damageKind !== "special" || health() < before;
		const onHit = (state.onHit ?? []).filter((rule) => !rule.hurt || hurt);
		if (landed && onHit.length) await forceHitSaves(actor, onHit, total, state.attacker ?? "");
		// An unarmed hit passes contagious diseases each way (p337).
		if (state.touch && state.attacker) await spreadByTouch(fromUuidSync(state.attacker), actor);
	}));
	// An opponent dropped (Stone Cold, Overrun), and a hit a Triggerman may deal back (p46, p86, p207).
	for (const { actor, prior } of landedOn) await afterDamageApplied(message, state, actor, prior);
	// An attack that costs 5 vitality or a wound opens its target to the attacker's Threaten (p363).
	if (state.attacker) for (const { actor, hurtFrom } of landedOn) await noteHurt(actor, state.attacker, hurtFrom);
	// A melee weapon's damage counts for its attacker's Unbeatable Stance for the rest of the fight (p182; M151).
	if (state.attacker && state.attackKind === "melee") for (const { actor, hurtFrom } of landedOn) await noteMeleeHurt(actor, state.attacker, hurtFrom);
}

/** The d6 results on which acid hits armor of each type rather than the clothes (p335). */
const ACID_ARMOR = Object.freeze({ P: 2, M: 3, F: 4 });

/**
 * Acid on an armored character (p335): a d6 says whether it hits the armor (1–2 partial, 1–3 moderate, 1–4
 * full) or the clothes. On the clothes, or on armor that fails its Damage save against it, the armor's DR doesn't
 * count. Before the armor saves, its owner may take half the acid past their DR with Mother Hen (p199; M92), and
 * the armor saves against the rest. Posts what happened.
 * @param {Actor} actor
 * @param {number} damage
 * @param {string[]} types The hit's damage types, as an owner shielding the armor takes them.
 * @returns {Promise<boolean>} Whether the armor's DR is lost.
 */
async function acidOnArmor(actor, damage, types) {
	const type = actor.system.loadout?.protection?.armorType;
	if (!ACID_ARMOR[type]) return false;
	const die = await new Roll("1d6").evaluate();
	if (die.total > ACID_ARMOR[type]) {
		await postNote(actor, t("spycraft.damage.acidClothes", { name: actor.name, roll: die.total }));
		return true;
	}
	const armor = actor.items.find((item) => item.type === "armor" && item.system.worn && item.system.armorType === type);
	// Its own save, or its type's, with Mother Hen's +4 for a Possession (repair.js saveBonusOf, p199).
	const save = await damageCarriedItem(armor ?? null, damage, { types });
	if (save.spared) {
		await postNote(actor, t("spycraft.ownGear.itemSpared", { name: armor.name }));
		return false;
	}
	const { failures } = save;
	if (failures && armor?.isOwner) await armor.update({ "system.failedSaves": (armor.system.failedSaves ?? 0) + failures });
	await postNote(actor, t(failures ? "spycraft.damage.acidArmorFails" : "spycraft.damage.acidArmorHolds", {
		name: actor.name, armor: armor?.name ?? t("spycraft.gear.armor"), roll: die.total, result: save.total, dc: save.dc
	}));
	return failures > 0;
}

/**
 * The items a fire or acid hit makes save (p335, p339): the GC ticks which of the target's carried items, with
 * their Damage save bonuses, and each that fails gains its failures (a critical doubles them). GM only.
 * @param {ChatMessage} message
 */
async function itemSaves(message) {
	const state = damageState(message);
	const target = cardTarget(state) ?? canvas.tokens?.controlled[0]?.actor ?? null;
	if (!target) return warn("spycraft.damage.noTargets");
	const units = saveUnits(target);
	if (!units.length) return warn("spycraft.damage.noItems", { name: target.name });
	const items = units.map((unit) => unit.item);
	const escape = foundry.utils.escapeHTML;
	const rows = units.map(({ item, name, save }) => `<div class="form-group"><label class="checkbox"><input type="checkbox" name="pick-${item.id}"> ${escape(name)}</label>`
		+ `<div class="form-fields"><input type="number" name="save-${item.id}" value="${save}" step="1"></div></div>`).join("");
	const form = await spycraftDialog.input({
		window: { title: t("spycraft.damage.itemSavesTitle", { name: target.name }), icon: "fa-solid fa-box-open" },
		content: `<p class="hint">${t("spycraft.damage.itemSavesHint")}</p>${rows}`,
		ok: { label: t("spycraft.damage.itemSavesRoll"), icon: "fa-solid fa-dice-d20" },
		rejectClose: false
	});
	if (!form) return;
	const damage = state.hits.reduce((sum, hit) => sum + hit.total, 0);
	const results = [];
	for (const item of items.filter((entry) => form[`pick-${entry.id}`])) {
		// Its owner may take half the damage with Mother Hen, and the item saves against the rest (p199; M92).
		const save = await damageCarriedItem(item, damage, {
			types: state.types, bonus: Math.trunc(Number(form[`save-${item.id}`])) || 0, critical: (state.criticalDice ?? 0) > 0
		});
		results.push({ item, result: save.spared ? null : save.total, dc: save.dc, failures: save.failures });
	}
	const updates = results.filter(({ failures }) => failures)
		.map(({ item, failures }) => ({ _id: item.id, "system.failedSaves": (item.system.failedSaves ?? 0) + failures }));
	if (updates.length) await target.updateEmbeddedDocuments("Item", updates);
	// Each item's condition as the failures leave it.
	const lines = results.map(({ item, result, dc, failures }) => (result === null
		? t("spycraft.ownGear.itemSpared", { name: item.name })
		: t(failures ? "spycraft.damage.itemFails" : "spycraft.damage.itemHolds", {
			name: item.name, result, dc, condition: t(`spycraft.gear.conditions.${item.system.condition}`)
		})));
	if (lines.length) await postCard(null, await renderCard("round-summary", { title: t("spycraft.damage.itemSavesTitle", { name: target.name }), lines }), { mode: "gm" });
}

/**
 * A hit aimed at an item its target carries (p331; M117): the item saves against it, and the holder takes nothing.
 * @param {ChatMessage} message
 */
async function hitAimedItem(message) {
	const state = damageState(message);
	const item = state?.aimItem ? fromUuidSync(state.aimItem.uuid) : null;
	if (!item) return warn("spycraft.check.gone");
	if (!item.isOwner) return warn("spycraft.damage.notOwner", { name: item.name });
	await damageAimedItem(item, state);
	state.applied.push({ uuid: item.uuid, name: item.name });
	await saveState(message, state);
}

/**
 * A hit that lands on the target's cover (p347): the cover makes a Damage
 * save against each shot, as an item does (p224), and only the shots that
 * get through reach the target. A selected token other than the target and the
 * attacker is the personal cover, such as a hostage, where the cover has a personal part:
 * they take the damage themselves, saving with their Con
 * score if special, their Damage save if standard. With personal and scenery
 * cover both there, a d6 says which the hit struck, or both, the scenery
 * first (coverStruck; M142). GM only.
 * @param {ChatMessage} message
 */
async function applyThroughCover(message) {
	const state = damageState(message);
	const target = cardTarget(state);
	if (!state?.cover || !target) return warn("spycraft.damage.noTargets");
	// The shield is someone in the way: never the target, nor the attacker the GC has selected to act with, and only
	// where the cover has a personal part at all (a wall is scenery alone; F-028).
	const attacker = state.attacker ? fromUuidSync(state.attacker) : null;
	const inTheWay = (actor) => actor && actor !== target && actor !== attacker && actor.uuid !== state.attacker;
	const shield = holdsPersonalCover(state.cover.parts)
		? canvas.tokens?.controlled.find((token) => inTheWay(token.actor))?.actor ?? null
		: null;
	const lines = [];
	const rolls = [];
	// Which of stacked cover the hit struck (p347).
	let layers = [null];
	if (state.cover.parts?.personal > 0 && state.cover.parts?.scenery > 0) {
		const die = await new Roll(COVER_STRUCK.die).evaluate();
		rolls.push(die);
		layers = coverStruck(die.total);
		lines.push(t(`spycraft.damage.coverStruck.${layers.length > 1 ? "both" : layers[0]}`, { roll: die.total }));
	}
	let hits = state.hits;
	for (const layer of layers) {
		// A hostage or other token selected is the personal cover; scenery saves with the bonus the GC gives it.
		const by = layer === "scenery" ? null : shield;
		let bonus;
		if (by) bonus = targetKind(by) === "special" ? by.system.attributes?.con?.value ?? 10 : by.system.damageSaveTotal ?? 0;
		else {
			const form = await spycraftDialog.input({
				window: { title: t(layer ? `spycraft.damage.coverTitleOf.${layer}` : "spycraft.damage.coverTitle"), icon: "fa-solid fa-shield-halved" },
				content: `<p class="hint">${t("spycraft.damage.coverHint")}</p><div class="form-group"><label>${t("spycraft.damage.coverSave")}</label>`
					+ `<div class="form-fields"><input type="number" name="bonus" value="0" step="1" autofocus></div></div>`,
				ok: { label: t("spycraft.damage.coverRoll"), icon: "fa-solid fa-dice-d20" },
				rejectClose: false
			});
			if (!form) return;
			bonus = Math.trunc(Number(form.bonus)) || 0;
		}
		if (by) await applyDamage(by, { ...hitFrom(message, state, { amounts: hits.map((hit) => hit.total) }), criticalDice: 0, reason: t("spycraft.damage.asCover", { name: target.name }) });
		const save = itemSaveBonus({ bonus, ap: state.ap, muscle: state.muscle, strength: state.strength });
		const through = [];
		for (const hit of hits) {
			const dc = damageSaveDc(hit.total);
			const roll = await new Roll(`1d20 + ${save}`).evaluate();
			rolls.push(roll);
			const penetrates = roll.total < dc;
			if (penetrates) through.push(hit);
			lines.push(t(penetrates ? "spycraft.damage.coverPierced" : "spycraft.damage.coverHeld", { amount: hit.total, result: roll.total, dc }));
		}
		hits = through;
		if (!hits.length) break;
	}
	await postCard(null, await renderCard("damage-report", { title: t("spycraft.damage.coverTitle"), reason: state.weapon, lines }), { rolls });
	// The critical rides on the first shot, so it's lost with that shot if the cover stops it.
	// The hits past it keep their sneak attack share, which the target may resist (p174, p187, p190).
	if (hits.length) await applyTo(message, [target], { hits, ...(hits.includes(state.hits[0]) ? {} : { criticalDice: 0 }) });
	else {
		state.applied.push({ uuid: target.uuid, name: target.name });
		await saveState(message, state);
	}
}

/**
 * Boost one hit's damage with a single action die (p63).
 * @param {ChatMessage} message
 * @param {number} index
 */
async function boostHit(message, index) {
	const state = damageState(message);
	const actor = cardAttacker(state);
	const hit = state?.hits[index];
	if (!actor || !hit || hit.boosted || !message.isOwner) return;
	const spent = await spendRollerDice(actor, 1);
	if (spent === false) return;
	// Calculating counts the lowest die as the Intelligence modifier when that's more (p80), in rollBoost.
	const { roll, total } = await rollBoost(actor, 1, { perDie: state.perDie ?? 1 });
	await showDice(roll, message);
	const fresh = damageState(message);
	if (!fresh?.hits[index] || fresh.hits[index].boosted) {
		await refundRollerDice(actor, spent);
		return;
	}
	fresh.hits[index] = { ...fresh.hits[index], total: fresh.hits[index].total + total, boosted: true };
	await saveState(message, fresh);
}

/** The GC's query saving a teammate's Generous boost to a card they don't own. */
const GENEROUS_QUERY = `${SYSTEM_ID}.generousDamage`;

/**
 * Whether a hit on a card may still take a boost: nothing applied, a kind that may be boosted, and no die on it yet
 * (only 1 action die boosts each damage result, p63).
 * @param {object} state
 * @param {number} index
 * @returns {boolean}
 */
const hitBoostable = (state, index) => Boolean(state?.hits?.[index]) && !state.hits[index].boosted && !state.heldInstead
	&& !state.applied.length && boostable(state.types);

/**
 * Save a teammate's Generous die to a hit, on the GC's client (or the card's owner's). Refused once the hit has a die.
 * @param {{message: string, index: number, total: number, helper: string}} data
 * @param {{user: User}} context
 * @returns {Promise<boolean>}
 */
async function answerGenerous({ message: id, index, total, helper }, { user }) {
	const message = game.messages.get(id);
	const state = damageState(message);
	// As the button asks it (module/actions/check-feats.js generousHelper): the asking user's agent, holding Generous.
	const holder = generousHelper(cardAttacker(state), user);
	if (!message?.isOwner || !helper || holder?.uuid !== helper || !hitBoostable(state, index) || !Number.isFinite(total)) return false;
	state.hits[index] = { ...state.hits[index], total: state.hits[index].total + total, boosted: true, generous: helper };
	await saveState(message, state);
	return true;
}

/**
 * A Pointman's Generous die on a teammate's damage (p41; M148): spent and rolled from their own dice, with their own
 * action die modifiers, and handed back if the hit took a die meanwhile (module/actions/check-feats.js spendHelperDie).
 * @param {ChatMessage} message
 * @param {number} index
 */
async function generousHit(message, index) {
	const helper = game.user.character;
	if (!helper || !hitBoostable(damageState(message), index)) return;
	await spendHelperDie(helper, message, (total) => askOrRun(GENEROUS_QUERY, answerGenerous, { message: message.id, index, total, helper: helper.uuid },
		{ local: message.isOwner }));
}

/**
 * Acid on a threat or critical (p335; M142): the attacker spends up to 3 action dice to have the acid hit as many of the
 * target's carried items, picked before the hit is applied. Each saves at the start of every round the acid lingers
 * (module/actions/hazards.js).
 * @param {ChatMessage} message
 */
async function pickAcidItems(message) {
	const state = damageState(message);
	const target = cardTarget(state);
	if (!state?.acidThreat || !target || state.applied.length || state.acidItems?.length) return warn("spycraft.damage.noTargets");
	const units = saveUnits(target);
	if (!units.length) return warn("spycraft.damage.noItems", { name: target.name });
	const picked = await chooseMany({
		title: t("spycraft.damage.acidItems.title", { name: target.name }), icon: "fa-solid fa-flask",
		hint: t("spycraft.damage.acidItems.hint", { most: ACID_ITEMS.most }),
		entries: units.map(({ item, name }) => ({ id: item.id, label: name })), ok: t("spycraft.damage.acidItems.ok")
	});
	if (!picked?.size) return;
	if (picked.size > ACID_ITEMS.most) return warn("spycraft.damage.acidItems.tooMany", { most: ACID_ITEMS.most });
	const count = acidItemCount(picked.size);
	const attacker = cardAttacker(state);
	if (attacker && (await spendRollerDice(attacker, count)) === false) return;
	const items = units.filter(({ item }) => picked.has(item.id)).map(({ item, name, save }) => ({ id: item.id, name, save }));
	await saveState(message, { ...damageState(message), acidItems: items });
	await postNote(attacker ?? null, t("spycraft.damage.acidItems.picked", { name: target.name, items: items.map((item) => item.name).join(", "), count }));
}

/**
 * Deal Gun-Fu's vengeance (p86): the hit's damage becomes what the target's last hit on the attacker dealt, as one
 * hit, before it's applied. A boost made on the card is lost with the damage it boosted.
 * @param {ChatMessage} message
 */
async function dealVengeance(message) {
	const state = damageState(message);
	if (!state?.vengeance || state.applied.length || !message.isOwner) return;
	await saveState(message, { ...state, formula: String(state.vengeance), hits: [{ total: state.vengeance, boosted: true }], vengeance: 0 });
}

/**
 * The characters on the viewed map whose footprint stands in some place against the target's.
 * @param {object} state
 * @param {(own: object, other: object) => boolean} near footprintsOverlap, footprintAdjacent.
 * @returns {Actor[]}
 */
function tokensNear(state, near) {
	const target = cardTarget(state);
	const token = target ? actorToken(target)?.object ?? actorToken(target) : null;
	if (!token?.document || !canvas.ready || canvas.scene?.id !== token.document.parent?.id) return [];
	const own = footprint(token);
	return canvas.tokens.placeables.filter((other) => other !== token && other.actor && targetKind(other.actor) && near(own, footprint(other)))
		.map((other) => other.actor);
}

/**
 * The others who share the target's square on the map (p315): every token whose footprint overlaps the target's.
 * @param {object} state
 * @returns {Actor[]}
 */
const squareMates = (state) => tokensNear(state, footprintsOverlap);

/**
 * The characters in the squares next to the target, not hit yet: those a splash weapon's hit may catch (SPL; F-063).
 * @param {object} state
 * @returns {Actor[]}
 */
function splashMates(state) {
	const hit = new Set(state.applied.map((entry) => entry.uuid));
	return tokensNear(state, footprintAdjacent).filter((actor) => !hit.has(actor.uuid));
}

/**
 * A splash weapon's catch (SPL; F-063): each character next to the target makes a Reflex save against DC 15, and those
 * who fail take half the damage dealt, rounded down. Standard characters roll at once; the rest roll their own cards,
 * read as they land. GC only.
 * @param {ChatMessage} message
 */
async function applySplash(message) {
	const state = damageState(message);
	if (!state?.splash || state.splashed || !game.user.isGM) return;
	await message.update({ [`flags.${SYSTEM_ID}.${FLAG}.splashed`]: true });
	const reason = t("spycraft.damage.splashReason", { name: state.targetName || cardTarget(state)?.name || "" });
	const [{ flatSave, rollSave }, { cardState }, { cardOutcome }] = await Promise.all([
		import("../actions/save.js"), import("./check-card.js"), import("../rules/check-card.js")
	]);
	const caught = [];
	for (const actor of splashMates(state)) {
		let saved;
		if (targetKind(actor) === "standard") saved = (await flatSave(actor, "reflex", SPLASH.dc)).success;
		else {
			const card = await rollSave(actor, "reflex", { dc: SPLASH.dc, reason });
			const rolled = card?.folded ?? (card ? cardState(card) : null);
			saved = Boolean(rolled && cardOutcome(rolled)?.success);
		}
		if (!saved) caught.push(actor);
	}
	// Half the damage, rounded down, so a 1-point hit splashes nothing.
	const amounts = state.hits.map((hit) => splashDamage(hit.total));
	if (caught.length && amounts.some((amount) => amount > 0)) await applyTo(message, caught, { amounts });
}

/**
 * Whether a critical on a card may buy a critical injury on its target instead of wounds (p331), at bulletproof's or
 * gritty's price.
 * @param {object} state
 * @param {Actor|null} target
 * @returns {boolean}
 */
function injuryOffered(state, target) {
	if (!target || targetKind(target) !== "special") return false;
	const vitality = target.system.vitality?.value ?? 0;
	return vitality > 0 && state.criticalDice >= injuryPrice(vitality, state.injuryCost ?? 0);
}

/**
 * Why a user may not apply a card's hit to its own target, or null when they may (module/rules/apply-hits.js).
 * @param {ChatMessage} message
 * @param {object} state
 * @param {User} user
 * @returns {string|null}
 */
function applyRefusal(message, state, user) {
	const target = cardTarget(state);
	const attacker = cardAttacker(state);
	return applyHitRefusal({
		setting: playersApply(),
		isGM: user.isGM,
		ownsCard: message.testUserPermission(user, "OWNER"),
		ownsAttacker: Boolean(attacker?.testUserPermission(user, "OWNER")),
		ownsTarget: Boolean(target?.testUserPermission(user, "OWNER")),
		hasTarget: Boolean(target && targetKind(target)),
		applied: state.applied.some((entry) => entry.uuid === target?.uuid),
		heldInstead: Boolean(state.heldInstead),
		area: AREA_DAMAGE.has(state.area?.kind),
		cover: Boolean(state.cover),
		aimItem: Boolean(state.aimItem)
	});
}

/** Cards whose hit is being applied on this client, by id, so a second click or query waits for none and lands no second hit. */
const applying = onceAtATime();

/**
 * Apply a card's hit to its own target, here, once.
 * @param {ChatMessage} message
 * @param {"wounds"|"injury"} critical
 * @returns {Promise<boolean>} Whether it was applied.
 */
function applyHere(message, critical) {
	return applying(message.id, async () => {
		const state = damageState(message);
		const target = cardTarget(state);
		if (!target) {
			// A target the card names but the world no longer holds (its token deleted) is gone: selecting tokens, which a
			// player can't do to an NPC anyway, isn't what's wrong.
			if (state?.target) warn("spycraft.damage.targetGone", { name: state.targetName || t("spycraft.damage.theTarget") });
			else warn("spycraft.damage.noTargets");
			return false;
		}
		if (state.applied.some((entry) => entry.uuid === target.uuid)) return false;
		await applyTo(message, [target], { critical: critical === "injury" && injuryOffered(state, target) ? "injury" : "wounds" });
		return true;
	}, false);
}

/**
 * Apply a card's hit to its own target: here for the GC or a player who owns both the card and the target, and otherwise
 * through the active GC's client, for a player who rolled the hit or is hit by it (M152).
 * @param {ChatMessage} message
 * @param {"wounds"|"injury"} critical
 * @returns {Promise<boolean>}
 */
async function applyOwnTarget(message, critical) {
	const state = damageState(message);
	const target = cardTarget(state);
	// With no target, applyHere says so.
	if (!target || game.user.isGM || (target.isOwner && message.isOwner)) return applyHere(message, critical);
	const refusal = applyRefusal(message, state, game.user);
	if (refusal) {
		warn(`spycraft.applyHit.refused.${refusal}`);
		return false;
	}
	noteNoGm();
	const done = await askActiveGm(APPLY_QUERY, { messageId: message.id, critical });
	if (done === false) warn("spycraft.applyHit.refused.gc");
	return Boolean(done);
}

/**
 * The GC's side of a player's Apply (M152): the asker must be allowed it (applyHitRefusal), and only the card's own
 * target takes the hit, through the actor's hit queue as any hit does.
 * @param {{messageId: string, critical?: string}} data
 * @param {{user: User}} context
 * @returns {Promise<boolean>}
 */
async function onApplyQuery({ messageId, critical } = {}, { user }) {
	const message = game.messages.get(messageId);
	const state = damageState(message);
	if (!state || !message.isOwner || !user || applyRefusal(message, state, user)) return false;
	return applyHere(message, critical === "injury" ? "injury" : "wounds");
}

/**
 * Whether a card's hit can be applied to its own target with nothing left to choose (module/rules/apply-hits.js plainHit).
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {object} plainHit's input.
 */
function hitFacts(message, state) {
	const target = cardTarget(state);
	return {
		mayApply: !applyRefusal(message, state, game.user), injuryChoice: injuryOffered(state, target),
		acidChoice: Boolean(state.acidThreat && !state.acidItems?.length), vengeance: state.vengeance > 0,
		special: Boolean(state.cover || state.aimItem || AREA_DAMAGE.has(state.area?.kind) || offeredBy(BEFORE_APPLY, state, message).length)
	};
}

/**
 * The damage cards an attack card's hits were rolled on, oldest first.
 * @param {string} attackId The attack card's message id.
 * @returns {ChatMessage[]}
 */
export const damageCardsOf = (attackId) => flaggedMessages(FLAG).filter((message) => damageState(message)?.source === attackId);

/**
 * Whether a damage card waits only on a press of Apply: its target not hit yet, and nothing to choose first (M217).
 * @param {ChatMessage} message
 * @returns {boolean}
 */
export function appliesPlainly(message) {
	const state = damageState(message);
	return Boolean(state) && plainHit(hitFacts(message, state));
}

/**
 * Whether a damage card's hit has landed on its target and nothing more is offered from it but another target: no splash
 * or square to catch, no carried items to save against fire or acid (M217; module/chat/hit-folds.js).
 * @param {ChatMessage} message
 * @returns {boolean}
 */
export function hitSettled(message) {
	const state = damageState(message);
	return Boolean(state?.target && !state.heldInstead && state.applied.some((entry) => entry.uuid === state.target)
		&& !state.square && (!state.splash || state.splashed) && !state.types.some((type) => type === "fire" || type === "acid"));
}

/**
 * Apply a plain hit to its card's own target, as its Apply button would.
 * @param {ChatMessage} message
 * @returns {Promise<boolean>}
 */
export const applyPlainHit = (message) => applyOwnTarget(message, "wounds");

/** The attack cards whose damage is being rolled on this client and isn't recorded yet, by message id. */
const UNRECORDED = new Set();

/**
 * Post an attack card's damage and record it, the hits applying themselves only once it's recorded: a roll refused, since
 * another GC rolled the same card first, takes its cards back, so none of them may have landed (M217).
 * @param {string} attackId
 * @param {() => Promise<ChatMessage[]>} roll Posts and records, resolving to the cards kept.
 * @returns {Promise<ChatMessage[]>}
 */
export async function applyOnceRecorded(attackId, roll) {
	UNRECORDED.add(attackId);
	let cards;
	try {
		cards = await roll();
	} finally {
		UNRECORDED.delete(attackId);
	}
	for (const card of cards) applyOnRoll(card, {}, game.user.id);
	return cards;
}

/**
 * A new damage card applies itself when the setting for whoever rolled it says so (`playersApply` "auto", `gcAutoApply`),
 * unless a choice is left. On the poster's client.
 * @param {ChatMessage} message
 * @param {object} _options
 * @param {string} userId
 */
function applyOnRoll(message, _options, userId) {
	if (userId !== game.user.id) return;
	const state = damageState(message);
	if (!state?.attacker || UNRECORDED.has(state.source)) return;
	if (appliesItself({ setting: playersApply(), gcAuto: safeSetting(GC_AUTO_APPLY_SETTING, false), isGM: game.user.isGM, ...hitFacts(message, state) })) applyOwnTarget(message, "wounds").catch((error) => console.error(error));
}

/**
 * Wait for the applies of a card still running on this client, which record their targets and save the card yet
 * (APPLYING), as an Undo must (module/actions/hit-undo.js).
 * @param {string} messageId
 * @returns {Promise<void>}
 */
export async function appliesSettled(messageId) {
	await Promise.allSettled([...(APPLYING.get(messageId) ?? [])]);
}

/**
 * Take one target off a card's applied list, for an undone hit (module/actions/hit-undo.js), so Apply shows again.
 * @param {ChatMessage} message
 * @param {string} uuid
 * @returns {Promise<boolean>}
 */
export async function unmarkApplied(message, uuid) {
	await appliesSettled(message.id);
	const state = damageState(message);
	if (!state || !message.isOwner || !state.applied.some((entry) => entry.uuid === uuid)) return false;
	await saveState(message, { ...state, applied: unapplied(state.applied, uuid) });
	return true;
}

/**
 * Handle one of the card's buttons.
 * @param {ChatMessage} message
 * @param {HTMLElement} button
 */
async function onAction(message, button) {
	const state = damageState(message);
	if (!state) return;
	switch (button.dataset.damageAction) {
		case "boost":
			return boostHit(message, Number(button.dataset.hit));
		case "generous":
			return generousHit(message, Number(button.dataset.hit));
		case "vengeance":
			return dealVengeance(message);
		case "apply":
		case "injury":
			return applyOwnTarget(message, button.dataset.damageAction === "injury" ? "injury" : "wounds");
		case "square":
			return applyTo(message, squareMates(state).filter((actor) => !state.applied.some((entry) => entry.uuid === actor.uuid)));
		case "splash":
			return applySplash(message);
		case "cover":
			return applyThroughCover(message);
		case "itemSaves":
			return itemSaves(message);
		case "acidItems":
			return pickAcidItems(message);
		case "aimItem":
			return hitAimedItem(message);
		case "selected":
			return applyTo(message, canvas.tokens?.controlled.map((token) => token.actor).filter(Boolean) ?? []);
		case "half":
			return applyTo(message, canvas.tokens?.controlled.map((token) => token.actor).filter(Boolean) ?? [], { half: true });
	}
}

/**
 * The buttons this user may press.
 * @param {object} state
 * @param {ChatMessage} message
 * @returns {{action: string, label: string, icon: string, data?: object}[]}
 */
function controlsFor(state, message) {
	// A hold took the damage's place (Trick Shot, p185; M90).
	if (state.heldInstead) return [];
	const controls = [];
	const attacker = cardAttacker(state);
	const target = cardTarget(state);
	const untouched = !state.applied.length;
	// The boosted total is saved to the card, so only its author may boost it.
	if (attacker?.isOwner && message.isOwner && untouched && boostable(state.types)) {
		state.hits.forEach((hit, index) => {
			if (hit.boosted) return;
			controls.push({
				action: "boost", icon: "fa-solid fa-dice", data: { hit: String(index) },
				label: state.hits.length > 1 ? t("spycraft.damage.boostHit", { hit: index + 1 }) : t("spycraft.damage.boost")
			});
		});
	}
	// Generous: a Pointman the attacker can see or hear may boost the damage with a die of their own (p41; M148).
	const helper = generousHelper(attacker);
	if (helper) {
		state.hits.forEach((_hit, index) => {
			if (!hitBoostable(state, index)) return;
			controls.push({
				action: "generous", icon: "fa-solid fa-hand-holding-heart", data: { hit: String(index) },
				label: t("spycraft.featRules.generous", { name: helper.name, die: rollerDice(helper).die })
			});
		});
	}
	// Gun-Fu: the hit may deal what the target's last hit on the attacker dealt, in place of its own (p86).
	if (attacker?.isOwner && message.isOwner && untouched && state.vengeance > 0) {
		controls.push({ action: "vengeance", icon: "fa-solid fa-gun", label: t("spycraft.hitTriggers.vengeanceButton", { amount: state.vengeance }) });
	}
	const canApply = (actor) => game.user.isGM || (actor?.isOwner && message.isOwner);
	const hitAlready = (actor) => state.applied.some((entry) => entry.uuid === actor?.uuid);
	// A blast, cone or cluster hits its target through the area card (module/actions/area.js), with everyone else caught.
	const open = target && targetKind(target) && !hitAlready(target) && !AREA_DAMAGE.has(state.area?.kind);
	const aimed = state.aimItem ? fromUuidSync(state.aimItem.uuid) : null;
	if (state.aimItem) {
		// A hit aimed at a carried item makes the item save, not its holder (p331; M117).
		if (aimed && !state.applied.length && (game.user.isGM || aimed.isOwner)) {
			controls.push({ action: "aimItem", icon: "fa-solid fa-hammer", label: t("spycraft.itemDefense.applyItem", { item: state.aimItem.name }) });
		}
	} else if (open && state.cover) {
		// A hit on the cover has to get through it first (p347).
		if (game.user.isGM) controls.push({ action: "cover", icon: "fa-solid fa-shield-halved", label: t("spycraft.damage.throughCover", { name: state.targetName || target.name }) });
	} else if (open && (canApply(target) || !applyRefusal(message, state, game.user))) {
		// A player's own hit, or one on their own character, goes through the GC's client (M152).
		controls.push({ action: "apply", icon: "fa-solid fa-heart-crack", label: t("spycraft.damage.applyTo", { name: state.targetName || target.name }) });
		// Enough dice on a critical may buy a critical injury instead of wounds (p331), at bulletproof's or gritty's price.
		if (injuryOffered(state, target)) controls.push({ action: "injury", icon: "fa-solid fa-user-injured", label: t("spycraft.damage.applyInjury") });
	}
	// A flamethrower's hit burns everyone else in the target's square too (p315).
	if (state.square && game.user.isGM && hitAlready(target) && squareMates(state).some((actor) => !hitAlready(actor))) {
		controls.push({ action: "square", icon: "fa-solid fa-fire", label: t("spycraft.damage.applySquare", { name: state.targetName || target.name }) });
	}
	// A splash weapon's hit catches those in the squares next to the target: a Reflex save or half (SPL; F-063).
	if (state.splash && !state.splashed && game.user.isGM && hitAlready(target) && splashMates(state).length) {
		controls.push({ action: "splash", icon: "fa-solid fa-burst", label: t("spycraft.damage.applySplash", { name: state.targetName || target.name, dc: SPLASH.dc }) });
	}
	// Acid on a threat or critical may hit up to 3 carried items, for the attacker's action dice (p335; M142).
	if (state.acidThreat && target && !state.applied.length && !state.acidItems?.length && (game.user.isGM || attacker?.isOwner)) {
		controls.push({ action: "acidItems", icon: "fa-solid fa-flask", label: t("spycraft.damage.acidItems.button", { most: ACID_ITEMS.most }) });
	}
	// Fire and acid make the target's items save (p335, p339).
	if (game.user.isGM && state.types.some((type) => type === "fire" || type === "acid")) {
		controls.push({ action: "itemSaves", icon: "fa-solid fa-box-open", label: t("spycraft.damage.itemSaves") });
	}
	if (game.user.isGM) {
		controls.push({ action: "selected", icon: "fa-solid fa-users-viewfinder", label: t("spycraft.damage.applySelected") });
		controls.push({ action: "half", icon: "fa-solid fa-circle-half-stroke", label: t("spycraft.damage.applyHalf") });
	}
	return controls;
}

/**
 * Providers of more buttons on a damage card, each given the card's state and message, returning {action, icon, label,
 * run} entries: Dead to Rights' wound damage, Spirit Basics' damage shrugged off (M109, module/actions/class-play.js).
 * @type {Set<(state: object, message: ChatMessage) => {action: string, icon: string, label: string, run: () => Promise<unknown>}[]>}
 */
const CONTROL_PROVIDERS = new Set();

/** Those whose button is a choice to make before the hit's applied: while one is offered, no hit applies itself (M217). */
const BEFORE_APPLY = new Set();

/**
 * Add a provider of damage card buttons.
 * @param {(state: object, message: ChatMessage) => object[]} provider
 * @param {{beforeApply?: boolean}} [options] `beforeApply` when its button does nothing once the hit has landed.
 */
export function registerDamageControls(provider, { beforeApply = false } = {}) {
	CONTROL_PROVIDERS.add(provider);
	if (beforeApply) BEFORE_APPLY.add(provider);
}

/**
 * The buttons some providers offer this user on a card.
 * @param {Set<Function>} providers
 * @param {object} state
 * @param {ChatMessage} message
 * @returns {object[]}
 */
const offeredBy = (providers, state, message) => (state.heldInstead ? [] : [...providers].flatMap((provider) => provider(state, message) ?? []));

/**
 * Whether other modules still offer this user a button on a damage card.
 * @param {ChatMessage} message
 * @returns {boolean}
 */
export function moreOffered(message) {
	const state = damageState(message);
	return Boolean(state) && offeredBy(CONTROL_PROVIDERS, state, message).length > 0;
}

/**
 * The state a damage card holds now, for the modules that add its buttons.
 * @param {ChatMessage|undefined} message
 * @returns {object|null}
 */
export const damageCardState = damageState;

/**
 * Apply a damage card to its target through a barrier between them, whose DR/— adds to theirs (a police package's seat
 * shield, p298; M146), for the modules that add the card's buttons.
 * @param {ChatMessage} message
 * @param {number} dr
 * @returns {Promise<void>}
 */
export async function applyThroughBarrier(message, dr) {
	const target = cardTarget(damageState(message));
	if (!target) return void warn("spycraft.damage.noTargets");
	return applyTo(message, [target], { barrierDr: Math.max(0, Math.trunc(Number(dr) || 0)) });
}

/**
 * Change a damage card's state and draw it again, as its owner (the GC for any card). Used for what another module's
 * button does to the card before it's applied, such as damage shrugged off (M109).
 * @param {ChatMessage} message
 * @param {object} change Fields to set on the state.
 * @returns {Promise<boolean>} Whether it was saved.
 */
export async function reviseDamageCard(message, change) {
	const state = damageState(message);
	if (!state || !message.isOwner) return false;
	await saveState(message, { ...state, ...change });
	return true;
}

/**
 * Add this user's buttons to a rendered damage card.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateDamageCard(message, html) {
	const state = damageState(message);
	if (!state) return;
	const controls = controlsFor(state, message);
	if (controls.length) appendControls(html, controls, "damageAction", (button) => onAction(message, button));
	// A hold took the damage's place (Trick Shot, p185; M90): nothing more is done with it.
	const extra = offeredBy(CONTROL_PROVIDERS, state, message);
	if (extra.length) {
		appendControls(html, extra.map(({ action, icon, label }) => ({ action, icon, label })), "damageExtra",
			(button) => extra.find((entry) => entry.action === button.dataset.damageExtra)?.run());
	}
}

/**
 * Each die a roll threw, as it fell (the active results).
 * @param {Roll} roll
 * @returns {number[]}
 */
const diceRolled = (roll) => roll.dice.flatMap((term) => term.results.filter((result) => result.active !== false).map((result) => result.result));

/**
 * Deal damage by hand (the GC's panel): a formula, its types, AP and the
 * rest, rolled once per hit and posted as a damage card to apply to
 * selected tokens.
 * @param {object} form
 * @returns {Promise<ChatMessage|null>}
 */
export async function dealDamage(form) {
	const formula = String(form.formula ?? "").trim();
	if (!formula || !Roll.validate(formula)) return warn("spycraft.damage.badFormula");
	const spec = parseDamage(formula);
	const hits = Math.max(1, Math.min(20, Math.trunc(Number(form.hits)) || 1));
	const rolls = [];
	for (let index = 0; index < hits; index++) rolls.push(await new Roll(formula).evaluate());
	const types = [form.type, form.secondType].filter((type) => MANUAL_TYPES.includes(type));
	return postDamageCard(null, {
		weapon: "",
		formula,
		// Each die as it fell, which a cut a die reads (Fall Guy, p83; F-239).
		hits: rolls.map((roll) => ({ total: Math.max(0, roll.total), boosted: true, rolled: diceRolled(roll) })),
		types: [...new Set(types.length ? types : spec.types)],
		ap: form.ap === "all" ? "all" : wholeNumber(Number(form.ap)) || null,
		against: form.against === "melee" ? "melee" : "ranged",
		criticalDice: wholeNumber(Number(form.critical)),
		ignoreDr: Boolean(form.ignoreDr),
		blast: Boolean(form.blast)
	}, rolls);
}

/** Called during init. */
export function registerDamageCard() {
	CONFIG.queries[GENEROUS_QUERY] = answerGenerous;
	CONFIG.queries[APPLY_QUERY] = onApplyQuery;
	game.settings.register(SYSTEM_ID, PLAYERS_APPLY_SETTING, {
		name: "spycraft.settings.playersApply.name",
		hint: "spycraft.settings.playersApply.hint",
		scope: "world",
		config: true,
		type: new foundry.data.fields.StringField({
			required: true,
			initial: PLAYERS_APPLY_DEFAULT,
			choices: Object.fromEntries(PLAYERS_APPLY.map((value) => [value, `spycraft.settings.playersApply.${value}`]))
		})
	});
	game.settings.register(SYSTEM_ID, GC_AUTO_APPLY_SETTING, {
		name: "spycraft.settings.gcAutoApply.name",
		hint: "spycraft.settings.gcAutoApply.hint",
		scope: "world",
		config: true,
		type: Boolean,
		default: false
	});
	Hooks.on("renderChatMessageHTML", activateDamageCard);
	Hooks.on("createChatMessage", applyOnRoll);
}

/**
 * What a damage card waits on, for the list at the head of the combat tracker (module/chat/waiting.js, M152): its bound
 * target not yet hit, or a hit waiting to get through cover. An area's hits wait on its area card, and a hit aimed at an
 * item on no one.
 * @param {ChatMessage} _message
 * @param {object} state The card's damage flag.
 * @returns {import("./waiting.js").WaitingEntry|null}
 */
export function damageWaiting(_message, state) {
	if (!state.target || AREA_DAMAGE.has(state.area?.kind) || state.aimItem) return null;
	const target = cardTarget(state);
	if (!target || !targetKind(target)) return null;
	return {
		kind: state.cover ? "cover" : "damage",
		pending: !state.heldInstead && !state.applied.some((entry) => entry.uuid === target.uuid),
		label: () => t(state.cover ? "spycraft.waiting.cover" : "spycraft.waiting.damage", { weapon: state.weapon || t("spycraft.damage.title"), name: state.targetName || target.name })
	};
}
