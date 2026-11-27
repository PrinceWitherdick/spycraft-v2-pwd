/**
 * Ammunition in play: the shots in a weapon, the reloads left, firing and
 * reloading, and what special ammunition does to an attack. Pure functions
 * with no Foundry dependency. Page numbers are PDF page indexes (printed page
 * + 2).
 *
 * An ammo code such as "30M5" says the weapon holds 30 shots and comes with 5
 * reloads (p225, p321). For a magazine, belt or drum each reload refills the
 * weapon; for an internal supply (S) the reloads are loose shots, loaded a few
 * at a time. That full complement is the weapon's stockpile, and more
 * stockpiles can be bought as ammunition items (p322).
 */

import { wholeNumber } from "./modifiers.js";

/** Loose shots one Reload action puts into a single-fed weapon (p361). */
export const SINGLE_FEED_RELOAD = 3;

/**
 * The half actions a Reload takes: 1, or what slow loading says, e.g. SLD (2) (p304, p361).
 * @param {{code: string, param?: string}[]} [qualities]
 * @returns {number}
 */
export function reloadHalves(qualities = []) {
	const slow = Number.parseInt(qualities.find((quality) => quality.code === "SLD")?.param ?? "", 10);
	return Number.isFinite(slow) && slow > 1 ? slow : 1;
}

/**
 * @typedef {object} AmmoOption  One code from parseAmmo (module/rules/gear-codes.js).
 * @property {string} code
 * @property {number} shots
 * @property {string} type     "magazine", "supply", "belt" or "drum".
 * @property {number} reloads
 */

/**
 * @typedef {object} AmmoState
 * @property {boolean} tracked   False for a weapon with no ammo code, which never runs out.
 * @property {string} code
 * @property {string} feed
 * @property {number} capacity  Shots the weapon holds.
 * @property {number} loaded    Shots in it now.
 * @property {number} reloads   Full reloads left in the stockpile that came with it.
 * @property {number[]} partials Partly used magazines, belts or drums from that stockpile, set aside.
 */

/**
 * @typedef {object} AmmoSource  A stockpile a weapon loads from.
 * @property {number} reloads   Full magazines, belts or drums; loose shots for an internal supply.
 * @property {number[]} partials Partly used magazines, belts or drums, by the shots left in each.
 */

/**
 * The code a weapon was picked with; several codes offer a choice (p225).
 * @param {AmmoOption[]} options
 * @param {number} [index=0]
 * @returns {AmmoOption|null} Null when the weapon lists none.
 */
export function chosenAmmo(options, index = 0) {
	return options?.[index] ?? options?.[0] ?? null;
}

/**
 * Whole, positive shot counts from stored data.
 * @param {unknown} list
 * @returns {number[]}
 */
const cleanPartials = (list) => (Array.isArray(list) ? list.map((value) => Math.trunc(Number(value))).filter((value) => value > 0) : []);

/** The ammunition stockpiles an NPC carries per weapon (p447): a standard NPC 1, a special NPC 3. */
export const NPC_STOCKPILES = Object.freeze({ standard: 1, special: 3 });

/**
 * The stockpiles an NPC carries for each weapon (p447; M125): 1 for a standard NPC or 3 for a special one, and the
 * extra stockpiles the GC bought with XP (1 XP per 2). The book doesn't share the extras out, so each weapon carries
 * them.
 * @param {{special?: boolean, extra?: number}} npc
 * @returns {number}
 */
export function npcStockpiles({ special = false, extra = 0 } = {}) {
	return (special ? NPC_STOCKPILES.special : NPC_STOCKPILES.standard) + wholeNumber(extra);
}

/**
 * A weapon's ammunition now. A stored count of null means full, so a weapon
 * starts loaded with its whole stockpile, or the stockpiles an NPC carries.
 * @param {AmmoOption|null} option
 * @param {{shots?: number|null, reloads?: number|null, partials?: number[], stockpiles?: number}} [stored]
 *   `stockpiles`: how many stockpiles a full one holds (npcStockpiles), 1 by default.
 * @returns {AmmoState}
 */
