import { postDamageCard } from "../chat/damage-card.js";
import { graspTouch } from "./item-defense.js";
import { t } from "../i18n.js";
import {
	BALANCE_FALL_FEET,
	MANEUVER_CHECKS,
	balanceFailure,
	maneuverMishap,
	maneuverSpins,
	skydiveDeviationDice,
	skydiveLanding,
	smashOutcome,
	smashable,
	swimSinks,
	tumbleOutcome
} from "../rules/athletics.js";
import { cardOutcome, succeeded } from "../rules/check-card.js";
import { opposedSides } from "../rules/combat.js";
import { breakingPoint, damageSaveDc } from "../rules/damage.js";
import { cardReading } from "../rules/dc-tables.js";
import { SYSTEM_ID } from "../system-id.js";
import { askNumber, chooseOption, registerCheckSituation } from "./check.js";
import { actorRef, applyOnly, harmTracks, patientOf, postResult, refuse, registerResult } from "./check-results.js";
import { addStatus, addStatuses, removeStatuses } from "./conditions.js";
import { BURIED } from "../rules/condition-play.js";
import { rubbleMinutes } from "../rules/gear.js";
import { tumbleLeft } from "../rules/movement.js";
import { combatantOf } from "./initiative.js";
import { registerSaveConsequence } from "./damage.js";
import { tokensAdjacent } from "./grapple.js";
import { damageCarriedItem } from "./item-damage.js";
import { failedSaveUpdate, saveBonusOf } from "./repair.js";
import { rollSave } from "./save.js";
import { askScenery } from "./scenery.js";
import { actorsInPlay, actorToken, shownName } from "./scene.js";
import { mountRiddenBy } from "./npc-situation.js";
import { vehicleAboard } from "./vehicle-qualities.js";
import { animateGroundCrack } from "./table-effects.js";

/**
 * What a Skydiving, Tumble, Swim or Smash check does once it settles (module/rules/athletics.js, p110–120): a
 * skydiver lands with Table 2.12's deviation and the landing's damage; a tumbler goes the distance, or stops and may
 * sprawl and draw final attacks; a swimmer who fails by 5 slips under and holds their breath; a smashed item
 * saves against the result; and a Maneuver check failed outside a chase sends the vehicle or animal off course,
 * sprawls a runner, or strains them (p110–170). Jump's skid is in module/actions/body-checks.js.
 *
 * A failed Balance check loses the round, and a critical one sprawls and may roll a second check that falls (p108); a
 * Swim critical failure starts the swimmer drowning (p120); and a window's free Tumble gives Speed back or cuts (p327).
 *
 * Flags: a smasher's `smashBarred`, the items a critical failure keeps them from breaking (p119); a tumbler's
 * `tumbling`, the feet their Tumble carries them this round (p111).
 */

const SMASH_BARRED_FLAG = "smashBarred";

/** A Tumble's movement left this round (p111): {feet, round, combat}. */
const TUMBLING_FLAG = "tumbling";
const SCENERY = "scenery";

/** A Smash choice that digs out a buried character, followed by their UUID (p342). */
const BURIED_CHOICE = "buried:";

/* -------------------------------------------- */
/*  Skydiving (p110–111)                         */
/* -------------------------------------------- */

/**
 * The dive and deviation dice given up, from the card's Table 2.12 picks.
 * @param {object} state
 * @returns {{dive: string, dropped: number, chosen: boolean}}
 */
function divePicks(state) {
	const picks = cardReading(state, "skydiving")?.picks ?? [];
	const dive = picks.find((pick) => pick.group === "dive")?.row ?? "standard";
	const dropped = picks.find((pick) => pick.row === "dropDeviationDie")?.count ?? 0;
	return { dive, dropped, chosen: picks.some((pick) => pick.row === "chooseDirection") };
}

