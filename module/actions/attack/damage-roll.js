import { recordCheckChange } from "../../chat/check-card.js";
import { applyOnceRecorded, postDamageCard } from "../../chat/damage-card.js";
import { t, warn } from "../../i18n.js";
import { cardOutcome, coverHitIgnoredOf, coverHitOf } from "../../rules/check-card.js";
import { criticalEffectDice, hitsFor, marginDamage, strafeHits, totalCover } from "../../rules/combat.js";
import { doublesDice } from "../../rules/classes.js";
import { animateHits } from "../animations.js";
import { askText, chooseOption } from "../check.js";
import { firstRound } from "../feat-rules.js";
import { clubStandIn } from "../holds.js";
import { shieldStandIn } from "../shield-bash.js";

/** Rolling a hit's damage from its attack card and posting the damage cards (p331, p363). */

/**
 * Ask which of several targets a Strafe's critical hit lands on (p363).
 * @param {{uuid: string, name: string}[]} targets
 * @returns {Promise<string|null>} The chosen target's uuid, or null if cancelled.
 */
function askCriticalTarget(targets) {
	return chooseOption({ title: t("spycraft.attack.criticalTarget"), options: targets.map((entry) => ({ value: entry.uuid, label: entry.name })) });
}

/**
 * Whether an attack card's check scored a threat or a critical.
 * @param {object} state
 * @returns {boolean}
 */
function threatened(state) {
	const outcome = cardOutcome(state);
	return Boolean(outcome.threat || outcome.critical);
}

/**
 * Whether an attack card's check scored a threat that wasn't activated as a critical hit (Cheap Shot, p68).
 * @param {object} state
 * @returns {boolean}
 */
function unactivatedThreat(state) {
	const outcome = cardOutcome(state);
	return Boolean(outcome.threat) && !outcome.critical && outcome.success === true;
}

/**
 * A hit's sneak attack share (p341): its dice flavored "sneak" and the flat part beside them, at most the hit's total
 * (a scale below 1 or a blank shrinks the whole).
 * @param {Roll} roll
 * @param {object} damage The attack's damage.
 * @returns {number}
 */
function sneakShare(roll, damage) {
	if (!damage.sneak) return 0;
	const dice = roll.dice.filter((die) => die.flavor === "sneak").reduce((sum, die) => sum + (die.total ?? 0), 0);
	return Math.max(0, Math.min(roll.total, dice + (damage.sneakBonus ?? 0)));
}

/**
 * Post a damage card for some rolled hits on one target.
 * @param {object} state        The attack card's state.
 * @param {object} input
 * @param {string} input.formula
 * @param {Roll[]} input.rolls
 * @param {{uuid: string, name: string}|null} input.target
 * @param {number} input.criticalDice
 * @param {string} input.source The attack card's id.
 * @param {{formula: string, types: string[], min?: number, turned?: boolean}} [input.as] A follow-up's own formula
 *   and types, such as rock salt's stress, or a missed hit turned on its attacker (`turned`, Hand of God): plain
 *   damage with none of the weapon's extras, nor the roller's own boosts to its dice.
 * @param {{total: boolean, parts?: {personal: number, scenery: number}}|null} [input.cover] The hit lands on the target's
 *   cover first (p347), with its personal and scenery parts when both are there.
 * @returns {Promise<ChatMessage|null>}
 */
