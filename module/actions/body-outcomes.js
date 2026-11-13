import { postDamageCard } from "../chat/damage-card.js";
import { t } from "../i18n.js";
import {
	MANEUVER_CHECKS,
	maneuverMishap,
	maneuverSpins,
	skydiveDeviationDice,
	skydiveLanding,
	smashOutcome,
	smashable,
	swimSinks,
	tumbleOutcome
} from "../rules/athletics.js";
import { cardOutcome } from "../rules/check-card.js";
import { opposedSides } from "../rules/combat.js";
import { damageSaveDc } from "../rules/damage.js";
import { cardReading } from "../rules/dc-tables.js";
import { SYSTEM_ID } from "../system-id.js";
import { askNumber, chooseOption, registerCheckSituation } from "./check.js";
import { actorRef, applyOnly, harmTracks, patientOf, postResult, refuse, registerResult } from "./check-results.js";
import { addStatus, removeStatuses } from "./conditions.js";
import { BURIED } from "../rules/condition-play.js";
import { registerSaveConsequence } from "./damage.js";
import { tokensAdjacent } from "./grapple.js";
import { damageCarriedItem } from "./item-damage.js";
import { failedSaveUpdate, saveBonusOf } from "./repair.js";
import { rollSave } from "./save.js";
import { actorsInPlay, actorToken, shownName } from "./scene.js";
import { vehicleAboard } from "./vehicle-qualities.js";

/**
 * What a Skydiving, Tumble, Swim or Smash check does once it settles (module/rules/athletics.js, p110–120): a
 * skydiver lands with Table 2.12's deviation and the landing's damage; a tumbler goes the distance, or stops and may
 * sprawl and draw final attacks; a swimmer who fails by 5 slips under and holds their breath; a smashed item
 * saves against the result; and a Maneuver check failed outside a chase sends the vehicle or animal off course,
 * sprawls a runner, or strains them (p110–170). Jump's skid is in module/actions/body-checks.js.
 *
 * Flag: a smasher's `smashBarred`, the items a critical failure keeps them from breaking (p119).
 */

const SMASH_BARRED_FLAG = "smashBarred";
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

/** Go the distance, or stop, sprawl and draw final attacks (p111). */
async function applyTumble(message, state, tier) {
	const actor = patientOf(state);
	if (!actor) return;
	// Equilibrium Mastery tumbles at the full Speed (p196).
	const result = tumbleOutcome(tier, actor.system.speed ?? 30, { full: Boolean(actor.system.featEffects?.tumbleFull) });
	const lines = [];
	if (result.feet !== null) lines.push(t("spycraft.tumble.through", { name: actor.name, feet: result.feet }));
	else lines.push(t("spycraft.tumble.stopped", { name: actor.name }));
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

/** No progress, or 5 ft. under and holding breath (p119, p349). */
async function applySwim(message, state) {
	const actor = patientOf(state);
	if (!actor) return;
	const lines = [t("spycraft.swim.noProgress", { name: actor.name })];
	const slip = swimSinks(cardOutcome(state), state.dc, { afloat: Boolean(actor.system.featEffects?.afloat) });
	if (slip === "sinks") await addStatus(actor, "holdingBreath");
	if (slip) lines.push(t(`spycraft.swim.${slip}`, { name: actor.name }));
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
async function smashSituation(actor, { aimedAt }) {
	const strength = actor.system.attributes?.str?.value ?? 10;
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
	const item = choice === SCENERY ? null : fromUuidSync(choice);
	if (choice !== SCENERY && !item) return refuse("spycraft.check.gone");
	return {
		reason: t("spycraft.smash.reason", { target: item?.name ?? t("spycraft.smash.scenery") }),
		state: { apply: { kind: "smash", by: !item || item.isOwner ? "owner" : "gm", noDc: true, item: item?.uuid ?? null, patient: actorRef(actor) } }
	};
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
			const bonus = await askNumber({ title: t("spycraft.smash.rubbleTitle"), label: t("spycraft.smash.rubbleBonus"), hint: t("spycraft.smash.rubbleHint", { dc }), value: 0 });
			if (bonus === null) return;
			const save = await new Roll(`1d20 + ${Math.trunc(bonus) || 0}`).evaluate();
			rolls.push(save);
			freed = save.total < dc;
			lines.push(t("spycraft.smash.save", { target: t("spycraft.smash.rubble"), dc, result: save.total }));
		}
		if (freed && buried?.statuses?.has("buried")) await removeStatuses(buried, ["buried"]);
		lines.push(t(freed ? "spycraft.smash.dugOut" : "spycraft.smash.rubbleHolds", { name: who }));
	} else {
		const dc = damageSaveDc(outcome.damage);
		if (!item) lines.push(t(outcome.autoFail ? "spycraft.smash.sceneryBreaks" : "spycraft.smash.scenerySaves", { dc }));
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
	if (kind === "animal") return actorsInPlay({ type: "npc" }).find((npc) => npc.system.rider && npc.system.rider === actor.id) ?? null;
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
	// Skydiving's landing, from the card's Table 2.12 picks; Tumble's distance or where it ends; Swim's lack of
	// progress, sinking on a failure by 5 or more.
	registerCheckSituation("acrobatics.skydiving", applyOnly("skydive"));
	registerCheckSituation("acrobatics.tumble", applyOnly("tumble"));
	registerCheckSituation("athletics.swim", applyOnly("swim", { onFailure: true }));
	registerCheckSituation("athletics.smash", smashSituation);
	registerResult("skydive", { label: "spycraft.skydive.apply", ask: askSkydive, run: applySkydive });
	registerResult("tumble", { label: "spycraft.tumble.apply", run: applyTumble });
	registerResult("swim", { label: "spycraft.swim.apply", run: applySwim });
	registerResult("smash", { label: "spycraft.smash.apply", run: applySmash });
}