/** The height jumped from, which matters only for stress, which a critical success avoids. */
async function askSkydive(message, state, tier) {
	if (tier === "criticalSuccess") return { feet: 0 };
	const feet = await askNumber({
		title: t("spycraft.skydive.heightTitle"), label: t("spycraft.skydive.height"), hint: t("spycraft.skydive.heightHint"), value: 1000, min: 0
	});
	return feet === null ? null : { feet };
}

/** Land (p111): the deviation rolled, the landing's damage and stress, and sprawled after a bad one. */
async function applySkydive(message, state, tier, { feet }) {
	const actor = patientOf(state);
	if (!actor) return;
	const outcome = cardOutcome(state);
	const landing = skydiveLanding(tier, { result: outcome.result, dc: state.dc ?? 0, feet });
	const { dive, dropped, chosen } = divePicks(state);
	const rolls = [];
	const lines = [];
	if (landing.deviation === 0) lines.push(t("spycraft.skydive.onTarget", { name: actor.name }));
	else {
		const roll = await new Roll(`${skydiveDeviationDice(dive, dropped)}d20`).evaluate();
		rolls.push(roll);
		const distance = Math.floor(roll.total * landing.deviation);
		const direction = chosen ? null : (await new Roll("1d8").evaluate());
		if (direction) rolls.push(direction);
		lines.push(t(chosen ? "spycraft.skydive.deviatesChosen" : "spycraft.skydive.deviates", { name: actor.name, feet: distance, direction: direction?.total ?? "" }));
	}
	await harmTracks(actor, {
		...(landing.subdual ? { subdual: landing.subdual } : {}),
		...(landing.lethal ? { lethal: landing.lethal } : {}),
		...(landing.stress ? { stress: landing.stress } : {})
	}, t("spycraft.skydive.reason"), rolls);
	lines.push(t(landing.lethal ? "spycraft.skydive.badLanding" : "spycraft.skydive.landed", { name: actor.name, stress: landing.stress }));
	if (landing.sprawled) {
		await addStatus(actor, "sprawled");
		lines.push(t("spycraft.skydive.sprawled", { name: actor.name }));
	}
	await postResult(actor, t("spycraft.skydive.title", { name: actor.name }), lines, rolls);
}

/* -------------------------------------------- */
/*  Tumble (p111)                                */
/* -------------------------------------------- */

/**
 * The enemies beside a character's token on the viewed scene.
 * @param {Actor} actor
 * @returns {TokenDocument[]}
 */
function adjacentEnemies(actor) {
	const own = actorToken(actor);
	if (!own) return [];
	return own.parent.tokens.filter((token) => token !== own && token.actor && !token.hidden
		&& opposedSides(token.disposition, own.disposition) && tokensAdjacent(own, token));
}

/**
 * Go the distance, or stop, sprawl and draw final attacks (p111). A success in a started fight leaves the tumbler
 * `tumbling`: that many feet this round that pass through occupied squares and beside enemies without stopping
 * (module/actions/exertion.js moveLimit), and that the Tumble's half action pays for. A failure loses the Dex bonus to
 * Defense until the tumbler's next Initiative Count starts (the tumbleFailed status, expireTumble).
 */
async function applyTumble(message, state, tier) {
	const actor = patientOf(state);
	if (!actor) return;
	// Equilibrium Mastery tumbles at the full Speed (p196).
	const result = tumbleOutcome(tier, actor.system.speed ?? 30, { full: Boolean(actor.system.featEffects?.tumbleFull) });
	const lines = [];
	const combat = combatantOf(actor)?.combat;
	const fighting = Boolean(combat?.started);
	if (result.feet !== null) {
		lines.push(t("spycraft.tumble.through", { name: actor.name, feet: result.feet }));
		if (fighting && result.feet > 0) await actor.setFlag(SYSTEM_ID, TUMBLING_FLAG, { feet: result.feet, round: combat.round, combat: combat.id });
	} else {
		lines.push(t("spycraft.tumble.stopped", { name: actor.name }));
		await addStatuses(actor, ["tumbleFailed"], { flags: { round: fighting ? combat.round : 0 } });
	}
	if (result.sprawled) {
		await addStatus(actor, "sprawled");
		lines.push(t("spycraft.tumble.sprawled", { name: actor.name }));
	}
	if (result.finalAttacks) {
		const enemies = adjacentEnemies(actor);
		lines.push(enemies.length ? t("spycraft.tumble.finalAttacks", { names: enemies.map((token) => token.name).join(", ") })
			: t("spycraft.tumble.finalAttacksAny"));
	}
	await postResult(actor, t("spycraft.tumble.title", { name: actor.name }), lines);
}

