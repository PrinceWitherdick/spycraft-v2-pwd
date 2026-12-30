import { appendControls, flagState, postCard, renderCard } from "../chat/cards.js";
import { cardState } from "../chat/check-card.js";
import { t, unitText, warn } from "../i18n.js";
import { drainedBy } from "./drain.js";
import { askActiveGm, mayPlaceOn } from "../queries.js";
import {
	FIRE,
	FIRE_AP_BANDS,
	FIRE_AP_DEFAULT,
	fireApOf,
	FIRE_DOUSING,
	GAS_LINGER,
	SCARRING,
	SMOKE_DENSITY,
	SMOKE_INHALATION,
	WIND,
	aboveFire,
	breathSaveDc,
	burningDamage,
	circleRing,
	douse,
	fireGrows,
	fireIgnites,
	fireRoundEnd,
	gasState,
	groundZero,
	halve,
	safeHazardArgs,
	scars,
	smokeDc,
	spreadFire,
	suffocation,
	VACUUM,
	vacuumDice,
	vacuumInjuries
} from "../rules/areas.js";
import { DEPTH } from "../rules/diving.js";
import { resistanceTo, shotAmount } from "../rules/hits.js";
import { cardOutcome } from "../rules/check-card.js";
import { CONTAGION_CONDITIONS } from "../rules/inventions.js";
import { contagion, contagionIds, contagionReasons, contagionSave, contagionStep, splitLoss, toSeconds, SPREAD, spreadsBy } from "../rules/contagions.js";
import { nooseRounds } from "../rules/holds.js";
import { SYSTEM_ID } from "../system-id.js";
import { feetBetween, hurtableTokens, pickPoint, regionData, snapToZero, toSquares, tokenCenter, tokenSquares } from "./area.js";
import { damageAttribute } from "./attribute-damage.js";
import { giveRelapsingBleed } from "./bleed-relapse.js";
import { formDialog, num } from "./check.js";
import { addStatus, addStatuses, buriedAirless, hasCondition, removeStatuses } from "./conditions.js";
import { applyDamage, isCharacter, registerSaveConsequence, runSaveConsequence, targetKind } from "./damage.js";
import { flatSave, rollSave } from "./save.js";
import { onClockTick } from "./scene.js";
import { wholeNumber } from "../rules/modifiers.js";
import { THERMITE, fadesByDie, lowersFire, thermiteFade } from "../rules/weapon-quirks.js";
import { contagionKeptOut, onWornAir } from "./sealed.js";
import { windOf } from "./weather.js";
import { HAZARD_FLAG } from "./effects.js";
import { windFireSave } from "../rules/events.js";
import { damageCarriedItem } from "./item-damage.js";
import { HAZARD_AGAINST } from "../rules/known-boxes.js";
import { deepEquals, deletionUpdate, regionData as coreRegionData, regionShape } from "../foundry-compat.js";

/**
 * Harm that lasts (p335–340, p348, p351, p337): gas and smoke clouds that
 * spread and thin out, fires that burn, spread and burn down, illumination's
 * light, acid that keeps eating, characters on fire, breath held in a cloud,
 * and contagions running their course. Clouds and fires are Regions on the
 * map, lights are ambient lights, and what a character suffers is kept in the
 * actor's `hazards` flag. The active GM's client moves them on at each new
 * combat round (the combat's `_onStartRound`), or from a hazard card's "Next
 * round" outside combat; a combatant's saves against smoke and to act while
 * burning come at their own Initiative Count. Contagions follow the game
 * clock.
 */

/** Region, light and actor flag holding a hazard's state. */
const FLAG = HAZARD_FLAG;

/** Chat flag on a hazard card: the fires and actors it offers to tend. */
const CARD_FLAG = "hazardCard";

/** GM query that starts a hazard for a player. */
const HAZARD_QUERY = `${SYSTEM_ID}.hazard`;

/** Smoke's statuses by density. */
const SMOKE_STATUSES = Object.freeze({ light: "smokeLight", moderate: "smokeModerate", dense: "smokeDense" });

/** A uuid as a flag key. */
export const keyOf = (uuid) => uuid.replaceAll(".", "_");

/**
 * An actor's lasting harm.
 * @param {Actor} actor
 * @returns {{acid: object[], burning: object|null, contagions: object[], breath: {rounds: number, saves: number, noose?: string},
 *   vacuum: {dice: string, rounds: number, total: number}|null, bends: boolean}}
 *   `breath.noose`: whose Tighten the Noose chokes the character (p181; M90), or Breathtaking Hold, with `breath.pin`
 *   (p190; M110). `vacuum`: the vacuum they're in, its dice, the rounds and damage so far (p342; M115). `bends`: they
 *   came up too fast from a long, deep dive and suffer until decompressed (p351; M115, module/actions/environment.js).
 *   Each `acid` entry may hold the carried `items` it hit, `{id, name, save}`, which save at every round's start (p335;
 *   M142).
 */
export function hazardsOf(actor) {
	const stored = actor?.getFlag(SYSTEM_ID, FLAG) ?? {};
	return {
		acid: stored.acid ?? [],
		burning: stored.burning ?? null,
		contagions: stored.contagions ?? [],
		breath: stored.breath ?? { rounds: 0, saves: 0 },
		vacuum: stored.vacuum ?? null,
		bends: Boolean(stored.bends)
	};
}

/**
 * A held breath started again: no rounds or saves, and no suffocation or noose left over. The flag update merges, so
 * the keys gone are deleted outright, in the running core's spelling (deletionUpdate, inside the breath's object as the
 * world store's changes are).
 * @param {object} [kept] What stays, such as a noose still tight.
 * @returns {object}
 */
const freshBreath = (kept = {}) => ({
	rounds: 0, saves: 0, ...deletionUpdate("suffocating"), ...(kept.noose ? { noose: kept.noose } : deletionUpdate("noose")),
	// Breathtaking Hold's choke, which ends with the pin (p190; M110).
	...(kept.noose && kept.pin ? { pin: true } : deletionUpdate("pin"))
});

/**
 * Save an actor's lasting harm.
 * @param {Actor} actor
 * @param {object} hazards
 */
async function saveHazards(actor, hazards) {
	await actor.update({ [`flags.${SYSTEM_ID}.${FLAG}`]: hazards });
}

/**
 * Changes to some parts of an actor's lasting harm, by key (`acid`, `burning`, `vacuum`, `breath`), that a round
 * gathers to write once (flushHazards). Only the parts named are written, so the rest, changed meanwhile (a contagion
 * caught, a fire caught), stays as it is.
 * @typedef {Record<string, unknown>} HazardsPatch
 */

/**
 * Write a patch of an actor's lasting harm, with anything else for the same update, and empty it.
 * @param {Actor} actor
 * @param {HazardsPatch} patch Emptied.
 * @param {object} [update] More for the same update, such as their vitality.
 */
async function flushHazards(actor, patch, update = {}) {
	// The GC may have taken the vacuum off since it was read (endVacuum): it isn't put back.
	if (patch.vacuum && !actor.getFlag(SYSTEM_ID, FLAG)?.vacuum) delete patch.vacuum;
	const changes = { ...update };
	for (const [key, value] of Object.entries(patch)) {
		changes[`flags.${SYSTEM_ID}.${FLAG}.${key}`] = value;
		delete patch[key];
	}
	if (!foundry.utils.isEmpty(changes)) await actor.update(changes);
}

/**
 * Whether a character is breathing the air around them: not holding their breath, nor on an air supply, a sealed
 * suit's air or a SCUBA tank's (p234, p286).
 * @param {Actor} actor
 * @returns {boolean}
 */
const breathing = (actor) => !actor.statuses.has("holdingBreath") && !onOwnAir(actor) && !hasCondition(actor, "dead") && !breathless(actor);

/**
 * Whether a character breathes air of their own: an air supply, or a sealed suit's or SCUBA tank's (p234, p286).
 * @param {Actor} actor
 * @returns {boolean}
 */
const onOwnAir = (actor) => actor.statuses.has("airSupply") || onWornAir(actor);

/**
 * The Con a character's held breath is counted by: Wave Runner's is higher by the Chase feats held (p195).
 * @param {Actor} actor
 * @returns {number}
 */
const breathCon = (actor) => (actor.system.attributes?.con?.value ?? 10) + (actor.system.featEffects?.breathCon ?? 0);

/**
 * Thermite's round (p307, p315; M81): 1d4, and on a 4 its damage drops by 1.
 * @param {string} name What's burning, for the line.
 * @param {number} damage
 * @returns {Promise<{after: number, roll: Roll, lines: string[]}>}
 */
async function fadeThermite(name, damage) {
	const roll = await new Roll(THERMITE.die).evaluate();
	const after = thermiteFade(damage, roll.total);
	return { after, roll, lines: after < damage ? [t("spycraft.quirks.thermiteFades", { name, damage: after })] : [] };
}

/**
 * Whether a special character takes this save on a card, or a standard NPC on the spot.
 * @param {Actor} actor
 * @returns {boolean}
 */
export const onCard = (actor) => targetKind(actor) === "special";

/**
 * A save a hazard calls for, one way for everyone: a special character's on a card, whose Apply the GC settles with the
 * consequence's handler (module/actions/damage.js registerSaveConsequence); a standard NPC's rolled on the spot with
 * the same bonuses (flatSave), the same handler carrying out what the result does at once.
 * @param {Actor} actor
 * @param {string} key A key of SAVES.
 * @param {object} options
 * @param {number} options.dc
 * @param {string} [options.reason]
 * @param {string|string[]} [options.against] What the save is against, for the rules that read it (rollSave's).
 * @param {object|null} [options.consequence] What the result does: a registered type, `onSuccess` if making it does
 *   something too.
 * @param {{unnamed?: number}} [options.modifiers]
 * @param {object} [options.context] More for the handler's context on the spot, such as the hazards it changes.
 * @returns {Promise<{onCard: boolean, card: ChatMessage|null, success: boolean|null, result: number|null, roll: Roll|null,
 *   lines: string[], rolls: Roll[]}>} On a card, `card` and a null `success`; on the spot, the save's `roll`, and the
 *   handler's `lines` and `rolls`.
 */
export async function hazardSave(actor, key, { dc, reason = "", against = "", consequence = null, modifiers = {}, context = {} }) {
	if (onCard(actor)) {
		const card = await rollSave(actor, key, { dc, reason, against, consequence, modifiers });
		return { onCard: true, card, success: null, result: null, roll: null, lines: [], rolls: [] };
	}
	const save = await flatSave(actor, key, dc, modifiers.unnamed ?? 0, { against, consequence });
	const lines = [];
	const rolls = [];
	await runSaveConsequence(actor, consequence, { ...context, success: save.success, margin: Math.max(1, save.margin), result: save.result, dc, lines, rolls });
	return { onCard: false, card: null, success: save.success, result: save.result, roll: save.roll, lines, rolls };
}

/**
 * Whether a character never breathes, so never holds their breath, runs short or drowns: a construct (p449; M115).
 * @param {Actor} actor
 * @returns {boolean}
 */
const breathless = (actor) => Boolean(actor?.system?.construct);

/**
 * Hand a hazard to the active GM when this user can't place it.
 * @param {string} action
 * @param {object} args
 * @returns {Promise<boolean>} Whether it went to the GM.
 */
