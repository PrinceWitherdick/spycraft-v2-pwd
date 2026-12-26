import { cardState, linkedCheckCards, registerCardControls } from "../chat/check-card.js";
import { checkName, checkTitle, signed, t, warn } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { findCheck } from "../rules/checks-table.js";
import { SIZE_ORDER } from "../rules/gear-codes.js";
import {
	BARRABLE_CHECKS,
	COVERT_CHECKS,
	ITEM_DETECTION,
	OBSERVER_CHECKS,
	covertResult,
	detectionAuto,
	detectionGroups,
	detectionTable,
	escapesNotice,
	gunfirePicks,
	modeRow,
	pointedOut,
	readDetection,
	sizeHideModifier,
	STASH_STEPS,
	stashSizes,
	stashedSize,
	stationaryMinutes,
	successStreak
} from "../rules/detection.js";
import { crowdRow } from "../rules/social.js";
import { STEALTH_AREA, stealthAttributes } from "../rules/detection.js";
import { LAST_FIRED_FLAG, firedThisRound } from "../rules/weapon-quirks.js";
import { chooseMany, registerCheckSituation, rollQuickCheck } from "./check.js";
import { SYSTEM_ID } from "../system-id.js";
import { lingeringBarred } from "./check-tags.js";
import { sceneTiers } from "./check-fields.js";
import { actorRef, postResult, refuse, registerResult, tierOf } from "./check-results.js";
import { addStatus, hideFrom, removeStatuses, statusFocus } from "./conditions.js";
import { actorToken, distanceBetween, sceneCharacters } from "./scene.js";
import { shotClock } from "./initiative.js";
import { camouflageReady, noteCamouflaged } from "./close-combat.js";
import { pickTableRows, pickerGroups } from "./table-picker.js";
import { actorSize } from "./grapple.js";

/**
 * Escaping detection in play (p120–122, p161–165): a Blend/Stealth,
 * Sneak/Hide, Conceal Action or Stash Item check asks for Table 2.25's or
 * 2.43's rows and the observers, then the card's GC button rolls each
 * observer's Notice/Awareness or Search/Perception check, and Apply compares
 * the results. A character who escapes an observer is hidden from them; one
 * noticed loses it against them.
 */

const escape = (text) => foundry.utils.escapeHTML(String(text));

/**
 * The other characters on the scene who might notice. A token the GC has hidden is only listed for the GC
 * (sceneCharacters), so a player's window doesn't give it away.
 * @param {Actor} actor
 * @returns {TokenDocument[]}
 */
function possibleObservers(actor) {
	return sceneCharacters((token) => token.actor !== actor);
}

/**
 * The gun shots a character fired this round, each with what made it quieter or gave them away (M119; the weapon's
 * LAST_FIRED_FLAG, module/actions/weapon-quirks.js).
 * @param {Actor} actor
 * @returns {{suppressed: boolean, subsonic: boolean, burst: boolean, tracer: boolean}[]}
 */
export function shotsFired(actor) {
	const now = shotClock(actor);
	return (actor?.items ?? []).filter((item) => item.type === "weapon").map((item) => item.getFlag(SYSTEM_ID, LAST_FIRED_FLAG))
		.filter((record) => firedThisRound(record, now))
		.map((record) => ({ suppressed: Boolean(record.suppressed), subsonic: Boolean(record.subsonic), burst: Boolean(record.burst), tracer: Boolean(record.tracer) }));
}

/**
 * The distance in feet from a character's token to the nearest other character's on the scene, null with none.
 * @param {Actor} actor
 * @returns {number|null}
 */
function nearestObserverFeet(actor) {
	const own = actorToken(actor)?.object;
	const others = possibleObservers(actor).map((token) => token.object).filter(Boolean);
	if (!own || !others.length) return null;
	const distances = others.map((token) => distanceBetween(own, token)).filter((feet) => feet !== null);
	return distances.length ? Math.min(...distances) : null;
}

/**
 * The observers part of the detection window: a box for each character on the scene, and whether they're looking.
 * Ticked are the user's targets, or with none, everyone not on the roller's side.
 * @param {Actor} actor
 * @returns {string}
 */