/* -------------------------------------------- */
/*  Swim (p119)                                  */
/* -------------------------------------------- */

/**
 * The feet a character has left of a Tumble this round (p111), from their `tumbling` flag.
 * @param {Actor|null} actor
 * @param {Combat|null} [combat]
 * @returns {number}
 */
export function tumbleFeetLeft(actor, combat = combatantOf(actor)?.combat ?? null) {
	if (!actor || !combat?.started) return 0;
	return tumbleLeft(actor.getFlag(SYSTEM_ID, TUMBLING_FLAG), { combat: combat.id, round: combat.round });
}

/**
 * Use up some of a Tumble's feet (p111), and let the flag go once none are left.
 * @param {Actor} actor
 * @param {number} feet
 */
export async function spendTumble(actor, feet) {
	const record = actor.getFlag(SYSTEM_ID, TUMBLING_FLAG);
	if (!record) return;
	const left = Math.max(0, (Number(record.feet) || 0) - Math.max(0, feet));
	if (left > 0) await actor.setFlag(SYSTEM_ID, TUMBLING_FLAG, { ...record, feet: left });
	else await actor.unsetFlag(SYSTEM_ID, TUMBLING_FLAG);
}

/**
 * A failed Tumble's lost Dex bonus ends as the tumbler's next Initiative Count starts (p111): one marked in an earlier
 * round goes, and so does a Tumble's leftover movement.
 * @param {Actor} actor Whose count it is.
 * @param {number} round
 */
export async function expireTumble(actor, round) {
	if (!actor?.isOwner) return;
	const stale = actor.effects.filter((effect) => effect.statuses.has("tumbleFailed") && (effect.getFlag(SYSTEM_ID, "round") ?? 0) < round);
	if (stale.length) await actor.deleteEmbeddedDocuments("ActiveEffect", stale.map((effect) => effect.id));
	const record = actor.getFlag(SYSTEM_ID, TUMBLING_FLAG);
	if (record && record.round < round) await actor.unsetFlag(SYSTEM_ID, TUMBLING_FLAG);
}

/* -------------------------------------------- */
/*  Balance (p108)                               */
/* -------------------------------------------- */

/**
 * After a critical failure, whether the character could fall 10 ft. or more, which calls for a second Balance check
 * (p108).
 */
async function askBalance(message, state, tier) {
	if (!balanceFailure(tier)?.secondCheck || state.balanceFall) return { drop: false };
	const where = await chooseOption({
		title: t("spycraft.balance.dropTitle", { name: state.apply.patient?.name ?? "" }), label: t("spycraft.balance.drop", { feet: BALANCE_FALL_FEET }),
		options: [{ value: "yes", label: t("spycraft.balance.dropYes") }, { value: "no", label: t("spycraft.balance.dropNo") }]
	});
	return where ? { drop: where === "yes" } : null;
}

/**
 * A failed Balance check (p108): the rest of the round goes on regaining the balance; a critical failure sprawls, and
 * over a drop of 10 ft. or more rolls the second check at the same DC. That check's card, failed, is the fall's: its
 * Apply rolls the Deviation Diagram's direction and opens the GC's Fall tool.
 */