async function viaGm(action, args) {
	if (game.user.isGM) return false;
	await askActiveGm(HAZARD_QUERY, { action, args: { ...args, scene: args.scene?.id ?? args.scene } });
	return true;
}

/**
 * The GM's side of viaGm.
 * @param {{action: string, args: object}} data
 * @param {{user: User}} [context]
 * @returns {Promise<boolean>}
 */
async function onHazardQuery({ action, args }, { user } = {}) {
	const scene = game.scenes.get(args?.scene);
	// Only someone with a token on the scene, and only the fields each hazard takes, held to sense (M149).
	if (!mayPlaceOn(user, scene)) return false;
	const run = { gas: startGas, fire: startFire, light: startLight }[action];
	const clean = safeHazardArgs(action, args);
	if (!run || !clean) return false;
	await run({ ...clean, scene });
	return true;
}

/**
 * Post a hazard card: what happened, and buttons for the GM to tend fires,
 * burning characters and acid.
 * @param {string} title
 * @param {string[]} lines
 * @param {object} [tend]
 * @param {Roll[]} [rolls]
 */
async function postHazardCard(title, lines, tend = {}, rolls = []) {
	if (!lines.length) return;
	const content = await renderCard("round-summary", { title, lines });
	await postCard(null, content, { mode: "gm", rolls, flags: { [CARD_FLAG]: { scene: canvas.scene?.id ?? null, ...tend } } });
}

/* -------------------------------------------- */
/*  Starting hazards                             */
/* -------------------------------------------- */

/**
 * Release gas or smoke (p348): its density, whether breathing it harms, the
 * wind, and the contagion it carries.
 * @param {object} input
 * @param {Scene} input.scene
 * @param {string} input.name
 * @param {{x: number, y: number}} input.point In pixels, Ground Zero's middle.
 * @param {number} input.increment Squares.
 * @param {boolean} input.smoke
 * @param {string|null} input.contagion An id, "any" to choose one, or null.
 * @param {{x: number, y: number}|null} [input.aimed] Where a deviated shot was aimed, for its trail.
 * @returns {Promise<void>}
 */
export async function startGas({ scene, name, point, increment, smoke, contagion: carried, aimed = null }) {
	if (!point) return;
	if (await viaGm("gas", { scene, name, point, increment, smoke, contagion: carried, aimed })) return;
	const form = await formDialog("hazard-gas", {
		name,
		smoke,
		choose: carried === "any",
		densityOptions: Object.keys(SMOKE_DENSITY).map((value) => ({ value, label: t(`spycraft.area.density.${value}`) })),
		windOptions: Object.keys(WIND).map((value) => ({ value, label: t(`spycraft.area.wind.${value}`) })),
		contagionOptions: contagionIds().map((value) => ({ value, label: contagionName(value) }))
	}, t("spycraft.area.gasTitle", { name }), { label: t("spycraft.area.release"), icon: "fa-solid fa-smog", okIcon: "fa-solid fa-smog", width: 440 });
	if (!form) return;
	const linger = await new Roll(GAS_LINGER).evaluate();
	const hazard = {
		kind: "gas",
		name,
		round: 0,
		increment,
		wind: form.wind in WIND ? form.wind : "none",
		linger: linger.total,
		smoke: smoke ? (form.density in SMOKE_DENSITY ? form.density : "moderate") : "",
		inhale: Boolean(form.inhale),
		contagion: carried === "any" ? (contagion(form.contagion) ? form.contagion : null) : carried,
		exposed: [],
		inhaled: {}
	};
	const [region] = await scene.createEmbeddedDocuments("Region", [
		coreRegionData(regionData({ scene, name, kind: "gas", center: point, radius: increment / 2, flags: { [FLAG]: hazard }, aimed }))
	]);
	const lines = [t("spycraft.area.released", { name, minutes: linger.total })];
	if (region) lines.push(...(await breatheGas(region, { first: true })));
	await postHazardCard(name, lines, {}, [linger]);
}

/**
 * Start a fire in some squares (p339), with the Damage save bonus of what's
 * around it, which its spread is saved against.
 * @param {object} input
 * @param {Scene} input.scene
 * @param {string} input.name
 * @param {{x: number, y: number}[]} input.squares
 * @param {number} input.damage
 * @param {string} [input.lasting=""] A fire that lasts in its own way: thermite's or white phosphorus' (p307, p315; M81).
 * @returns {Promise<void>}
 */
export async function startFire({ scene, name, squares, damage, lasting = "" }) {
	if (!squares?.length || damage <= 0) return;
	if (await viaGm("fire", { scene, name, squares, damage, lasting })) return;
	const form = await formDialog("hazard-fire", {
		name, damage,
		// Table 5.7's AP by temperature (p339; M115), burning gasoline's 12 unless the GC picks another.
		apOptions: FIRE_AP_BANDS.map((band, index) => ({ value: band.ap, label: t(`spycraft.area.fireAp.${index}`, { ap: band.ap }) })), ap: FIRE_AP_DEFAULT
	}, t("spycraft.area.fireTitle", { name }), {
		label: t("spycraft.area.ignite"), icon: "fa-solid fa-fire", okIcon: "fa-solid fa-fire", width: 400
	});
	if (!form) return;
	const hazard = {
		kind: "fire", name, damage: Math.min(FIRE.max, Math.max(1, Math.trunc(num(form.damage)) || damage)),
		saveBonus: Math.trunc(num(form.saveBonus)), squares, totals: {}, ap: fireApOf(form.ap), ...(lasting ? { lasting } : {})
	};
	await scene.createEmbeddedDocuments("Region", [coreRegionData({ ...fireRegion(scene, name, squares), flags: { [SYSTEM_ID]: { [FLAG]: hazard } } })]);
	await postHazardCard(name, [t("spycraft.area.fireStarted", { name, damage: hazard.damage })]);
}

/**
 * Region data for a fire's squares.
 * @param {Scene} scene
 * @param {string} name
 * @param {{x: number, y: number}[]} squares
 * @returns {object}
 */
function fireRegion(scene, name, squares) {
	const size = scene.grid.size;
	const base = regionData({ scene, name, kind: "fire", center: { x: 0, y: 0 }, radius: 0.5 });
	return { ...base, shapes: squares.map(({ x, y }) => ({ type: "rectangle", x: x * size, y: y * size, width: size, height: size })) };
}

/**
 * Light the sky with an illumination round (p323): day within its radius
 * for as many rounds as its burn.
 * @param {object} input
 * @param {Scene} input.scene
 * @param {string} input.name
 * @param {{x: number, y: number}|null} input.point
 * @param {number|null} input.feet Its radius.
 * @param {string} [input.burn] Dice for the burn, when no rounds are given.
 * @param {number} [input.rounds]
 * @returns {Promise<void>}
 */
export async function startLight({ scene, name, point, feet, burn = "", rounds = 0 }) {
	if (!point) return;
	if (await viaGm("light", { scene, name, point, feet, burn, rounds })) return;
	let burning = Math.trunc(rounds);
	const rolls = [];
	if (!burning && burn && Roll.validate(burn)) {
		const roll = await new Roll(burn).evaluate();
		rolls.push(roll);
		burning = roll.total;
	}
	burning = Math.max(1, burning);
	const radius = feet ?? 100;
	await scene.createEmbeddedDocuments("AmbientLight", [{
		x: Math.round(point.x), y: Math.round(point.y), walls: false,
		config: { bright: radius, dim: radius, color: "#fff4d6", alpha: 0.3 },
		flags: { [SYSTEM_ID]: { [FLAG]: { kind: "light", name, rounds: burning } } }
	}]);
	await postHazardCard(name, [t("spycraft.area.lit", { name, feet: radius, rounds: burning })], {}, rolls);
}

/* -------------------------------------------- */
/*  What a hit leaves                            */
/* -------------------------------------------- */

/**
 * What a hit leaves on a character (p335, p339): acid that keeps eating, and
 * fire of 10 or more that sets them alight unless they make a Reflex save.
 * Called once the hit has been applied.
 *
 * The acid itself persists, at its damage after the Reflex save; DR meets it
 * again each round (p336). A hit resisted entirely, as blockbuster's save for
 * half does (p408), leaves none. Catching fire turns on the fire damage dealt
 * in the square, whatever this character's armor or save stops (p339).
 * @param {Actor} actor
 * @param {import("./damage.js").Hit} hit
 * @param {boolean} landed applyDamage's result.
 * @returns {Promise<{acid?: string, burning?: true}>} What it started, for the hit's undo (module/actions/hit-undo.js
 *   noteLingering): the lingering acid's id, and whether it set them alight.
 */
export async function afterHit(actor, hit, landed) {
	const started = {};
	const kind = targetKind(actor);
	if (kind !== "special" && kind !== "standard") return started;
	const acid = hit.amounts.reduce((sum, raw) => sum + shotAmount(raw, hit.half), 0);
	if (landed && acid > 0 && hit.types?.includes("acid")) {
		const hazards = hazardsOf(actor);
		// The carried items the attacker's dice had the acid hit save at the start of each round it lingers (p335; M142).
		const items = (hit.acidItems ?? []).map(({ id, name, save }) => ({ id, name, save: Math.trunc(Number(save)) || 0 }));
		const id = foundry.utils.randomID();
		hazards.acid.push({ id, damage: acid, total: acid, ap: hit.ap ?? null, reason: hit.reason ?? "", ...(items.length ? { items } : {}) });
		await saveHazards(actor, hazards);
		started.acid = id;
		if (acid >= SCARRING.threshold) await injurySave(actor, "acid", SCARRING);
	}
	const fire = hit.amounts.reduce((sum, raw) => sum + wholeNumber(raw), 0);
	if (hit.types?.includes("fire") && fireIgnites(fire) && !actor.statuses.has("burning")) {
		await catchFire(actor, burnOf({ damage: fire, reason: hit.reason, lasting: hit.lasting, ap: hit.ap }));
		if (actor.statuses.has("burning")) started.burning = true;
	}
	return started;
}

/**
 * The carried items acid hit make their Damage saves against it (p335; M142), each failure counted on the item as any
 * Damage save's is (p226). An item gone from the character is passed over.
 * @param {Actor} actor
 * @param {{id: string, name: string, save: number}[]} items
 * @param {number} damage The acid's damage now.
 * @returns {Promise<string[]>} A line for each.
 */
async function acidOnItems(actor, items, damage) {
	const lines = [];
	const updates = [];
	for (const { id, name, save } of items) {
		const item = actor.items.get(id);
		if (!item || item.system.condition === "destroyed") continue;
		const result = await damageCarriedItem(item, damage, { types: ["acid"], bonus: save });
		if (result.spared) {
			lines.push(t("spycraft.ownGear.itemSpared", { name }));
			continue;
		}
		if (result.failures) updates.push({ _id: id, "system.failedSaves": (item.system.failedSaves ?? 0) + result.failures });
		lines.push(t(result.failures ? "spycraft.area.acidItemFails" : "spycraft.area.acidItemHolds", { name, result: result.total, dc: result.dc }));
	}
	if (updates.length && actor.isOwner) await actor.updateEmbeddedDocuments("Item", updates);
	return lines;
}

/**
 * @typedef {object} Burn What sets a character alight, as their `burning` keeps it and the ignite consequence carries it.
 * @property {number} damage
 * @property {string} reason
 * @property {string} [lasting] Thermite's or white phosphorus' fire, which lasts in its own way (M81).
 * @property {number} [ap] The AP of the fire that set them alight, which they burn with (Table 5.7, p339; M115).
 */

