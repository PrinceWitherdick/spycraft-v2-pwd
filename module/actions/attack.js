import { postCheckCard, recordCheckChange, registerCardAction } from "../chat/check-card.js";
import { postDamageCard } from "../chat/damage-card.js";
import { signed, t, warn } from "../i18n.js";
import { combatProfile } from "../rules/character.js";
import { cardOutcome } from "../rules/check-card.js";
import {
	ATTACK_ACTIONS,
	ATTACK_TRICKS,
	COVER,
	assembleAttack,
	attackKind,
	attributeDamage,
	drAgainst,
	hitsFor,
	isTactical,
	maxIncrements,
	parseRange,
	rangePenalty,
	recoilPenalty,
	strengthToDamage,
	threatCost,
	unarmedDamage,
	vehicleDefense
} from "../rules/combat.js";
import { DAMAGE_KINDS, parseDamage } from "../rules/damage.js";
import { qualityValue } from "../rules/gear-codes.js";
import { FLUID_EVENTS, massiveFluid } from "../rules/initiative.js";
import { ALL_THUMBS_ERROR } from "../rules/npc-qualities.js";
import { BASE_THREAT } from "../rules/skills.js";
import { attackBasics } from "../rules/weapons.js";
import { coverOptions, formDialog, modifierFields, num } from "./check.js";
import { firstUntrainedUse, markUntrained } from "./initiative.js";

/**
 * Attacks (p329–363): a dialog for the target and the options Table 5.15
 * gives, the attack check as a check card with the target's Defense for its
 * DC, and damage rolled from the card once it hits.
 */

/** The weapon key for unarmed attacks, for the untrained-once-a-round rule. */
const UNARMED = "unarmed";

/** A 5-ft. square; a Medium character's Reach (p329). */
const SQUARE = 5;

/**
 * The first token this user targets, and its actor.
 * @returns {{token: Token, actor: Actor}|null}
 */
function currentTarget() {
	const token = game.user.targets.first();
	return token?.actor ? { token, actor: token.actor } : null;
}

/**
 * The distance between two tokens in feet, by the grid.
 * @param {Token|undefined} from
 * @param {Token|undefined} to
 * @returns {number|null}
 */
function distanceBetween(from, to) {
	if (!from || !to || !canvas.ready) return null;
	try {
		return Math.round(canvas.grid.measurePath([from.center, to.center]).distance);
	} catch {
		return null;
	}
}

/**
 * The token that stands for an actor on the current scene.
 * @param {Actor} actor
 * @returns {Token|undefined}
 */
function tokenOf(actor) {
	return actor.token?.object ?? actor.getActiveTokens()[0];
}

/**
 * A target's Defense against this attacker (p331, p289). Laser damage and
 * gatling Autofire ignore dodge bonuses (p340, p303).
 * @param {Actor} target
 * @param {object} options
 * @param {Actor} options.attacker
 * @param {boolean} [options.ignoreDodge=false]
 * @returns {number}
 */
export function defenseAgainst(target, { attacker, ignoreDodge = false }) {
	if (target.type === "vehicle") {
		const system = target.system;
		const driver = system.driver ? fromUuidSync(system.driver) : null;
		const attributes = attacker.system.attributes ?? {};
		return vehicleDefense({
			base: system.defense ?? 10,
			moving: system.moving,
			driverDex: driver?.system.attributes?.dex?.mod ?? 0,
			vehicle: { acceleration: system.acceleration, turning: system.turning },
			// An attacker on foot rates their Str and Dex modifiers (p366).
			attacker: { acceleration: Math.max(0, attributes.str?.mod ?? 0), turning: Math.max(0, attributes.dex?.mod ?? 0) }
		});
	}
	const defense = target.system.defense;
	if (!defense) return 10;
	return defense.total - (ignoreDodge ? defense.dodge ?? 0 : 0);
}

/**
 * An agent's or NPC's weapons, and unarmed, as the dialog lists them.
 * @param {Actor} actor
 * @returns {Item[]}
 */
export function weaponsOf(actor) {
	return actor.items.filter((item) => item.type === "weapon").sort((a, b) => a.sort - b.sort);
}

/**
 * How the attacker uses a weapon (Table 4.77, p301): the attribute, and for
 * an agent whether they're trained. An NPC is proficient with everything it
 * carries (p454).
 * @param {Actor} actor
 * @param {Item|null} weapon
 */
