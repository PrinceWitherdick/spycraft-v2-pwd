/**
 * M74: final attacks and special strikes. Pure parts; module/actions/strikes.js is the Foundry side. Page numbers are
 * PDF pages (printed page + 2).
 * - Final attacks a feat gives as the character's count begins (Darting Weapon, Follow-Up Shot, Two-Hit Combo,
 *   Two-Weapon Basics, p178–190), with the weapons each may be made with, and their −2 for 1 full round: until the
 *   character's count comes round again (the `fullRound` duration).
 * - Two-Weapon Basics' final attack comes from whichever of two 1-handed weapons was attacked with fewer times this
 *   round (p178).
 * - Hurricane Kick's 5 kicks split among adjacent opponents (p188).
 * - Dueling Basics' melee attack up to 5 ft. beyond Reach (p180).
 * - Black Palm's exotic poison, which a character suffers only once at a time (p190).
 * - Vitalize's healing hit on a teammate, once a scene each (p189).
 */

import { contagion } from "./contagions.js";

/** The kinds of weapon a final attack from an action may name (module/rules/combat.js attackKind). */
export const FINAL_KINDS = Object.freeze(["unarmed", "melee", "hurled", "firearm", "explosive"]);

/** The tracks a reaction's heal may restore (Vitalize, p189). */
const HEAL_TRACKS = Object.freeze(["vitality", "wounds"]);

/**
 * The marks that last 1 full round and are still in force as a character's count comes round: those set in this
 * round are kept, those set earlier end (p178–190, "for 1 full round").
 * @param {{round?: number|null}[]} marks The character's marks.
 * @param {number} round The round under way.
 * @returns {object[]|null} The marks kept, or null when none ends.
 */
export function fullRoundMarksKept(marks, round) {
	const kept = (marks ?? []).filter((mark) => !(Number.isInteger(mark.round) && mark.round < round));
	return kept.length === (marks ?? []).length ? null : kept;
}

/**
 * The weapons a final attack from an action may be made with: those ready of the kinds it names, and unarmed when it
 * names that kind (Two-Hit Combo, p190).
 * @param {{id: string, kind: string}[]} ready The weapons held ready (module/rules/feat-rules.js armedWith).
 * @param {string[]} kinds
 * @returns {{weapons: object[], unarmed: boolean}}
 */
export function finalChoices(ready, kinds) {
	return { weapons: (ready ?? []).filter((weapon) => kinds.includes(weapon.kind)), unarmed: kinds.includes("unarmed") };
}

/**
 * The weapon and opponent of a reaction's plain final attack (F-112). The attacker's own reactions strike with the
 * weapon the card's attack was made with: Cleave's and Snap Shot's "same weapon against another opponent" (p179, p184),
 * Remiss's and Double Twirl's "same opponent with the same weapon" (p180), Brawling Supremacy's unarmed hit (p187). The
 * target's (Combat Instincts, p174) strike back at the attacker with a weapon of their own, chosen as for an action's.
 * @param {{side?: string, trigger?: string}} rule
 * @param {string|null} cardWeapon The id of the weapon the card's attack was made with; null unarmed.
 * @param {string[]} ready The ids of the weapons the reacting character holds ready.
 * @param {object} [options]
 * @param {boolean} [options.clubbing=false] The card's attack clubbed with a shotgun (This… is my Boom Stick!, p185): the
 *   attack again with "the same weapon" is the same melee attack, so a Cleave's is a club's, not a shot (p179).
 * @returns {{weapon: string|null|undefined|false, aim: "attacker"|"target"|null, club: boolean}} The weapon's id, null
 *   unarmed, undefined to be chosen (module/actions/feat-rules.js finalWeapon), false when the card's weapon is no
 *   longer ready; whom to aim at: the card's attacker, its target, or whoever the user targets; and whether it clubs.
 */
export function reactionAttack(rule, cardWeapon, ready, { clubbing = false } = {}) {
	if ((rule?.side ?? "attacker") === "target") return { weapon: undefined, aim: "attacker", club: false };
	const aim = rule?.trigger === "miss" ? "target" : null;
	if (!cardWeapon) return { weapon: null, aim, club: false };
	const weapon = (ready ?? []).includes(cardWeapon) ? cardWeapon : false;
	return { weapon, aim, club: Boolean(clubbing && weapon) };
}

/**
 * Two-Weapon Basics (p178): armed with two different 1-handed weapons, the final attack is made with whichever was
 * attacked with fewer times this round; on a tie the player chooses.
 * @param {{id: string, hands: number, kind: string}[]} ready The weapons held ready.
 * @param {string[]} attacks The ids of the weapons the round's attacks were made with, one entry an attack.
 * @returns {object[]} The weapons it may be made with: none when the character holds fewer than two.
 */
export function offHandWeapons(ready, attacks) {
	const oneHanded = (ready ?? []).filter((weapon) => weapon.id && weapon.hands === 1 && weapon.kind !== "unarmed");
	if (oneHanded.length < 2) return [];
	const count = (weapon) => (attacks ?? []).filter((id) => id === weapon.id).length;
	const fewest = Math.min(...oneHanded.map(count));
	return oneHanded.filter((weapon) => count(weapon) === fewest);
}

/**
 * Hurricane Kick's split (p188): how many of the trick's attacks go to each opponent. The first opponent, the one the
 * attack was aimed at, takes whatever the others don't, at least 1; the others take what the player asked, kept to
 * whole numbers of at least 0.
 * @param {number} total The trick's attacks.
 * @param {number[]} asked The attacks asked for each opponent after the first.
 * @returns {number[]|null} The split, the first opponent's count first, or null when the others take them all.
 */
