/**
 * The targeting readout (module/actions/targeting.js): what a plain Standard
 * Attack with each weapon would need against a target, which weapon looks
 * best, and where the line and labels go on the map. Pure functions with no
 * Foundry dependency. Page numbers are PDF page indexes (printed page + 2).
 */

/**
 * The attack modifiers the readout names: what the weapon, the map and the
 * conditions add (p329–351). The attacker's own standing bonuses (BAB, the
 * attribute, Size, a forte) are only in the total. A feat's modifier is named
 * by its feat whatever its label.
 */
const SITUATIONAL_LABELS = Object.freeze([
	"untrained", "range", "recoil", "intoMelee", "outOfMelee", "inaccurate", "massive", "reach", "aim", "brace", "flanking",
	"target", "conditions", "campaign", "quality", "ammo", "guidance"
]);

/**
 * What a readout row can warn of; keys under spycraft.targeting.flags.
 * - outOfRange: past the weapon's maximum range (p227);
 * - outOfReach: a melee weapon beyond the attacker's Reach (p329);
 * - empty: no shots loaded (p225);
 * - lockOn: a self-guided weapon with no lock takes −20 (p302);
 * - indirectOnly: fires only at a square out of sight (p302);
 * - trainedOnly: the trained only quality forbids an untrained attack (p304);
 * - underwater: only unarmed, melee and explosive attacks can be made underwater (p351);
 * - tooSmall: a self-guided weapon takes on nothing smaller than Large (p302);
 * - guidanceBlind: its guidance can't find the vehicle: radar a ground vehicle, sonar one out of the water (p293).
 */
export const TARGET_FLAGS = Object.freeze([
	"outOfRange", "outOfReach", "empty", "lockOn", "indirectOnly", "trainedOnly", "underwater", "tooSmall", "guidanceBlind"
]);

/** The flags that keep a weapon from making this attack at all: all but lockOn, which only costs −20. */
const BLOCKING_FLAGS = Object.freeze(TARGET_FLAGS.filter((flag) => flag !== "lockOn"));

/**
 * The natural roll an attack needs to hit (p329–331): the DC less the bonus.
 * @param {number} bonus
 * @param {number|null} dc
 * @returns {number|null}
 */
export const neededRoll = (bonus, dc) => (dc == null ? null : dc - bonus);

/**
 * The chance a d20 attack check hits (p329–331), before action dice: every
 * natural that reaches the DC. A natural 1 or 20 is no automatic miss or hit
 * (p98–99, module/rules/checks.js resolveCheck).
 * @param {number} bonus
 * @param {number|null} dc
 * @returns {number|null} 0 to 1.
 */
export function hitChance(bonus, dc) {
	const need = neededRoll(bonus, dc);
	if (need == null) return null;
	return Math.min(20, Math.max(0, 21 - Math.max(1, need))) / 20;
}

/**
 * The modifiers worth naming on a readout row: those that count, aren't 0,
 * and come from the situation or a feat.
 * @param {{label: string, value: number, applied?: boolean, name?: string}[]} modifiers assembleAttack's.
 * @returns {{label: string, name: string|null, value: number}[]}
 */
export function situationTags(modifiers) {
	return (modifiers ?? [])
		.filter((modifier) => modifier.applied !== false && modifier.value && (modifier.name || SITUATIONAL_LABELS.includes(modifier.label)))
		.map((modifier) => ({ label: modifier.label, name: modifier.name ?? null, value: modifier.value }));
}

/**
 * @typedef {object} AttackEstimate
 * @property {string} id           The weapon's id, or "" unarmed.
 * @property {string} name
 * @property {string} kind         attackKindOf: "unarmed", "melee", "hurled", "firearm" or "explosive".
 * @property {number} bonus        The attack bonus.
 * @property {number|null} defense The target's Defense, without cover.
 * @property {number} cover        The Defense its cover adds.
 * @property {{rises: number, coverStep: number}} [coverRules] What moves other cover chosen: the target's rises, and the
 *   steps the attacker sees through (module/actions/attack-dialog.js).
 * @property {object[]} modifiers  assembleAttack's.
 * @property {{increments: number, penalty: number}|null} range Range increments, for a ranged attack.
 * @property {number|null} maxFeet Its maximum range, for a ranged attack.
 * @property {string[]} flags      TARGET_FLAGS.
 */

/**
 * One weapon's line in the readout. With the Defense withheld (a GC's
 * choice, module/actions/targeting.js), the row keeps the bonus and what goes
 * into it but has no DC, roll needed or chance.
 * @param {AttackEstimate} estimate
 * @param {object} [options]
 * @param {boolean} [options.showDefense=true]
 * @returns {{id: string, name: string, bonus: number, dc: number|null, defense: number|null, cover: number,
 *   need: number|null, chance: number|null, tags: object[], flags: string[], usable: boolean}} `need` is null
 *   both with no DC and when no natural roll reaches it, the chance then 0.
 */