function postHits(state, { formula, rolls, target, criticalDice, source, as = null, cover = null }) {
	const attack = state.attack;
	// A Strafe target may carry damage of its own, worked out at its distance.
	const damage = target?.damage ?? attack.damage;
	const floor = as ? as.min ?? 0 : damage.min ?? 1;
	const hits = rolls.map((roll) => {
		const sneak = as ? 0 : sneakShare(roll, damage);
		return { total: Math.max(floor, roll.total), boosted: false, ...(sneak ? { sneak } : {}) };
	});
	// Non-lethal rounds gain takedown on a hit of more than 10 (p323).
	const takedown = damage.takedownOver != null && hits.some((hit) => hit.total > damage.takedownOver);
	const attacker = fromUuidSync(state.actor);
	const card = {
		attacker: state.actor,
		attackerName: attacker?.name ?? "",
		target: target?.uuid ?? null,
		targetName: target?.name ?? "",
		weapon: attack.ammoName ? `${attack.weapon.name} (${attack.ammoName})` : attack.weapon.name,
		// The weapon's proficiency, for DR against weapons of some proficiencies (Foibles, p51; M80).
		proficiency: attack.featWeapon?.proficiency ?? "",
		// And its category, for abilities that read the weapon dealing it (Dead to Rights' tactical weapons, p74; M109).
		category: attack.featWeapon?.category ?? "",
		// And how it attacks, whose melee damage counts for the attacker's Unbeatable Stance (p182; M151).
		attackKind: attack.kind ?? "",
		formula,
		hits,
		types: damage.types,
		ap: damage.ap,
		against: damage.against,
		criticalDice,
		// Bulletproof and gritty move a critical injury's price against a player or special character (p408–409).
		injuryCost: target?.injuryCost ?? attack.damage.injuryCost ?? 0,
		cover,
		calledShot: damage.trick === "calledShot",
		blast: damage.blast,
		area: damage.area ?? null,
		// Where a hit thrown at a square goes off.
		aim: attack.aim ?? null,
		// A carried item it was aimed at, which saves against it in place of its holder (p331; M117).
		...(attack.aimItem && !as ? { aimItem: attack.aimItem } : {}),
		// The contagion its weapon carried, which may expose the target (p303, p337; M117).
		...(damage.contagion && !as && !attack.aimItem ? { contagion: damage.contagion } : {}),
		qualities: [...damage.qualities, ...(takedown ? ["TKD"] : [])],
		keen: damage.keen,
		subdualDcBonus: damage.subdualDcBonus,
		saveDcBonus: damage.saveDcBonus ?? 0,
		takedownDcBonus: damage.takedownDcBonus ?? 0,
		square: Boolean(damage.square),
		...(damage.splash && !as ? { splash: true } : {}),
		// A flamethrower's unlit spray, whose square may be doused and lit later with its own dice (p315; M146).
		...(damage.unlit && !as ? { unlit: true, fireFormula: damage.fireFormula ?? formula } : {}),
		// A cruise missile in flight it was fired at (p300; M146; module/actions/hang-time.js).
		...(attack.missile && !as ? { missile: attack.missile } : {}),
		sneak: damage.sneak,
		strength: damage.strength,
		muscle: damage.muscle,
		drMultiplier: damage.drMultiplier ?? 1,
		warhead: Boolean(damage.warhead),
		// A damage roll's boosts double by their own rules (Ferocious, Shoot First, Trademark Gear), not the attack check's
		// (p65, p67, p71, p199).
		perDie: damage.doubleBoost || doublesDice(attacker?.system.doubledDice, { damage: attack.improvised ? "improvised" : attack.kind, firstRound: firstRound() })
			|| (attack.improvised && doublesDice(attacker?.system.doubledDice, { damage: attack.kind })) ? 2 : 1,
		// A feat's or trick's saves on a hit (module/actions/feat-rules.js).
		onHit: (damage.onHit ?? []).filter((rule) => (rule.on !== "threat" || threatened(state)) && (rule.on !== "unactivated" || unactivatedThreat(state))),
		// An unarmed hit touches the target, which passes contagious diseases (p337).
		touch: attack.kind === "unarmed",
		// Gun-Fu: what the target's last hit on the attacker dealt, which this hit may deal instead (p86).
		...(attack.vengeance > 0 && !as ? { vengeance: attack.vengeance } : {}),
		// Acid on a threat or critical: the attacker may spend up to 3 action dice to hit that many carried items (p335; M142).
		...(!as && damage.types.includes("acid") && threatened(state) ? { acidThreat: true } : {}),
		source,
		applied: []
	};
	// A follow-up is plain damage of its own, with none of the weapon's extras.
	if (as) {
		Object.assign(card, {
			formula: as.formula, types: as.types, ap: null, criticalDice: 0, blast: false, area: null, qualities: [], keen: 0, sneak: false, muscle: false, drMultiplier: 1, warhead: false,
			square: false
		});
		// Turned damage comes from no hit of the turner's: no saves on a hit, no touch, no boosts of their own.
		if (as.turned) Object.assign(card, { onHit: [], touch: false, perDie: 1, injuryCost: 0, calledShot: false, subdualDcBonus: 0, saveDcBonus: 0, takedownDcBonus: 0 });
	}
	return postDamageCard(attacker, card, rolls);
}