function observersHtml(actor) {
	const tokens = possibleObservers(actor);
	if (!tokens.length) return `<p class="hint">${escape(t("spycraft.detection.noObservers"))}</p>`;
	const targeted = new Set([...game.user.targets].map((token) => token.document.id));
	const own = actorToken(actor)?.disposition ?? CONST.TOKEN_DISPOSITIONS.FRIENDLY;
	const looks = Object.keys(OBSERVER_CHECKS).map((key) => ({ key, label: t(`spycraft.detection.looks.${key}`) }));
	const rows = tokens.map((token) => {
		const ticked = targeted.size ? targeted.has(token.id) : token.disposition !== own;
		return `<div class="spycraft-detection__observer"><label class="checkbox"><input type="checkbox" name="obs__${token.id}"${ticked ? " checked" : ""}> `
			+ `${escape(token.name)}</label><select name="look__${token.id}" aria-label="${escape(t("spycraft.detection.lookLabel", { name: token.name }))}">`
			+ looks.map((look) => `<option value="${look.key}">${escape(look.label)}</option>`).join("")
			+ "</select></div>";
	});
	return `<fieldset class="spycraft-table-picker__group spycraft-detection__observers"><legend>${escape(t("spycraft.detection.observers"))}</legend>`
		+ `<p class="hint">${escape(t("spycraft.detection.observersHint"))}</p>${rows.join("")}</fieldset>`;
}

/**
 * A detection table's groups for the picker.
 * @param {string} key The covert check's "skill.check".
 * @returns {import("./table-picker.js").PickerGroup[]}
 */
function detectionPickerGroups(key) {
	return pickerGroups(detectionGroups(key), (group, row) => t(row === undefined
		? `spycraft.detection.groups.${group}`
		: `spycraft.detection.rows.${group}.${row}`));
}

/**
 * The situation of a covert check (registerCheckSituation): the table's rows and the observers. What earlier Stealth
 * and Hide checks this scene left, and a critical failure's bar, are the "stealth" lingering group's
 * (module/actions/check-tags.js).
 * @param {string} key
 */