/**
 * A Burn with only the parts that are set.
 * @param {{damage: number, reason?: string, lasting?: string, ap?: number|null}} burn
 * @returns {Burn}
 */
const burnOf = ({ damage, reason, lasting, ap }) => ({
	damage, reason: reason ?? "", ...(lasting ? { lasting } : {}), ...(Number.isFinite(ap) ? { ap } : {})
});

/**
 * The Reflex save against catching fire (p339).
 * @param {Actor} actor
 * @param {Burn} burn
 * @returns {Promise<string[]>} Lines for the report.
 */
async function catchFire(actor, burn) {
	const { damage } = burn;
	// Catching fire is a save against fire, which Rough Living reads (p45; M151).
	const save = await hazardSave(actor, "reflex", {
		dc: damage, reason: t("spycraft.area.catchReason", { damage }), against: HAZARD_AGAINST.fire, consequence: { type: "ignite", ...burn }
	});
	if (save.onCard) return [t("spycraft.area.catchRolled", { name: actor.name })];
	return save.success ? [t("spycraft.area.catchSaved", { name: actor.name, result: save.result, dc: damage })] : save.lines;
}

/**
 * The failed save's consequence: the character is on fire.
 * @param {Actor} actor
 * @param {Burn & {type: "ignite"}} consequence
 * @param {{lines: string[]}} context
 */
async function igniteSave(actor, consequence, { lines }) {
	await setBurning(actor, burnOf(consequence));
	lines.push(t("spycraft.area.catches", { name: actor.name, damage: consequence.damage }));
}

/**
 * Set a character on fire.
 * @param {Actor} actor
 * @param {Burn} burn
 */
async function setBurning(actor, burn) {
	// Only the burning is written: a round may be gathering the rest (characterRound).
	await flushHazards(actor, { burning: { ...burn, total: hazardsOf(actor).burning?.total ?? 0 } });
	await addStatus(actor, "burning");
}

/**
 * A Fortitude save against a permanent attribute point from harm that builds up (p336, p339, p342): a special
 * character's, on a card.
 * @param {Actor} actor
 * @param {string} type The damage type.
 * @param {{dc: number, attribute: string, loss: number}} injury
 */
async function injurySave(actor, type, injury) {
	if (!onCard(actor)) return;
	await rollSave(actor, "fortitude", {
		dc: injury.dc,
		reason: t("spycraft.area.scarReason", { type: t(`spycraft.damageTypes.${type}`) }),
		consequence: { type: "attribute", attribute: injury.attribute, amount: injury.loss, permanent: true }
	});
}

/**
 * Expose a character to a contagion (p337): a first dose starts its primary
 * onset; another dose of one already running makes its saves harder.
 * @param {Actor} actor
 * @param {string} id
 * @param {string} [reason=""]
 * @returns {Promise<string>} A line for the report, or "".
 */
export async function exposeTo(actor, id, reason = "", delivery = "", { doom = "" } = {}) {
	const entry = contagion(id);
	if (!entry || !actor.system.saves || actor.system.construct) return "";
	// An Impending Doom's contagion (p57; M139) is a record of its own, already in its secondary phase: its save comes
	// at the end of each mission the Subplot is active in, never on the clock, and nothing cures it while it's open.
	if (doom) {
		const hazards = hazardsOf(actor);
		if (hazards.contagions.some((other) => other.doom === doom)) return "";
		hazards.contagions.push({
			id: foundry.utils.randomID(), contagion: id, doses: 1, stage: "secondary", saves: 0, pending: null, reason, delivery,
			due: null, doom, held: {}
		});
		await saveHazards(actor, hazards);
		return t("spycraft.subplot.doom.exposed", { name: actor.name, contagion: contagionName(id) });
	}
	// A sealed suit that holds, marked against contagion, keeps it out unless it's swallowed or in a wound (p286).
	if (contagionKeptOut(actor, delivery)) return t("spycraft.sealed.keptOut", { name: actor.name, contagion: contagionName(id) });
	const hazards = hazardsOf(actor);
	const running = hazards.contagions.find((other) => other.contagion === id && !other.doom);
	if (running) {
		running.doses += 1;
	} else {
		const onset = await new Roll(entry.primary.onset.formula).evaluate();
		hazards.contagions.push({
			// How it reached them, which decides how it spreads if it's contagious (p337).
			id: foundry.utils.randomID(), contagion: id, doses: 1, stage: "primary", saves: 0, pending: null, reason, delivery,
			due: game.time.worldTime + toSeconds(onset.total, entry.primary.onset.unit)
		});
	}
	await saveHazards(actor, hazards);
	return t("spycraft.area.exposedTo", { name: actor.name, contagion: contagionName(id) });
}

/**
 * Pass contagious diseases between two characters who touch, as in a grapple
 * or an unarmed hit (p337), each way. Only the ones spread by touch pass.
 * @param {Actor|null} a
 * @param {Actor|null} b
 * @returns {Promise<string[]>} Lines for a card.
 */
export async function spreadByTouch(a, b) {
	const lines = [];
	for (const [from, to] of [[a, b], [b, a]]) {
		if (!from || !to || from === to || !to.isOwner) continue;
		for (const record of hazardsOf(from).contagions.filter((entry) => spreadsBy(entry) === "touch")) {
			if (hazardsOf(to).contagions.some((entry) => entry.contagion === record.contagion)) continue;
			const line = await exposeTo(to, record.contagion, t("spycraft.area.caughtFrom", { name: from.name }), record.delivery ?? "");
			if (line) lines.push(line);
		}
	}
	return lines;
}

/**
 * A round of contagious diseases carried through the air (p337): each
 * character who breathes within 100 ft. of a carrier counts a round, and one
 * who reaches 10 in a row is exposed. Moving away starts the count again.
 * @param {Scene} scene
 * @returns {Promise<string[]>}
 */
async function airborneSpread(scene) {
	const lines = [];
	const tokens = hurtableTokens(scene).filter((token) => token.actor && targetKind(token.actor) !== "item");
	for (const carrier of tokens) {
		const hazards = hazardsOf(carrier.actor);
		const airborne = hazards.contagions.filter((record) => spreadsBy(record) === "air");
		if (!airborne.length || !carrier.actor.isOwner) continue;
		const from = tokenCenter(carrier);
		const near = tokens.filter((other) => other.actor !== carrier.actor && breathing(other.actor)
			&& feetBetween(scene, from, tokenCenter(other)) <= SPREAD.feet + 1e-6);
		let changed = false;
		for (const record of airborne) {
			const counts = {};
			for (const other of near) {
				if (hazardsOf(other.actor).contagions.some((entry) => entry.contagion === record.contagion)) continue;
				const key = keyOf(other.actor.uuid);
				const rounds = (record.near?.[key] ?? 0) + 1;
				if (rounds < SPREAD.rounds) {
					counts[key] = rounds;
					continue;
				}
				const line = other.actor.isOwner
					? await exposeTo(other.actor, record.contagion, t("spycraft.area.caughtFrom", { name: carrier.name }), "inhalation") : "";
				if (line) lines.push(line);
			}
			// Only a change in who's near is written.
			if (deepEquals(record.near ?? {}, counts)) continue;
			record.near = counts;
			changed = true;
		}
		if (changed) await saveHazards(carrier.actor, hazards);
	}
	return lines;
}

/**
 * A contagion's name.
 * @param {string} id
 * @returns {string}
 */
export function contagionName(id) {
	const entry = contagion(id);
	if (!entry) return String(id);
	// An invented contagion keeps the name its inventor gave it (Table 2.41).
	if (entry.name) return entry.name;
	const name = t(`spycraft.area.contagions.${entry.key}`);
	// A disease, and Nature's Fury's poison gas (M144), has no grade to name.
	return ["disease", "nature"].includes(entry.group) ? name : t("spycraft.area.contagionGrade", { name, grade: t(`spycraft.area.contagionGroups.${entry.group}`) });
}

/* -------------------------------------------- */
/*  Contagions over time                         */
/* -------------------------------------------- */

/**
 * Roll a held contagion's save, noting on its entry the card it waits on. The caller writes the hazards.
 * @param {Actor} actor
 * @param {object} hazards The actor's hazards, which a save rolled on the spot moves the contagion on in.
 * @param {object} entry The contagion's entry in them.
 * @param {{stage: string, reason: string}} options
 * @returns {Promise<string[]>} Lines for a card, when rolled on the spot.
 */
async function saveAgainstContagion(actor, hazards, entry, { stage, reason }) {
	const save = contagionSave(contagion(entry.contagion), stage, entry.doses, entry.dcShift ?? 0);
	const result = await hazardSave(actor, "fortitude", {
		// Disease or poison, its delivery and phase, which protective gear and shots read (p285–287; M115).
		dc: save.dc, reason, modifiers: { unnamed: save.modifier }, against: contagionReasons(entry),
		consequence: { type: "contagion", id: entry.id, onSuccess: true }, context: { hazards }
	});
	if (result.onCard) entry.pending = result.card?.id ?? null;
	return result.lines;
}

/**
 * The line that a save shrugged a contagion off, with the save's total against its DC where they're known (F-182).
 * @param {Actor} actor
 * @param {string} contagion Its name.
 * @param {{result?: number|null, dc?: number|null}} save
 * @returns {string}
 */
function curedLine(actor, contagion, { result = null, dc = null } = {}) {
	const known = Number.isFinite(result) && Number.isFinite(dc);
	return t(known ? "spycraft.area.curedSaved" : "spycraft.area.cured", { name: actor.name, contagion, result, dc });
}

/**
 * Roll the saves contagions call for once their onset has passed.
 * @param {{inPlay: () => Actor[]}} tick
 */
async function tickContagions({ inPlay }) {
	const now = game.time.worldTime;
	for (const actor of inPlay().filter((entry) => hazardsOf(entry).contagions.length)) {
		const hazards = hazardsOf(actor);
		let changed = false;
		const lines = [];
		for (const entry of [...hazards.contagions]) {
			const table = contagion(entry.contagion);
			// An Impending Doom's contagion never comes due on the clock (p57; M139).
			if (!table || entry.doom) continue;
			// A save a boost turned into a success never gets an "Apply"; it's shrugged off here.
			if (entry.pending) {
				const state = cardState(game.messages.get(entry.pending));
				if (!state) entry.pending = null;
				else if (cardOutcome(state).success === true && !state.save?.applied) {
					hazards.contagions = hazards.contagions.filter((other) => other.id !== entry.id);
					lines.push(curedLine(actor, contagionName(entry.contagion), { result: cardOutcome(state).result, dc: state.dc }));
					changed = true;
				}
				continue;
			}
			if (entry.due > now) continue;
			const reason = t("spycraft.area.contagionReason", { contagion: contagionName(entry.contagion), stage: t(`spycraft.area.stages.${entry.stage}`) });
			lines.push(...await saveAgainstContagion(actor, hazards, entry, { stage: entry.stage, reason }));
			changed = true;
		}
		if (changed) await saveHazards(actor, hazards);
		await postHazardCard(t("spycraft.area.contagionTitle"), lines);
	}
}

/**
 * Roll the saves some characters' contagions call for now, without waiting for the clock: a poison whose onset is
 * instant (Black Palm's, p190; M74, module/actions/strikes.js).
 * @param {Actor[]} actors
 */
export async function settleContagions(actors) {
	await tickContagions({ inPlay: () => actors.filter(Boolean) });
}