/**
 * Turn a missed attack's damage on the attacker (Hand of God, p190): rolled once, as plain damage of the weapon's
 * types from the one who turned it, with none of the hit's extras: no sneak attack dice, qualities, AP or area.
 * @param {ChatMessage} message The attack card.
 * @param {object} state Its state.
 * @param {Actor} by Who turns it.
 * @returns {Promise<ChatMessage|null>}
 */
export async function turnDamage(message, state, by) {
	const damage = state.attack?.damage;
	const formula = damage?.plainFormula ?? damage?.formula;
	if (!formula) return null;
	const attacker = fromUuidSync(state.actor ?? "");
	const rolls = [await new Roll(formula).evaluate()];
	return postHits({ ...state, actor: by.uuid }, {
		formula, rolls, target: { uuid: state.actor, name: attacker?.name ?? "" }, criticalDice: 0, source: message.id,
		as: { formula, types: damage.types, min: damage.min ?? 1, turned: true }
	});
}

/**
 * A critical miss's hit on someone else, or on the attacker (Table 5.4, p332): the attack's damage rolled once and its
 * damage card posted on the character the GC picked, as a standard hit with no critical.
 * @param {ChatMessage} message The attack card.
 * @param {object} state Its state.
 * @param {{uuid: string, name: string}} target
 * @returns {Promise<ChatMessage|null>}
 */
export async function strayHit(message, state, target) {
	const formula = state.attack?.damage?.formula;
	if (!formula || state.attack.noDamage) return null;
	const rolls = [await new Roll(formula).evaluate()];
	return postHits(state, { formula, rolls, target, criticalDice: 0, source: message.id });
}

/**
 * Roll a hit's damage from its attack card: once per hit, each at least 1
 * (p331), and post the damage card. A Strafe rolls once for each target it
 * hit, with a critical landing on one of them (p363). Rock salt's stress
 * follows on a card of its own (p323).
 * @param {ChatMessage} message
 * @param {object} state
 */
export async function rollDamage(message, state) {
	const outcome = cardOutcome(state);
	// An attack that hits the cover deals its damage to the cover first (p347).
	const coverHit = coverHitOf(state, outcome);
	if (outcome.success !== true && !coverHit) return;
	// Horde Basics' personal cover ignores the attacks that hit it (p176; M80).
	if (outcome.success !== true && coverHitIgnoredOf(state, outcome)) return;
	const attack = state.attack;
	const cover = attack.target?.cover ?? 0;
	// Damage cards that land on the cover know whether it's total cover, which only damage past it gets through.
	// With personal and scenery cover both there, the card rolls which the hit struck (p347; M142).
	const coverCard = coverHit ? { total: totalCover(cover), ...(attack.target?.coverParts ? { parts: attack.target.coverParts } : {}) } : null;
	let formula = attack.damage.formula;
	if (!formula) {
		formula = await askText({ title: t("spycraft.attack.damageFormula") });
		if (!formula || !Roll.validate(formula)) return;
	}
	// The critical's effect counts the dice past its price, not a henchman's or a vehicle's surcharge; a laser's
	// free activation and a Triumph's free critical count as 1 die (p331, p333, p340, p449–450).
	const free = outcome.criticalDice - state.threatDice;
	const effectAt = (price) => (outcome.critical ? criticalEffectDice({ threatDice: state.threatDice, threatCost: price, free }) : 0);
	const criticalDice = effectAt(state.threatCost);
	const roll = (text, count) => Promise.all(Array.from({ length: count }, () => new Roll(text).evaluate()));

	// Who takes how many hits: each Strafe target hit once, or the one target.
	let volleys;
	if (attack.targets?.length) {
		const struck = strafeHits(outcome.result, attack.targets, { gatling: attack.gatling, step: attack.strafeStep ?? undefined }).map((entry, index) => ({ ...attack.targets[index], ...entry }))
			.filter((entry) => entry.hit);
		if (!struck.length) return;
		// The card offered the critical at the easiest target's range and price; it lands only where both are met
		// (p449–450). A Triumph's free critical lands anywhere (p333).
		const eligible = criticalDice
			? struck.filter((entry) => outcome.triumph || (state.natural >= (entry.threat ?? state.threat) && state.threatDice >= (entry.threatCost ?? state.threatCost)))
			: [];
		if (criticalDice && !eligible.length) warn("spycraft.attack.criticalNoTarget");
		const critical = eligible.length > 1 ? await askCriticalTarget(eligible) : eligible[0]?.uuid ?? null;
		if (eligible.length > 1 && !critical) return;
		// A gatling lands more than one on a target it beats by 5 or more (p303).
		volleys = struck.map((entry) => ({
			target: entry, count: Math.max(1, entry.hits ?? 1), criticalDice: entry.uuid === critical ? effectAt(entry.threatCost ?? state.threatCost) : 0
		}));
	} else {
		// A miss into the cover lands as it would have with no cover in the way.
		const margin = outcome.result - state.dc + (outcome.success === true ? 0 : cover);
		volleys = [{ target: attack.target, count: Math.max(1, hitsFor({ margin, ...attack })), criticalDice, margin: outcome.success === true ? margin : null }];
	}

	const cards = await applyOnceRecorded(message.id, () => postVolleys(message, state, { volleys, formula, roll, cover: coverCard }));
	if (!cards.length) return;
	const attacker = fromUuidSync(state.actor);
	const owned = attack.weapon.id ? attacker?.items.get(attack.weapon.id) : null;
	// A shotgun that clubbed animates as the club it was (This… is my Boom Stick!, p185).
	const weapon = owned && attack.weapon.clubbing ? clubStandIn(attacker, owned)
		: owned && attack.weapon.shieldBash ? shieldStandIn(attacker, owned) : owned;
	// A weapon deleted since the attack has nothing left to animate.
	if (weapon !== undefined) animateHits(attacker, weapon, volleys.map((volley) => volley.target?.uuid).filter(Boolean), cards[0], attack);
}

