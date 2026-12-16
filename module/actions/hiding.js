import { registerCardNotes } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { featCountByTree } from "../rules/feat-rules.js";
import { cardOutcome } from "../rules/check-card.js";
import {
	BIG_BROTHER, TRACELESS_DC, TRAIL_RETRY_MINUTES, ZEROED_CHECKS, bugArea, trailReading, trailStreak, tracelessBars, zeroedProof
} from "../rules/hiding.js";
import { registerCheckSituation } from "./check.js";
import { missionCards } from "./check-fields.js";
import { postResult, refuse, tierOf } from "./check-results.js";
import { registerActionPart } from "./feat-rules.js";
import { actorToken } from "./scene.js";
import { perceivesToken } from "./senses.js";

/**
 * M78: hiding things and finding them, the Foundry side (module/rules/hiding.js). A Tracking check aimed at a quarry:
 * Traceless calls it off for a tracker without Tracking Basics once its DC reaches 20 (p198), and Tracking Basics' card
 * says whether the quarry was hurt and what conditions it had (p209). A check that may find proof a Zeroed character is
 * alive says whether it does (p198). Big Brother's card gives the bugged area's size and the bugs' DC (p50).
 * Stash It and Wired for Sound are module/actions/stash.js's, Armor Basics' spotting module/actions/field-gear.js's,
 * Explosive Basics' saves module/actions/explosives.js's and Master Key's Decipher DC module/actions/electronics.js's.
 */

const TRACKING_CHECK = "survival.tracking";

/**
 * A character's Covert feats, which Traceless adds to the DC (p198).
 * @param {Actor} actor
 * @returns {number}
 */
const covertFeats = (actor) => featCountByTree((actor?.items ?? []).filter((item) => item.type === "feat").map((item) => ({ tree: item.system.tree }))).covert ?? 0;

/**
 * The names of a character's conditions, as the token HUD gives them.
 * @param {Actor} actor
 * @returns {string[]}
 */
function conditionNames(actor) {
	const statuses = actor?.statuses ?? new Set();
	return (CONFIG.statusEffects ?? []).filter((effect) => statuses.has(effect.id)).map((effect) => game.i18n.localize(effect.name ?? effect.id));
}

/**
 * What a Tracking check aimed at a quarry brings (p198, p209): Traceless calls the roll off for a tracker without
 * Tracking Basics once the quarry's Covert feats take the DC to 20 or more, and a Tracking Basics holder's card keeps
 * what the trail shows about the quarry.
 * @param {Actor} actor The tracker.
 * @param {import("./check.js").SituationContext} context
 * @returns {Promise<import("./check.js").CheckSituation|null>}
 */
async function trackingSituation(actor, { aimedAt, typedDc }) {
	if (!aimedAt || aimedAt === actor) return null;
	// Three failures in a row, or two against covered tracks, lose the quarry for good (p169–170; M116).
	const tracked = missionCards(actor, (state) => state.skill === "survival" && state.check === "tracking" && (state.target?.uuid ?? "") === aimedAt.uuid);
	const streak = trailStreak(tracked.map((state) => ({ tier: tierOf(state), opposed: Boolean(state.trailCover) })));
	if (streak.lost) return refuse("spycraft.hiding.trailLost", { name: actor.name, target: aimedAt.name });
	const follower = Boolean(actor.system?.featEffects?.readsTrail);
	const situation = {};
	const reasons = [];
	// Tracks the quarry covered with Falsify/Cover Up: its result opposes the check, standing as the DC (p131, p169).
	const cover = coveredTracks(aimedAt);
	if (cover) {
		situation.dc = cover.result;
		situation.state = { trailCover: cover };
		reasons.push(t("spycraft.hiding.trailCovered", { target: aimedAt.name, result: cover.result }));
	}
	// A retry needs more searching first (p169).
	if (streak.failures) reasons.push(t("spycraft.hiding.trailRetry", { outdoors: TRAIL_RETRY_MINUTES.outdoors, indoors: TRAIL_RETRY_MINUTES.indoors, count: streak.failures }));
	if (reasons.length) situation.reason = reasons.join(" · ");
	if (aimedAt.system?.featEffects?.tracelessTrail && !follower) {
		let dc = typedDc ?? null;
		situation.adjustDc = (typed) => {
			dc = typed;
			return typed;
		};
		situation.commit = async () => {
			// The quarry still present: its token shown on the scene being viewed, and seen or heard by the tracker as the map
			// reads it. The check then goes ahead at the raised DC (p198; F-270). A hidden token is one that has gone.
			const quarry = actorToken(aimedAt);
			const present = Boolean(canvas?.scene && quarry?.parent === canvas.scene && !quarry.hidden
				&& perceivesToken(actorToken(actor) ?? quarry, quarry));
			if (!tracelessBars({ dc, covert: covertFeats(aimedAt), follower, present })) return true;
			warn("spycraft.hiding.traceless", { name: aimedAt.name, dc: TRACELESS_DC });
			return false;
		};
	}
	if (follower) {
		const system = aimedAt.system ?? {};
		const reading = trailReading({
			kind: system.damageKind ?? null, vitality: system.vitality, wounds: system.wounds, damage: system.sceneDamage ?? 0,
			conditions: conditionNames(aimedAt)
		});
		situation.state = { ...(situation.state ?? {}), trailRead: { name: aimedAt.name, ...reading } };
	}
	return Object.keys(situation).length ? situation : null;
}

