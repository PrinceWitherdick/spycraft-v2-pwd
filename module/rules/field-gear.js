/**
 * Gear in the field (M49): what holsters, slings and grips do to readying a
 * weapon, the sights and goggles that see in the dark, spotting armor worn
 * under clothes, medical gear, acid, the grapple gun and the flare gun, the
 * armor that changes the body's rules, and heavy weapons that must be braced,
 * mounted or assembled. Pure functions with no Foundry globals. Page numbers
 * are PDF page indexes (printed page + 2).
 */

import { LOADS } from "./gear.js";
import { AMBIENT_LIGHT, ambientLight } from "./map-reading.js";
import { TIME_UNITS } from "./time.js";

/* -------------------------------------------- */
/*  What a gear item is                          */
/* -------------------------------------------- */

/**
 * The field gear kinds a gear item may be set to (module/rules/gear-kinds.js):
 * - goggles, worn hands-free with their optics (p279). Field glasses and cameras take the same optics, but they're
 *   looked through, not worn, so they don't change what the character sees;
 * - the medical gear that changes a character at once or for a time, and acid (p285);
 * - the grapple gun, its winch model, and the flare gun (p285);
 * - the flashlight, shone in someone's eyes (p214; M145);
 * - the laser designator, which paints a target for a laser-guided attack's Aims (p279, p302; M146).
 */
export const FIELD_GEAR_KINDS = Object.freeze([
	"goggles", "atropine", "antibiotic", "antivenin", "stimulant", "bloodExpander", "liquidSkin", "acid", "grappleGun", "grappleWinch", "flareGun",
	"flashlight", "laserDesignator"
]);

/** Each field gear kind's name as the packs print it, the winch model ahead of the standard grapple gun. */
const FIELD_GEAR_NAMES = Object.freeze([
	["goggles", /^goggles\b/i],
	["atropine", /atropine/i],
	["antibiotic", /antibiotic shot/i],
	["antivenin", /antivenin shot/i],
	["stimulant", /stimulant shot/i],
	["bloodExpander", /blood expander/i],
	["liquidSkin", /liquid skin/i],
	["acid", /^acid\b/i],
	["grappleWinch", /^grapple gun\b.*\bwinch/i],
	["grappleGun", /^grapple gun\b/i],
	["flareGun", /^flare gun\b/i],
	["flashlight", /^flashlight\b/i],
	["laserDesignator", /^laser designator\b/i]
]);

/**
 * What field gear an item's name says it is.
 * @param {string} name
 * @returns {string|null} One of FIELD_GEAR_KINDS.
 */