/**
 * Move a contagion on after its save (p337), in the hazards given.
 * @param {Actor} actor
 * @param {object} hazards Changed in place.
 * @param {object} entry
 * @param {boolean} saved
 * @param {{result?: number|null, dc?: number|null}} [save] The save's total and DC, for the line that it's shrugged off.
 * @returns {Promise<string[]>}
 */
async function stepContagion(actor, hazards, entry, saved, save = {}) {
	const table = contagion(entry.contagion);
	const name = contagionName(entry.contagion);
	// An Impending Doom's contagion (p57; M139): a save holds it off for the mission, a failure brings its secondary
	// effect, and either way it stays, with what it did held against recovery until the Subplot ends.
	if (entry.doom) {
		entry.saves += 1;
		entry.pending = null;
		if (saved) return [t("spycraft.subplot.doom.heldOff", { name: actor.name, contagion: name })];
		entry.held ??= {};
		return [
			t("spycraft.area.contagionStrikes", { name: actor.name, contagion: name, effect: table.secondary.text }),
			...(await contagionEffect(actor, table.secondary.effect, name, entry.held))
		];
	}
	const step = contagionStep(entry.stage, saved);
	if (step.cured) {
		hazards.contagions = hazards.contagions.filter((other) => other.id !== entry.id);
		return [curedLine(actor, name, save)];
	}
	const lines = [t("spycraft.area.contagionStrikes", { name: actor.name, contagion: name, effect: table[step.effect].text })];
	lines.push(...(await contagionEffect(actor, table[step.effect].effect, name)));
	const onset = await new Roll(table[step.next].onset.formula).evaluate();
	Object.assign(entry, {
		stage: step.next, saves: entry.saves + 1, pending: null,
		due: game.time.worldTime + toSeconds(onset.total, table[step.next].onset.unit)
	});
	return lines;
}

/**
 * What a contagion's phase does (Table 4.70): attribute damage, part of it
 * permanent, with as much stress (p337); a timed condition; or lethal damage.
 * @param {Actor} actor
 * @param {import("../rules/contagions.js").ContagionEffect} effect
 * @param {string} reason
 * @param {Record<string, {temporary?: number, permanent?: number}>|null} [tally] Attribute damage dealt is added here, by
 *   attribute and part: what an Impending Doom's contagion holds against recovery (M139).
 * @returns {Promise<string[]>}
 */
export async function contagionEffect(actor, effect, reason, tally = null) {
	const lines = [];
	let lost = 0;
	for (const loss of effect.attributes) {
		const amount = (await new Roll(loss.amount).evaluate()).total;
		const split = splitLoss(amount, loss.permanent);
		if (split.temporary) lines.push(...(await damageAttribute(actor, { attribute: loss.attribute, amount: split.temporary })));
		if (split.permanent) lines.push(...(await damageAttribute(actor, { attribute: loss.attribute, amount: split.permanent, permanent: true })));
		if (tally) {
			const held = (tally[loss.attribute] ??= { temporary: 0, permanent: 0 });
			held.temporary = (held.temporary ?? 0) + split.temporary;
			held.permanent = (held.permanent ?? 0) + split.permanent;
		}
		lost += amount;
	}
	if (lost) await applyDamage(actor, { amounts: [lost], types: ["stress"], ignoreDr: true, reason });
	// An invented contagion may bring several conditions, some lasting until they're lost as usual (Table 2.41).
	for (const condition of [effect.condition, ...(effect.conditions ?? [])].filter(Boolean)) {
		if (!condition.duration) {
			// Each drain takes a level, even from a character drained already (p342).
			// A contagion's bleeding may begin again once it's stopped (Table 2.41 **, p155): its status says where it came
			// from, for module/actions/bleed-relapse.js. Only an invented contagion brings one (CONTAGION_CONDITIONS).
			if (CONTAGION_CONDITIONS[condition.id]?.relapse) await giveRelapsingBleed(actor, reason);
			else if (!(await drainedBy(actor, condition.id))) await addStatus(actor, condition.id);
			lines.push(t(`spycraft.conditions.${condition.id}`));
			continue;
		}
		const count = (await new Roll(condition.duration).evaluate()).total;
		const rounds = Math.max(1, Math.round(toSeconds(count, condition.unit) / toSeconds(1, "round")));
		await addStatus(actor, condition.id, { rounds });
		lines.push(t("spycraft.area.conditionFor", { condition: t(`spycraft.conditions.${condition.id}`), time: unitText(count, condition.unit) }));
	}
	if (effect.lethal) await applyDamage(actor, { amounts: [(await new Roll(effect.lethal).evaluate()).total], types: ["lethal"], ignoreDr: true, reason });
	return lines;
}

/**
 * A contagion's save, settled by the GM from its card or rolled on the spot: success shrugs it off, failure brings the
 * phase's effect.
 * @param {Actor} actor
 * @param {{id: string}} consequence
 * @param {import("./damage.js").SaveContext & {hazards?: object}} context `hazards`: the caller's, changed in place
 *   for it to write (tickContagions); otherwise they're read and written here.
 */
async function resolveContagion(actor, consequence, { success, result = null, dc = null, lines, hazards: held = null }) {
	const hazards = held ?? hazardsOf(actor);
	const entry = hazards.contagions.find((other) => other.id === consequence.id);
	if (!entry) return;
	lines.push(...(await stepContagion(actor, hazards, entry, success, { result, dc })));
	if (!held) await saveHazards(actor, hazards);
}

/* -------------------------------------------- */
/*  An Impending Doom's contagion (p57; M139)    */
/* -------------------------------------------- */

/**
 * Whether a contagion record is an Impending Doom's whose Subplot is still open, so nothing cures or treats it.
 * @param {{doom?: string}} entry
 * @returns {boolean}
 */
const doomLocked = (entry) => Boolean(entry?.doom) && Boolean(fromUuidSync(entry.doom)?.system?.doomHolds);

/**
 * The contagion record an Impending Doom holds on its agent.
 * @param {Actor} actor
 * @param {string} uuid The Subplot's.
 * @returns {object|null}
 */
export const doomRecord = (actor, uuid) => hazardsOf(actor).contagions.find((entry) => entry.doom === uuid) ?? null;

/**
 * The attribute damage open Impending Dooms' contagions hold against recovery on a character (p57; M139), by attribute
 * and part: the end of a mission and Surgery heal no lower.
 * @param {Actor} actor
 * @returns {Record<string, {temporary: number, permanent: number}>}
 */
export function doomHeldDamage(actor) {
	const held = {};
	for (const entry of hazardsOf(actor).contagions) {
		if (!doomLocked(entry)) continue;
		for (const [attribute, parts] of Object.entries(entry.held ?? {})) {
			const sum = (held[attribute] ??= { temporary: 0, permanent: 0 });
			sum.temporary += parts.temporary ?? 0;
			sum.permanent += parts.permanent ?? 0;
		}
	}
	return held;
}

/**
 * Roll an Impending Doom's contagion save (p57): Fortitude against its secondary phase's DC. Its card's Apply, or the
 * roll on the spot, moves the record on (stepContagion).
 * @param {Actor} actor
 * @param {string} uuid The Subplot's.
 * @returns {Promise<string[]>} Lines for a card, when rolled on the spot.
 */
export async function rollDoomSave(actor, uuid) {
	const hazards = hazardsOf(actor);
	const entry = hazards.contagions.find((other) => other.doom === uuid);
	if (!entry || !contagion(entry.contagion)) return [];
	const reason = t("spycraft.subplot.doom.saveReason", { contagion: contagionName(entry.contagion) });
	const lines = await saveAgainstContagion(actor, hazards, entry, { stage: "secondary", reason });
	await saveHazards(actor, hazards);
	return lines;
}

/**
 * The Impending Doom ends, and its contagion with it (p57; M139): the record goes, and its effects may recover.
 * @param {Actor} actor
 * @param {string} uuid The Subplot's.
 * @returns {Promise<string>} A line for a card, or "" when there was none.
 */
export async function releaseDoom(actor, uuid) {
	const hazards = hazardsOf(actor);
	const entry = hazards.contagions.find((other) => other.doom === uuid);
	if (!entry) return "";
	hazards.contagions = hazards.contagions.filter((other) => other !== entry);
	await saveHazards(actor, hazards);
	return t("spycraft.subplot.doom.released", { name: actor.name, contagion: contagionName(entry.contagion) });
}

/**
 * A character's running contagions, with the save DC each calls for now.
 * @param {Actor} actor
 * @returns {{id: string, contagion: string, name: string, dc: number, unit: string, staved: number, barred: boolean}[]}
 */
export function runningContagions(actor) {
	return hazardsOf(actor).contagions.flatMap((entry) => {
		const table = contagion(entry.contagion);
		// Nothing treats an open Impending Doom's contagion (p57; M139, Q3).
		if (!table || doomLocked(entry)) return [];
		return [{
			id: entry.id, contagion: entry.contagion, name: contagionName(entry.contagion),
			dc: contagionSave(table, entry.stage, entry.doses, entry.dcShift ?? 0).dc, unit: table[entry.stage].onset.unit,
			staved: entry.staved ?? 0, barred: Boolean(entry.barred)
		}];
	});
}

/**
 * What a Stabilize or Treatment check does to a contagion (p144–145): hold
 * its onset, lower its DC, cure it, run its onset out, or spread it to the
 * healer and bar more checks against it. The caller must be able to update
 * the patient (and the healer, to expose them).
 * @param {Actor} actor The patient.
 * @param {string} id The running contagion's id.
 * @param {ReturnType<typeof import("../rules/medicine.js").contagionEffect>} effect
 * @param {Actor|null} healer
 * @returns {Promise<string[]>} Lines for a report.
 */
export async function treatContagion(actor, id, effect, healer) {
	const hazards = hazardsOf(actor);
	const entry = hazards.contagions.find((other) => other.id === id);
	if (!entry) return [];
	const name = contagionName(entry.contagion);
	if (doomLocked(entry)) return [t("spycraft.subplot.doom.noTreatment", { name: actor.name, contagion: name })];
	const now = game.time.worldTime;
	const lines = [];
	if (effect.cured) {
		hazards.contagions = hazards.contagions.filter((other) => other.id !== id);
		lines.push(t("spycraft.area.cured", { name: actor.name, contagion: name }));
	}
	if (effect.hold) {
		entry.due = Math.max(entry.due, now) + toSeconds(effect.hold.count, effect.hold.unit);
		lines.push(t("spycraft.medicine.held", { contagion: name, time: unitText(effect.hold.count, effect.hold.unit) }));
	}
	if (effect.staved) entry.staved = (entry.staved ?? 0) + 1;
	if (effect.dcShift) {
		entry.dcShift = (entry.dcShift ?? 0) + effect.dcShift;
		lines.push(t("spycraft.medicine.dcLowered", { contagion: name, dc: contagionSave(contagion(entry.contagion), entry.stage, entry.doses, entry.dcShift).dc }));
	}
	if (effect.runOut) {
		entry.due = now;
		lines.push(t("spycraft.medicine.runOut", { contagion: name }));
	}
	if (effect.barred) entry.barred = true;
	await saveHazards(actor, hazards);
	if (effect.exposed && healer) {
		const line = await exposeTo(healer, entry.contagion, t("spycraft.area.caughtFrom", { name: actor.name }), entry.delivery ?? "");
		if (line) lines.push(line);
	}
	// The onset ran out, so the patient's save is called for now rather than at the clock's next tick.
	if (effect.runOut) await tickContagions({ inPlay: () => [actor] });
	return lines;
}