/**
 * The latest settled Cover Up a character made this mission to cover their tracks (p131; M116).
 * @param {Actor} quarry
 * @returns {{result: number}|null}
 */
function coveredTracks(quarry) {
	const card = missionCards(quarry, (state) => state.skill === "falsify" && state.check === "coverUp" && state.coveringTracks).at(-1);
	const result = card ? cardOutcome(card).result : null;
	return Number.isFinite(result) ? { result } : null;
}

/**
 * A check that may find proof a Zeroed character is alive keeps their name for its card (p198).
 * @param {Actor} actor
 * @param {import("./check.js").SituationContext} context
 * @returns {Promise<import("./check.js").CheckSituation|null>}
 */
async function zeroedSituation(actor, { aimedAt }) {
	if (!aimedAt || aimedAt === actor || !aimedAt.system?.featEffects?.zeroed) return null;
	return { state: { zeroedProof: { name: aimedAt.name } } };
}

/**
 * The card's lines: what a successful Tracking check tells a Tracking Basics holder (p209), and whether a check
 * turned up proof a Zeroed character is alive (p198).
 * @param {object} state
 * @param {object} outcome
 * @returns {string[]}
 */
function hidingNotes(state, outcome) {
	const lines = [];
	const trail = state?.trailRead;
	if (trail && outcome?.success === true) {
		lines.push(t(trail.hurt ? "spycraft.hiding.trailHurt" : "spycraft.hiding.trailUnhurt", { name: trail.name }));
		lines.push(trail.conditions?.length
			? t("spycraft.hiding.trailConditions", { name: trail.name, conditions: trail.conditions.join(", ") })
			: t("spycraft.hiding.trailNoConditions", { name: trail.name }));
	}
	const zeroed = state?.zeroedProof;
	if (zeroed && outcome && outcome.result != null) {
		lines.push(t(zeroedProof(outcome) ? "spycraft.hiding.zeroedFound" : "spycraft.hiding.zeroedHidden", { name: zeroed.name }));
	}
	return lines;
}

/**
 * Big Brother's card (p50): how big an area the bugs may cover, how long they take to place, and the DC to find them.
 * The rule's value is the Snoop's class level.
 * @type {import("./feat-rules.js").ActionPart}
 */
const BUG_AREA_PART = {
	field: "bugArea",
	posts: true,
	run: async (actor, rule) => {
		const area = bugArea(rule.value);
		await postResult(actor, rule.name, [
			t("spycraft.hiding.bugArea", { name: actor.name, volume: area.volume.toLocaleString(game.i18n.lang) }),
			t("spycraft.hiding.bugSetup", { inside: BIG_BROTHER.insideMinutes, outside: BIG_BROTHER.outsideMinutes, zone: BIG_BROTHER.zoneFeet }),
			t("spycraft.hiding.bugDc", { dc: area.dc })
		]);
	}
};

/** Hook up the situations, the card's lines and Big Brother's card. Called during init. */
export function registerHiding() {
	registerCheckSituation(TRACKING_CHECK, trackingSituation, { everyRoll: true });
	for (const key of ZEROED_CHECKS) registerCheckSituation(key, zeroedSituation, { everyRoll: true });
	registerCardNotes(hidingNotes);
	registerActionPart(BUG_AREA_PART);
}