function detectionSituation(key) {
	const covert = COVERT_CHECKS[key];
	return async (actor, { ruleEffects = {}, aimedAt = null } = {}) => {
		// What Size of item fits: one stashed on a person at least 1 Size smaller than them, one a Conceal Action involves
		// 2 smaller than the one acting; in the scenery, any (p161–163; M141).
		const carrier = key === "sleightOfHand.stashItemPerson" && aimedAt && aimedAt !== actor && ["agent", "npc"].includes(aimedAt.type) ? aimedAt : actor;
		const carrierSize = actorSize(carrier);
		const fits = STASH_STEPS[key] ? stashSizes(carrierSize, STASH_STEPS[key]) : SIZE_ORDER;
		if (covert.item && !fits.length) return refuse("spycraft.detection.nothingFits", { name: carrier.name });
		const itemSizes = covert.item ? fits : covert.action && fits.length ? ["", ...fits] : [];
		const pickedSize = covert.item ? (fits.includes("S") ? "S" : fits.at(-1)) : "";
		// The covert character's feats: rows they change, a crowd they melt into (Ghost and Mingling feats, p197).
		const changes = ruleEffects.tableRows ?? [];
		const crowd = covert.character && Boolean(ruleEffects.crowdSynergy || ruleEffects.crowdInvisible);
		// The shots fired this round start the picks: the loudest at the nearest other token, and autofire's (p121, p321;
		// M119). A tracer gives the shooter away to every check made to locate them (p323).
		const shots = covert.character ? shotsFired(actor) : [];
		const revealed = covert.character && (actor.statuses?.has("revealedShooter") || shots.some((shot) => shot.tracer));
		const result = await pickTableRows({
			title: t("spycraft.detection.title", { check: checkName(key), table: detectionTable(key).table }),
			groups: detectionPickerGroups(key),
			picked: shots.length ? gunfirePicks(shots, nearestObserverFeet(actor)) : [],
			hint: t(covert.character ? "spycraft.detection.hintCharacter" : "spycraft.detection.hintItem"),
			extra: `${covert.character ? `<label class="checkbox"><input type="checkbox" name="moving"> ${escape(t("spycraft.detection.moving"))}</label>` : ""}`
				+ `${itemSizes.length ? `<div class="form-group"><label>${escape(t(covert.item ? "spycraft.detection.itemSize" : "spycraft.detection.actionItemSize"))}</label><div class="form-fields"><select name="itemSize">`
					+ itemSizes.map((size) => `<option value="${size}"${size === pickedSize ? " selected" : ""}>${escape(size ? t(`spycraft.sizes.${size}`) : t("spycraft.detection.noItem"))}</option>`).join("")
					+ "</select></div></div>" : ""}`
				+ `${crowd ? `<div class="form-group"><label>${escape(t("spycraft.detection.crowdPeople"))}</label><div class="form-fields">`
					+ "<input type=\"number\" name=\"crowdPeople\" min=\"0\" step=\"1\" value=\"0\"></div></div>" : ""}`
				+ observersHtml(actor),
			summary: (picks, root) => {
				const reading = readDetection(key, picks, { moving: Boolean(root.querySelector("[name=moving]")?.checked), changes });
				const auto = detectionAuto(reading, { revealed });
				if (auto) return t(`spycraft.detection.auto.${auto}`);
				return t("spycraft.detection.summary", {
					covert: signed(reading.modifier), covertError: signed(reading.error),
					observer: signed(reading.observer.modifier), observerError: signed(reading.observer.error)
				});
			},
			ok: t("spycraft.check.roll")
		});
		if (!result) return false;
		// A Size too big for the stash or the action is refused (p161–162; M141).
		const chosenSize = String(result.form.itemSize ?? pickedSize);
		if (STASH_STEPS[key] && chosenSize && !fits.includes(chosenSize)) {
			return refuse("spycraft.detection.tooBig", { size: t(`spycraft.sizes.${chosenSize}`), name: carrier.name, steps: STASH_STEPS[key] });
		}
		const reading = readDetection(key, result.picks, { moving: Boolean(result.form.moving), changes });
		const observers = possibleObservers(actor)
			.filter((token) => result.form[`obs__${token.id}`])
			.map((token) => {
				const look = OBSERVER_CHECKS[result.form[`look__${token.id}`]] ? result.form[`look__${token.id}`] : "notice";
				const mode = modeRow(key, look);
				return {
					...actorRef(token.actor), name: token.name, look,
					modifier: reading.observer.modifier + (mode?.observer[0] ?? 0),
					error: reading.observer.error + (mode?.observer[1] ?? 0),
					// Passive Stealth against a looking observer is -4 to the covert character's result against them only.
					shift: mode?.covert[0] ?? 0
				};
			});
		// The covert character's own Size, or the stashed item's (Table 5.13), smaller on a character with Concealed Carry (p195).
		const itemSize = key === "sleightOfHand.stashItemPerson" ? stashedSize(chosenSize || "S", ruleEffects.stashSizeSteps ?? 0) : chosenSize || "S";
		const size = covert.item ? sizeHideModifier(itemSize) : covert.character ? sizeHideModifier(actorSize(actor)) : 0;
		const tableModifier = reading.modifier + size;
		const lines = [t("spycraft.detection.reason", {
			table: detectionTable(key).table,
			modifier: signed(tableModifier), error: signed(reading.error),
			observers: observers.map((observer) => observer.name).join(", ") || t("spycraft.detection.nobody")
		})];
		// Stealth in a crowd: synergy from its Size Rating, and invisibility past a size (Mingling feats, p197, p104).
		const people = crowd ? Math.max(0, Math.trunc(Number(result.form.crowdPeople) || 0)) : 0;
		const synergy = ruleEffects.crowdSynergy ? crowdRow(people)?.rating ?? 0 : 0;
		if (synergy) lines.push(t("spycraft.detection.crowdSynergy", { synergy: signed(synergy) }));
		// Master of Camouflage's, unless a move, an attack or a drawn weapon broke it in the last minute (p75).
		const camouflaged = covert.character && Boolean(ruleEffects.camouflageInvisible) && camouflageReady(actor);
		const otherwise = covert.character && Boolean(ruleEffects.hiddenInvisible
			|| (key === "blend.stealth" && ruleEffects.crowdInvisible && people >= ruleEffects.crowdInvisible));
		const invisible = otherwise || camouflaged;
		return {
			// Hide's table modifiers go to its result cap (p163); Stealth's and the rest to the result.
			modifier: covert.toCap ? 0 : tableModifier,
			cap: covert.toCap ? tableModifier : 0,
			error: reading.error,
			synergy,
			reason: lines.join(" · "),
			state: {
				apply: {
					kind: "detection", by: "gm", noDc: true, covert: key, auto: detectionAuto(reading, { revealed }), observers,
					// A Hide made moving keeps a critical success's result minutes, not hours (p163; module/actions/kept-results.js).
					...(result.form.moving ? { moving: true } : {}),
					streak: covert.barrable ? successStreak(sceneTiers(actor, BARRABLE_CHECKS)) : 0,
					...(invisible ? { invisible: true } : {}),
					// Only Master of Camouflage's, which a move, an attack or a drawn weapon takes away (p75).
					...(camouflaged && !otherwise ? { camouflage: true } : {})
				}
			}
		};
	};
}