export function readoutRow(estimate, { showDefense = true } = {}) {
	const { id, name, bonus, cover = 0, range = null, flags = [] } = estimate;
	const defense = showDefense ? estimate.defense : null;
	const dc = defense == null ? null : defense + cover;
	const chance = hitChance(bonus, dc);
	const need = neededRoll(bonus, dc);
	const tags = situationTags(estimate.modifiers).map((tag) => (tag.label === "range" && range ? { ...tag, increments: range.increments } : tag));
	return {
		id, name, bonus, dc, defense, cover,
		// The natural roll to show: none past 20, since a natural 20 is no automatic hit, and at least 1.
		need: need == null || need > 20 ? null : Math.max(1, need),
		chance: chance == null ? null : Math.round(chance * 100),
		tags,
		flags: [...flags],
		usable: !flags.some((flag) => BLOCKING_FLAGS.includes(flag))
	};
}

/**
 * The row to suggest: the usable one most likely to hit, then the higher
 * bonus, then the first listed.
 * @param {{bonus: number, chance: number|null, usable: boolean}[]} rows
 * @returns {number} Its index, or -1 if none is usable.
 */
export function bestRow(rows) {
	let best = -1;
	rows.forEach((row, index) => {
		if (!row.usable) return;
		if (best < 0) return void (best = index);
		const other = rows[best];
		if ((row.chance ?? -1) > (other.chance ?? -1) || ((row.chance ?? -1) === (other.chance ?? -1) && row.bonus > other.bonus)) best = index;
	});
	return best;
}

/**
 * @param {{x: number, y: number}} a
 * @param {{x: number, y: number}} b
 * @returns {{x: number, y: number}} Halfway between.
 */
export const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * The line from one token to another, trimmed to start and end at their
 * edges so it doesn't cover either.
 * @param {{x: number, y: number}} a       The attacker's center.
 * @param {{x: number, y: number}} b       The target's center.
 * @param {number} insetA                  How far to trim from the attacker's end.
 * @param {number} insetB                  How far to trim from the target's end.
 * @returns {{from: {x: number, y: number}, to: {x: number, y: number}}|null} Null when the tokens touch or overlap.
 */
export function lineBetween(a, b, insetA, insetB) {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const length = Math.hypot(dx, dy);
	if (length <= insetA + insetB) return null;
	const ux = dx / length;
	const uy = dy / length;
	return { from: { x: a.x + ux * insetA, y: a.y + uy * insetA }, to: { x: b.x - ux * insetB, y: b.y - uy * insetB } };
}

/**
 * @typedef {{x: number, y: number, width: number, height: number}} Rect
 */

/**
 * Where a readout goes on one side of its target: level with the token's top
 * beside it, or centred on it above or below.
 * @param {Rect} bounds The target's bounds on the canvas.
 * @param {{width: number, height: number}} size The readout's size on the canvas.
 * @param {number} gap
 * @param {"right"|"left"|"below"|"above"} side
 * @returns {Rect}
 */
export function readoutRect(bounds, { width, height }, gap, side) {
	const centred = bounds.x + bounds.width / 2 - width / 2;
	const at = {
		right: { x: bounds.x + bounds.width + gap, y: bounds.y },
		left: { x: bounds.x - gap - width, y: bounds.y },
		below: { x: centred, y: bounds.y + bounds.height + gap },
		above: { x: centred, y: bounds.y - gap - height }
	}[side];
	return { ...at, width, height };
}

/**
 * Whether a line segment crosses a rectangle (Liang–Barsky clipping).
 * @param {{x: number, y: number}} a
 * @param {{x: number, y: number}} b
 * @param {Rect} rect
 * @returns {boolean}
 */
export function segmentHitsRect(a, b, rect) {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	let low = 0;
	let high = 1;
	for (const [p, q] of [[-dx, a.x - rect.x], [dx, rect.x + rect.width - a.x], [-dy, a.y - rect.y], [dy, rect.y + rect.height - a.y]]) {
		if (p === 0) {
			if (q < 0) return false;
			continue;
		}
		const r = q / p;
		if (p < 0) low = Math.max(low, r);
		else high = Math.min(high, r);
		if (low > high) return false;
	}
	return true;
}

/**
 * Where a target's readout goes: beside it on the side away from the attacker,
 * then away above or below, then the other two sides, taking the first that
 * fits the view without crossing the line; failing all, the first.
 * @param {object} input
 * @param {Rect} input.bounds                      The target's bounds on the canvas.
 * @param {{width: number, height: number}} input.size The readout's size on the canvas.
 * @param {number} input.gap
 * @param {{x: number, y: number}} input.attacker  The line's start, the attacker's center.
 * @param {Rect|null} [input.view]                 The part of the canvas on screen.
 * @returns {Rect}
 */
export function placeReadout({ bounds, size, gap, attacker, view = null }) {
	const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
	const across = attacker.x <= center.x ? ["right", "left"] : ["left", "right"];
	const upDown = attacker.y <= center.y ? ["below", "above"] : ["above", "below"];
	const candidates = [across[0], upDown[0], upDown[1], across[1]].map((side) => readoutRect(bounds, size, gap, side));
	const inView = (rect) => !view || (rect.x >= view.x && rect.y >= view.y
		&& rect.x + rect.width <= view.x + view.width && rect.y + rect.height <= view.y + view.height);
	return candidates.find((rect) => inView(rect) && !segmentHitsRect(attacker, center, rect)) ?? candidates[0];
}