/* -------------------------------------------- */
/*  A round passes                               */
/* -------------------------------------------- */

/**
 * A scene's hazards of one kind.
 * @param {Scene} scene
 * @param {string} kind
 * @returns {RegionDocument[]}
 */
const regionsOf = (scene, kind) => scene.regions.filter((region) => region.getFlag(SYSTEM_ID, FLAG)?.kind === kind);

/**
 * The hazards still on a scene, fires, gas clouds and lights alike, for the fight's wrap-up card (M156).
 * @param {Scene|null|undefined} scene
 * @returns {{name: string, kind: string}[]}
 */
export function hazardsOnScene(scene) {
	if (!scene?.regions) return [];
	return scene.regions.map((region) => ({ region, hazard: region.getFlag(SYSTEM_ID, FLAG) }))
		.filter(({ hazard }) => hazard?.kind)
		.map(({ region, hazard }) => ({ name: hazard.name || region.name, kind: hazard.kind }));
}

/**
 * The squares a fire burns in, as a set of "x,y".
 * @param {object} fire
 * @returns {Set<string>}
 */
const fireSquares = (fire) => new Set(fire.squares.map(({ x, y }) => `${x},${y}`));

/**
 * Whether a token stands inside a gas cloud now.
 * @param {TokenDocument} token
 * @param {RegionDocument} region
 * @returns {boolean}
 */
function inCloud(token, region) {
	const gas = region.getFlag(SYSTEM_ID, FLAG);
	const shape = regionShape(region);
	if (!gas || !shape) return false;
	const increments = gasState({ round: gas.round, wind: gas.wind, linger: gas.linger }).increments;
	const zero = groundZero(toSquares(region.parent, shape), gas.increment);
	return tokenSquares(token).some((square) => circleRing(square, zero) < increments);
}

/**
 * What a cloud does to those in it: smoke's statuses, smoke inhalation, and a
 * contagion's exposure for those breathing it (p337, p351, p353).
 * @param {RegionDocument} region
 * @param {{first?: boolean}} [options] The round it's released: no inhalation saves yet.
 * @returns {Promise<string[]>}
 */
async function breatheGas(region, { first = false, atCount = () => false } = {}) {
	const gas = foundry.utils.deepClone(region.getFlag(SYSTEM_ID, FLAG));
	const lines = [];
	for (const token of hurtableTokens(region.parent)) {
		const actor = token.actor;
		if (!inCloud(token, region) || targetKind(actor) === "item") continue;
		// Each round's smoke statuses were set as the round ended (gasRoundEnds); a new cloud sets its own.
		if (gas.smoke && first) await followSmoke(token);
		if (!breathing(actor)) continue;
		if (gas.contagion && !gas.exposed.includes(actor.uuid)) {
			gas.exposed.push(actor.uuid);
			const line = await exposeTo(actor, gas.contagion, gas.name, "inhalation");
			if (line) lines.push(line);
		}
		// A combatant saves against the smoke as their Initiative Count starts instead (hazardsAtCount).
		if (gas.smoke && gas.inhale && !first && !atCount(token)) lines.push(...(await inhaleSmoke(actor, gas)));
	}
	// A cloud no one new breathed is left as it is.
	if (!deepEquals(gas, region.getFlag(SYSTEM_ID, FLAG))) await region.setFlag(SYSTEM_ID, FLAG, gas);
	return lines;
}

/**
 * Smoke inhalation (p351): a Fortitude save at DC 15 + 1 per earlier save, or
 * 1d4 lethal damage and no chance to act this round. Once a round for each
 * character.
 * @param {Actor} actor
 * @param {object} gas Changed in place.
 * @returns {Promise<string[]>}
 */
async function inhaleSmoke(actor, gas) {
	const key = keyOf(actor.uuid);
	gas.breathed ??= {};
	if (gas.breathed[key] === gas.round) return [];
	gas.breathed[key] = gas.round;
	const previous = gas.inhaled[key] ?? 0;
	gas.inhaled[key] = previous + 1;
	return (await hazardSave(actor, "fortitude", { dc: smokeDc(previous), reason: t("spycraft.area.smokeReason"), consequence: { type: "smoke" } })).lines;
}

/**
 * Failing the save against smoke: 1d4 lethal damage and no action this round (p351).
 * @param {Actor} actor
 */
async function chokeOnSmoke(actor) {
	const roll = await new Roll(SMOKE_INHALATION.damage).evaluate();
	await applyDamage(actor, { amounts: [roll.total], types: ["lethal"], ignoreDr: true, reason: t("spycraft.area.smokeReason") });
	await addStatus(actor, "dazed", { rounds: 1 });
}

/**
 * Holding one's breath (p351): 2 × Con rounds free, then a Fortitude save each
 * round at DC 10 + 1 per earlier save; failing, the character breathes.
 * @param {Actor} actor
 * @param {HazardsPatch} patch The round's, which the breath goes in (characterRound writes it).
 * @returns {Promise<string[]>}
 */
async function holdBreath(actor, patch) {
	const breath = hazardsOf(actor).breath;
	if (!actor.statuses.has("holdingBreath") || breathless(actor)) {
		if (breath.rounds) patch.breath = freshBreath();
		return [];
	}
	const held = { ...breath, rounds: breath.rounds + 1 };
	const dc = breathSaveDc({
		rounds: held.rounds, con: breathCon(actor), previous: held.saves,
		// A diving animal's minutes of held breath (p449), and Aquatic Training's rounds more (p208).
		minutes: actor.system.senses?.breath ?? 0, extra: actor.system.featEffects?.breathRounds ?? 0
	});
	if (dc !== null) held.saves += 1;
	patch.breath = held;
	if (dc === null) return [];
	// Failed on the spot, the character suffocates at once, the breath written with it (resolveBreath).
	// Held underwater, it's an underwater danger, which Rough Living reads (p45, p351; M151).
	const against = actor.statuses.has("underwater") ? HAZARD_AGAINST.underwater : "";
	return (await hazardSave(actor, "fortitude", { dc, reason: t("spycraft.area.breathReason"), against, consequence: { type: "breath" }, context: { patch } })).lines;
}

/**
 * The end of a round for the map's fires (p339): each makes its Damage save,
 * burning down or spreading and growing.
 * @param {Scene} scene
 * @param {Roll[]} rolls
 * @param {RoundWrites} writes Where the fires' changes go.
 * @returns {Promise<string[]>}
 */
async function fireRoundEnds(scene, rolls, writes) {
	const lines = [];
	for (const region of regionsOf(scene, "fire")) {
		const fire = foundry.utils.deepClone(region.getFlag(SYSTEM_ID, FLAG));
		// Thermite neither burns down nor spreads: 1d4, and on a 4 its damage drops by 1 (p307, p315; M81).
		if (fadesByDie(fire.lasting)) {
			const fade = await fadeThermite(fire.name, fire.damage);
			rolls.push(fade.roll);
			lines.push(...fade.lines);
			fire.damage = fade.after;
			if (fire.damage <= 0) {
				writes.Region.delete.push(region.id);
				lines.push(t("spycraft.area.fireOut", { name: fire.name }));
			} else writes.Region.update.push({ _id: region.id, [`flags.${SYSTEM_ID}.${FLAG}`]: fire });
			continue;
		}
		// The wind's penalty with saves against a fire spreading (Table 7.3, p404; M144).
		const wind = windFireSave(windOf(scene));
		const save = await new Roll(`1d20 + ${fire.saveBonus ?? 0}${wind ? ` - ${-wind}` : ""}`).evaluate();
		rolls.push(save);
		const outcome = fireRoundEnd({ damage: fire.damage, result: save.total });
		fire.damage = outcome.damage;
		if (outcome.spread) {
			const directions = [];
			for (let index = 0; index < outcome.spread; index++) directions.push((await new Roll("1d8").evaluate()).total);
			const grow = await new Roll(FIRE.grow).evaluate();
			rolls.push(grow);
			fire.squares = [...fire.squares, ...spreadFire(fire.squares, directions)];
			fire.damage = fireGrows(fire.damage, grow.total);
			lines.push(t("spycraft.area.fireSpreads", { name: fire.name, squares: outcome.spread, damage: fire.damage }));
		} else if (outcome.burnsDown) {
			lines.push(t("spycraft.area.fireDies", { name: fire.name, damage: fire.damage }));
		}
		if (fire.damage <= 0) {
			writes.Region.delete.push(region.id);
			lines.push(t("spycraft.area.fireOut", { name: fire.name }));
			continue;
		}
		writes.Region.update.push({ _id: region.id, ...coreRegionData({ shapes: fireRegion(scene, fire.name, fire.squares).shapes }), [`flags.${SYSTEM_ID}.${FLAG}`]: fire });
	}
	return lines;
}

/**
 * The end of a round for the map's clouds (p348): each spreads or thins out. Smoke's statuses follow once the clouds
 * are written (advanceHazards).
 * @param {Scene} scene
 * @param {RoundWrites} writes Where the clouds' changes go.
 * @returns {string[]}
 */
function gasRoundEnds(scene, writes) {
	const lines = [];
	for (const region of regionsOf(scene, "gas")) {
		const gas = region.getFlag(SYSTEM_ID, FLAG);
		const round = gas.round + 1;
		const state = gasState({ round, wind: gas.wind, linger: gas.linger });
		if (state.phase === "gone") {
			writes.Region.delete.push(region.id);
			lines.push(t("spycraft.area.gasGone", { name: gas.name }));
			continue;
		}
		const radius = (state.increments - 0.5) * gas.increment * scene.grid.size;
		// Read from the stored data, as v14 holds it, and written back for the running core.
		const stored = regionShape({ shapes: region._source.shapes, flags: region._source.flags });
		const shape = { ...foundry.utils.deepClone(stored), radius: Math.max(scene.grid.size / 2, radius) };
		writes.Region.update.push({ _id: region.id, ...coreRegionData({ shapes: [shape] }), [`flags.${SYSTEM_ID}.${FLAG}.round`]: round });
	}
	return lines;
}

/**
 * The end of a round's changes to a scene's hazards, by embedded document type, written together (writeRoundEnds).
 * @typedef {Record<"Region"|"AmbientLight", {update: object[], delete: string[]}>} RoundWrites
 */

/** @returns {RoundWrites} */
const roundWrites = () => ({ Region: { update: [], delete: [] }, AmbientLight: { update: [], delete: [] } });

/**
 * Write the end of a round's changes: one update and one deletion for each type of document.
 * @param {Scene} scene
 * @param {RoundWrites} writes
 */
async function writeRoundEnds(scene, writes) {
	// Each document type's writes are their own; within one, the updates go before the deletions.
	await Promise.all(Object.entries(writes).map(async ([type, { update, delete: gone }]) => {
		if (update.length) await scene.updateEmbeddedDocuments(type, update);
		if (gone.length) await scene.deleteEmbeddedDocuments(type, gone);
	}));
}

/**
 * @param {Scene} scene
 * @returns {RegionDocument[]} Its smoke clouds.
 */
const smokeClouds = (scene) => regionsOf(scene, "gas").filter((region) => region.getFlag(SYSTEM_ID, FLAG).smoke);