function basicsFor(actor, weapon) {
	const category = weapon?.system.category ?? "unarmed";
	const qualities = weapon?.system.qualityList ?? [];
	const subCategory = weapon?.system.subCategory ?? "";
	if (actor.type !== "agent") {
		const basics = attackBasics(category, { proficiencies: [], qualities, subCategory });
		return { ...basics, trained: true, penalty: 0, allowed: true };
	}
	return attackBasics(category, { proficiencies: [...actor.system.proficiencies], qualities, subCategory });
}

/**
 * An actor's combat profile (module/rules/character.js): its base attack,
 * Size modifier, and the armor and helmet a Called Shot has to get past.
 * @param {Actor|null|undefined} actor
 * @returns {import("../rules/character.js").CombatProfile}
 */
const combatOf = (actor) => actor?.system.combat ?? combatProfile();

/**
 * Ask for, roll and post an attack.
 * @param {Actor} actor
 * @param {object} [options]
 * @param {string|null} [options.weapon] An owned weapon's id; null for unarmed.
 * @returns {Promise<ChatMessage|null>}
 */
export async function rollAttack(actor, { weapon: weaponId = null } = {}) {
	const weapon = weaponId ? actor.items.get(weaponId) : null;
	const system = weapon?.system;
	const category = system?.category ?? "unarmed";
	const kind = attackKind(category);
	const basics = basicsFor(actor, weapon);
	if (!basics.allowed) return warn("spycraft.attack.trainedOnly", { weapon: weapon.name });
	const modes = system?.fireModes ?? [];
	const has = (code) => (system?.qualityList ?? []).some((quality) => quality.code === code);
	const target = currentTarget();
	const distance = distanceBetween(tokenOf(actor), target?.token);
	// Reach quality adds its feet (p304).
	const reach = SQUARE + (has("RCH") && basics.trained ? qualityValue(system.qualityList, "RCH") ?? 0 : 0);
	const armor = combatOf(target?.actor);
	const actions = ATTACK_ACTIONS.filter((action) => {
		if (action === "autofire") return modes.includes("F");
		if (action === "kick" || action === "pummel") return kind === "unarmed";
		return true;
	});
	const tricks = ATTACK_TRICKS.filter((trick) => {
		if (trick === "burst") return modes.includes("B");
		if (trick === "bounce") return kind === "hurled";
		return true;
	});
	const strength = actor.system.attributes.str.value;

	const form = await formDialog("attack", {
		weapon: weapon?.name ?? t("spycraft.attack.unarmed"),
		target: target?.actor.name ?? "",
		distance: distance ?? "",
		ranged: kind !== "melee" && kind !== "unarmed",
		melee: kind === "melee",
		oneHanded: system?.hands === 1,
		twoHanded: system?.hands === 2,
		finesse: has("FIN") && basics.trained,
		convertible: kind === "unarmed" || kind === "melee" || kind === "hurled",
		actionOptions: actions.map((action) => ({ value: action, label: t(`spycraft.attack.actions.${action}`) })),
		trickOptions: tricks.map((trick) => ({ value: trick, label: t(`spycraft.attack.tricks.${trick}`) })),
		armorOptions: ["", "P", "M", "F"].map((type) => ({ value: type, label: type ? t(`spycraft.armorTypes.${type}`) : t("spycraft.attack.noArmor") })),
		armor: armor.armorType,
		helmet: armor.helmet,
		coverOptions: coverOptions(),
		modifierFields: modifierFields(["discretionary", "gear", "morale", "unnamed"]),
		untrained: !basics.trained
	}, t("spycraft.attack.title", { weapon: weapon?.name ?? t("spycraft.attack.unarmed") }), { icon: "fa-solid fa-crosshairs" });
	if (!form) return null;

	const action = actions.includes(form.action) ? form.action : "standardAttack";
	const trick = action === "standardAttack" && tricks.includes(form.trick) ? form.trick : "none";
	const mode = action === "autofire" ? "F" : trick === "burst" ? "B" : "S";
	const volleys = action === "autofire" ? Math.max(1, Math.min(10, Math.trunc(num(form.volleys)) || 1)) : 1;
	const feet = num(form.distance);
	const adjacent = feet > 0 ? feet <= reach : kind === "melee" || kind === "unarmed";
	const thrown = kind === "melee" && form.thrown ? system?.hands ?? 1 : 0;
	const conditions = actor.system.conditionEffects ?? {};
	const targetEffects = target?.actor.system.conditionEffects;
	const ranged = kind !== "melee" && kind !== "unarmed" || thrown > 0;

	// What the target's conditions give attackers (p342–344).
	const targetBonus = targetEffects ? (targetEffects.attackers.all
		+ (ranged ? targetEffects.attackers.ranged + (adjacent ? 0 : targetEffects.attackers.rangedFar)
			: targetEffects.attackers.melee + (adjacent ? targetEffects.attackers.adjacentMelee : 0))) : 0;

	// Range: the weapon's increment, or 5 ft. × (Str modifier + 1, at least 2) for a thrown melee weapon (p303, p349).
	const strMod = actor.system.attributes.str.mod;
	const range = parseRange(system?.range);
	const increment = thrown ? SQUARE * Math.max(2, strMod + 1) : range.increment;
	const reachRange = ranged && feet > 0 ? rangePenalty(feet, increment) : { penalty: 0, increments: 1 };
	if (ranged && increment && reachRange.increments > maxIncrements(category, thrown ? null : range.thrown, strMod)) {
		warn("spycraft.attack.outOfRange");
	}

	const twoHands = Boolean(form.twoHands) && system?.hands === 1;
	const assembled = assembleAttack({
		base: combatOf(actor).baseAttack,
		attributeMod: actor.system.attributes[basics.attribute]?.mod ?? 0,
		basics,
		kind,
		qualities: system?.qualityList ?? [],
		errorRange: system?.errorRange ?? null,
		threatRange: system?.threatRange ?? null,
		action,
		trick,
		volleys,
		options: {
			npc: actor.type !== "agent",
			range: reachRange.penalty,
			recoil: kind === "firearm" ? recoilPenalty({ recoil: system?.recoilValue, strength, mode, braced: Boolean(form.brace), twoHands }) : 0,
			intoMelee: Boolean(form.intoMelee),
			outOfMelee: Boolean(form.outOfMelee),
			oneHand: Boolean(form.oneHand) && system?.hands === 2,
			thrown,
			improvised: Boolean(form.improvised),
			convert: Boolean(form.convert),
			reachAdjacent: adjacent,
			strength,
			aim: Boolean(form.aim),
			brace: Boolean(form.brace),
			flanking: Boolean(form.flanking),
			target: targetBonus,
			conditions: (conditions.attack ?? 0) + (ranged ? 0 : conditions.meleeAttack ?? 0),
			calledShot: { armor: form.armor ?? "", helmet: Boolean(form.helmet) },
			surfaces: num(form.surfaces),
			size: combatOf(actor).sizeModifier,
			discretionary: num(form.discretionary),
			gear: num(form.gear),
			morale: num(form.morale),
			unnamed: num(form.unnamed),
			threatIncrease: num(form.threatIncrease),
			// All thumbs widens the error range of every attack made with a weapon (p448).
			errorIncrease: num(form.errorIncrease) + (weapon && actor.system.allThumbs ? ALL_THUMBS_ERROR : 0)
		}
	});

	const damage = damageFor(actor, { weapon, kind, basics, action, trick, form, twoHands, strength });
	const cover = COVER[num(form.cover)]?.defense ?? 0;
	const ignoreDodge = damage.types.includes("laser") || (action === "autofire" && has("GAT"));
	const defense = target ? defenseAgainst(target.actor, { attacker: actor, ignoreDodge }) + (conditions.targetDefense ?? 0) : null;
	const vehicleTarget = target?.actor.type === "vehicle";
	// Threats against a henchman or mastermind need a higher roll and cost more to activate (p449–450).
	const villain = target?.actor.system.criticalDefense ?? { threat: 0, criticalCost: 0 };
	const heavyArmor = vehicleTarget ? qualityValue(target.actor.system.qualityList ?? [], "HAR") ?? 0 : 0;

	// Fluid Initiative this attack costs (Table 5.2, p304, p349, p357, p360).
	const weaponKey = weapon?.id ?? UNARMED;
	const cost = (event) => ({ event, value: FLUID_EVENTS[event].value });
	const fluid = [];
	if (action === "kick") fluid.push(cost("kick"));
	if (trick === "calledShot") fluid.push(cost("calledShot"));
	if (twoHands) fluid.push(cost("twoHands"));
	if (isTactical(category)) fluid.push(cost("tactical"));
	if (!basics.trained && firstUntrainedUse(actor, weaponKey)) fluid.push(cost("untrained"));
	if (has("SLA")) fluid.push(cost("slowAttack"));
	if (has("MAS") && massiveFluid(strMod)) fluid.push({ event: "massive", value: massiveFluid(strMod) });
	const manual = qualityValue(system?.qualityList ?? [], "MAC");
	if (manual) fluid.push({ event: "manualAction", value: -Math.abs(manual) });

	const roll = await new Roll("1d20").evaluate();
	const message = await postCheckCard(actor, {
		actor: actor.uuid,
		attribute: basics.attribute,
		bonus: assembled.bonus,
		modifiers: assembled.modifiers,
		cap: null,
		threat: Math.min(BASE_THREAT, assembled.threat + villain.threat),
		error: assembled.error,
		errorCost: assembled.errorCost,
		natural: roll.total,
		take: 0,
		dc: defense == null ? null : defense + cover,
		mode: "active",
		boostable: true,
		// Against a vehicle or item the price grows with its Size and heavy armor (p226, p296).
		threatCost: threatCost({ types: damage.types, itemSize: vehicleTarget ? target.actor.system.sizeCategory || "M" : null }) + heavyArmor + villain.criticalCost,
		// A standard NPC's threats stay threats unless it's treacherous (p331).
		noCritical: actor.type === "npc" && !actor.system.special && !actor.system.treacherous,
		perDie: form.doubled ? 2 : 1,
		untrained: !basics.trained,
		attack: {
			weapon: { id: weapon?.id ?? null, name: weapon?.name ?? t("spycraft.attack.unarmed"), category },
			action,
			trick,
			mode,
			volleys,
			kind,
			gatling: has("GAT"),
			shots: assembled.shots,
			target: target ? { uuid: target.actor.uuid, name: target.token.name, cover } : null,
			damage,
			fluid,
			damageMessage: null
		}
	}, roll);
	if (fluid.some((entry) => entry.event === "untrained")) await markUntrained(actor, weaponKey);
	return message;
}