async function applyBalance(message, state, tier, { drop }) {
	const actor = patientOf(state);
	if (!actor) return;
	const lines = [];
	const rolls = [];
	if (state.balanceFall) {
		// The second check failed: the fall, in a random direction (p108, p346).
		const direction = await new Roll("1d8").evaluate();
		rolls.push(direction);
		lines.push(t("spycraft.balance.falls", { name: actor.name, direction: direction.total }));
		await postResult(actor, t("spycraft.balance.title", { name: actor.name }), lines, rolls);
		if (game.user.isGM) {
			const { openFall } = await import("./falling.js");
			await openFall([actor]);
		}
		return;
	}
	const failure = balanceFailure(tier);
	if (!failure) return;
	const combatant = combatantOf(actor);
	if (failure.restOfRound && combatant?.combat?.started && combatant.isOwner) {
		const { combatantBudget } = await import("./combat-actions.js");
		const halves = combatantBudget(combatant).halves;
		if (combatant.system.spent < halves) await combatant.update({ "system.spent": halves });
	}
	lines.push(t("spycraft.balance.restOfRound", { name: actor.name }));
	if (failure.sprawled) {
		await addStatus(actor, "sprawled");
		lines.push(t("spycraft.balance.sprawled", { name: actor.name }));
	}
	await postResult(actor, t("spycraft.balance.title", { name: actor.name }), lines, rolls);
	if (failure.secondCheck && drop) {
		const { rollQuickCheck } = await import("./check.js");
		await rollQuickCheck(actor, {
			skill: "acrobatics", check: "balance", attribute: state.attribute ?? "dex", dc: state.dc ?? null,
			reason: t("spycraft.balance.secondReason"),
			extra: { balanceFall: { from: message.id }, apply: { kind: "balance", by: "gm", onFailure: true, patient: actorRef(actor) } }
		});
	}
}

/* -------------------------------------------- */
/*  Swim (p119–120)                              */
/* -------------------------------------------- */

/** No progress, or 5 ft. under and holding breath (p119, p349); a critical failure tangles the swimmer and drowns them (p120). */
async function applySwim(message, state) {
	const actor = patientOf(state);
	if (!actor) return;
	const lines = [t("spycraft.swim.noProgress", { name: actor.name })];
	const slip = swimSinks(cardOutcome(state), state.dc, { afloat: Boolean(actor.system.featEffects?.afloat) });
	if (slip === "sinks") await addStatus(actor, "holdingBreath");
	if (slip) lines.push(t(`spycraft.swim.${slip}`, { name: actor.name }));
	if (slip === "drowning") {
		const { startDrowning } = await import("./hazards.js");
		lines.push(...await startDrowning(actor));
	}
	await postResult(actor, t("spycraft.swim.title", { name: actor.name }), lines);
}

/* -------------------------------------------- */
/*  Smash (p118–119)                             */
/* -------------------------------------------- */

/**
 * @param {Actor} actor
 * @returns {string[]} The UUIDs of the items the character can't smash after a critical failure.
 */
const smashBarredOf = (actor) => actor.getFlag(SYSTEM_ID, SMASH_BARRED_FLAG) ?? [];

/**
 * Smash (p118): an item of the smasher's or a targeted character's whose Damage save bonus is no more than the
 * smasher's Strength score, or a piece of scenery. It has no DC.
 */