export function ammoState(option, { shots = null, reloads = null, partials = [], stockpiles = 1 } = {}) {
	if (!option) return { tracked: false, code: "", feed: "", capacity: 0, loaded: 0, reloads: 0, partials: [] };
	const clamp = (value, max) => Math.max(0, Math.min(max, Math.trunc(value)));
	return {
		tracked: true,
		code: option.code,
		feed: option.type,
		capacity: option.shots,
		loaded: shots == null ? option.shots : clamp(shots, option.shots),
		reloads: reloads == null ? option.reloads * wholeNumber(stockpiles, { min: 1 }) : Math.max(0, Math.trunc(reloads)),
		partials: cleanPartials(partials).map((value) => Math.min(value, option.shots))
	};
}

/**
 * The reloads in some stockpiles of a weapon's ammunition (p322).
 * @param {AmmoOption|null} option
 * @param {number} stockpiles
 * @returns {number}
 */
export function stockpileReloads(option, stockpiles) {
	return option ? option.reloads * Math.max(0, stockpiles) : 0;
}

/**
 * Fire some shots.
 * @param {number} loaded
 * @param {number} shots
 * @returns {{loaded: number, enough: boolean}} What's left, and whether there were enough.
 */
export function fireShots(loaded, shots) {
	return { loaded: Math.max(0, loaded - shots), enough: shots <= loaded };
}

/**
 * Take what's in a weapon back to the stockpile it came from: loose shots go
 * back with the rest, a full magazine counts as a reload again, and a partly
 * used one is set aside to load later.
 * @param {{feed: string, capacity: number, loaded: number}} weapon
 * @param {AmmoSource} source
 * @returns {AmmoSource}
 */
export function unload({ feed, capacity, loaded }, source) {
	const partials = cleanPartials(source.partials);
	if (loaded <= 0) return { reloads: source.reloads, partials };
	if (feed === "supply") return { reloads: source.reloads + loaded, partials };
	if (loaded >= capacity) return { reloads: source.reloads + 1, partials };
	return { reloads: source.reloads, partials: [...partials, loaded] };
}

/**
 * Shots left in a stockpile, loose or in magazines, for a sheet.
 * @param {{feed: string, capacity: number}} weapon
 * @param {AmmoSource} source
 * @returns {number}
 */
export function sourceShots({ feed, capacity }, source) {
	const partials = cleanPartials(source.partials).reduce((sum, shots) => sum + shots, 0);
	return (feed === "supply" ? source.reloads : source.reloads * capacity) + partials;
}

/**
 * The Reload action (p361). A single-fed weapon takes up to 3 loose shots.
 * A magazine, belt or drum weapon takes a full one, or the fullest partly
 * used one when no full one is left; the one coming out goes back to its
 * stockpile. Loading a different stockpile first takes out what was loaded.
 * A speedloader fills a single-fed revolver in one Reload (p321).
 * @param {object} input
 * @param {string} input.feed
 * @param {number} input.capacity
 * @param {number} input.loaded
 * @param {AmmoSource} input.from     The stockpile to load from.
 * @param {AmmoSource|null} [input.current] The stockpile loaded now, when it's a different one.
 * @param {boolean} [input.speedloader=false]
 * @returns {{loaded: number, from: AmmoSource, current: AmmoSource|null}|null} The weapon's shots and both
 *   stockpiles after; null when nothing would change.
 */