/**
 * Roll each observer's check against a covert card, those not settled by the table, and link their cards to it.
 * GM only.
 * @param {ChatMessage} message
 * @returns {Promise<void>}
 */
async function rollObservers(message) {
	const state = cardState(message);
	const apply = state?.apply;
	if (!apply || apply.auto) return;
	const rolled = linkedCheckCards(message.id, "detection");
	for (const observer of apply.observers) {
		if (rolled.has(observer.uuid)) continue;
		const actor = fromUuidSync(observer.uuid);
		if (!actor) continue;
		const [skill, check] = OBSERVER_CHECKS[observer.look].split(".");
		// After an Awareness or Perception critical failure, an observer is oblivious, making no check this scene, so
		// the covert character escapes them (p148, p158). Their earlier threats and errors carry on (rollQuickCheck).
		if (oblivious(observer)) {
			ui.notifications.info(t("spycraft.lingering.oblivious", { name: observer.name, check: checkTitle(skill, check) }));
			continue;
		}
		await rollQuickCheck(actor, {
			skill, check, attribute: findCheck(skill, check).attributes[0],
			modifiers: [{ label: "unnamed", value: observer.modifier }],
			errorIncrease: observer.error,
			// Aimed at the covert character, whose rules may change it (Face in the Crowd, Traceless, p68, p198).
			aimedAt: fromUuidSync(state.actor),
			// Table 2.43 counts an item's distance itself, 30 ft. at a time (p162); Table 2.25 leaves it to the senses.
			senseRange: detectionTable(apply.covert) !== ITEM_DETECTION,
			reason: t("spycraft.detection.observing", { name: fromUuidSync(state.actor)?.name ?? "" }),
			extra: { detection: { message: message.id } }
		});
	}
}

/**
 * Whether an observer on a covert card can't look this scene, after an Awareness or Perception critical failure.
 * @param {{uuid: string, look?: string}} observer
 * @returns {boolean}
 */
function oblivious(observer) {
	const actor = fromUuidSync(observer.uuid);
	return Boolean(actor) && lingeringBarred(actor, OBSERVER_CHECKS[observer.look] ?? OBSERVER_CHECKS.notice);
}

/**
 * Who a covert check escaped and who noticed it, from the observers' checks rolled so far (p120–122, p161–165). One who
 * made no check, being oblivious, misses it.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {string} [tier]
 * @returns {{escaped: object[], spotted: object[], waiting: boolean}} `waiting`: whether an observer has yet to roll.
 */
export function detectionSides(message, state, tier = tierOf(state)) {
	const apply = state.apply;
	const cards = linkedCheckCards(message.id, "detection");
	// An error with Conceal Action or Stash Item fails at a result of 0 (p161–164; M116).
	const ours = covertResult(apply.covert, cardOutcome(state).result, tier);
	const sides = { escaped: [], spotted: [], waiting: false };
	for (const observer of apply.observers) {
		const card = cards.get(observer.uuid);
		if (!card && !apply.auto && !oblivious(observer)) sides.waiting = true;
		const theirs = card ? cardOutcome(cardState(card)).result : null;
		// A critical failure tells everyone in sight or hearing where the character is (p122, p163).
		const missed = tier !== "criticalFailure" && escapesNotice(ours + (observer.shift ?? 0), theirs, apply.auto ?? (card ? null : "escape"));
		(missed ? sides.escaped : sides.spotted).push(observer);
	}
	return sides;
}

/**
 * A covert check's Apply (p120–122, p161–165): compare it with each observer's result. A hidden character stays
 * hidden from those it escaped and loses it against those who noticed; an action or item is reported. GM only.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {string} tier
 */