/**
 * The damage a hit will deal, worked out when the attack is made (p331,
 * p341, p349, p357, p360): the weapon's or unarmed dice, the attribute
 * bonus, improvised and condition penalties, Pummel's doubling and
 * sneak attack dice.
 * @param {Actor} actor
 * @param {object} input
 * @returns {{formula: string, types: string[], ap: number|null, against: string, blast: boolean, qualities: string[],
 *   keen: number, subdualDcBonus: number, sneak: boolean, min: number|null, strength: number, muscle: boolean}}
 */
function damageFor(actor, { weapon, kind, basics, action, trick, form, twoHands, strength }) {
	const system = weapon?.system;
	const qualities = system?.qualityList ?? [];
	const has = (code) => qualities.some((quality) => quality.code === code);
	const proficientUnarmed = actor.type !== "agent" || actor.system.proficiencies.has("unarmed");
	let spec = weapon ? parseDamage(system.damage) : { formula: "", types: [], ap: null, min: null };
	let formula = spec.formula;
	let types = spec.types;
	// Unarmed attacks, and knuckles that add their damage to them (p331, p303).
	if (!weapon || has("NKL")) {
		const unarmed = unarmedDamage(proficientUnarmed);
		formula = weapon && spec.formula ? `${unarmed.formula} + ${spec.formula.replace(/^\+\s*/, "")}` : unarmed.formula;
		types = weapon && spec.types.some((type) => type !== "lethal") ? spec.types : [unarmed.type];
		if (!weapon) spec = { ...spec, types };
	}
	// Switching lethal and subdual (p347); Pummel is always subdual (p360).
	if (form.convert && types.length === 1 && DAMAGE_KINDS[types[0]]?.convert) types = [types[0] === "subdual" ? "lethal" : "subdual"];
	if (action === "pummel") types = ["subdual"];

	const improvised = Boolean(form.improvised);
	const finesse = Boolean(form.finesse) && has("FIN") && basics.trained;
	let flat = strengthToDamage(kind, types, improvised)
		? attributeDamage({ strength, dexMod: actor.system.attributes.dex.mod, twoHands, finesse, kick: action === "kick" })
		: 0;
	if (improvised) flat -= 2;
	flat += actor.system.conditionEffects?.damage ?? 0;
	const multiplier = action === "pummel" ? 2 : 1;
	// Sneak attack dice join a Standard Attack's damage against a flanked or vulnerable target (p341).
	const sneak = action === "standardAttack" ? Math.max(0, Math.trunc(num(form.sneak))) : 0;
	const apQuality = qualities.find((quality) => quality.code === "AP");
	const keen = has("KEN") && basics.trained ? qualityValue(qualities, "KEN") ?? 0 : 0;
	const strMod = actor.system.attributes.str.mod;

	let text = formula;
	if (text && flat) text = `${text} ${flat < 0 ? "-" : "+"} ${Math.abs(flat)}`;
	if (text && multiplier > 1) text = `(${text}) * ${multiplier}`;
	if (text && sneak) text = `${text} + ${sneak}d6`;
	return {
		formula: text,
		types,
		ap: spec.ap ?? (apQuality ? Number(apQuality.param) || null : null),
		against: drAgainst(kind, types),
		blast: has("BLS"),
		qualities: qualities.map((quality) => quality.code).filter((code) => ["TKD", "BLD", "INJ"].includes(code)),
		keen,
		subdualDcBonus: action === "pummel" ? Math.max(1, strMod) : 0,
		sneak: sneak > 0,
		min: spec.min,
		strength,
		muscle: strengthToDamage(kind, types) || kind === "unarmed",
		trick
	};
}