export function reload({ feed, capacity, loaded, from, current = null, speedloader = false }) {
	const same = !current;
	const source = { reloads: from.reloads, partials: cleanPartials(from.partials) };
	if (feed === "supply") {
		// Changing ammunition means emptying the weapon first.
		const start = same ? loaded : 0;
		const added = Math.min(speedloader ? capacity : SINGLE_FEED_RELOAD, capacity - start, source.reloads);
		if (added <= 0) return null;
		return {
			loaded: start + added,
			from: { ...source, reloads: source.reloads - added },
			current: same ? null : unload({ feed, capacity, loaded }, current)
		};
	}
	if (same && loaded >= capacity) return null;
	let next;
	let shots;
	if (source.reloads > 0) {
		shots = capacity;
		next = { ...source, reloads: source.reloads - 1 };
	} else {
		const best = Math.max(0, ...source.partials);
		// Swapping for a magazine with no more in it gains nothing.
		if (!best || (same && best <= loaded)) return null;
		const index = source.partials.indexOf(best);
		shots = best;
		next = { ...source, partials: source.partials.filter((_, other) => other !== index) };
	}
	const out = { feed, capacity, loaded };
	return same
		? { loaded: shots, from: unload(out, next), current: null }
		: { loaded: shots, from: next, current: unload(out, current) };
}

/**
 * Special ammunition (p322–323): what each kind does to an attack made with
 * it. Numbers the sheet applies; `reminder` names what's left to the table.
 * - `ap`: armor-piercing it gives, or adds to one the attack has already;
 * - `loseAp`: the attack loses armor-piercing; `drMultiplier`: the target's DR is multiplied;
 * - `extraDice`: damage dice added to a hit; `types`: the damage types it deals instead;
 * - `takedownOver`: more damage than this gains the takedown quality;
 * - `rangeScale`: the range increment is multiplied; `rangeIncrements`: the maximum range changes by this many increments;
 * - `attack`: an untyped attack bonus; `autofireGear`: a gear bonus with Autofire;
 * - `halveDodgeSize`: the target's dodge and Size bonuses to Defense are halved;
 * - `damageScale`: the damage is multiplied; `apFixed`: the attack's armor-piercing becomes this;
 * - `singleFailure`: a target fails at most 1 Damage save, however badly (low-explosive, p323);
 * - `lethalOnError`: the action dice an opponent spends to make an erring attack lethal (non-lethal, p323);
 * - `sharpshooter`: Sharpshooter Basics for the attack, if the attacker hasn't the feat (shot, p323);
 * - `blank`, `shot`, `rockSalt`, `matchGrade`: rules with their own functions below.
 * High-explosive, HEAT and beehive rounds deal explosive damage (Table 4.62's footnote, p277). What
 * fills an area on the map (beehive, chemical, cluster, gas, illumination, smoke, white phosphorus,
 * incendiary and shot's splash) is module/rules/areas.js's.
 */
export const AMMO_KINDS = Object.freeze({
	standard: {},
	armorPiercing: { ap: { base: 3, step: 2 } },
	apds: {},
	// Armor-piercing incendiary prints no armor-piercing quality of its own (p322): only the critical's fire (Q17; M147).
	api: {},
	beehive: { types: ["explosive"] },
	blank: { loseAp: true, blank: true },
	chemical: {},
	cluster: {},
	// A flash-bang round prints its own flash and bang damage (Table 4.62), which works as a flash-bang grenade's.
	flashBang: {},
	flechette: { halveDodgeSize: true },
	frangible: { loseAp: true, drMultiplier: 2, rangeIncrements: -2 },
	gas: {},
	heat: { types: ["explosive"] },
	highExplosive: { types: ["explosive"] },
	illumination: { rangeScale: 0.5, types: ["fire"], damageScale: 2, apFixed: 30 },
	jhp: { loseAp: true, drMultiplier: 2, extraDice: "1d4" },
	lowExplosive: { types: ["explosive"], singleFailure: true },
	matchGrade: { matchGrade: true },
	nonLethal: { types: ["subdual"], takedownOver: 10, lethalOnError: 2 },
	rockSalt: { rockSalt: true },
	sabotBullet: { ap: { base: 10, step: 5 } },
	sabotShell: { rangeScale: 1.5 },
	shot: { attack: 1, shot: true, sharpshooter: true },
	smoke: {},
	tracer: { autofireGear: 2, reminder: "tracer" },
	whitePhosphorus: { reminder: "whitePhosphorus" }
});