export function fieldGearKind(name) {
	const text = String(name ?? "").trim();
	return FIELD_GEAR_NAMES.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

/* -------------------------------------------- */
/*  Readying a weapon                            */
/* -------------------------------------------- */

/** How long readying a weapon from where it's carried takes, as the `readyTime` effect writes it (p318–321). */
export const READY_TIMES = Object.freeze({ 1: "half", 2: "full" });

/**
 * What the upgrades installed in a weapon do to readying it and to its use in
 * the dark and on the ground, from the "item" effects they and the weapon's own
 * rules give (module/rules/gear-rules.js upgradeEffects):
 * - `readyTime`: 2 when readying it from a holdout holster or sheath or a
 *   concealment case takes a full action (p318–321), 1 for a half action;
 * - `readyCount`: what each readying does to the Initiative Count (a concealed
 *   holster or sheath's −2);
 * - `firstReadyCount`: what the first readying each combat does to it (a
 *   tactical sling's +4, a custom grip's or handle's +2);
 * - `sights`: the optics that see in the dark (night vision, thermal, p319–321);
 * - `bipodBrace`: Brace as a free action while prone or on a flat surface (p318);
 * - `tripodBrace`: set up as a half action to count as Braced without a stable surface (p321);
 * - `assemblyActions`: the half actions it takes to assemble or take apart (a mortar, p317);
 * - `mountOnly`: fired only from its integral tripod or mounted on a vehicle (an automatic grenade launcher,
 *   Table 4.57 Ω, p272).
 * @param {object} effects
 * @returns {{readyTime: "half"|"full"|null, readyCount: number, firstReadyCount: number, sights: string[], bipod: boolean,
 *   tripod: boolean, assembly: number, mountOnly: boolean}}
 */
export function weaponHandling(effects = {}) {
	return {
		readyTime: READY_TIMES[Math.min(2, Math.max(0, Math.trunc(Number(effects.readyTime) || 0)))] ?? null,
		readyCount: Math.trunc(Number(effects.readyCount) || 0),
		firstReadyCount: Math.trunc(Number(effects.firstReadyCount) || 0),
		sights: [...new Set((effects.sights ?? []).filter((sight) => SIGHTS.includes(sight)))],
		bipod: Boolean(effects.bipodBrace),
		tripod: Boolean(effects.tripodBrace),
		assembly: Math.max(0, Math.trunc(Number(effects.assemblyActions) || 0)),
		mountOnly: Boolean(effects.mountOnly)
	};
}

/**
 * What readying a stowed weapon costs a combatant (p358, p318–321): a full action
 * from a holdout holster or sheath or a concealment case, which can't be free;
 * otherwise the Draw action's half action, free once a round beside a movement
 * action (Incidental, p354).
 * @param {object} input
 * @param {"half"|"full"|null} [input.readyTime] The weapon's (weaponHandling).
 * @param {boolean} input.moving The character takes a movement action this round.
 * @param {boolean} input.incidentalUsed An Incidental action already went free this round.
 * @returns {"free"|"half"|"full"}
 */
export function readyCost({ readyTime = null, moving, incidentalUsed }) {
	if (readyTime === "full") return "full";
	return moving && !incidentalUsed ? "free" : "half";
}

/**
 * What readying a stowed weapon does to the Initiative Count (p318–321): each
 * readying's change, and the first readying in a combat's.
 * @param {{readyCount?: number, firstReadyCount?: number}} handling
 * @param {boolean} first This is its first readying this combat.
 * @returns {number}
 */
export function readyCountChange(handling, first) {
	return (handling?.readyCount ?? 0) + (first ? handling?.firstReadyCount ?? 0 : 0);
}

/* -------------------------------------------- */
/*  Seeing in the dark                           */
/* -------------------------------------------- */

/**
 * What helps a character see in the dark: low-light vision (p450), a night
 * vision sight or goggles (p319), a thermal sight or goggles (p321).
 */
export const SIGHTS = Object.freeze(["lowLight", "nightVision", "thermal"]);

/** The optics goggles may carry, each working as the standalone sight (p279). Telescopic vision sees no better in the dark. */
export const GOGGLE_OPTICS = Object.freeze(["nightVision", "telescopic", "thermal"]);

/** Light levels from darkest (Table 5.14, p353), and those darker than moderate. */
const LIGHT_ORDER = Object.keys(AMBIENT_LIGHT);
const DARK = LIGHT_ORDER.slice(0, LIGHT_ORDER.indexOf("moderate"));

/**
 * The light level a sight leaves (Table 5.14, p353):
 * - low-light vision ignores every level but None (p450);
 * - night vision amplifies faint light; in twilight (dim) or brighter it shuts
 *   down, and with no light at all it has nothing to amplify (p319);
 * - a thermal sight ignores darkness altogether, but only toward people,
 *   creatures and objects warmer than their surroundings (p321).
 * @param {string} light A key of AMBIENT_LIGHT.
 * @param {string} sight A key of SIGHTS.
 * @param {object} [options]
 * @param {boolean} [options.warm=true] What's looked at is warmer than the scenery, as a living character is.
 * @returns {string} The light level it counts as.
 */
export function lightThrough(light, sight, { warm = true } = {}) {
	if (!DARK.includes(light)) return light;
	if (sight === "lowLight") return light === "none" ? "none" : "moderate";
	if (sight === "nightVision") return light === "faint" ? "moderate" : light;
	if (sight === "thermal" && warm) return "moderate";
	return light;
}

/**
 * The brightest light level any of a character's sights leaves.
 * @param {string} light
 * @param {string[]} sights
 * @param {object} [options] As for lightThrough.
 * @returns {string}
 */
export function bestLight(light, sights, options = {}) {
	return (sights ?? []).map((sight) => lightThrough(light, sight, options))
		.reduce((best, level) => (LIGHT_ORDER.indexOf(level) > LIGHT_ORDER.indexOf(best) ? level : best), light);
}

/* -------------------------------------------- */
/*  Armor under clothes                          */
/* -------------------------------------------- */

/** What a character may wear over armor to hide it (p227): clothing, or an overcoat or the like. */
export const COVER_LAYERS = Object.freeze(["", "clothing", "overcoat"]);

/** The layer each type of armor needs over it to be hidden (p227); full armor can't be hidden at all. */
const LAYER_NEEDED = Object.freeze({ P: "clothing", M: "overcoat", F: null, "": "clothing" });

/**
 * Whether armor worn shows, from its Notice/Search DC column and what's worn
 * over it (p227):
 * - "obvious": it can't be hidden, and is seen;
 * - "clothing": it is clothing, giving a little protection, and looks like it;
 * - a number followed by "D": disguised as clothing, recognized as armor by a
 *   Notice or Search check against that DC;
 * - a number: hidden by a check against that DC, when worn under a layer of
 *   clothing (partial armor) or an overcoat (moderate armor); otherwise seen.
 * @param {object} input
 * @param {string} input.noticeDc The column as printed.
 * @param {string} [input.armorType] P, M or F; blank for other protective gear.
 * @param {string} [input.under] What's worn over it (COVER_LAYERS).
 * @returns {{state: "none"|"obvious"|"clothing"|"disguised"|"hidden"|"seen", dc: number|null}}
 */
export function armorConcealment({ noticeDc, armorType = "", under = "" }) {
	const text = String(noticeDc ?? "").trim().toLowerCase();
	if (!text || text === "—" || text === "-") return { state: "none", dc: null };
	if (text.startsWith("obvious")) return { state: "obvious", dc: null };
	if (text.startsWith("as clothing")) return { state: "clothing", dc: null };
	const match = text.match(/^(\d+)\s*(d)?$/);
	if (!match) return { state: "none", dc: null };
	const dc = Number(match[1]);
	if (match[2]) return { state: "disguised", dc };
	const needed = armorType in LAYER_NEEDED ? LAYER_NEEDED[armorType] : LAYER_NEEDED[""];
	if (needed === null || COVER_LAYERS.indexOf(under) < COVER_LAYERS.indexOf(needed)) return { state: "seen", dc: null };
	return { state: "hidden", dc };
}

/**
 * Armor's Notice/Search DC column with its upgrades': personal tailoring's +4 and the trauma plates' –2 change a DC,
 * keeping its "D"; armor that's obvious, as clothing or lists nothing stays so (Table 4.14, p235; M198).
 * @param {string} noticeDc The armor's column as printed.
 * @param {string[]} changes Its installed upgrades' columns.
 * @returns {string}
 */
export function upgradedNoticeDc(noticeDc, changes = []) {
	const match = String(noticeDc ?? "").trim().match(/^(\d+)\s*(d?)$/i);
	if (!match) return noticeDc ?? "";
	// A change is signed; a column of its own (a helmet's "obvious") isn't one.
	const change = changes.reduce((sum, text) => {
		const signed = String(text ?? "").trim().match(/^([+\-–−])\s*(\d+)$/);
		return signed ? sum + (signed[1] === "+" ? 1 : -1) * Number(signed[2]) : sum;
	}, 0);
	return `${Math.max(0, Number(match[1]) + change)}${match[2]}`;
}

/** Whether a Notice or Search check may find armor in this state: it's hidden or disguised. */
export const spottable = (concealment) => ["hidden", "disguised"].includes(concealment?.state);

/* -------------------------------------------- */
/*  Medical gear and acid                        */
/* -------------------------------------------- */

/**
 * Medical gear that changes a character at once, each 1 half action to apply (p285): an atropine shot stabilizes the
 * dying, a blood expander stops bleeding, and a liquid skin patch heals vitality, 1d6 the first time a scene on each
 * character and 1d4 after that.
 */
export const MEDICAL_GEAR = Object.freeze({
	atropine: Object.freeze({}),
	// The shots that last (SHOTS, M115).
	antibiotic: Object.freeze({}),
	antivenin: Object.freeze({}),
	stimulant: Object.freeze({}),
	bloodExpander: Object.freeze({}),
	liquidSkin: Object.freeze({ first: "1d6", later: "1d4" })
});

/**
 * Which medical gear an item is.
 * @param {string} kind The item's kind (FIELD_GEAR_KINDS).
 * @returns {keyof MEDICAL_GEAR|null}
 */
export const medicalKind = (kind) => (Object.hasOwn(MEDICAL_GEAR, kind ?? "") ? kind : null);

/* -------------------------------------------- */
/*  Shots that last (p285; M115)                 */
/* -------------------------------------------- */

/**
 * The medical shots that last (p285), each 1 half action on the target:
 * - antibiotic and antivenin: +2 gear with Fortitude saves against disease, or poison, for 1d4 days;
 * - stimulant: for 4 hours the target can't become fatigued or exhausted and has +2 gear with Fortitude saves against
 *   sleep deprivation; when it wears off they're fatigued, and at the start of each 4 hours without sleep they make a
 *   Fortitude save (DC 15 + 1 per earlier save) or fall unconscious for 2d4+4 hours. Two shots in a row help; a third
 *   or later one before proper sleep does nothing.
 */
export const SHOTS = Object.freeze({
	antibiotic: Object.freeze({ against: "disease", lasts: "1d4", unit: "day", bonus: 2 }),
	antivenin: Object.freeze({ against: "poison", lasts: "1d4", unit: "day", bonus: 2 }),
	stimulant: Object.freeze({ lasts: 4 * TIME_UNITS.hour, bonus: 2, most: 2, crashEvery: 4 * TIME_UNITS.hour, crashDc: 15, out: "2d4+4" })
});

/**
 * A character's shots as stored: when each antibiotic or antivenin wears off (world time), and the stimulant's run.
 * @typedef {object} ShotRecord
 * @property {number} [antibiotic]
 * @property {number} [antivenin]
 * @property {{shots: number, until: number, crash: {since: number, saves: number}|null, waking?: number|null}} [stimulant]
 *   Shots since proper sleep, when the last wears off, and the crash after it: when its 4-hour periods began and the
 *   saves made; `waking`, when the crash's knockout ends.
 */

/**
 * What a character's shots add to a save (p285): +2 gear with a Fortitude save against disease (antibiotic) or poison
 * (antivenin) while it lasts, and against sleep deprivation while a stimulant does.
 * @param {ShotRecord|null|undefined} shots
 * @param {object} save
 * @param {string} save.key The save.
 * @param {string[]} [save.against] What it's against (module/rules/contagions.js contagionReasons, a damage type, …).
 * @param {boolean} [save.sleep=false] It's sleep deprivation's save (module/rules/needs.js).
 * @param {number} save.now
 * @returns {number}
 */
export function shotSaveBonus(shots, { key, against = [], sleep = false, now }) {
	if (key !== "fortitude" || !shots) return 0;
	const lasting = (id) => Number.isFinite(shots[id]) && shots[id] > now && against.includes(SHOTS[id].against);
	if (lasting("antibiotic") || lasting("antivenin")) return SHOTS.antibiotic.bonus;
	if (sleep && shots.stimulant?.until > now) return SHOTS.stimulant.bonus;
	return 0;
}

/**
 * A stimulant shot (p285): the first two in a row each give 4 hours from the shot; a third or later one before proper
 * sleep does nothing. A shot taken as a crash runs ends it, the 4 hours starting again.
 * @param {ShotRecord["stimulant"]|null|undefined} record
 * @param {number} now
 * @returns {{record: ShotRecord["stimulant"], works: boolean}}
 */
export function stimulantShot(record, now) {
	const shots = record?.shots ?? 0;
	if (shots >= SHOTS.stimulant.most) return { record: { crash: null, until: 0, ...record, shots: shots + 1 }, works: false };
	return { record: { shots: shots + 1, until: now + SHOTS.stimulant.lasts, crash: null, waking: null }, works: true };
}

/**
 * The crash's Fortitude saves due by now (p285): once the stimulant wears off, one at the start of each 4-hour period
 * without sleep, the first as it wears off, at DC 15 + 1 per earlier save.
 * @param {{since: number, saves: number}|null|undefined} crash
 * @param {number} now
 * @returns {{dc: number, at: number}[]}
 */
export function stimulantCrashDue(crash, now) {
	if (!crash || !Number.isFinite(crash.since) || now < crash.since) return [];
	const periods = Math.floor((now - crash.since) / SHOTS.stimulant.crashEvery) + 1;
	const due = [];
	for (let made = crash.saves ?? 0; made < periods; made++) due.push({ dc: SHOTS.stimulant.crashDc + made, at: crash.since + made * SHOTS.stimulant.crashEvery });
	return due;
}

/**
 * The vitality a liquid skin patch heals (p285).
 * @param {number} earlier Patches already applied to this character this scene.
 * @returns {string}
 */
export const liquidSkinHealing = (earlier) => (earlier > 0 ? MEDICAL_GEAR.liquidSkin.later : MEDICAL_GEAR.liquidSkin.first);

/**
 * One application of acid (p285): 1d6 acid damage per Power Rating, armor-piercing twice the Power Rating.
 * @param {number} power
 * @returns {{formula: string, types: string[], ap: number}|null}
 */
export function acidApplication(power) {
	const rating = Math.trunc(Number(power) || 0);
	if (rating < 1) return null;
	return { formula: `${rating}d6`, types: ["acid"], ap: rating * 2 };
}

/* -------------------------------------------- */
/*  Grapple gun and flare gun                    */
/* -------------------------------------------- */

/**
 * The grapple gun (p285): 1 full action and a standard ranged attack against DC 20 to anchor it. Its rope is then a
 * Climb DC 15 surface going up, or Climb DC 20 or Balance DC 25 going across. Reeling it in takes 2 full actions, or 1
 * for the winch model, whose winch is a free action hauling 1 character 25 ft. a round.
 */
export const GRAPPLE_GUN = Object.freeze({ dc: 20, climbUp: 15, climbAcross: 20, balanceAcross: 25, winchFeet: 25 });

/**
 * The full actions reeling a grapple gun's rope in takes (p285).
 * @param {string} kind The grapple gun's kind: "grappleWinch" for the winch model.
 * @returns {number}
 */
export const reelActions = (kind) => (kind === "grappleWinch" ? 1 : 2);

/**
 * A flashlight shone in someone's eyes (p214; M145): a half-action ranged attack, and a hit costs the target 1 with
 * every action that has the Vision tag. The page gives no time it lasts; it's taken as 1 round, as the light must be
 * shone again to keep it up.
 */
export const FLASHLIGHT = Object.freeze({ time: "half", vision: -1, rounds: 1 });

/**
 * Whether a flashlight's attack hits (p214; M145): a natural 1 misses, as any attack does.
 * @param {{natural: number, total: number, defense: number}} roll
 * @returns {boolean}
 */
export const flashlightHits = ({ natural, total, defense }) => natural > 1 && total >= defense;

/**
 * The flare gun (p285): fired into the night sky, a flare lights a 250 ft. × 250 ft. area as daylight for 1 minute. As
 * a signal it can be seen 5 miles off with a Notice/Awareness or Search/Perception check, DC 20 by day or 15 at night.
 */
export const FLARE = Object.freeze({ side: 250, rounds: 10, signalMiles: 5, signalDc: Object.freeze({ day: 20, night: 15 }) });

/**
 * Whether a scene's darkness makes it night, for the flare gun: Table 5.14's dim or darker.
 * @param {number} darkness 0–1.
 * @returns {boolean}
 */
const atNight = (darkness) => ambientLight({ darkness: Number(darkness) || 0 }) !== "moderate";

/**
 * What a flare does (p285): its light at night, its signal's DC.
 * @param {number} darkness The scene's darkness level, 0–1.
 * @returns {{lights: boolean, radius: number, rounds: number, signalDc: number, miles: number}}
 */
export function flareShot(darkness) {
	const night = atNight(darkness);
	return {
		lights: night, radius: FLARE.side / 2, rounds: FLARE.rounds,
		signalDc: night ? FLARE.signalDc.night : FLARE.signalDc.day, miles: FLARE.signalMiles
	};
}

/* -------------------------------------------- */
/*  Armor that changes the body's rules          */
/* -------------------------------------------- */

/**
 * Whether armor spares its wearer the 1 subdual damage DR leaves when it stops a hit (p332): a red man suit against
 * unarmed and melee attacks, a crash rescue suit against fire and heat (p286–287), by the `bruiseSpared` effect, which
 * lists "melee" or damage types.
 * @param {string[]} spared
 * @param {{against?: string, types?: string[]}} hit
 * @param {string} type The damage type the DR stopped.
 * @returns {boolean}
 */
export function bruiseSpared(spared, hit, type) {
	if (!spared?.length) return false;
	if (spared.includes("melee") && hit?.against === "melee") return true;
	return spared.includes(type);
}

/**
 * The weight a flotation vest's wearer counts for Athletics/Swim's load (p286): 50 lbs. lighter, never below nothing.
 * @param {number} weight Carried weight.
 * @param {number} lighter The `swimLighter` effect.
 * @returns {number}
 */
export const swimWeight = (weight, lighter) => Math.max(0, (Number(weight) || 0) - Math.max(0, Number(lighter) || 0));


/**
 * The load a swimmer counts for Athletics/Swim (Table 2.24, p118): what they carry, less a flotation vest's 50 lbs.
 * @param {{weight: number, load?: string, capacity?: {light: number, medium: number, heavy: number, extreme: number}}|null} carrying
 *   The loadout's carrying part.
 * @param {number} [lighter=0] The `swimLighter` effect.
 * @returns {string|null} One of the loads, or null when the carrying isn't known.
 */
export function swimLoad(carrying, lighter = 0) {
	if (!carrying) return null;
	if (!(lighter > 0) || !carrying.capacity) return carrying.load ?? null;
	const weight = swimWeight(carrying.weight, lighter);
	return LOADS.find((load) => load === "overloaded" || weight <= (carrying.capacity[load] ?? 0));
}

/**
 * What a military flight suit adds to a tied opposed Maneuver check made piloting an aircraft (p286): the wearer's
 * Constitution modifier, if positive.
 * @param {number} conMod
 * @returns {number}
 */
export const flightSuitTieBonus = (conMod) => Math.max(0, Math.trunc(Number(conMod) || 0));

/* -------------------------------------------- */
/*  Heavy weapons                                */
/* -------------------------------------------- */

/** Weapon categories no character may fire unless they're mounted on a tripod or a vehicle (heavy machine guns, p313). */
const MOUNT_ONLY = Object.freeze(["hmg"]);

/**
 * Whether a weapon must be set on its tripod (the braced status) before a character fires it: a heavy machine gun not
 * installed in a vehicle (p313), whose weight includes the tripod, or a weapon whose own rules say so (`mountOnly`: an
 * automatic grenade launcher's integral tripod, Table 4.57 Ω, p272).
 * @param {{category?: string, installedIn?: string, handling?: {mountOnly?: boolean}}} system
 * @returns {boolean}
 */
export const needsMount = (system) => (MOUNT_ONLY.includes(system?.category) || Boolean(system?.handling?.mountOnly)) && !system?.installedIn;

/**
 * What a Brace action costs (p356, p318, p344): a free action while prone, whatever the weapon, or with a bipod rested
 * on a flat surface; otherwise a half action.
 * @param {object} input
 * @param {boolean} [input.bipod=false] A weapon drawn has a bipod.
 * @param {boolean} [input.rested=false] The character is prone, or has a flat surface for it.
 * @param {boolean} [input.prone=false] The character is prone, who braces as a free action (p344).
 * @returns {"free"|"half"}
 */
export const braceCost = ({ bipod = false, rested = false, prone = false }) => (prone || (bipod && rested) ? "free" : "half");

/**
 * Where a weapon assembled or taken apart a half action at a time stands (p317): the half actions spent so far
 * toward the change, and whether it's done.
 * @param {number} needed The weapon's assemblyActions.
 * @param {number} spent Half actions already spent.
 * @returns {{spent: number, left: number, done: boolean}}
 */
export function assemblyProgress(needed, spent) {
	const total = Math.max(0, Math.trunc(Number(needed) || 0));
	const done = Math.min(total, Math.max(0, Math.trunc(Number(spent) || 0)));
	return { spent: done, left: total - done, done: done >= total };
}