async function smashSituation(actor, { aimedAt, cardExtra }) {
	const strength = actor.system.attributes?.str?.value ?? 10;
	// Shatter Weapon names the weapon it smashes, the one the attacker just used: nothing to choose, and no touch first
	// (p189; F-163).
	const named = cardExtra?.smashItem ? fromUuidSync(cardExtra.smashItem) : null;
	if (named) {
		const bonus = saveBonusOf(named);
		if (!smashable(bonus, strength)) return refuse("spycraft.smash.tooTough", { name: actor.name, bonus, strength });
		return smashItemPart(actor, named, { touch: false });
	}
	const barred = smashBarredOf(actor);
	const owners = [actor, ...(aimedAt && aimedAt !== actor ? [aimedAt] : [])];
	const items = owners.flatMap((owner) => owner.items.filter((item) => ["gear", "weapon", "armor"].includes(item.type)
		&& item.system.condition !== "destroyed" && !barred.includes(item.uuid) && smashable(saveBonusOf(item), strength)));
	// A buried character on the scene is dug out of the rubble, or digs themselves out at −8 (p342, p118).
	const buried = actorsInPlay().filter((other) => other.statuses?.has("buried"));
	const choice = await chooseOption({
		title: t("spycraft.smash.title"), label: t("spycraft.smash.target"), hint: t("spycraft.smash.hint", { strength }),
		options: [{ value: SCENERY, label: t("spycraft.smash.scenery") },
			...buried.map((other) => ({
				value: `${BURIED_CHOICE}${other.uuid}`,
				label: other === actor ? t("spycraft.smash.freeSelf", { penalty: BURIED.freeSelf }) : t("spycraft.smash.digOut", { name: shownName(other) })
			})),
			...items.map((item) => ({ value: item.uuid, label: item.parent === actor ? item.name : `${item.name} (${item.parent.name})` }))]
	});
	if (!choice) return false;
	if (choice.startsWith(BURIED_CHOICE)) {
		const other = fromUuidSync(choice.slice(BURIED_CHOICE.length));
		if (!other) return refuse("spycraft.check.gone");
		const name = shownName(other);
		return {
			...(other === actor ? { modifier: BURIED.freeSelf } : {}),
			reason: t(other === actor ? "spycraft.smash.reasonFreeSelf" : "spycraft.smash.reasonDigOut", { name }),
			state: { apply: { kind: "smash", by: "gm", noDc: true, item: null, buried: other.uuid, patient: actorRef(actor) } }
		};
	}
	// Scenery's Damage save bonus comes from Table 4.8 (p226), and as for an item, only one no higher than the smasher's
	// Strength can be smashed (p118).
	if (choice === SCENERY) {
		const scenery = await askScenery({ title: t("spycraft.smash.sceneryTitle"), hint: t("spycraft.smash.sceneryHint", { strength }) });
		if (!scenery) return false;
		if (!smashable(scenery.bonus, strength)) return refuse("spycraft.smash.tooTough", { name: actor.name, bonus: scenery.bonus, strength });
		return {
			reason: t("spycraft.smash.reason", { target: scenery.label }),
			state: { apply: { kind: "smash", by: "owner", noDc: true, item: null, scenery: { bonus: scenery.bonus, label: scenery.label, size: scenery.size }, patient: actorRef(actor) } }
		};
	}
	const item = fromUuidSync(choice);
	if (!item) return refuse("spycraft.check.gone");
	return smashItemPart(actor, item);
}

/**
 * A Smash check's part for an item: its reason and what its Apply smashes.
 * @param {Actor} actor The smasher.
 * @param {Item} item
 * @param {{touch?: boolean}} [options] Whether another's item needs a touch attack first (Grasp, p103).
 * @returns {Promise<object|false>}
 */
async function smashItemPart(actor, item, { touch = true } = {}) {
	// Grasp: another's item needs a touch attack first, whose time adds to the check's (p103; M117).
	const touched = touch && item.parent !== actor;
	if (touched && !(await graspTouch(actor, item))) return false;
	return {
		reason: [t("spycraft.smash.reason", { target: item.name }), ...(touched ? [t("spycraft.itemDefense.touchTime")] : [])].join(" "),
		state: { apply: { kind: "smash", by: item.isOwner ? "owner" : "gm", noDc: true, item: item.uuid, patient: actorRef(actor) } }
	};
}

/**
 * Smashed scenery's Damage save (p118, p226): its Table 4.8 bonus against the result's DC. Failing breaks a thing of
 * Medium Size or smaller, or punches a hole through a 5-ft. piece; a bigger thing takes more failed saves to break.
 * @param {{bonus: number, label: string, size: string|null}} scenery
 * @param {number} dc
 * @param {boolean} autoFail A critical success breaks it with no save.
 * @param {Roll[]} rolls
 * @param {Actor} smasher Beside whom the ground cracks when it breaks (M162).
 * @returns {Promise<string[]>}
 */