/**
 * Roll and post each volley's damage card, and record the roll on the attack card.
 * @param {ChatMessage} message The attack card.
 * @param {object} state
 * @param {{volleys: object[], formula: string, roll: (formula: string, count: number) => Promise<Roll[]>, cover: object|null}} hits
 * @returns {Promise<ChatMessage[]>} The cards posted; none when the attack card wouldn't take the roll.
 */
async function postVolleys(message, state, { volleys, formula, roll, cover: coverCard }) {
	const { attack } = state;
	const posted = [];
	for (const volley of volleys) {
		const damage = volley.target?.damage ?? attack.damage;
		// An unactivated threat may deal the weapon's dice at their highest (Cheap Shot, p68).
		const rolled = (damage.maxFormula && unactivatedThreat(state) ? damage.maxFormula : null) ?? (damage.formula || formula);
		// Beating Defense by enough adds to it (Impale, One-Two; p182, p187).
		// With the damage's parts known, the ×2 joins its multipliers and leaves sneak and bonus dice single (p331).
		const parts = rolled === damage.formula ? damage.parts : null;
		const own = marginDamage(rolled, volley.margin ?? null, { perMargin: damage.perMargin, doubleAt: damage.doubleAt, ...(parts ?? {}) });
		const rolls = await roll(own, volley.count);
		posted.push(await postHits(state, {
			formula: own, rolls, target: volley.target, criticalDice: volley.criticalDice, source: message.id, cover: coverCard
		}));
		const followUp = damage.followUp;
		if (followUp) {
			const stress = await roll(followUp.formula, volley.count);
			posted.push(await postHits(state, {
				formula: own, rolls: stress, target: volley.target, criticalDice: 0, source: message.id, as: followUp, cover: coverCard
			}));
		}
	}
	const cards = posted.filter(Boolean);
	if (!cards.length) return [];
	// The attack card may be the GM's, rolled for this player's agent; then the GM records it. If not, every card
	// this roll posted goes, so none is left to apply twice.
	if (!(await recordCheckChange(message, { type: "damage", message: cards[0].id }))) {
		await Promise.all(cards.map((card) => card.delete()));
		warn("spycraft.check.changeRefused");
		return [];
	}
	return cards;
}
