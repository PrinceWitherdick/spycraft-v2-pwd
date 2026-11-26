/**
 * Conditions at a glance (M155): which statuses the token HUD offers and in what order, what a condition does as a
 * list of short lines built from its numbers in CONDITIONS (so the words can't drift from the rules), the rounds a
 * timed one has left, the rounds typed when one is added by hand, and the part conditions play in a character's
 * Defense, Initiative, saves and attacks. Pure functions; page numbers are PDF pages (printed page + 2).
 */
import { CONDITIONS, FIGHT_END_STATUSES } from "./conditions.js";
import { conditionBars } from "./turn-panel.js";

/** The conditions the book defines, in the book's (alphabetical) order (p342–344). */
export const BOOK_CONDITIONS = Object.freeze([
	"baffled", "bleeding", "blinded", "bound", "buried", "crouched", "dazed", "dead", "deafened", "destroyed", "drained",
	"drunk", "dying", "enraged", "entangled", "exhausted", "fatigued", "fixated", "flanked", "flatFooted", "frenzied",
	"frightened", "held", "helpless", "hidden", "incompetent", "invisible", "mute", "nauseated", "paralyzed", "pinned",
	"prone", "reeling", "shaken1", "shaken2", "shaken3", "shaken4", "sickened", "sleeping", "sprawled", "stunned",
	"terrified", "unconscious", "vulnerable"
]);

/** The two stances that change Defense, which the token HUD offers after the conditions (p359, p363). */
export const HUD_STANCES = Object.freeze(["fightDefensively", "totalDefense"]);

/** What the token HUD lists, in order: the book's conditions, then the stances. The system's marks stay off it. */
export const HUD_STATUSES = Object.freeze([...BOOK_CONDITIONS, ...HUD_STANCES]);

/**
 * Whether the token HUD lists a status.
 * @param {string} id
 * @returns {boolean}
 */
export const onHud = (id) => HUD_STATUSES.includes(id);

/**
 * Every status id in the order it's registered: the HUD's first, in their order, then the marks as CONDITIONS has them.
 * @returns {string[]}
 */
export const statusOrder = () => [...HUD_STATUSES, ...Object.keys(CONDITIONS).filter((id) => !onHud(id))];

/** The page each status is defined on: the book's conditions on p342–344, the marks where their rule is. */
export const CONDITION_PAGES = Object.freeze({
	...Object.fromEntries(["baffled", "bleeding", "blinded", "bound", "buried", "crouched", "dazed", "dead", "deafened", "destroyed", "drained"].map((id) => [id, 342])),
	...Object.fromEntries(["drunk", "dying", "enraged", "entangled", "exhausted", "fatigued", "fixated", "flanked"].map((id) => [id, 343])),
	...Object.fromEntries(BOOK_CONDITIONS.slice(BOOK_CONDITIONS.indexOf("flatFooted")).map((id) => [id, 344])),
	fightDefensively: 359, totalDefense: 363, suppressed: 358, readyStanceHit: 187, revealedShooter: 323, broken: 449,
	catchPhrase: 408, alternateIdentity: 27, defenseBoost: 64, smashDefense: 367, firmpointGunner: 295, portGunner: 297,
	smokeLight: 353, smokeModerate: 353, smokeDense: 353, burning: 339, holdingBreath: 351, airSupply: 351, underwater: 351,
	braced: 356, concentrating: 103, extraction: 150, retreat: 150, rout: 150, surrender: 150,
	cheapShotStr: 357, cheapShotDex: 357, cheapShotCon: 357, cheapShotInt: 357, cheapShotWis: 357, cheapShotCha: 357, cheapShotSpeed: 357,
	atemi: 190, mentalLeap: 80, noFear: 83, fakeIt: 36, undermined: 207, taunted: 363, blackCat: 191,
	balancing: 108, climbing: 115, swimming: 120, treading: 120, stimulated: 285, euphoric: 352, frozen: 108, tumbleFailed: 111,
	quaking: 403, dazzled: 214
});

/** The number fields of a condition's effects, in the order a tooltip lists them. */
const NUMBERS = Object.freeze(["attack", "meleeAttack", "skill", "save", "damage", "initiative", "fluid", "speed", "dodge", "defense", "targetDefense", "error", "threatCost"]);