export function splitAttacks(total, asked) {
	const others = (asked ?? []).map((value) => Math.max(0, Math.trunc(Number(value) || 0)));
	const given = others.reduce((sum, value) => sum + value, 0);
	if (given > total - 1) return null;
	return [total - given, ...others];
}

/**
 * How far past a melee attacker's Reach the target stands, in feet: 0 within it, a shared square included. Unknown
 * without a distance.
 * @param {number|null|undefined} feet
 * @param {number} reach
 * @returns {number|undefined}
 */
export function reachGap(feet, reach) {
	if (feet === null || feet === undefined || !Number.isFinite(Number(feet))) return undefined;
	return Math.max(0, Number(feet) - (Number(reach) || 5));
}

/**
 * Whether a character is still immune to a poison that strikes once at a time (Black Palm, p190): while it runs on them,
 * and until they heal all the damage it did, the drained condition included. Damage and drained levels they already had
 * when it struck (`before`) aren't its, so only what's above them counts.
 * @param {object} input
 * @param {boolean} input.running The poison is running on them.
 * @param {boolean} input.marked They suffered it.
 * @param {number} input.attributeDamage Temporary damage to the attribute it hurts.
 * @param {number} input.drained Levels drained.
 * @param {{attributeDamage?: number, drained?: number}} [input.before] What they had as it struck.
 * @returns {boolean}
 */
export function poisonImmune({ running, marked, attributeDamage = 0, drained = 0, before = {} }) {
	if (running) return true;
	return Boolean(marked) && (attributeDamage > (before.attributeDamage ?? 0) || drained > (before.drained ?? 0));
}

/**
 * Whether a once-a-scene-per-target use may go to a target (Vitalize, p189): the record holds the targets used on in
 * the scene it names.
 * @param {{scene: string, targets: string[]}|null|undefined} record
 * @param {string} scene The scene's epoch.
 * @param {string} target The target's key.
 * @returns {boolean}
 */
export function usedOnThisScene(record, scene, target) {
	return Boolean(record && record.scene === scene && (record.targets ?? []).includes(target));
}

/**
 * The record after a use on a target: this scene's targets, the target added.
 * @param {{scene: string, targets: string[]}|null|undefined} record
 * @param {string} scene
 * @param {string} target
 * @returns {{scene: string, targets: string[]}}
 */
export function withTargetUsed(record, scene, target) {
	const targets = record?.scene === scene ? record.targets ?? [] : [];
	return { scene, targets: [...new Set([...targets, target])] };
}

/**
 * What's wrong with a rule's M74 fields, for the pack tests:
 * - an action's final attack weapons (`finalKinds`), the off-hand pick (`otherWeapon`), the count it must be taken on
 *   (`ownCount`) and Surge of Speed's mark (`surge`);
 * - a trick's split among opponents (`split`), hit without damage (`noDamage`) and teammate target (`allies`);
 * - a reaction's poison, healing and Smash (`poison`, `heal`, `oncePerTarget`, `smash`).
 * @param {object} rule
 * @returns {string[]}
 */
export function strikeProblems(rule) {
	const problems = [];
	if (rule.finalKinds !== undefined && !(rule.kind === "action" && rule.finalAttack && Array.isArray(rule.finalKinds)
		&& rule.finalKinds.length && rule.finalKinds.every((kind) => FINAL_KINDS.includes(kind)))) {
		problems.push("finalKinds names the weapon kinds of an action's final attack");
	}
	if (rule.otherWeapon !== undefined && !(rule.otherWeapon === true && rule.kind === "action" && rule.finalAttack)) {
		problems.push("otherWeapon goes on an action's final attack");
	}
	if (rule.ownCount !== undefined && !(rule.ownCount === true && rule.kind === "action")) problems.push("ownCount is true, on an action");
	if (rule.surge !== undefined && !(rule.surge === true && rule.kind === "action" && rule.extraHalf)) problems.push("surge marks an extra half action");
	if (rule.split !== undefined && !(rule.split === true && rule.kind === "trick" && Number(rule.attacks) > 1)) {
		problems.push("split goes on a trick of several attacks");
	}
	if (rule.noDamage !== undefined && !(rule.noDamage === true && rule.kind === "trick")) problems.push("noDamage is true, on a trick");
	if (rule.allies !== undefined && !(rule.allies === true && rule.kind === "trick")) problems.push("allies is true, on a trick");
	const reactionOnly = ["poison", "heal", "smash", "oncePerTarget"].filter((key) => rule[key] !== undefined);
	if (reactionOnly.length && !(rule.kind === "reaction" && rule.attack === false)) problems.push(`${reactionOnly.join(", ")} make a reaction that isn't an attack`);
	if (rule.poison !== undefined && !contagion(rule.poison)) problems.push(`unknown poison ${rule.poison}`);
	if (rule.heal !== undefined && !(rule.heal && typeof rule.heal === "object" && Object.keys(rule.heal).length
		&& Object.keys(rule.heal).every((track) => HEAL_TRACKS.includes(track)))) problems.push("a heal gives vitality or wounds");
	if (rule.oncePerTarget !== undefined && rule.oncePerTarget !== "scene") problems.push(`odd once-per-target ${rule.oncePerTarget}`);
	if (rule.smash !== undefined && rule.smash !== true) problems.push("smash is true");
	return problems;
}
