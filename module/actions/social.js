import { cardState, commitCheckChange, registerCardControls } from "../chat/check-card.js";
import { checkTitle, money, signed, t, warn } from "../i18n.js";
import { cardOutcome, succeeded } from "../rules/check-card.js";
import { DISPOSITIONS, moveDisposition } from "../rules/disposition.js";
import {
	DECEPTION,
	DECEPTION_DEFAULTS,
	BRIBE,
	OPPOSED_BY,
	PACES,
	PACE_TIMES,
	REQUEST,
	REQUEST_DEFAULTS,
	RETRY_ERROR,
	SOCIAL_CHECKS,
	bribeDc,
	bribeMinimum,
	bribeMultiplier,
	bribeTime,
	deceptionModifiers,
	harassmentFloor,
	harassmentStress,
	limitShift,
	releaseEndedHolds,
	requestModifiers,
	socialEffect
} from "../rules/social.js";
import { sizeSteps } from "../rules/grapple.js";
import { RESIST_CHECKS } from "../rules/kept-results.js";
import { conflictHeldStress } from "../rules/conflict-endings.js";
import { SETTINGS, getSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { spendGcDice, spendRollerDice } from "./action-dice.js";
import { shiftPersonalDisposition, takesPersonalShifts } from "./campaign-play.js";
import { changeDisposition, changeDispositions, softenedShifts } from "./disposition.js";
import { askFields, chooseOption, registerCheckSituation, rollQuickCheck } from "./check.js";
import { lingeringBarred } from "./check-tags.js";
import { actorRef, missionEpoch, postResult, refuse, registerResult, rollAmount, sceneEpoch } from "./check-results.js";
import { hasCash, recordCash } from "./cash.js";
import { applyDamage } from "./damage.js";
import { actorSize } from "./grapple.js";
import { keyOf } from "./hazards.js";
import { JOINED_OPTION, combatantOf } from "./initiative.js";
import { actorToken, sceneCharacters } from "./scene.js";
import { armedForIntimidate } from "./hit-triggers.js";
import { recordCertainty } from "./opponent-facts.js";

/**
 * What social checks do (M27, p121–141): Deception, Influence, Performance,
 * Persuasion, Coercion, Domination, Slander, Harassment and both Bribe
 * checks. Each reads its target as it's rolled, asks what the book's tables
 * need, and refuses what a critical failure ruled out. An opposed check's
 * card has a GC button to roll the target's opposing check, which sets the
 * DC. Its Apply button then shifts dispositions for as long as the book
 * says, deals Harassment's stress, or brings an NPC into the fight.
 *
 * The roller's record toward each target is their `social` flag: failures
 * this mission (which widen the retries' error range), the error range a
 * threat or error left, the checks a critical failure barred, and the
 * target's bribe multiplier. The target's own `socialTarget` flag keeps what
 * belongs to it: Slander barred for the mission, the once-a-mission lasting
 * Coercion, and Harassment's stress, which rest won't heal for 3 days.
 */

/** Actor flags. */
const FLAG = "social";
const TARGET_FLAG = "socialTarget";

/** Combat flag: whom each side has tried to recruit into the fight, and who joined (p460). */
const RECRUIT_FLAG = "recruits";

/**
 * A roller's record toward a target, with what lasted only the mission gone once a new one starts.
 * @param {Actor} roller
 * @param {Actor} target
 * @returns {{mission: string, fails: Record<string, number>, ranges: Record<string, object|null>,
 *   bars: Record<string, object|null>, bribe: number, trusted: boolean}} `trusted`: the buyer trusts the roller's team to
 *   sell them Restricted items this mission (p167; M140).
 */
export function recordToward(roller, target) {
	const entry = roller.getFlag(SYSTEM_ID, FLAG)?.[keyOf(target.uuid)] ?? {};
	const mission = missionEpoch();
	const fresh = entry.mission !== mission;
	return {
		mission,
		fails: fresh ? {} : { ...(entry.fails ?? {}) },
		ranges: { ...(entry.ranges ?? {}) },
		bars: { ...(entry.bars ?? {}) },
		bribe: fresh ? 1 : entry.bribe ?? 1,
		trusted: fresh ? false : Boolean(entry.trusted)
	};
}

/** The bar a failed trust check leaves on selling Restricted items to a buyer (p167; M140). */
const RESTRICTED_BAR = "restrictedSale";

/**
 * Where a roller stands with a buyer of Restricted items this mission (p167; M140): trusted after the team's Impress
 * check won, barred after the roller's failed, or neither yet.
 * @param {Actor} roller
 * @param {Actor} buyer
 * @returns {"trusted"|"barred"|null}
 */
export function restrictedStanding(roller, buyer) {
	const record = recordToward(roller, buyer);
	if (record.trusted) return "trusted";
	return barred(record, RESTRICTED_BAR) ? "barred" : null;
}

/**
 * Keep a trust check's outcome (p167; M140). It's a team check, which one success wins, so a success lets the whole team
 * haggle with the buyer; a failure bars only its roller, whose teammates may still make theirs.
 * @param {Actor} roller
 * @param {Actor} buyer
 * @param {boolean} won
 * @param {Actor[]} team The roller's team, the roller among them.
 */
export async function recordRestrictedTrust(roller, buyer, won, team) {
	const key = `flags.${SYSTEM_ID}.${FLAG}.${keyOf(buyer.uuid)}`;
	for (const member of won ? [...new Set([roller, ...team])] : [roller]) {
		const record = recordToward(member, buyer);
		if (won) {
			record.trusted = true;
			record.bars[RESTRICTED_BAR] = null;
		} else record.bars[RESTRICTED_BAR] = { until: "mission", epoch: missionEpoch() };
		await member.update({ [key]: record });
	}
}

/**
 * @param {Actor} target
 * @returns {{slander?: string, coercionLasting?: string, harassment?: {stress: number, at: number}}}
 */
const targetRecord = (target) => target?.getFlag(SYSTEM_ID, TARGET_FLAG) ?? {};

/**
 * The error range a threat or error left against a target, while the scene lasts.
 * @param {object} record
 * @param {string} kind
 * @returns {number}
 */
const rangeOf = (record, kind) => {
	const range = record.ranges[kind];
	return range && range.scene === sceneEpoch() ? range.value : 0;
};

/**
 * Whether a critical failure still bars a kind of check: for the scene or mission it named.
 * @param {object} record
 * @param {string} kind
 * @returns {boolean}
 */
const barred = (record, kind) => {
	const bar = record.bars[kind];
	return Boolean(bar) && bar.epoch === (bar.until === "scene" ? sceneEpoch() : missionEpoch());
};

/**
 * The stress a character can't recover yet: while Harassment holds it (p140), and what a running Dramatic Conflict's
 * Stress Advantages dealt them, until it ends (p369, p384).
 * @param {Actor} actor
 * @returns {number}
 */
export const heldStress = (actor) => harassmentFloor(targetRecord(actor).harassment, game.time.worldTime)
	+ conflictHeldStress(Object.values(getSetting(SETTINGS.conflicts) ?? {}), actor.uuid);

/** Options for one part of a table, by the part's rows. */
const rowOptions = (prefix, rows) => Object.keys(rows).map((key) => ({ value: key, label: t(`${prefix}.${key}`) }));

/**
 * How long a request takes (Table 2.31), as a line for the card.
 * @param {ReturnType<typeof requestModifiers>["time"]} time
 * @returns {string}
 */
function requestTime(time) {
	if (!time.base) return "";
	const unit = (amount, kind) => t(`spycraft.social.time.${kind}`, { amount });
	const base = `${time.base.dice}d4 ${t(`spycraft.social.time.${time.base.unit}Unit`)}`;
	const parts = [time.half ? t("spycraft.social.time.half", { base }) : base, ...time.extra.map((extra) => unit(extra.amount, extra.unit))];
	return t("spycraft.social.time.takes", { time: parts.join(" + ") });
}

/* -------------------------------------------- */
/*  Rolling                                      */
/* -------------------------------------------- */

/**
 * What each kind asks before it's rolled, returning more for the situation, or null when the dialog is closed.
 * @type {Record<string, (actor: Actor, target: Actor, context: object) => Promise<object|null|false>>}
 */
const PROMPTS = {
	async deception() {
		const form = await askFields({
			title: t("spycraft.social.deception.title"),
			icon: "fa-solid fa-mask",
			hint: t("spycraft.social.deception.hint"),
			fields: ["benefit", "risk", "nature"].map((part) => ({
				name: part, label: t(`spycraft.social.deception.${part}`),
				options: rowOptions(`spycraft.social.deception.${part}Rows`, DECEPTION[part]), value: DECEPTION_DEFAULTS[part]
			})),
			ok: t("spycraft.check.roll")
		});
		if (!form) return null;
		const sides = deceptionModifiers(form);
		return { modifier: sides.roller.modifier, error: sides.roller.error, oppose: sides.target, table: form };
	},
	influence: (actor, target) => askPace("influence", target),
	performance: (actor, target) => askPace("performance", target),
	domination: (actor, target) => askPace("domination", target),
	async persuasion(actor, target) {
		// Once a combat, each side may try to talk an NPC into the fight (p460).
		const recruitable = target.type === "npc" && !target.system.dispositionImmune && Boolean(combatHere());
		const form = await askFields({
			title: t("spycraft.social.persuasion.title", { name: target.name }),
			icon: "fa-solid fa-handshake",
			hint: t("spycraft.social.persuasion.hint"),
			fields: [
				...(recruitable ? [{ name: "aim", label: t("spycraft.social.persuasion.aim"), value: "request", options: [
					{ value: "request", label: t("spycraft.social.persuasion.request") },
					{ value: "recruit", label: t("spycraft.social.persuasion.recruit") }
				] }] : []),
				{ name: "count", label: t("spycraft.social.persuasion.count"), value: Math.max(1, game.user.targets.size, target.system.crowd ?? 0), min: 1 },
				...requestFields()
			],
			ok: t("spycraft.check.roll")
		});
		if (!form) return null;
		if (form.aim === "recruit") return recruitSituation(actor, target);
		return requestSituation("persuasion", actor, form);
	},
	async coercion(actor, target) {
		const form = await askFields({
			title: t("spycraft.social.coercion.title", { name: target.name }),
			icon: "fa-solid fa-hand-fist",
			hint: t("spycraft.social.coercion.hint"),
			fields: [...requestFields(), { name: "size", label: t("spycraft.social.coercion.size"), value: Math.max(0, sizeSteps(actorSize(target), actorSize(actor))), min: 0 }],
			ok: t("spycraft.check.roll")
		});
		if (!form) return null;
		return requestSituation("coercion", actor, form);
	},
	// The second target: whoever the first is turned against (p140), or prompted to like (p146).
	slander: (actor, target) => askSecond("slander", actor, target),
	endorsement: (actor, target) => askSecond("endorsement", actor, target),
	async harassment() {
		return {};
	},
	async bribe(actor, target, { typedDc, insteadOf, ruleEffects = {}, skill = "" }) {
		const record = recordToward(actor, target);
		const count = Math.max(1, game.user.targets.size);
		const minimum = bribeMinimum({
			special: Boolean(target.system.special), wealth: target.system.grades?.wealth ?? 0,
			careerLevel: target.system.careerLevel ?? 1, crowd: target.system.crowd ?? 0, count
		}, record.bribe);
		// A Suit's free bribe is made at the minimum, which isn't paid (p27).
		const free = Boolean(ruleEffects.freeBribe);
		const fields = [
			// A Bribe made in place of another check starts from that check's DC (p103, p123).
			...(typedDc == null ? [{ name: "dc", label: t("spycraft.social.bribe.original"), value: insteadOf?.dc ?? 15, min: 0 }] : []),
			...(free ? [] : [{ name: "offer", label: t("spycraft.social.bribe.offer"), value: minimum, min: 0 }])
		];
		// Streetwise's Bribe buys the DC down with time as well as money (p165); Bureaucracy's with money alone (p123).
		const timed = BRIBE.timeSkills.includes(skill);
		const hint = t(free ? "spycraft.social.bribe.freeHint" : "spycraft.social.bribe.hint", { minimum: money(minimum), multiplier: record.bribe });
		const form = fields.length ? await askFields({
			title: t("spycraft.social.bribe.title", { name: target.name }),
			icon: "fa-solid fa-sack-dollar",
			hint: timed && !free ? `${hint} ${t("spycraft.social.bribe.hintTime")}` : hint,
			fields,
			ok: t("spycraft.check.roll")
		}) : {};
		if (!form) return null;
		const offer = free ? minimum : Number(form.offer) || 0;
		const result = bribeDc({ dc: Number(form.dc) || 0, offer, minimum });
		// Below the minimum the bribe fails at once, and the time is wasted (p123).
		if (result.short) return refuse("spycraft.social.bribe.short", { minimum: money(minimum) });
		// An agent pays from cash on hand (p219).
		if (!free && !hasCash(actor, offer)) return false;
		// With the DC typed, nothing is bought down here, so the time stands.
		const time = bribeTime({ skill, cut: typedDc == null ? result.cut : 0 });
		const longer = time.count > BRIBE.time.count;
		return {
			dc: typedDc == null ? result.dc : null,
			reasonData: { offer: money(offer), minimum: money(minimum), cut: result.cut },
			...(longer ? { time } : {}),
			...(free || longer ? { lines: [
				...(free ? [t("spycraft.social.bribe.free")] : []),
				...(longer ? [t("spycraft.social.bribe.time", { count: time.count })] : [])
			] } : {}),
			offer: free ? 0 : offer
		};
	}
};

/**
 * Ask whether a check is made quickly or slowly (p134, p137).
 * @param {string} kind
 * @param {Actor} target
 */
async function askPace(kind, target) {
	const choice = await chooseOption({
		title: t(`spycraft.social.${kind}.title`, { name: target.name }),
		label: t("spycraft.social.pace"),
		options: ["quick", "slow"].map((pace) => ({ value: pace, label: t(`spycraft.social.paces.${pace}`, { time: PACES[kind][pace] }) })),
		hint: t(`spycraft.social.${kind}.hint`)
	});
	return choice ? { pace: choice } : null;
}

/**
 * Ask whom a Slander or Endorsement moves the first target's disposition toward: the user's other targets, then the
 * player characters, and for an Endorsement the other NPCs on the scene too.
 * @param {"slander"|"endorsement"} kind
 * @param {Actor} actor
 * @param {Actor} target
 */
async function askSecond(kind, actor, target) {
	const others = [...game.user.targets].map((token) => token.actor).filter((other) => other && other !== target && other !== actor);
	const agents = game.actors.filter((other) => other.type === "agent" && other.hasPlayerOwner && other !== actor && !others.includes(other));
	// The endorser isn't one of them: an Endorsement speaks for someone else (p146).
	const npcs = kind === "endorsement"
		? sceneCharacters((token) => token.actor.type === "npc").map((token) => token.actor)
			.filter((other) => other !== target && other !== actor && !others.includes(other))
		: [];
	const options = [...new Set([...others, ...agents, ...npcs])].map((other) => ({ value: other.uuid, label: other.name }));
	if (!options.length) return refuse(`spycraft.social.${kind}.noSecond`);
	const choice = await chooseOption({ title: t(`spycraft.social.${kind}.title`, { name: target.name }), label: t(`spycraft.social.${kind}.second`), options });
	if (!choice) return null;
	const second = fromUuidSync(choice);
	return second ? { second: { id: second.id, uuid: second.uuid, name: second.name } } : null;
}

/** Table 2.31's requested action and its duration, as dialog fields. */
const requestFields = () => [
	{ name: "action", label: t("spycraft.social.request.action"), value: REQUEST_DEFAULTS.action, options: rowOptions("spycraft.social.request.actions", REQUEST.action) },
	{ name: "duration", label: t("spycraft.social.request.duration"), value: REQUEST_DEFAULTS.duration, options: rowOptions("spycraft.social.request.durations", REQUEST.duration) }
];

/**
 * A Persuasion or Coercion request's modifiers and time (Table 2.31). A Coercion demand that needs a weapon can't be
 * made unarmed, unless a feat counts the character as armed (Stone Cold, Martial Arts, a Berserker Mastery rage; p186,
 * p188, p207).
 * @param {"persuasion"|"coercion"} check
 * @param {Actor} actor
 * @param {Record<string, string>} form
 * @returns {object|false} False when the demand can't be made.
 */
function requestSituation(check, actor, form) {
	const request = requestModifiers({
		check, count: Number(form.count) || 1, chaMod: actor.system.attributes?.cha?.mod ?? 0,
		action: form.action, duration: form.duration, sizeSteps: Number(form.size) || 0
	});
	if (request.weapon && !armedForIntimidate(actor)) return refuse("spycraft.social.coercion.unarmed", { name: actor.name });
	return {
		modifier: request.roller.modifier,
		error: request.roller.error,
		oppose: request.target,
		tableModifier: request.roller.modifier,
		lines: [requestTime(request.time), ...(request.weapon ? [t("spycraft.social.coercion.weapon")] : [])].filter(Boolean)
	};
}

/** The combat going on in the scene being viewed, if one has started. */
const combatHere = () => (game.combat?.started && game.combat.scene === canvas.scene ? game.combat : null);

/**
 * A combat's record of recruiting.
 * @param {Combat} combat
 * @returns {Record<string, {tried: number[], joined: number|null}>}
 */
const recruitsOf = (combat) => combat.getFlag(SYSTEM_ID, RECRUIT_FLAG) ?? {};

/** The side a character fights on: their token's disposition. */
const sideOf = (actor) => actorToken(actor)?.disposition ?? CONST.TOKEN_DISPOSITIONS.FRIENDLY;

/**
 * Talking an NPC into the fight (p460): Impress/Persuasion against Table 7.14's Combat DC toward the roller, once a
 * combat for each side, and not once any side has won it over.
 * @param {Actor} actor
 * @param {Actor} npc
 */
function recruitSituation(actor, npc) {
	const combat = combatHere();
	const entry = recruitsOf(combat)[keyOf(npc.uuid)];
	if (entry?.joined != null) return refuse("spycraft.social.recruit.joined", { name: npc.name });
	if (entry?.tried?.includes(sideOf(actor))) return refuse("spycraft.social.recruit.tried", { name: npc.name });
	const grade = npc.system.dispositionToward(actor.id);
	const dc = DISPOSITIONS[grade].combat.dc;
	// Adversarial: only a Triumph will do, which the GC judges.
	if (dc == null) return refuse("spycraft.social.recruit.triumphOnly", { name: npc.name });
	return { dc, recruit: { combat: combat.id, side: sideOf(actor) }, grade };
}

/**
 * The situation of a social check (registerCheckSituation): its target, what the book's tables give, and the record
 * of earlier checks against the same target.
 * @param {string} kind
 */
function socialSituation(kind) {
	return async (actor, { aimedAt, typedDc, insteadOf, ruleEffects = {} }, key) => {
		const target = aimedAt && aimedAt !== actor && ["agent", "npc"].includes(aimedAt.type) ? aimedAt : null;
		// Aimed at no one, the check is the GC's to settle, as before.
		if (!target) return null;
		const record = recordToward(actor, target);
		// A Coercion's critical failure leaves the target refusing to talk at all (p136).
		if (barred(record, kind) || (kind !== "coercion" && kind !== "bribe" && barred(record, "coercion"))) {
			return refuse(`spycraft.social.barred.${barred(record, kind) ? kind : "coercion"}`, { name: target.name });
		}
		if (kind === "slander" && targetRecord(target).slander === missionEpoch()) return refuse("spycraft.social.barred.slander", { name: target.name });
		const extra = await PROMPTS[kind](actor, target, { typedDc, insteadOf, ruleEffects, skill: String(key ?? "").split(".")[0] });
		if (!extra) return false;
		const retries = (RETRY_ERROR[kind] ?? 0) * (record.fails[kind] ?? 0);
		const range = rangeOf(record, kind);
		const opposedBy = extra.recruit || kind === "bribe" ? null : OPPOSED_BY[kind];
		const reasons = [
			t(`spycraft.social.reasons.${extra.recruit ? "recruit" : kind}`, {
				name: target.name, second: extra.second?.name ?? "", dc: extra.dc ?? "",
				grade: extra.grade ? t(`spycraft.disposition.grades.${extra.grade}`) : "", ...(extra.reasonData ?? {})
			}),
			...(extra.pace ? [t(`spycraft.social.paces.${extra.pace}`, { time: PACES[kind][extra.pace] })] : []),
			...(retries ? [t("spycraft.social.retries", { error: signed(retries) })] : []),
			...(range ? [t("spycraft.social.range", { error: signed(range) })] : []),
			...(extra.lines ?? [])
		];
		return {
			dc: extra.dc ?? null,
			modifier: extra.modifier ?? 0,
			error: (extra.error ?? 0) + range,
			// The pace's time, which the check's rules then cut: Charmer's and Hard Core's 1/10 (p204–205; F-096).
			// A Streetwise Bribe's, longer for each 5 bought off its DC (p165).
			...(extra.pace && PACE_TIMES[kind]?.[extra.pace] ? { time: PACE_TIMES[kind][extra.pace] } : extra.time ? { time: extra.time } : {}),
			reason: reasons.join(" · "),
			// The target's record counts this check's failures, so the roll adds no retry error of its own.
			retryHandled: true,
			retryError: retries,
			// A failure the GC hasn't applied yet is still a failed try (p136; F-306).
			retryFromCards: true,
			state: {
				apply: {
					kind: "social", by: "gm", social: kind, patient: actorRef(target),
					...(extra.pace ? { pace: extra.pace } : {}),
					...(extra.tableModifier !== undefined ? { tableModifier: extra.tableModifier } : {}),
					...(extra.second ? { second: extra.second } : {}),
					...(extra.recruit ? { recruit: extra.recruit } : {}),
					...(extra.offer !== undefined ? { offer: extra.offer } : {})
				},
				...(opposedBy ? { oppose: { check: opposedBy, modifier: extra.oppose?.modifier ?? 0, error: extra.oppose?.error ?? 0 } } : {})
			}
		};
	};
}

/* -------------------------------------------- */
/*  The opposing check                           */
/* -------------------------------------------- */

/**
 * Roll the target's opposing check and make its result the card's DC (p91). Ties go to the higher bonus, so the
 * target wins one only with a higher bonus than the roller's. GM only.
 * @param {ChatMessage} message
 */
async function rollOpposition(message) {
	const state = cardState(message);
	const target = fromUuidSync(state?.apply?.patient?.uuid ?? "");
	if (!state?.oppose || !target) return warn("spycraft.check.gone");
	const [skill, check] = state.oppose.check.split(".");
	const roller = fromUuidSync(state.actor);
	// After a Detect Lie critical failure against the roller, the target can't try again this scene, and the check goes
	// unopposed. Their earlier Detect Lie or Resist threats and errors carry on (rollQuickCheck, p151, p160–161).
	if (lingeringBarred(target, state.oppose.check, { target: roller })) {
		ui.notifications.info(t("spycraft.lingering.unopposed", { name: target.name, check: checkTitle(skill, check), target: roller?.name ?? "" }));
		if (!(await commitCheckChange(message, { type: "dc", dc: 0 }))) warn("spycraft.check.changeRefused");
		return;
	}
	const ours = cardOutcome(state);
	const opposing = await rollQuickCheck(target, {
		skill, check, attribute: "wis",
		modifiers: [{ label: "unnamed", value: state.oppose.modifier ?? 0 }],
		errorIncrease: state.oppose.error,
		aimedAt: roller,
		// It opposes the roller's check, as the rules read it (Absolute Certainty, p32; M111).
		opposed: true,
		// Crusade or Master Thief may set the target's result 1 over the roller's (p33, p40; F-259).
		otherResult: Number.isFinite(ours?.result) ? ours.result : null,
		reason: t("spycraft.social.opposing", { name: roller?.name ?? "" }),
		// Whom it was against, for a Detect Lie threat or error against the same target (p160).
		extra: roller ? { against: roller.uuid } : {}
	});
	if (!opposing) return;
	const theirs = cardOutcome(cardState(opposing));
	const dc = theirs.result + (theirs.bonus > ours.bonus ? 1 : 0);
	if (!(await commitCheckChange(message, { type: "dc", dc }))) warn("spycraft.check.changeRefused");
	// A Resist check's error counts as a threat for the roller, who may activate it as usual (p151, p161; M116).
	else if (theirs.error && RESIST_CHECKS.includes(state.oppose.check) && cardOutcome(cardState(message)).success) {
		if (await commitCheckChange(message, { type: "grantedThreat", by: target.name })) ui.notifications.info(t("spycraft.social.resistErred", { name: target.name, roller: roller?.name ?? "" }));
	}
	// A target whose Resolve check beat the roller's keeps them for Absolute Certainty this scene (p32; M111).
	else if (ours.result < dc) await recordCertainty(target, roller, skill).catch((error) => console.error(error));
}

/* -------------------------------------------- */
/*  Applying                                     */
/* -------------------------------------------- */

/**
 * Move an NPC's disposition toward someone by a social check's shifts (p121–141, p459): first ending the earlier
 * holds this outcome ends, then each shift within the kind's limits and the mission's, kept to be undone as the
 * scene or mission ends, or sooner. A player character or villain takes a step of personal shift instead (p460).
 * A Sports showing's onlookers move this way too (module/actions/talk.js, p119).
 * @param {Actor} target
 * @param {string} towardId
 * @param {string} kind
 * @param {import("../rules/social.js").Shift[]} given
 * @param {{won: boolean, adversarial?: boolean}} outcome
 * @returns {Promise<string[]>} Lines for the report.
 */
export async function applyShifts(target, towardId, kind, given, { won, adversarial = false }) {
	const toward = game.actors.get(towardId)?.name ?? "";
	// A worsening toward someone whose rules soften it shifts less, or lasts only the mission (No Hard Feelings, p69, p78).
	const shifts = softenedShifts(given, game.actors.get(towardId));
	if (takesPersonalShifts(target)) {
		const lines = [];
		for (const { steps } of shifts.filter((entry) => entry.steps)) {
			const level = await shiftPersonalDisposition(target, towardId, steps);
			if (level !== null) lines.push(t("spycraft.disposition.personalShifted", { name: target.name, roller: toward, level: signed(level) }));
		}
		return lines;
	}
	if (target.type !== "npc") return [];
	let before = null;
	let limited = false;
	const entry = await changeDisposition(target, towardId, (current) => {
		before = current.grade;
		const result = shiftEntry(current, kind, shifts, { won, adversarial });
		limited = result.limited;
		return result.entry;
	});
	if (limited) warn("spycraft.disposition.limited", { name: target.name });
	return [shiftLine(target.name, toward, before, entry.grade, shifts)];
}

/**
 * applyShifts on an NPC toward several characters, in one update. Each line measures the shift from the grade the
 * ended holds leave, as the caller reports the endings itself (a Sports showing's onlookers, module/actions/talk.js).
 * An NPC who takes personal shifts takes them toward each in turn instead.
 * @param {Actor} target
 * @param {string[]} towardIds
 * @param {string} kind
 * @param {import("../rules/social.js").Shift[]} given
 * @param {{won: boolean}} outcome
 * @returns {Promise<{lines: string[], ended: string[]}>} The report's lines, in towardIds' order, and the ids toward
 *   whom any holds ended.
 */
export async function applyShiftsToEach(target, towardIds, kind, given, outcome) {
	if (takesPersonalShifts(target) || target.type !== "npc") {
		const lines = [];
		for (const towardId of towardIds) lines.push(...(await applyShifts(target, towardId, kind, given, outcome)));
		return { lines, ended: [] };
	}
	const results = new Map();
	const written = await changeDispositions(target, towardIds, (current) => {
		const shifts = softenedShifts(given, game.actors.get(current.actor));
		const result = shiftEntry(current, kind, shifts, outcome);
		results.set(current.actor, { ...result, shifts });
		return result.entry;
	});
	if ([...results.values()].some((result) => result.limited)) warn("spycraft.disposition.limited", { name: target.name });
	return {
		lines: towardIds.map((id) => {
			const { released, shifts } = results.get(id);
			return shiftLine(target.name, game.actors.get(id)?.name ?? "", released, written[id].grade, shifts);
		}),
		ended: towardIds.filter((id) => results.get(id).ended)
	};
}

/**
 * A disposition entry after a social check's shifts (p121–141, p459): the earlier holds this outcome ends released,
 * then each shift within the kind's limits, a shift that ends on a later check or after a while kept as a hold.
 * @param {object} current
 * @param {string} kind
 * @param {import("../rules/social.js").Shift[]} shifts
 * @param {{won: boolean, adversarial?: boolean}} outcome
 * @returns {{entry: object, released: string, ended: boolean, limited: boolean}} `released`: the grade once the ended
 *   holds are let go.
 */
function shiftEntry(current, kind, shifts, { won, adversarial = false }) {
	const release = releaseEndedHolds(current, kind, won);
	let next = release.entry;
	const released = next.grade;
	let limited = false;
	for (const shift of shifts) {
		// A shift that ends on a later check or after a while is a hold; the others last the scene or mission.
		const held = Boolean(shift.lasts && (shift.endsOn || shift.after));
		const result = moveDisposition(next, { steps: limitShift(kind, next.grade, shift.steps), lasts: held ? null : shift.lasts });
		limited ||= result.limited;
		next = result.entry;
		if (held && (result.moved || shift.after)) {
			next.holds = [...next.holds, {
				check: kind, steps: result.moved, lasts: shift.lasts, endsOn: shift.endsOn ?? "", after: shift.after ?? 0,
				...(shift.afterLasts ? { afterLasts: shift.afterLasts } : {})
			}];
		}
	}
	// Coercion's critical failure: the GC's dice drop it to Adversarial (p136).
	if (adversarial) next = { ...next, start: next.start || next.grade, grade: "adversarial" };
	return { entry: next, released, ended: release.ended, limited };
}

/**
 * A report line for a disposition shifted, or left where it was.
 * @param {string} name
 * @param {string} toward
 * @param {string} before
 * @param {string} after
 * @param {import("../rules/social.js").Shift[]} shifts
 * @returns {string}
 */
function shiftLine(name, toward, before, after, shifts) {
	if (after === before) return t("spycraft.social.unmoved", { name, toward });
	const lasts = shifts.find((shift) => shift.steps)?.lasts;
	return t(`spycraft.social.shifted.${lasts ?? "good"}`, {
		name, toward, from: t(`spycraft.disposition.grades.${before}`), to: t(`spycraft.disposition.grades.${after}`)
	});
}

/**
 * Keep what a result leaves for the roller's next checks against the same target.
 * @param {Actor} roller
 * @param {Actor} target
 * @param {string} kind
 * @param {string} tier
 * @param {import("../rules/social.js").SocialEffect} effect
 */
async function recordResult(roller, target, kind, tier, effect) {
	const record = recordToward(roller, target);
	const won = succeeded(tier);
	if (!won && RETRY_ERROR[kind]) record.fails[kind] = (record.fails[kind] ?? 0) + 1;
	// A success ends a raised error range, a failure a lowered one; this check's own then takes its place.
	const range = record.ranges[kind];
	if (range && range.endsOn === (won ? "succeed" : "fail")) record.ranges[kind] = null;
	if (effect.range) record.ranges[kind] = { ...effect.range, scene: sceneEpoch() };
	if (effect.bar && kind !== "slander") record.bars[kind] = { until: effect.bar, epoch: effect.bar === "scene" ? sceneEpoch() : missionEpoch() };
	if (kind === "bribe") record.bribe = bribeMultiplier(tier, record.bribe);
	await roller.update({ [`flags.${SYSTEM_ID}.${FLAG}.${keyOf(target.uuid)}`]: record });
	// A Slander's critical failure keeps everyone from slandering the target this mission (p141).
	if (kind === "slander" && effect.bar) await target.setFlag(SYSTEM_ID, TARGET_FLAG, { ...targetRecord(target), slander: missionEpoch() });
}

/**
 * Pay for one of a result's options: the roller's action dice, or the GC's.
 * @param {Actor} roller
 * @param {import("../rules/social.js").ShiftOption} option
 * @returns {Promise<boolean>}
 */
async function payFor(roller, option) {
	if (option.payer === "gc") return spendGcDice(option.dice);
	return (await spendRollerDice(roller, option.dice)) !== false;
}

/**
 * Deal Harassment's stress (p140), and hold it until 3 days pass without another Harassment check.
 * @param {Actor} roller
 * @param {Actor} target
 * @param {object} state
 * @param {string} tier
 * @param {Roll[]} rolls
 * @returns {Promise<string[]>}
 */
async function harass(roller, target, state, tier, rolls) {
	const stress = harassmentStress(tier, roller.system.attributes?.[state.attribute]?.mod ?? 0);
	if (!stress) return [];
	const amount = Math.max(stress.least, await rollAmount(stress.formula, rolls));
	await applyDamage(target, { amounts: [amount], types: ["stress"], ignoreDr: true, reason: t("spycraft.social.harassment.reason", { name: roller.name }) });
	const now = game.time.worldTime;
	const held = heldStress(target);
	await target.setFlag(SYSTEM_ID, TARGET_FLAG, { ...targetRecord(target), harassment: { stress: held + amount, at: now } });
	return [t("spycraft.social.harassment.dealt", { name: target.name, amount }), t("spycraft.social.harassment.held")];
}

/**
 * Bring a recruited NPC into the fight on the roller's side (p460), and note the side's try either way.
 * @param {Actor} roller
 * @param {Actor} npc
 * @param {{combat: string, side: number}} recruit
 * @param {boolean} won
 * @returns {Promise<string[]>}
 */
async function recruit(roller, npc, recruit, won) {
	const combat = game.combats.get(recruit.combat);
	if (!combat) return [t("spycraft.social.recruit.over")];
	const key = keyOf(npc.uuid);
	const entry = recruitsOf(combat)[key] ?? { tried: [], joined: null };
	await combat.setFlag(SYSTEM_ID, RECRUIT_FLAG, { [key]: { tried: [...new Set([...entry.tried, recruit.side])], joined: won ? recruit.side : entry.joined } });
	if (!won) return [t("spycraft.social.recruit.refused", { name: npc.name })];
	const token = actorToken(npc);
	if (token) {
		await token.update({ disposition: recruit.side });
		// They change sides on purpose, so aren't caught flat-footed (p325; M150).
		if (!combatantOf(npc)) await combat.createEmbeddedDocuments("Combatant", [{ tokenId: token.id, sceneId: token.parent.id, actorId: npc.id }], { [JOINED_OPTION]: true });
	}
	return [t("spycraft.social.recruit.joins", { name: npc.name, roller: roller.name })];
}

/**
 * A settled social check's Apply button (p121–141). GM only.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {string} tier
 */
async function applySocial(message, state, tier) {
	const apply = state.apply;
	const kind = apply.social;
	const roller = fromUuidSync(state.actor);
	const target = fromUuidSync(apply.patient?.uuid ?? "");
	if (!roller || !target) return warn("spycraft.check.gone");
	const won = succeeded(tier);
	// Favor for a Favor waives an honorable target's penalty, the disposition lost on a failure too (p33, p36, p165).
	const honorable = !state.honorable?.waived && Boolean(state.honorable?.applied || (target.type === "npc" && target.system.honorable));
	const effect = socialEffect(kind, tier, { pace: apply.pace, tableModifier: apply.tableModifier ?? 0, honorable });
	const rolls = [];
	const lines = [t(`spycraft.social.tiers.${tier}`)];
	if (apply.recruit) {
		lines.push(...(await recruit(roller, target, apply.recruit, won)));
		return report(target, kind, lines, rolls);
	}
	// What someone may pay action dice for in place of the tier's own shifts.
	const lasting = targetRecord(target).coercionLasting === missionEpoch();
	const options = effect.options.filter((option) => !(option.oncePerMission && lasting));
	let chosen = null;
	if (options.length) {
		const payer = (option) => (option.payer === "gc" ? t("spycraft.dice.gc") : roller.name);
		const choice = await chooseOption({
			title: t("spycraft.social.options.title"),
			label: t("spycraft.social.options.label"),
			options: [
				{ value: "", label: t("spycraft.social.options.none") },
				...options.map((option) => ({ value: option.key, label: t(`spycraft.social.options.${option.key}`, { dice: option.dice, payer: payer(option) }) }))
			]
		});
		chosen = options.find((option) => option.key === choice) ?? null;
		if (chosen && !(await payFor(roller, chosen))) chosen = null;
		if (chosen?.oncePerMission) await target.setFlag(SYSTEM_ID, TARGET_FLAG, { ...targetRecord(target), coercionLasting: missionEpoch() });
		if (chosen?.note) lines.push(t(`spycraft.social.notes.${chosen.note}`, { name: target.name }));
	}
	const shifts = chosen ? chosen.shifts : effect.shifts;
	// Slander and Endorsement move the first target's disposition toward the second (p140, p146).
	const towardId = kind === "slander" || kind === "endorsement" ? apply.second?.id : roller.id;
	if (towardId && (shifts.length || chosen?.adversarial || target.system.dispositions?.some((entry) => entry.holds?.length))) {
		lines.push(...(await applyShifts(target, towardId, kind, shifts, { won, adversarial: Boolean(chosen?.adversarial) })));
	}
	if (kind === "harassment") lines.push(...(await harass(roller, target, state, tier, rolls)));
	await recordResult(roller, target, kind, tier, effect);
	if (kind === "bribe") {
		const multiplier = recordToward(roller, target).bribe;
		if (multiplier > 1) lines.push(t("spycraft.social.bribe.multiplied", { name: target.name, multiplier }));
		// An accepted bribe is paid (p123).
		if (won && apply.offer && (await recordCash(roller, -apply.offer, t("spycraft.cash.reasons.bribe", { name: target.name })))) {
			lines.push(t("spycraft.cash.bribePaid", { name: roller.name, amount: money(apply.offer) }));
		}
	}
	if (effect.range) lines.push(t("spycraft.social.rangeSet", { error: signed(effect.range.value) }));
	if (effect.bar) lines.push(t(`spycraft.social.bars.${kind === "slander" ? "slander" : effect.bar}`, { name: target.name }));
	lines.push(...effect.notes.map((note) => t(`spycraft.social.notes.${note}`, { name: target.name })));
	return report(target, kind, lines, rolls);
}

/**
 * Post a social check's report to the GC.
 * @param {Actor} target
 * @param {string} kind
 * @param {string[]} lines
 * @param {Roll[]} rolls
 */
async function report(target, kind, lines, rolls) {
	const title = t("spycraft.social.title", { check: t(`spycraft.checks.${kind}`), name: target.name });
	await postResult(target, title, lines, rolls, { mode: "gm" });
}

/** Called during init. */
export function registerSocial() {
	for (const [key, kind] of Object.entries(SOCIAL_CHECKS)) registerCheckSituation(key, socialSituation(kind));
	registerResult("social", { label: "spycraft.social.apply", run: applySocial });
	// The GC rolls an opposed check's other side from the card.
	registerCardControls((message, state) => {
		if (!game.user.isGM || !state?.oppose || state.dc != null || state.apply?.applied) return [];
		const target = state.apply?.patient?.name ?? "";
		const [skill, check] = state.oppose.check.split(".");
		return [{
			action: "oppose", icon: "fa-solid fa-scale-balanced",
			label: t("spycraft.social.oppose", { name: target, check: `${t(`spycraft.skills.${skill}`)}/${t(`spycraft.checks.${check}`)}` }),
			run: () => rollOpposition(message)
		}];
	});
}