async function scenerySave(scenery, dc, autoFail, rolls, smasher) {
	if (autoFail) {
		animateGroundCrack(smasher);
		return [t("spycraft.smash.sceneryBreaks")];
	}
	const save = await new Roll(`1d20 + ${Math.trunc(scenery.bonus) || 0}`).evaluate();
	rolls.push(save);
	const lines = [t("spycraft.smash.save", { target: scenery.label, dc, result: save.total })];
	if (save.total >= dc) return [...lines, t("spycraft.smash.holds", { target: scenery.label })];
	const point = breakingPoint(scenery.size ?? "");
	// A thing of Medium Size or smaller breaks; a bigger one takes more failed saves, but a hole is punched (p118).
	animateGroundCrack(smasher);
	return [...lines, t(point > 1 ? "spycraft.smash.sceneryBig" : "spycraft.smash.sceneryBroken", { target: scenery.label, saves: point })];
}

/** The item saves against the result, or the smasher hurts themselves (p118–119). */
async function applySmash(message, state, tier) {
	const actor = patientOf(state);
	if (!actor) return;
	const outcome = smashOutcome(tier, cardOutcome(state).result);
	const item = state.apply.item ? await fromUuid(state.apply.item) : null;
	const name = item?.name ?? t("spycraft.smash.scenery");
	const rolls = [];
	const lines = [];
	if (outcome.harm) {
		await harmTracks(actor, outcome.harm, t("spycraft.smash.reasonHurt"), rolls);
		lines.push(t(outcome.barred ? "spycraft.smash.cantBreak" : "spycraft.smash.unaffected", { name: actor.name, target: name }));
		if (outcome.barred && item) await actor.setFlag(SYSTEM_ID, SMASH_BARRED_FLAG, [...new Set([...smashBarredOf(actor), item.uuid])]);
	} else if (state.apply.buried) {
		// The rubble saves against the result like scenery; failing, the buried character is free (p118, p342).
		const buried = fromUuidSync(state.apply.buried);
		const dc = damageSaveDc(outcome.damage);
		const who = buried ? shownName(buried) : "";
		let freed = outcome.autoFail;
		if (!freed) {
			// The rubble's Damage save bonus from Table 4.8 (p226).
			const rubble = await askScenery({ title: t("spycraft.smash.rubbleTitle"), hint: t("spycraft.smash.rubbleHint", { dc }), material: "stone", measure: "thickness:foot1" });
			if (!rubble) return;
			const save = await new Roll(`1d20 + ${rubble.bonus}`).evaluate();
			rolls.push(save);
			freed = save.total < dc;
			lines.push(t("spycraft.smash.save", { target: t("spycraft.smash.rubble"), dc, result: save.total }));
		}
		if (freed && buried?.statuses?.has("buried")) await removeStatuses(buried, ["buried"]);
		lines.push(t(freed ? "spycraft.smash.dugOut" : "spycraft.smash.rubbleHolds", { name: who }));
		// Clearing the square's ton of loose debris instead, by hand or with a shovel (p219).
		const heavy = actor.system.loadout?.carrying?.capacity?.heavy ?? 0;
		const hands = rubbleMinutes(heavy);
		if (!freed && hands) lines.push(t("spycraft.smash.rubbleClearing", { name: actor.name, hands, shovel: rubbleMinutes(heavy, { shovel: true }) }));
	} else {
		const dc = damageSaveDc(outcome.damage);
		const scenery = state.apply.scenery ?? null;
		if (!item && scenery) lines.push(...await scenerySave(scenery, dc, outcome.autoFail, rolls, actor));
		else if (!item) {
			lines.push(t(outcome.autoFail ? "spycraft.smash.sceneryBreaks" : "spycraft.smash.scenerySaves", { dc }));
			if (outcome.autoFail) animateGroundCrack(actor);
		}
		else {
			// Its owner may take half the damage with Mother Hen, and the item saves against the rest (p199; M92).
			const save = await damageCarriedItem(item, outcome.damage, { autoFail: outcome.autoFail });
			if (save.roll) {
				rolls.push(save.roll);
				lines.push(t("spycraft.smash.save", { target: name, dc: save.dc, result: save.total }));
			}
			if (save.failed) {
				// Broken or destroyed per the Damage save rules, and useless either way until repaired (p118, p226).
				await item.update(failedSaveUpdate(item));
				lines.push(t("spycraft.smash.broken", { target: name }));
			} else lines.push(t("spycraft.smash.holds", { target: name }));
		}
	}
	await postResult(actor, t("spycraft.smash.cardTitle", { name: actor.name }), lines, rolls);
}