/** The keyed number fields, and the data key each entry's key goes under. */
const KEYED = Object.freeze([["attributes", "attribute"], ["attackAttributes", "attribute"], ["skillAttributes", "attribute"], ["saves", "save"], ["tags", "tag"], ["caps", "tag"], ["aimedCaps", "tag"]]);

/** Opponents' bonuses against the character, by kind of attack, and each one's line. */
const ATTACKERS = Object.freeze({ all: "attackersAll", melee: "attackersMelee", ranged: "attackersRanged", adjacentMelee: "attackersAdjacentMelee", rangedFar: "attackersRangedFar", inMelee: "attackersInMelee" });

/** Flags that need no number, each a line of its own. The movement and action bars come from conditionBars. */
const FLAGS = Object.freeze(["vulnerable", "loseDex", "speedHalf", "noTake", "halfSkills", "noSkills", "noHold", "noDice"]);

/**
 * Add the number fields of `extra` to those of `effects`, for a held status whose effect carries numbers of its own
 * (a doubled Cheap Shot's, an Atemi's; module/actions/conditions.js statusAdds).
 * @param {object} effects
 * @param {object[]} adds
 * @returns {object}
 */
function withAdds(effects, adds) {
	const total = { ...effects };
	for (const extra of adds ?? []) {
		if (!extra || typeof extra !== "object") continue;
		for (const key of NUMBERS) if (extra[key]) total[key] = (total[key] ?? 0) + Number(extra[key]);
		for (const [key] of [...KEYED, ["attackers"]]) {
			if (!extra[key]) continue;
			const own = { ...(total[key] ?? {}) };
			for (const [name, value] of Object.entries(extra[key])) own[name] = (own[name] ?? 0) + (Number(value) || 0);
			total[key] = own;
		}
	}
	return total;
}

/**
 * When a status ends of itself, as the system takes it off: with the round, the scene or the fight; null when it
 * lasts until removed (or for the rounds it was given).
 * @param {string} id
 * @returns {"round"|"scene"|"fight"|null}
 */
export function conditionEnds(id) {
	const condition = CONDITIONS[id];
	if (!condition) return null;
	if (condition.endsWithRound) return "round";
	if (condition.endsWithScene) return "scene";
	return FIGHT_END_STATUSES.includes(id) ? "fight" : null;
}

/**
 * What a condition does, from its entry in CONDITIONS (p342–344 and the marks' own pages): one line per number, flag
 * and bar, each a key under spycraft.conditionTips.lines (or, for `bar`, under spycraft.turnPanel.bars) and its data;
 * the conditions it brings with it; when it ends of itself; and its page. Numbers stay numbers, for the caller to sign.
 * @param {string} id
 * @param {object} [options]
 * @param {object[]} [options.adds=[]] Numbers the held status adds to its own (its effect's `adds` flag).
 * @returns {{lines: {key: string, data: object}[], implies: string[], ends: "round"|"scene"|"fight"|null, page: number|null}|null}
 */
export function conditionTip(id, { adds = [] } = {}) {
	const condition = CONDITIONS[id];
	if (!condition) return null;
	const effects = withAdds(condition.effects ?? {}, adds);
	const lines = [];
	const line = (key, data = {}) => lines.push({ key, data });
	for (const key of NUMBERS) if (Number(effects[key])) line(key, { value: Number(effects[key]) });
	for (const [key, name] of KEYED) {
		for (const [entry, value] of Object.entries(effects[key] ?? {})) if (Number(value)) line(key, { value: Number(value), [name]: entry });
	}
	for (const [kind, key] of Object.entries(ATTACKERS)) if (Number(effects.attackers?.[kind])) line(key, { value: Number(effects.attackers[kind]) });
	if (effects.smoke) line("smoke", { value: effects.smoke });
	for (const key of FLAGS) if (effects[key]) line(key);
	// Shaken IV's surcharge is every die: none may be spent at all (p344).
	if (effects.diceSurcharge === Infinity) line("noDice");
	else if (effects.diceSurcharge > 0) line("diceSurcharge", { value: effects.diceSurcharge });
	if (Number.isFinite(effects.finalAttacks)) line("finalAttacks", { value: effects.finalAttacks });
	if (effects.rage) line(effects.rage === "character" ? "rageCharacter" : "rageOpponent");
	for (const attribute of effects.noAttributes ?? []) line("noAttribute", { attribute });
	for (const tag of effects.noTags ?? []) line("noTag", { tag });
	for (const check of effects.noChecks ?? []) line("noCheck", { check });
	for (const entry of effects.loseDexUnder ?? []) line("loseDexUnder", { skill: entry.skill, ranks: entry.ranks });
	for (const bar of conditionBars(effects)) line("bar", { bar: bar.key, actions: [...(bar.actions ?? [])] });
	return { lines, implies: [...(condition.implies ?? [])], ends: conditionEnds(id), page: CONDITION_PAGES[id] ?? null };
}