/**
 * Give a token the status of the densest smoke it stands in, and take off the
 * others, so overlapping clouds don't add up (p353).
 * @param {TokenDocument} token
 * @param {RegionDocument[]} [smoke] The scene's smoke clouds, if already found.
 */
async function followSmoke(token, smoke = smokeClouds(token.parent)) {
	const actor = token.actor;
	const clouds = targetKind(actor) === "item" ? [] : smoke.filter((region) => inCloud(token, region));
	const densest = Object.keys(SMOKE_DENSITY).findLast((density) => clouds.some((region) => region.getFlag(SYSTEM_ID, FLAG).smoke === density));
	const drop = Object.entries(SMOKE_STATUSES).filter(([density]) => density !== densest).map(([, id]) => id)
		.filter((id) => actor.statuses.has(id));
	if (drop.length) await removeStatuses(actor, drop);
	if (densest) await addStatus(actor, SMOKE_STATUSES[densest]);
}

/**
 * The end of a round for illumination: another round of its burn gone.
 * @param {Scene} scene
 * @param {RoundWrites} writes Where the lights' changes go.
 * @returns {string[]}
 */
function lightRoundEnds(scene, writes) {
	const lines = [];
	for (const light of scene.lights.filter((document) => document.getFlag(SYSTEM_ID, FLAG)?.kind === "light")) {
		const state = light.getFlag(SYSTEM_ID, FLAG);
		if (state.rounds <= 1) {
			writes.AmbientLight.delete.push(light.id);
			lines.push(t("spycraft.area.lightOut", { name: state.name }));
		} else writes.AmbientLight.update.push({ _id: light.id, [`flags.${SYSTEM_ID}.${FLAG}.rounds`]: state.rounds - 1 });
	}
	return lines;
}

/**
 * The start of a round for one character (p336, p339): acid eats again after
 * halving, fire burns them where they stand or on their body, and breath
 * held runs short. A combatant's Will save to act while burning waits for
 * their Initiative Count (hazardsAtCount).
 * @param {TokenDocument} token
 * @param {RegionDocument[]} fires
 * @param {{atCount?: boolean}} [options]
 * @returns {Promise<{lines: string[], tend: boolean}>}
 */
async function characterRound(token, fires, { atCount = false } = {}) {
	const actor = token.actor;
	const lines = [];
	if (hasCondition(actor, "dead")) return { lines, tend: false };
	const hazards = hazardsOf(actor);
	// The round's changes to acid, burning, the vacuum and the breath, written once at the end; untouched characters
	// aren't written at all.
	const patch = {};
	const acidic = hazards.acid.length > 0;
	// Acid halves at the end of the round, then deals what's left at the start of the next (p336).
	for (const entry of hazards.acid) entry.damage = halve(entry.damage);
	hazards.acid = hazards.acid.filter((entry) => entry.damage > 0);
	for (const entry of hazards.acid) {
		await applyDamage(actor, { amounts: [entry.damage], types: ["acid"], ap: entry.ap, reason: entry.reason || t("spycraft.damageTypes.acid") });
		const before = entry.total;
		entry.total += entry.damage;
		if (scars(before, entry.total)) await injurySave(actor, "acid", SCARRING);
		lines.push(t("spycraft.area.acidEats", { name: actor.name, damage: entry.damage }));
		if (entry.items?.length) lines.push(...(await acidOnItems(actor, entry.items, entry.damage)));
	}
	if (acidic) patch.acid = hazards.acid;

	// Fire where the character stands, and on them (p339). Anyone 10 ft. or more above a fire is immune to it (M142).
	const squares = tokenSquares(token).map(({ x, y }) => `${x},${y}`);
	const reached = fires.filter((region) => !aboveFire(token.elevation, region.elevation?.bottom));
	const underfoot = reached.map((region) => region.getFlag(SYSTEM_ID, FLAG)).filter((fire) => {
		const burning = fireSquares(fire);
		return squares.some((square) => burning.has(square));
	});
	const square = Math.max(0, ...underfoot.map((fire) => fire.damage));
	// The hottest fire underfoot's own way of lasting, which a character it sets alight burns with (M81).
	const hottest = underfoot.find((fire) => fire.damage === square);
	const own = hazards.burning?.damage ?? 0;
	const damage = burningDamage(own, square);
	if (damage > 0) {
		// The fire that deals the most burns at its own AP (Table 5.7, p339; M115).
		const ap = fireApOf(own >= square ? hazards.burning?.ap : hottest?.ap);
		await applyDamage(actor, { amounts: [damage], types: ["fire"], ap, reason: t("spycraft.damageTypes.fire") });
		lines.push(t("spycraft.area.burns", { name: actor.name, damage }));
		if (hazards.burning) {
			const before = hazards.burning.total;
			hazards.burning.total += damage;
			if (scars(before, hazards.burning.total)) await injurySave(actor, "fire", SCARRING);
			// A burning character must save to do anything but flee, drop and roll, as their Initiative Count starts (p339–340).
			if (atCount) hazards.burning.panic = damage;
			else lines.push(...(await panicSave(actor, damage)));
		}
	}
	// Thermite burning on a character doesn't go out as fire does: 1d4 each round, and on a 4 it drops by 1 (p307, p315; M81).
	let burntOut = false;
	if (fadesByDie(hazards.burning?.lasting)) {
		const { after, lines: faded } = await fadeThermite(actor.name, hazards.burning.damage);
		lines.push(...faded);
		if (after > 0) hazards.burning.damage = after;
		else {
			hazards.burning = null;
			burntOut = true;
		}
	}
	// A burning character's fire burned on, or out. One who wasn't burning has nothing written: catching fire below
	// writes its own (setBurning).
	if (hazards.burning || burntOut) patch.burning = hazards.burning;
	if (burntOut) await removeStatuses(actor, ["burning"]);
	if (!hazards.burning && !burntOut && fireIgnites(square)) {
		lines.push(...(await catchFire(actor, burnOf({ damage: square, reason: t("spycraft.damageTypes.fire"), lasting: hottest?.lasting, ap: fireApOf(hottest?.ap) }))));
	}
	// Vacuum, and the bends of a diver who came up too fast (p342, p351; M115).
	lines.push(...(await vacuumRound(actor, patch)), ...(await bendsRound(actor)));
	// Breath held: a failed save last round must be answered now, else the held breath runs on (p351). Either may
	// write the patch along with the vitality or wounds it costs.
	const suffocating = await suffocationRound(actor, patch);
	lines.push(...(suffocating.length ? suffocating : await holdBreath(actor, patch)));
	await flushHazards(actor, patch);
	return { lines, tend: tendMethods(actor).length > 0 };
}

/**
 * A burning character's Will save against the fire's damage to do anything
 * but flee, drop and roll (p339).
 * @param {Actor} actor
 * @param {number} damage
 * @returns {Promise<string[]>}
 */
async function panicSave(actor, damage) {
	const save = await hazardSave(actor, "will", { dc: damage, reason: t("spycraft.area.panicReason") });
	return save.success === false ? [t("spycraft.area.panics", { name: actor.name })] : [];
}

/* -------------------------------------------- */
/*  Vacuum and the bends (p342, p351; M115)      */
/* -------------------------------------------- */

/**
 * Whether a character is immune to vacuum damage: a sealed suit that holds, or anything else whose resistance to it
 * is total (p286, p342).
 * @param {Actor} actor
 * @returns {boolean}
 */
const vacuumProof = (actor) => resistanceTo(actor.system?.combat?.resistances, "vacuum") === "all";

/**
 * Put characters in a vacuum (p342): the GC's dice (5d6, or 1d6–4d6 for very low pressure) each round from the next,
 * with a Fortitude save in the first round only to halve it. They suffocate at the same time: each holds their breath,
 * unless they're on an air supply or breathe from what they wear, or never breathe (a construct).
 * @param {Actor[]} actors
 * @param {string} [dice]
 * @returns {Promise<void>}
 */
export async function startVacuum(actors, dice = VACUUM.dice) {
	const lines = [];
	const shown = [];
	for (const actor of actors.filter((entry) => entry?.isOwner && isCharacter(entry))) {
		const hazards = hazardsOf(actor);
		hazards.vacuum = { dice: vacuumDice(dice), rounds: 0, total: hazards.vacuum?.total ?? 0 };
		await saveHazards(actor, hazards);
		if (!breathless(actor) && !onOwnAir(actor)) await addStatus(actor, "holdingBreath");
		lines.push(t("spycraft.environment.vacuum.started", { name: actor.name, dice: hazards.vacuum.dice }));
		shown.push(actor.uuid);
	}
	await postHazardCard(t("spycraft.environment.vacuum.title"), lines, { actors: shown });
}

/**
 * A round in a vacuum (p342): its dice, halved by a Fortitude save (DC 15) in the first round only, then the
 * uninterrupted total's saves against a point of Wisdom at each 25 points. A special character's first-round save is
 * a card, whose Apply deals the damage (resolveVacuum).
 * @param {Actor} actor
 * @param {HazardsPatch} patch The round's, which the vacuum goes in (characterRound writes it).
 * @returns {Promise<string[]>}
 */
async function vacuumRound(actor, patch) {
	const stored = hazardsOf(actor).vacuum;
	if (!stored) return [];
	const vacuum = { ...stored, rounds: stored.rounds + 1 };
	if (vacuumProof(actor)) {
		patch.vacuum = vacuum;
		return [t("spycraft.environment.vacuum.proof", { name: actor.name })];
	}
	const roll = await new Roll(vacuum.dice).evaluate();
	if (vacuum.rounds > 1) return vacuumDamage(actor, roll.total, { patch, rounds: vacuum.rounds });
	const consequence = { type: "vacuum", damage: roll.total, onSuccess: true };
	// A card's Apply may come before the round is written, and reads the vacuum: the round so far is written first.
	if (onCard(actor)) {
		patch.vacuum = vacuum;
		await flushHazards(actor, patch);
	}
	const save = await hazardSave(actor, "fortitude", {
		dc: VACUUM.dc, reason: t("spycraft.environment.vacuum.saveReason"), against: "vacuum", consequence, context: { patch, rounds: vacuum.rounds }
	});
	return save.onCard ? [t("spycraft.environment.vacuum.saveRolled", { name: actor.name, damage: roll.total })] : save.lines;
}

/**
 * Vacuum damage dealt, and the uninterrupted total's saves (p342).
 * @param {Actor} actor
 * @param {number} damage
 * @param {{patch?: HazardsPatch|null, rounds?: number}} [options] The round's patch, which the vacuum goes in, else it's
 *   written now; and the vacuum's rounds, set with its total.
 * @returns {Promise<string[]>}
 */
async function vacuumDamage(actor, damage, { patch = null, rounds } = {}) {
	if (damage > 0) await applyDamage(actor, { amounts: [damage], types: ["vacuum"], reason: t("spycraft.damageTypes.vacuum") });
	// Read again: the damage may have ended the vacuum (or the GC took it off).
	const stored = hazardsOf(actor).vacuum;
	if (!stored) return [];
	const vacuum = { ...stored, total: stored.total + damage, ...(rounds !== undefined ? { rounds } : {}) };
	if (patch) patch.vacuum = vacuum;
	else await flushHazards(actor, { vacuum });
	for (let index = 0; index < vacuumInjuries(stored.total, vacuum.total); index++) await injurySave(actor, "vacuum", VACUUM.injury);
	return [t("spycraft.environment.vacuum.damage", { name: actor.name, damage })];
}