/* -------------------------------------------- */
/*  Maneuver checks outside chases               */
/* -------------------------------------------- */

/**
 * The vehicle or animal a Maneuver check controls: the vehicle the character is aboard, or the animal whose rider
 * they are.
 * @param {Actor} actor
 * @param {"vehicle"|"foot"|"animal"|"crewed"} kind
 * @returns {Actor|null}
 */
function mountOf(actor, kind) {
	if (kind === "foot") return null;
	if (kind === "animal") return mountRiddenBy(actor);
	return vehicleAboard(actor)?.vehicle ?? null;
}

/**
 * A Maneuver check's situation: what failing it does, once it settles. A chase's checks and a spin-out's or crash's
 * keep their own outcome (module/actions/conflict.js, module/actions/vehicles.js).
 * @param {string} key
 */
function maneuverSituation(key) {
	const kind = MANEUVER_CHECKS[key];
	return async (actor, { cardExtra }) => {
		if (cardExtra && Object.keys(cardExtra).length) return null;
		const mount = mountOf(actor, kind);
		return { state: { apply: { kind: "maneuver", by: "owner", onFailure: true, patient: actorRef(actor), maneuver: kind, mount: mount?.uuid ?? null } } };
	};
}

/** Off course, spun, sprawled or strained (p110, p117, p127–128, p169–170). */
async function applyManeuver(message, state, tier) {
	const actor = patientOf(state);
	if (!actor) return;
	const kind = state.apply.maneuver;
	const mishap = maneuverMishap(kind, tier, { dc: state.dc, errorDice: state.errorDice ?? 0 });
	if (!mishap) return;
	const mount = state.apply.mount ? fromUuidSync(state.apply.mount) : null;
	const what = mount?.name ?? t(`spycraft.maneuverMishap.kinds.${kind}`);
	const rolls = [];
	const lines = [];
	if (mishap.sprawled) {
		await addStatus(actor, "sprawled");
		lines.push(t("spycraft.maneuverMishap.sprawled", { name: actor.name }));
	}
	if (mishap.straight) lines.push(t("spycraft.maneuverMishap.straight", { what }));
	if (mishap.deviates) {
		const roll = await new Roll("1d8").evaluate();
		rolls.push(roll);
		lines.push(t(maneuverSpins(roll.total) ? "spycraft.maneuverMishap.spins" : "spycraft.maneuverMishap.deviates", { what, direction: roll.total }));
	}
	if (mishap.strain !== null) {
		if (kind === "foot") {
			const dc = damageSaveDc(mishap.strain);
			lines.push(t("spycraft.maneuverMishap.footSave", { name: actor.name, dc }));
			await rollSave(actor, "fortitude", { dc, reason: t("spycraft.maneuverMishap.reason"), consequence: { type: "strain", harm: mishap.harm } });
		} else if (mount) {
			lines.push(t("spycraft.maneuverMishap.strained", { what, damage: mishap.strain }));
			await postDamageCard(null, {
				target: mount.uuid, targetName: mount.name, weapon: t("spycraft.maneuverMishap.reason"), formula: String(mishap.strain),
				hits: [{ total: mishap.strain, boosted: true }], types: ["collision"]
			}, []);
		} else lines.push(t("spycraft.maneuverMishap.strainedUnknown", { what, damage: mishap.strain, dc: damageSaveDc(mishap.strain) }));
	}
	await postResult(actor, t("spycraft.maneuverMishap.title", { name: actor.name }), lines, rolls);
}