/**
 * The whole rounds a timed status has left, or null for one with no end. In a fight Foundry counts a rounds duration
 * down in rounds (`remaining`); otherwise what's left is read in seconds against the round's length.
 * @param {{units?: string, remaining?: number, secondsRemaining?: number}|null|undefined} duration The effect's duration.
 * @param {object} [options]
 * @param {boolean} [options.temporary=true] Whether the effect has an end at all (ActiveEffect#isTemporary).
 * @param {number} [options.roundTime=0] Seconds in a round (CONFIG.time.roundTime).
 * @returns {number|null}
 */
export function roundsLeft(duration, { temporary = true, roundTime = 0 } = {}) {
	if (!temporary || !duration) return null;
	const units = duration.units ?? "rounds";
	if ((units === "rounds" || units === "turns") && Number.isFinite(duration.remaining)) return Math.max(0, Math.ceil(duration.remaining));
	if (roundTime > 0 && Number.isFinite(duration.secondsRemaining)) return Math.max(0, Math.ceil(duration.secondsRemaining / roundTime));
	return null;
}

/**
 * The rounds typed beside a condition added by hand, or null for "until removed": a whole number of 1 or more.
 * @param {string|number|null|undefined} value
 * @returns {number|null}
 */
export function handRounds(value) {
	const rounds = Math.floor(Number(String(value ?? "").trim() || 0));
	return Number.isFinite(rounds) && rounds >= 1 ? rounds : null;
}

/**
 * The part conditions play in a character's numbers, for the sheet's line under its conditions: Defense, Initiative,
 * each save, and each kind of attack, leaving out those they don't touch. Defense's part takes in a Dex bonus lost to
 * being vulnerable and the stances' dodge bonuses (p342–344, p359, p363; module/rules/character.js defenseParts).
 * Attacks' parts aren't in the sheet's attack bonuses: the attack check adds them (module/rules/combat.js
 * attackConditionPenalty).
 * @param {object} parts
 * @param {number} [parts.defense]
 * @param {number} [parts.initiative]
 * @param {Record<string, number>} [parts.saves] By save key.
 * @param {Record<string, number>} [parts.attacks] By kind: unarmed, melee, ranged.
 * @returns {{key: string, group: "defense"|"initiative"|"save"|"attack", value: number}[]}
 */
export function conditionNumbers({ defense = 0, initiative = 0, saves = {}, attacks = {} } = {}) {
	const entries = [
		{ key: "defense", group: "defense", value: defense },
		{ key: "initiative", group: "initiative", value: initiative },
		...Object.entries(saves).map(([key, value]) => ({ key, group: "save", value })),
		...Object.entries(attacks).map(([key, value]) => ({ key, group: "attack", value }))
	];
	return entries.map((entry) => ({ ...entry, value: Number(entry.value) || 0 })).filter((entry) => entry.value !== 0);
}

/** Every line key conditionTip gives under spycraft.conditionTips.lines (a `bar` line reads spycraft.turnPanel.bars). */
export const TIP_LINE_KEYS = Object.freeze([
	...NUMBERS, ...KEYED.map(([key]) => key), ...Object.values(ATTACKERS), "smoke", ...FLAGS,
	"diceSurcharge", "finalAttacks", "rageOpponent", "rageCharacter", "noAttribute", "noTag", "noCheck", "loseDexUnder"
]);