async function applyDetection(message, state, tier) {
	const apply = state.apply;
	const roller = fromUuidSync(state.actor);
	if (!roller) return warn("spycraft.check.gone");
	if (!apply.auto) await rollObservers(message);
	const exposed = tier === "criticalFailure";
	const { escaped, spotted } = detectionSides(message, state, tier);
	const covert = COVERT_CHECKS[apply.covert];
	const lines = [];
	if (covert.character) {
		// Escaping everyone where a feat makes the hidden invisible (Mingling Mastery and Supremacy, Master of Camouflage,
		// p74, p197). Given before hidden changes, while the token is drawn as it was.
		const invisible = Boolean(apply.invisible) && escaped.length > 0 && !spotted.length && !exposed;
		if (invisible) await addStatus(roller, "invisible");
		if (invisible && apply.camouflage) await noteCamouflaged(roller);
		const was = roller.statuses?.has("hidden") ? statusFocus(roller, "hidden", "from") : [];
		// Hidden from everyone before: from each of the others on the scene now, so those who noticed can come off.
		const before = Array.isArray(was) ? was : possibleObservers(roller).map((token) => token.actor.uuid);
		const from = [...new Set([...before, ...escaped.map((observer) => observer.uuid)])]
			.filter((uuid) => !spotted.some((observer) => observer.uuid === uuid));
		if (from.length) await hideFrom(roller, from);
		else await removeStatuses(roller, ["hidden"]);
		// Those who spotted them may tell others where they are (p120, p163; M116): the card's GC buttons.
		if (spotted.length && from.length) await message.setFlag(SYSTEM_ID, SPOTTERS_FLAG, spotted.map((observer) => observer.uuid));
		if (escaped.length) lines.push(t("spycraft.detection.hiddenFrom", { name: roller.name, observers: escaped.map((observer) => observer.name).join(", ") }));
		if (spotted.length) lines.push(t("spycraft.detection.spottedBy", { name: roller.name, observers: spotted.map((observer) => observer.name).join(", ") }));
		if (invisible) lines.push(t("spycraft.detection.invisible", { name: roller.name }));
		// Standing still, each success in a row hides them twice as long as the last (p122, p163).
		if (escaped.length && !exposed) lines.push(t("spycraft.detection.stationary", { minutes: stationaryMinutes((apply.streak ?? 0) + 1) }));
	} else {
		if (escaped.length) lines.push(t(`spycraft.detection.${covert.action ? "actionUnseen" : "itemUnseen"}`, { observers: escaped.map((observer) => observer.name).join(", ") }));
		if (spotted.length) lines.push(t(`spycraft.detection.${covert.action ? "actionSeen" : "itemSeen"}`, { observers: spotted.map((observer) => observer.name).join(", ") }));
	}
	if (exposed) lines.push(t("spycraft.detection.exposed", { name: roller.name }));
	// Each check's own threat, critical success, error and critical failure (p122, p161–164); Stealth and Hide share theirs.
	if (["threat", "criticalSuccess", "error", "criticalFailure"].includes(tier)) lines.push(t(tierTextKey(state.check, tier)));
	await postResult(roller, t("spycraft.detection.resultTitle", { check: checkTitle(state.skill, state.check), name: roller.name }), lines, [], { mode: "gm" });
}

/** The flag on a covert card that lists the observers who spotted its character, who may point them out (M116). */
const SPOTTERS_FLAG = "spotters";

/**
 * An observer who spotted a covert character tells others where they are, as a free action (p120, p163; M116): the GC
 * picks who on the observer's side hears it, and the character loses hidden against each of them. GM only.
 * @param {Actor} roller The covert character.
 * @param {Actor} spotter
 */
async function pointOut(roller, spotter) {
	const from = roller.statuses?.has("hidden") ? statusFocus(roller, "hidden", "from") : null;
	if (!Array.isArray(from) || !from.length) return warn("spycraft.detection.pointOut.notHidden", { name: roller.name });
	const side = actorToken(spotter)?.disposition;
	const tokens = possibleObservers(roller).filter((token) => token.actor !== spotter && from.includes(token.actor.uuid)
		&& (side === undefined || token.disposition === side));
	if (!tokens.length) return warn("spycraft.detection.pointOut.nobody", { name: spotter.name, target: roller.name });
	const picked = await chooseMany({
		title: t("spycraft.detection.pointOut.title", { name: spotter.name }), icon: "fa-solid fa-hand-point-right",
		hint: t("spycraft.detection.pointOut.hint", { name: spotter.name, target: roller.name }),
		entries: tokens.map((token) => ({ id: token.id, label: token.name, checked: true })), ok: t("spycraft.detection.pointOut.ok")
	});
	if (!picked?.size) return;
	const told = tokens.filter((token) => picked.has(token.id));
	const left = pointedOut(from, told.map((token) => token.actor.uuid));
	if (left.length) await hideFrom(roller, left);
	else await removeStatuses(roller, ["hidden"]);
	await postResult(roller, t("spycraft.detection.pointOut.cardTitle", { name: roller.name }), [
		t("spycraft.detection.pointOut.done", { name: spotter.name, target: roller.name, told: told.map((token) => token.name).join(", ") })
	], [], { mode: "gm" });
}

