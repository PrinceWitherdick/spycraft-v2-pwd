import { appendControls, flagState, postCard, renderCard } from "../chat/cards.js";
import { cardState } from "../chat/check-card.js";
import { t, unitText, warn } from "../i18n.js";
import { askActiveGm } from "../queries.js";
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
import { contagion, contagionIds, contagionReasons, contagionSave, contagionStep, splitLoss, toSeconds, SPREAD, spreadsBy } from "../rules/contagions.js";
import { nooseRounds } from "../rules/holds.js";
import { SYSTEM_ID } from "../system-id.js";
import { feetBetween, hurtableTokens, pickPoint, regionData, snapToZero, toSquares, tokenCenter, tokenSquares } from "./area.js";
import { damageAttribute } from "./attribute-damage.js";
import { formDialog, num } from "./check.js";
import { addStatus, addStatuses, buriedAirless, hasCondition, removeStatuses } from "./conditions.js";
import { applyDamage, isCharacter, registerSaveConsequence, targetKind } from "./damage.js";
import { flatSave, rollSave } from "./save.js";
import { onClockTick } from "./scene.js";
import { wholeNumber } from "../rules/modifiers.js";
import { THERMITE, fadesByDie, lowersFire, thermiteFade } from "../rules/weapon-quirks.js";
import { contagionKeptOut, onWornAir } from "./sealed.js";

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
const FLAG = "hazards";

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
 * the keys gone are deleted outright.
 * @param {object} [kept] What stays, such as a noose still tight.
 * @returns {object}
 */