/**
 * Shot's temporary feat (p323): Sharpshooter Basics for that attack only (the book's "Sharpshooting Basics"), as its
 * rules read with a ranged weapon (p182): cover a step less, and the target's Size bonus to Defense halved.
 */
export const SHOT_FEAT = Object.freeze({ name: "Sharpshooter Basics", effects: Object.freeze({ coverStep: 1, halveSizeDefense: true }) });

/**
 * A round's effects for an attacker: shot lends Sharpshooter Basics to one who hasn't the feat (p323).
 * @param {object} effects An AMMO_KINDS entry.
 * @param {boolean} holdsFeat The attacker has Sharpshooter Basics already.
 * @returns {object}
 */
export function roundEffects(effects, holdsFeat) {
	return effects?.sharpshooter && !holdsFeat ? { ...effects, ...SHOT_FEAT.effects } : effects;
}

/** Hot-loaded and subsonic ammunition (p316, p321). */
export const AMMO_LOADS = Object.freeze(["", "hot", "subsonic"]);

/**
 * The kind of ammunition a name describes, as the ammunition table names
 * them (Table 4.62, p274). Sabot differs for shells and bullets.
 * @param {string} name
 * @param {string} [availableFor=""]
 * @returns {{kind: string, load: string}}
 */
export function ammoKind(name, availableFor = "") {
	const text = String(name ?? "").toLowerCase();
	const has = (pattern) => pattern.test(text);
	const load = has(/hot-?load/) ? "hot" : has(/subsonic/) ? "subsonic" : "";
	const kind = has(/incendiary|\bapi\b/) ? "api"
		: has(/\bapds\b/) ? "apds"
		: has(/armou?r-?piercing/) ? "armorPiercing"
		: has(/sabot/) ? (/shotgun/i.test(availableFor) || has(/shotgun|shell/) ? "sabotShell" : "sabotBullet")
		: has(/beehive/) ? "beehive"
		: has(/\bblank/) ? "blank"
		: has(/chemical/) ? "chemical"
		: has(/cluster/) ? "cluster"
		: has(/flash/) ? "flashBang"
		: has(/flechette/) ? "flechette"
		: has(/frangible/) ? "frangible"
		: has(/\bgas\b/) ? "gas"
		: has(/\bheat\b/) ? "heat"
		: has(/high explosive|\bhe\b/) ? "highExplosive"
		: has(/illumination/) ? "illumination"
		: has(/hollow point|\bjhp\b/) ? "jhp"
		: has(/low-?explosive/) ? "lowExplosive"
		: has(/match grade/) ? "matchGrade"
		: has(/non-?lethal/) ? "nonLethal"
		: has(/rock salt/) ? "rockSalt"
		: has(/^shot\b|\bshot \(/) ? "shot"
		: has(/smoke/) ? "smoke"
		: has(/tracer/) ? "tracer"
		: has(/white phosphorus|\bwp\b/) ? "whitePhosphorus"
		: "standard";
	return { kind, load };
}

/**
 * Table 4.81: hot-loaded and subsonic damage by cartridge (p318). A null
 * subsonic damage can't be made subsonic; `natural` ones already are, so
 * they deal their usual damage.
 */
export const HOT_LOAD = Object.freeze({
	"4.6×30mm": { hot: "2d4+2 (AP 5)", subsonic: "1d6 (AP 2)" },
	"5.7×28mm": { hot: "1d12 (AP 5)", subsonic: "1d6+1 (AP 2)" },
	".25 ACP": { hot: "1d6+1", subsonic: null },
	".32 ACP": { hot: "1d8 (AP 1)", subsonic: null },
	".357 SIG": { hot: "2d6+2", subsonic: "2d4+1" },
	".380 ACP": { hot: "1d8+2", subsonic: null },
	"9×18mm Makarov": { hot: "1d8+2", subsonic: null },
	"9×18mm Improved": { hot: "2d6 (AP 1)", subsonic: "1d8+1" },
	"9mmP": { hot: "1d12 (AP 1)", subsonic: "1d10" },
	".38 Super": { hot: "1d12", subsonic: "1d10" },
	".40 S&W": { hot: "2d6 (AP 1)", subsonic: "1d10+1" },
	"10mm ACP": { hot: "2d6+2 (AP 2)", subsonic: "1d12" },
	".45 ACP": { hot: "1d12 (AP 2)", subsonic: null, natural: true },
	".50 Action Express": { hot: "3d6+2 (AP 3)", subsonic: "4d4" },
	".17 HMR": { hot: "2d4+1 (AP 3)", subsonic: "1d6" },
	".22 LR": { hot: "1d6+1", subsonic: null, natural: true },
	".22 Magnum": { hot: "2d4+1 (AP 3)", subsonic: "1d4+2" },
	".32 S&W": { hot: "1d6+1", subsonic: null, natural: true },
	".357 Magnum": { hot: "3d4+2 (AP 1)", subsonic: "3d4" },
	".38 Special": { hot: "1d10 (AP 1)", subsonic: null, natural: true },
	".41 Magnum": { hot: "3d4+1 (AP 1)", subsonic: "1d12" },
	".44 Magnum": { hot: "3d4+2 (AP 2)", subsonic: "1d12+1" },
	".44-40": { hot: "2d6+2 (AP 2)", subsonic: "3d4" },
	".45 Long Colt": { hot: "1d12", subsonic: null, natural: true },
	".454 Casull": { hot: "3d6+3 (AP 3)", subsonic: "2d8" },
	".455 British Service": { hot: "1d10", subsonic: null, natural: true },
	".500 Magnum": { hot: "4d4+2 (AP 4)", subsonic: "2d8+1" }
});

/**
 * A cartridge's name with spacing, dots and case set aside, since the pick
 * tables write them loosely ("9mm P", ".357 SiG", "40 S&W").
 * @param {string} text
 * @returns {string}
 */
const cartridgeKey = (text) => String(text ?? "").toLowerCase().replace(/(\d)\s*[x*]\s*(\d)/g, "$1×$2").replace(/[\s.]/g, "");

/**
 * The Table 4.81 cartridge a weapon fires, from its name: the pick tables
 * name each model with its cartridge, e.g. "Glock 17, 9mm P".
 * @param {string} name
 * @returns {string|null}
 */
export function cartridgeOf(name) {
	const text = cartridgeKey(name);
	const matches = Object.keys(HOT_LOAD).filter((cartridge) => text.includes(cartridgeKey(cartridge)));
	return matches.sort((a, b) => cartridgeKey(b).length - cartridgeKey(a).length)[0] ?? null;
}

/**
 * The damage a hot-loaded or subsonic round deals, from Table 4.81.
 * @param {string} load  "hot" or "subsonic".
 * @param {string|null} cartridge
 * @returns {{damage: string|null, allowed: boolean}} `damage` null keeps the weapon's own;
 *   `allowed` false when the cartridge can't be loaded that way.
 */
export function loadDamage(load, cartridge) {
	if (!load) return { damage: null, allowed: true };
	const row = cartridge ? HOT_LOAD[cartridge] : null;
	if (!row) return { damage: null, allowed: false };
	if (load === "hot") return { damage: row.hot, allowed: true };
	return { damage: row.subsonic, allowed: row.subsonic !== null || Boolean(row.natural) };
}

/** A weapon firing hot-loaded rounds errs on 1 more (p319; M146). */
export const HOT_LOAD_ERROR = 1;

/**
 * What a round's load adds to the error range of an attack made with it (p319; M146): hot-loaded rounds widen it by 1.
 * A cartridge Table 4.81 doesn't list can't be hot-loaded (loadDamage's `allowed`), so its rounds fire as standard.
 * @param {string} load "", "hot" or "subsonic".
 * @param {object} [options]
 * @param {boolean} [options.allowed=true] The cartridge can be loaded that way (loadDamage).
 * @returns {number}
 */
export function loadError(load, { allowed = true } = {}) {
	return load === "hot" && allowed ? HOT_LOAD_ERROR : 0;
}

/**
 * Armor-piercing after ammunition (p322–323): armor-piercing and sabot rounds
 * give it or add to it; blank, frangible and hollow-point rounds take it away.
 * @param {number|"all"|null} ap The attack's own.
 * @param {object} effects      An AMMO_KINDS entry.
 * @returns {number|"all"|null}
 */
export function ammoAp(ap, effects) {
	if (effects.loseAp) return null;
	if (effects.apFixed) return effects.apFixed;
	if (!effects.ap) return ap;
	if (ap === "all") return ap;
	return ap ? ap + effects.ap.step : effects.ap.base;
}

/**
 * How much of its damage a blank deals at a distance (p322): all of it in the
 * same square, half adjacent, a quarter within 10 ft., none beyond.
 * @param {number|null} distance In feet; unknown counts as adjacent.
 * @returns {number}
 */
export function blankFraction(distance) {
	if (distance == null) return 0.5;
	if (distance <= 0) return 1;
	if (distance <= 5) return 0.5;
	if (distance <= 10) return 0.25;
	return 0;
}

/**
 * Shot's damage at range (p323): 1d4 less per range increment after the
 * second, e.g. 5d4, 5d4, 4d4, 3d4, 2d4. It never drops below one die.
 * @param {string} formula
 * @param {number} increments The range increment the target is in.
 * @returns {string}
 */
export function shotDamage(formula, increments) {
	const drop = Math.max(0, increments - 2);
	if (!drop) return formula;
	return String(formula).replace(/(\d+)d4/, (_, count) => `${Math.max(1, Number(count) - drop)}d4`);
}

/**
 * Rock salt (p323): lethal damage and 1d10 stress within 10 ft., subdual and
 * 1d6 stress farther off.
 * @param {number|null} distance In feet; unknown counts as close.
 * @returns {{types: string[], stress: string}}
 */
export function rockSalt(distance) {
	return distance == null || distance <= 10 ? { types: ["lethal"], stress: "1d10" } : { types: ["subdual"], stress: "1d6" };
}

/**
 * A range increment after ammunition changes it (p323): sabot shells add
 * half, rounded up to 5 ft.; illumination rounds halve it, rounded down.
 * @param {number|null} increment
 * @param {number} [scale=1]
 * @returns {number|null}
 */
export function scaledIncrement(increment, scale = 1) {
	if (!increment || scale === 1) return increment;
	return scale > 1 ? Math.ceil((increment * scale) / 5) * 5 : Math.floor(increment * scale);
}

/**
 * The columns a round replaces on its weapon: launcher, mortar, cannon and
 * gatling rounds print their own damage, error/threat and qualities
 * (Table 4.62, p274); bullets and shells leave theirs blank.
 * @param {{damage?: string, errorThreat?: string, qualities?: string}} ammunition
 * @returns {{damage: string|null, errorThreat: string|null, qualities: string|null}}
 */
export function ammoColumns(ammunition) {
	const filled = (text) => {
		const value = String(text ?? "").trim();
		return value && !/^[—–-]*(\/[—–-]*)?$/.test(value) ? value : null;
	};
	const damage = filled(ammunition?.damage);
	return {
		// "Per contagion" and the like name no dice.
		damage: damage && /\d+d\d+|^\d+$/.test(damage) ? damage : null,
		errorThreat: filled(ammunition?.errorThreat),
		qualities: filled(ammunition?.qualities)
	};
}

/**
 * Match grade's calculated shot (p323): the Wisdom modifier, when positive,
 * with an aimed and braced Standard Attack.
 * @param {object} input
 * @param {boolean} input.calculated
 * @param {boolean} input.aim
 * @param {boolean} input.brace
 * @param {string} input.action
 * @param {number} input.wisMod
 * @returns {number}
 */
export function matchGradeBonus({ calculated, aim, brace, action, wisMod }) {
	return calculated && aim && brace && action === "standardAttack" ? Math.max(0, wisMod) : 0;
}

/* -------------------------------------------- */
/*  M146: a set loading order                    */
/* -------------------------------------------- */

/**
 * The magazines or tubes an ammo code prints: "6+6S40" is two of 6 (the Truvelo Neostead, p312; M146), anything else
 * one of all its shots.
 * @param {AmmoOption|null} option
 * @returns {number[]}
 */
export function ammoTubes(option) {
	if (!option) return [];
	const match = String(option.code ?? "").match(/^(\d+(?:\+\d+)+)/);
	return match ? match[1].split("+").map(Number) : [option.shots];
}

/**
 * Switching between a twin-magazine weapon's magazines (p312; M146): a free action with the weapon's proficiency, a
 * half action without.
 * @param {boolean} trained
 * @returns {"free"|"half"}
 */
export const magazineSwitchTime = (trained) => (trained ? "free" : "half");

/** Turning a revolving grenade launcher's cylinder to fire a round out of its order takes a half action (p316; M146). */
export const CYLINDER_TURN = "half";

/**
 * The rounds in a cylinder, the next to fire first (p316; M146). The order is kept as loaded, and firing only counts the
 * shots down, so the rounds left are the last `loaded` of it; a cylinder loaded before its order was kept (or full as it
 * came) has the weapon's one loaded kind in the chambers the order doesn't cover.
 * @param {string[]|null|undefined} chambers The order as stored: each round's stockpile, "" for the one it came with.
 * @param {number} loaded The shots in it now.
 * @param {string} [fallback=""] The stockpile of a round the order doesn't cover.
 * @returns {string[]}
 */
export function cylinderRounds(chambers, loaded, fallback = "") {
	const count = Math.max(0, Math.trunc(Number(loaded) || 0));
	if (!count) return [];
	const kept = (chambers ?? []).map((id) => String(id ?? "")).slice(-count);
	return [...Array(count - kept.length).fill(String(fallback ?? "")), ...kept];
}

/**
 * Rounds of one stockpile loaded behind those already in the cylinder (p316; M146): a mixed cylinder isn't emptied to
 * load another kind.
 * @param {string[]} rounds cylinderRounds'.
 * @param {string} id The stockpile loaded from.
 * @param {number} added Shots put in.
 * @returns {string[]}
 */
export function loadCylinder(rounds, id, added) {
	return [...(rounds ?? []), ...Array(Math.max(0, Math.trunc(Number(added) || 0))).fill(String(id ?? ""))];
}

/**
 * Turn a cylinder so the first round of a stockpile fires next (p316; M146), the rest keeping their order around it.
 * @param {string[]} rounds cylinderRounds'.
 * @param {string} id
 * @returns {string[]|null} Null when no round of it is loaded, or it's next already.
 */
export function turnCylinder(rounds, id) {
	const index = (rounds ?? []).indexOf(String(id ?? ""));
	if (index <= 0) return null;
	return [...rounds.slice(index), ...rounds.slice(0, index)];
}

/**
 * A cylinder's rounds as runs of one stockpile, in firing order, for a sheet: [{id, count}].
 * @param {string[]} rounds
 * @returns {{id: string, count: number}[]}
 */
export function cylinderRuns(rounds) {
	const runs = [];
	for (const id of rounds ?? []) {
		if (runs.length && runs.at(-1).id === id) runs.at(-1).count += 1;
		else runs.push({ id, count: 1 });
	}
	return runs;
}