/** The checks with tier text of their own (p161–164); others read the Stealth and Hide lines. */
const OWN_TIER_TEXT = Object.freeze(["concealAction", "stashItemPerson", "stashItemScenery"]);

/**
 * The localization key of a covert check's tier line.
 * @param {string} check The check's key, such as "concealAction".
 * @param {string} tier
 * @returns {string}
 */
export const tierTextKey = (check, tier) => (OWN_TIER_TEXT.includes(check) ? `spycraft.detection.checkTiers.${check}.${tier}` : `spycraft.detection.tiers.${tier}`);

/**
 * The people in the 30-ft. square around a character on the scene shown, themself included, a crowd token counting as
 * its members (p120); null off the map.
 * @param {Actor} actor
 * @returns {number|null}
 */
function peopleAround(actor) {
	const own = actorToken(actor);
	if (!canvas?.ready || !own?.object || own.parent !== canvas.scene) return null;
	const perFoot = canvas.dimensions.size / canvas.dimensions.distance;
	const reach = (STEALTH_AREA.feet / 2) * perFoot;
	const center = own.object.center;
	return sceneCharacters((token) => Boolean(token.object) && Math.abs(token.object.center.x - center.x) <= reach
		&& Math.abs(token.object.center.y - center.y) <= reach)
		.reduce((sum, token) => sum + Math.max(1, Math.trunc(Number(token.actor?.system?.crowd)) || 1), 0);
}

/**
 * Stealth's key attribute by how crowded the character's area is (p120; M148): Dexterity among fewer than 10 people,
 * Charisma among more, Dexterity always with Mingling Basics (`stealthDex`, p197). Read from the map; off it, the
 * player's choice stands.
 * @param {Actor} actor
 * @param {{attribute?: string}} context
 * @returns {false|null}
 */
function stealthAttributeSituation(actor, { attribute } = {}) {
	if (!attribute) return null;
	const people = peopleAround(actor);
	if (people === null) return null;
	const allowed = stealthAttributes(people, { alwaysDex: Boolean(actor.system.featEffects?.stealthDex) });
	if (allowed.includes(attribute)) return null;
	return refuse("spycraft.detection.stealthAttribute", {
		name: actor.name, people, attribute: t(`spycraft.attributesAbbr.${allowed[0]}`)
	});
}

/** Called during init. */
export function registerDetection() {
	registerCheckSituation("blend.stealth", stealthAttributeSituation);
	for (const key of Object.keys(COVERT_CHECKS)) registerCheckSituation(key, detectionSituation(key));
	registerResult("detection", { label: "spycraft.detection.apply", run: applyDetection });
	// After the Apply, a button for each observer who spotted the character, to point them out to others (M116).
	registerCardControls((message, state) => {
		const apply = state?.apply;
		const spotters = message.getFlag(SYSTEM_ID, SPOTTERS_FLAG);
		if (!game.user.isGM || apply?.kind !== "detection" || !apply.applied || !spotters?.length) return [];
		const roller = fromUuidSync(state.actor);
		if (!roller?.statuses?.has("hidden")) return [];
		return spotters.map((uuid) => fromUuidSync(uuid)).filter(Boolean).map((spotter) => ({
			action: `pointOut-${spotter.id}`, icon: "fa-solid fa-hand-point-right",
			label: t("spycraft.detection.pointOut.button", { name: spotter.name }),
			run: () => pointOut(roller, spotter)
		}));
	});
	registerCardControls((message, state) => {
		const apply = state?.apply;
		if (!game.user.isGM || apply?.kind !== "detection" || apply.applied || apply.auto || !apply.observers?.length) return [];
		// Shown while someone is still to roll. Only those who haven't rolled are checked for being oblivious, and only
		// until one isn't, since each check walks back through the scene's cards.
		const rolled = linkedCheckCards(message.id, "detection");
		if (apply.observers.every((observer) => rolled.has(observer.uuid) || oblivious(observer))) return [];
		return [{
			action: "rollObservers", icon: "fa-solid fa-eye",
			label: t("spycraft.detection.rollObservers", { count: apply.observers.length }),
			run: () => rollObservers(message)
		}];
	});
}