const freshBreath = (kept = {}) => ({
	rounds: 0, saves: 0, "-=suffocating": null, ...(kept.noose ? { noose: kept.noose } : { "-=noose": null }),
	// Breathtaking Hold's choke, which ends with the pin (p190; M110).
	...(kept.noose && kept.pin ? { pin: true } : { "-=pin": null })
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
 * Whether a character is breathing the air around them: not holding their breath, nor on an air supply, a sealed
 * suit's air or a SCUBA tank's (p234, p286).
 * @param {Actor} actor
 * @returns {boolean}
 */
const breathing = (actor) => !actor.statuses.has("holdingBreath") && !onOwnAir(actor) && !hasCondition(actor, "dead")
	// A construct never breathes (p449; M115).
	&& !actor.system?.construct;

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
 * @returns {Promise<boolean>}
 */
async function onHazardQuery({ action, args }) {
	const scene = game.scenes.get(args.scene);
	if (!scene) return false;
	const run = { gas: startGas, fire: startFire, light: startLight }[action];
	if (!run) return false;
	await run({ ...args, scene });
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
		regionData({ scene, name, kind: "gas", center: point, radius: increment / 2, flags: { [FLAG]: hazard }, aimed })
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
	await scene.createEmbeddedDocuments("Region", [{ ...fireRegion(scene, name, squares), flags: { [SYSTEM_ID]: { [FLAG]: hazard } } }]);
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
 */
export async function afterHit(actor, hit, landed) {
	const kind = targetKind(actor);
	if (kind !== "special" && kind !== "standard") return;
	const acid = hit.amounts.reduce((sum, raw) => sum + shotAmount(raw, hit.half), 0);
	if (landed && acid > 0 && hit.types?.includes("acid")) {
		const hazards = hazardsOf(actor);
		hazards.acid.push({ id: foundry.utils.randomID(), damage: acid, total: acid, ap: hit.ap ?? null, reason: hit.reason ?? "" });
		await saveHazards(actor, hazards);
		if (acid >= SCARRING.threshold) await injurySave(actor, "acid", SCARRING);
	}
	const fire = hit.amounts.reduce((sum, raw) => sum + wholeNumber(raw), 0);
	if (hit.types?.includes("fire") && fireIgnites(fire) && !actor.statuses.has("burning")) {
		await catchFire(actor, burnOf({ damage: fire, reason: hit.reason, lasting: hit.lasting, ap: hit.ap }));
	}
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
 * @returns {Promise<string>} A line for the report.
 */
async function catchFire(actor, burn) {
	const { damage } = burn;
	if (onCard(actor)) {
		await rollSave(actor, "reflex", { dc: damage, reason: t("spycraft.area.catchReason", { damage }), consequence: { type: "ignite", ...burn } });
		return t("spycraft.area.catchRolled", { name: actor.name });
	}
	const save = await flatSave(actor, "reflex", damage);
	if (save.success) return t("spycraft.area.catchSaved", { name: actor.name, result: save.result, dc: damage });
	await setBurning(actor, burn);
	return t("spycraft.area.catches", { name: actor.name, damage });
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
	const hazards = hazardsOf(actor);
	hazards.burning = { ...burn, total: hazards.burning?.total ?? 0 };
	await saveHazards(actor, hazards);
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
export async function exposeTo(actor, id, reason = "", delivery = "") {
	const entry = contagion(id);
	if (!entry || !actor.system.saves || actor.system.construct) return "";
	// A sealed suit that holds, marked against contagion, keeps it out unless it's swallowed or in a wound (p286).
	if (contagionKeptOut(actor, delivery)) return t("spycraft.sealed.keptOut", { name: actor.name, contagion: contagionName(id) });
	const hazards = hazardsOf(actor);
	const running = hazards.contagions.find((other) => other.contagion === id);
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
			if (foundry.utils.objectsEqual(record.near ?? {}, counts)) continue;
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
	return entry.group === "disease" ? name : t("spycraft.area.contagionGrade", { name, grade: t(`spycraft.area.contagionGroups.${entry.group}`) });
}

/* -------------------------------------------- */
/*  Contagions over time                         */
/* -------------------------------------------- */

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
			if (!table) continue;
			// A save a boost turned into a success never gets an "Apply"; it's shrugged off here.
			if (entry.pending) {
				const state = cardState(game.messages.get(entry.pending));
				if (!state) entry.pending = null;
				else if (cardOutcome(state).success === true && !state.save?.applied) {
					hazards.contagions = hazards.contagions.filter((other) => other.id !== entry.id);
					lines.push(t("spycraft.area.cured", { name: actor.name, contagion: contagionName(entry.contagion) }));
					changed = true;
				}
				continue;
			}
			if (entry.due > now) continue;
			const save = contagionSave(table, entry.stage, entry.doses, entry.dcShift ?? 0);
			const reason = t("spycraft.area.contagionReason", { contagion: contagionName(entry.contagion), stage: t(`spycraft.area.stages.${entry.stage}`) });
			if (onCard(actor)) {
				const card = await rollSave(actor, "fortitude", {
					// Disease or poison, its delivery and phase, which protective gear and shots read (p285–287; M115).
					dc: save.dc, reason, modifiers: { unnamed: save.modifier }, against: contagionReasons(entry),
					consequence: { type: "contagion", id: entry.id, onSuccess: true }
				});
				entry.pending = card?.id ?? null;
				changed = true;
				continue;
			}
			const result = await flatSave(actor, "fortitude", save.dc, save.modifier);
			lines.push(...(await stepContagion(actor, hazards, entry, result.success)));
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
 * @returns {Promise<string[]>}
 */
async function stepContagion(actor, hazards, entry, saved) {
	const table = contagion(entry.contagion);
	const step = contagionStep(entry.stage, saved);
	const name = contagionName(entry.contagion);
	if (step.cured) {
		hazards.contagions = hazards.contagions.filter((other) => other.id !== entry.id);
		return [t("spycraft.area.cured", { name: actor.name, contagion: name })];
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
 * @returns {Promise<string[]>}
 */
export async function contagionEffect(actor, effect, reason) {
	const lines = [];
	let lost = 0;
	for (const loss of effect.attributes) {
		const amount = (await new Roll(loss.amount).evaluate()).total;
		const split = splitLoss(amount, loss.permanent);
		if (split.temporary) lines.push(...(await damageAttribute(actor, { attribute: loss.attribute, amount: split.temporary })));
		if (split.permanent) lines.push(...(await damageAttribute(actor, { attribute: loss.attribute, amount: split.permanent, permanent: true })));
		lost += amount;
	}
	if (lost) await applyDamage(actor, { amounts: [lost], types: ["stress"], ignoreDr: true, reason });
	// An invented contagion may bring several conditions, some lasting until they're lost as usual (Table 2.41).
	for (const condition of [effect.condition, ...(effect.conditions ?? [])].filter(Boolean)) {
		if (!condition.duration) {
			await addStatus(actor, condition.id);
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
 * A contagion's save card, settled by the GM: success shrugs it off, failure
 * brings the phase's effect.
 * @param {Actor} actor
 * @param {{id: string}} consequence
 * @param {{message: ChatMessage, lines: string[]}} context
 */
async function resolveContagion(actor, consequence, { message, lines }) {
	const hazards = hazardsOf(actor);
	const entry = hazards.contagions.find((other) => other.id === consequence.id);
	if (!entry) return;
	const saved = cardOutcome(cardState(message)).success === true;
	lines.push(...(await stepContagion(actor, hazards, entry, saved)));
	await saveHazards(actor, hazards);
}

/**
 * A character's running contagions, with the save DC each calls for now.
 * @param {Actor} actor
 * @returns {{id: string, contagion: string, name: string, dc: number, unit: string, staved: number, barred: boolean}[]}
 */
export function runningContagions(actor) {
	return hazardsOf(actor).contagions.flatMap((entry) => {
		const table = contagion(entry.contagion);
		if (!table) return [];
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
	const shape = region.shapes[0];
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
	await region.setFlag(SYSTEM_ID, FLAG, gas);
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
	const dc = smokeDc(previous);
	if (onCard(actor)) {
		await rollSave(actor, "fortitude", { dc, reason: t("spycraft.area.smokeReason"), consequence: { type: "smoke" } });
		return [];
	}
	const save = await flatSave(actor, "fortitude", dc);
	if (save.success) return [];
	await chokeOnSmoke(actor);
	return [t("spycraft.area.chokes", { name: actor.name })];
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
 * @returns {Promise<string[]>}
 */
async function holdBreath(actor) {
	const hazards = hazardsOf(actor);
	// A construct never breathes, so never runs short (p449; M115).
	if (!actor.statuses.has("holdingBreath") || actor.system?.construct) {
		if (hazards.breath.rounds) {
			hazards.breath = freshBreath();
			await saveHazards(actor, hazards);
		}
		return [];
	}
	hazards.breath.rounds += 1;
	const dc = breathSaveDc({
		rounds: hazards.breath.rounds, con: breathCon(actor), previous: hazards.breath.saves,
		// A diving animal's minutes of held breath (p449), and Aquatic Training's rounds more (p208).
		minutes: actor.system.senses?.breath ?? 0, extra: actor.system.featEffects?.breathRounds ?? 0
	});
	if (dc !== null) {
		hazards.breath.saves += 1;
		if (onCard(actor)) {
			await rollSave(actor, "fortitude", { dc, reason: t("spycraft.area.breathReason"), consequence: { type: "breath" } });
		} else if (!(await flatSave(actor, "fortitude", dc)).success) {
			return startSuffocating(actor);
		}
	}
	await saveHazards(actor, hazards);
	return [];
}

/**
 * The end of a round for the map's fires (p339): each makes its Damage save,
 * burning down or spreading and growing.
 * @param {Scene} scene
 * @param {Roll[]} rolls
 * @returns {Promise<string[]>}
 */
async function fireRoundEnds(scene, rolls) {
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
				await region.delete();
				lines.push(t("spycraft.area.fireOut", { name: fire.name }));
			} else await region.setFlag(SYSTEM_ID, FLAG, fire);
			continue;
		}
		const save = await new Roll(`1d20 + ${fire.saveBonus ?? 0}`).evaluate();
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
			await region.delete();
			lines.push(t("spycraft.area.fireOut", { name: fire.name }));
			continue;
		}
		await region.update({ shapes: fireRegion(scene, fire.name, fire.squares).shapes, [`flags.${SYSTEM_ID}.${FLAG}`]: fire });
	}
	return lines;
}

/**
 * The end of a round for the map's clouds (p348): each spreads or thins out,
 * and those no longer in smoke lose its status.
 * @param {Scene} scene
 * @returns {Promise<string[]>}
 */
async function gasRoundEnds(scene) {
	const lines = [];
	for (const region of regionsOf(scene, "gas")) {
		const gas = region.getFlag(SYSTEM_ID, FLAG);
		const round = gas.round + 1;
		const state = gasState({ round, wind: gas.wind, linger: gas.linger });
		if (state.phase === "gone") {
			await region.delete();
			lines.push(t("spycraft.area.gasGone", { name: gas.name }));
			continue;
		}
		const radius = (state.increments - 0.5) * gas.increment * scene.grid.size;
		const shape = { ...foundry.utils.deepClone(region._source.shapes[0]), radius: Math.max(scene.grid.size / 2, radius) };
		await region.update({ shapes: [shape], [`flags.${SYSTEM_ID}.${FLAG}.round`]: round });
	}
	// Smoke's statuses follow the clouds.
	for (const token of hurtableTokens(scene)) await followSmoke(token);
	return lines;
}

/**
 * Give a token the status of the densest smoke it stands in, and take off the
 * others, so overlapping clouds don't add up (p353).
 * @param {TokenDocument} token
 */
async function followSmoke(token) {
	const scene = token.parent;
	const actor = token.actor;
	const clouds = targetKind(actor) === "item" ? []
		: regionsOf(scene, "gas").filter((region) => region.getFlag(SYSTEM_ID, FLAG).smoke && inCloud(token, region));
	const densest = Object.keys(SMOKE_DENSITY).findLast((density) => clouds.some((region) => region.getFlag(SYSTEM_ID, FLAG).smoke === density));
	const drop = Object.entries(SMOKE_STATUSES).filter(([density]) => density !== densest).map(([, id]) => id)
		.filter((id) => actor.statuses.has(id));
	if (drop.length) await removeStatuses(actor, drop);
	if (densest) await addStatus(actor, SMOKE_STATUSES[densest]);
}

/**
 * The end of a round for illumination: another round of its burn gone.
 * @param {Scene} scene
 * @returns {Promise<string[]>}
 */
async function lightRoundEnds(scene) {
	const lines = [];
	for (const light of scene.lights.filter((document) => document.getFlag(SYSTEM_ID, FLAG)?.kind === "light")) {
		const state = light.getFlag(SYSTEM_ID, FLAG);
		if (state.rounds <= 1) {
			await light.delete();
			lines.push(t("spycraft.area.lightOut", { name: state.name }));
		} else await light.setFlag(SYSTEM_ID, FLAG, { ...state, rounds: state.rounds - 1 });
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
	// Only acid and burning change here; untouched characters aren't written every round.
	let changed = hazards.acid.length > 0;
	// Acid halves at the end of the round, then deals what's left at the start of the next (p336).
	for (const entry of hazards.acid) entry.damage = halve(entry.damage);
	hazards.acid = hazards.acid.filter((entry) => entry.damage > 0);
	for (const entry of hazards.acid) {
		await applyDamage(actor, { amounts: [entry.damage], types: ["acid"], ap: entry.ap, reason: entry.reason || t("spycraft.damageTypes.acid") });
		const before = entry.total;
		entry.total += entry.damage;
		if (scars(before, entry.total)) await injurySave(actor, "acid", SCARRING);
		lines.push(t("spycraft.area.acidEats", { name: actor.name, damage: entry.damage }));
	}

	// Fire where the character stands, and on them (p339). Anyone 10 ft. above a fire is left to the GM.
	const squares = tokenSquares(token).map(({ x, y }) => `${x},${y}`);
	const underfoot = fires.map((region) => region.getFlag(SYSTEM_ID, FLAG)).filter((fire) => {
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
			changed = true;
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
		changed = true;
		const { after, lines: faded } = await fadeThermite(actor.name, hazards.burning.damage);
		lines.push(...faded);
		if (after > 0) hazards.burning.damage = after;
		else {
			hazards.burning = null;
			burntOut = true;
		}
	}
	if (changed) await saveHazards(actor, hazards);
	if (burntOut) await removeStatuses(actor, ["burning"]);
	if (!hazards.burning && !burntOut && fireIgnites(square)) {
		lines.push(await catchFire(actor, burnOf({ damage: square, reason: t("spycraft.damageTypes.fire"), lasting: hottest?.lasting, ap: fireApOf(hottest?.ap) })));
	}
	// Vacuum, and the bends of a diver who came up too fast (p342, p351; M115).
	lines.push(...(await vacuumRound(actor)), ...(await bendsRound(actor)));
	// Breath held: a failed save last round must be answered now, else the held breath runs on (p351).
	const suffocating = await suffocationRound(actor);
	lines.push(...(suffocating.length ? suffocating : await holdBreath(actor)));
	const after = hazardsOf(actor);
	return { lines, tend: Boolean(after.burning || after.acid.length || after.vacuum || after.bends) };
}

/**
 * A burning character's Will save against the fire's damage to do anything
 * but flee, drop and roll (p339).
 * @param {Actor} actor
 * @param {number} damage
 * @returns {Promise<string[]>}
 */
async function panicSave(actor, damage) {
	if (onCard(actor)) {
		await rollSave(actor, "will", { dc: damage, reason: t("spycraft.area.panicReason") });
		return [];
	}
	return (await flatSave(actor, "will", damage)).success ? [] : [t("spycraft.area.panics", { name: actor.name })];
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
		if (!actor.system.construct && !onOwnAir(actor)) await addStatus(actor, "holdingBreath");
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
 * @returns {Promise<string[]>}
 */
async function vacuumRound(actor) {
	const hazards = hazardsOf(actor);
	const vacuum = hazards.vacuum;
	if (!vacuum) return [];
	vacuum.rounds += 1;
	if (vacuumProof(actor)) {
		await saveHazards(actor, hazards);
		return [t("spycraft.environment.vacuum.proof", { name: actor.name })];
	}
	const roll = await new Roll(vacuum.dice).evaluate();
	if (vacuum.rounds === 1 && onCard(actor)) {
		await saveHazards(actor, hazards);
		await rollSave(actor, "fortitude", {
			dc: VACUUM.dc, reason: t("spycraft.environment.vacuum.saveReason"), against: "vacuum",
			consequence: { type: "vacuum", damage: roll.total, onSuccess: true }
		});
		return [t("spycraft.environment.vacuum.saveRolled", { name: actor.name, damage: roll.total })];
	}
	const saved = vacuum.rounds === 1 && (await flatSave(actor, "fortitude", VACUUM.dc)).success;
	return vacuumDamage(actor, saved ? halve(roll.total) : roll.total, { rounds: vacuum.rounds });
}

/**
 * Vacuum damage dealt, and the uninterrupted total's saves (p342).
 * @param {Actor} actor
 * @param {number} damage
 * @param {{rounds?: number}} [count] The vacuum's rounds, written with its total.
 * @returns {Promise<string[]>}
 */
async function vacuumDamage(actor, damage, { rounds } = {}) {
	if (damage > 0) await applyDamage(actor, { amounts: [damage], types: ["vacuum"], reason: t("spycraft.damageTypes.vacuum") });
	// Read again: the damage may have ended the vacuum (or the GC took it off).
	const hazards = hazardsOf(actor);
	if (!hazards.vacuum) return [];
	const before = hazards.vacuum.total;
	hazards.vacuum.total = before + damage;
	if (rounds !== undefined) hazards.vacuum.rounds = rounds;
	await saveHazards(actor, hazards);
	for (let index = 0; index < vacuumInjuries(before, hazards.vacuum.total); index++) await injurySave(actor, "vacuum", VACUUM.injury);
	return [t("spycraft.environment.vacuum.damage", { name: actor.name, damage })];
}

/**
 * A vacuum's first-round save, settled by the GC (p342): a success halves the damage, rounded down.
 * @param {Actor} actor
 * @param {{damage: number}} consequence
 * @param {{message: ChatMessage, lines: string[]}} context
 */
async function resolveVacuum(actor, consequence, { message, lines }) {
	const saved = cardOutcome(cardState(message)).success === true;
	lines.push(...(await vacuumDamage(actor, saved ? halve(consequence.damage) : consequence.damage)));
}

/**
 * Air again (p342): the vacuum's damage stops and its uninterrupted total starts over; the character breathes once they
 * can.
 * @param {Actor} actor
 */
export async function endVacuum(actor) {
	if (!hazardsOf(actor).vacuum) return;
	await actor.update({ [`flags.${SYSTEM_ID}.${FLAG}.-=vacuum`]: null });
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
 * Give a diver the bends, or end them once decompressed (p351).
 * @param {Actor} actor
 * @param {boolean} on
 */
export async function setBends(actor, on) {
	if (on) {
		await actor.update({ [`flags.${SYSTEM_ID}.${FLAG}.bends`]: true });
		await addStatus(actor, "stunned");
		return;
	}
	if (!hazardsOf(actor).bends) return;
	await actor.update({ [`flags.${SYSTEM_ID}.${FLAG}.-=bends`]: null });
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
	const lines = [
		...(await fireRoundEnds(scene, rolls)),
		...(await gasRoundEnds(scene)),
		...(await lightRoundEnds(scene))
	];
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
 * Put out a fire or a burning character, or wash off acid (p336, p339).
 * @param {string} uuid A fire's Region or an actor.
 */
async function tend(uuid) {
	const document = fromUuidSync(uuid);
	if (!document) return;
	const fire = document.documentName === "Region" ? document.getFlag(SYSTEM_ID, FLAG) : null;
	const hazards = fire ? null : hazardsOf(document);
	// Nothing lowers thermite's fire, and rolling doesn't lower white phosphorus' (p307, p315; M81).
	const lasting = fire ? fire.lasting ?? "" : hazards?.burning?.lasting ?? "";
	const name = fire?.name ?? document.name;
	const methods = [...(fire || hazards?.burning ? Object.keys(FIRE_DOUSING) : []), ...(hazards?.burning ? ["roll"] : [])]
		.filter((method) => lowersFire(lasting, method));
	if (hazards?.acid.length) methods.push("wash");
	// Air back for one in a vacuum, a pressure tank for the bends (p342, p351; M115).
	if (hazards?.vacuum) methods.push("air");
	if (hazards?.bends) methods.push("decompress");
	if (!methods.length) {
		if (lasting) warn("spycraft.quirks.cantPutOut", { name });
		return;
	}
	const form = await formDialog("hazard-tend", {
		methodOptions: methods.map((value) => ({ value, label: t(`spycraft.area.tend.${value}`) }))
	}, t("spycraft.area.tendTitle", { name }), { label: t("spycraft.area.tendButton"), icon: "fa-solid fa-bucket", okIcon: "fa-solid fa-bucket", width: 380 });
	if (!form || !methods.includes(form.method)) return;
	if (form.method === "air" || form.method === "decompress") {
		if (form.method === "air") await endVacuum(document);
		else await setBends(document, false);
		return postHazardCard(t("spycraft.area.tendTitle", { name: document.name }), [t(`spycraft.environment.tended.${form.method}`, { name: document.name })]);
	}
	const times = Math.max(1, Math.trunc(num(form.times)) || 1);
	const lines = [];
	const rolls = [];
	const lower = async (damage) => {
		let value = damage;
		for (let index = 0; index < times; index++) {
			if (form.method === "roll" || form.method === "wash") value = halve(value);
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
		if (!document) continue;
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
async function openHazardTool() {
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
 * @param {{lines: string[]}} context
 */
async function resolveBreath(actor, consequence, { lines }) {
	lines.push(...(await startSuffocating(actor)));
}

/**
 * Whether a character can breathe where they are: not underwater without air (an air supply, or worn air such as a
 * SCUBA tank's, p234), unless at home there (aquatic, p448).
 * @param {Actor} actor
 * @returns {boolean}
 */
function canBreathe(actor) {
	// A construct never needs to (p449; M115).
	if (actor.system?.construct) return true;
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
 * @returns {Promise<string[]>}
 */
async function startSuffocating(actor) {
	const result = suffocation({ special: targetKind(actor) === "special", stage: "failed" });
	const hazards = hazardsOf(actor);
	hazards.breath = { ...hazards.breath, suffocating: true };
	await actor.update({
		...(result.vitality !== undefined ? actor.system.healthUpdate("vitality", result.vitality) : {}),
		[`flags.${SYSTEM_ID}.${FLAG}`]: hazards
	});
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
	// A construct never breathes, so never drowns (p449; M115).
	if (!actor || hasCondition(actor, "dead") || actor.system?.construct) return [];
	await addStatuses(actor, ["underwater", "holdingBreath"].filter((id) => !actor.statuses.has(id)));
	if (!canBreathe(actor)) return startSuffocating(actor);
	return [];
}

/**
 * The round after a failed breath save (p351): a character who can breathe does, and stops holding their breath;
 * one who can't drops to 0 wounds (a player or special character) and starts dying.
 * @param {Actor} actor
 * @returns {Promise<string[]>}
 */
async function suffocationRound(actor) {
	const hazards = hazardsOf(actor);
	if (!hazards.breath?.suffocating) return [];
	// A noose stays tight until the hold ends (p181; M90).
	hazards.breath = freshBreath({ noose: hazards.breath.noose, pin: hazards.breath.pin });
	// Read before the fresh breath is saved: it keeps the noose, the one part of the breath canBreathe reads.
	if (canBreathe(actor)) {
		await saveHazards(actor, hazards);
		await removeStatuses(actor, ["holdingBreath"]);
		return [t("spycraft.area.breathes", { name: actor.name })];
	}
	const result = suffocation({ special: targetKind(actor) === "special", stage: "stillAirless" });
	await actor.update({
		...(result.wounds !== undefined && actor.system.wounds ? actor.system.healthUpdate("wounds", result.wounds) : {}),
		[`flags.${SYSTEM_ID}.${FLAG}`]: hazards
	});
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