/**
 * Roll a hit's damage from its attack card: once per hit, each at least 1
 * (p331), and post the damage card.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function rollDamage(message, state) {
	const outcome = cardOutcome(state);
	if (outcome.success !== true) return;
	const attack = state.attack;
	let formula = attack.damage.formula;
	if (!formula) {
		const form = await foundry.applications.api.DialogV2.input({
			window: { title: t("spycraft.attack.damageFormula") },
			content: `<div class="form-group"><label>${t("spycraft.attack.damageFormula")}</label>`
				+ `<div class="form-fields"><input type="text" name="formula" autofocus></div></div>`,
			rejectClose: false
		});
		formula = form?.formula?.trim();
		if (!formula || !Roll.validate(formula)) return;
	}
	const hits = Math.max(1, hitsFor({ margin: outcome.result - state.dc, ...attack }));
	const rolls = [];
	for (let index = 0; index < hits; index++) rolls.push(await new Roll(formula).evaluate());
	const floor = attack.damage.min ?? 1;
	// A laser's free activation still counts as a 1-die critical; dice spent on it count on top (p340).
	const discount = state.threatCost < 1 && outcome.critical ? 1 : 0;
	const damage = await postDamageCard(fromUuidSync(state.actor), {
		attacker: state.actor,
		attackerName: fromUuidSync(state.actor)?.name ?? "",
		target: attack.target?.uuid ?? null,
		targetName: attack.target?.name ?? "",
		weapon: attack.weapon.name,
		formula,
		hits: rolls.map((roll) => ({ total: Math.max(floor, roll.total), boosted: false })),
		types: attack.damage.types,
		ap: attack.damage.ap,
		against: attack.damage.against,
		criticalDice: outcome.critical ? outcome.criticalDice + discount : 0,
		calledShot: attack.damage.trick === "calledShot",
		blast: attack.damage.blast,
		qualities: attack.damage.qualities,
		keen: attack.damage.keen,
		subdualDcBonus: attack.damage.subdualDcBonus,
		sneak: attack.damage.sneak,
		strength: attack.damage.strength,
		muscle: attack.damage.muscle,
		perDie: state.perDie ?? 1,
		source: message.id,
		applied: []
	}, rolls);
	if (!damage) return;
	// The attack card may be the GM's, rolled for this player's agent; then the GM records it.
	if (!(await recordCheckChange(message, { type: "damage", message: damage.id }))) {
		await damage.delete();
		warn("spycraft.check.changeRefused");
	}
}

/**
 * The attack bonus a sheet shows for a weapon: the base, the key attribute
 * and any untrained penalty (Table 4.77, p301).
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @returns {{label: string, allowed: boolean, trained: boolean}}
 */
export function attackLabel(actor, weapon) {
	const basics = basicsFor(actor, weapon);
	const { baseAttack, sizeModifier } = combatOf(actor);
	const bonus = baseAttack + (actor.system.attributes[basics.attribute]?.mod ?? 0) + basics.penalty + sizeModifier;
	return { label: signed(bonus), allowed: basics.allowed, trained: basics.trained };
}

/** Called during init. */
export function registerAttacks() {
	registerCardAction("damage", {
		icon: "fa-solid fa-burst",
		label: () => t("spycraft.attack.rollDamage"),
		run: rollDamage
	});
}