/* -------------------------------------------- */
/*  Table 5.3's surfaces (p327)                  */
/* -------------------------------------------- */

/**
 * A window's free Tumble check (p327; module/actions/exertion.js rollSurfaces): a success through a small window gives
 * back 5 ft. of the round's movement; a failure through a closed one deals 1d2 lethal.
 */
async function applyWindow(message, state, tier) {
	const actor = patientOf(state);
	if (!actor) return;
	const { surface, refund = 0, harm = null } = state.apply;
	const name = t(`spycraft.mapReading.surfaces.${surface}`);
	const lines = [];
	const rolls = [];
	if (succeeded(tier)) {
		const combatant = combatantOf(actor);
		if (refund && combatant?.combat?.started && combatant.isOwner) {
			await combatant.update({ "system.travelled": Math.max(0, combatant.system.travelled - refund) });
		}
		lines.push(t(refund ? "spycraft.surfaceRolls.windowQuick" : "spycraft.surfaceRolls.windowSafe", { name: actor.name, surface: name, feet: refund }));
	} else if (harm) {
		await harmTracks(actor, harm, name, rolls);
		lines.push(t("spycraft.surfaceRolls.windowCut", { name: actor.name, surface: name }));
	} else lines.push(t("spycraft.surfaceRolls.windowSlow", { name: actor.name, surface: name }));
	await postResult(actor, t("spycraft.surfaceRolls.title", { name: actor.name }), lines, rolls);
}

/** A failed Reflex save against razor wire: its 1d6 lethal (p327). */
async function resolveSurfaceHarm(actor, consequence, { lines, rolls }) {
	await harmTracks(actor, consequence.harm ?? {}, consequence.reason ?? "", rolls);
	lines.push(t("spycraft.surfaceRolls.wireCut", { name: actor.name }));
}

/** A failed Fortitude save against a foot Maneuver's strain (p117). */
async function resolveStrain(actor, consequence, { lines, rolls }) {
	await harmTracks(actor, consequence.harm ?? {}, t("spycraft.maneuverMishap.reason"), rolls);
	lines.push(t("spycraft.maneuverMishap.hurt", { name: actor.name }));
}

/** Called during init. */
export function registerBodyOutcomes() {
	for (const key of Object.keys(MANEUVER_CHECKS)) registerCheckSituation(key, maneuverSituation(key));
	registerResult("maneuver", { label: "spycraft.maneuverMishap.apply", run: applyManeuver });
	registerSaveConsequence("strain", resolveStrain);
	registerSaveConsequence("surfaceHarm", resolveSurfaceHarm);
	registerResult("window", { label: "spycraft.surfaceRolls.apply", run: applyWindow });
	// Skydiving's landing, from the card's Table 2.12 picks; Tumble's distance or where it ends; Swim's lack of
	// progress, sinking on a failure by 5 or more.
	registerCheckSituation("acrobatics.skydiving", applyOnly("skydive"));
	registerCheckSituation("acrobatics.tumble", applyOnly("tumble"));
	registerCheckSituation("athletics.swim", applyOnly("swim", { onFailure: true }));
	// Balance's lost round, a critical failure's sprawl and second check, and that check's fall (p108).
	registerCheckSituation("acrobatics.balance", applyOnly("balance", { onFailure: true }));
	registerResult("balance", { label: "spycraft.balance.apply", ask: askBalance, run: applyBalance });
	registerCheckSituation("athletics.smash", smashSituation);
	registerResult("skydive", { label: "spycraft.skydive.apply", ask: askSkydive, run: applySkydive });
	registerResult("tumble", { label: "spycraft.tumble.apply", run: applyTumble });
	registerResult("swim", { label: "spycraft.swim.apply", run: applySwim });
	registerResult("smash", { label: "spycraft.smash.apply", run: applySmash });
}