/**
 * A vacuum's first-round save, settled by the GC from its card or rolled on the spot (p342): a success halves the
 * damage, rounded down.
 * @param {Actor} actor
 * @param {{damage: number}} consequence
 * @param {import("./damage.js").SaveContext & {patch?: HazardsPatch, rounds?: number}} context On the spot, the
 *   round's patch and the vacuum's rounds (vacuumRound).
 */
async function resolveVacuum(actor, consequence, { success, lines, patch = null, rounds }) {
	lines.push(...(await vacuumDamage(actor, success ? halve(consequence.damage) : consequence.damage, { patch, rounds })));
}

/**
 * Air again (p342): the vacuum's damage stops and its uninterrupted total starts over; the character breathes once they
 * can.
 * @param {Actor} actor
 */
export async function endVacuum(actor) {
	if (!hazardsOf(actor).vacuum) return;
	await actor.update(deletionUpdate(`flags.${SYSTEM_ID}.${FLAG}.vacuum`));
	if (canBreathe(actor) && actor.statuses.has("holdingBreath") && !hazardsOf(actor).breath?.suffocating) await removeStatuses(actor, ["holdingBreath"]);
}

/**
 * The bends (p351; M115): stunned, and 1d6 lethal each round, until decompressed.
 * @param {Actor} actor
 * @returns {Promise<string[]>}
 */
async function bendsRound(actor) {
	if (!hazardsOf(actor).bends) return [];
	const roll = await new Roll(DEPTH.bends.damage).evaluate();
	await applyDamage(actor, { amounts: [roll.total], types: ["lethal"], ignoreDr: true, reason: t("spycraft.environment.dive.bends") });
	if (!actor.statuses.has("stunned")) await addStatus(actor, "stunned");
	return [t("spycraft.environment.dive.bendsDamage", { name: actor.name, damage: roll.total })];
}

/**
 * Give a diver the bends for coming up too fast (p351).
 * @param {Actor} actor
 */
export async function giveBends(actor) {
	await actor.update({ [`flags.${SYSTEM_ID}.${FLAG}.bends`]: true });
	await addStatus(actor, "stunned");
}

/**
 * End a diver's bends once decompressed (p351).
 * @param {Actor} actor
 */
export async function endBends(actor) {
	if (!hazardsOf(actor).bends) return;
	await actor.update(deletionUpdate(`flags.${SYSTEM_ID}.${FLAG}.bends`));
	if (actor.statuses.has("stunned")) await removeStatuses(actor, ["stunned"]);
}

/**
 * A round passes for a scene's hazards (the active GM): fires save, spread or
 * burn down, clouds spread or thin, lights burn out; then acid, fire, smoke,
 * gas and held breath act on the characters. In a combat, its combatants'
 * saves against smoke and to act while burning wait for their Initiative
 * Counts (hazardsAtCount).
 * @param {Scene} scene
 * @param {Combat|null} [combat]
 */
export async function advanceHazards(scene, combat = null) {
	if (!scene) return;
	const rolls = [];
	const writes = roundWrites();
	const lines = [...(await fireRoundEnds(scene, rolls, writes)), ...gasRoundEnds(scene, writes), ...lightRoundEnds(scene, writes)];
	await writeRoundEnds(scene, writes);
	// Smoke's statuses follow the clouds as they now stand.
	const smoke = smokeClouds(scene);
	for (const token of hurtableTokens(scene)) await followSmoke(token, smoke);
	const combatTokens = new Set(combat?.combatants.filter((combatant) => combatant.sceneId === scene.id).map((combatant) => combatant.tokenId));
	const atCount = (token) => combatTokens.has(token.id);
	const fires = regionsOf(scene, "fire");
	const tend = [];
	const seen = new Set();
	for (const token of hurtableTokens(scene)) {
		if (seen.has(token.actor.uuid)) continue;
		seen.add(token.actor.uuid);
		const result = await characterRound(token, fires, { atCount: atCount(token) });
		lines.push(...result.lines);
		if (result.tend) tend.push(token.actor.uuid);
	}
	for (const region of regionsOf(scene, "gas")) lines.push(...(await breatheGas(region, { atCount })));
	// Contagious diseases carried through the air reach those who stay near (p337).
	lines.push(...(await airborneSpread(scene)));
	if (!lines.length && !fires.length && !tend.length) return;
	await postHazardCard(t("spycraft.area.roundTitle"), lines.length ? lines : [t("spycraft.area.quiet")], { scene: scene.id, fires: fires.map((region) => region.uuid), actors: tend }, rolls);
}

/**
 * A combatant's Initiative Count starts (the active GM, from the combat's
 * turn events): a burning character's Will save to act (p339–340), and
 * the Fortitude save against the smoke they breathe (p351). Each is made
 * once a round. The end of the round makes the save to act for anyone
 * burning, and the save against smoke for anyone whose count was passed over
 * (a skipped turn); smoke a combatant walked into after their count waits
 * for their next one.
 * @param {Combatant} combatant
 * @param {{smoke?: boolean}} [options]
 */
export async function hazardsAtCount(combatant, { smoke = true } = {}) {
	const token = combatant.token;
	const actor = combatant.actor;
	const scene = token?.parent;
	if (!token || !actor || !scene || targetKind(actor) === "item" || hasCondition(actor, "dead")) return;
	const lines = [];
	const hazards = hazardsOf(actor);
	const panic = hazards.burning?.panic ?? 0;
	if (panic > 0) {
		hazards.burning.panic = 0;
		await saveHazards(actor, hazards);
		lines.push(...(await panicSave(actor, panic)));
	}
	for (const region of smoke ? regionsOf(scene, "gas") : []) {
		const flag = region.getFlag(SYSTEM_ID, FLAG);
		// The round a cloud is released brings no inhalation save yet, as at the round's start (breatheGas).
		if (!flag.smoke || !flag.inhale || !flag.round || !breathing(actor) || !inCloud(token, region)) continue;
		const gas = foundry.utils.deepClone(flag);
		const before = gas.breathed?.[keyOf(actor.uuid)];
		lines.push(...(await inhaleSmoke(actor, gas)));
		if (gas.breathed[keyOf(actor.uuid)] !== before) await region.setFlag(SYSTEM_ID, FLAG, gas);
	}
	if (lines.length) await postHazardCard(t("spycraft.area.countTitle", { name: token.name }), lines, { scene: scene.id });
}

/* -------------------------------------------- */
/*  Tending                                      */
/* -------------------------------------------- */

/**
 * How each way of tending works, by method: some end a hazard outright (air back for one in a vacuum, a pressure tank
 * for the bends, p342, p351; M115), some halve what's left (dropping and rolling, washing off acid, p336, p339). Any
 * other is FIRE_DOUSING's, its dice off the fire's damage.
 * @type {Record<string, {ends?: (actor: Actor) => Promise<void>, halves?: boolean}>}
 */
const TENDING = Object.freeze({
	air: { ends: (actor) => endVacuum(actor) },
	decompress: { ends: (actor) => endBends(actor) },
	roll: { halves: true },
	wash: { halves: true }
});

/**
 * The ways a fire, or a character's fire, acid, vacuum or bends, may be tended now (p336, p339, p342, p351). Nothing
 * lowers thermite's fire, and rolling doesn't lower white phosphorus' (p307, p315; M81).
 * @param {RegionDocument|Actor} document A fire's Region or an actor.
 * @returns {string[]} Keys of FIRE_DOUSING and TENDING.
 */
function tendMethods(document) {
	const fire = document.documentName === "Region" ? document.getFlag(SYSTEM_ID, FLAG) : null;
	if (fire) return Object.keys(FIRE_DOUSING).filter((method) => lowersFire(fire.lasting ?? "", method));
	const hazards = hazardsOf(document);
	const methods = hazards.burning ? [...Object.keys(FIRE_DOUSING), "roll"].filter((method) => lowersFire(hazards.burning.lasting ?? "", method)) : [];
	if (hazards.acid.length) methods.push("wash");
	if (hazards.vacuum) methods.push("air");
	if (hazards.bends) methods.push("decompress");
	return methods;
}

/**
 * Put out a fire or a burning character, wash off acid, or end a vacuum or the bends (p336, p339, p342, p351).
 * @param {string} uuid A fire's Region or an actor.
 */
async function tend(uuid) {
	const document = fromUuidSync(uuid);
	if (!document) return;
	const fire = document.documentName === "Region" ? document.getFlag(SYSTEM_ID, FLAG) : null;
	const hazards = fire ? null : hazardsOf(document);
	const name = fire?.name ?? document.name;
	const methods = tendMethods(document);
	if (!methods.length) {
		if (fire?.lasting || hazards?.burning?.lasting) warn("spycraft.quirks.cantPutOut", { name });
		return;
	}
	const form = await formDialog("hazard-tend", {
		methodOptions: methods.map((value) => ({ value, label: t(`spycraft.area.tend.${value}`) }))
	}, t("spycraft.area.tendTitle", { name }), { label: t("spycraft.area.tendButton"), icon: "fa-solid fa-bucket", okIcon: "fa-solid fa-bucket", width: 380 });
	if (!form || !methods.includes(form.method)) return;
	const way = TENDING[form.method] ?? {};
	if (way.ends) {
		await way.ends(document);
		return postHazardCard(t("spycraft.area.tendTitle", { name: document.name }), [t(`spycraft.environment.tended.${form.method}`, { name: document.name })]);
	}
	const times = Math.max(1, Math.trunc(num(form.times)) || 1);
	const lines = [];
	const rolls = [];
	const lower = async (damage) => {
		let value = damage;
		for (let index = 0; index < times; index++) {
			if (way.halves) value = halve(value);
			else {
				const roll = await new Roll(FIRE_DOUSING[form.method]).evaluate();
				rolls.push(roll);
				value = douse(value, roll.total);
			}
		}
		return value;
	};
	if (fire) {
		const damage = await lower(fire.damage);
		if (damage <= 0) await document.delete();
		else await document.setFlag(SYSTEM_ID, FLAG, { ...fire, damage });
		lines.push(t("spycraft.area.tended", { name: fire.name, damage }));
	} else if (form.method === "wash") {
		for (const entry of hazards.acid) entry.damage = await lower(entry.damage);
		hazards.acid = hazards.acid.filter((entry) => entry.damage > 0);
		await saveHazards(document, hazards);
		lines.push(t("spycraft.area.washed", { name: document.name }));
	} else {
		const damage = await lower(hazards.burning.damage);
		hazards.burning = damage > 0 ? { ...hazards.burning, damage } : null;
		await saveHazards(document, hazards);
		if (!hazards.burning) await removeStatuses(document, ["burning"]);
		lines.push(t("spycraft.area.tended", { name: document.name, damage }));
	}
	await postHazardCard(t("spycraft.area.tendTitle", { name }), lines, {}, rolls);
}

/**
 * The GM's buttons on a hazard card: tend each fire and each burning or
 * acid-eaten character, and move hazards on a round outside combat.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateHazardCard(message, html) {
	const state = flagState(message, CARD_FLAG);
	if (!state || !game.user.isGM) return;
	const controls = [];
	for (const uuid of [...(state.fires ?? []), ...(state.actors ?? [])]) {
		const document = fromUuidSync(uuid);
		// Only what can still be tended: not a thermite fire, nor one put out since.
		if (!document || !tendMethods(document).length) continue;
		const name = document.documentName === "Region" ? document.getFlag(SYSTEM_ID, FLAG)?.name ?? document.name : document.name;
		controls.push({ action: "tend", label: t("spycraft.area.tendOne", { name }), icon: "fa-solid fa-bucket", data: { uuid } });
	}
	const inCombat = game.combats.some((combat) => combat.started && combat.scene?.id === state.scene);
	if (!inCombat && state.scene) controls.push({ action: "round", label: t("spycraft.area.nextRound"), icon: "fa-solid fa-hourglass-half" });
	if (!controls.length) return;
	appendControls(html, controls, "hazardAction", async (button) => {
		if (button.dataset.hazardAction === "tend") return tend(button.dataset.uuid);
		return advanceHazards(game.scenes.get(state.scene));
	});
}

/* -------------------------------------------- */
/*  The GM's tool                                */
/* -------------------------------------------- */

/** The hazards the tool places on the map. */
const MAP_HAZARDS = Object.freeze(["fire", "smoke", "gas", "light"]);

/** The hazards the tool puts on the tokens selected (module/actions/environment.js; M115). */
const BODY_HAZARDS = Object.freeze(["vacuum", "cold", "heat", "underwater"]);

/**
 * Start a hazard by hand from the Token controls: a fire, a cloud of smoke or
 * gas, or a light, placed on the map; or vacuum, cold, heat or a dive on the
 * tokens selected.
 */
export async function openHazardTool() {
	if (!canvas.ready) return warn("spycraft.area.noScene");
	const form = await formDialog("hazard-start", {
		kindOptions: [...MAP_HAZARDS, ...BODY_HAZARDS].map((value) => ({ value, label: t(`spycraft.area.start.${value}`) }))
	}, t("spycraft.area.toolTitle"), { label: t("spycraft.area.place"), icon: "fa-solid fa-fire-flame-curved", okIcon: "fa-solid fa-location-crosshairs", width: 400 });
	if (!form) return;
	// Vacuum, cold, heat and depth fall on the tokens selected, not a place on the map (M115).
	if (BODY_HAZARDS.includes(form.kind)) {
		const { openEnvironment } = await import("./environment.js");
		return openEnvironment(form.kind);
	}
	const name = String(form.name ?? "").trim() || t(`spycraft.area.start.${form.kind}`);
	const scene = canvas.scene;
	const increment = Math.max(1, Math.ceil(num(form.feet) / 5) || 1);
	const point = await pickPoint(name, form.kind === "fire" ? 0.5 : increment / 2, form.kind === "light" ? "light" : "gas");
	if (!point) return;
	switch (form.kind) {
		case "fire": {
			const square = toSquares(scene, point);
			return startFire({ scene, name, squares: [{ x: Math.floor(square.x), y: Math.floor(square.y) }], damage: Math.max(1, Math.trunc(num(form.damage)) || 1) });
		}
		case "light":
			return startLight({ scene, name, point, feet: num(form.feet) || 100, rounds: Math.trunc(num(form.rounds)) || 1 });
		default:
			return startGas({
				scene, name, point: snapToZero(scene, point, increment), increment,
				smoke: form.kind === "smoke", contagion: form.kind === "gas" ? "any" : null
			});
	}
}

/**
 * Add the Hazards tool to the Token controls, for the GM.
 * @param {object} controls
 */
function addTool(controls) {
	const tools = controls.tokens?.tools;
	if (!tools) return;
	tools.spycraftHazards = {
		name: "spycraftHazards",
		title: "spycraft.area.toolTitle",
		icon: "fa-solid fa-fire-flame-curved",
		order: Object.keys(tools).length,
		button: true,
		visible: game.user.isGM,
		onChange: () => openHazardTool()
	};
}

/* -------------------------------------------- */
/*  Save consequences                            */
/* -------------------------------------------- */

/**
 * Failing the save against smoke inhalation.
 * @param {Actor} actor
 * @param {object} consequence
 * @param {{lines: string[]}} context
 */
async function resolveSmoke(actor, consequence, { lines }) {
	await chokeOnSmoke(actor);
	lines.push(t("spycraft.area.chokes", { name: actor.name }));
}

/**
 * Failing the save to keep holding one's breath: the character breathes.
 * @param {Actor} actor
 * @param {object} consequence
 * @param {import("./damage.js").SaveContext & {patch?: HazardsPatch}} context On the spot, the round's patch, written
 *   with the suffocation (holdBreath).
 */
async function resolveBreath(actor, consequence, { lines, patch = {} }) {
	lines.push(...(await startSuffocating(actor, patch)));
}

/**
 * Whether a character can breathe where they are: not underwater without air (an air supply, or worn air such as a
 * SCUBA tank's, p234), unless at home there (aquatic, p448).
 * @param {Actor} actor
 * @returns {boolean}
 */
function canBreathe(actor) {
	// One who never breathes never needs to.
	if (breathless(actor)) return true;
	// A buried character whose air pocket has run out can't (p342), nor one a garrote chokes (p181; M90).
	if (buriedAirless(actor) || hazardsOf(actor).breath?.noose) return false;
	const onAir = onOwnAir(actor);
	// Nor anyone in a vacuum without air of their own (p342; M115).
	if (hazardsOf(actor).vacuum && !onAir) return false;
	return !actor.statuses.has("underwater") || onAir || Boolean(actor.system.traits?.includes("aquatic"));
}

/**
 * A held breath's save failed (p351): a player or special character drops to 0 vitality, anyone else falls
 * unconscious. Next round they must breathe if they can (suffocationRound).
 * @param {Actor} actor
 * @param {HazardsPatch} [patch] The round's, written with it; its breath, if any, is the one that ran out.
 * @returns {Promise<string[]>}
 */
async function startSuffocating(actor, patch = {}) {
	const result = suffocation({ special: targetKind(actor) === "special", stage: "failed" });
	patch.breath = { ...(patch.breath ?? hazardsOf(actor).breath), suffocating: true };
	await flushHazards(actor, patch, result.vitality !== undefined ? actor.system.healthUpdate("vitality", result.vitality) : {});
	if (result.status) await addStatus(actor, result.status);
	return [t("spycraft.area.suffocates", { name: actor.name })];
}

/**
 * A swimmer tangled under the water by a Swim critical failure begins to drown (p120, p351): under water and out of
 * breath at once, at the failed save's stage, so the next round they drown unless freed (suffocationRound). Freeing
 * them, and so the underwater status, is the GC's.
 * @param {Actor} actor
 * @returns {Promise<string[]>} Lines for the card.
 */
export async function startDrowning(actor) {
	if (!actor || hasCondition(actor, "dead") || breathless(actor)) return [];
	await addStatuses(actor, ["underwater", "holdingBreath"].filter((id) => !actor.statuses.has(id)));
	if (!canBreathe(actor)) return startSuffocating(actor);
	return [];
}

/**
 * The round after a failed breath save (p351): a character who can breathe does, and stops holding their breath;
 * one who can't drops to 0 wounds (a player or special character) and starts dying.
 * @param {Actor} actor
 * @param {HazardsPatch} patch The round's, written with the breath.
 * @returns {Promise<string[]>}
 */
async function suffocationRound(actor, patch) {
	const breath = hazardsOf(actor).breath;
	if (!breath?.suffocating) return [];
	// A noose stays tight until the hold ends (p181; M90).
	patch.breath = freshBreath({ noose: breath.noose, pin: breath.pin });
	// Read before the fresh breath is saved: it keeps the noose, the one part of the breath canBreathe reads.
	if (canBreathe(actor)) {
		await flushHazards(actor, patch);
		await removeStatuses(actor, ["holdingBreath"]);
		return [t("spycraft.area.breathes", { name: actor.name })];
	}
	const result = suffocation({ special: targetKind(actor) === "special", stage: "stillAirless" });
	await flushHazards(actor, patch, result.wounds !== undefined && actor.system.wounds ? actor.system.healthUpdate("wounds", result.wounds) : {});
	if (result.status) await addStatus(actor, result.status);
	return [t("spycraft.area.drowning", { name: actor.name })];
}

/**
 * Tighten the Noose (Garrote Basics, p181; M90): the held opponent holds their breath as if they'd held it for twice
 * their Con score in rounds already (p351), so the Fortitude saves start next round, and they can't breathe again
 * until the hold ends. The breath runs on with the scene's rounds (advanceHazards).
 * @param {Actor} actor The one choked.
 * @param {string} holder The UUID of the one choking them.
 * @param {string} [name] The name the card shows.
 * @param {{pin?: boolean}} [options] `pin`: the choke is a pin's (startSuffocation).
 * @returns {Promise<string[]>} Lines for the card.
 */
export async function startNoose(actor, holder, name = actor?.name ?? "", { pin = false } = {}) {
	if (!actor || hasCondition(actor, "dead")) return [];
	await addStatus(actor, "holdingBreath");
	const hazards = hazardsOf(actor);
	hazards.breath = { ...hazards.breath, rounds: Math.max(hazards.breath.rounds ?? 0, nooseRounds(breathCon(actor))), saves: hazards.breath.saves ?? 0, noose: holder, ...(pin ? { pin: true } : {}) };
	await saveHazards(actor, hazards);
	return [t("spycraft.holds.noose", { name })];
}

/**
 * Breathtaking Hold (Submission Supremacy, p190; M110): the pinned opponent suffocates, read as Tighten the Noose's
 * choke (startNoose): their breath runs out at once, the saves start next round, and they can't breathe again until
 * the holder lets go, the pin ends (endPinSuffocation) or they die.
 * @param {Actor} actor The one pinned.
 * @param {string} holder The UUID of the one pinning them.
 * @param {string} [name] The name the card shows.
 * @returns {Promise<string[]>} Lines for the card.
 */
export async function startSuffocation(actor, holder, name = actor?.name ?? "") {
	if (!(await startNoose(actor, holder, name, { pin: true })).length) return [];
	return [t("spycraft.holds.breathtaking", { name })];
}

/**
 * The pin a Breathtaking Hold suffocates through has ended (p190; M110), though the hold may go on.
 * @param {Actor} actor
 */
export async function endPinSuffocation(actor) {
	if (hazardsOf(actor).breath?.pin) await endNoose(actor);
}

/**
 * The noose loosens (p181; M90): the hold that choked the character ended. They breathe again where they can; a
 * failed save's suffocation ends with it.
 * @param {Actor|null} actor
 * @param {string} [holder] Only this holder's noose; any when left out.
 */
export async function endNoose(actor, holder) {
	if (!actor) return;
	const hazards = hazardsOf(actor);
	const noose = hazards.breath?.noose;
	if (!noose || (holder && noose !== holder)) return;
	hazards.breath = freshBreath();
	await saveHazards(actor, hazards);
	if (canBreathe(actor) && actor.statuses.has("holdingBreath")) await removeStatuses(actor, ["holdingBreath"]);
}

/** Called during init. */
export function registerHazards() {
	CONFIG.queries[HAZARD_QUERY] = onHazardQuery;
	registerSaveConsequence("ignite", igniteSave);
	registerSaveConsequence("contagion", resolveContagion);
	registerSaveConsequence("smoke", resolveSmoke);
	registerSaveConsequence("breath", resolveBreath);
	registerSaveConsequence("vacuum", resolveVacuum);
	onClockTick(tickContagions);
	Hooks.on("renderChatMessageHTML", activateHazardCard);
	Hooks.on("getSceneControlButtons", addTool);
}

